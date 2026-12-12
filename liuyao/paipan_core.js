/*!
 * paipan_core.js —— 六爻排盘与用神分析核心（纯逻辑，无 DOM，Node/浏览器通用）
 *
 * 移植自 Python 引擎 lib/liuyao/（tables.py / paipan.py / features.py / normalize.py），
 * 常量表与函数逐项对齐；历年历法全部来自 lunar-javascript（与 lunar-python 同源的官方 JS 移植）。
 * 铁律：所有干支/神煞数值只来自 lunar 库返回值与本文件常量表，无任何 AI 推理。
 *
 * 导出：globalThis.PAI（浏览器）/ module.exports（Node）
 */
(function () {
  'use strict';

  // ==================== lunar 库加载 ====================
  function getLunarLib() {
    if (typeof globalThis !== 'undefined') {
      if (globalThis.LunarLib) return globalThis.LunarLib;
      if (globalThis.Solar && globalThis.Lunar) return { Solar: globalThis.Solar, Lunar: globalThis.Lunar, LunarUtil:globalThis.LunarUtil };
    }
    try {
      var m = require('./lunar.min.js');
      if (m && (m.Solar || m.Lunar)) return m;
      if (m && m.default) return m.default;
    } catch (e) { /* fallthrough */ }
    try {
      var m2 = require('@6tail/lunar-javascript');
      return m2;
    } catch (e2) {
      throw new Error('lunar 库未加载（lunar.min.js 缺失）');
    }
  }

  // ==================== 常量表（照抄 tables.py） ====================
  var CANONICAL_NAMES = [
    '乾为天','天风姤','天山遁','天地否','风地观','山地剥','火地晋','火天大有',
    '兑为泽','泽水困','泽地萃','泽山咸','水山蹇','地山谦','雷山小过','雷泽归妹',
    '离为火','火山旅','火风鼎','火水未济','山水蒙','风水涣','天水讼','天火同人',
    '震为雷','雷地豫','雷水解','雷风恒','地风升','水风井','泽风大过','泽雷随',
    '巽为风','风天小畜','风火家人','风雷益','天雷无妄','火雷噬嗑','山雷颐','山风蛊',
    '坎为水','水泽节','水雷屯','水火既济','泽火革','雷火丰','地火明夷','地水师',
    '艮为山','山火贲','山天大畜','山泽损','火泽睽','天泽履','风泽中孚','风山渐',
    '坤为地','地雷复','地泽临','地天泰','雷天大壮','泽天夬','水天需','水地比'
  ];

  var SHORT_NAMES = {
    '乾':'乾为天','坤':'坤为地','屯':'水雷屯','蒙':'山水蒙','需':'水天需','讼':'天水讼',
    '师':'地水师','比':'水地比','小畜':'风天小畜','履':'天泽履','泰':'地天泰','否':'天地否',
    '同人':'天火同人','大有':'火天大有','谦':'地山谦','豫':'雷地豫','随':'泽雷随','蛊':'山风蛊',
    '临':'地泽临','观':'风地观','噬嗑':'火雷噬嗑','贲':'山火贲','剥':'山地剥','复':'地雷复',
    '无妄':'天雷无妄','大畜':'山天大畜','颐':'山雷颐','大过':'泽风大过','坎':'坎为水','离':'离为火',
    '咸':'泽山咸','恒':'雷风恒','遁':'天山遁','大壮':'雷天大壮','晋':'火地晋','明夷':'地火明夷',
    '家人':'风火家人','睽':'火泽睽','蹇':'水山蹇','解':'雷水解','损':'山泽损','益':'风雷益',
    '夬':'泽天夬','姤':'天风姤','萃':'泽地萃','升':'地风升','困':'泽水困','井':'水风井',
    '革':'泽火革','鼎':'火风鼎','震':'震为雷','艮':'艮为山','渐':'风山渐','归妹':'雷泽归妹',
    '丰':'雷火丰','旅':'火山旅','巽':'巽为风','兑':'兑为泽','涣':'风水涣','节':'水泽节',
    '中孚':'风泽中孚','小过':'雷山小过','既济':'水火既济','未济':'火水未济'
  };

  var ALIAS_EXTRA = {
    '泽兑':'兑为泽','乾卦':'乾为天','坤卦':'坤为地','坎卦':'坎为水','离卦':'离为火','震卦':'震为雷',
    '艮卦':'艮为山','巽卦':'巽为风','兑卦':'兑为泽','天山遯':'天山遁','泽风大过卦':'泽风大过',
    '天风姤卦':'天风姤','火天大有卦':'火天大有','地天泰卦':'地天泰','山水蒙卦':'山水蒙','水雷屯卦':'水雷屯'
  };

  // 卦名 -> 上卦,下卦（64 个，与 tables.py _GUA_COMPOSITION 一致）
  var GUA_UPPER_LOWER = {
    '乾为天':['乾','乾'],'天风姤':['乾','巽'],'天山遁':['乾','艮'],'天地否':['乾','坤'],
    '风地观':['巽','坤'],'山地剥':['艮','坤'],'火地晋':['离','坤'],'火天大有':['离','乾'],
    '兑为泽':['兑','兑'],'泽水困':['兑','坎'],'泽地萃':['兑','坤'],'泽山咸':['兑','艮'],
    '水山蹇':['坎','艮'],'地山谦':['坤','艮'],'雷山小过':['震','艮'],'雷泽归妹':['震','兑'],
    '离为火':['离','离'],'火山旅':['离','艮'],'火风鼎':['离','巽'],'火水未济':['离','坎'],
    '山水蒙':['艮','坎'],'风水涣':['巽','坎'],'天水讼':['乾','坎'],'天火同人':['乾','离'],
    '震为雷':['震','震'],'雷地豫':['震','坤'],'雷水解':['震','坎'],'雷风恒':['震','巽'],
    '地风升':['坤','巽'],'水风井':['坎','巽'],'泽风大过':['兑','巽'],'泽雷随':['兑','震'],
    '巽为风':['巽','巽'],'风天小畜':['巽','乾'],'风火家人':['巽','离'],'风雷益':['巽','震'],
    '天雷无妄':['乾','震'],'火雷噬嗑':['离','震'],'山雷颐':['艮','震'],'山风蛊':['艮','巽'],
    '坎为水':['坎','坎'],'水泽节':['坎','兑'],'水雷屯':['坎','震'],'水火既济':['坎','离'],
    '泽火革':['兑','离'],'雷火丰':['震','离'],'地火明夷':['坤','离'],'地水师':['坤','坎'],
    '艮为山':['艮','艮'],'山火贲':['艮','离'],'山天大畜':['艮','乾'],'山泽损':['艮','兑'],
    '火泽睽':['离','兑'],'天泽履':['乾','兑'],'风泽中孚':['巽','兑'],'风山渐':['巽','艮'],
    '坤为地':['坤','坤'],'地雷复':['坤','震'],'地泽临':['坤','兑'],'地天泰':['坤','乾'],
    '雷天大壮':['震','乾'],'泽天夬':['兑','乾'],'水天需':['坎','乾'],'水地比':['坎','坤']
  };

  // 京房八宫：卦名 -> [宫名, 宫内位置 0..7]
  var GUA_PALACE_INDEX = {};
  (function () {
    var palaces = {
      '乾宫': ['乾为天','天风姤','天山遁','天地否','风地观','山地剥','火地晋','火天大有'],
      '兑宫': ['兑为泽','泽水困','泽地萃','泽山咸','水山蹇','地山谦','雷山小过','雷泽归妹'],
      '离宫': ['离为火','火山旅','火风鼎','火水未济','山水蒙','风水涣','天水讼','天火同人'],
      '震宫': ['震为雷','雷地豫','雷水解','雷风恒','地风升','水风井','泽风大过','泽雷随'],
      '巽宫': ['巽为风','风天小畜','风火家人','风雷益','天雷无妄','火雷噬嗑','山雷颐','山风蛊'],
      '坎宫': ['坎为水','水泽节','水雷屯','水火既济','泽火革','雷火丰','地火明夷','地水师'],
      '艮宫': ['艮为山','山火贲','山天大畜','山泽损','火泽睽','天泽履','风泽中孚','风山渐'],
      '坤宫': ['坤为地','地雷复','地泽临','地天泰','雷天大壮','泽天夬','水天需','水地比']
    };
    var gwx = { '乾':'金','兑':'金','震':'木','巽':'木','坎':'水','离':'火','艮':'土','坤':'土' };
    Object.keys(palaces).forEach(function (pal) {
      var list = palaces[pal];
      for (var i = 0; i < list.length; i++) GUA_PALACE_INDEX[list[i]] = [pal, i];
    });
  })();

  var SHI_POSITION = { 0:6, 1:1, 2:2, 3:3, 4:4, 5:5, 6:4, 7:3 };
  function YOUHUN(p){ return p === 6; }
  function GUINAN(p){ return p === 7; }

  var NAJIA_INNER = {
    '乾':['甲子','甲寅','甲辰'],'坤':['乙未','乙巳','乙卯'],'震':['庚子','庚寅','庚辰'],
    '巽':['辛丑','辛亥','辛酉'],'坎':['戊寅','戊辰','戊午'],'离':['己卯','己丑','己亥'],
    '艮':['丙辰','丙午','丙申'],'兑':['丁巳','丁卯','丁丑']
  };
  var NAJIA_OUTER = {
    '乾':['壬午','壬申','壬戌'],'坤':['癸丑','癸亥','癸酉'],'震':['庚午','庚申','庚戌'],
    '巽':['辛未','辛巳','辛卯'],'坎':['戊申','戊戌','戊子'],'离':['己酉','己未','己巳'],
    '艮':['丙戌','丙子','丙寅'],'兑':['丁亥','丁酉','丁未']
  };

  var GAN_WUXING = { '甲':'木','乙':'木','丙':'火','丁':'火','戊':'土','己':'土','庚':'金','辛':'金','壬':'水','癸':'水' };
  var ZHI_WUXING = { '子':'水','亥':'水','寅':'木','卯':'木','巳':'火','午':'火','申':'金','酉':'金','辰':'土','戌':'土','丑':'土','未':'土' };
  var WUXING_SHENG = { '木':'火','火':'土','土':'金','金':'水','水':'木' };
  var WUXING_KE = { '木':'土','土':'水','水':'火','火':'金','金':'木' };
  var GAN_LIST = ['甲','乙','丙','丁','戊','己','庚','辛','壬','癸'];
  var ZHI_LIST = ['子','丑','寅','卯','辰','巳','午','未','申','酉','戌','亥'];
  var HETU_NUMBERS = { 水:'1、6', 火:'2、7', 木:'3、8', 金:'4、9', 土:'5、10' };
  function najiaDetails(ganzhi) {
    var branch = (ganzhi || '')[1];
    var element = ZHI_WUXING[branch];
    var nayin = getLunarLib().LunarUtil.NAYIN[ganzhi];
    if (!element || !nayin) return null;
    return { nayin:nayin, polarity:ZHI_LIST.indexOf(branch) % 2 ? '阴' : '阳', element:element, numbers:HETU_NUMBERS[element] };
  }
  var ZHI_CHONG = { '子':'午','午':'子','丑':'未','未':'丑','寅':'申','申':'寅','卯':'酉','酉':'卯','辰':'戌','戌':'辰','巳':'亥','亥':'巳' };
  var ZHI_HE = { '子':'丑','丑':'子','寅':'亥','亥':'寅','卯':'戌','戌':'卯','辰':'酉','酉':'辰','巳':'申','申':'巳','午':'未','未':'午' };
  var ZHI_MUKU = { '木':'未','火':'戌','金':'丑','水':'辰','土':'辰' };
  var LIUSHEN_ORDER = ['青龙','朱雀','勾陈','螣蛇','白虎','玄武'];
  var LIUSHEN_START = { '甲':0,'乙':0,'丙':1,'丁':1,'戊':2,'己':3,'庚':4,'辛':4,'壬':5,'癸':5 };
  var CHANG_SHENG_STATES = ['长生','沐浴','冠带','临官','帝旺','衰','病','死','墓','绝','胎','养'];
  var CHANG_SHENG_CYCLE = {
    '阳木':['亥','子','丑','寅','卯','辰','巳','午','未','申','酉','戌'],
    '阳火':['寅','卯','辰','巳','午','未','申','酉','戌','亥','子','丑'],
    '阳金':['巳','午','未','申','酉','戌','亥','子','丑','寅','卯','辰'],
    '阳水':['申','酉','戌','亥','子','丑','寅','卯','辰','巳','午','未'],
    '阳土':['申','酉','戌','亥','子','丑','寅','卯','辰','巳','午','未'],
    '阴木':['午','巳','辰','卯','寅','丑','子','亥','戌','酉','申','未'],
    '阴火':['酉','申','未','午','巳','辰','卯','寅','丑','子','亥','戌'],
    '阴金':['子','亥','戌','酉','申','未','午','巳','辰','卯','寅','丑'],
    '阴水':['卯','寅','丑','子','亥','戌','酉','申','未','午','巳','辰'],
    '阴土':['卯','寅','丑','子','亥','戌','酉','申','未','午','巳','辰']
  };
  var CHANG_SHENG_CYCLE_FIRE_EARTH = Object.assign({}, CHANG_SHENG_CYCLE, {
    '阳土':['寅','卯','辰','巳','午','未','申','酉','戌','亥','子','丑'],
    '阴土':['酉','申','未','午','巳','辰','卯','寅','丑','子','亥','戌']
  });
  var ZHI_CHANG_SHENG_KEY = {
    '寅':'阳木','卯':'阴木','巳':'阴火','午':'阳火','申':'阳金','酉':'阴金',
    '子':'阳水','亥':'阴水','辰':'阳土','戌':'阳土','丑':'阴土','未':'阴土'
  };

  var LIUGIN_ORDER = ['父母','子孙','官鬼','妻财','兄弟'];
  var ZHI_POS_CN = { 1:'初爻',2:'二爻',3:'三爻',4:'四爻',5:'五爻',6:'上爻' };
  var GUA_TYPE_NAME = { '乾':'乾','兑':'兑','离':'离','震':'震','巽':'巽','坎':'坎','艮':'艮','坤':'坤' };

  // 用神映射（与 config.yaml 一致）
  var YONG_SHEN_MAP = {
    '感情':['妻财','官鬼'],'事业':['官鬼'],'健康':['世'],'财运':['妻财'],
    '学业':['父母'],'运势':['世'],'人际':['兄弟'],'其他':['世']
  };
  var GENDER_MAP = { '感情': { '男':['妻财'], '女':['官鬼'] } };
  var CATEGORY_KEYWORDS = {
    '感情':['感情','婚姻','恋爱','姻缘','婚恋','婚','情感','男女','找对象','对象'],
    '事业':['事业','工作','升职','升迁','官讼','官非','求职','面试','仕途','职业'],
    '健康':['健康','疾病','身体','病情','病','灾病','体检'],
    '财运':['求财','财运','财','生意','投资','股票','赚钱','买卖'],
    '学业':['学业','考试','升学','考研','考公','考编','高考','中考','考证','成绩','读书','学习','论文'],
    '运势':['运势','运气','流年','年运','时运','气运','整体运'],
    '人际':['人际','社交','同事','上下级','朋友','邻里','关系','人缘','人情']
  };

  // ==================== 归一化 ====================
  var GUA_LOOKUP = {};
  (function () {
    CANONICAL_NAMES.forEach(function (n) { GUA_LOOKUP[n] = n; });
    Object.keys(SHORT_NAMES).forEach(function (s) { GUA_LOOKUP[s] = SHORT_NAMES[s]; });
    Object.keys(ALIAS_EXTRA).forEach(function (a) { GUA_LOOKUP[a] = ALIAS_EXTRA[a]; });
  })();

  function normalizeGua(raw) {
    if (raw === null || raw === undefined) return { name: null, valid: false };
    var s = String(raw).trim();
    if (!s) return { name: null, valid: false };
    if (GUA_LOOKUP[s]) return { name: GUA_LOOKUP[s], valid: true };
    var s2 = s.replace(/ /g, '').replace(/\u3000/g, '');
    if (s2.slice(-1) === '卦') s2 = s2.slice(0, -1);
    if (GUA_LOOKUP[s2]) return { name: GUA_LOOKUP[s2], valid: true };
    return { name: null, valid: false };
  }

  function normalizeCategory(raw, customs) {
    if (raw === null || raw === undefined) return null;
    var s = String(raw).trim();
    if (!s) return null;
    var keys = Object.keys(CATEGORY_KEYWORDS);
    for (var i = 0; i < keys.length; i++) {
      var kws = CATEGORY_KEYWORDS[keys[i]];
      for (var j = 0; j < kws.length; j++) if (s.indexOf(kws[j]) >= 0) return keys[i];
    }
    // 自定义种类（页面注册，原样归组）
    if (customs && Array.isArray(customs)) {
      for (var k2 = 0; k2 < customs.length; k2++) {
        if (s.indexOf(customs[k2]) >= 0) return customs[k2];
      }
    }
    return '其他';
  }

  // ==================== 排盘 ====================
  function linesOf(name) {
    var ul = GUA_UPPER_LOWER[name];
    var bits = { '乾':[1,1,1],'兑':[1,1,0],'离':[1,0,1],'震':[1,0,0],'巽':[0,1,1],'坎':[0,1,0],'艮':[0,0,1],'坤':[0,0,0] };
    return bits[ul[1]].concat(bits[ul[0]]);
  }
  function najiaOf(name) {
    var ul = GUA_UPPER_LOWER[name];
    return NAJIA_INNER[ul[1]].concat(NAJIA_OUTER[ul[0]]);
  }
  var TRIGRAM_ELEMENT = { '乾':'金','兑':'金','震':'木','巽':'木','坎':'水','离':'火','艮':'土','坤':'土' };
  function meihuaChart(chart) {
    var lines = linesOf(chart.ben);
    var changed = chart.bian ? linesOf(chart.bian) : lines;
    var lowerMoves = false, upperMoves = false;
    lines.forEach(function (bit,index) {
      if (bit === changed[index]) return;
      if (index < 3) lowerMoves = true;
      else upperMoves = true;
    });
    // 上下同动或同静时，沿用上体下用作为显示顺序。
    var upperIsUse = upperMoves && !lowerMoves;
    return {
      upperRole: upperIsUse ? '用' : '体',
      lowerRole: upperIsUse ? '体' : '用',
      names: [
        chart.ben,
        nameFromLines(lines.slice(1,4).concat(lines.slice(2,5))),
        chart.bian || chart.ben,
        nameFromLines(lines.map(function (bit) { return 1 - bit; })),
        nameFromLines(lines.slice().reverse())
      ]
    };
  }
  function gongInfo(name) {
    var info = GUA_PALACE_INDEX[name];
    var palace = info[0], pos = info[1];
    var gwx = TRIGRAM_ELEMENT[palace[0]];
    return { palace: palace, wuxing: gwx, shi: SHI_POSITION[pos], pos: pos,
             youhun: YOUHUN(pos), guinan: GUINAN(pos) };
  }
  function yingOf(shi) { return ((shi + 2) % 6) + 1; }
  function liuqinOf(wo, ta) {
    if (wo === ta) return '兄弟';
    if (WUXING_SHENG[wo] === ta) return '子孙';
    if (WUXING_SHENG[ta] === wo) return '父母';
    if (WUXING_KE[wo] === ta) return '妻财';
    if (WUXING_KE[ta] === wo) return '官鬼';
    return '';
  }
  function liuqinLines(name) {
    var g = gongInfo(name);
    return najiaOf(name).map(function (gz) { return liuqinOf(g.wuxing, ZHI_WUXING[gz[1]]); });
  }
  function liushenLines(dayGan) {
    if (!dayGan) return ['', '', '', '', '', ''];
    var start = LIUSHEN_START[dayGan];
    var out = [];
    for (var i = 0; i < 6; i++) out.push(LIUSHEN_ORDER[(start + i) % 6]);
    return out;
  }
  function dongYaoPositions(ben, bian) {
    if (!bian || bian === ben) return [];
    var a = linesOf(ben), b = linesOf(bian), out = [];
    for (var i = 0; i < 6; i++) if (a[i] !== b[i]) out.push(i + 1);
    return out;
  }
  function huaJinTui(benZhi, bianZhi) {
    if (ZHI_WUXING[benZhi] !== ZHI_WUXING[bianZhi]) return '无';
    var order = { '木':['寅','卯'],'火':['巳','午'],'金':['申','酉'],'水':['亥','子'],'土':['辰','未','戌','丑'] }[ZHI_WUXING[benZhi]];
    var i = order.indexOf(benZhi);
    if (i < 0) return '无';
    if (order.length === 2) {
      if (i === 0 && order[1] === bianZhi) return '进神';
      if (i === 1 && order[0] === bianZhi) return '退神';
      return '无';
    }
    if (order[(i + 1) % order.length] === bianZhi) return '进神';
    if (order[(i - 1 + order.length) % order.length] === bianZhi) return '退神';
    return '无';
  }
  function isLiuChong(name) {
    var gz = najiaOf(name);
    return ZHI_CHONG[gz[0][1]] === gz[3][1] && ZHI_CHONG[gz[1][1]] === gz[4][1] && ZHI_CHONG[gz[2][1]] === gz[5][1];
  }
  function isLiuHe(name) {
    var gz = najiaOf(name);
    return ZHI_HE[gz[0][1]] === gz[3][1] && ZHI_HE[gz[1][1]] === gz[4][1] && ZHI_HE[gz[2][1]] === gz[5][1];
  }
  function wangShuai(yueWx, yaoWx) {
    if (yaoWx === yueWx) return '旺';
    if (WUXING_SHENG[yueWx] === yaoWx) return '相';
    if (WUXING_SHENG[yaoWx] === yueWx) return '休';
    if (WUXING_KE[yaoWx] === yueWx) return '囚';
    if (WUXING_KE[yueWx] === yaoWx) return '死';
    return '';
  }
  function changSheng(dayZhi, yaoZhi, fireEarth) {
    var cycleMap = fireEarth ? CHANG_SHENG_CYCLE_FIRE_EARTH : CHANG_SHENG_CYCLE;
    var key = ZHI_CHANG_SHENG_KEY[yaoZhi];
    var cycle = cycleMap[key];
    var idx = cycle.indexOf(dayZhi);
    return idx >= 0 ? CHANG_SHENG_STATES[idx] : '';
  }
  // 交叉长生：target 支在 base 支五行长生循环中的位置
  function changShengCross(targetZhi, baseZhi, fireEarth) {
    if (!targetZhi || !baseZhi) return '';
    var cycleMap = fireEarth ? CHANG_SHENG_CYCLE_FIRE_EARTH : CHANG_SHENG_CYCLE;
    var key = ZHI_CHANG_SHENG_KEY[baseZhi];
    var cycle = cycleMap[key];
    var idx = cycle.indexOf(targetZhi);
    return idx >= 0 ? CHANG_SHENG_STATES[idx] : '';
  }
  function changShengStages(branch, element, fireEarth) {
    var key = ZHI_CHANG_SHENG_KEY[branch] || ('阳' + element);
    var cycleMap = fireEarth ? CHANG_SHENG_CYCLE_FIRE_EARTH : CHANG_SHENG_CYCLE;
    var cycle = cycleMap[key] || cycleMap['阳水'];
    return CHANG_SHENG_STATES.map(function (state, index) { return [state,cycle[index]]; });
  }
  function relLabel(fromWx, toWx) {
    // 以 from 为主体：相生/相克/比和
    if (fromWx === toWx) return '比和';
    if (WUXING_SHENG[fromWx] === toWx) return '相生';
    if (WUXING_KE[fromWx] === toWx) return '相克';
    if (WUXING_SHENG[toWx] === fromWx) return '受生';
    if (WUXING_KE[toWx] === fromWx) return '受克';
    return '';
  }
  function shiYingRelation(shiZhi, yingZhi) {
    if (ZHI_CHONG[shiZhi] === yingZhi) return '相冲';
    if (ZHI_HE[shiZhi] === yingZhi) return '相合';
    return '无冲合';
  }

  // ==================== 用神解析 ====================
  function resolveYongShenSpecs(category, gender) {
    if (category && GENDER_MAP[category] && GENDER_MAP[category][gender]) {
      return GENDER_MAP[category][gender].slice();
    }
    var specs = YONG_SHEN_MAP[category || '其他'] || YONG_SHEN_MAP['其他'];
    return specs.slice();
  }

  // ==================== 神煞（驿马/桃花/禄神/华盖/天乙） ====================
  // 六爻盘以日支查驿马、桃花、华盖，以日干查禄神、天乙。
  var APPLY_YIMA = { '申':'寅','子':'寅','辰':'寅','寅':'申','午':'申','戌':'申',
                     '巳':'亥','酉':'亥','丑':'亥','亥':'巳','卯':'巳','未':'巳' };
  var APPLY_TAOHUA = { '申':'酉','子':'酉','辰':'酉','寅':'卯','午':'卯','戌':'卯',
                       '巳':'午','酉':'午','丑':'午','亥':'子','卯':'子','未':'子' };
  var APPLY_HUAGAI = { '申':'辰','子':'辰','辰':'辰','寅':'戌','午':'戌','戌':'戌',
                       '巳':'丑','酉':'丑','丑':'丑','亥':'未','卯':'未','未':'未' };
  // 十干禄（禄神）：甲禄寅、乙禄卯、丙戊禄巳、丁己禄午、庚禄申、辛禄酉、壬禄亥、癸禄子
  var GAN_LU = { '甲':'寅','乙':'卯','丙':'巳','戊':'巳','丁':'午','己':'午',
                 '庚':'申','辛':'酉','壬':'亥','癸':'子' };
  // 甲戊庚取丑未，辛独取寅午。
  var GAN_TIANYI = { '甲':['丑','未'],'戊':['丑','未'],'庚':['丑','未'],
                     '乙':['子','申'],'己':['子','申'],
                     '丙':['亥','酉'],'丁':['亥','酉'],
                     '壬':['卯','巳'],'癸':['卯','巳'],
                     '辛':['寅','午'] };
  var SHENSHA_MAIN = ['驿马','桃花','禄神','华盖','天乙'];
  var SHENSHA_EXTRA = [
    '将星','羊刃','红艳','文昌','天喜','天医','灾煞','红鸾','地医','劫煞','谋星','贵人','香闺','卦身','世身','胎爻','床帐',
    '沐浴','天马','皇恩','生气','死气','亡神','病符','飞符','死符','五鬼','官符','丧门','吊客','破碎','游都','血支','血忌',
    '孤辰','寡宿','月德','月合','天德','天合','天罗','地网','金舆'
  ];
  function dailyShensha(dayGan, dayZhi) {
    return {
      驿马:[APPLY_YIMA[dayZhi]], 桃花:[APPLY_TAOHUA[dayZhi]],
      禄神:[GAN_LU[dayGan]], 华盖:[APPLY_HUAGAI[dayZhi]],
      天乙:GAN_TIANYI[dayGan] || []
    };
  }
  function shenshaOfCalendar(calendar, chart) {
    var year = calendar.yearGz || '', day = calendar.dayGz || '', month = calendar.monthGz || '';
    var yearZhi = year[1], dayGan = day[0], dayZhi = day[1], monthZhi = month[1];
    var yearIndex = ZHI_LIST.indexOf(yearZhi), monthIndex = ZHI_LIST.indexOf(monthZhi), dayIndex = ZHI_LIST.indexOf(dayZhi);
    var ganIndex = GAN_LIST.indexOf(dayGan), monthNumber = monthIndex < 0 ? -1 : (monthIndex + 10) % 12;
    function offset(branch, amount) {
      var index = ZHI_LIST.indexOf(branch);
      return index < 0 ? '' : ZHI_LIST[(index + amount + 12) % 12];
    }
    // 将星、劫煞、谋星、文昌、羊刃、天医、天喜取《古筮真诠》实用型星煞。
    var trine = dayIndex % 4;
    var general = '子酉午卯'[trine];
    var red = yearIndex < 0 ? '' : ZHI_LIST[(15 - yearIndex) % 12];
    var season = Math.floor((dayIndex + 10) % 12 / 3);
    var life = offset(monthZhi,-2);
    var net = offset(dayZhi,1);
    var main = dailyShensha(dayGan,dayZhi);
    // 单列的贵人按卯至申取昼贵、酉至寅取夜贵。
    var dayNoble = '丑子亥亥丑子丑午巳巳'[ganIndex];
    var atNight = /[酉戌亥子丑寅]/.test((calendar.timeGz || '')[1] || '');
    var noble = atNight ? main.天乙.find(function (branch) { return branch !== dayNoble; }) : dayNoble;
    var result = Object.assign(main,{
      贵人:[noble],
      将星:[general], 羊刃:['卯寅午巳午巳酉申子亥'[ganIndex]],
      红艳:['午申寅未辰辰戌酉子申'[ganIndex]], 文昌:['巳午申酉申酉亥子寅卯'[ganIndex]],
      天喜:['戌丑辰未'[Math.floor(monthNumber / 3)]], 天医:[offset(monthZhi,-1)], 灾煞:[offset(general,6)],
      红鸾:[red], 劫煞:['巳寅亥申'[trine]], 谋星:['戌未辰丑'[trine]], 亡神:['亥申巳寅'[trine]],
      // 月系各煞按月建，以寅为正月。
      地医:[offset(monthZhi,2)], 生气:[life], 死气:[offset(life,6)],
      皇恩:['未酉亥丑卯巳'[monthNumber % 6]], 五鬼:[offset(monthZhi,4)],
      沐浴:[CHANG_SHENG_CYCLE[(ganIndex % 2 ? '阴' : '阳') + GAN_WUXING[dayGan]]?.[1]],
      天马:['寅辰午申戌子'[monthIndex % 6]],
      病符:[offset(yearZhi,-1)], 飞符:['巳辰卯寅丑午未申酉戌'[ganIndex]], 死符:[offset(yearZhi,5)], 官符:[offset(yearZhi,4)],
      丧门:[offset(yearZhi,2)], 吊客:[offset(yearZhi,-2)], 破碎:['巳丑酉'[dayIndex % 3]],
      // 《六壬大全》游都按日干。《星历考原》血支、血忌按月建。
      // 灵光象吉对照盘的亥月血忌取辰，其余月份沿用历例。
      游都:['丑子寅巳申'[ganIndex % 5]], 血支:[offset(monthZhi,-1)], 血忌:['丑未寅申卯酉辰戌巳辰午子'[monthNumber]],
      // 月合为月德之合，天合为天德之合。
      月德:['丙甲壬庚'[monthNumber % 4]], 月合:['辛己丁乙'[monthNumber % 4]], 天德:['丁申壬辛亥甲癸寅丙乙巳庚'[monthNumber]],
      天合:['壬巳丁丙寅己戊亥辛庚申乙'[monthNumber]],
      天罗:[net], 地网:[offset(net,6)],
      孤辰:[dayIndex < 0 ? '' : '巳申亥寅'[season]], 寡宿:[dayIndex < 0 ? '' : '丑辰未戌'[season]],
      金舆:[offset(GAN_LU[dayGan],2)]
    });
    var shi = chart && chart.lines[chart.shi - 1];
    var body = shi && ZHI_LIST[(linesOf(chart.ben)[chart.shi - 1] ? 0 : 6) + chart.shi - 1];
    var bodyElement = ZHI_WUXING[body];
    var shiBody = shi && chart.lines[ZHI_LIST.indexOf(shi.zhi) % 6];
    var bearChild = chart && WUXING_SHENG[chart.gongWuxing];
    // 《易冒》辨卦身、世身。《易隐》卷一按卦身生克取床帐、香闺，卷六按子孙五行取胎。
    result.卦身 = [body];
    result.世身 = [shiBody && shiBody.zhi];
    var elementalBranches = {木:'寅卯',火:'巳午',土:'辰戌丑未',金:'申酉',水:'亥子'};
    result.香闺 = Array.from(elementalBranches[WUXING_KE[bodyElement]] || '');
    result.床帐 = Array.from(elementalBranches[WUXING_SHENG[bodyElement]] || '');
    result.胎爻 = [{木:'酉',火:'子',土:'午',金:'卯',水:'午'}[bearChild]];
    Object.keys(result).forEach(function (name) {
      result[name] = Array.from(new Set(result[name].filter(Boolean)));
    });
    return result;
  }
  // ==================== 综合排盘 ====================
  function paipanOf(ben, bian, dayGan) {
    var g = gongInfo(ben);
    var dong = dongYaoPositions(ben, bian);
    var gzList = najiaOf(ben);
    var lqList = liuqinLines(ben);
    var lsList = liushenLines(dayGan);
    var bianGz = (bian && bian !== ben) ? najiaOf(bian) : null;
    var bianLq = bianGz ? bianGz.map(function (gz) { return liuqinOf(g.wuxing, ZHI_WUXING[gz[1]]); }) : null;
    var lines = [];
    for (var i = 0; i < 6; i++) {
      var gz = gzList[i];
      var li = {
        position: i + 1, ganZhi: gz, gan: gz[0], zhi: gz[1],
        wuxing: ZHI_WUXING[gz[1]], liuqin: lqList[i], liushen: lsList[i],
        isShi: (i + 1) === g.shi, isYing: (i + 1) === yingOf(g.shi),
        isDong: dong.indexOf(i + 1) >= 0,
        bianGanZhi: null, bianZhi: null, bianLiugin: null, huaJinTui: '无', fuYin: false, fanYin: false
      };
      // 变卦全列数据（六亲与干支，供变卦爻线展示与提示词）
      if (bianGz) {
        li.bianGanZhi = bianGz[i];
        li.bianZhi = bianGz[i][1];
        li.bianLiugin = bianLq[i];
        if (li.isDong) {
          li.huaJinTui = huaJinTui(li.zhi, li.bianZhi);
          if (li.bianZhi === li.zhi) li.fuYin = true;
          else if (ZHI_CHONG[li.zhi] === li.bianZhi) li.fanYin = true;
        }
      }
      lines.push(li);
    }
    return {
      ben: ben, bian: bian, gong: g.palace, gongWuxing: g.wuxing,
      shi: g.shi, ying: yingOf(g.shi), youhun: g.youhun, guinan: g.guinan,
      dong: dong, lines: lines,
      liuChong: isLiuChong(ben), liuHe: isLiuHe(ben)
    };
  }

  function lineFeatures(dp, yueZhi, riZhi, xunkong, fireEarth, dayGan) {
    var yueWx = ZHI_WUXING[yueZhi];
    var gods = dailyShensha(dayGan,riZhi);
    dp.lines.forEach(function (li) {
      li.xunkong = xunkong.indexOf(li.zhi) >= 0;
      li.yuePo = ZHI_CHONG[li.zhi] === yueZhi;
      li.riChong = ZHI_CHONG[li.zhi] === riZhi;
      li.ruRiMu = ZHI_MUKU[li.wuxing] === riZhi;
      li.ruYueMu = ZHI_MUKU[li.wuxing] === yueZhi;
      li.wangShuai = wangShuai(yueWx, li.wuxing);
      // 月令旺相的静爻逢日冲才直接标暗动；其余保留“日冲”，不武断定暗动或日破。
      li.anDong = !li.isDong && li.riChong && !li.yuePo &&
        (li.wangShuai === '旺' || li.wangShuai === '相');
      li.changSheng = changSheng(riZhi, li.zhi, fireEarth);
      li.shensha = SHENSHA_MAIN.filter(function (name) { return gods[name].includes(li.zhi); });
    });
  }

  function yongShenInfo(dp, yueZhi, riZhi, xunkong, specs, fireEarth) {
    var yueWx = ZHI_WUXING[yueZhi];
    var shiZhi = dp.lines[dp.shi - 1].zhi;
    var yingZhi = dp.lines[dp.ying - 1].zhi;
    var fuList = fuShenLines(dp);
    var out = { specs: specs, items: [] };
    function push(spec, position, wx, zhi, isShi, isYing, isDong, fuShen, fuGanZhi) {
      out.items.push(buildYsItem(dp, yueWx, yueZhi, riZhi, yingZhi, shiZhi, xunkong, fireEarth,
        spec, position, wx, zhi, isShi, isYing, isDong, fuShen, fuGanZhi));
    }
    specs.forEach(function (spec) {
      // 六亲类用神：每个命中爻位一行；不现则查伏神
      if (spec !== '世' && spec !== '应') {
        var matches = [];
        dp.lines.forEach(function (li) { if (li.liuqin === spec) matches.push(li); });
        if (matches.length) {
          matches.forEach(function (li) {
            push(spec, li.position, li.wuxing, li.zhi, li.isShi, li.isYing, li.isDong, false, null);
          });
          return;
        }
        var fuSrc = null;
        for (var k = 0; k < 6; k++) {
          if (fuList[k].fuLiuqin === spec && fuList[k].show) { fuSrc = fuList[k]; break; }
        }
        if (fuSrc) {
          var fuZhi = fuSrc.fuGanZhi[1];
          var fuLine = dp.lines[fuSrc.position - 1];
          push(spec, fuSrc.position, ZHI_WUXING[fuZhi], fuZhi, fuLine.isShi, fuLine.isYing,
            false, true, fuSrc.fuGanZhi);
          return;
        }
        out.items.push({ spec: spec, present: false, liuqin: spec });
        return;
      }
      // 世 / 应 用神
      var pos = spec === '世' ? dp.shi : dp.ying;
      var liS = dp.lines[pos - 1];
      push(spec, pos, liS.wuxing, liS.zhi, liS.isShi, liS.isYing, liS.isDong, false, null);
    });
    return out;
  }

  function buildYsItem(dp, yueWx, yueZhi, riZhi, yingZhi, shiZhi, xunkong, fireEarth,
                       spec, position, wx, zhi, isShi, isYing, isDong, fuShen, fuGanZhi) {
    var item = {
      spec: spec, present: true, position: position, liuqin: spec,
      wuxing: wx, isShi: !!isShi, isYing: !!isYing, fuShen: !!fuShen,
      fuGanZhi: fuGanZhi || null
    };
    item.xunkong = xunkong.indexOf(zhi) >= 0;
    item.yuePo = ZHI_CHONG[zhi] === yueZhi;
    item.riChong = ZHI_CHONG[zhi] === riZhi;
    item.dong = !!isDong;
    item.wangShuai = wangShuai(yueWx, wx);
    item.changSheng = changSheng(riZhi, zhi, fireEarth);
    item.ruMu = ZHI_MUKU[wx] === riZhi || ZHI_MUKU[wx] === yueZhi;
    item.shiChangSheng = changSheng(riZhi, shiZhi, fireEarth);
    item.yingChangSheng = changSheng(riZhi, yingZhi, fireEarth);
    item.shiAtYs = item.position === dp.shi ? '—' : changShengCross(shiZhi, zhi, fireEarth);
    item.yingAtYs = item.position === dp.ying ? '—' : changShengCross(yingZhi, zhi, fireEarth);
    item.ysAtShi = item.position === dp.shi ? '—' : changShengCross(zhi, shiZhi, fireEarth);
    item.ysAtYing = item.position === dp.ying ? '—' : changShengCross(zhi, yingZhi, fireEarth);
    item.shiAtYing = changShengCross(shiZhi, yingZhi, fireEarth);
    item.yingAtShi = changShengCross(yingZhi, shiZhi, fireEarth);
    var yuanWx = Object.keys(WUXING_SHENG).filter(function (w) { return WUXING_SHENG[w] === wx; })[0];
    var jiWx = Object.keys(WUXING_KE).filter(function (w) { return WUXING_KE[w] === wx; })[0];
    item.yuanShen = { liuqin: liuqinOf(dp.gongWuxing, yuanWx), present: false, position: null, wangShuai: '' };
    item.jiShen = { liuqin: liuqinOf(dp.gongWuxing, jiWx), present: false, position: null, wangShuai: '' };
    for (var j = 0; j < 6; j++) {
      if (!item.yuanShen.present && dp.lines[j].liuqin === item.yuanShen.liuqin) {
        item.yuanShen.present = true;
        item.yuanShen.wangShuai = wangShuai(yueWx, dp.lines[j].wuxing);
        item.yuanShen.position = j + 1;
      }
      if (!item.jiShen.present && dp.lines[j].liuqin === item.jiShen.liuqin) {
        item.jiShen.present = true;
        item.jiShen.wangShuai = wangShuai(yueWx, dp.lines[j].wuxing);
        item.jiShen.position = j + 1;
      }
    }
    return item;
  }

  function specialLabels(dp, ysInfo) {
    var labels = [];
    if (dp.liuChong) labels.push('六冲卦');
    if (dp.liuHe) labels.push('六合卦');
    if (dp.youhun) labels.push('游魂卦');
    if (dp.guinan) labels.push('归魂卦');
    if (dp.dong.length === 0) labels.push('静卦（无动爻）');
    var fuCount = 0, fanCount = 0;
    dp.lines.forEach(function (li) {
      if (!li.isDong) return;
      var qin = li.liuqin || '';
      if (li.huaJinTui === '进神') labels.push(ZHI_POS_CN[li.position] + qin + '化进');
      else if (li.huaJinTui === '退神') labels.push(ZHI_POS_CN[li.position] + qin + '化退');
      if (li.fuYin) { fuCount++; labels.push(ZHI_POS_CN[li.position] + qin + '伏吟'); }
      if (li.fanYin) { fanCount++; labels.push(ZHI_POS_CN[li.position] + qin + '反吟'); }
    });
    if (dp.dong.length > 0 && fuCount === dp.dong.length) labels.push('全卦伏吟');
    ysInfo.items.forEach(function (it) {
      if (!it.present) return;
      if (it.isShi) labels.push('用神持世');
      if (it.dong) labels.push('用神发动');
      if (it.xunkong) labels.push('用神旬空');
      if (it.yuePo) labels.push('用神月破');
      if (it.riChong) labels.push('用神日冲');
      if (it.wangShuai === '旺' || it.wangShuai === '相') labels.push('用神旺相');
      if (it.wangShuai === '休' || it.wangShuai === '囚' || it.wangShuai === '死') labels.push('用神衰（' + it.wangShuai + '）');
    });
    var uniq = [];
    labels.forEach(function (l) { if (uniq.indexOf(l) < 0) uniq.push(l); });
    return uniq;
  }

  // 24 节气中文名（万年历标注用）
  var JIEQI_24 = ['立春','雨水','惊蛰','春分','清明','谷雨','立夏','小满','芒种','夏至',
                  '小暑','大暑','立秋','处暑','白露','秋分','寒露','霜降','立冬','小雪',
                  '大雪','冬至','小寒','大寒'];
  function jieqiNear(y, mo, d, h, mi) {
    var lib = getLunarLib();
    var solarTarget = lib.Solar.fromYmdHms(y, mo, d, h, mi, 0);
    var lunar = solarTarget.getLunar();
    var table = typeof lunar.getJieQiTable === 'function' ? lunar.getJieQiTable() : {};
    var prev = null, next = null;
    Object.keys(table).forEach(function (k) {
      if (JIEQI_24.indexOf(k) < 0) return;   // 只取中文名（跳过英文键）
      var s = table[k];
      var t = lib.Solar.fromYmdHms(s.getYear(), s.getMonth(), s.getDay(), s.getHour(), s.getMinute(), 0);
      // 比较时刻（近似排序足够：同年内节气序）
      var target = solarTarget;
      var before = t.getYear() !== target.getYear() ? t.getYear() < target.getYear() : (
        t.getMonth() !== target.getMonth() ? t.getMonth() < target.getMonth() : (
        t.getDay() !== target.getDay() ? t.getDay() < target.getDay() : (
        t.getHour() !== target.getHour() ? t.getHour() < target.getHour() : t.getMinute() <= target.getMinute())));
      if (before) {
        if (!prev || (t.getYear() + t.getMonth() / 12 + t.getDay() / 365) >
                      (prev.s.getYear() + prev.s.getMonth() / 12 + prev.s.getDay() / 365)) {
          prev = { name: k, s: t };
        }
      } else {
        if (!next || (t.getYear() + t.getMonth() / 12 + t.getDay() / 365) <
                      (next.s.getYear() + next.s.getMonth() / 12 + next.s.getDay() / 365)) {
          next = { name: k, s: t };
        }
      }
    });
    var fmt = function (o) {
      if (!o) return null;
      var p = function (n) { return (n < 10 ? '0' : '') + n; };
      return { name: o.name, solar: o.s.getYear() + '-' + p(o.s.getMonth()) + '-' + p(o.s.getDay())
               + ' ' + p(o.s.getHour()) + ':' + p(o.s.getMinute()) };
    };
    return { prev: fmt(prev), next: fmt(next) };
  }
  function calendarSnapshot(lunar,y,mo,d,h,mi) {
    var xunkong = lunar.getDayXunKongExact();
    return {
      solar: y + '-' + pad2(mo) + '-' + pad2(d) + ' ' + pad2(h) + ':' + pad2(mi),
      lunar: lunar.getYearInChinese() + '年' + lunar.getMonthInChinese() + '月' + lunar.getDayInChinese(),
      week: lunar.getWeekInChinese(),
      yearGz: lunar.getYearInGanZhi(),
      monthGz: lunar.getMonthInGanZhiExact(),
      dayGz: lunar.getDayInGanZhiExact(),
      timeGz: lunar.getTimeInGanZhi(),
      dayXun: lunar.getDayXunExact(),
      xunkong: typeof xunkong === 'string' ? xunkong.split('') : xunkong
    };
  }
  function calendarOf(y, mo, d, h, mi) {
    var lunar = getLunarLib().Solar.fromYmdHms(y,mo,d,h,mi,0).getLunar();
    return Object.assign(calendarSnapshot(lunar,y,mo,d,h,mi),{
      dayCn: lunar.getDayInChinese(),
      solarTerm: lunar.getJieQi(),
      jieqi: jieqiNear(y, mo, d, h, mi)
    });
  }

  function matchingGanzhiDates(date, range, stems, branches, includeHours) {
    var dayCounts = {day:1, threeDays:3, week:7};
    var monthCounts = {month:1, threeMonths:3, year:12};
    var requireMatchingDay = !includeHours || monthCounts[range] > 1;
    var selectedStems = new Set(stems || []), selectedBranches = new Set(branches || []);
    if (!selectedStems.size && !selectedBranches.size) return [];
    function matches(gz) {
      return (!selectedStems.size || selectedStems.has(gz[0])) &&
        (!selectedBranches.size || selectedBranches.has(gz[1]));
    }
    var start = new Date(Date.UTC(date.y,date.m - 1,date.d));
    var end = new Date(start);
    if (monthCounts[range]) {
      var month = date.m - 1 + monthCounts[range];
      var lastDay = new Date(Date.UTC(date.y,month + 1,0)).getUTCDate();
      end = new Date(Date.UTC(date.y,month,Math.min(date.d,lastDay)));
    } else {
      end.setUTCDate(end.getUTCDate() + dayCounts[range]);
    }
    var Solar = getLunarLib().Solar;
    var results = [], lastPeriod;
    var hourMs = 60 * 60 * 1000;
    for (var day = start; day < end; day.setUTCDate(day.getUTCDate() + 1)) {
      var y = day.getUTCFullYear(), mo = day.getUTCMonth() + 1, d = day.getUTCDate();
      var lunar = Solar.fromYmdHms(y,mo,d,0,0,0).getLunar();
      if (requireMatchingDay && !matches(lunar.getDayInGanZhi())) continue;
      if (!includeHours) {
        results.push(y + '-' + pad2(mo) + '-' + pad2(d));
        continue;
      }
      var midnight = day.getTime();
      var firstStem = GAN_LIST.indexOf(lunar.getTimeInGanZhi()[0]);
      for (var i = 0; i <= 12; i++) {
        // 从零点的子时起逐时辰推干，23 点为下一子时。
        var gz = GAN_LIST[(firstStem + i) % GAN_LIST.length] + ZHI_LIST[i % ZHI_LIST.length];
        if (!matches(gz)) continue;
        var hour = i === 0 ? 0 : 2 * i - 1;
        var from = midnight + hour * hourMs;
        var to = midnight + Math.min(24,i === 0 ? 1 : hour + 2) * hourMs;
        // 跨午夜的同一个子时合并，首尾按所选公历范围截取。
        if (lastPeriod && lastPeriod.ganzhi === gz && lastPeriod.to === from) lastPeriod.to = to;
        else {
          lastPeriod = {from:from,to:to,ganzhi:gz};
          results.push(lastPeriod);
        }
      }
    }
    return results.map(function (entry) {
      if (typeof entry === 'string') return entry;
      var from = new Date(entry.from).toISOString().slice(0,16);
      var to = new Date(entry.to).toISOString().slice(0,16);
      var endLabel = from.slice(0,10) === to.slice(0,10) ? to.slice(11) : to.replace('T',' ');
      return from.replace('T',' ') + '—' + endLabel;
    });
  }

  // ==================== 主入口 ====================
  var LINES_TO_NAME = {};
  (function () {
    CANONICAL_NAMES.forEach(function (name) {
      LINES_TO_NAME[linesOf(name).join('')] = name;
    });
  })();
  function nameFromLines(arr) {
    if (!arr || arr.length !== 6) return null;
    return LINES_TO_NAME[arr.join('')] || null;
  }

  // ==================== 伏神（本宫首卦对应爻位的六亲/干支） ====================
  var PALACE_HEAD = { '乾宫':'乾为天','兑宫':'兑为泽','离宫':'离为火','震宫':'震为雷',
                      '巽宫':'巽为风','坎宫':'坎为水','艮宫':'艮为山','坤宫':'坤为地' };
  function fuShenLines(dp) {
    var head = PALACE_HEAD[dp.gong];
    var gzList = najiaOf(head);
    var lqList = liuqinLines(head);
    var present = {};
    dp.lines.forEach(function (li) { present[li.liuqin] = true; });
    return dp.lines.map(function (li, i) {
      return {
        position: li.position,
        fuLiuqin: lqList[i],
        fuGanZhi: gzList[i],
        show: !present[lqList[i]]   // 仅当伏神六亲在本卦不现时标注
      };
    });
  }

  // ==================== 起卦模式 ====================
  // 先天八卦数：乾1 兑2 离3 震4 巽5 坎6 艮7 坤8
  var XIAN_TIAN = ['乾', '兑', '离', '震', '巽', '坎', '艮', '坤'];
  function trigramFromNum(n) {
    var idx = ((n - 1) % 8 + 8) % 8;
    return XIAN_TIAN[idx];
  }
  function hexFromTrigrams(upper, lower) {
    for (var i = 0; i < CANONICAL_NAMES.length; i++) {
      var n = CANONICAL_NAMES[i];
      var ul = GUA_UPPER_LOWER[n];
      if (ul[0] === upper && ul[1] === lower) return n;
    }
    return null;
  }
  function dongFromNum(n) { return ((n - 1) % 6 + 6) % 6 + 1; }
  var TIME_CAST_HINT = '月数和日数用农历。\n' +
    '上卦取（年支数＋月数＋日数）除以8的余数。\n' +
    '下卦取（年支数＋月数＋日数＋时支数）除以8的余数。\n' +
    '动爻取（年支数＋月数＋日数＋时支数）除以6的余数。';
  function meihuaTime(y, mo, d, h, mi) {
    var lunar = getLunarLib().Solar.fromYmdHms(y, mo, d, h, mi, 0).getLunar();
    var yearN = ZHI_LIST.indexOf(lunar.getYearZhi()) + 1;
    var monthN = Math.abs(lunar.getMonth()); // 农历库用负数标记闰月，起卦取该月的月数。
    var dayN = lunar.getDay();
    var timeN = ZHI_LIST.indexOf(lunar.getTimeZhi()) + 1;
    var dateSum = yearN + monthN + dayN;
    var timeSum = dateSum + timeN;
    var shangN = dateSum % 8 || 8;
    var xiaN = timeSum % 8 || 8;
    var dongN = dongFromNum(timeSum);
    return {
      ben: hexFromTrigrams(trigramFromNum(shangN), trigramFromNum(xiaN)),
      dong: [dongN],
      note: TIME_CAST_HINT + '\n年支数' + yearN + '，月数' + monthN + '，日数' + dayN + '，时支数' + timeN
        + '。上卦' + shangN + '（' + trigramFromNum(shangN) + '），下卦' + xiaN + '（'
        + trigramFromNum(xiaN) + '），动爻' + dongN + '。'
    };
  }
  // 数字起卦1分别取前两数定上下卦，第三数或前两数之和定动爻。
  function numQigua(a, b, c) {
    var shangN = a % 8 || 8;
    var xiaN = b % 8 || 8;
    var dongN = (c !== undefined && c !== null && c !== '') ? (c % 6 || 6) : (((a + b) % 6) || 6);
    return {
      ben: hexFromTrigrams(trigramFromNum(shangN), trigramFromNum(xiaN)),
      dong: [dongN],
      note: '数字起卦1。第一数' + a + '，第二数' + b + '，上卦' + shangN + '（' + trigramFromNum(shangN)
        + '），下卦' + xiaN + '（' + trigramFromNum(xiaN) + '），动爻' + dongN + '。卦除以8，爻除以6。'
    };
  }
  // 自动起卦：随机六爻 + 随机 0~2 个动爻
  function randomGua() {
    var lines = [];
    for (var i = 0; i < 6; i++) lines.push(Math.random() < 0.5 ? 1 : 0);
    var dong = [];
    var k = Math.floor(Math.random() * 3);
    for (var j = 0; j < k; j++) {
      var p = Math.floor(Math.random() * 6) + 1;
      if (dong.indexOf(p) < 0) dong.push(p);
    }
    return manualGua(lines, dong);
  }
  // 手动起卦：爻条 + 动爻位 -> 本卦/变卦（变卦=动爻位翻转）
  function manualGua(lines, dongPositions) {
    var ben = nameFromLines(lines);
    if (!ben) return { error: '六爻组合无法构成卦象' };
    var bianLines = lines.slice();
    (dongPositions || []).forEach(function (p) { bianLines[p - 1] = 1 - bianLines[p - 1]; });
    return { ben: ben, bian: nameFromLines(bianLines), dong: (dongPositions || []).slice() };
  }

  // 数字起卦2按位分两段，奇数位时后段多一位。各段数位求和，取卦数后与时支数合计定动爻。
  function numQigua2(s, timeZhi) {
    var str = String(s || '').replace(/\s+/g, '');
    if (!str || !/^\d+$/.test(str)) return { error: '请输入数字' };
    var n = str.length;
    var half = Math.floor(n / 2);          // 奇数位：前半少一个
    var first = str.slice(0, half), second = str.slice(half);
    var sumD = function (x) { var t = 0; for (var i = 0; i < x.length; i++) t += parseInt(x[i], 10) || 0; return t; };
    var s1 = sumD(first), s2 = sumD(second);
    var shangN = s1 % 8 || 8;
    var xiaN = s2 % 8 || 8;
    var timeN = typeof timeZhi === 'number' ? timeZhi : 0;
    var dongN = (shangN + xiaN + timeN) % 6 || 6;
    return {
      ben: hexFromTrigrams(trigramFromNum(shangN), trigramFromNum(xiaN)),
      dong: [dongN],
      note: '数字起卦2。前段' + half + '位，数字之和' + s1 + '，上卦' + shangN + '（' + trigramFromNum(shangN)
        + '）。后段' + (n - half) + '位，数字之和' + s2 + '，下卦' + xiaN + '（' + trigramFromNum(xiaN)
        + '）。时辰数' + timeN + '，动爻' + dongN + '。卦除以8，爻除以6。'
    };
  }
  // 时辰地支序数（子1..亥12）
  function timeZhiNum(y, mo, d, h, mi) {
    var lunar = getLunarLib().Solar.fromYmdHms(y, mo, d, h, mi, 0).getLunar();
    return ZHI_LIST.indexOf(lunar.getTimeZhi()) + 1;
  }

  // ==================== 卦名拼音检索 ====================
  var PINYIN = {
    '乾为天':'qian qianweitian','坤为地':'kun kunweidi','水雷屯':'tun shuileitun','山水蒙':'meng shanshuimeng',
    '水天需':'xu shuitianxu','天水讼':'song tianshuisong','地水师':'shi dishuishi','水地比':'bi shuidibi',
    '风天小畜':'xiaochu fengtianxiaochu','天泽履':'lv tianzelv','地天泰':'tai ditiantai','天地否':'pi tiandipi',
    '天火同人':'tongren tianhuotongren','火天大有':'dayou huotiandayou','地山谦':'qian dishanqian','雷地豫':'yu leidiyu',
    '泽雷随':'sui zeleisui','山风蛊':'gu shanfenggu','地泽临':'lin dizelin','风地观':'guan fengdiguan',
    '火雷噬嗑':'shike huoleishike','山火贲':'bi shanhuobi','山地剥':'bo shandibo','地雷复':'fu dileifu',
    '天雷无妄':'wuwang tianleiwuwang','山天大畜':'dachu shantiandachu','山雷颐':'yi shanleiyi','泽风大过':'daguo zefengdaguo',
    '坎为水':'kan kanweishui','离为火':'li liweihuo','泽山咸':'xian zeshanxian','雷风恒':'heng leifengheng',
    '天山遁':'dun tianshandun','雷天大壮':'dazhuang leitiandazhuang','火地晋':'jin huodijin','地火明夷':'mingyi dihuomingyi',
    '风火家人':'jiaren fenghuojiaren','火泽睽':'kui huozekui','水山蹇':'jian shuishanjian','雷水解':'jie leishuijie',
    '山泽损':'sun shanzesun','风雷益':'yi fengleiyi','泽天夬':'guai zetianguai','天风姤':'gou tianfenggou',
    '泽地萃':'cui zedicui','地风升':'sheng difengsheng','泽水困':'kun zeshui kun','水风井':'jing shuifengjing',
    '泽火革':'ge zehuoge','火风鼎':'ding huofengding','震为雷':'zhen zhenweilei','艮为山':'gen genweishan',
    '风山渐':'jian fengshanjian','雷泽归妹':'guimei leizeguimei','雷火丰':'feng leihuofeng','火山旅':'lv huoshanlv',
    '巽为风':'xun xunweifeng','兑为泽':'dui duiweize','风水涣':'huan fengshuihuan','水泽节':'jie shuizejie',
    '风泽中孚':'zhongfu fengzezhongfu','雷山小过':'xiaoguo leishanxiaoguo','水火既济':'jiji shuihuo jiji','火水未济':'weiji huoshuiweiji'
  };
  function searchGua(q) {
    var s = String(q || '').trim().toLowerCase().replace(/\s+/g, '');
    if (!s) return [];
    var out = [];
    for (var i = 0; i < CANONICAL_NAMES.length; i++) {
      var n = CANONICAL_NAMES[i];
      var py = (PINYIN[n] || '').replace(/\s+/g, ' ');
      var shortPy = py.split(' ')[0];
      var fullPy = py.split(' ').slice(1).join(' ') || shortPy;
      if (fullPy.indexOf(s) === 0 || shortPy.indexOf(s) === 0 ||
          fullPy.indexOf(s) >= 0 && s.length >= 3) {
        out.push({ name: n, pinyin: py });
      }
      if (out.length >= 8) break;
    }
    return out;
  }

  function compute(y, mo, d, h, mi, benRaw, bianRaw, categoryRaw, genderStr, opts) {
    opts = opts || {};
    var fireEarth = !!opts.fireEarth;
    var method = opts.method || '';
    // 性别归一：表格 0/1 映射为 男/女（断卦提示词、用神性别口径一致）
    if (genderStr === '0') genderStr = '男';
    else if (genderStr === '1') genderStr = '女';
    var ben = normalizeGua(benRaw);
    if (!ben.valid) return { error: '本卦名无法识别：' + benRaw };
    var bian = normalizeGua(bianRaw);
    var isDongUnknown = !bian.valid;
    // 手动模式：由动爻位推导变卦（覆盖输入变卦；无动爻则为静卦，不显示变卦）
    var dongOverride = opts.dongOverride;
    if (dongOverride && dongOverride.length >= 0 && bian.valid === false) {
      if (!dongOverride.length) {
        bian = { name: null, valid: false };
        isDongUnknown = false;
      } else {
        var mg = manualGua(linesOf(ben.name), dongOverride);
        if (mg.bian) {
          bian = { name: mg.bian, valid: true };
          isDongUnknown = false;
        }
      }
    }

    var lunar = getLunarLib().Solar.fromYmdHms(y,mo,d,h,mi,0).getLunar();
    var calendar = calendarSnapshot(lunar,y,mo,d,h,mi);
    var dayGan = calendar.dayGz[0];
    var dp = paipanOf(ben.name, bian.valid && bian.name !== ben.name ? bian.name : null, dayGan);
    var xunkong = calendar.xunkong, yueZhi = calendar.monthGz[1], riZhi = calendar.dayGz[1];
    lineFeatures(dp,yueZhi,riZhi,xunkong,fireEarth,dayGan);

    var category = normalizeCategory(categoryRaw, opts.customCats);
    var specs = opts.yongShenOverride && opts.yongShenOverride.length
      ? opts.yongShenOverride.slice()
      : resolveYongShenSpecs(category, genderStr);
    var ysInfo = yongShenInfo(dp, yueZhi, riZhi, xunkong, specs, fireEarth);

    // 世应/用神关系
    var shiLi = dp.lines[dp.shi - 1];
    var yingLi = dp.lines[dp.ying - 1];
    var relations = {
      shiYing: shiYingRelation(shiLi.zhi, yingLi.zhi),
      shiYingShengKe: relLabel(shiLi.wuxing, yingLi.wuxing)
    };
    ysInfo.items.forEach(function (it) {
      if (!it.present) return;
      it.relShi = relLabel(shiLi.wuxing, it.wuxing);   // 以世为主体
      it.relYing = relLabel(yingLi.wuxing, it.wuxing); // 以应为主体
    });

    var specials = specialLabels(dp, ysInfo);
    var result = {
      calendar: calendar,
      benName: ben.name, bianName: dp.bian,
      isDongUnknown: isDongUnknown,
      fireEarth: fireEarth,
      paipan: dp,
      yongShen: ysInfo,
      relations: relations,
      specials: specials,
      fuShen: fuShenLines(dp),
      mode: opts.mode || '',
      modeNote: opts.modeNote || '',
      question: opts.question || '',
      categoryNorm: category,
      gender: genderStr || '',
      method: method
    };
    try { result.prompt = buildPrompt(result, categoryRaw, genderStr); } catch (e) { result.prompt = ''; }
    return result;
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  // ==================== AI 提示词 ====================
  function hasUnrecordedMovingLines(result) {
    // 旧版手动静卦曾被标为未知，手动录入仍记录了全部爻线。
    return !!result.isDongUnknown && result.mode !== 'manual';
  }
  function formatVisualChart(result, options) {
    options = options || {};
    var chart = result.paipan, cal = result.calendar;
    var lines = [cal.solar + (result.method ? '　' + result.method : ''),
      cal.yearGz + '年　' + cal.monthGz + '月　' + cal.dayGz + '日　' + cal.timeGz + '时'];
    if (options.person || result.gender) lines.push([options.person,result.gender].filter(Boolean).join('　'));
    if (result.categoryNorm || result.question) lines.push([result.categoryNorm,result.question].filter(Boolean).join('　'));
    function fit(text,width) { return text + '　'.repeat(Math.max(0,width - Array.from(text).length)); }
    function bar(bit) { return bit ? '■■■■■' : '■■　■■'; }
    var mainBits = linesOf(chart.ben);
    if (options.meihua) {
      var plum = meihuaChart(chart), shapes = plum.names.map(linesOf);
      lines.push('', '　　' + Array.from('本互变错综').map(function (label) { return fit(label + '卦',6); }).join(''));
      for (var i = 5; i >= 0; i--) {
        var role = i === 4 ? plum.upperRole : i === 1 ? plum.lowerRole : '　';
        lines.push(role + '　' + shapes.map(function (shape) { return fit(bar(shape[i]),6); }).join(''));
      }
      lines.push('　　' + plum.names.map(function (name) { return fit(name,6); }).join(''));
    } else {
      var changedBits = chart.bian && chart.bian !== chart.ben ? linesOf(chart.bian) : null;
      function title(name, info) {
        var flags = [info.guinan && '归魂',info.youhun && '游魂',info.liuChong && '六冲',info.liuHe && '六合'].filter(Boolean);
        return name + (flags.length ? '（' + flags.join('、') + '）' : '');
      }
      var changedTitle = changedBits ? title(chart.bian,paipanOf(chart.bian,null,'')) : '';
      lines.push('日空：' + (cal.xunkong || []).join('、'));
      lines.push('',fit(title(chart.ben,chart),16) + changedTitle);
      chart.lines.slice().reverse().forEach(function (line) {
        var index = line.position - 1, hidden = (result.fuShen || [])[index];
        var left = fit(line.liushen || '',3) + fit(line.liuqin + line.ganZhi,5) +
          bar(mainBits[index]) + fit(line.isShi ? '世' : line.isYing ? '应' : '',1) +
          fit(line.isDong ? (mainBits[index] ? '○' : '×') : '',2);
        var right = changedBits ? fit((line.bianLiugin || '') + (line.bianGanZhi || ''),5) + bar(changedBits[index]) : '';
        var hiddenLabel = hidden && hidden.show ? '　伏神：' + hidden.fuLiuqin + hidden.fuGanZhi : '';
        lines.push((left + right).trimEnd() + hiddenLabel);
      });
    }
    return lines.map(function (line) { return line.trimEnd(); }).join('\n');
  }
  function buildPrompt(r, categoryRaw, genderStr, options) {
    var calendar = r.calendar, chart = r.paipan;
    options = options || {};
    var castTime = '起卦时间：公历 ' + calendar.solar + '（' + calendar.yearGz + '年 ' + calendar.monthGz + '月 ' +
      calendar.dayGz + '日 ' + calendar.timeGz + '时）';
    var gender = genderStr || r.gender;
    var category = r.categoryNorm || categoryRaw;
    var changed = chart.bian && chart.bian !== chart.ben;
    var unknown = hasUnrecordedMovingLines(r);
    var lines;
    if (options.meihua) {
      lines = ['请用梅花易数解卦，直接回答占问。先给结论，再结合体用、生克和卦象说明依据。', '', '【起卦信息】', castTime];
      if (r.question) lines.push('问题：' + r.question);
      var context = [];
      if (category && category !== '未注明') context.push('占问种类：' + category);
      if (options.person) context.push('求测人：' + options.person);
      if (gender) context.push('求测者性别：' + gender);
      if (r.method) context.push('起卦方式：' + r.method);
      if (context.length) lines.push(context.join('　'));
      var plum = meihuaChart(chart);
      var moving = chart.lines.filter(function (line) { return line.isDong; });
      plum.names.forEach(function (name,index) {
        if (index === 2 && !changed) return;
        var pair = GUA_UPPER_LOWER[name];
        lines.push('本互变错综'[index] + '卦：' + name + '（上' + pair[0] + TRIGRAM_ELEMENT[pair[0]] +
          '，下' + pair[1] + TRIGRAM_ELEMENT[pair[1]] + '）');
      });
      if (moving.length && (moving.every(function (line) { return line.position <= 3; }) ||
          moving.every(function (line) { return line.position >= 4; }))) {
        var trigrams = GUA_UPPER_LOWER[chart.ben];
        var body = trigrams[plum.upperRole === '体' ? 0 : 1];
        var use = trigrams[plum.upperRole === '用' ? 0 : 1];
        lines.push('体：' + body + TRIGRAM_ELEMENT[body] + '　用：' + use + TRIGRAM_ELEMENT[use]);
      }
      if (moving.length) lines.push('动爻：' + moving.map(function (line) { return ZHI_POS_CN[line.position]; }).join('、'));
      else lines.push(unknown ? '动爻未记录' : '静卦');
      return lines.join('\n');
    }
    lines = ['【起卦信息】', '- ' + castTime, '- 问题：' + (r.question || ''),
      '- 占问种类：' + (category || '未注明'), '- 求测人：' + (options.person || ''),
      '- 求测者性别：' + (gender || ''), '- 起卦方式：' + (r.method || ''), '', '【历法】'];
    var spirits = dailyShensha(calendar.dayGz[0],calendar.dayGz[1]);
    lines.push('- ' + (calendar.dayXun ? '日旬 ' + calendar.dayXun.replace(/旬$/,'') + '旬，' : '') +
      '旬空：' + ((calendar.xunkong || []).join('、') || '无'));
    lines.push('- 神煞：' + SHENSHA_MAIN.map(function (name) {
      return name + '：' + (spirits[name].filter(Boolean).join('') || '无');
    }).join(' '));
    var flags = [chart.liuChong && '六冲',chart.liuHe && '六合',chart.youhun && '游魂',chart.guinan && '归魂'].filter(Boolean);
    lines.push('','【卦盘】本卦 ' + chart.ben + (flags.length ? '（' + flags.join('、') + '）' : '') +
      (changed ? ' → 变卦 ' + chart.bian : unknown ? '（动爻未记录）' : '（静卦）'));
    var shi = chart.lines[chart.shi - 1], ying = chart.lines[chart.ying - 1];
    if (shi && ying) {
      var direction = {'相生':'世生应','相克':'世克应','受生':'应生世','受克':'应克世','比和':'世应比和'};
      var branchRelation = shiYingRelation(shi.zhi,ying.zhi);
      var relations = [direction[relLabel(shi.wuxing,ying.wuxing)],branchRelation !== '无冲合' && '世应' + branchRelation].filter(Boolean);
      lines.push('- 世在' + ZHI_POS_CN[chart.shi] + '，应在' + ZHI_POS_CN[chart.ying] +
        (relations.length ? '；' + relations.join('，') : ''));
    }
    var baseLines = linesOf(chart.ben);
    chart.lines.forEach(function (line) {
      var entry = '- ' + ZHI_POS_CN[line.position] + '：' + [line.liushen,line.liuqin,line.ganZhi].join(' ') +
        (line.wuxing ? '（' + line.wuxing + '）' : '');
      if (line.isShi) entry += '【世】';
      if (line.isYing) entry += '【应】';
      if (line.isDong) entry += (baseLines[line.position - 1] ? ' ○动' : ' ×动') +
        (line.bianGanZhi ? '化' + line.bianGanZhi + line.bianLiugin : '');
      var hidden = (r.fuShen || [])[line.position - 1];
      if (hidden && hidden.show) entry += '，伏神：' + hidden.fuLiuqin + ' ' + hidden.fuGanZhi;
      lines.push(entry);
    });
    if (changed) {
      var changedLines = chart.lines.map(function (line) {
        return [ZHI_POS_CN[line.position],line.bianLiugin,line.bianGanZhi].join(' ');
      });
      lines.push('- 变卦 ' + chart.bian + ' 六爻：' + changedLines.join('、'));
    }
    lines.push('','【用神】');
    function supportingSpirit(label,item) {
      if (!item) return '';
      return label + '（' + item.liuqin + '）' + (item.present
        ? '现于' + ZHI_POS_CN[item.position] + (item.wangShuai ? '，旺衰：' + item.wangShuai : '')
        : '不现');
    }
    r.yongShen.items.forEach(function (item) {
      var label = '- 用神（' + item.liuqin + '）';
      if (!item.present) { lines.push(label + '不现'); return; }
      var branch = item.fuShen ? (item.fuGanZhi || '')[1] : chart.lines[item.position - 1]?.zhi;
      var stage = branch ? changSheng(calendar.dayGz[1],branch,r.fireEarth) : '';
      var details = [(item.fuShen ? '伏于' : '现于') + ZHI_POS_CN[item.position] + ' ' + item.wuxing + '五行'];
      if (shi && (item.fuShen || item.position !== chart.shi)) details.push('与世爻：' + relLabel(item.wuxing,shi.wuxing));
      if (ying && (item.fuShen || item.position !== chart.ying)) details.push('与应爻：' + relLabel(item.wuxing,ying.wuxing));
      if (item.wangShuai) details.push('旺衰：' + item.wangShuai);
      if (stage) details.push('十二长生：' + stage);
      lines.push(label + details.join('；'));
      var support = [supportingSpirit('元神',item.yuanShen),supportingSpirit('忌神',item.jiShen)].filter(Boolean);
      if (support.length) lines.push('- ' + support.join('；'));
    });
    var specials = (r.specials || []).filter(function (label) { return label !== '静卦（无动爻）'; });
    lines.push('','【特殊提示】');
    (specials.length ? specials : ['无']).forEach(function (label) { lines.push('- ' + label); });
    lines.push('','【请求】','请作为六爻卦师，根据以上排盘信息为我断卦：先说明用神取法与旺衰，再综合世应关系、动爻变化、旬空月破与生克给出判断，并说明主要依据。');
    return lines.join('\n');
  }

  // ==================== 导出 ====================
  var PAI = {
    compute: compute,
    buildPrompt: buildPrompt,
    formatVisualChart: formatVisualChart,
    hasUnrecordedMovingLines: hasUnrecordedMovingLines,
    normalizeGua: normalizeGua,
    normalizeCategory: normalizeCategory,
    resolveYongShenSpecs: resolveYongShenSpecs,
    nameFromLines: nameFromLines,
    linesOf: linesOf,
    meihuaChart: meihuaChart,
    meihuaTime: meihuaTime,
    timeCastHint: TIME_CAST_HINT,
    numQigua: numQigua,
    numQigua2: numQigua2,
    timeZhiNum: timeZhiNum,
    randomGua: randomGua,
    manualGua: manualGua,
    searchGua: searchGua,
    fuShenLines: fuShenLines,
    paipanOf: paipanOf,
    calendarOf: calendarOf,
    matchingGanzhiDates: matchingGanzhiDates,
    shenshaOfCalendar: shenshaOfCalendar,
    najiaDetails: najiaDetails,
    jieqiNear: jieqiNear,
    gongInfo: gongInfo,
    changShengCross: changShengCross,
    changShengStages: changShengStages,
    constants: {
      TRIGRAM_ELEMENT: TRIGRAM_ELEMENT,
      GAN_WUXING: GAN_WUXING,
      ZHI_WUXING: ZHI_WUXING,
      CANONICAL_NAMES: CANONICAL_NAMES,
      GUA_LOOKUP: GUA_LOOKUP,
      SHORT_NAMES: SHORT_NAMES,
      GUA_UPPER_LOWER: GUA_UPPER_LOWER,
      ZHI_LIST: ZHI_LIST,
      GAN_LIST: GAN_LIST,
      SHENSHA_MAIN: SHENSHA_MAIN,
      SHENSHA_EXTRA: SHENSHA_EXTRA,
      ZHI_CHONG: ZHI_CHONG,
      CHANG_SHENG_CYCLE: CHANG_SHENG_CYCLE
    }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = PAI;
  if (typeof globalThis !== 'undefined') globalThis.PAI = PAI;
})();

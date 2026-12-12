'use strict';

window.Everwas = (() => {
  const brand = '物有始终 Everwas';
  const preference = 'everwas-terminology';
  const copy = {
    archivedTab: ['已纪念', '墓园'],
    activeStatus: ['陪伴中', '在世'],
    archivedStatus: ['已纪念', '去世'],
    archiveAction: ['留下纪念', '归档'],
    archiveWithCard: ['留下纪念并生成纪念卡', '归档并生成纪念卡'],
    resumeAction: ['继续陪伴', '复活'],
    resumeTitle: ['继续陪伴？', '复活物品？'],
    resumeDescription: [
      '物品将回到陪伴中，告别日期、时间、物品去向和纪念寄语会被清除。',
      '将恢复为在世，清除告别日期、时间、最终结局和悼词。'
    ],
    tribute: ['纪念寄语', '悼词'],
    outcome: ['物品去向', '最终结局'],
    collageAction: ['生成纪念合照', '生成墓园'],
    collageTitle: ['纪念合照', '墓园合照'],
    calendarTitle: ['告别日历', '物品安葬日历'],
    calendarLegend: ['每日告别件数', '每日安葬件数'],
    outcomeStats: ['物品去向统计', '物品结局统计'],
    averageDuration: ['平均陪伴时长', '平均寿命'],
    durationDistribution: ['陪伴时长分布', '物品生命周期分布'],
    albumSection: ['这一年的回忆', '这一年的告别'],
    emptyArchived: ['暂无已纪念的物品', '墓园里还没有物品'],
    emptyAlbum: ['为一件物品留下纪念，开启第一本年鉴', '归档一件物品，开启第一本年鉴']
  };
  let mode = 'memorial';
  try {
    if (localStorage.getItem(preference) === 'graveyard') mode = 'graveyard';
  } catch {}

  function t(key) {
    return copy[key][mode === 'graveyard' ? 1 : 0];
  }

  function setTerminology(next) {
    if (next !== 'memorial' && next !== 'graveyard') throw new RangeError('未知的显示用语。');
    if (next === mode) return;
    mode = next;
    try { localStorage.setItem(preference, mode); } catch {}
    window.dispatchEvent(new Event('terminologychange'));
  }

  return { brand, t, setTerminology, get terminology() { return mode; } };
})();

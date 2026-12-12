'use strict';
(() => {
  const { brand, t, setTerminology } = Everwas;
  const $ = (s) => document.querySelector(s);
  const esc = (v) =>
    String(v ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
    );
  const paths = {
    settings:
      '<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="9" cy="6" r="2" fill="currentColor"/><circle cx="15" cy="12" r="2" fill="currentColor"/><circle cx="8" cy="18" r="2" fill="currentColor"/>',
    garden:
      '<path d="M3 20h18M5 20v-8a7 7 0 0 1 14 0v8M12 19v-6m0 2c-3 0-5-2-5-4 3 0 5 2 5 4Zm0-2c0-3 2-5 5-6 0 3-2 5-5 6Z"/>',
    archive: '<rect x="3.5" y="6" width="17" height="14" rx="2.5"/><path d="M3.5 10h17m-11 4h5M7 6V3.8h10V6"/>',
    stats: '<path d="M4 20h17M6 16v-4m6 4V4m6 12V8"/>',
    album:
      '<path d="M12 6.5C9 4.5 5 4 2.5 5.4V19c3-1.4 6.7-.8 9.5 1 2.8-1.8 6.5-2.4 9.5-1V5.4C19 4 15 4.5 12 6.5Zm0 0V20"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    down: '<path d="m7 9 5 5 5-5"/>',
    right: '<path d="m9 5 7 7-7 7"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.4"/><rect x="14" y="3" width="7" height="7" rx="1.4"/><rect x="3" y="14" width="7" height="7" rx="1.4"/><rect x="14" y="14" width="7" height="7" rx="1.4"/>',
    list: '<path d="M8 6h12M8 12h12M8 18h12M3.5 6H4m-.5 6H4m-.5 6H4"/>',
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.7 4.7"/>',
    leaf: '<path d="M19 3c1 9-1.5 14.5-8.3 14.5-3.7 0-6.2-2.3-6.2-5.6C4.5 6.5 11 4.5 19 3Z"/><path d="M3.5 21c2-5 5.3-8.8 11-12.6"/>',
    layers: '<path d="m12 3 9 5-9 4.8L3 8Zm-9 9 9 5 9-5m-18 4 9 5 9-5"/>',
    clock: '<circle cx="12" cy="12" r="8.6"/><path d="M12 7v5l3.5 2"/>',
    upload: '<path d="M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5"/>',
    download: '<path d="M12 3v13m-5-5 5 5 5-5M4 16v5h16v-5"/>',
    sort: '<path d="M3 6h18M3 12h12M3 18h6"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
    folderAdd:
      '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Zm9 3v6m-3-3h6"/>',
    left: '<path d="m15 5-7 7 7 7"/>',
  };
  const icon = (key, size = 20) =>
    '<svg aria-hidden="true" width="' +
    size +
    '" height="' +
    size +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
    (paths[key] || '') +
    '</svg>';
  const pages = { archive: '档案', stats: '统计', album: '年鉴', settings: '设置' };
  let page = 'archive',
    real = [],
    category = '',
    layout = 'grid',
    sort = 'recent',
    query = '',
    searching = false,
    status = 'grave',
    year = '',
    ready = false;
  const main = $('#main'),
    menu = $('#space-dialog');
  const readPref = (k) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  };
  const savePref = (k, v) => {
    try {
      localStorage.setItem(k, v);
    } catch {}
  };
  let photoGray = Math.min(100, Math.max(0, Math.round(Number(readPref('garden-photo-gray')) || 0)));
  function displayPhotoFilter() {
    document.documentElement.style.setProperty('--photo-grayscale', String(photoGray / 100));
    const value = $('#photo-filter-value');
    if (value) value.textContent = photoGray === 0 ? '原色' : photoGray + '%';
  }
  displayPhotoFilter();
  let archiveFolder = '',
    statGroup = '',
    statFolder = '';
  function selector(id, title, choices, value, all) {
    return (
      '<label class="scope">' +
      esc(title) +
      '<select id="' +
      id +
      '"><option value="">' +
      esc(all) +
      '</option>' +
      choices
        .map(
          ([key, name]) =>
            '<option value="' + esc(key) + '" ' + (key === value ? 'selected' : '') + '>' + esc(name) + '</option>'
        )
        .join('') +
      '</select></label>'
    );
  }
  const pairs = (a) => a.map((x) => [x, x]);
  const stamp = (s) => String(s || '日期未知').replace(/-/g, '.');
  const dayCount = (r) => Records.days(r);
  const duration = (d) =>
    d === null ? '未知' : d < 365 ? d + ' 天' : Math.round((d / 365.2425) * 10) / 10 + ' 年';
  const spanLabel = (r) => duration(dayCount(r));
  const picture = Records.coverSource;
  const photo = (r, cls = '') =>
    picture(r)
      ? '<img class="' + cls + '" alt="" loading="lazy" decoding="async" data-photo="' + esc(r.id) + '">'
      : '<div class="no-photo ' + cls + '">' + icon('leaf', 40) + '</div>';

  // Keep large base64 strings out of the HTML parser, especially during search.
  function loadPhotos(container) {
    const images = container.querySelectorAll('img[data-photo]');
    if (!images.length) return;
    const sources = new Map(real.map((r) => [r.id, r]));
    for (const img of images) {
      img.onerror = () => {
        img.style.display = 'none';
      };
      img.src = picture(sources.get(img.dataset.photo));
    }
  }
  const recentDate = (r) => (Records.archived(r) ? r.ended : r.bought) || '';
  function sorted(list, mode = 'recent') {
    return [...list].sort((a, b) => {
      if (mode === 'long') {
        const delta = (dayCount(b) ?? -1) - (dayCount(a) ?? -1);
        if (delta) return delta;
      }
      return (
        recentDate(b).localeCompare(recentDate(a)) ||
        ((Records.archived(b) ? b.endTime : b.birthTime) || '').localeCompare(
          (Records.archived(a) ? a.endTime : a.birthTime) || ''
        )
      );
    });
  }
  function nav() {
    const bar = $('.main-nav');
    if (!bar.children.length)
      bar.innerHTML = Object.entries(pages)
        .map(
          ([key, label]) =>
            '<button data-page="' + key + '">' + icon(key, 21) + '<span>' + label + '</span></button>'
        )
        .join('');
    for (const [index, b] of Array.from(bar.children).entries()) {
      const active = b.dataset.page === page;
      b.classList.toggle('selected', active);
      if (active) {
        bar.style.setProperty('--position', index);
        b.setAttribute('aria-current', 'page');
      } else b.removeAttribute('aria-current');
    }
  }
  function heading(title, meta = '') {
    return '<div class="page-heading"><h1>' + title + '</h1>' + meta + '</div>';
  }
  function empty(title, action = '', hint = '') {
    return (
      '<section class="empty"><div class="keepsake" aria-hidden="true"><div></div><div></div>' +
      '<svg viewBox="0 0 124 140" fill="none"><rect x="9" y="9" width="106" height="102" rx="3" fill="#ececeb"/>' +
      '<circle cx="82" cy="35" r="13" fill="#fff"/><path d="M9 83 Q48 45 81 64 T115 60V111H9Z" fill="#d4d4d2"/>' +
      '<path d="M9 72Q41 68 67 83T115 91V111H9Z" fill="#b2b2af"/><path d="M9 99Q54 98 76 84T115 76V111H9Z" fill="#686866"/>' +
      '<path d="M48 125H76" stroke="#ccc" stroke-width="2" stroke-linecap="round"/></svg></div>' +
      '<h3>' +
      title +
      '</h3>' +
      (hint ? '<p>' + hint + '</p>' : '') +
      action +
      '</section>'
    );
  }
  function newButton() {
    return '<button class="solid" data-do="new">' + icon('plus', 17) + '录入物品</button>';
  }
  function entry(r) {
    const archived = Records.archived(r);
    const title = esc(r.name);
    const count = r.extraPhotos?.length;
    const period = stamp(r.bought) + ' — ' + (archived ? stamp(r.ended) : '至今');
    return (
      '<button class="entry" data-item="' +
      esc(r.id) +
      '"><div class="entry-image">' +
      photo(r) +
      '<span class="category-badge">' +
      esc(r.category) +
      '</span>' +
      (count ? '<span class="photo-count">' + icon('layers', 14) + (count + 1) + '</span>' : '') +
      '</div><div class="entry-copy"><h3 title="' +
      title +
      '">' +
      title +
      '</h3><div class="entry-dates">' +
      period +
      '</div>' +
      '<div class="entry-duration">' +
      icon(archived ? 'leaf' : 'clock', 15) +
      t(archived ? 'archivedStatus' : 'activeStatus') +
      '<strong>' +
      spanLabel(r) +
      '</strong></div></div></button>'
    );
  }
  function currentItems() {
    return real.filter(
      (r) =>
        (!archiveFolder || r.folder === archiveFolder) &&
        (status === 'all' || (status === 'grave') === Records.archived(r))
    );
  }
  function gallery(items) {
    const term = query.toLowerCase();
    const matches = (v) => v?.toLowerCase().includes(term);
    const flat = category || term;
    const list = sorted(
      items.filter(
        (r) =>
          (flat || archiveFolder || !r.folder) &&
          (!category || r.category === category) &&
          (!term ||
            [r.name, r.category, r.folder, r.outcome, r.note, r.eulogy].some(matches) ||
            r.events?.some((e) => matches(e.text)))
      ),
      sort
    );
    const folders = archiveFolder || category ? '' : folderTiles(items, term);
    if (!list.length && !folders) {
      if (flat) return empty('没有符合条件的物品', '<button class="soft" data-do="clear">清除筛选</button>');
      const title = status === 'grave' ? t('emptyArchived') : status === 'live' ? '暂无陪伴中的物品' : '暂无物品';
      return empty(
        real.length ? title : '记录第一件物品',
        newButton(),
        real.length ? '' : '记录物品的陪伴时光，留下与它有关的回忆。'
      );
    }
    return (
      '<div class="entries mixed-entries ' +
      (layout === 'list' ? 'rows' : '') +
      '">' +
      folders +
      list.map(entry).join('') +
      '</div>'
    );
  }
  const toolsRow = () =>
    '<div class="view-tools"><button class="icon-btn ' +
    (searching ? 'pressed' : '') +
    '" aria-label="搜索物品" aria-expanded="' +
    searching +
    '" data-do="search">' +
    icon('search', 20) +
    '</button><div class="segmented">' +
    ['grid', 'list']
      .map(
        (k) =>
          '<button class="icon-btn ' +
          (layout === k ? 'on' : '') +
          '" aria-label="' +
          (k === 'grid' ? '网格视图' : '列表视图') +
          '" aria-pressed="' +
          (layout === k) +
          '" data-layout="' +
          k +
          '">' +
          icon(k, 18) +
          '</button>'
      )
      .join('') +
    '</div></div>';
  function filters(items, showSearch = searching) {
    const present = new Set(items.map((r) => r.category));
    const choices = Records.names('group').filter((c) => present.has(c));
    return (
      (showSearch
        ? '<label class="search-box">' +
          icon('search', 18) +
          '<input id="search-field" type="search" maxlength="80" aria-label="搜索名称或记录" placeholder="搜索名称、' +
          t('tribute') +
          '或足迹" value="' +
          esc(query) +
          '"></label>'
        : '') +
      '<div class="filter-row"><div class="chips">' +
      ['', ...choices]
        .map(
          (c) =>
            '<button class="chip ' +
            (category === c ? 'active' : '') +
            '" data-category="' +
            esc(c) +
            '" aria-pressed="' +
            (category === c) +
            '">' +
            esc(c || '所有分组') +
            '</button>'
        )
        .join('') +
      '</div><label class="order">' +
      icon('sort', 16) +
      '<select id="sort" aria-label="物品排序"><option value="recent" ' +
      (sort === 'recent' ? 'selected' : '') +
      '>最近优先</option><option value="long" ' +
      (sort === 'long' ? 'selected' : '') +
      '>陪伴最久</option></select>' +
      icon('down', 13) +
      '</label></div>'
    );
  }
  const collageButton = () =>
    '<button class="icon-btn archive-tool" data-create="garden" aria-label="' +
    t('collageAction') +
    '" title="' +
    t('collageAction') +
    '">' +
    icon(Everwas.terminology === 'memorial' ? 'layers' : 'garden', 22) +
    '</button>';
  function folderTiles(items, term) {
    const folders = new Map(
      Records.names('folder')
        .filter((name) => name.toLowerCase().includes(term))
        .map((name) => [name, []])
    );
    for (const item of items) folders.get(item.folder)?.push(item);
    return [...folders]
      .map(([name, contents]) => {
        const cover = contents.find(picture);
        const count = contents.length + ' 件';
        return (
          '<button class="folder-tile" data-open-folder="' +
          esc(name) +
          '" aria-label="打开物品夹 ' +
          esc(name) +
          '，' +
          count +
          '" title="' +
          esc(name) +
          '">' +
          '<span class="folder-art" aria-hidden="true"><span class="folder-paper">' +
          (cover ? photo(cover) : '') +
          '</span></span>' +
          '<strong>' +
          esc(name) +
          '</strong><small>' +
          count +
          '</small></button>'
        );
      })
      .join('');
  }
  function archive() {
    const items = currentItems();
    if (category && !items.some((r) => r.category === category)) category = '';
    const back = archiveFolder
      ? '<button class="archive-back" data-page="archive">' + icon('left', 16) + '物品档案</button>'
      : '';
    const createFolder = archiveFolder
      ? ''
      : '<button class="icon-btn archive-tool" data-create="folder" aria-label="新建物品夹" title="新建物品夹">' +
        icon('folderAdd', 23) +
        '</button>';
    const actions =
      '<div class="archive-actions">' + (real.length ? collageButton() : '') + createFolder + '</div>';
    const scopes = [
      ['grave', t('archivedTab')],
      ['live', '陪伴中'],
      ['all', '全部'],
    ];
    const tabs =
      '<div class="section-head"><div class="status-tabs" role="group" aria-label="物品状态" style="--position:' +
      scopes.findIndex(([k]) => status === k) +
      '">' +
      scopes
        .map(
          ([k, v]) => '<button data-status="' + k + '" aria-pressed="' + (status === k) + '">' + v + '</button>'
        )
        .join('') +
      '</div>' +
      (real.length ? toolsRow() : '') +
      '</div>';
    const count = real.length ? '<small></small>' : '';
    return (
      back +
      heading(esc(archiveFolder || '物品档案') + count, actions) +
      tabs +
      (items.length || searching ? filters(items) : '') +
      '<div id="gallery" aria-live="polite">' +
      gallery(items) +
      '</div>'
    );
  }
  let calendarYear = null;
  let calendarExpanded = false;
  function burialCalendar(departed) {
    const byDate = new Map();
    let unknown = 0;
    for (const item of departed) {
      if (!item.ended) {
        unknown++;
        continue;
      }
      if (!byDate.has(item.ended)) byDate.set(item.ended, []);
      byDate.get(item.ended).push(item);
    }
    const filledYears = new Set([...byDate.keys()].map((date) => Number(date.slice(0, 4))));
    const years = [...new Set([new Date().getFullYear(), ...filledYears])].sort((a, b) => b - a);
    if (!years.includes(calendarYear)) calendarYear = years.find((y) => filledYears.has(y)) ?? years[0];
    const two = (n) => String(n).padStart(2, '0'),
      months = [],
      panels = [];
    for (let m = 1; m <= 12; m++) {
      const prefix = String(calendarYear).padStart(4, '0') + '-' + two(m) + '-';
      const first = new Date(prefix + '01T12:00:00Z');
      const last = new Date(first);
      last.setUTCMonth(last.getUTCMonth() + 1, 0);
      let count = 0,
        tiles = '';
      for (let d = 1; d <= last.getUTCDate(); d++) {
        const date = prefix + two(d),
          n = byDate.get(date)?.length || 0;
        count += n;
        if (!calendarExpanded) continue;
        const level = Math.min(n, 4),
          name = m + '月' + d + '日，' + n + ' 件',
          offset = d === 1 ? ' style="grid-column:' + (((first.getUTCDay() + 6) % 7) + 1) + '"' : '';
        const attrs = ' class="heat-cell" data-level="' + level + '" title="' + name + '"' + offset;
        tiles += n
          ? '<button' +
            attrs +
            ' aria-label="' +
            name +
            '" aria-expanded="false" data-burial-day="' +
            date +
            '">' +
            d +
            '</button>'
          : '<span' + attrs + '>' + d + '</span>';
      }
      months.push(
        '<div class="' +
          (count ? 'has-burial' : '') +
          '"><span>' +
          m +
          ' 月</span><strong>' +
          count +
          ' 件</strong></div>'
      );
      if (calendarExpanded)
        panels.push(
          '<section class="heat-month"><h3>' +
            m +
            ' 月</h3><div class="heat-days">' +
            [...'一二三四五六日'].map((w) => '<small>' + w + '</small>').join('') +
            tiles +
            '</div><div class="burial-list" hidden></div></section>'
        );
    }
    return (
      '<section class="report burial-calendar"><div class="section-head"><h2>' +
      t('calendarTitle') +
      '</h2><select id="calendar-year" aria-label="日历年份">' +
      years.map((y) => '<option ' + (y === calendarYear ? 'selected' : '') + '>' + y + '</option>').join('') +
      '</select></div>' +
      '<button class="calendar-expand" data-do="calendar-expand" aria-expanded="' +
      calendarExpanded +
      '" aria-controls="calendar-grid">' +
      (calendarExpanded ? '收起日历' : '展开日历') +
      icon('down', 15) +
      '</button>' +
      (calendarExpanded
        ? '<div class="heat-legend" role="group" aria-label="' +
          t('calendarLegend') +
          '">' +
          ['0', '1', '2', '3', '4+']
            .map((n, i) => '<span><i data-level="' + i + '"></i>' + n + ' 件</span>')
            .join('') +
          '</div><div id="calendar-grid" class="heat-year">' +
          panels.join('') +
          '</div>'
        : '<div id="calendar-grid" class="calendar-months">' + months.join('') + '</div>') +
      (unknown ? '<p class="caption">告别日期未知　' + unknown + ' 件</p>' : '') +
      '</section>'
    );
  }
  function showBurialDay(button) {
    const calendar = button.closest('.burial-calendar'),
      open = button.getAttribute('aria-expanded') === 'true';
    calendar
      .querySelectorAll('[data-burial-day][aria-expanded="true"]')
      .forEach((b) => b.setAttribute('aria-expanded', 'false'));
    calendar.querySelectorAll('.burial-list').forEach((el) => {
      el.hidden = true;
      el.replaceChildren();
    });
    if (open) return;
    const date = button.dataset.burialDay;
    const list = button.closest('.heat-month').querySelector('.burial-list');
    const items = real.filter(
      (r) =>
        Records.archived(r) &&
        r.ended === date &&
        (!statGroup || r.category === statGroup) &&
        (!statFolder || r.folder === statFolder)
    );
    list.innerHTML =
      '<strong>' +
      Number(date.slice(5, 7)) +
      ' 月 ' +
      Number(date.slice(8)) +
      ' 日</strong>' +
      items
        .map((r) => '<button data-item="' + esc(r.id) + '">' + esc(r.name) + icon('right', 15) + '</button>')
        .join('');
    list.hidden = false;
    button.setAttribute('aria-expanded', 'true');
  }
  function bars(title, rows) {
    const scale = Math.max(1, ...rows.map((row) => row[1]));
    return (
      '<section class="report"><h2>' +
      title +
      '</h2>' +
      rows
        .map(
          ([label, value]) =>
            '<div class="bar-data"><div><strong>' +
            esc(label) +
            '</strong><b>' +
            value +
            ' 件</b></div><div class="track"><i style="width:' +
            (value / scale) * 100 +
            '%"></i></div></div>'
        )
        .join('') +
      '</section>'
    );
  }
  function stats() {
    const all = real.filter(
      (r) => (!statGroup || r.category === statGroup) && (!statFolder || r.folder === statFolder)
    );
    const departed = all.filter(Records.archived);
    const top =
      heading('统计') +
      '<div class="organize">' +
      selector('stat-group', '分组', pairs(Records.names('group')), statGroup, '所有分组') +
      selector('stat-folder', '物品夹', pairs(Records.names('folder')), statFolder, '所有物品夹') +
      '</div>';
    if (!all.length) return top + empty('当前范围内暂无物品');
    const known = all.map(dayCount).filter((n) => n !== null),
      lifetimes = departed.map(dayCount).filter((n) => n !== null);
    const avg = lifetimes.length
      ? Math.round(lifetimes.reduce((s, n) => s + n, 0) / lifetimes.length).toLocaleString()
      : '—';
    const total = known.length ? known.reduce((s, n) => s + n, 0).toLocaleString() : '—';
    const metrics = [
      ['曾经拥有', all.length, '件'],
      ['已经离开', departed.length, '件'],
      [t('averageDuration'), avg, '天'],
      ['累计陪伴时间', total, '天'],
    ];
    const buckets = [
      ['30 天内', 30, 0],
      ['31 至 180 天', 180, 0],
      ['181 至 365 天', 365, 0],
      ['1 至 3 年', 1095, 0],
      ['3 年以上', Infinity, 0],
    ];
    lifetimes.forEach((days) => buckets.find((b) => days <= b[1])[2]++);
    const distribution = buckets.map(([name, , count]) => [name, count]);
    if (lifetimes.length !== departed.length) distribution.push(['时长未知', departed.length - lifetimes.length]);
    const outcomes = new Map(Records.outcomes.map((x) => [x[2], 0]));
    departed.forEach((r) => {
      const text = (r.outcome || '').trim();
      const group = Records.outcomes.find((x) => x.includes(text));
      const key = group ? group[2] : text || '未填写';
      outcomes.set(key, (outcomes.get(key) || 0) + 1);
    });
    return (
      top +
      '<div class="metrics">' +
      metrics
        .map(
          ([name, n, u]) =>
            '<div><span>' + name + '</span><strong>' + n + '<small>' + u + '</small></strong></div>'
        )
        .join('') +
      '</div><div class="report-grid">' +
      bars(t('durationDistribution'), distribution) +
      bars(t('outcomeStats'), [...outcomes]) +
      '</div>' +
      burialCalendar(departed)
    );
  }
  function album() {
    const done = sorted(real.filter(Records.archived)),
      years = [...new Set(done.map((r) => r.ended.slice(0, 4) || '日期未知'))];
    if (!years.length) return heading('年度纪念册') + empty(t('emptyAlbum'), newButton());
    if (!years.includes(year)) year = years[0];
    const list = done.filter((r) => (r.ended.slice(0, 4) || '日期未知') === year);
    const cover = list.find((r) => picture(r));
    return (
      heading(
        '年度纪念册',
        '<label class="year-select"><select id="year" aria-label="选择纪念年份">' +
          years.map((y) => '<option ' + (year === y ? 'selected' : '') + '>' + y + '</option>').join('') +
          '</select>' +
          icon('down', 16) +
          '</label>'
      ) +
      '<article class="album-cover"><div class="book-margin"></div><div class="book-copy">' +
      icon('album', 24) +
      '<strong>' +
      year +
      '</strong><h2>物品纪念册</h2><p>' +
      list.length +
      ' 件物品' +
      (list.every((r) => dayCount(r) !== null)
        ? '　共陪伴 ' + list.reduce((v, r) => v + dayCount(r), 0).toLocaleString() + ' 天'
        : '') +
      '</p></div>' +
      (cover ? photo(cover, 'book-img') : '') +
      '</article>' +
      '<section class="collection"><div class="section-head"><h2>' +
      t('albumSection') +
      '</h2></div>' +
      list
        .map(
          (r, i) =>
            '<div class="memory-row"><time>' +
            (i === 0 || list[i - 1].ended.slice(0, 7) !== r.ended.slice(0, 7)
              ? r.ended
                ? Number(r.ended.slice(5, 7)) + ' 月'
                : '未知'
              : '') +
            '</time><button class="memory-item" data-item="' +
            esc(r.id) +
            '">' +
            photo(r) +
            '<div><small>' +
            stamp(r.ended) +
            '</small><h3>' +
            esc(r.name) +
            '</h3><p>' +
            esc(r.eulogy || r.note || r.outcome) +
            '</p></div>' +
            icon('right', 16) +
            '</button></div>'
        )
        .join('') +
      '</section>'
    );
  }
  function render(transition = false) {
    if (!ready) return;
    const active = document.activeElement;
    const restore = main.contains(active);
    const left = $('.chips')?.scrollLeft || 0;
    nav();
    main.dataset.page = page;
    main.innerHTML = { archive, stats, album, settings }[page]();
    if (page === 'archive') updateCount();
    loadPhotos(main);
    if (transition && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      main.animate(
        [
          { opacity: 0.4, transform: 'translateY(7px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 235, easing: 'cubic-bezier(.22,.75,.32,1)' }
      );
    }
    if (!transition && $('.chips')) {
      $('.chips').scrollLeft = left;
      const chip = $('.chip.active');
      if (chip) {
        const box = chip.parentElement.getBoundingClientRect(),
          rect = chip.getBoundingClientRect();
        if (rect.left < box.left || rect.right > box.right) chip.parentElement.scrollLeft += rect.left - box.left;
      }
    }
    if (restore && !transition) {
      const replacement = active.id
        ? document.getElementById(active.id)
        : [...main.querySelectorAll('button,[tabindex]')].find((el) =>
            Object.keys(active.dataset).some((key) => el.dataset[key] === active.dataset[key])
          );
      replacement?.focus({ preventScroll: true });
      if (replacement?.id === 'search-field')
        replacement.setSelectionRange(active.selectionStart, active.selectionEnd);
    }
  }
  function updateCount() {
    const count = $('.page-heading small');
    if (count) {
      const visible =
        category || query ? document.querySelectorAll('#gallery .entry').length : currentItems().length;
      count.textContent = visible + ' 件';
    }
  }
  function updateGallery() {
    const target = $('#gallery');
    if (!target) return;
    target.innerHTML = gallery(currentItems());
    updateCount();
    loadPhotos(target);
  }
  function closeSearch() {
    searching = false;
    query = '';
    render();
    $('[data-do=search]')?.focus({ preventScroll: true });
  }
  function reset() {
    category = '';
    query = '';
    searching = false;
  }
  function setPage(k, historyEntry = true, folder = '') {
    if (!Object.hasOwn(pages, k)) return;
    page = k;
    archiveFolder = k === 'archive' ? folder : '';
    reset();
    const hash = '#' + k + (archiveFolder ? '/' + encodeURIComponent(archiveFolder) : '');
    if (historyEntry && location.hash !== hash) history.pushState(null, '', hash);
    render(true);
    window.scrollTo(0, 0);
  }
  function openLocation() {
    const [route, encodedFolder] = location.hash.slice(1).split('/');
    let folder = '';
    try {
      folder = decodeURIComponent(encodedFolder || '');
    } catch {}
    setPage(
      Object.hasOwn(pages, route) ? route : 'archive',
      false,
      Records.names('folder').includes(folder) ? folder : ''
    );
  }
  function settings() {
    const preview = real.find(picture);
    const folders = Records.names('folder'),
      counts = new Map();
    for (const item of real) if (item.folder) counts.set(item.folder, (counts.get(item.folder) || 0) + 1);
    const folderList = folders
      .map((name) => {
        const safe = esc(name);
        return (
          '<li><div class="folder-name">' +
          icon('folder', 21) +
          '<span>' +
          safe +
          '</span><small>' +
          (counts.get(name) || 0) +
          ' 件</small></div>' +
          '<button data-rename-folder="' +
          safe +
          '" aria-label="重命名物品夹 ' +
          safe +
          '">重命名</button><button data-delete-folder="' +
          safe +
          '" aria-label="删除物品夹 ' +
          safe +
          '">删除</button></li>'
        );
      })
      .join('');
    const terms = [
      ['memorial', '纪念'],
      ['graveyard', '墓园'],
    ]
      .map(
        ([mode, label]) =>
          '<button type="button" data-terminology="' +
          mode +
          '" aria-pressed="' +
          (Everwas.terminology === mode) +
          '">' +
          label +
          '</button>'
      )
      .join('');
    return (
      heading('设置') +
      '<div class="settings-grid"><div><section class="report settings-panel"><h2 id="terminology-title">显示用语</h2><div class="rg-segments terminology-options" role="group" aria-labelledby="terminology-title">' +
      terms +
      '</div></section>' +
      '<section class="report settings-panel"><h2>照片</h2><div class="photo-preference">' +
      (preview ? photo(preview, 'filter-preview') : '') +
      '<div><label for="photo-filter">照片黑白滤镜</label><output id="photo-filter-value">' +
      (photoGray ? photoGray + '%' : '原色') +
      '</output><input id="photo-filter" type="range" min="0" max="100" value="' +
      photoGray +
      '"></div></div><h2>档案备份</h2><div class="backup-tools"><button data-do="export">' +
      icon('upload', 17) +
      '导出备份</button><button data-do="import">' +
      icon('download', 17) +
      '导入备份</button></div></section>' +
      '</div><div><section class="report settings-panel groups-panel"><div class="section-head"><h2>物品夹管理</h2><button class="soft" data-create="folder">' +
      icon('folderAdd', 17) +
      '新建物品夹</button></div>' +
      (folderList
        ? '<ul class="folder-management">' + folderList + '</ul>'
        : '<p class="caption">暂无物品夹</p>') +
      '</section>' +
      '<section class="report settings-panel groups-panel"><div class="section-head"><h2>物品分组</h2><button class="soft" data-create="group">' +
      icon('plus', 16) +
      '新建分组</button></div><ul class="groups-list">' +
      Records.names('group')
        .map(
          (name) =>
            '<li data-sort-group="' +
            esc(name) +
            '" tabindex="0" aria-label="' +
            esc(name) +
            '，使用方向键调整顺序">' +
            icon('sort', 15) +
            esc(name) +
            '</li>'
        )
        .join('') +
      '</ul></section></div></div>'
    );
  }
  function createDialog(kind) {
    const label = { folder: '新建物品夹', group: '新建分组', garden: t('collageAction') }[kind];
    menu.querySelector('h2').textContent = label;
    menu.classList.remove('collage-preview-dialog');
    function checks(title, type, choices, selected = '') {
      if (!choices.length) return '';
      return (
        '<fieldset><legend>' +
        title +
        '</legend>' +
        choices
          .map(
            ([key, name]) =>
              '<label class="pick-row"><input type="checkbox" name="' +
              type +
              '" value="' +
              esc(key) +
              '"' +
              (key === selected ? ' checked' : '') +
              '><span>' +
              esc(name) +
              '</span></label>'
          )
          .join('') +
        '</fieldset>'
      );
    }
    const isCollage = kind === 'garden';
    const folders = isCollage ? checks('物品夹', 'folders', pairs(Records.names('folder')), archiveFolder) : '';
    const items =
      kind === 'group'
        ? ''
        : checks(
            '物品',
            'items',
            sorted(real).map((r) => [r.id, r.name])
          );
    const name = isCollage
      ? ''
      : '<label class="rg-field">名称<input name="title" maxlength="40" required autocomplete="off"></label>';
    $('#space-content').innerHTML =
      '<form id="organize-form">' +
      name +
      folders +
      items +
      '<p role="alert" hidden></p><button class="solid" type="submit">' +
      (isCollage ? '生成图片' : label) +
      '</button></form>';
    const form = $('#organize-form');
    form.onsubmit = async (e) => {
      e.preventDefault();
      const data = new FormData(form);
      const itemIds = new Set(data.getAll('items')),
        folderNames = new Set(data.getAll('folders'));
      const submit = form.querySelector('[type=submit]'),
        alert = form.querySelector('[role=alert]');
      const initialLabel = submit.textContent;
      if (submit.disabled) return;
      alert.hidden = true;
      submit.disabled = true;
      try {
        if (isCollage) {
          const selection = sorted(real.filter((r) => itemIds.has(r.id) || folderNames.has(r.folder)));
          if (!selection.length) throw new Error('请选择物品或有物品的文件夹。');
          submit.textContent = '正在生成…';
          const title = t('collageTitle');
          const blob = await GardenCollage.create(
            selection.map((r) => ({ name: r.name, photo: picture(r) })),
            photoGray / 100,
            title
          );
          if (menu.open && form.isConnected) previewCollage(form, blob, title);
        } else {
          await Records.addCatalog(kind, String(data.get('title')).trim(), { items: [...itemIds] });
          menu.close();
          Records.announce('已新建' + (kind === 'folder' ? '物品夹' : '分组'));
        }
      } catch (err) {
        alert.textContent = err.message;
        alert.hidden = false;
      } finally {
        submit.disabled = false;
        submit.textContent = initialLabel;
      }
    };
    menu.showModal();
    menu.scrollTop = 0;
    form.querySelector('input[name="title"]')?.focus();
  }
  function previewCollage(form, blob, title) {
    menu.classList.add('collage-preview-dialog');
    menu.querySelector('h2').textContent = title;
    form.hidden = true;
    const url = URL.createObjectURL(blob);
    const preview = document.createElement('div');
    preview.className = 'collage-preview';
    preview.innerHTML =
      '<img alt="' +
      title +
      '预览"><p role="alert" hidden></p><div class="collage-actions"><button class="soft">返回选择</button><button class="solid">保存图片</button></div>';
    preview.querySelector('img').src = url;
    function dispose() {
      URL.revokeObjectURL(url);
      preview.remove();
    }
    menu.addEventListener('close', dispose, { once: true });
    const [back, save] = preview.querySelectorAll('button');
    back.onclick = () => {
      menu.removeEventListener('close', dispose);
      dispose();
      menu.classList.remove('collage-preview-dialog');
      menu.querySelector('h2').textContent = t('collageAction');
      form.hidden = false;
      form.querySelector('[type=submit]').focus();
    };
    save.onclick = async () => {
      save.disabled = true;
      try {
        await Records.saveFile(brand + ' ' + title + '.png', blob);
      } catch (err) {
        const message = preview.querySelector('[role=alert]');
        message.textContent = err.message;
        message.hidden = false;
      } finally {
        save.disabled = false;
      }
    };
    form.after(preview);
    save.focus();
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !ready) return;
    const d = b.dataset;
    if (d.terminology) {
      setTerminology(d.terminology);
      return;
    }
    if ('openFolder' in d) {
      if (e.detail === 0 || matchMedia('(pointer:coarse)').matches || e.sourceCapabilities?.firesTouchEvents)
        setPage('archive', true, d.openFolder);
      return;
    }
    if (d.create) {
      createDialog(d.create);
      return;
    }
    if (d.burialDay) {
      showBurialDay(b);
      return;
    }
    if (d.renameFolder || d.deleteFolder) {
      Records.manageFolder(d.renameFolder || d.deleteFolder, Boolean(d.renameFolder));
      return;
    }
    if (d.page) {
      setPage(d.page);
      return;
    }
    if ('category' in d) {
      category = d.category;
      for (const c of $('.chips').children) {
        const on = c === b;
        c.classList.toggle('active', on);
        c.setAttribute('aria-pressed', on);
      }
      b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      updateGallery();
      return;
    }
    if (d.layout) {
      layout = d.layout;
      savePref('garden-layout', layout);
      render();
      return;
    }
    if ('status' in d) {
      if (status === d.status) return;
      status = d.status;
      category = '';
      const tabs = b.parentNode;
      for (const [index, tab] of Array.from(tabs.children).entries()) {
        tab.setAttribute('aria-pressed', tab === b);
        if (tab === b) tabs.style.setProperty('--position', index);
      }
      const items = currentItems();
      $('.filter-row')?.remove();
      if (items.length || searching) {
        $('#gallery').insertAdjacentHTML('beforebegin', filters(items, false));
      }
      updateGallery();
      return;
    }
    if (d.item) {
      const rec = real.find((r) => r.id === d.item);
      if (rec) Records.detail(rec);
      return;
    }
    switch (d.do) {
      case 'calendar-expand': {
        calendarExpanded = !calendarExpanded;
        const offset = b.getBoundingClientRect().top;
        render();
        const toggle = $('.calendar-expand');
        toggle.focus({ preventScroll: true });
        window.scrollBy(0, toggle.getBoundingClientRect().top - offset);
        break;
      }
      case 'close-space':
        menu.close();
        break;
      case 'new':
        Records.edit(null, false, {
          departed: page === 'album' || (page === 'archive' && status === 'grave'),
          category: page === 'archive' ? category : page === 'stats' ? statGroup : '',
          folder: page === 'archive' ? archiveFolder : page === 'stats' ? statFolder : '',
        });
        break;
      case 'export':
        b.disabled = true;
        b.setAttribute('aria-busy', 'true');
        Records.exportBackup().finally(() => {
          b.disabled = false;
          b.removeAttribute('aria-busy');
        });
        break;
      case 'import':
        Records.importBackup();
        break;
      case 'search':
        searching = !searching;
        query = '';
        render();
        if (searching) $('#search-field')?.focus();
        break;
      case 'clear':
        reset();
        render();
        break;
    }
  });
  document.addEventListener('dblclick', (e) => {
    const folder = e.target.closest('[data-open-folder]');
    if (folder) setPage('archive', true, folder.dataset.openFolder);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && searching && !$('dialog[open]')) {
      e.preventDefault();
      closeSearch();
    }
  });
  document.addEventListener('input', (e) => {
    if (e.target.id !== 'search-field') return;
    query = e.target.value.trim();
    updateGallery();
  });
  document.addEventListener('input', (e) => {
    if (e.target.id !== 'photo-filter') return;
    photoGray = e.target.valueAsNumber;
    displayPhotoFilter();
    savePref('garden-photo-gray', String(photoGray));
  });
  document.addEventListener('change', (e) => {
    const { id, value } = e.target;
    if (id === 'sort') {
      sort = value;
      savePref('garden-sort', sort);
      updateGallery();
      return;
    } else if (id === 'year') year = value;
    else if (id === 'stat-folder') statFolder = value;
    else if (id === 'stat-group') statGroup = value;
    else if (id === 'calendar-year') calendarYear = Number(value);
    else return;
    if (id.startsWith('stat-')) calendarYear = null;
    render();
  });
  menu.addEventListener('click', (e) => {
    if (e.target === menu) {
      const r = menu.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) menu.close();
    }
  });
  window.addEventListener('terminologychange', () => {
    const keepFocus = Boolean(document.activeElement?.dataset.terminology);
    render();
    if (keepFocus) $('[data-terminology][aria-pressed="true"]')?.focus({ preventScroll: true });
  });
  window.addEventListener('recordschange', (e) => {
    real = Records.list();
    const folders = Records.names('folder');
    if (statFolder && !folders.includes(statFolder)) statFolder = '';
    if (archiveFolder && !folders.includes(archiveFolder)) {
      history.replaceState(null, '', '#archive');
      setPage('archive', false);
      return;
    }
    // Follow only a local save, never another tab's changes or a bulk import.
    const saved = e.detail?.saved;
    if (saved && page === 'archive') {
      const target = Records.archived(saved) ? 'grave' : 'live';
      if (status !== 'all' && status !== target) status = target;
      if (category !== saved.category) category = '';
      if (saved.folder !== archiveFolder || e.detail.created) {
        setPage('archive', true, saved.folder || '');
        return;
      }
      if (query) reset();
    }
    if (saved?.ended && page === 'album') year = saved.ended.slice(0, 4);
    render();
  });
  window.addEventListener('popstate', () => {
    if (Records.back() || menu.open) {
      if (menu.open) menu.close();
      history.pushState(null, '', '#' + page + (archiveFolder ? '/' + encodeURIComponent(archiveFolder) : ''));
      return;
    }
    openLocation();
  });
  window.gardenBack = () => {
    if (Records.back()) return true;
    if (menu.open) {
      menu.close();
      return true;
    }
    if (searching) {
      closeSearch();
      return true;
    }
    if (archiveFolder) {
      history.replaceState(null, '', '#archive');
      setPage('archive', false);
      return true;
    }
    if (page !== 'archive') {
      history.replaceState(null, '', '#archive');
      setPage('archive', false);
      return true;
    }
    return false;
  };
  async function start() {
    try {
      real = await Records.init();
      sort = readPref('garden-sort') === 'long' ? 'long' : 'recent';
      layout = readPref('garden-layout') === 'list' ? 'list' : 'grid';
      ready = true;
      openLocation();
    } catch (e) {
      main.textContent = '无法打开本地档案，请重新启动应用并确认设备有可用空间。';
      console.error(e);
    }
  }
  start();
})();

(() => {
  'use strict';
  const { brand, t } = Everwas;
  const categories = ['生活用品', '旅游出行', '数码', '文具', '其他'];
  const stack = [];
  let db,
    opening,
    rows = [],
    channel;
  let catalog = [];
  const groupName = (name) =>
    name === '出行' ? '旅游出行' : ['衣物', '日用', '家居'].includes(name) ? '生活用品' : name;
  function names(kind) {
    const entries = catalog.filter((x) => x.kind === kind);
    if (kind === 'folder')
      return [...new Set([...entries.map((x) => x.name), ...rows.map((x) => x.folder).filter(Boolean)])];
    const ordered = entries
      .filter((x) => Number.isSafeInteger(x.position))
      .sort((a, b) => a.position - b.position);
    return [
      ...new Set(
        [
          ...ordered.map((x) => x.name),
          ...categories,
          ...entries.map((x) => x.name),
          ...rows.map((x) => x.category),
        ].map(groupName)
      ),
    ];
  }
  async function reorderGroup(name, target) {
    const list = names('group'),
      from = list.indexOf(name),
      to = list.indexOf(target);
    if (from < 0 || to < 0 || from === to) return;
    list.splice(from, 1);
    list.splice(to, 0, name);
    await tx('readwrite', (store, set, fail, t) => {
      const meta = t.objectStore('catalog');
      list.forEach((name, position) => meta.put({ id: 'group:' + name, kind: 'group', name, position }));
    });
    await changed();
  }
  async function addCatalog(kind, name, selection = {}) {
    name = name.trim();
    if (!name || name.length > 40) throw new Error('名称须为 1 至 40 个字。');
    if (kind === 'group') name = groupName(name);
    if (names(kind).includes(name)) throw new Error('名称已存在。');
    const id = kind + ':' + name;
    await tx('readwrite', (store, set, fail, t) => {
      const dest = t.objectStore('catalog');
      const req = dest.get(id);
      req.onsuccess = () => {
        if (req.result) {
          fail(new Error('名称已存在。'));
          return;
        }
        dest.add({ id, kind, name });
        if (kind === 'folder')
          for (const key of selection.items || []) {
            const get = store.get(key);
            get.onsuccess = () => {
              if (get.result) store.put({ ...get.result, folder: name, updatedAt: new Date().toISOString() });
            };
          }
      };
    });
    await changed();
    return id;
  }
  const DAY = 86400000;
  const localDate = (now = new Date()) => {
    return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  };
  const localTime = (now) => [now.getHours(), now.getMinutes()].map((v) => String(v).padStart(2, '0')).join(':');
  const utc = (date) => Date.parse(date + 'T00:00:00Z');
  const validDate = (d) =>
    typeof d === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(d) &&
    Number.isFinite(utc(d)) &&
    new Date(utc(d)).toISOString().slice(0, 10) === d &&
    d <= localDate();
  const archived = (item) => item?.archived ?? Boolean(item?.ended);
  const archivedState = '去世',
    activeState = '在世';
  const lifeState = (item) => (archived(item) ? archivedState : activeState);
  const statusLabel = (ended) => t(ended ? 'archivedStatus' : 'activeStatus');
  function migrateLost(item) {
    return item?.lifeState === '失踪'
      ? {
          ...item,
          lifeState: archivedState,
          archived: true,
          outcome: '丢失',
          ended: item.ended || '',
          endTime: item.endTime || '',
        }
      : item;
  }
  function penJournalV2(item) {
    if (!/^bizhi-shengsibu-2024-(?:00[1-9]|01[0-2]|Z00[1-4])$/.test(item?.id) || item.penJournalRevision === 2)
      return item;
    const events = (item.events || []).map((entry) => {
      const match = /^((?:2024|024)年(\d+)月(\d+)日?)([^\n]*)\n([\s\S]+)$/.exec(entry.text);
      if (!match || entry.date !== '2024-' + match[2].padStart(2, '0') + '-' + match[3].padStart(2, '0'))
        return entry;
      const suffix = match[4].trim();
      const exact = /^(\d{1,2})时(\d{1,2})分$/.exec(suffix);
      const time = exact ? exact[1].padStart(2, '0') + ':' + exact[2].padStart(2, '0') : entry.time || '';
      let detail = suffix;
      if (/^[~～]/.test(detail)) detail = '至' + detail.slice(1);
      if (/^[，,]/.test(detail)) detail = '同月另含' + detail.slice(1);
      return { ...entry, time, text: (!exact && detail ? detail + '\n' : '') + match[5] };
    });
    const consumed = !item.id.endsWith('-006') && (!item.outcome || item.outcome === '寿终正寝');
    return {
      ...item,
      penJournalRevision: 2,
      events,
      ...(consumed ? { outcome: '消耗完毕', archived: true, lifeState: archivedState } : {}),
    };
  }
  const outcomes = [
    ['丢失', '再也没有找到', '遗失'],
    ['损坏', '失去使用价值', '损坏'],
    ['丢弃', '主动扔掉', '主动丢弃'],
    ['耗尽', '被消耗完毕', '消耗完毕'],
    ['送人', '转交给别人', '送人'],
    ['出售', '离开原主人', '出售'],
  ];
  async function moveToFolder(id, folder) {
    const item = rows.find((r) => r.id === id);
    if (!item || (folder && !names('folder').includes(folder))) throw new Error('找不到物品或物品夹。');
    if ((item.folder || '') !== folder) await commit({ ...item, folder }, item);
  }
  async function changeFolder(name, replacement) {
    await tx('readwrite', (store, set, fail, t) => {
      const meta = t.objectStore('catalog');
      const source = meta.get('folder:' + name);
      source.onsuccess = () => {
        if (!source.result) {
          fail(new Error('物品夹已被移除，请重新打开。'));
          return;
        }
        if (replacement === name) return;
        if (replacement) meta.add({ kind: 'folder', name: replacement, id: 'folder:' + replacement });
        meta.delete(source.result.id);
        const now = new Date().toISOString();
        const entries = store.openCursor();
        entries.onsuccess = () => {
          const cursor = entries.result;
          if (!cursor) return;
          if (cursor.value.folder === name)
            cursor.update({ ...cursor.value, folder: replacement, updatedAt: now });
          cursor.continue();
        };
        const history = meta.openCursor();
        history.onsuccess = () => {
          const cursor = history.result;
          if (!cursor) return;
          const entry = cursor.value;
          if (entry.kind === 'garden' && entry.folders?.includes(name)) {
            const folders = entry.folders.flatMap((f) => (f === name ? (replacement ? [replacement] : []) : [f]));
            cursor.update({ ...entry, folders: [...new Set(folders)] });
          }
          cursor.continue();
        };
      };
    });
    await changed();
  }
  function manageFolder(name, rename) {
    const s = sheet(rename ? '重命名物品夹' : '删除物品夹？');
    const form = node('form', 'rg-form'),
      err = node('p', 'rg-error');
    err.setAttribute('role', 'alert');
    const title = input('text', name, { required: true, maxLength: 40 });
    if (rename) form.append(field('名称', title));
    else form.append(node('p', 'rg-check', '删除「' + name + '」后，里面的物品会移回档案首页。'));
    const actions = node('div', 'rg-actions');
    const save = button(rename ? '保存' : '删除物品夹', rename ? 'rg-primary' : 'rg-danger');
    save.type = 'submit';
    actions.append(
      button('取消', 'rg-secondary', () => {
        if (!s.saving) close(s);
      }),
      save
    );
    form.append(err, actions);
    s.body.append(form);
    handleForm(s, form, save, err, async () => {
      const replacement = rename ? title.value.trim() : '';
      if (rename && !replacement) throw new Error('请填写物品夹名称。');
      try {
        await changeFolder(name, replacement);
      } catch (e) {
        if (e?.name === 'ConstraintError') throw new Error('名称已存在。');
        throw e;
      }
      close(s);
      announce(rename ? '已重命名物品夹' : '已删除物品夹');
    });
  }
  const days = (item) =>
    !item.bought || (archived(item) && !item.ended)
      ? null
      : Math.max(1, Math.round((utc(item.ended || localDate()) - utc(item.bought)) / DAY) + 1);
  const displayDate = (date) =>
    !date
      ? '日期未知'
      : date
          .split('-')
          .map((n, i) => (i === 0 ? n : Number(n)) + ['年', '月', '日'][i])
          .join('');
  const money = (n) => new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 }).format(n) + ' 元';
  const safePhoto = (src) =>
    typeof src === 'string' &&
    (/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(src) ||
      (/^(?:\.\/)?assets\/[^?#:\\]+?\.(?:jpe?g|png|webp|avif)$/i.test(src) && !src.includes('..')));
  const photoCache = new WeakMap();
  function photoSource(src) {
    if (!safePhoto(src)) return '';
    return src.replace(/^(?:\.\/)?assets\//, '');
  }
  function coverSource(item) {
    if (!item) return '';
    if (!photoCache.has(item)) photoCache.set(item, photoSource(item.photo));
    return photoCache.get(item);
  }
  let notice;
  function announce(text) {
    notice?.remove();
    const toast = node('div', 'rg-toast', text);
    toast.setAttribute('role', 'status');
    const host = current()?.dialog || document.querySelector('dialog[open]') || document.body;
    host.append(toast);
    notice = toast;
    setTimeout(() => toast.remove(), 2200);
  }
  function node(tag, cls, content) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (content != null) n.textContent = content;
    return n;
  }
  function button(label, cls, action) {
    const b = node('button', cls, label);
    b.type = 'button';
    if (action) b.addEventListener('click', action);
    return b;
  }
  function svg(name) {
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('viewBox', '0 0 24 24');
    icon.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(icon.namespaceURI, 'path');
    const paths = {
      close: 'M6 6l12 12M18 6L6 18',
      now: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 6v6l4 2',
      unknown: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM9.4 9a2.7 2.7 0 1 1 4.6 1.9c-1 .8-2 1.2-2 3M12 17h.01',
      cover: 'm12 3 2.7 5.5 6.1.9-4.4 4.3 1 6-5.4-2.8-5.4 2.8 1-6-4.4-4.3 6.1-.9Z',
      photo: 'M3 6h4l2-2h6l2 2h4v14H3z M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
    };
    path.setAttribute('d', paths[name]);
    icon.append(path);
    return icon;
  }
  function picture(src, cls, alt = '') {
    const im = node('img', cls);
    im.alt = alt;
    im.src = src.replace(/^(?:\.\/)?assets\//, '');
    return im;
  }
  function current() {
    return stack[stack.length - 1];
  }
  function close(s) {
    if (!s || !stack.includes(s)) return;
    s.dialog.close();
    s.dialog.remove();
    stack.splice(stack.indexOf(s), 1);
  }
  function closeAll() {
    while (current()) close(current());
  }
  function sheet(title) {
    const dialog = node('dialog', 'rg-sheet');
    dialog.setAttribute('aria-label', title);
    const header = node('div', 'rg-header'),
      body = node('div', 'rg-body');
    const s = { dialog, header, body, dirty: false, saving: false };
    const x = button('', 'rg-close', back);
    x.setAttribute('aria-label', '关闭');
    x.append(svg('close'));
    header.append(node('h2', '', title), x);
    dialog.append(header, body);
    dialog.addEventListener('cancel', (e) => {
      e.preventDefault();
      back();
    });
    dialog.addEventListener('click', (e) => {
      if (e.target !== dialog) return;
      const r = dialog.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) back();
    });
    // Pull down from the header only. Scrolling the form never dismisses it.
    let pull;
    header.addEventListener('pointerdown', (e) => {
      if (
        e.pointerType !== 'touch' ||
        !e.isPrimary ||
        e.target.closest('button') ||
        !matchMedia('(max-width:600px)').matches
      )
        return;
      pull = { id: e.pointerId, y: e.clientY };
      header.setPointerCapture(e.pointerId);
    });
    header.addEventListener('pointermove', (e) => {
      if (e.pointerId !== pull?.id || matchMedia('(prefers-reduced-motion:reduce)').matches) return;
      dialog.style.translate = '0 ' + Math.max(0, e.clientY - pull.y) * 0.65 + 'px';
    });
    function release(e) {
      if (e.pointerId !== pull?.id) return;
      const dismiss = e.type === 'pointerup' && e.clientY - pull.y > 85;
      pull = null;
      dialog.style.translate = '';
      if (dismiss && current() === s) back();
    }
    header.addEventListener('pointerup', release);
    header.addEventListener('pointercancel', release);
    header.addEventListener('lostpointercapture', release);
    document.body.append(dialog);
    stack.push(s);
    dialog.showModal();
    return s;
  }
  function back() {
    const s = current();
    if (!s) return false;
    if (s.saving) return true;
    if (s.dirty) {
      const c = sheet('放弃修改？');
      c.body.append(node('p', 'rg-check', '这次修改尚未保存。'));
      const bar = node('div', 'rg-actions');
      bar.append(
        button('继续填写', 'rg-primary', () => close(c)),
        button('放弃修改', 'rg-secondary', () => {
          close(c);
          close(s);
        })
      );
      c.body.append(bar);
    } else close(s);
    return true;
  }
  function message(title, text) {
    const s = sheet(title);
    s.body.append(
      node('p', 'rg-check', text),
      button('完成', 'rg-primary', () => close(s))
    );
  }
  function report(err) {
    if (err?.name === 'QuotaExceededError') return '设备存储空间不足，请释放空间后重试。';
    if (err?.name === 'ConstraintError') return '物品已存在，请重新打开档案。';
    return err instanceof Error && err.message ? err.message : '操作失败，请重试。';
  }
  const notifyChange = (detail) => window.dispatchEvent(new CustomEvent('recordschange', { detail }));
  function tx(mode, job) {
    return new Promise((resolve, reject) => {
      const t = db.transaction(['items', 'catalog'], mode);
      let reason, value;
      const fail = (e) => {
        reason = e;
        t.abort();
      };
      t.oncomplete = () => resolve(value);
      t.onerror = () => reject(reason || t.error);
      t.onabort = () => reject(reason || t.error || new Error('未能保存档案。'));
      job(
        t.objectStore('items'),
        (result) => {
          value = result;
        },
        fail,
        t
      );
    });
  }
  async function reload() {
    const [list, meta] = await tx('readonly', (store, set, fail, t) => {
      const data = [];
      const items = store.getAll(),
        groups = t.objectStore('catalog').getAll();
      items.onsuccess = () => {
        data[0] = items.result;
      };
      groups.onsuccess = () => {
        data[1] = groups.result;
      };
      set(data);
    });
    catalog = meta;
    rows = list
      .map((x) => ({ ...x, category: groupName(x.category) }))
      .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    return rows.slice();
  }
  async function init() {
    if (!opening)
      opening = new Promise((resolve, reject) => {
        const req = indexedDB.open('object-garden-records', 3);
        req.onupgradeneeded = () => {
          for (const name of ['items', 'catalog'])
            if (!req.result.objectStoreNames.contains(name)) req.result.createObjectStore(name, { keyPath: 'id' });
          const scan = req.transaction.objectStore('items').openCursor(),
            meta = req.transaction.objectStore('catalog');
          scan.onsuccess = () => {
            const cursor = scan.result;
            if (!cursor) return;
            const item = cursor.value,
              updated = migrateLost(item);
            if (updated !== item) cursor.update(updated);
            if (item.folder) meta.put({ kind: 'folder', id: 'folder:' + item.folder, name: item.folder });
            cursor.continue();
          };
        };
        req.onerror = () => reject(new Error('无法打开本地档案库，请检查应用存储权限。'));
        req.onsuccess = () => {
          db = req.result;
          db.onversionchange = () => db.close();
          resolve();
        };
      })
        .then(async () => {
          if ('BroadcastChannel' in window) {
            channel = new BroadcastChannel('object-garden-changes');
            channel.onmessage = () =>
              reload()
                .then(notifyChange)
                .catch(() => {});
          }
          await reload();
          const pending = rows.filter((x) => penJournalV2(x) !== x);
          if (pending.length) {
            await tx('readwrite', (store) => {
              for (const item of pending) {
                const req = store.get(item.id);
                req.onsuccess = () => {
                  if (req.result) {
                    const updated = penJournalV2(req.result);
                    if (updated !== req.result) store.put(updated);
                  }
                };
              }
            });
            await changed();
          }
          return rows.slice();
        })
        .catch((e) => {
          opening = null;
          throw e;
        });
    await opening;
    return rows.slice();
  }
  async function changed(detail) {
    await reload();
    channel?.postMessage(true);
    notifyChange(detail);
  }
  const uniqueId = () =>
    crypto.randomUUID?.() || 'r-' + Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
  async function commit(item, previous, remove = false, follow = false) {
    await init();
    const updated = { ...item, updatedAt: new Date().toISOString() };
    await tx('readwrite', (store, set, fail, t) => {
      if (!remove && updated.folder) {
        const folder = t.objectStore('catalog').get('folder:' + updated.folder);
        folder.onsuccess = () => {
          if (!folder.result) fail(new Error('物品夹已变动，请重新选择。'));
        };
      }
      if (!previous) {
        store.add(updated);
        return;
      }
      const req = store.get(previous.id);
      req.onsuccess = () => {
        if (!req.result || req.result.updatedAt !== previous.updatedAt) {
          fail(new Error('档案已在其他窗口更新，请重新打开后再修改。'));
          return;
        }
        if (remove) store.delete(previous.id);
        else store.put(updated);
      };
    });
    await changed(follow ? { saved: updated, created: !previous } : null);
    return updated;
  }
  function field(label, input) {
    const f = node('label', 'rg-field');
    input.setAttribute('aria-label', label);
    f.append(node('span', '', label), input);
    return f;
  }
  function dateField(label, el, relatedTime) {
    const isDate = el.type === 'date';
    const units = isDate ? ['年', '月', '日'] : ['时', '分'];
    const separator = isDate ? '-' : ':';
    const box = node('div', 'rg-date-editor'),
      parts = node('div', 'rg-date-parts'),
      ops = node('div', 'rg-date-actions');
    parts.setAttribute('role', 'group');
    parts.setAttribute('aria-label', label);
    const fields = units.map((unit, i) => {
      const cell = node('label', 'rg-date-part');
      const segment = input('text', '', {
        placeholder: '',
        maxLength: isDate && !i ? 4 : 2,
        inputMode: 'numeric',
        autocomplete: 'off',
      });
      segment.setAttribute('aria-label', label + ' ' + unit);
      const suffix = node('span', '', unit);
      suffix.setAttribute('aria-hidden', 'true');
      cell.append(segment, suffix);
      parts.append(cell);
      return segment;
    });
    // Keep the ISO value for storage, bounds and existing record calculations.
    el.hidden = true;
    el.readOnly = true;
    el.tabIndex = -1;
    el.setAttribute('aria-label', label);
    const change = (target, value) => {
      target.value = value;
      target.dispatchEvent(new Event('input', { bubbles: true }));
    };
    const now = button('', 'rg-date-action', () => {
      const d = new Date(),
        tm = localTime(d);
      change(el, el.type === 'time' ? tm : localDate(d));
      if (relatedTime) change(relatedTime, tm);
    });
    const unknown = button('', 'rg-date-action', () => change(el, ''));
    now.prepend(svg('now'));
    unknown.prepend(svg('unknown'));
    now.setAttribute('aria-label', label + '设为现在');
    unknown.setAttribute('aria-label', label + '设为未知');
    now.title = '设为现在';
    unknown.title = '设为未知';
    function syncFromValue() {
      const values = el.value.split(separator);
      fields.forEach((field, i) => {
        field.value = values[i] || '';
      });
      validateParts();
    }
    function validateParts() {
      const values = fields.map((f) => f.value);
      const empty = values.every((s) => !s);
      let iso = '',
        error = '';
      if (!empty) {
        if (values.some((s) => !s) || (isDate && values[0].length !== 4))
          error = '请填写完整的' + (isDate ? '年月日' : '时分') + '，或选择未知。';
        else {
          iso = values.map((v, i) => v.padStart(isDate && !i ? 4 : 2, '0')).join(separator);
          const valid = isDate
            ? Number(values[0]) > 0 &&
              Number.isFinite(utc(iso)) &&
              new Date(utc(iso)).toISOString().slice(0, 10) === iso
            : Number(values[0]) < 24 && Number(values[1]) < 60;
          if (!valid) error = isDate ? '请输入有效的年月日。' : '请输入有效的时分。';
          else if (el.min && iso < el.min) error = '日期不能早于' + displayDate(el.min) + '。';
          else if (el.max && iso > el.max) error = '日期不能晚于' + displayDate(el.max) + '。';
        }
      }
      fields.forEach((f) => f.setCustomValidity(''));
      const invalid = fields.find((f) => !f.value) || fields[0];
      invalid.setCustomValidity(error);
      return iso;
    }
    let typing = false;
    function publish() {
      typing = true;
      try {
        change(el, validateParts());
      } finally {
        typing = false;
      }
    }
    fields.forEach((f, i) => {
      f.addEventListener('input', (e) => {
        f.value = f.value.normalize('NFKC').replace(/\D/g, '');
        publish();
        if (e.isTrusted && e.inputType === 'insertText' && f.value.length === f.maxLength && fields[i + 1]) {
          fields[i + 1].focus();
          fields[i + 1].select();
        }
      });
      f.addEventListener('focus', () => f.select());
      f.addEventListener('paste', (e) => {
        const text = (e.clipboardData?.getData('text') || '').trim().normalize('NFKC');
        const match = isDate
          ? /^(\d{4})[年.\-/](\d{1,2})[月.\-/](\d{1,2})日?$/.exec(text)
          : /^(\d{1,2})[时:](\d{1,2})分?$/.exec(text);
        if (!match) return;
        e.preventDefault();
        fields.forEach((part, n) => {
          part.value = match[n + 1];
        });
        publish();
      });
    });
    el.addEventListener('input', () => {
      if (!typing) syncFromValue();
    });
    el.addEventListener('datebounds', validateParts);
    syncFromValue();
    ops.append(now, unknown);
    box.append(node('span', 'rg-date-label', label), parts, ops, el);
    return box;
  }
  function input(type, value, opts = {}) {
    const el = node('input');
    el.type = type;
    el.value = value ?? '';
    Object.assign(el, opts);
    return el;
  }
  function row(...fields) {
    const r = node('div', 'rg-row');
    r.append(...fields);
    return r;
  }
  function textarea(value, placeholder, maxLength) {
    const el = node('textarea');
    Object.assign(el, { value: value || '', placeholder, maxLength });
    return el;
  }
  async function fileData(file) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(fr.result);
      fr.onerror = () => reject(new Error('无法读取文件。'));
      fr.readAsDataURL(file);
    });
  }
  async function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('图片无法读取，请选择 JPG、PNG 或 WebP 图片。'));
      img.src = src.replace(/^(?:\.\/)?assets\//, '');
    });
  }
  async function compressed(file) {
    if (file.size > 40 * 1024 * 1024) throw new Error('请选择小于 40 MB 的照片。');
    const url = URL.createObjectURL(file);
    try {
      const img = await loadImage(url);
      const scale = Math.min(1, 1440 / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = node('canvas');
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const g = canvas.getContext('2d');
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, canvas.width, canvas.height);
      g.drawImage(img, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', 0.83);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  function handleForm(s, form, submit, err, fn) {
    form.addEventListener('input', () => {
      s.dirty = true;
      err.textContent = '';
    });
    form.addEventListener(
      'invalid',
      (e) => {
        if (form.querySelector('input:invalid,textarea:invalid,select:invalid') === e.target)
          e.target.scrollIntoView({ block: 'center' });
      },
      true
    );
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (s.saving || !form.reportValidity()) return;
      err.textContent = '';
      try {
        s.saving = true;
        submit.disabled = true;
        submit.setAttribute('aria-busy', 'true');
        await fn();
      } catch (exc) {
        err.textContent = report(exc);
        err.scrollIntoView({ block: 'nearest' });
      } finally {
        s.saving = false;
        submit.disabled = false;
        submit.removeAttribute('aria-busy');
      }
    });
  }
  function edit(item, archive = false, defaults = {}) {
    const s = sheet(archive ? t('archiveAction') : item ? '编辑档案' : '录入物品');
    const form = node('form', 'rg-form');
    s.dialog.classList.add('rg-editor');
    form.id = 'editor-' + stack.length;
    const submit = button('保存档案', 'rg-primary rg-submit');
    submit.type = 'submit';
    submit.setAttribute('form', form.id);
    s.header.insertBefore(submit, s.header.lastChild);
    const err = node('p', 'rg-error');
    err.setAttribute('role', 'alert');
    const state = node('div', 'rg-segments');
    state.setAttribute('role', 'group');
    state.setAttribute('aria-label', '物品状态');
    let ended = Boolean(archive || (!item && defaults.departed) || archived(item));
    const stateButtons = [false, true].map((value) =>
      button(statusLabel(value), '', () => {
        if (value !== ended) toggle(value, true);
      })
    );
    state.append(...stateButtons);
    const name = input('text', item?.name, { required: true, maxLength: 60, placeholder: '物品名称' });
    const category = node('select'),
      folder = node('select');
    names('group').forEach((c) => category.add(new Option(c, c)));
    category.value = item?.category || defaults.category || '生活用品';
    folder.add(new Option('未归夹', ''));
    names('folder').forEach((c) => folder.add(new Option(c, c)));
    folder.value = item?.folder ?? defaults.folder ?? '';
    const now = new Date(),
      today = localDate(now),
      time = localTime(now);
    const birthTime = input('time', item ? item.birthTime || '' : time, { step: '60' });
    const eulogy = textarea(item?.eulogy, '', 1000);
    const bought = input('date', item ? item.bought : today, { max: today });
    const end = input('date', archived(item) ? item.ended : today, { max: today });
    const endTime = input('time', archived(item) ? item.endTime || '' : time, { step: '60' });
    const outcome = input('text', item?.outcome, { maxLength: 160 });
    const price = input('number', item?.price, {
      min: '0',
      max: '999999999',
      step: '.01',
      inputMode: 'decimal',
      placeholder: '选填',
    });
    const uses = input('number', item?.uses, {
      min: '0',
      max: '999999999',
      step: '1',
      inputMode: 'numeric',
      placeholder: '选填',
    });
    const note = textarea(item?.note, '想记住的事', 1000);
    const block = node('fieldset', 'rg-conditional');
    const choices = node('div', 'outcome-options');
    choices.hidden = true;
    const pickerButton = button('', 'outcome-toggle', () => {
      choices.hidden = !choices.hidden;
      pickerButton.setAttribute('aria-expanded', String(!choices.hidden));
    });
    const chooseOutcome = '选择' + t('outcome');
    pickerButton.setAttribute('aria-label', chooseOutcome);
    pickerButton.title = chooseOutcome;
    pickerButton.setAttribute('aria-expanded', 'false');
    outcomes.forEach(([name, desc]) => {
      const option = button('', 'outcome-option', () => {
        outcome.value = name;
        dismissChoices();
        s.dirty = true;
        outcome.focus();
      });
      option.append(node('strong', '', name), node('small', '', desc));
      choices.append(option);
    });
    const outcomeBox = node('div', 'outcome-box');
    outcomeBox.append(field(t('outcome'), outcome), pickerButton, choices);
    const farewell = node('div', 'rg-date-pair');
    farewell.append(dateField('告别日期', end, endTime), dateField('告别时间', endTime));
    block.append(farewell, outcomeBox, field(t('tribute'), eulogy));
    function dismissChoices() {
      choices.hidden = true;
      pickerButton.setAttribute('aria-expanded', 'false');
    }
    form.addEventListener('click', (e) => {
      if (!outcomeBox.contains(e.target)) dismissChoices();
    });
    outcomeBox.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !choices.hidden) {
        e.preventDefault();
        dismissChoices();
        pickerButton.focus();
      }
    });
    let farewellInitialized = ended;
    function toggle(value, dirty) {
      ended = value;
      if (ended && !farewellInitialized) {
        const instant = new Date();
        end.max = bought.max = localDate(instant);
        end.value = end.max;
        endTime.value = localTime(instant);
        for (const control of [end, endTime]) control.dispatchEvent(new Event('input', { bubbles: true }));
        farewellInitialized = true;
      }
      if (dirty) s.dirty = true;
      stateButtons.forEach((b, i) => {
        const buttonState = i === 1;
        b.setAttribute('aria-pressed', String(buttonState === value));
        b.disabled = archived(item) && !buttonState;
      });
      block.hidden = block.disabled = !ended;
      if (!ended) dismissChoices();
      submit.textContent = ended && !archived(item) ? t('archiveWithCard') : '保存档案';
      if (archive) s.header.querySelector('h2').textContent = ended ? t('archiveAction') : '编辑档案';
    }
    toggle(ended, false);
    const updateDates = () => {
      end.min = bought.value;
      end.dispatchEvent(new Event('datebounds'));
    };
    bought.addEventListener('input', updateDates);
    updateDates();
    let photos = [item?.photo, ...(item?.extraPhotos || [])].filter(Boolean),
      busyPhoto = false;
    const photoBox = node('section', 'rg-block'),
      thumbs = node('div', 'rg-photo-grid');
    const picker = input('file', '', { accept: 'image/*', multiple: true, className: 'rg-file' });
    const pick = button('添加照片', 'rg-photo-add', () => picker.click());
    pick.prepend(svg('photo'));
    const photoError = node('p', 'rg-error');
    photoError.setAttribute('role', 'alert');
    function renderPhotos() {
      thumbs.replaceChildren();
      photos.forEach((src, i) => {
        const cell = node('div', 'rg-photo-tile');
        const remove = button('', 'rg-photo-remove', () => {
          photos.splice(i, 1);
          s.dirty = true;
          renderPhotos();
        });
        remove.setAttribute('aria-label', '移除第 ' + (i + 1) + ' 张照片');
        remove.title = '移除照片';
        remove.append(svg('close'));
        const cover = i
          ? button('设为封面', 'rg-photo-set', () => {
              photos.unshift(photos.splice(i, 1)[0]);
              s.dirty = true;
              renderPhotos();
            })
          : node('span', 'rg-photo-badge', '封面');
        if (i) cover.setAttribute('aria-label', '将第 ' + (i + 1) + ' 张照片设为封面');
        cover.prepend(svg('cover'));
        cell.append(picture(src, 'rg-thumb', '第 ' + (i + 1) + ' 张照片'), cover, remove);
        thumbs.append(cell);
      });
      thumbs.append(pick);
    }
    picker.onchange = async () => {
      try {
        busyPhoto = true;
        pick.disabled = submit.disabled = true;
        const added = [];
        photoError.textContent = '';
        for (const file of picker.files) {
          pick.lastChild.textContent = '处理第 ' + (added.length + 1) + ' 张';
          added.push(await compressed(file));
        }
        photos.push(...added);
        s.dirty = true;
        renderPhotos();
      } catch (e) {
        photoError.textContent = report(e);
      } finally {
        busyPhoto = false;
        pick.disabled = submit.disabled = false;
        picker.value = '';
        pick.lastChild.textContent = '添加照片';
      }
    };
    renderPhotos();
    photoBox.append(node('h4', '', '照片'), thumbs, picker, photoError);
    const tracks = node('section', 'rg-block');
    tracks.hidden = true;
    tracks.append(node('h4', '', '物品足迹'));
    const entries = [];
    const oldLogSum = (item?.logs || []).reduce((n, x) => n + x.count, 0);
    let baseUses = uses.value === '' ? null : Number(uses.value) - oldLogSum;
    function total() {
      return entries.filter((x) => x.usage).reduce((n, x) => n + Number(x.val.value || 0), 0);
    }
    function updateTotal() {
      const n = total();
      if (baseUses !== null && baseUses < 0) baseUses = 0;
      uses.value = baseUses === null && !n ? '' : (baseUses || 0) + n;
    }
    uses.addEventListener('input', () => {
      baseUses = uses.value === '' ? null : Number(uses.value) - total();
    });
    function line(usage, entry) {
      const wrap = node('div', 'track-edit');
      const date = input('date', entry ? entry.date : ended ? end.value : localDate(), { max: localDate() });
      const at = input('time', entry?.time || '', { step: '60' });
      const val = usage
        ? input('number', entry?.count || 1, { min: 1, max: 999999999, step: 1, required: true })
        : textarea(entry?.text, '', 400);
      val.required = true;
      const model = { usage, date, at, val };
      entries.push(model);
      tracks.hidden = false;
      if (usage) val.oninput = updateTotal;
      wrap.append(
        dateField('日期', date, at),
        dateField('时间', at),
        field(usage ? '使用次数' : '事件', val),
        button('移除', 'rg-text', () => {
          entries.splice(entries.indexOf(model), 1);
          wrap.remove();
          tracks.hidden = !entries.length;
          s.dirty = true;
          if (usage) updateTotal();
        })
      );
      tracks.append(wrap);
      if (!entry) {
        val.focus({ preventScroll: true });
        if (usage) val.select();
        wrap.scrollIntoView({ block: 'center' });
      }
    }
    (item?.events || []).forEach((x) => line(false, x));
    (item?.logs || []).forEach((x) => line(true, x));
    const controls = node('div', 'rg-actions');
    controls.append(
      button('添加足迹', 'rg-secondary', () => {
        line(false);
        s.dirty = true;
      }),
      button('添加使用记录', 'rg-secondary', () => {
        line(true);
        updateTotal();
        s.dirty = true;
      })
    );
    const birth = node('div', 'rg-date-pair');
    birth.append(dateField('出生日期', bought, birthTime), dateField('出生时间', birthTime));
    form.append(
      state,
      field('名称', name),
      row(field('分组', category), field('物品夹', folder)),
      birth,
      block,
      row(field('购买价格', price), field('累计使用次数', uses)),
      photoBox,
      field('手记', note),
      tracks,
      controls,
      err
    );
    s.body.append(form);
    if (defaults.tracks) tracks.scrollIntoView({ block: 'start' });
    else if (archive) block.scrollIntoView({ block: 'start' });
    else if (!item && matchMedia('(pointer:fine)').matches) name.focus();
    handleForm(s, form, submit, err, async () => {
      if (busyPhoto) throw new Error('照片正在处理，请稍候。');
      function invalid(control, text) {
        control.setCustomValidity(text);
        control.addEventListener('input', () => control.setCustomValidity(''), { once: true });
        control.reportValidity();
      }
      if (!name.value.trim()) return invalid(name, '请填写物品名称。');
      const events = entries
        .filter((x) => !x.usage)
        .map((x) => ({ date: x.date.value, time: x.at.value, text: x.val.value.trim() }));
      const logs = entries
        .filter((x) => x.usage)
        .map((x) => ({ date: x.date.value, time: x.at.value, count: Number(x.val.value) }));
      const blank = entries.find((x) => !x.usage && !x.val.value.trim());
      if (blank) return invalid(blank.val, '请填写足迹内容。');
      const endDate = ended ? end.value : '';
      function invalidPart(input, text) {
        const first = input.closest('.rg-date-editor').querySelector('.rg-date-part input');
        first.setCustomValidity(text);
        first.reportValidity();
        // The related date can be corrected instead of the field that received focus.
        first.setCustomValidity('');
      }
      if (
        ended &&
        bought.value &&
        bought.value === endDate &&
        birthTime.value &&
        endTime.value &&
        birthTime.value > endTime.value
      )
        return invalidPart(endTime, '告别时间不能早于出生时间。');
      for (const { date } of entries) {
        if (date.value && (date.value < bought.value || (endDate && date.value > endDate)))
          return invalidPart(date, '请将日期设在出生与告别之间。');
      }
      if (logs.length && (uses.value === '' || +uses.value < total())) {
        uses.setCustomValidity('累计使用次数不能少于使用记录合计。');
        uses.reportValidity();
        uses.setCustomValidity('');
        return;
      }
      const saved = await commit(
        {
          ...item,
          lifeState: ended ? archivedState : activeState,
          archived: ended,
          endTime: ended ? endTime.value : '',
          id: item?.id || uniqueId(),
          name: name.value.trim(),
          category: category.value,
          bought: bought.value,
          ended: endDate,
          price: price.value === '' ? null : +price.value,
          uses: uses.value === '' ? null : +uses.value,
          outcome: ended ? outcome.value.trim() : '',
          note: note.value.trim(),
          events,
          logs,
          photo: photos[0] || '',
          extraPhotos: photos.slice(1),
          folder: folder.value,
          birthTime: birthTime.value,
          eulogy: ended ? eulogy.value.trim() : item?.eulogy || '',
        },
        item,
        false,
        true
      );
      closeAll();
      detail(saved);
      if (ended && (!archived(item) || archive)) await card(saved);
      else announce('档案已保存');
    });
  }
  function confirmDelete(item) {
    const s = sheet('删除档案？');
    s.body.append(node('p', 'rg-check', '“' + item.name + '”的照片、使用记录和重要事件会一并删除。'));
    const err = node('p', 'rg-error'),
      bar = node('div', 'rg-actions');
    const keep = button('保留档案', 'rg-primary', () => close(s));
    const remove = button('删除', 'rg-danger', async () => {
      if (s.saving) return;
      try {
        s.saving = true;
        remove.disabled = true;
        await commit(item, item, true);
        closeAll();
        announce('已删除档案');
      } catch (e) {
        err.textContent = report(e);
      } finally {
        s.saving = false;
        remove.disabled = false;
      }
    });
    bar.append(keep, remove);
    s.body.append(bar, err);
  }
  function detail(item) {
    const s = sheet('生命档案'),
      b = s.body;
    const editAction = button('编辑', 'rg-text', () => edit(item));
    editAction.setAttribute('aria-label', '编辑档案');
    s.header.insertBefore(editAction, s.header.lastChild);
    const photos = [item.photo, ...(item.extraPhotos || [])].filter(safePhoto);
    function openPhoto(index) {
      const viewer = sheet('照片');
      const img = picture(photos[index], 'full-photo', item.name);
      viewer.body.append(img);
      if (photos.length <= 1) return;
      const counter = node('span');
      counter.setAttribute('role', 'status');
      function show(step) {
        index = (index + step + photos.length) % photos.length;
        img.src = photoSource(photos[index]);
        counter.textContent = '第 ' + (index + 1) + ' 张，共 ' + photos.length + ' 张';
      }
      const toolbar = node('div', 'rg-linkrow');
      toolbar.append(
        button('上一张', 'rg-text', () => show(-1)),
        counter,
        button('下一张', 'rg-text', () => show(1))
      );
      viewer.body.append(toolbar);
      show(0);
      viewer.dialog.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowLeft') show(-1);
        if (e.key === 'ArrowRight') show(1);
      });
      let start;
      img.addEventListener(
        'touchstart',
        (e) => {
          start = e.touches.length === 1 ? e.touches[0] : null;
        },
        { passive: true }
      );
      img.addEventListener('touchend', (e) => {
        if (!start || e.touches.length) return;
        const dx = e.changedTouches[0].clientX - start.clientX,
          dy = e.changedTouches[0].clientY - start.clientY;
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) show(dx > 0 ? -1 : 1);
        start = null;
      });
    }
    if (photos.length) {
      const hero = button('', 'rg-open-photo', () => openPhoto(0));
      hero.setAttribute('aria-label', '查看封面照片');
      hero.append(picture(photos[0], 'rg-hero', item.name + '的照片'));
      b.append(hero);
    }
    const intro = node('section', 'rg-intro'),
      property = node('div', 'rg-property');
    property.append(node('span', '', item.category), node('span', '', statusLabel(archived(item))));
    intro.append(
      property,
      node('h3', '', item.name),
      node(
        'time',
        '',
        displayDate(item.bought) +
          (item.birthTime ? ' ' + item.birthTime : '') +
          ' 至 ' +
          (archived(item) ? displayDate(item.ended) + (item.endTime ? ' ' + item.endTime : '') : '今天')
      )
    );
    const metrics = node('dl', 'rg-metrics');
    function metric(key, val) {
      const m = node('div');
      m.append(node('dt', '', key), node('dd', '', val));
      metrics.append(m);
    }
    metric('陪伴时间', days(item) === null ? '未知' : days(item).toLocaleString('zh-CN') + ' 天');
    if (item.uses != null) metric('使用次数', item.uses.toLocaleString('zh-CN') + ' 次');
    if (item.price != null) {
      metric('购买价格', money(item.price));
      if (days(item) !== null) metric('日均花费', money(item.price / days(item)));
      if (item.uses > 0) metric('次均花费', money(item.price / item.uses));
    }
    b.append(intro, metrics);
    function block(title) {
      const section = node('section', 'rg-block');
      section.append(node('h4', '', title));
      b.append(section);
      return section;
    }
    if (archived(item) && item.outcome) block(t('outcome')).append(node('p', '', item.outcome));
    if (item.folder) metric('物品夹', item.folder);
    if (archived(item) && item.eulogy) block(t('tribute')).append(node('p', '', item.eulogy));
    if (photos.length > 1) {
      const strip = node('div', 'rg-photo-grid');
      photos.forEach((src, i) => {
        const btn = button('', 'rg-photo-tile', () => openPhoto(i));
        btn.setAttribute('aria-label', '查看第 ' + (i + 1) + ' 张照片');
        btn.append(picture(src, 'rg-thumb'));
        if (!i) {
          const badge = node('span', 'rg-photo-badge', '封面');
          badge.prepend(svg('cover'));
          btn.append(badge);
        }
        strip.append(btn);
      });
      block('相册').append(strip);
    }
    if (item.note) block('手记').append(node('p', '', item.note));
    const history = [
      ...(item.events || []).map((v) => ({ date: v.date, time: v.time || '', label: v.text })),
      ...(item.logs || []).map((v) => ({ date: v.date, time: v.time || '', label: '使用 ' + v.count + ' 次' })),
    ].sort((a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time));
    if (history.length) {
      const timeline = node('ol', 'rg-timeline');
      for (const entry of history) {
        const li = node('li');
        li.append(
          node('time', '', displayDate(entry.date) + (entry.time ? ' ' + entry.time : '')),
          node('span', '', entry.label)
        );
        timeline.append(li);
      }
      block('物品足迹').append(
        timeline,
        button('编辑足迹和使用记录', 'rg-text', () => edit(item, false, { tracks: true }))
      );
    }
    const actions = node('div', 'rg-actions rg-block');
    if (item.bought && item.birthTime)
      actions.append(
        button('查看物品八字', 'rg-secondary', () => {
          try {
            const args = [...item.bought.split('-'), ...item.birthTime.split(':')].map(Number);
            const l = Solar.fromYmdHms(...args, 0).getLunar();
            const pillars = [
              l.getYearInGanZhiExact(),
              l.getMonthInGanZhiExact(),
              l.getDayInGanZhiExact(),
              l.getTimeInGanZhi(),
            ];
            const grid = node('div', 'pillars');
            pillars.forEach((v, i) => {
              const col = node('div');
              col.append(node('small', '', ['年柱', '月柱', '日柱', '时柱'][i]));
              for (const c of v) {
                const el = node('b', '', c);
                el.style.color = Object.entries({
                  甲乙寅卯: '#307642',
                  丙丁巳午: '#b43c35',
                  戊己辰戌丑未: '#855329',
                  庚辛申酉: '#927024',
                  壬癸亥子: '#296897',
                }).find(([k]) => k.includes(c))?.[1];
                col.append(el);
              }
              grid.append(col);
            });
            sheet('物品八字').body.append(grid);
          } catch {
            message('物品八字', '该出生日期超出历法支持范围。');
          }
        })
      );
    if (archived(item)) actions.append(button('查看纪念卡', 'rg-primary', () => card(item)));
    if (!archived(item)) actions.append(button(t('archiveAction'), 'rg-secondary', () => edit(item, true)));
    if (archived(item))
      actions.append(
        button(t('resumeAction'), 'rg-secondary', () => {
          const confirm = sheet(t('resumeTitle'));
          confirm.body.append(node('p', 'rg-check', t('resumeDescription')));
          const bar = node('div', 'rg-actions');
          const err = node('p', 'rg-error');
          bar.append(
            button('取消', 'rg-secondary', () => close(confirm)),
            button(t('resumeAction'), 'rg-primary', async () => {
              if (confirm.saving) return;
              try {
                confirm.saving = true;
                const saved = await commit(
                  {
                    ...item,
                    lifeState: activeState,
                    archived: false,
                    ended: '',
                    endTime: '',
                    outcome: '',
                    eulogy: '',
                  },
                  item,
                  false,
                  true
                );
                closeAll();
                detail(saved);
                announce('已' + t('resumeAction'));
              } catch (e) {
                err.textContent = report(e);
              } finally {
                confirm.saving = false;
              }
            })
          );
          confirm.body.append(bar, err);
        })
      );
    const links = node('div', 'rg-linkrow');
    links.append(button('删除档案', 'rg-text rg-destructive', () => confirmDelete(item)));
    b.append(actions, links);
  }
  function drawCover(g, img, x, y, w, h) {
    const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    const sw = w / scale,
      sh = h / scale;
    const setting = Number(document.documentElement.style.getPropertyValue('--photo-grayscale'));
    const grayscale = Number.isFinite(setting) ? Math.max(0, Math.min(1, setting)) : 0;
    g.save();
    g.filter = 'grayscale(' + grayscale + ')';
    g.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, x, y, w, h);
    g.restore();
  }
  function wrapped(g, text, x, y, width, lineHeight, maxLines) {
    const chars = Array.from(String(text));
    let line = '',
      num = 1;
    for (let i = 0; i < chars.length; i++) {
      const c = chars[i];
      if (c === '\n' || g.measureText(line + c).width > width) {
        if (num === maxLines) {
          while (line && g.measureText(line + '…').width > width) line = Array.from(line).slice(0, -1).join('');
          g.fillText(line + '…', x, y);
          return y;
        }
        g.fillText(line, x, y);
        y += lineHeight;
        num++;
        line = c === '\n' ? '' : c;
      } else line += c;
    }
    g.fillText(line, x, y);
    return y;
  }
  function noPhotoArt(g, x, y, w, h) {
    g.save();
    g.translate(x, y);
    g.fillStyle = '#e9e9e9';
    g.fillRect(0, 0, w, h);
    g.beginPath();
    g.rect(0, 0, w, h);
    g.clip();
    g.lineWidth = 2;
    for (let i = 0; i < 9; i++) {
      g.beginPath();
      g.moveTo(-80, h - 12 + i * 17);
      g.bezierCurveTo(w * 0.21, h * 0.21 + i * 12, w * 0.57, h * 0.9 + i * 8, w + 80, h * 0.31 + i * 12);
      g.strokeStyle = '#c6c6c6';
      g.stroke();
    }
    g.translate(w * 0.5, h * 0.54);
    g.lineWidth = 5;
    g.strokeStyle = '#393939';
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-22, 72);
    g.quadraticCurveTo(-2, 11, 32, -72);
    g.stroke();
    function leaf(x1, y1, x2, y2, direction) {
      g.fillStyle = '#686868';
      g.beginPath();
      g.moveTo(x1, y1);
      g.quadraticCurveTo(x1 + direction * 56, y1 - 4, x2, y2);
      g.quadraticCurveTo(x1 + direction * 8, y1 - 48, x1, y1);
      g.fill();
    }
    leaf(-12, 39, -80, -11, -1);
    leaf(-1, 8, 66, -37, 1);
    leaf(12, -23, -34, -77, -1);
    leaf(24, -53, 61, -99, 1);
    g.restore();
  }
  async function makeCard(item) {
    const c = node('canvas');
    c.width = 840;
    c.height = 1080;
    const g = c.getContext('2d'),
      serif = '"Songti SC","Noto Serif CJK SC","SimSun",serif',
      sans = '"Microsoft YaHei",system-ui,sans-serif';
    const text = item.eulogy?.trim() || item.note?.trim() || '';
    g.font = '27px ' + serif;
    const lines = [];
    let line = '';
    for (const ch of text) {
      if (ch === '\n') {
        lines.push(line);
        line = '';
      } else if (line && g.measureText(line + ch).width > 736) {
        lines.push(line);
        line = ch;
      } else line += ch;
    }
    if (line) lines.push(line);
    const extra = Math.max(0, lines.length - 2) * 42;
    if (1080 + extra > 16384) throw new Error('纪念文字换行过多，请减少空行后再生成。');
    c.height = 1080 + extra;
    g.fillStyle = '#fafafa';
    g.fillRect(0, 0, 840, c.height);
    g.fillStyle = '#1b1b1b';
    g.font = '600 30px ' + serif;
    g.fillText(brand, 52, 74);
    g.font = '23px ' + sans;
    g.textAlign = 'right';
    g.fillText('纪念卡', 788, 73);
    g.textAlign = 'left';
    g.fillStyle = '#b4b4b4';
    g.fillRect(52, 100, 736, 2);
    const cover = coverSource(item);
    const img = cover ? await loadImage(cover).catch(() => null) : null;
    if (img) drawCover(g, img, 52, 128, 736, 416);
    else noPhotoArt(g, 52, 128, 736, 416);
    g.fillStyle = '#161616';
    g.font = '600 52px ' + serif;
    const titleEnd = wrapped(g, item.name, 52, 625, 736, 62, 2);
    g.fillStyle = '#606060';
    g.font = '25px ' + sans;
    g.fillText(
      displayDate(item.bought) +
        ' 至 ' +
        (archived(item) ? displayDate(item.ended) + (item.endTime ? ' ' + item.endTime : '') : '今天'),
      52,
      titleEnd + 54
    );
    g.fillStyle = '#363636';
    g.font = '27px ' + serif;
    lines.forEach((line, i) => g.fillText(line, 52, titleEnd + 112 + i * 42));
    g.fillStyle = '#b4b4b4';
    g.fillRect(52, 937 + extra, 736, 2);
    g.fillStyle = '#1b1b1b';
    g.font = '600 38px ' + sans;
    g.fillText(days(item) === null ? '未知' : days(item).toLocaleString('zh-CN') + ' 天', 52, 1003 + extra);
    g.fillStyle = '#5e5e5e';
    g.font = '22px ' + sans;
    g.fillText('陪伴时间', 52, 1041 + extra);
    if (item.uses != null) {
      g.textAlign = 'right';
      g.fillStyle = '#1b1b1b';
      g.font = '600 38px ' + sans;
      g.fillText(item.uses.toLocaleString('zh-CN') + ' 次', 788, 1003 + extra);
      g.fillStyle = '#5e5e5e';
      g.font = '22px ' + sans;
      g.fillText('使用次数', 788, 1041 + extra);
    }
    return c;
  }
  async function saveFile(filename, blob) {
    if (window.GardenNative?.saveFile) {
      await window.GardenNative.saveFile(filename, await fileData(blob));
      return;
    }
    const url = URL.createObjectURL(blob),
      a = node('a');
    a.href = url;
    a.download = filename;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  async function card(item) {
    const s = sheet('纪念卡'),
      status = node('p', 'rg-check', '正在生成纪念卡');
    status.setAttribute('role', 'status');
    s.body.append(status);
    try {
      const canvas = await makeCard(item);
      if (!s.dialog.isConnected) return;
      const blob = await new Promise((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('图片生成失败，请重试。'))), 'image/png')
      );
      if (!s.dialog.isConnected) return;
      const url = URL.createObjectURL(blob);
      const img = picture(url, 'rg-preview-card', item.name + '的纪念卡');
      s.dialog.addEventListener('close', () => URL.revokeObjectURL(url), { once: true });
      const save = button('保存图片', 'rg-primary', async () => {
        try {
          save.disabled = true;
          await saveFile(brand + ' ' + item.name.replace(/[\\/:*?"<>|]/g, '_') + ' 纪念卡.png', blob);
        } catch (e) {
          message('无法保存图片', report(e));
        } finally {
          save.disabled = false;
        }
      });
      s.body.replaceChildren(img, save);
    } catch (e) {
      status.textContent = report(e);
    }
  }
  async function exportBackup() {
    try {
      await init();
      const list = await reload();
      const payload = {
        app: 'object-garden',
        version: 2,
        catalog,
        exportedAt: new Date().toISOString(),
        items: list,
      };
      await saveFile(
        brand + ' ' + localDate() + '.json',
        new Blob([JSON.stringify(payload)], { type: 'application/json' })
      );
    } catch (e) {
      message('无法导出备份', report(e));
    }
  }
  function checkedRecord(v) {
    v = migrateLost(v);
    const text = (s, max) => typeof s === 'string' && s.length <= max;
    const n = (a, max) => a === null || (typeof a === 'number' && Number.isFinite(a) && a >= 0 && a <= max);
    const validEntry = (e) =>
      e &&
      (e.time === undefined ||
        e.time === '' ||
        (typeof e.time === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(e.time))) &&
      (e.date === '' || (validDate(e.date) && e.date >= v.bought && (!v.ended || e.date <= v.ended)));
    if (
      !v ||
      !text(v.id, 120) ||
      !v.id ||
      !text(v.name, 60) ||
      !v.name.trim() ||
      !text(v.category, 40) ||
      !v.category.trim() ||
      (v.bought !== '' && !validDate(v.bought)) ||
      (v.ended !== '' && (!validDate(v.ended) || v.ended < v.bought)) ||
      !n(v.price, 999999999) ||
      !n(v.uses, 999999999) ||
      (v.uses !== null && !Number.isInteger(v.uses)) ||
      !text(v.outcome, 160) ||
      !text(v.note, 1000) ||
      (v.photo !== '' && !safePhoto(v.photo)) ||
      !Array.isArray(v.events) ||
      !v.events.every((e) => validEntry(e) && text(e.text, 400) && e.text.trim()) ||
      !Array.isArray(v.logs || []) ||
      !(v.logs || []).every((e) => validEntry(e) && Number.isInteger(e.count) && e.count > 0) ||
      (v.logs || []).reduce((sum, e) => sum + e.count, 0) > (v.uses || 0) ||
      !text(v.updatedAt, 30) ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v.updatedAt) ||
      !Number.isFinite(Date.parse(v.updatedAt))
    )
      throw new Error('备份中有无效档案，导入已取消。');
    if (
      (v.endTime != null && typeof v.endTime !== 'string') ||
      (v.birthTime != null && typeof v.birthTime !== 'string')
    )
      throw new Error('档案时间无效。');
    if (
      (v.archived !== undefined && typeof v.archived !== 'boolean') ||
      (v.archived === false && (v.ended || v.endTime)) ||
      (v.endTime && !/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(v.endTime)) ||
      (v.extraPhotos !== undefined && (!Array.isArray(v.extraPhotos) || !v.extraPhotos.every(safePhoto))) ||
      (v.birthTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(v.birthTime)) ||
      !text(v.folder ?? '', 40) ||
      !text(v.eulogy ?? '', 1000)
    )
      throw new Error('档案扩展字段无效。');
    return penJournalV2({
      ...(v.penJournalRevision === 2 ? { penJournalRevision: 2 } : {}),
      lifeState: lifeState(v),
      archived: archived(v),
      endTime: v.endTime || '',
      extraPhotos: v.extraPhotos || [],
      birthTime: v.birthTime || '',
      folder: v.folder || '',
      eulogy: v.eulogy || '',
      id: v.id,
      name: v.name,
      category: groupName(v.category),
      bought: v.bought,
      ended: v.ended,
      price: v.price,
      uses: v.uses,
      outcome: v.outcome,
      note: v.note,
      events: v.events.map((e) => ({ date: e.date, time: e.time || '', text: e.text })),
      logs: (v.logs || []).map((e) => ({ date: e.date, time: e.time || '', count: e.count })),
      photo: v.photo,
      updatedAt: v.updatedAt,
    });
  }
  async function importFile(file) {
    if (!file) return;
    try {
      const v = JSON.parse(await file.text());
      if (v?.app !== 'object-garden' || ![1, 2].includes(v.version) || !Array.isArray(v.items))
        throw new Error('请选择应用导出的备份文件。');
      const records = v.items.map(checkedRecord);
      const meta = v.version === 2 ? v.catalog : [];
      const validNames = (a) => Array.isArray(a) && a.every((x) => typeof x === 'string' && x.length <= 120);
      if (
        !Array.isArray(meta) ||
        meta.some(
          (x) =>
            !x ||
            !['group', 'folder', 'garden'].includes(x.kind) ||
            typeof x.name !== 'string' ||
            !x.name.trim() ||
            x.name.length > 40 ||
            x.id !== x.kind + ':' + x.name ||
            (x.kind === 'garden' && (!validNames(x.items) || !validNames(x.folders)))
        )
      )
        throw new Error('备份中的物品分组或集合数据无效。');
      if (new Set(records.map((i) => i.id)).size !== records.length) throw new Error('备份中存在重复档案。');
      const s = sheet('导入备份');
      s.body.append(node('p', 'rg-check', '导入 ' + records.length + ' 份档案。同一物品保留最近保存的版本。'));
      const go = button('导入', 'rg-primary', async () => {
        if (s.saving) return;
        try {
          s.saving = true;
          go.disabled = true;
          await init();
          let count = 0;
          await tx('readwrite', (store, set, fail, t) => {
            const dest = t.objectStore('catalog');
            for (const x of meta) {
              const q = dest.get(x.id);
              q.onsuccess = () => {
                if (!q.result || (x.kind === 'group' && Number.isSafeInteger(x.position))) dest.put(x);
              };
            }
            for (const item of records) {
              const get = store.get(item.id);
              get.onsuccess = () => {
                if (!get.result || get.result.updatedAt < item.updatedAt) {
                  if (item.folder) dest.put({ kind: 'folder', id: 'folder:' + item.folder, name: item.folder });
                  store.put(item);
                  count++;
                }
              };
            }
          });
          await changed();
          close(s);
          message('导入完成', '已新增或更新 ' + count + ' 份档案。');
        } catch (e) {
          message('导入失败', report(e));
        } finally {
          s.saving = false;
          go.disabled = false;
        }
      });
      const actions = node('div', 'rg-actions');
      actions.append(
        go,
        button('取消', 'rg-secondary', () => close(s))
      );
      s.body.append(actions);
    } catch (e) {
      message('导入失败', e instanceof SyntaxError ? '请选择有效的档案备份文件。' : report(e));
    }
  }
  function importBackup() {
    const picker = input('file', '', { accept: '.json,application/json', className: 'rg-file' });
    const cleanup = () => picker.remove();
    picker.addEventListener(
      'change',
      () => {
        const f = picker.files?.[0];
        cleanup();
        importFile(f);
      },
      { once: true }
    );
    picker.addEventListener('cancel', cleanup, { once: true });
    document.body.append(picker);
    picker.click();
  }
  window.Records = {
    coverSource,
    announce,
    outcomes,
    moveToFolder,
    manageFolder,
    deleteFolder: (name) => changeFolder(name, ''),
    reorderGroup,
    archived,
    names,
    addCatalog,
    init,
    list: () => rows.slice(),
    edit,
    detail,
    back,
    card,
    days,
    saveFile,
    exportBackup,
    importBackup,
  };
})();

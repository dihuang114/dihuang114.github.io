'use strict';
(() => {
  let gesture = null,
    suppressClickUntil = 0,
    frame = 0;
  const announce = Records.announce;
  async function reorder(name, target) {
    try {
      await Records.reorderGroup(name, target);
      const sorted = [...document.querySelectorAll('[data-sort-group]')];
      const i = sorted.findIndex((b) => b.dataset.sortGroup === name);
      sorted[i]?.focus({ preventScroll: true });
      if (i >= 0) announce(name + ' 已移到第 ' + (i + 1) + ' 位');
    } catch (err) {
      announce(err.message);
    }
  }
  function start(card, x, y, touch) {
    cancel();
    const { item: id, openFolder, sortGroup } = card.dataset;
    const item = id ? Records.list().find((r) => r.id === id) : null;
    const folders = item ? Records.names('folder').filter((name) => name !== item.folder) : [];
    if (!openFolder && !sortGroup && (!item || (!folders.length && !item.folder))) return;
    const state = { card, item, openFolder, sortGroup, x, y, startX: x, startY: y, touch };
    gesture = state;
    state.timer = setTimeout(() => {
      if (!card.isConnected) {
        cancel();
        return;
      }
      state.active = true;
      state.ghost = document.createElement('div');
      state.ghost.className = 'drag-ghost';
      state.ghost.textContent = item?.name || openFolder || sortGroup;
      document.body.append(state.ghost);
      state.card.classList.add('dragging');
      if (openFolder) {
        state.tray = document.createElement('div');
        state.tray.className = 'folder-trash';
        state.tray.setAttribute('role', 'img');
        state.tray.setAttribute('aria-label', '拖入删除物品夹');
        state.tray.innerHTML =
          '<svg aria-hidden="true" viewBox="0 0 24 24" width="27" height="27" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M9 6V4h6v2m3 0-1 14H7L6 6m4 4v6m4-6v6"/></svg>';
        document.body.append(state.tray);
      } else if (item && (item.folder || !document.querySelector('.folder-tile'))) {
        state.tray = document.createElement('div');
        state.tray.className = 'folder-destinations';
        for (const name of item.folder ? ['', ...folders] : folders) {
          const el = document.createElement('div');
          el.dataset.dropFolder = name;
          el.textContent = name || '移出物品夹';
          state.tray.append(el);
        }
        document.body.append(state.tray);
      }
      state.width = state.ghost.offsetWidth;
      paint();
    }, 360);
  }
  function paint() {
    const g = gesture;
    if (!g?.active) return;
    g.ghost.style.transform =
      'translate(' + Math.min(g.x + 10, innerWidth - g.width - 4) + 'px,' + (g.y - 42) + 'px)';
    const selector = g.openFolder
      ? '.folder-trash'
      : g.sortGroup
        ? '[data-sort-group]'
        : '[data-open-folder],[data-drop-folder]';
    const target = document.elementFromPoint(g.x, g.y)?.closest(selector);
    if (target !== g.target) {
      g.target?.classList.remove('drop-hover');
      target?.classList.add('drop-hover');
      g.target = target;
    }
  }
  function scroll() {
    frame = 0;
    const g = gesture;
    if (!g?.active) return;
    const tray = g.tray?.classList.contains('folder-destinations') ? g.tray : null;
    let scrolled = false;
    if (tray) {
      const bounds = tray.getBoundingClientRect();
      if (g.y >= bounds.top) {
        const before = tray.scrollTop;
        tray.scrollBy(0, g.y < bounds.top + 24 ? -6 : g.y > bounds.bottom - 24 ? 6 : 0);
        scrolled = before !== tray.scrollTop;
      }
    } else if (!g.openFolder) {
      const before = scrollY;
      window.scrollBy(0, g.y < 84 ? -9 : g.y > innerHeight - 84 ? 9 : 0);
      scrolled = before !== scrollY;
    }
    paint();
    if (scrolled) frame = requestAnimationFrame(scroll);
  }
  function move(x, y, e) {
    if (!gesture) return;
    if (!gesture.active) {
      if (Math.hypot(x - gesture.startX, y - gesture.startY) > 10) cancel();
      return;
    }
    if (e.cancelable) e.preventDefault();
    gesture.x = x;
    gesture.y = y;
    if (!frame) frame = requestAnimationFrame(scroll);
  }
  function cancel() {
    if (!gesture) return;
    clearTimeout(gesture.timer);
    cancelAnimationFrame(frame);
    frame = 0;
    gesture.ghost?.remove();
    gesture.tray?.remove();
    gesture.target?.classList.remove('drop-hover');
    gesture.card.classList.remove('dragging');
    gesture = null;
  }
  async function finish(x, y, e) {
    const g = gesture;
    if (!g?.active) {
      cancel();
      return;
    }
    if (e.cancelable) e.preventDefault();
    g.x = x;
    g.y = y;
    paint();
    const target = g.target;
    suppressClickUntil = performance.now() + (g.touch ? 350 : 80);
    cancel();
    if (!target || target === g.card || (g.openFolder && Math.hypot(x - g.startX, y - g.startY) < 10)) return;
    try {
      if (g.openFolder) {
        await Records.deleteFolder(g.openFolder);
        announce('已删除「' + g.openFolder + '」');
      } else if (g.sortGroup) {
        await reorder(g.sortGroup, target.dataset.sortGroup);
      } else {
        const folder = target.dataset.openFolder ?? target.dataset.dropFolder;
        await Records.moveToFolder(g.item.id, folder);
        announce(folder ? '已移入「' + folder + '」' : '已移出物品夹');
      }
    } catch (err) {
      announce(err.message);
    }
  }
  const cardFor = (e) =>
    e.target.closest('.mixed-entries .entry[data-item],.folder-tile[data-open-folder],[data-sort-group]');
  document.addEventListener('mousedown', (e) => {
    const card = cardFor(e);
    if (e.button === 0 && card && !gesture?.touch) start(card, e.clientX, e.clientY, false);
  });
  document.addEventListener('mousemove', (e) => {
    if (!gesture?.touch) move(e.clientX, e.clientY, e);
  });
  document.addEventListener('mouseup', (e) => {
    if (!gesture?.touch) finish(e.clientX, e.clientY, e);
  });
  document.addEventListener(
    'touchstart',
    (e) => {
      const card = cardFor(e);
      if (e.touches.length !== 1) {
        cancel();
        return;
      }
      if (card) start(card, e.touches[0].clientX, e.touches[0].clientY, true);
    },
    { passive: true }
  );
  document.addEventListener(
    'touchmove',
    (e) => {
      if (gesture?.touch) move(e.touches[0].clientX, e.touches[0].clientY, e);
    },
    { passive: false }
  );
  document.addEventListener(
    'touchend',
    (e) => {
      if (gesture?.touch) finish(e.changedTouches[0].clientX, e.changedTouches[0].clientY, e);
    },
    { passive: false }
  );
  document.addEventListener('touchcancel', cancel);
  window.addEventListener('blur', cancel);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      cancel();
      return;
    }
    const name = e.target.dataset?.sortGroup;
    if (!name || gesture) return;
    const delta = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!delta) return;
    e.preventDefault();
    const groups = Records.names('group'),
      target = groups[groups.indexOf(name) + delta];
    if (target) reorder(name, target);
  });
  document.addEventListener('dragstart', (e) => {
    if (cardFor(e)) e.preventDefault();
  });
  document.addEventListener('contextmenu', (e) => {
    if (gesture && cardFor(e)) e.preventDefault();
  });
  document.addEventListener(
    'click',
    (e) => {
      if (e.detail && performance.now() < suppressClickUntil && cardFor(e)) {
        suppressClickUntil = 0;
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },
    true
  );
})();

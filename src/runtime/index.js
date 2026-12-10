/* AGY Sidebar Runtime — Main Lifecycle & Event Coordinator */
import { CFG, DAY, clamp } from './config.js';
import { DOMAdapter } from './adapter.js';
import { ICONS } from './icons.js';
import { createStateStore } from './state.js';
import { createRenderer } from './render.js';
import { createSwipeController } from './swipe.js';
import { createDragController } from './drag.js';
import { createOverlays } from './overlays.js';

export function createInstance() {
  let live = {
    projects: [],
    convs: [],
    liveNodeMap: new Map(),
    newConvBtnMap: new Map(),
    projHeaderBtnMap: new Map(),
    nowRunning: new Set(),
    openConvId: null,
  };
  const readySet = new Set();
  let prevRunningSet = new Set();
  const approvedAtMap = new Map();

  let sidebarRoot = null;
  let nativeSlot = null;
  let styleEl = null;
  let rootEl = null;
  let popEl = null;
  let ctxEl = null;
  let tipEl = null;
  let nativeBarEl = null;

  let observer = null;
  let syncTimer = null;
  let pollTimer = null;
  let retryTimer = null;
  let cleanups = [];
  let unmounted = false;
  let nativeShown = false;

  let lastIdx = 0;
  let pop = null;
  let popSig = '';
  let popHoverT = null;
  let popCloseT = null;
  let popBusy = false;
  let sw = null;
  let suppressClick = false;
  let undoSnap = null;
  let themeMode = 'light';
  let searchOpen = false;
  let scrollSig = '';
  let drawerSig = '';

  const store = createStateStore(() => live);
  const { S } = store;

  const renderer = createRenderer({
    store,
    getLive: () => live,
    getPop: () => pop,
  });

  const overlays = createOverlays({
    getRoot: () => rootEl,
    getPopEl: () => popEl,
    getCtxEl: () => ctxEl,
    getTipEl: () => tipEl,
    isBusyForTip: (t) =>
      document.body.classList.contains('agy-as-dragging') ||
      Boolean(sw && sw.on) ||
      swipe.isWheelActive() ||
      Boolean(pop && t.closest('.as-clipb')),
    onUndo: () => {
      if (!undoSnap) return;
      store.restore(undoSnap);
      undoSnap = null;
      render();
    },
  });

  const snap = () => { undoSnap = store.snapshot(); };

  /* ---------- 横扫与拖拽子控制器 ---------- */
  function swipeLabels(k) {
    const splitAt = k.indexOf(':');
    const t = k.slice(0, splitAt);
    const id = k.slice(splitAt + 1);
    if (t === 'c') {
      const c = store.C(id);
      if (!c) return { r: '', l: '' };
      let r;
      if (c.s === 'attention') r = '切入';
      else if (c.s === 'ready' && store.inMain(c)) r = '已阅';
      else if (store.inClip(c)) r = '拿出夹子';
      else r = store.isPinned(c) ? '取消置顶' : '置顶';
      const l = store.inParkedProject(c) ? '唤醒项目' : (store.inClip(c) ? '归档' : '放进夹子');
      return { r, l };
    }
    const p = store.P(id);
    if (!p) return { r: '', l: '' };
    const r = store.modeOf(id) === 'collapsed' ? '展开' : '收起';
    if (p.loose) return { r, l: '' };
    if (store.isProjParked(p)) return { r: '唤醒', l: '唤醒' };
    return { r, l: '搁置' };
  }

  function doSwipe(k, dir) {
    const splitAt = k.indexOf(':');
    const t = k.slice(0, splitAt);
    const id = k.slice(splitAt + 1);
    if (t === 'c') {
      const c = store.C(id);
      if (!c) return;
      if (dir === 'r') {
        if (c.s === 'attention' || (c.s === 'ready' && store.inMain(c))) approve(id);
        else if (store.inClip(c)) clipToggle(id);
        else pin(id);
      } else {
        if (store.inParkedProject(c)) parkProject(c.p);
        else if (store.inClip(c)) archive(id);
        else clipToggle(id);
      }
      return;
    }
    const p = store.P(id);
    if (!p) return;
    if (!p.loose && (store.isProjParked(p) || dir === 'l')) return parkProject(id);
    if (dir === 'r') {
      S.modes[id] = store.modeOf(id) === 'collapsed' ? 'active' : 'collapsed';
      render();
    }
  }

  const swipe = createSwipeController({
    getRoot: () => rootEl,
    getLabels: swipeLabels,
    onConfirm: doSwipe,
  });

  const drag = createDragController({
    getRoot: () => rootEl,
    getTheme: () => themeMode,
    getConv: store.C,
    pidOf: store.pidOf,
    beforeStart: () => {
      swipe.closeSwipe();
      clearTimeout(popHoverT);
    },
    onDrop: (cid) => clipToggle(cid),
    onCancel: () => render(),
  });

  /* ---------- 待归档夹浮层 ---------- */
  const popItems = () => (pop ? store.clipOf(pop.pid).sort((a, b) => store.ageInClip(a) - store.ageInClip(b)) : []);

  function openPop(pid, { pinned = false, kb = false } = {}) {
    clearTimeout(popCloseT);
    clearTimeout(popHoverT);
    if (!store.clipOf(pid).length) return;
    pop = { pid, pinned, kb, sel: 0 };
    render();
  }

  function closePop() {
    if (!pop) return;
    pop = null;
    clearTimeout(popCloseT);
    render();
  }

  function schedulePopClose() {
    clearTimeout(popCloseT);
    popCloseT = setTimeout(() => {
      if (pop && !pop.pinned) closePop();
    }, CFG.POP_CLOSE_MS);
  }

  function renderPop(opts = {}) {
    if (!popEl) return;
    const items = popItems();
    const badge = pop && rootEl.querySelector(`.as-clipb[data-id="${CSS.escape(pop.pid)}"]`);
    if (!pop || !items.length || !badge || store.isProjParked(store.P(pop.pid))) {
      pop = null;
      popSig = '';
      popEl.classList.remove('show');
      return;
    }
    pop.sel = clamp(pop.sel, 0, items.length - 1);
    const html = renderer.renderPopHtml(items, pop.pid, pop.sel, pop.kb);
    if (html !== popSig) {
      const st = popEl.querySelector('.as-pop-list')?.scrollTop || 0;
      popEl.innerHTML = html;
      popSig = html;
      const nl = popEl.querySelector('.as-pop-list');
      if (nl) nl.scrollTop = st;
    }
    const opening = !popEl.classList.contains('show');
    const sb = rootEl.getBoundingClientRect();
    const r = badge.getBoundingClientRect();
    const h = popEl.offsetHeight;
    const top = clamp(r.top + r.height / 2 - 24, 8, innerHeight - h - 8);
    const ay = clamp(r.top + r.height / 2 - top - 6, 10, Math.max(10, h - 22));
    if (opening || opts.instant) popEl.classList.add('notop');
    popEl.style.left = sb.right + 8 + 'px';
    popEl.style.top = top + 'px';
    popEl.style.setProperty('--ay', ay + 6 + 'px');
    popEl.querySelector('.as-pop-arrow').style.top = ay + 'px';
    if (opening) {
      void popEl.offsetWidth;
      popEl.classList.add('show');
      overlays.hideTip();
    }
    if (opening || opts.instant) requestAnimationFrame(() => popEl.classList.remove('notop'));
    if (pop.kb) popEl.querySelector('.as-pop-row.sel')?.scrollIntoView({ block: 'nearest' });
  }

  function popAct(kind, cids, fn) {
    if (popBusy || !cids.length) return;
    const rows = cids.map((id) => popEl.querySelector(`.as-pop-row[data-cid="${CSS.escape(id)}"]`)).filter(Boolean);
    if (!rows.length) { fn(); return; }
    popBusy = true;
    const stagger = (i) => Math.min(i, 6) * 24;
    rows.forEach((r, i) => setTimeout(() => r.classList.add('leaving', kind === 'back' ? 'to-back' : 'to-arch'), stagger(i)));
    setTimeout(() => { popBusy = false; fn(); }, CFG.POP_LEAVE_MS + stagger(rows.length - 1));
  }

  /* ---------- 渲染与焦点管理 ---------- */
  const rowsList = () => [...rootEl.querySelectorAll('[data-key]')];

  function fixSel() {
    if (!S.sel) return;
    if (rootEl.querySelector(`[data-key="${CSS.escape(S.sel)}"]`)) return;
    const id = S.sel.slice(S.sel.indexOf(':') + 1);
    const alt = id ? rootEl.querySelector(`.as-row[data-type="conv"][data-id="${CSS.escape(id)}"]`) : null;
    if (alt) {
      S.sel = alt.dataset.key;
      alt.classList.add('sel');
      return;
    }
    if (!rootEl.classList.contains('kbnav')) {
      S.sel = null;
      return;
    }
    const rows = rowsList();
    const el = rows[Math.min(lastIdx, rows.length - 1)];
    if (el) {
      S.sel = el.dataset.key;
      el.classList.add('sel');
      el.classList.remove('cold');
    } else {
      S.sel = null;
    }
  }

  function syncTopbar() {
    const bar = rootEl?.querySelector('.as-topbar');
    if (!bar) return;
    bar.classList.toggle('searching', searchOpen || Boolean(S.q.trim()));
  }

  function openSearch({ select = false } = {}) {
    searchOpen = true;
    syncTopbar();
    const qEl = rootEl?.querySelector('.as-q');
    if (qEl) {
      qEl.focus({ preventScroll: true });
      if (select) qEl.select();
    }
  }

  function closeSearch({ clear = false } = {}) {
    const qEl = rootEl?.querySelector('.as-q');
    if (clear) {
      S.q = '';
      if (qEl) qEl.value = '';
    }
    if (!S.q.trim()) searchOpen = false;
    if (qEl && document.activeElement === qEl) qEl.blur();
    syncTopbar();
    if (clear) render();
  }

  function syncThemeTokens() {
    if (!sidebarRoot || !rootEl) return;
    const sampled = DOMAdapter.sampleTheme(sidebarRoot);
    themeMode = sampled.theme;
    [rootEl, popEl, ctxEl, tipEl, nativeBarEl].forEach((el) => {
      if (!el) return;
      el.setAttribute('data-as-theme', sampled.theme);
      el.style.setProperty('--as-solid', sampled.solid);
      if (sampled.font) el.style.setProperty('--as-font', sampled.font);
      if (sampled.selBg) el.style.setProperty('--as-selbg', sampled.selBg);
      else el.style.removeProperty('--as-selbg');
      if (sampled.selShadow) el.style.setProperty('--as-selshadow', sampled.selShadow);
      else el.style.removeProperty('--as-selshadow');
    });
  }

  function render() {
    if (unmounted || !rootEl) return;
    syncThemeTokens();
    syncTopbar();
    const nextScroll = renderer.renderScroll();
    if (nextScroll !== scrollSig) {
      scrollSig = nextScroll;
      rootEl.querySelector('.as-scroll').innerHTML = nextScroll;
    }
    const nextDrawer = renderer.renderDrawer();
    if (nextDrawer !== drawerSig) {
      drawerSig = nextDrawer;
      rootEl.querySelector('.as-drawer').innerHTML = nextDrawer;
    }
    const glassBtn = rootEl.querySelector('.as-tgl.glass');
    if (glassBtn) {
      glassBtn.classList.toggle('on', S.glass);
      glassBtn.innerHTML = S.glass ? ICONS.glass : ICONS.glassOff;
      glassBtn.setAttribute('data-tip', S.glass ? `${CFG.HOT_HOURS}h 毛玻璃：已开启` : `${CFG.HOT_HOURS}h 毛玻璃：已关闭`);
      glassBtn.setAttribute('data-tip-sub', S.glass ? '点此关闭，全部会话保持清晰' : '点此开启，非活跃旧会话淡化退居次席');
    }
    fixSel();
    renderPop();
    swipe.reapplyOpen();
    store.saveState();
  }

  /* ---------- 业务动作与原生转发 ---------- */
  function openConvInNative(id) {
    S.open = id;
    readySet.delete(id);
    const c = store.C(id);
    if (c && c.s === 'ready') c.s = 'idle';
    const target = live.liveNodeMap.get(id);
    if (target && target.isConnected) {
      try {
        const link = target.matches('a[href]') ? target : target.querySelector('a[href]');
        (link || target).click();
      } catch {}
    }
    render();
  }

  function triggerNewConvInProject(pid) {
    const btn = live.newConvBtnMap.get(pid);
    if (btn && btn.isConnected) {
      try { btn.click(); return true; } catch {}
    }
    overlays.toast('未定位到原生新建按钮，可点右上角👁临时切回原版');
    return false;
  }

  function hLabel(c) {
    if (store.inParkedProject(c)) return '唤醒项目';
    return store.isClipped(c) || store.inClip(c) ? '拿出夹子' : '放进夹子';
  }

  function approve(id) {
    const c = store.C(id);
    if (!c || !store.alive(c)) return;
    if (c.s === 'attention') {
      openConvInNative(id);
      overlays.toast(`已切入处理 · ${c.t}`);
    } else if (c.s === 'ready') {
      snap();
      readySet.delete(id);
      approvedAtMap.set(id, Date.now());
      c.s = 'done';
      if (!store.isPinned(c)) {
        S.clip[id] = { ...S.clip[id], clipped: true, clipAgoTs: Date.now() };
      }
      overlays.toast(`已阅 · ${c.t}${store.isPinned(c) ? '' : '（已收进夹子）'}`, true);
      render();
    }
  }

  function pin(id) {
    const c = store.C(id);
    if (!c) return;
    snap();
    const next = !store.isPinned(c);
    S.pins[id] = next;
    if (next && S.clip[id]) S.clip[id].clipped = false;
    overlays.toast(`${next ? '已置顶' : '已取消置顶'} · ${c.t}`, true);
    render();
  }

  function clipToggle(id) {
    const c = store.C(id);
    if (!c) return;
    snap();
    if (store.isClipped(c) || store.inClip(c)) {
      S.clip[id] = { clipped: false, noAuto: false };
      overlays.toast(`已拿出夹子 · ${c.t}`, true);
    } else {
      S.clip[id] = { clipped: true, clipAgoTs: Date.now(), noAuto: false };
      S.pins[id] = false;
      overlays.toast(`${store.isUrgent(c) ? '完成后自动收进夹子' : '已放进夹子'} · ${c.t}`, true);
    }
    render();
  }

  function archive(id) {
    const c = store.C(id);
    if (!c || !store.alive(c)) return;
    snap();
    S.archived[id] = { at: Date.now() };
    overlays.toast(`已本地归档 · ${c.t}`, true);
    render();
  }

  function archiveMany(ids, label) {
    if (!ids.length) return;
    snap();
    ids.forEach((id) => { S.archived[id] = { at: Date.now() }; });
    overlays.toast(`${label} · ${ids.length} 条`, true);
    render();
  }

  function autoArchive() {
    const ids = live.convs.filter(store.shouldAutoArchive).map((c) => c.id);
    if (!ids.length) return false;
    const before = store.snapshot();
    ids.forEach((id) => { S.archived[id] = { at: Date.now(), auto: true }; });
    overlays.toast(`已自动归档 ${ids.length} 条（在夹子里超过 ${CFG.CLIP_AUTO_ARCHIVE_DAYS} 天）`, () => {
      store.restore(before);
      ids.forEach((id) => { S.clip[id] = { ...S.clip[id], noAuto: true }; });
      render();
    });
    return true;
  }

  function parkProject(id) {
    const p = store.P(id);
    if (!p || p.loose) return;
    snap();
    if (store.isProjParked(p)) {
      S.park[id] = { parked: false, keep: true, wokeAt: Date.now() };
      overlays.toast(`已唤醒项目 · ${p.name}`, true);
    } else {
      S.park[id] = { parked: true, keep: false };
      overlays.toast(`已搁置项目 · ${p.name}`, true);
    }
    render();
  }

  function hAction(t) {
    if (!t) return;
    if (t.type === 'p') return parkProject(t.id);
    const c = store.C(t.id);
    if (!c) return;
    if (store.inParkedProject(c)) return parkProject(c.p);
    clipToggle(t.id);
  }

  function cycleProject(id) {
    const nativeHdr = live.projHeaderBtnMap?.get(id);
    if (nativeHdr && !nativeHdr.expanded && store.convsOf(id).length === 0 && nativeHdr.btn?.isConnected) {
      try { nativeHdr.btn.click(); } catch {}
      S.modes[id] = 'active';
      scheduleSync();
      return;
    }
    if (store.modeOf(id) === 'collapsed') { S.modes[id] = 'active'; return; }
    if (store.mainOf(id).length) S.modes[id] = 'collapsed';
    else if (store.clipOf(id).length) pop = { pid: id, pinned: true, kb: false, sel: 0 };
  }

  function targetOf(el) {
    if (!el) return null;
    const { type, id } = el.dataset;
    if (type === 'conv') return { type: 'c', id };
    if (type === 'project' || type === 'pproject') return { type: 'p', id };
    return null;
  }

  function activate(el) {
    const { type, id, key } = el.dataset;
    lastIdx = rowsList().indexOf(el);
    switch (type) {
      case 'conv':
        S.sel = key;
        openConvInNative(id);
        return;
      case 'project':
        S.sel = null;
        cycleProject(id);
        break;
      case 'pproject':
        S.sel = null;
        S.pexp[id] = !S.pexp[id];
        break;
      case 'group':
        S.sel = null;
        S.gc[id] = !S.gc[id];
        break;
      case 'drawer':
        S.sel = null;
        S.drawer = !S.drawer;
        break;
    }
    render();
  }

  function doAction(a, id) {
    if (a === 'allmode') {
      const open = store.anyProjectOpen();
      store.visibleProjects().forEach((p) => { S.modes[p.id] = open ? 'collapsed' : 'active'; });
    } else if (a === 'clearfilter') {
      closeSearch({ clear: true });
      return;
    } else if (a === 'newconv') {
      triggerNewConvInProject(id);
      return;
    } else if (a === 'clip') {
      if (pop && pop.pid === id && pop.pinned) { closePop(); return; }
      return openPop(id, { pinned: true });
    }
    render();
  }

  function buildCtxItems(t) {
    const items = [];
    if (t.type === 'c') {
      const c = store.C(t.id);
      if (!c) return items;
      items.push(['打开', '↵', () => openConvInNative(c.id)]);
      if (c.s === 'attention') items.push(['切入处理', '空格', () => approve(c.id)]);
      if (c.s === 'ready' && store.inMain(c)) items.push(['标记已阅', '空格', () => approve(c.id)]);
      items.push('-');
      items.push([store.isPinned(c) ? '取消置顶' : '置顶', 'P', () => pin(c.id)]);
      items.push([hLabel(c), 'H', () => hAction(t)]);
      items.push(['本地归档', 'E', () => archive(c.id)]);
      return items;
    }
    const p = store.P(t.id);
    if (!p) return items;
    if (!p.loose) items.push(['新建对话', '', () => triggerNewConvInProject(p.id)]);
    if (!store.isProjParked(p)) {
      const collapsed = store.modeOf(p.id) === 'collapsed';
      items.push([collapsed ? '展开' : '收起', collapsed ? '→' : '←', () => {
        S.modes[p.id] = collapsed ? 'active' : 'collapsed';
        render();
      }]);
      const n = store.clipOf(p.id).length;
      if (n) {
        items.push([`打开待归档夹（${n}）`, '', () => openPop(p.id, { pinned: true })]);
        items.push(['夹子全部归档', '', () => archiveMany(store.clipOf(p.id).map((c) => c.id), '全部归档')]);
      }
    }
    if (!p.loose) {
      if (items.length) items.push('-');
      items.push([store.isProjParked(p) ? '唤醒项目' : '搁置项目', 'H', () => parkProject(p.id)]);
    }
    return items;
  }

  /* ---------- 原生同步与视图切换 ---------- */
  function syncFromNative() {
    if (unmounted || !nativeSlot || !nativeSlot.isConnected) return;
    const scraped = DOMAdapter.scrape(nativeSlot, readySet, prevRunningSet, approvedAtMap);
    live = scraped;
    prevRunningSet = scraped.nowRunning;
    if (scraped.openConvId && scraped.openConvId !== S.open) {
      S.open = scraped.openConvId;
      if (S.sel && !S.sel.endsWith(':' + scraped.openConvId)) S.sel = null;
    }
    autoArchive();
    if (!(sw && sw.on) && !swipe.isWheelActive() && !nativeShown) render();
  }

  function scheduleSync() {
    clearTimeout(syncTimer);
    syncTimer = setTimeout(syncFromNative, CFG.SYNC_DEBOUNCE_MS);
  }

  function setNativeVisible(show) {
    nativeShown = show;
    if (show) {
      closePop();
      overlays.hideCtx();
      overlays.hideTip();
      nativeSlot.removeAttribute(CFG.HIDDEN_ATTR);
      rootEl.style.display = 'none';
      if (!nativeBarEl) {
        nativeBarEl = document.createElement('div');
        nativeBarEl.id = CFG.NATIVE_BAR_ID;
        nativeBarEl.innerHTML = `<span>正在查看原版侧栏</span><button type="button">回到增强侧栏</button>`;
        nativeBarEl.querySelector('button').onclick = () => setNativeVisible(false);
        nativeSlot.parentElement.insertBefore(nativeBarEl, nativeSlot);
      }
      nativeBarEl.style.display = 'flex';
      syncThemeTokens();
    } else {
      if (nativeBarEl) nativeBarEl.style.display = 'none';
      nativeSlot.setAttribute(CFG.HIDDEN_ATTR, '1');
      rootEl.style.display = 'flex';
      syncFromNative();
    }
  }

  /* ---------- 事件绑定 ---------- */
  function on(target, event, handler, opts) {
    target.addEventListener(event, handler, opts);
    cleanups.push(() => target.removeEventListener(event, handler, opts));
  }

  function bindEvents() {
    const qEl = rootEl.querySelector('.as-q');
    const scrollEl = rootEl.querySelector('.as-scroll');
    const drawerEl = rootEl.querySelector('.as-drawer');
    const swallowClick = () => { suppressClick = true; setTimeout(() => { suppressClick = false; }, 0); };

    on(rootEl, 'mousedown', (e) => {
      rootEl.classList.remove('kbnav');
      if (e.target.closest('button')) e.preventDefault();
      if (!e.target.closest('input') && document.activeElement === qEl) qEl.blur();
      if (!e.target.closest('input')) rootEl.focus({ preventScroll: true });
    });
    on(popEl, 'mousedown', (e) => e.preventDefault());

    on(rootEl, 'click', (e) => {
      if (suppressClick) { suppressClick = false; return; }
      if (e.target.closest('.as-sw.open .as-sw-l, .as-sw.open .as-sw-r')) {
        swipe.confirmSwipe();
        return;
      }
      if (swipe.hasOpen()) {
        const onOpen = e.target.closest('.as-sw.open');
        swipe.closeSwipe();
        if (onOpen) return;
      }
      const a = e.target.closest('[data-action]');
      if (a) { doAction(a.dataset.action, a.dataset.id); return; }
      const r = e.target.closest('[data-key]');
      if (r) activate(r);
    });

    on(rootEl, 'contextmenu', (e) => {
      const r = e.target.closest('[data-key]');
      const t = targetOf(r);
      if (!t) return;
      e.preventDefault();
      S.sel = r.dataset.key;
      lastIdx = rowsList().indexOf(r);
      render();
      overlays.showCtx(buildCtxItems(t), e.clientX, e.clientY);
    });

    on(ctxEl, 'click', overlays.handleCtxClick);

    on(document, 'mousedown', (e) => {
      if (overlays.isCtxOpen() && !e.target.closest('#' + CFG.CTX_ID)) overlays.hideCtx();
      if (swipe.hasOpen() && !e.target.closest('#' + CFG.ROOT_ID)) swipe.closeSwipe();
      if (pop && pop.pinned && !e.target.closest('#' + CFG.POP_ID) && !e.target.closest('.as-clipb')) closePop();
    });

    on(document, 'mouseover', overlays.onTipOver);
    on(document, 'mouseout', overlays.onTipOut);
    ['mousedown', 'wheel', 'keydown'].forEach((ev) => on(document, ev, overlays.hideTip, { capture: true, passive: true }));

    on(rootEl, 'mouseover', (e) => {
      if (document.body.classList.contains('agy-as-dragging')) return;
      const b = e.target.closest('.as-clipb');
      if (!b || b.classList.contains('empty')) return;
      clearTimeout(popCloseT);
      if (pop && (pop.pid === b.dataset.id || pop.pinned)) return;
      clearTimeout(popHoverT);
      popHoverT = setTimeout(() => openPop(b.dataset.id), pop ? 0 : CFG.POP_HOVER_MS);
    });
    on(rootEl, 'mouseout', (e) => {
      const b = e.target.closest('.as-clipb');
      if (!b) return;
      if (e.relatedTarget && (b.contains(e.relatedTarget) || e.relatedTarget.closest?.('#' + CFG.POP_ID))) return;
      clearTimeout(popHoverT);
      if (pop && !pop.pinned) schedulePopClose();
    });
    on(popEl, 'mouseenter', () => clearTimeout(popCloseT));
    on(popEl, 'mouseleave', () => { if (pop && !pop.pinned) schedulePopClose(); });
    on(popEl, 'click', (e) => {
      if (suppressClick) { suppressClick = false; return; }
      if (!pop) return;
      const b = e.target.closest('[data-pact]');
      const row = e.target.closest('.as-pop-row');
      if (b) {
        const a = b.dataset.pact;
        pop.pinned = true;
        if (a === 'all') {
          const ids = popItems().map((c) => c.id);
          popAct('arch', ids, () => archiveMany(ids, '全部归档'));
        } else if (a === 'quick') {
          const ids = popItems().filter((c) => store.ageInClip(c) > CFG.CLIP_QUICK_DAYS * DAY).map((c) => c.id);
          popAct('arch', ids, () => archiveMany(ids, `归档 ${CFG.CLIP_QUICK_DAYS} 天以上的`));
        } else if (a === 'back' && row) {
          const id = row.dataset.cid;
          popAct('back', [id], () => clipToggle(id));
        } else if (a === 'arch' && row) {
          const id = row.dataset.cid;
          popAct('arch', [id], () => archive(id));
        }
        return;
      }
      if (row) {
        pop.pinned = true;
        pop.sel = +row.dataset.i;
        openConvInNative(row.dataset.cid);
      }
    });

    /* 指针：横扫 / 拖拽进出夹子 */
    on(document, 'pointerdown', (e) => {
      if (e.button !== 0) return;
      if (e.target.closest('.as-pico, .as-pbtn, .as-sw-l, .as-sw-r')) return;
      const w = e.target.closest('#agy-as-root .as-sw');
      const pr = e.target.closest('#agy-as-pop .as-pop-row');
      if (!w && !pr) return;
      const cid = pr ? pr.dataset.cid : (w.dataset.sw.startsWith('c:') ? w.dataset.sw.slice(2) : null);
      sw = { w, pr, src: pr || w, row: w ? w.querySelector('.as-row') : pr, px: e.clientX, py: e.clientY, on: false, mode: null, id: e.pointerId, cid };
    });
    on(document, 'pointermove', (e) => {
      if (!sw || e.pointerId !== sw.id) return;
      const dx = e.clientX - sw.px;
      const dy = e.clientY - sw.py;
      const adx = Math.abs(dx);
      const ady = Math.abs(dy);
      if (!sw.on) {
        const cObj = sw.cid ? store.C(sw.cid) : null;
        const canDrag = sw.cid && cObj && (sw.pr || !store.inClip(cObj));
        if (sw.w && adx > 8 && adx > ady * 1.3) {
          sw.on = true; sw.mode = 'swipe'; sw.src.setPointerCapture(e.pointerId); swipe.startSwipe(sw); swipe.moveSwipe(sw, dx);
        } else if (canDrag && (sw.pr ? Math.hypot(dx, dy) > CFG.DRAG_START : (ady > CFG.DRAG_START && ady >= adx))) {
          sw.on = true; sw.mode = 'drag'; sw.src.setPointerCapture(e.pointerId); drag.startDrag(sw, e);
        } else if (ady > 12) {
          sw = null;
        }
        return;
      }
      if (sw.mode === 'swipe') swipe.moveSwipe(sw, dx);
      else drag.moveDrag(sw, e);
    });
    const endPointer = (cancel) => {
      if (!sw) return;
      if (sw.on) {
        if (sw.mode === 'swipe') cancel ? swipe.resetSwipe(sw) : swipe.endSwipe(sw);
        else { if (cancel) sw.ok = false; drag.endDrag(sw); }
        swallowClick();
      }
      sw = null;
    };
    on(document, 'pointerup', () => endPointer(false));
    on(document, 'pointercancel', () => endPointer(true));

    on(scrollEl, 'wheel', swipe.onWheel, { passive: false });
    on(drawerEl, 'wheel', swipe.onWheel, { passive: false });
    on(scrollEl, 'scroll', () => {
      if (pop) renderPop({ instant: true });
      if (swipe.hasOpen() && !swipe.isWheelActive() && !(sw && sw.on) && Math.abs(scrollEl.scrollTop - swipe.getOpenScrollTop()) > CFG.SCROLL_CLOSE_PX) {
        swipe.closeSwipe();
      }
    });

    on(rootEl.querySelector('.as-tgl.search-trigger'), 'click', () => openSearch({ select: true }));
    on(rootEl.querySelector('.as-search-x'), 'click', () => closeSearch({ clear: true }));
    on(rootEl.querySelector('.as-tgl.glass'), 'click', () => { S.glass = !S.glass; render(); });
    on(rootEl.querySelector('.as-tgl.native'), 'click', () => setNativeVisible(true));
    on(qEl, 'input', () => { S.q = qEl.value; render(); });
    on(qEl, 'blur', () => {
      if (!qEl.value.trim()) {
        searchOpen = false;
        syncTopbar();
      }
    });
    on(window, 'resize', () => { if (pop) renderPop({ instant: true }); });

    on(document, 'keydown', (e) => {
      const mod = e.metaKey || e.ctrlKey;
      const activeEl = document.activeElement;
      const inInput = e.target === qEl;
      const isTypingElsewhere =
        !inInput &&
        Boolean(e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT' || e.target.isContentEditable));
      if (isTypingElsewhere) return;

      if (mod && e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (nativeShown) setNativeVisible(false);
        closePop();
        openSearch({ select: true });
        return;
      }

      const inSidebar = Boolean(activeEl && (rootEl.contains(activeEl) || popEl.contains(activeEl)));

      if (e.key === 'Escape') {
        if (overlays.isCtxOpen()) { e.preventDefault(); overlays.hideCtx(); return; }
        if (swipe.hasOpen()) { e.preventDefault(); swipe.closeSwipe(); return; }
        if (pop) { e.preventDefault(); closePop(); return; }
        if (inInput || searchOpen || S.q) {
          e.preventDefault();
          closeSearch({ clear: true });
        }
        return;
      }

      if (!inSidebar) return;

      if (swipe.hasOpen() && !inInput && e.key === 'Enter') {
        e.preventDefault();
        swipe.confirmSwipe();
        return;
      }

      if (pop && pop.pinned && !inInput) {
        const items = popItems();
        const cur = items[pop.sel];
        switch (e.key) {
          case 'ArrowDown':
          case 'ArrowUp':
            e.preventDefault();
            pop.kb = true;
            pop.sel = e.key === 'ArrowDown' ? Math.min(items.length - 1, pop.sel + 1) : Math.max(0, pop.sel - 1);
            if (items[pop.sel]) openConvInNative(items[pop.sel].id);
            else render();
            return;
          case 'Enter':
            e.preventDefault();
            if (cur) openConvInNative(cur.id);
            return;
          case 'h':
          case 'H':
            e.preventDefault();
            if (cur) popAct('back', [cur.id], () => clipToggle(cur.id));
            return;
          case 'e':
          case 'E':
          case 'Backspace':
          case 'Delete':
            e.preventDefault();
            if (mod) {
              const ids = items.map((c) => c.id);
              popAct('arch', ids, () => archiveMany(ids, '全部归档'));
            } else if (cur) {
              popAct('arch', [cur.id], () => archive(cur.id));
            }
            return;
          case 'ArrowLeft':
            e.preventDefault();
            closePop();
            return;
        }
        if (!mod) return;
      }

      if (inInput) {
        if (e.key === 'ArrowDown' || e.key === 'Enter') {
          e.preventDefault();
          qEl.blur();
          rootEl.focus({ preventScroll: true });
          const first = rootEl.querySelector('[data-type="conv"]');
          if (first) activate(first);
        }
        return;
      }

      if (mod || e.altKey) return;
      if (/^(Arrow|Enter$| $|[hHeEpP]$|Backspace$|Delete$)/.test(e.key)) rootEl.classList.add('kbnav');
      const rows = rowsList();
      const i = rows.findIndex((r) => r.dataset.key === S.sel);
      const el = rows[i];

      switch (e.key) {
        case 'ArrowDown':
        case 'ArrowUp': {
          e.preventDefault();
          const j = e.key === 'ArrowDown' ? Math.min(rows.length - 1, i + 1) : Math.max(0, i < 0 ? 0 : i - 1);
          const t = rows[j];
          if (!t) break;
          S.sel = t.dataset.key;
          lastIdx = j;
          if (t.dataset.type === 'conv') openConvInNative(t.dataset.id);
          else render();
          rootEl.querySelector(`[data-key="${CSS.escape(S.sel)}"]`)?.scrollIntoView({ block: 'nearest' });
          break;
        }
        case 'ArrowLeft':
        case 'ArrowRight': {
          if (!el) break;
          e.preventDefault();
          const right = e.key === 'ArrowRight';
          const { type, id } = el.dataset;
          if (type === 'project') {
            if (right) {
              if (store.modeOf(id) === 'collapsed') S.modes[id] = 'active';
              else if (store.clipOf(id).length) {
                pop = { pid: id, pinned: true, kb: true, sel: 0 };
                const f = popItems()[0];
                if (f) openConvInNative(f.id);
              }
            } else {
              S.modes[id] = 'collapsed';
            }
          } else if (type === 'group') S.gc[id] = !right;
          else if (type === 'drawer') S.drawer = right;
          else if (type === 'pproject') S.pexp[id] = right;
          render();
          break;
        }
        case 'Enter':
          e.preventDefault();
          if (el) activate(el);
          break;
        case ' ': {
          e.preventDefault();
          const t = targetOf(el);
          if (t && t.type === 'c') approve(t.id);
          break;
        }
        case 'h':
        case 'H': {
          e.preventDefault();
          const t = targetOf(el);
          if (t) { lastIdx = i; hAction(t); }
          break;
        }
        case 'e':
        case 'E':
        case 'Backspace':
        case 'Delete': {
          const t = targetOf(el);
          if (t && t.type === 'c') { e.preventDefault(); lastIdx = i; archive(t.id); }
          break;
        }
        case 'p':
        case 'P': {
          e.preventDefault();
          const t = targetOf(el);
          if (t && t.type === 'c') pin(t.id);
          break;
        }
      }
    });
  }

  /* ---------- 挂载 / 卸载 / 诊断 ---------- */
  function mountNow(cssText, attempt = 0) {
    if (unmounted) return false;
    const layout = DOMAdapter.findNativeLayout();
    if (!layout || !layout.nativeSlot) {
      if (attempt < CFG.MOUNT_MAX_RETRIES) {
        retryTimer = setTimeout(() => mountNow(cssText, attempt + 1), CFG.MOUNT_RETRY_MS);
      }
      return false;
    }

    sidebarRoot = layout.sidebarRoot;
    nativeSlot = layout.nativeSlot;

    styleEl = document.getElementById(CFG.STYLE_ID);
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = CFG.STYLE_ID;
      document.head.appendChild(styleEl);
    }
    if (cssText) styleEl.textContent = cssText;

    nativeSlot.setAttribute(CFG.HIDDEN_ATTR, '1');

    rootEl = document.createElement('div');
    rootEl.id = CFG.ROOT_ID;
    rootEl.tabIndex = -1;
    rootEl.innerHTML = renderer.buildShellHtml();
    nativeSlot.parentElement.insertBefore(rootEl, nativeSlot.nextSibling);

    popEl = document.createElement('div');
    popEl.id = CFG.POP_ID;
    document.body.appendChild(popEl);

    ctxEl = document.createElement('div');
    ctxEl.id = CFG.CTX_ID;
    document.body.appendChild(ctxEl);

    tipEl = document.createElement('div');
    tipEl.id = CFG.TIP_ID;
    document.body.appendChild(tipEl);

    bindEvents();
    syncFromNative();

    observer = new MutationObserver(() => scheduleSync());
    observer.observe(nativeSlot, { childList: true, subtree: true, characterData: true, attributes: true });
    pollTimer = setInterval(syncFromNative, CFG.POLL_MS);

    return true;
  }

  function unmount() {
    unmounted = true;
    clearTimeout(retryTimer);
    clearTimeout(syncTimer);
    clearTimeout(popHoverT);
    clearTimeout(popCloseT);
    clearInterval(pollTimer);
    swipe.dispose();
    overlays.dispose();
    if (observer) { observer.disconnect(); observer = null; }
    cleanups.forEach((fn) => { try { fn(); } catch {} });
    cleanups = [];
    document.body.classList.remove('agy-as-dragging');
    [CFG.ROOT_ID, CFG.POP_ID, CFG.CTX_ID, CFG.TIP_ID, CFG.GHOST_ID, CFG.NATIVE_BAR_ID, CFG.STYLE_ID].forEach((id) => {
      document.getElementById(id)?.remove();
    });
    document.querySelectorAll(`[${CFG.HIDDEN_ATTR}]`).forEach((el) => el.removeAttribute(CFG.HIDDEN_ATTR));
    rootEl = popEl = ctxEl = tipEl = nativeBarEl = styleEl = nativeSlot = sidebarRoot = null;
  }

  function inspect() {
    const diag = DOMAdapter.diagnose();
    const layout = DOMAdapter.findNativeLayout();
    if (!layout) return { ok: false, reason: '未找到左侧原生侧栏（需包含 New Conversation / Projects）', diag };
    const theme = DOMAdapter.sampleTheme(layout.sidebarRoot);
    const scraped = layout.nativeSlot ? DOMAdapter.scrape(layout.nativeSlot, readySet, prevRunningSet, approvedAtMap) : null;
    return {
      ok: Boolean(layout.nativeSlot),
      mounted: Boolean(document.getElementById(CFG.ROOT_ID)),
      theme: theme.theme,
      sidebarTag: layout.sidebarRoot.tagName,
      slotTag: layout.nativeSlot ? layout.nativeSlot.tagName : null,
      projectsCount: scraped ? scraped.projects.length : 0,
      convsCount: scraped ? scraped.convs.length : 0,
      projects: scraped ? scraped.projects.map((p) => p.name) : [],
      diag,
    };
  }

  return { mountNow, unmount, inspect, toggleNative: () => setNativeVisible(!nativeShown), getState: () => S };
}

export function installGlobalApi(target = typeof window !== 'undefined' ? window : null) {
  if (!target) return null;
  target.__agySidebar = {
    mount(cssText) {
      if (target.__agySidebarActive) {
        target.__agySidebarActive.unmount();
        target.__agySidebarActive = null;
      }
      const inst = createInstance();
      target.__agySidebarActive = inst;
      const mounted = inst.mountNow(cssText, 0);
      const { ok, theme, projectsCount, convsCount } = inst.inspect();
      return { mounted, ok, theme, projectsCount, convsCount };
    },
    unmount() {
      if (target.__agySidebarActive) {
        target.__agySidebarActive.unmount();
        target.__agySidebarActive = null;
      } else {
        [CFG.ROOT_ID, CFG.POP_ID, CFG.CTX_ID, CFG.TIP_ID, CFG.GHOST_ID, CFG.NATIVE_BAR_ID, CFG.STYLE_ID].forEach((id) => {
          document.getElementById(id)?.remove();
        });
        document.querySelectorAll(`[${CFG.HIDDEN_ATTR}]`).forEach((el) => el.removeAttribute(CFG.HIDDEN_ATTR));
      }
      return { unmounted: true };
    },
    inspect() {
      return createInstance().inspect();
    },
    toggleNative() {
      target.__agySidebarActive?.toggleNative();
    },
    getState() {
      return target.__agySidebarActive ? target.__agySidebarActive.getState() : null;
    },
  };
  return target.__agySidebar;
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  installGlobalApi(window);
}

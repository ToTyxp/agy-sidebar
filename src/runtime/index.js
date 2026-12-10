/* AGY Sidebar Runtime — Main Lifecycle & Event Coordinator */
import { CFG, DAY, clamp } from './config.js';
import { DOMAdapter } from './adapter.js';
import { ICONS } from './icons.js';
import { createStateStore } from './state.js';
import { createRenderer, flipPatch } from './render.js';
import { createSwipeController } from './swipe.js';
import { createDragController } from './drag.js';
import { createOverlays } from './overlays.js';

export function createInstance() {
  let live = {
    projects: [],
    convs: [],
    liveNodeMap: new Map(),
    liveRowElMap: new Map(),
    newConvBtnMap: new Map(),
    projHeaderBtnMap: new Map(),
    nowRunning: new Set(),
    openConvId: null,
  };
  const readySet = new Set();
  const readyVisitedSet = new Set();
  const readyDismissedSet = new Set();
  const readyLeaveTimers = new Map();
  let prevAttentionSet = new Set();
  const attentionHoldMap = new Map();
  let prevRunningSet = new Set();
  const approvedAtMap = new Map();
  let renamingConvId = null;

  let sidebarRoot = null;
  let nativeSlot = null;
  let styleEl = null;
  let rootEl = null;
  let popEl = null;
  let railPopEl = null;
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
  let railPop = null; // { pid, gid } | null
  let railPopSig = '';
  let railHoverT = null;
  let railCloseT = null;
  let railParkT = null;
  let railSuppressKey = ''; // 点击图标跳转后抑制同一微点再次触发悬停，直到鼠标移出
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
    getRailPop: () => railPop,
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
      clearTimeout(railHoverT);
      closeRailPop();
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
    if (railPop) closeRailPop({ skipRender: true });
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
      popEl.style.left = '-9999px';
      popEl.style.top = '-9999px';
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

  /* ---------- 树枝状态向下浮层（交互同待归档 📎，弹出在图标正下方） ---------- */
  function railPopItems(pid, gid) {
    const p = store.P(pid);
    if (!p) return [];
    const parked = store.isProjParked(p);
    if (parked) {
      if (!S.drawer || !S.pexp[pid]) return [];
    } else if (store.modeOf(pid) === 'collapsed') {
      return [];
    }
    const pool = parked ? store.convsOf(pid) : store.mainOf(pid);
    return pool.filter((c) => store.stageGroupOf(c) === gid).sort((a, b) => a.ago - b.ago);
  }

  function hideRailPopDom(immediate = false) {
    railPopSig = '';
    if (!railPopEl) return;
    if (immediate) {
      clearTimeout(railParkT);
      railParkT = null;
      railPopEl.classList.remove('show', 'above', 'notop');
      railPopEl.style.left = '-9999px';
      railPopEl.style.top = '-9999px';
      return;
    }
    const wasShown = railPopEl.classList.contains('show');
    railPopEl.classList.remove('show', 'notop');
    if (!wasShown && railPopEl.style.left === '-9999px') return;
    if (!wasShown && railParkT) return;
    clearTimeout(railParkT);
    // 等待淡出过渡结束后再移出视口，避免生硬闪断，同时收起期间 pointer-events 已禁用
    railParkT = setTimeout(() => {
      railParkT = null;
      if (!railPop && railPopEl && !railPopEl.classList.contains('show')) {
        railPopEl.classList.remove('above');
        railPopEl.style.left = '-9999px';
        railPopEl.style.top = '-9999px';
      }
    }, 200);
  }

  function syncRailDotOnState() {
    if (!rootEl) return;
    rootEl.querySelectorAll('.as-mdot.on').forEach((el) => {
      el.classList.remove('on');
      el.setAttribute('aria-expanded', 'false');
    });
    if (railPop) {
      const dot = rootEl.querySelector(
        `.as-mdot[data-rail-pid="${CSS.escape(railPop.pid)}"][data-rail-gid="${CSS.escape(railPop.gid)}"]`
      );
      if (dot) {
        dot.classList.add('on');
        dot.setAttribute('aria-expanded', 'true');
      }
    }
  }

  function openRailPop(pid, gid) {
    clearTimeout(railCloseT);
    clearTimeout(railHoverT);
    clearTimeout(railParkT);
    railParkT = null;
    if (!railPopItems(pid, gid).length) return;
    if (pop) closePop();
    railPop = { pid, gid };
    syncRailDotOnState();
    renderRailPop();
  }

  function closeRailPop({ skipRender = false, immediate = false } = {}) {
    clearTimeout(railHoverT);
    clearTimeout(railCloseT);
    if (!railPop) {
      if (immediate) hideRailPopDom(true);
      return;
    }
    railPop = null;
    hideRailPopDom(immediate);
    if (!skipRender) syncRailDotOnState();
  }

  function scheduleRailPopClose() {
    clearTimeout(railCloseT);
    railCloseT = setTimeout(() => {
      if (railPop) closeRailPop();
    }, CFG.POP_CLOSE_MS);
  }

  function jumpToRailConv(cid, gid) {
    if (S.q.trim()) closeSearch({ clear: true });
    if (gid && S.gc[gid]) S.gc[gid] = false;
    S.sel = `stage:${cid}`;
    closeRailPop({ skipRender: true });
    openConvInNative(cid);
  }

  function renderRailPop(opts = {}) {
    if (!railPopEl) return;
    if (!railPop || S.q.trim()) {
      railPop = null;
      hideRailPopDom();
      return;
    }
    const { pid, gid } = railPop;
    const items = railPopItems(pid, gid);
    const dot = rootEl?.querySelector(
      `.as-mdot[data-rail-pid="${CSS.escape(pid)}"][data-rail-gid="${CSS.escape(gid)}"]`
    );
    if (!items.length || !dot) {
      railPop = null;
      hideRailPopDom();
      return;
    }
    const r = dot.getBoundingClientRect();
    const scrollEl = rootEl.querySelector('.as-scroll');
    const inScroll = scrollEl && scrollEl.contains(dot);
    if (inScroll) {
      const sc = scrollEl.getBoundingClientRect();
      if (r.bottom < sc.top + 2 || r.top > sc.bottom - 2) {
        railPop = null;
        hideRailPopDom();
        return;
      }
    }

    const html = renderer.renderRailPopHtml(items, pid, gid);
    if (html !== railPopSig) {
      const st = railPopEl.querySelector('.as-rpop-list')?.scrollTop || 0;
      railPopEl.innerHTML = html;
      railPopSig = html;
      const nl = railPopEl.querySelector('.as-rpop-list');
      if (nl) nl.scrollTop = st;
    }

    const opening = !railPopEl.classList.contains('show');
    const sb = rootEl.getBoundingClientRect();
    const w = clamp(Math.round(sb.width - 16), 216, 296);
    railPopEl.style.width = w + 'px';
    const h = railPopEl.offsetHeight;
    const left = clamp(Math.round(sb.left + 8), 8, innerWidth - w - 8);
    let top = Math.round(r.bottom + 7);
    let above = false;
    if (top + h > innerHeight - 8 && r.top - h - 7 >= 8) {
      top = Math.round(r.top - h - 7);
      above = true;
    } else {
      top = clamp(top, 8, Math.max(8, innerHeight - h - 8));
    }
    const ax = clamp(Math.round(r.left + r.width / 2 - left - 5), 12, Math.max(12, w - 22));

    if (opening || opts.instant) railPopEl.classList.add('notop');
    railPopEl.classList.toggle('above', above);
    railPopEl.style.left = left + 'px';
    railPopEl.style.top = top + 'px';
    railPopEl.style.setProperty('--ax', ax + 5 + 'px');
    const arrow = railPopEl.querySelector('.as-rpop-arrow');
    if (arrow) arrow.style.left = ax + 'px';
    if (opening) {
      void railPopEl.offsetWidth;
      railPopEl.classList.add('show');
      overlays.hideTip();
    }
    if (opening || opts.instant) requestAnimationFrame(() => railPopEl?.classList.remove('notop'));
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
    [rootEl, popEl, railPopEl, ctxEl, tipEl, nativeBarEl].forEach((el) => {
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
    if (unmounted || !rootEl || renamingConvId) return;
    if (railPop && (S.q.trim() || !railPopItems(railPop.pid, railPop.gid).length)) {
      railPop = null;
      hideRailPopDom();
    }
    syncThemeTokens();
    syncTopbar();
    const nextScroll = renderer.renderScroll();
    if (nextScroll !== scrollSig) {
      const hadPrev = scrollSig !== '';
      scrollSig = nextScroll;
      const scrollEl = rootEl.querySelector('.as-scroll');
      const allowFlip =
        hadPrev &&
        !S.q.trim() &&
        !swipe.hasOpen() &&
        !swipe.isWheelActive() &&
        !(sw && sw.on) &&
        !document.body.classList.contains('agy-as-dragging');
      flipPatch(scrollEl, nextScroll, { enabled: allowFlip, durationMs: CFG.LIST_ANIM_MS });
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
    renderRailPop();
    swipe.reapplyOpen();
    store.saveState();
  }

  /* ---------- 待处理解除后停留 8s 再移出（防列表瞬移误点） ---------- */
  function clearAttentionHold(id) {
    const entry = attentionHoldMap.get(id);
    if (entry) {
      clearTimeout(entry.timer);
      attentionHoldMap.delete(id);
    }
  }

  function clearAllAttentionHolds() {
    attentionHoldMap.forEach((entry) => clearTimeout(entry.timer));
    attentionHoldMap.clear();
  }

  function syncAttentionHold(convs) {
    const now = Date.now();
    const nowAtt = new Set();
    for (const c of convs) {
      if (c.s === 'attention') {
        nowAtt.add(c.id);
        clearAttentionHold(c.id);
        c.holdAtt = false;
      }
    }
    for (const prevId of prevAttentionSet) {
      if (nowAtt.has(prevId)) continue;
      if (!attentionHoldMap.has(prevId)) {
        const timer = setTimeout(() => {
          attentionHoldMap.delete(prevId);
          const conv = store.C(prevId);
          if (conv) conv.holdAtt = false;
          if (!unmounted && !nativeShown && !renamingConvId) render();
        }, CFG.ATTENTION_HOLD_MS);
        attentionHoldMap.set(prevId, { until: now + CFG.ATTENTION_HOLD_MS, timer });
      }
    }
    for (const c of convs) {
      if (c.s === 'attention') continue;
      const entry = attentionHoldMap.get(c.id);
      c.holdAtt = Boolean(entry && now < entry.until);
    }
    prevAttentionSet = nowAtt;
  }

  /* ---------- 待验收失焦延时移出（聚焦期间始终保留，离开后 N ms 再移出） ---------- */
  function clearReadyLeaveTimer(id) {
    const t = readyLeaveTimers.get(id);
    if (t) {
      clearTimeout(t);
      readyLeaveTimers.delete(id);
    }
  }

  function clearAllReadyLeaveTimers() {
    readyLeaveTimers.forEach((t) => clearTimeout(t));
    readyLeaveTimers.clear();
  }

  function syncReadyBlurTimers() {
    if (unmounted) return;
    const winFocused = document.visibilityState === 'visible' && document.hasFocus();
    const focusedConvId = winFocused ? S.open : null;

    // 清理已不在待验收集合里的历史计时器与访问标记
    for (const id of [...readyLeaveTimers.keys()]) {
      if (!readySet.has(id)) clearReadyLeaveTimer(id);
    }
    for (const id of [...readyVisitedSet]) {
      if (!readySet.has(id)) readyVisitedSet.delete(id);
    }

    // 当前正聚焦的待验收会话：标为已查看、取消离开倒计时，聚焦期间始终留在「待验收」
    if (focusedConvId && readySet.has(focusedConvId)) {
      readyVisitedSet.add(focusedConvId);
      clearReadyLeaveTimer(focusedConvId);
    }

    // 已经查看过、但此刻不再聚焦的待验收会话：启动失焦倒计时（若期间重新聚焦会自动取消）
    for (const id of readyVisitedSet) {
      if (!readySet.has(id) || id === focusedConvId) continue;
      if (readyLeaveTimers.has(id)) continue;
      const timer = setTimeout(() => {
        readyLeaveTimers.delete(id);
        const stillFocused = document.visibilityState === 'visible' && document.hasFocus() && S.open === id;
        if (unmounted || stillFocused || !readySet.has(id)) return;
        readySet.delete(id);
        readyVisitedSet.delete(id);
        readyDismissedSet.add(id);
        const conv = store.C(id);
        if (conv && conv.s === 'ready') conv.s = 'idle';
        render();
      }, CFG.READY_BLUR_DISMISS_MS);
      readyLeaveTimers.set(id, timer);
    }
  }

  /* ---------- 业务动作与原生转发 ---------- */
  function openConvInNative(id) {
    S.open = id;
    const target = live.liveNodeMap.get(id);
    if (target && target.isConnected) {
      try {
        const link = target.matches('a[href]') ? target : target.querySelector('a[href]');
        (link || target).click();
      } catch {}
    }
    syncReadyBlurTimers();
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
      readyVisitedSet.delete(id);
      readyDismissedSet.add(id);
      clearReadyLeaveTimer(id);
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

  /* ---------- 原生行内重命名桥接 ---------- */
  function commitNativeRename(convId, nextTitle, nativeRenameFn) {
    try { nativeRenameFn(); } catch { return; }
    requestAnimationFrame(() => {
      const nativeRow = live.liveRowElMap?.get(convId);
      const nativeInput = nativeRow?.querySelector('input');
      if (!nativeInput) { scheduleSync(); return; }
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      if (setter) setter.call(nativeInput, nextTitle);
      else nativeInput.value = nextTitle;
      nativeInput.dispatchEvent(new Event('input', { bubbles: true }));
      requestAnimationFrame(() => {
        nativeInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
        setTimeout(() => scheduleSync(), 120);
      });
    });
  }

  function startInlineRename(convId, rowKey, nativeRenameFn) {
    const c = store.C(convId);
    if (!c || !rootEl) return;
    const rowEl =
      (rowKey && rootEl.querySelector(`.as-row[data-key="${CSS.escape(rowKey)}"]`)) ||
      rootEl.querySelector(`.as-row[data-type="conv"][data-id="${CSS.escape(convId)}"]`);
    const titleEl = rowEl?.querySelector('.as-title');
    if (!rowEl || !titleEl) return;

    renamingConvId = convId;
    const oldTitle = c.t;
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'as-rename-input';
    input.value = oldTitle;
    input.spellcheck = false;
    input.autocomplete = 'off';

    titleEl.style.display = 'none';
    titleEl.parentElement.insertBefore(input, titleEl.nextSibling);
    input.focus();
    input.select();

    let finished = false;
    const finish = (commit) => {
      if (finished) return;
      finished = true;
      const nextTitle = input.value.trim();
      input.remove();
      titleEl.style.display = '';
      renamingConvId = null;
      if (commit && nextTitle && nextTitle !== oldTitle) {
        c.t = nextTitle;
        commitNativeRename(convId, nextTitle, nativeRenameFn);
      }
      scrollSig = '';
      render();
    };

    input.addEventListener('keydown', (ev) => {
      ev.stopPropagation();
      if (ev.key === 'Enter') { ev.preventDefault(); finish(true); }
      else if (ev.key === 'Escape') { ev.preventDefault(); finish(false); }
    });
    input.addEventListener('blur', () => finish(true));
    input.addEventListener('click', (ev) => ev.stopPropagation());
    input.addEventListener('mousedown', (ev) => ev.stopPropagation());
    input.addEventListener('pointerdown', (ev) => ev.stopPropagation());
  }

  /* ---------- 原生右键菜单融合（保留 100% Antigravity 原生动作） ---------- */
  const NATIVE_LABELS = {
    Rename: '重命名',
    Pin: '置顶',
    Unpin: '取消置顶',
    'Pin This Conversation': '置顶此对话',
    'Unpin This Conversation': '取消置顶此对话',
    'Pin Entire Project': '置顶整个项目',
    'Unpin Entire Project': '取消置顶整个项目',
    'Pin Entire Workspace': '置顶整个工作区',
    'Unpin Entire Workspace': '取消置顶整个工作区',
    'Pin Project': '置顶项目',
    'Unpin Project': '取消置顶项目',
    'Pin Workspace': '置顶工作区',
    'Unpin Workspace': '取消置顶工作区',
    'Mark Read': '标为已读',
    'Mark Unread': '标为未读',
    Copy: '复制',
    'Conversation Name': '复制会话名',
    'Conversation ID': '复制会话 ID',
    'Copy Trajectory ID': '复制轨迹 ID',
    'Project Name': '复制项目名',
    'Copy Project Name': '复制项目名',
    'Workspace Name': '复制工作区名',
    'Copy Workspace Name': '复制工作区名',
    'Worktree Name': '复制 Worktree 名',
    Fork: '派生 (Fork)',
    'Fork in Current Folder': '在当前目录派生',
    'Fork in New Git Worktree': '在新建 Worktree 中派生',
    Split: '分屏',
    'Split Right': '向右分屏',
    'Split Down': '向下分屏',
    'Remove from Split': '移出分屏',
    'Replace with New': '替换为新对话',
    'Move to Group': '移至分组',
    'Move to Project': '移至项目',
    'Move to Workspace': '移至工作区',
    'New Group': '新建分组',
    'New Project...': '新建项目…',
    'New Workspace...': '新建工作区…',
    'Remove from Group': '从分组移除',
    'Remove from Project': '从项目移除',
    'Remove from Workspace': '从工作区移除',
    Share: '分享',
    Stop: '停止运行',
    Resolve: '标为已解决',
    'Return to Inbox': '退回收件箱',
    Snooze: '稍后提醒',
    'Wake now': '立即唤醒',
    More: '更多',
    'View Debug': '查看调试信息',
    'Open Trajectory Debug View': '查看轨迹调试视图',
    Archive: '归档对话 (AGY)',
    Restore: '恢复对话',
    Delete: '删除对话',
    'Delete Permanently': '永久删除对话',
    'Project Settings': '项目设置',
    'Workspace Settings': '工作区设置',
    'Reveal in Finder': '在访达中显示',
    'Show in File Explorer': '在文件管理器中显示',
    'Show in File Manager': '在文件管理器中显示',
    'Delete Project': '删除项目',
    'Delete Workspace': '删除工作区',
  };

  function localizeLabel(label) {
    return NATIVE_LABELS[label] || label;
  }

  function mapNativeMenuItems(rawItems, ctx) {
    const out = [];
    for (const it of rawItems) {
      if (!it) continue;
      if (it.type === 'separator') { out.push('-'); continue; }
      if (Array.isArray(it.items) && it.items.length) {
        out.push({
          id: `native-${it.id || it.label}`,
          label: localizeLabel(it.label),
          disabled: Boolean(it.disabled),
          submenu: mapNativeMenuItems(it.items, ctx),
        });
        continue;
      }
      if (!it.label) continue;
      const rawClick = typeof it.onClick === 'function' ? it.onClick : null;
      let onClick = rawClick
        ? () => {
            try { rawClick(); } catch {}
            scheduleSync();
          }
        : undefined;

      if (ctx.kind === 'conv' && it.id === 'rename' && rawClick) {
        onClick = () => startInlineRename(ctx.id, ctx.rowKey, rawClick);
      } else if (ctx.kind === 'conv' && it.id === 'pin' && rawClick) {
        onClick = () => {
          delete S.pins[ctx.id];
          try { rawClick(); } catch {}
          scheduleSync();
        };
      } else if (ctx.kind === 'conv' && it.id === 'mark-read' && rawClick) {
        const markUnread = /unread/i.test(it.label || '');
        onClick = () => {
          if (markUnread) {
            clearReadyLeaveTimer(ctx.id);
            readyDismissedSet.delete(ctx.id);
            readyVisitedSet.delete(ctx.id);
            readySet.add(ctx.id);
          } else {
            clearReadyLeaveTimer(ctx.id);
            readySet.delete(ctx.id);
            readyVisitedSet.delete(ctx.id);
            readyDismissedSet.add(ctx.id);
          }
          try { rawClick(); } catch {}
          scheduleSync();
          render();
        };
      }

      out.push({
        id: `native-${it.id || it.label}`,
        label: localizeLabel(it.label),
        disabled: Boolean(it.disabled),
        destructive: Boolean(it.destructive || it.id === 'delete'),
        checked: it.checked,
        onClick,
      });
    }
    return out;
  }

  function buildCtxItems(t, rowKey) {
    const items = [];
    if (t.type === 'c') {
      const c = store.C(t.id);
      if (!c) return items;
      const nativeRow = live.liveRowElMap?.get(c.id);
      const nativeItems = mapNativeMenuItems(DOMAdapter.getNativeContextItems(nativeRow), {
        kind: 'conv',
        id: c.id,
        rowKey,
      });

      if (nativeItems.length) {
        // 先放侧栏状态快捷动作（待处理 / 待验收），再放全部原生动作 + 侧栏整理动作
        if (c.s === 'attention') {
          items.push({ label: '切入处理', kbd: '空格', onClick: () => approve(c.id) });
          items.push('-');
        } else if (c.s === 'ready' && store.inMain(c)) {
          items.push({ label: '标记已阅', kbd: '空格', onClick: () => approve(c.id) });
          items.push('-');
        }
        // 将原生的归档/删除放在最后，中间插入侧栏专属的「夹子 / 仅侧栏隐藏」
        const tailIdx = nativeItems.findIndex((x) => x && (x.id === 'native-archive' || x.id === 'native-delete'));
        const headNative = tailIdx >= 0 ? nativeItems.slice(0, tailIdx) : nativeItems;
        const tailNative = tailIdx >= 0 ? nativeItems.slice(tailIdx) : [];
        items.push(...headNative);
        items.push('-');
        items.push({ label: hLabel(c), kbd: 'H', onClick: () => hAction(t) });
        items.push({ label: '仅在侧栏隐藏', kbd: 'E', onClick: () => archive(c.id) });
        if (tailNative.length) {
          items.push('-');
          items.push(...tailNative);
        }
        return items;
      }

      // 离线测试页无原生 React 菜单时的回退项
      items.push({ label: '打开', kbd: '↵', onClick: () => openConvInNative(c.id) });
      if (c.s === 'attention') items.push({ label: '切入处理', kbd: '空格', onClick: () => approve(c.id) });
      if (c.s === 'ready' && store.inMain(c)) items.push({ label: '标记已阅', kbd: '空格', onClick: () => approve(c.id) });
      items.push('-');
      items.push({ label: store.isPinned(c) ? '取消置顶' : '置顶', kbd: 'P', onClick: () => pin(c.id) });
      items.push({ label: hLabel(c), kbd: 'H', onClick: () => hAction(t) });
      items.push({ label: '本地归档', kbd: 'E', onClick: () => archive(c.id) });
      return items;
    }

    const p = store.P(t.id);
    if (!p) return items;
    if (!p.loose) items.push({ label: '新建对话', onClick: () => triggerNewConvInProject(p.id) });
    if (!store.isProjParked(p)) {
      const collapsed = store.modeOf(p.id) === 'collapsed';
      items.push({
        label: collapsed ? '展开' : '收起',
        kbd: collapsed ? '→' : '←',
        onClick: () => {
          S.modes[p.id] = collapsed ? 'active' : 'collapsed';
          render();
        },
      });
      const n = store.clipOf(p.id).length;
      if (n) {
        items.push({ label: `打开待归档夹（${n}）`, onClick: () => openPop(p.id, { pinned: true }) });
        items.push({ label: '夹子全部隐藏归档', onClick: () => archiveMany(store.clipOf(p.id).map((c) => c.id), '全部归档') });
      }
    }
    if (!p.loose) {
      if (items.length) items.push('-');
      items.push({ label: store.isProjParked(p) ? '唤醒项目' : '搁置项目', kbd: 'H', onClick: () => parkProject(p.id) });
      const nativeProjBtn = live.projHeaderBtnMap?.get(p.id)?.btn;
      const nativeProjItems = mapNativeMenuItems(DOMAdapter.getNativeContextItems(nativeProjBtn), { kind: 'proj', id: p.id });
      if (nativeProjItems.length) {
        items.push('-');
        items.push(...nativeProjItems);
      }
    }
    return items;
  }

  /* ---------- 原生同步与视图切换 ---------- */
  function syncFromNative() {
    if (unmounted || !nativeSlot || !nativeSlot.isConnected) return;
    const scraped = DOMAdapter.scrape(nativeSlot, readySet, prevRunningSet, approvedAtMap, readyDismissedSet);
    syncAttentionHold(scraped.convs);
    live = scraped;
    prevRunningSet = scraped.nowRunning;
    if (scraped.openConvId && scraped.openConvId !== S.open) {
      S.open = scraped.openConvId;
      if (S.sel && !S.sel.endsWith(':' + scraped.openConvId)) S.sel = null;
    }
    syncReadyBlurTimers();
    autoArchive();
    if (!(sw && sw.on) && !swipe.isWheelActive() && !nativeShown && !renamingConvId) render();
  }

  function scheduleSync() {
    clearTimeout(syncTimer);
    syncTimer = setTimeout(syncFromNative, CFG.SYNC_DEBOUNCE_MS);
  }

  function setNativeVisible(show) {
    nativeShown = show;
    if (show) {
      closePop();
      closeRailPop({ skipRender: true, immediate: true });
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
    on(railPopEl, 'mousedown', (e) => e.preventDefault());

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
      const mdot = e.target.closest('.as-mdot[data-rail-pid][data-rail-gid]');
      if (mdot) {
        overlays.hideTip();
        const pid = mdot.dataset.railPid;
        const gid = mdot.dataset.railGid;
        railSuppressKey = `${pid}:${gid}`;
        const items = railPopItems(pid, gid);
        if (items.length) jumpToRailConv(items[0].id, gid);
        else closeRailPop();
        return;
      }
      const a = e.target.closest('[data-action]');
      if (a) { doAction(a.dataset.action, a.dataset.id); return; }
      const r = e.target.closest('[data-key]');
      if (r) {
        if (railPop) closeRailPop({ skipRender: true });
        activate(r);
      }
    });

    on(rootEl, 'contextmenu', (e) => {
      if (e.target.closest('input, textarea')) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      const r = e.target.closest('[data-key]');
      const t = targetOf(r);
      if (!t) return;
      S.sel = r.dataset.key;
      lastIdx = rowsList().indexOf(r);
      overlays.showCtx(buildCtxItems(t, r.dataset.key), e.clientX, e.clientY);
    }, { capture: true });

    on(railPopEl, 'contextmenu', (e) => {
      const row = e.target.closest('.as-rpop-row[data-cid]');
      if (!row) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      const cid = row.dataset.cid;
      const rowKey = `stage:${cid}`;
      S.sel = rowKey;
      overlays.showCtx(buildCtxItems({ type: 'c', id: cid }, rowKey), e.clientX, e.clientY);
    }, { capture: true });

    on(window, 'focus', syncReadyBlurTimers);
    on(window, 'blur', syncReadyBlurTimers);
    on(document, 'visibilitychange', syncReadyBlurTimers);

    on(ctxEl, 'click', overlays.handleCtxClick);

    on(document, 'mousedown', (e) => {
      if (overlays.isCtxOpen() && !e.target.closest('#' + CFG.CTX_ID)) overlays.hideCtx();
      if (swipe.hasOpen() && !e.target.closest('#' + CFG.ROOT_ID)) swipe.closeSwipe();
      if (pop && pop.pinned && !e.target.closest('#' + CFG.POP_ID) && !e.target.closest('.as-clipb')) closePop();
      if (railPop && !e.target.closest('#' + CFG.RAIL_POP_ID) && !e.target.closest('.as-mdot') && !e.target.closest('#' + CFG.CTX_ID)) {
        closeRailPop();
      }
    });

    on(document, 'mouseover', overlays.onTipOver);
    on(document, 'mouseout', overlays.onTipOut);
    ['mousedown', 'wheel', 'keydown'].forEach((ev) => on(document, ev, overlays.hideTip, { capture: true, passive: true }));

    on(rootEl, 'mouseover', (e) => {
      if (document.body.classList.contains('agy-as-dragging')) return;
      const dot = e.target.closest('.as-mdot[data-rail-pid][data-rail-gid]');
      if (dot) {
        const pid = dot.dataset.railPid;
        const gid = dot.dataset.railGid;
        const key = `${pid}:${gid}`;
        if (railSuppressKey === key) return;
        clearTimeout(railCloseT);
        if (railPop && railPop.pid === pid && railPop.gid === gid) return;
        clearTimeout(railHoverT);
        railHoverT = setTimeout(() => openRailPop(pid, gid), railPop ? 0 : CFG.POP_HOVER_MS);
        return;
      }
      if (railSuppressKey) railSuppressKey = '';
      const b = e.target.closest('.as-clipb');
      if (!b || b.classList.contains('empty')) return;
      clearTimeout(popCloseT);
      if (pop && (pop.pid === b.dataset.id || pop.pinned)) return;
      clearTimeout(popHoverT);
      popHoverT = setTimeout(() => openPop(b.dataset.id), pop ? 0 : CFG.POP_HOVER_MS);
    });
    on(rootEl, 'mouseout', (e) => {
      const dot = e.target.closest('.as-mdot[data-rail-pid][data-rail-gid]');
      if (dot) {
        if (e.relatedTarget && (dot.contains(e.relatedTarget) || e.relatedTarget.closest?.('#' + CFG.RAIL_POP_ID))) return;
        const key = `${dot.dataset.railPid}:${dot.dataset.railGid}`;
        if (railSuppressKey === key) railSuppressKey = '';
        clearTimeout(railHoverT);
        if (railPop) scheduleRailPopClose();
        return;
      }
      const b = e.target.closest('.as-clipb');
      if (!b) return;
      if (e.relatedTarget && (b.contains(e.relatedTarget) || e.relatedTarget.closest?.('#' + CFG.POP_ID))) return;
      clearTimeout(popHoverT);
      if (pop && !pop.pinned) schedulePopClose();
    });
    on(railPopEl, 'mouseenter', () => clearTimeout(railCloseT));
    on(railPopEl, 'mouseleave', () => { if (railPop) scheduleRailPopClose(); });
    on(railPopEl, 'click', (e) => {
      if (suppressClick) { suppressClick = false; return; }
      const row = e.target.closest('.as-rpop-row[data-cid]');
      if (!row || !railPop) return;
      jumpToRailConv(row.dataset.cid, row.dataset.gid);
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
      if (railPop) closeRailPop();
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
    on(window, 'resize', () => {
      if (pop) renderPop({ instant: true });
      if (railPop) renderRailPop({ instant: true });
    });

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
        closeRailPop();
        openSearch({ select: true });
        return;
      }

      const inSidebar = Boolean(activeEl && (rootEl.contains(activeEl) || popEl.contains(activeEl) || railPopEl?.contains(activeEl)));

      if (e.key === 'Escape') {
        if (overlays.isCtxOpen()) { e.preventDefault(); overlays.hideCtx(); return; }
        if (swipe.hasOpen()) { e.preventDefault(); swipe.closeSwipe(); return; }
        if (pop) { e.preventDefault(); closePop(); return; }
        if (railPop) { e.preventDefault(); closeRailPop(); return; }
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

    railPopEl = document.createElement('div');
    railPopEl.id = CFG.RAIL_POP_ID;
    document.body.appendChild(railPopEl);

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
    clearAllAttentionHolds();
    clearAllReadyLeaveTimers();
    clearTimeout(retryTimer);
    clearTimeout(syncTimer);
    clearTimeout(popHoverT);
    clearTimeout(popCloseT);
    clearTimeout(railHoverT);
    clearTimeout(railCloseT);
    clearTimeout(railParkT);
    clearInterval(pollTimer);
    swipe.dispose();
    overlays.dispose();
    if (observer) { observer.disconnect(); observer = null; }
    cleanups.forEach((fn) => { try { fn(); } catch {} });
    cleanups = [];
    document.body.classList.remove('agy-as-dragging');
    [CFG.ROOT_ID, CFG.POP_ID, CFG.RAIL_POP_ID, CFG.CTX_ID, CFG.TIP_ID, CFG.GHOST_ID, CFG.NATIVE_BAR_ID, CFG.STYLE_ID].forEach((id) => {
      document.getElementById(id)?.remove();
    });
    document.querySelectorAll(`[${CFG.HIDDEN_ATTR}]`).forEach((el) => el.removeAttribute(CFG.HIDDEN_ATTR));
    rootEl = popEl = railPopEl = ctxEl = tipEl = nativeBarEl = styleEl = nativeSlot = sidebarRoot = null;
  }

  function inspect() {
    const diag = DOMAdapter.diagnose();
    const layout = DOMAdapter.findNativeLayout();
    if (!layout) return { ok: false, reason: '未找到左侧原生侧栏（需包含 New Conversation / Projects）', diag };
    const theme = DOMAdapter.sampleTheme(layout.sidebarRoot);
    const scraped = layout.nativeSlot ? DOMAdapter.scrape(layout.nativeSlot, readySet, prevRunningSet, approvedAtMap, readyDismissedSet) : null;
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
        [CFG.ROOT_ID, CFG.POP_ID, CFG.RAIL_POP_ID, CFG.CTX_ID, CFG.TIP_ID, CFG.GHOST_ID, CFG.NATIVE_BAR_ID, CFG.STYLE_ID].forEach((id) => {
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

/* AGY Sidebar Runtime — Tooltip, Context Menu (Electron Native + HTML Fallback) & Toast Overlays */
import { CFG, clamp, esc } from './config.js';

export function serializeElectronMenu(items, cbMap, prefix = 'as-mi') {
  const out = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it === '-' || it?.type === 'separator') {
      if (out.length && out[out.length - 1].type !== 'separator') {
        out.push({ id: `${prefix}-sep-${i}`, type: 'separator' });
      }
      continue;
    }
    if (!it || !it.label) continue;
    const id = it.id || `${prefix}-${i}`;
    if (Array.isArray(it.submenu) && it.submenu.length) {
      const sub = serializeElectronMenu(it.submenu, cbMap, `${id}-sub`);
      if (sub.length) {
        out.push({ id, label: it.label, type: 'submenu', disabled: Boolean(it.disabled), submenu: sub });
      }
      continue;
    }
    if (typeof it.onClick === 'function') cbMap.set(id, it.onClick);
    out.push({
      id,
      label: it.kbd ? `${it.label}  (${it.kbd})` : it.label,
      type: 'normal',
      checked: it.checked,
      disabled: Boolean(it.disabled),
    });
  }
  while (out.length && out[out.length - 1].type === 'separator') out.pop();
  return out;
}

export function createOverlays({ getRoot, getPopEl, getCtxEl, getTipEl, isBusyForTip, onUndo }) {
  let ctxActions = new Map();
  let tipT = null;
  let tipFor = null;
  let tipWarm = 0;
  let toastT = null;
  let undoFn = null;

  function isCtxOpen() {
    const ctxEl = getCtxEl();
    return Boolean(ctxEl && ctxEl.classList.contains('show'));
  }

  function hideCtx() {
    getCtxEl()?.classList.remove('show');
  }

  function renderHtmlMenu(items, prefix = 'h') {
    const parts = [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it === '-' || it?.type === 'separator') {
        if (parts.length && !parts[parts.length - 1].includes('as-sepl')) {
          parts.push('<div class="as-sepl"></div>');
        }
        continue;
      }
      if (!it || !it.label) continue;
      const key = `${prefix}-${i}`;
      if (Array.isArray(it.submenu) && it.submenu.length) {
        parts.push(
          `<div class="as-it as-has-sub"><span>${esc(it.label)}</span><span class="as-sub-arrow">▸</span>` +
          `<div class="as-sub-menu">${renderHtmlMenu(it.submenu, key)}</div></div>`
        );
        continue;
      }
      if (typeof it.onClick === 'function') ctxActions.set(key, it.onClick);
      const cls = ['as-it'];
      if (it.destructive) cls.push('danger');
      if (it.disabled) cls.push('disabled');
      parts.push(`<div class="${cls.join(' ')}" data-act="${key}"><span>${esc(it.label)}</span>${it.kbd ? `<kbd>${esc(it.kbd)}</kbd>` : ''}</div>`);
    }
    while (parts.length && parts[parts.length - 1].includes('as-sepl')) parts.pop();
    return parts.join('');
  }

  function showCtx(items, x, y) {
    // 在 Antigravity Electron 客户端内优先复用原生 macOS 上下文菜单，彻底消除与系统 Copy 菜单重叠
    if (typeof window !== 'undefined' && typeof window.electronNative?.showContextMenu === 'function') {
      const cbMap = new Map();
      const nativeItems = serializeElectronMenu(items, cbMap);
      if (!nativeItems.length) return;
      hideCtx();
      try {
        const p = window.electronNative.showContextMenu(nativeItems);
        if (p && typeof p.then === 'function') {
          p.then((clickedId) => {
            if (clickedId && cbMap.has(clickedId)) cbMap.get(clickedId)();
          }).catch(() => {});
        }
      } catch {}
      return;
    }

    // 离线浏览器测试页（test/harness.html）回退至隔离 HTML 菜单
    const ctxEl = getCtxEl();
    if (!ctxEl) return;
    ctxActions = new Map();
    ctxEl.innerHTML = renderHtmlMenu(items);
    ctxEl.classList.add('show');
    const r = ctxEl.getBoundingClientRect();
    ctxEl.style.left = Math.min(x, innerWidth - r.width - 8) + 'px';
    ctxEl.style.top = Math.min(y, innerHeight - r.height - 8) + 'px';
  }

  function handleCtxClick(e) {
    const it = e.target.closest('[data-act]');
    if (!it || it.classList.contains('disabled')) return;
    const fn = ctxActions.get(it.dataset.act);
    hideCtx();
    fn?.();
  }

  function hideTip() {
    clearTimeout(tipT);
    tipT = null;
    tipFor = null;
    const tipEl = getTipEl();
    if (tipEl && tipEl.classList.contains('show')) {
      tipWarm = Date.now() + CFG.TIP_WARM_MS;
      tipEl.classList.remove('show');
    }
    if (tipEl) {
      tipEl.style.left = '-9999px';
      tipEl.style.top = '-9999px';
    }
  }

  function showTip(t) {
    const tipEl = getTipEl();
    if (!tipEl || !t.isConnected || isCtxOpen() || isBusyForTip(t)) return;
    const k = t.dataset.tipKbd;
    const sub = t.dataset.tipSub;
    tipEl.innerHTML = `<b>${esc(t.dataset.tip)}</b>${k ? `<span class="as-k">${esc(k)}</span>` : ''}${sub ? `<span class="as-s">${esc(sub)}</span>` : ''}`;
    const r = t.getBoundingClientRect();
    const w = tipEl.offsetWidth;
    const h = tipEl.offsetHeight;
    let top = r.bottom + 6;
    if (top + h > innerHeight - 6) top = r.top - h - 6;
    tipEl.style.left = clamp(r.left + r.width / 2 - w / 2, 6, innerWidth - w - 6) + 'px';
    tipEl.style.top = top + 'px';
    tipEl.classList.add('show');
  }

  function onTipOver(e) {
    const rootEl = getRoot();
    const popEl = getPopEl();
    const t = e.target.closest?.('[data-tip]');
    if (!t || (!rootEl?.contains(t) && !popEl?.contains(t))) {
      if (tipFor) hideTip();
      return;
    }
    if (t === tipFor) return;
    const tipEl = getTipEl();
    if (tipFor && !tipFor.isConnected && tipEl?.classList.contains('show') && t.dataset.tip === tipFor.dataset.tip) {
      tipFor = t;
      return;
    }
    hideTip();
    tipFor = t;
    tipT = setTimeout(() => showTip(t), Date.now() < tipWarm ? 40 : CFG.TIP_DELAY_MS);
  }

  function onTipOut(e) {
    const t = e.target.closest?.('[data-tip]');
    if (t && t === tipFor && !(e.relatedTarget && t.contains(e.relatedTarget))) hideTip();
  }

  function toast(msg, undoable) {
    const t = getRoot()?.querySelector('.as-toast');
    if (!t) return;
    t.innerHTML = `<span class="as-msg">${esc(msg)}</span>${undoable ? '<button data-undo="1">撤销</button>' : ''}`;
    t.classList.add('show');
    clearTimeout(toastT);
    const ms = undoable ? CFG.TOAST_UNDO_MS : CFG.TOAST_MS;
    if (undoable) {
      undoFn = typeof undoable === 'function' ? undoable : onUndo;
      const btn = t.querySelector('[data-undo]');
      if (btn) {
        btn.onclick = () => {
          undoFn?.();
          t.classList.remove('show');
        };
      }
    }
    toastT = setTimeout(() => t.classList.remove('show'), ms);
  }

  function dispose() {
    clearTimeout(tipT);
    clearTimeout(toastT);
  }

  return { isCtxOpen, showCtx, hideCtx, handleCtxClick, hideTip, onTipOver, onTipOut, toast, dispose };
}

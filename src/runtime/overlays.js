/* AGY Sidebar Runtime — Tooltip, Context Menu & Toast Overlays */
import { CFG, clamp, esc } from './config.js';

export function createOverlays({ getRoot, getPopEl, getCtxEl, getTipEl, isBusyForTip, onUndo }) {
  let ctxItems = [];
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

  function showCtx(items, x, y) {
    const ctxEl = getCtxEl();
    if (!ctxEl) return;
    ctxItems = items.filter((i) => i !== '-');
    let n = 0;
    ctxEl.innerHTML = items
      .map((i) => (i === '-' ? '<div class="as-sepl"></div>' : `<div class="as-it" data-i="${n++}"><span>${i[0]}</span><kbd>${i[1]}</kbd></div>`))
      .join('');
    ctxEl.classList.add('show');
    const r = ctxEl.getBoundingClientRect();
    ctxEl.style.left = Math.min(x, innerWidth - r.width - 8) + 'px';
    ctxEl.style.top = Math.min(y, innerHeight - r.height - 8) + 'px';
  }

  function handleCtxClick(e) {
    const it = e.target.closest('[data-i]');
    if (!it) return;
    hideCtx();
    ctxItems[+it.dataset.i]?.[2]();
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

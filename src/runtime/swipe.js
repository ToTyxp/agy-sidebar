/* AGY Sidebar Runtime — Horizontal Swipe & Trackpad Inertia Engine */
import { CFG, clamp } from './config.js';

export function createSwipeController({ getRoot, getLabels, onConfirm }) {
  let openSw = null;
  let wl = null;

  const swEl = (rk) => getRoot()?.querySelector(`.as-row[data-key="${CSS.escape(rk)}"]`)?.closest('.as-sw');

  function curX(row) {
    const t = getComputedStyle(row).transform;
    return t && t !== 'none' ? new DOMMatrixReadOnly(t).m41 : 0;
  }

  function paintSwipe(s, x) {
    const R = CFG.SWIPE_REVEAL;
    const p = Math.min(1, Math.abs(x) / R);
    s.row.style.transform = x ? `translateX(${x}px)` : '';
    s.L.style.opacity = x > 0 ? Math.min(1, x / (R * 0.55)) : 0;
    s.R.style.opacity = x < 0 ? Math.min(1, -x / (R * 0.55)) : 0;
    s.L.style.setProperty('--p', x > 0 ? p : 0);
    s.R.style.setProperty('--p', x < 0 ? p : 0);
  }

  function prepSwipe(w) {
    const row = w.querySelector('.as-row');
    const s = {
      w,
      k: w.dataset.sw,
      rk: row.dataset.key,
      row,
      L: w.querySelector('.as-sw-l'),
      R: w.querySelector('.as-sw-r'),
    };
    s.lab = getLabels(s.k);
    s.L.innerHTML = s.lab.r ? `<span class="as-chip">${s.lab.r}</span>` : '';
    s.R.innerHTML = s.lab.l ? `<span class="as-chip ${s.lab.l === '归档' ? 'arch' : 'park'}">${s.lab.l}</span>` : '';
    return s;
  }

  function advance(s, d) {
    if (!d) return;
    const R = CFG.SWIPE_REVEAL;
    const dir = Math.sign(d);
    s.dir = dir;
    if (s.notch) {
      if (dir === s.notch.dir) {
        s.notch.p += Math.abs(d);
        if (s.notch.p < CFG.NOTCH_PX) {
          s.x = dir * CFG.NOTCH_GIVE * (s.notch.p / CFG.NOTCH_PX);
          return;
        }
        s.x = dir * CFG.NOTCH_GIVE;
        s.notch = null;
        s.armed = CFG.NOTCH_GIVE;
        return;
      }
      s.notch = null;
    }
    let nx = s.x + d;
    if (s.x !== 0 && Math.sign(nx) !== Math.sign(s.x)) {
      if (s.armed >= R * CFG.NOTCH_ARM) {
        s.x = 0;
        s.notch = { dir, p: 0 };
        return;
      }
      s.armed = 0;
    }
    if (!s.lab.l) nx = Math.max(nx, -CFG.NOTCH_GIVE);
    const lim = R + CFG.SWIPE_OVER_RAW;
    s.x = clamp(nx, -lim, lim);
    s.armed = Math.max(s.armed, Math.abs(s.x));
  }

  function visualX(s) {
    const R = CFG.SWIPE_REVEAL;
    const a = Math.abs(s.x);
    return a <= R ? s.x : Math.sign(s.x) * (R + (a - R) * CFG.SWIPE_RUBBER);
  }

  function pickStop(s) {
    if (s.notch) return 0;
    const R = CFG.SWIPE_REVEAL;
    const v = clamp(s.x, -R, R) + (s.dir || 0) * R * CFG.SWIPE_PROJECT;
    let best = 0;
    for (const t of (s.lab.l ? [R, -R] : [R])) {
      if (Math.abs(v - t) < Math.abs(v - best)) best = t;
    }
    return Math.sign(best);
  }

  function settle(s, side) {
    s.row.classList.add('anim');
    paintSwipe(s, side * CFG.SWIPE_REVEAL);
    const sc = getRoot()?.querySelector('.as-scroll');
    if (side) {
      s.w.classList.add('open');
      openSw = { k: s.k, rk: s.rk, side, st: sc ? sc.scrollTop : 0 };
    } else {
      s.w.classList.remove('open');
      if (openSw && openSw.rk === s.rk) openSw = null;
      setTimeout(() => {
        if (!s.row.style.transform) s.row.classList.remove('swiping');
      }, 230);
    }
  }

  function startSwipe(s) {
    const rk = s.w.querySelector('.as-row').dataset.key;
    if (openSw && openSw.rk !== rk) closeSwipe();
    Object.assign(s, prepSwipe(s.w));
    s.startSide = openSw && openSw.rk === rk ? openSw.side : 0;
    let x0 = curX(s.row);
    if (!s.lab.l) x0 = Math.max(0, x0);
    s.x = x0;
    s.armed = Math.abs(x0);
    s.notch = null;
    s.dir = 0;
    s.lastDx = 0;
    s.row.classList.remove('anim');
    s.row.classList.add('swiping');
    s.w.classList.remove('open');
    paintSwipe(s, visualX(s));
  }

  function moveSwipe(s, dx) {
    advance(s, dx - s.lastDx);
    s.lastDx = dx;
    paintSwipe(s, visualX(s));
  }

  function endSwipe(s) {
    settle(s, pickStop(s));
  }

  function resetSwipe(s) {
    settle(s, s.startSide || 0);
  }

  function closeSwipe() {
    if (!openSw) return;
    const w = swEl(openSw.rk);
    openSw = null;
    if (w) settle(prepSwipe(w), 0);
  }

  function reapplyOpen() {
    if (!openSw) return;
    const w = swEl(openSw.rk);
    if (!w) { openSw = null; return; }
    const s = prepSwipe(w);
    if (openSw.side < 0 && !s.lab.l) { openSw = null; return; }
    s.row.classList.add('swiping');
    w.classList.add('open');
    paintSwipe(s, openSw.side * CFG.SWIPE_REVEAL);
  }

  function confirmSwipe() {
    if (!openSw) return;
    const { k, side } = openSw;
    openSw = null;
    onConfirm(k, side > 0 ? 'r' : 'l');
  }

  function lockWheel() {
    const s = wl;
    settle(s, pickStop(s));
    s.locked = true;
    s.lockSign = Math.sign(s.prevD) || 1;
  }

  function endWheel() {
    const s = wl;
    wl = null;
    if (s && !s.locked) settle(s, pickStop(s));
  }

  function feedWheel(d) {
    const s = wl;
    const w = swEl(s.rk);
    if (!w) { clearTimeout(s.t); wl = null; return; }
    if (w !== s.w) {
      const keep = { x: s.x, armed: s.armed, notch: s.notch, dir: s.dir, startSide: s.startSide };
      Object.assign(s, prepSwipe(w), keep);
      s.row.classList.add('swiping');
    }
    const a = Math.abs(d);
    if (s.prevD && Math.sign(d) === Math.sign(s.prevD)) {
      s.decay = a <= s.prev ? s.decay + 1 : 0;
      s.peak = Math.max(s.peak, a);
    } else {
      s.decay = 0;
      s.peak = a;
    }
    s.prev = a;
    s.prevD = d;
    if (s.decay >= CFG.INERTIA_STEPS && a < s.peak * CFG.INERTIA_RATIO) {
      lockWheel();
      return;
    }
    advance(s, d);
    paintSwipe(s, visualX(s));
  }

  function beginWheel(w, d) {
    wl = { w, prev: 0, prevD: 0, peak: 0, decay: 0, locked: false, lockSign: 0 };
    startSwipe(wl);
    wl.t = setTimeout(endWheel, CFG.WHEEL_QUIET_MS);
    feedWheel(d);
  }

  function onWheel(e) {
    if (wl) {
      e.preventDefault();
      clearTimeout(wl.t);
      wl.t = setTimeout(endWheel, CFG.WHEEL_QUIET_MS);
      const d = -e.deltaX;
      if (!d) return;
      if (wl.locked) {
        const a = Math.abs(d);
        const reverse = Math.sign(d) !== wl.lockSign && a >= CFG.WHEEL_REVERSE_MIN;
        const reaccel = Math.sign(d) === wl.lockSign && a >= 3 && a > wl.prev * CFG.WHEEL_REACCEL;
        if (reverse || reaccel) {
          const w = swEl(wl.rk);
          clearTimeout(wl.t);
          wl = null;
          if (w) beginWheel(w, d);
        } else {
          wl.prev = a;
        }
        return;
      }
      feedWheel(d);
      return;
    }
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) * CFG.WHEEL_AXIS_RATIO) return;
    const w = e.target.closest('.as-sw');
    if (!w) return;
    e.preventDefault();
    beginWheel(w, -e.deltaX);
  }

  return {
    startSwipe,
    moveSwipe,
    endSwipe,
    resetSwipe,
    closeSwipe,
    reapplyOpen,
    confirmSwipe,
    onWheel,
    hasOpen: () => Boolean(openSw),
    getOpenScrollTop: () => (openSw ? openSw.st : 0),
    isWheelActive: () => Boolean(wl),
    dispose() {
      if (wl) clearTimeout(wl.t);
      wl = null;
      openSw = null;
    },
  };
}

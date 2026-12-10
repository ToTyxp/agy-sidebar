/* AGY Sidebar Runtime — State Persistence & Deterministic Selectors */
import { CFG, DAY, MIN_MS, LOOSE } from './config.js';

const STATE_ORDER = { attention: 0, running: 1, ready: 2, idle: 3, done: 4 };

export const GROUPS = [
  { id: 'attention', name: '待处理', pred: (c) => c.s === 'attention' || Boolean(c.holdAtt) },
  { id: 'running', name: '运行中', pred: (c) => c.s === 'running' && !c.holdAtt },
  { id: 'ready', name: '待验收', pred: (c, store) => c.s === 'ready' && !c.holdAtt && !store.isClipped(c) },
];

export function createDefaultState() {
  return {
    v: 1,
    glass: true,
    drawer: false,
    modes: {},     // pid -> 'active' | 'collapsed'
    gc: {},        // groupId -> boolean (collapsed)
    pexp: {},      // parked pid -> boolean (expanded inside drawer)
    clip: {},      // cid -> { clipped?: boolean, clipAgoTs?: number, noAuto?: boolean }
    archived: {},  // cid -> { at: number, auto?: boolean }
    pins: {},      // cid -> boolean
    park: {},      // pid -> { parked?: boolean, keep?: boolean, wokeAt?: number }
    sel: null,
    open: null,
    q: '',
  };
}

export function createStateStore(getLive, storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  const S = loadState();

  function loadState() {
    const def = createDefaultState();
    try {
      const raw = storage ? JSON.parse(storage.getItem(CFG.STORE_KEY)) : null;
      if (raw && raw.v === 1) {
        return {
          ...def,
          glass: typeof raw.glass === 'boolean' ? raw.glass : def.glass,
          drawer: Boolean(raw.drawer),
          modes: raw.modes || {},
          gc: raw.gc || {},
          pexp: raw.pexp || {},
          clip: raw.clip || {},
          archived: raw.archived || {},
          pins: raw.pins || {},
          park: raw.park || {},
          open: raw.open || null,
        };
      }
    } catch {}
    return def;
  }

  function saveState() {
    try {
      if (!storage) return;
      const persisted = {
        v: S.v,
        glass: S.glass,
        drawer: S.drawer,
        modes: S.modes,
        gc: S.gc,
        pexp: S.pexp,
        clip: S.clip,
        archived: S.archived,
        pins: S.pins,
        park: S.park,
        open: S.open,
      };
      storage.setItem(CFG.STORE_KEY, JSON.stringify(persisted));
    } catch {}
  }

  function snapshot() {
    return JSON.stringify({
      modes: S.modes,
      clip: S.clip,
      archived: S.archived,
      pins: S.pins,
      park: S.park,
    });
  }

  function restore(json) {
    Object.assign(S, JSON.parse(json));
  }

  const P = (id) => (id === '_loose' ? LOOSE : getLive().projects.find((p) => p.id === id));
  const C = (id) => getLive().convs.find((c) => c.id === id);
  const pidOf = (c) => c.p || '_loose';
  const projName = (c) => (c.p ? (P(c.p)?.name || '项目') : '对话');
  const alive = (c) => !S.archived[c.id];
  const isPinned = (c) => (S.pins[c.id] !== undefined ? S.pins[c.id] : Boolean(c.nativePin));
  const isClipped = (c) => Boolean(S.clip[c.id] && S.clip[c.id].clipped);
  const isActive = (c) => c.s === 'attention' || c.s === 'running' || c.s === 'ready';
  const isUrgent = (c) => c.s === 'attention' || c.s === 'running';
  const isHot = (c) => isUrgent(c) || c.ago < CFG.HOT_HOURS * 60;
  const inMain = (c) => alive(c) && (isUrgent(c) || !isClipped(c));
  const inClip = (c) => alive(c) && !inMain(c);

  const stageStoreRef = { isClipped };
  const stageGroupOf = (c) => {
    if (!alive(c)) return null;
    for (let i = 0; i < GROUPS.length; i++) {
      if (GROUPS[i].pred(c, stageStoreRef)) return GROUPS[i].id;
    }
    return null;
  };
  const isStaged = (c) => stageGroupOf(c) !== null;

  const byState = (a, b) => STATE_ORDER[a.s] - STATE_ORDER[b.s] || a.ago - b.ago;

  const convsOf = (pid) => getLive().convs.filter((c) => alive(c) && pidOf(c) === pid);
  const mainOf = (pid) => convsOf(pid).filter(inMain);
  const clipOf = (pid) => convsOf(pid).filter(inClip);
  const modeOf = (pid) => (S.modes[pid] === 'collapsed' ? 'collapsed' : 'active');

  function lastActivity(pid) {
    const cs = convsOf(pid);
    return cs.length ? Math.min(...cs.map((c) => c.ago)) : Infinity;
  }

  function isAutoParked(p) {
    if (!p || p.loose) return false;
    const pref = S.park[p.id];
    if (pref && (pref.parked || pref.keep)) return false;
    const recent = lastActivity(p.id);
    return recent !== Infinity && mainOf(p.id).length === 0 && recent > CFG.STALE_DAYS * DAY;
  }

  function isProjParked(p) {
    if (!p || p.loose) return false;
    const pref = S.park[p.id];
    return Boolean(pref && pref.parked) || isAutoParked(p);
  }

  function inParkedProject(c) {
    return Boolean(c.p && isProjParked(P(c.p)));
  }

  function ageInClip(c) {
    const cm = S.clip[c.id];
    const pm = c.p ? S.park[c.p] : null;
    const clipAgo = cm && cm.clipAgoTs ? (Date.now() - cm.clipAgoTs) / MIN_MS : Infinity;
    const wokeAgo = pm && pm.wokeAt ? (Date.now() - pm.wokeAt) / MIN_MS : Infinity;
    return Math.min(c.ago, clipAgo, wokeAgo);
  }

  const daysLeft = (c) => Math.max(0, Math.ceil((CFG.CLIP_AUTO_ARCHIVE_DAYS * DAY - ageInClip(c)) / DAY));

  function shouldAutoArchive(c) {
    const cm = S.clip[c.id];
    return inClip(c) && !(cm && cm.noAuto) && !inParkedProject(c) && ageInClip(c) > CFG.CLIP_AUTO_ARCHIVE_DAYS * DAY;
  }

  function matchFilter(c) {
    if (!alive(c)) return false;
    const q = S.q.trim().toLowerCase();
    if (!q) return true;
    return c.t.toLowerCase().includes(q) || projName(c).toLowerCase().includes(q);
  }

  function visibleProjects() {
    const base = getLive().projects.filter((p) => !isProjParked(p));
    if (convsOf('_loose').length) base.push(LOOSE);
    return base;
  }

  function anyProjectOpen() {
    return visibleProjects().some((p) => modeOf(p.id) === 'active' && mainOf(p.id).length > 0);
  }

  return {
    S,
    saveState,
    snapshot,
    restore,
    P,
    C,
    pidOf,
    projName,
    alive,
    isPinned,
    isClipped,
    isActive,
    isUrgent,
    isHot,
    stageGroupOf,
    isStaged,
    inMain,
    inClip,
    byState,
    convsOf,
    mainOf,
    clipOf,
    modeOf,
    lastActivity,
    isAutoParked,
    isProjParked,
    inParkedProject,
    ageInClip,
    daysLeft,
    shouldAutoArchive,
    matchFilter,
    visibleProjects,
    anyProjectOpen,
  };
}

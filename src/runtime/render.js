/* AGY Sidebar Runtime — Pure HTML Template Renderers & FLIP Patch */
import { CFG, DAY, LOOSE, esc, fmtAgo } from './config.js';
import { ICONS, ring, railDotIcon } from './icons.js';
import { GROUPS } from './state.js';

export function flipPatch(container, nextHtml, { enabled = true, durationMs = CFG.LIST_ANIM_MS } = {}) {
  const prevScrollTop = container.scrollTop;
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const canAnimate = enabled && !reduced && container.childElementCount > 0;

  const prevRects = new Map();
  let viewTop = 0;
  let viewBottom = 0;

  const flipKey = (el) => el.dataset.flipKey || el.dataset.key;
  const flipNodes = () => container.querySelectorAll('[data-key], [data-flip-key]');

  if (canAnimate) {
    const cr = container.getBoundingClientRect();
    viewTop = cr.top - 120;
    viewBottom = cr.bottom + 120;
    const measure = (key, el) => {
      if (!el || !key) return;
      const r = el.getBoundingClientRect();
      if (r.bottom < viewTop || r.top > viewBottom) return;
      prevRects.set(key, r.top);
    };
    measure('__hr', container.querySelector('.as-hr'));
    measure('__sec', container.querySelector('.as-sec'));
    flipNodes().forEach((row) => {
      const target = row.closest('.as-sw') || row;
      measure(flipKey(row), target);
    });
  }

  container.innerHTML = nextHtml;
  container.scrollTop = prevScrollTop;

  if (!canAnimate || prevRects.size === 0) return;

  const animated = [];
  const invert = (key, el, allowEnter) => {
    if (!el || !key) return;
    const r = el.getBoundingClientRect();
    if (r.bottom < viewTop || r.top > viewBottom) return;
    if (prevRects.has(key)) {
      const dy = prevRects.get(key) - r.top;
      if (Math.abs(dy) >= 1 && Math.abs(dy) <= 460) {
        el.style.transition = 'none';
        el.style.transform = `translate3d(0, ${dy.toFixed(1)}px, 0)`;
        animated.push(el);
      }
    } else if (allowEnter) {
      el.style.transition = 'none';
      el.style.opacity = '0';
      el.style.transform = 'translate3d(0, -5px, 0)';
      animated.push(el);
    }
  };

  invert('__hr', container.querySelector('.as-hr'), false);
  invert('__sec', container.querySelector('.as-sec'), false);
  flipNodes().forEach((row) => {
    const key = flipKey(row);
    const target = row.closest('.as-sw') || row;
    invert(key, target, key.startsWith('stage:') || key.startsWith('tree:') || key.startsWith('rail:'));
  });

  if (!animated.length) return;

  void container.offsetHeight;
  const ease = `transform ${durationMs}ms cubic-bezier(0.22, 1, 0.36, 1), opacity ${durationMs}ms ease`;
  for (let i = 0; i < animated.length; i++) {
    const el = animated[i];
    el.style.transition = ease;
    el.style.transform = '';
    el.style.opacity = '';
  }

  setTimeout(() => {
    for (let i = 0; i < animated.length; i++) {
      if (animated[i].isConnected) animated[i].style.transition = '';
    }
  }, durationMs + 40);
}

export function createRenderer({ store, getLive, getPop, getRailPop = () => null }) {
  const { S } = store;

  const swWrap = (k, inner) =>
    `<div class="as-sw" data-sw="${k}"><div class="as-sw-l"></div><div class="as-sw-r"></div>${inner}</div>`;

  function convRow(c, sec, indent, o = {}) {
    const key = `${sec}:${c.id}`;
    const cls = ['as-row', 'as-conv'];
    if (S.sel === key) cls.push('sel');
    if (S.open === c.id) cls.push('open');
    if (S.glass && !store.isHot(c)) cls.push('cold');

    const meta = o.noMeta ? '' : fmtAgo(c.ago);
    const titleHtml = `<span class="as-title">${esc(c.t)}</span>`;
    const labelsHtml = o.tail
      ? `<span class="as-stage-labels">${titleHtml}<span class="as-tail">${esc(store.projName(c))}</span></span>`
      : titleHtml;
    const subText = !o.noSub && c.s === 'attention' ? c.hint : '';
    const sub = subText ? `<div class="as-sub" style="padding-left:21px">${esc(subText)}</div>` : '';
    const pinned = store.isPinned(c);

    return swWrap(
      `c:${c.id}`,
      `<div class="${cls.join(' ')}" data-key="${esc(key)}" data-type="conv" data-id="${esc(c.id)}" style="padding-left:${indent}px">` +
        `<div class="as-line">${o.noRing ? '' : ring(c)}${labelsHtml}${o.tagHtml || ''}` +
        `${pinned ? ICONS.pin : ''}${meta ? `<span class="as-meta">${meta}</span>` : ''}</div>${sub}</div>`
    );
  }

  function clipBadge(pid, n) {
    const pop = getPop();
    return `<span class="as-clipb ${n ? '' : 'empty'} ${pop && pop.pid === pid ? 'on' : ''}" data-action="clip" data-id="${esc(pid)}">${ICONS.clip}${n || ''}</span>`;
  }

  function projectRow(p, parkedView) {
    const all = store.convsOf(p.id);
    const main = store.mainOf(p.id);
    const clip = store.clipOf(p.id);
    const recent = store.lastActivity(p.id);
    const ago = recent === Infinity ? '' : `<span class="as-meta">${fmtAgo(recent)}</span>`;
    let open;
    let right = '';

    if (parkedView) {
      open = Boolean(S.pexp[p.id]);
      right =
        (store.isAutoParked(p)
          ? `<span class="as-tag" data-tip="自动搁置" data-tip-sub="主区为空且 ${CFG.STALE_DAYS} 天没动静；有新活动会自动回来">自动</span>`
          : '') + ago;
    } else {
      const m = store.modeOf(p.id);
      open = m === 'active' && main.length > 0;
      const addBtn = p.loose
        ? ''
        : `<button type="button" class="as-padd" data-action="newconv" data-id="${esc(p.id)}" data-tip="在此项目新建对话">${ICONS.plus}</button>`;
      right = addBtn + (m === 'collapsed' ? ago : (main.length ? '' : ago));
      right += clipBadge(p.id, clip.length);
    }

    const key = (parkedView ? 'pp:' : 'p:') + p.id;
    const cls = ['as-row', 'as-prow'];
    if (!all.some(store.isActive)) cls.push('quiet');
    if (S.glass && all.length && !all.some(store.isHot) && S.sel !== key) cls.push('cold');
    if (S.sel === key) cls.push('sel');

    return swWrap(
      key,
      `<div class="${cls.join(' ')}" data-key="${esc(key)}" data-type="${parkedView ? 'pproject' : 'project'}" data-id="${esc(p.id)}">` +
        `<div class="as-line">${ICONS.chev(open)}${p.loose ? ICONS.bubble : ICONS.folder}<span class="as-title">${esc(p.name)}</span>${right}</div></div>`
    );
  }

  /**
   * 树枝状态微点轨：同项目按状态去重，每种状态图标至多 1 枚（多条附数字）；
   * 悬停延时 / 点击固定在图标正下方弹出浮层列表（与待归档 📎 交互一致）
   */
  function renderRail(pid, staged) {
    if (!staged.length) return '';
    const buckets = new Map();
    for (let i = 0; i < staged.length; i++) {
      const c = staged[i];
      const gid = store.stageGroupOf(c) || 'running';
      if (!buckets.has(gid)) buckets.set(gid, []);
      buckets.get(gid).push(c);
    }

    const railPop = getRailPop();
    const pills = [];

    for (const g of GROUPS) {
      const items = buckets.get(g.id);
      if (!items || !items.length) continue;

      const stCls = g.id === 'attention' ? 's-att' : (g.id === 'ready' ? 's-rdy' : 's-run');
      const hasCur = items.some((c) => S.open === c.id);
      const isOn = Boolean(railPop && railPop.pid === pid && railPop.gid === g.id);
      const iconSample = g.id === 'running' ? { bg: items.every((c) => c.bg) } : items[0];
      const countHtml = items.length > 1 ? `<span class="as-mc">${items.length}</span>` : '';

      pills.push(
        `<button type="button" class="as-mdot ${stCls}${hasCur ? ' cur' : ''}${isOn ? ' on' : ''}" ` +
        `data-rail-pid="${esc(pid)}" data-rail-gid="${g.id}" aria-expanded="${isOn ? 'true' : 'false'}">` +
        `${railDotIcon(iconSample, g.id)}${countHtml}</button>`
      );
    }

    if (!pills.length) return '';
    return `<div class="as-rail" data-flip-key="rail:${esc(pid)}" data-pid="${esc(pid)}">${pills.join('')}</div>`;
  }

  function renderRailPopHtml(items, pid, gid) {
    const g = GROUPS.find((x) => x.id === gid) || GROUPS[1];
    const stCls = gid === 'attention' ? 's-att' : (gid === 'ready' ? 's-rdy' : 's-run');
    const iconSample = gid === 'running' ? { bg: items.every((c) => c.bg) } : items[0];
    const rowsHtml = items
      .map((c) => {
        const cls = ['as-rpop-row', stCls];
        if (S.open === c.id) cls.push('open');
        const ago = fmtAgo(c.ago);
        return (
          `<div class="${cls.join(' ')}" data-cid="${esc(c.id)}" data-gid="${gid}">` +
          `<div class="as-line"><span class="as-rpop-ico">${railDotIcon(c, gid)}</span>` +
          `<span class="as-title">${esc(c.t)}</span>` +
          `${ago ? `<span class="as-meta">${ago}</span>` : ''}</div></div>`
        );
      })
      .join('');

    return (
      `<div class="as-rpop-arrow"></div>` +
      `<div class="as-rpop-head ${stCls}"><span class="as-rpop-ico">${railDotIcon(iconSample, gid)}</span>` +
      `<span class="as-pt">${esc(g.name)}</span>` +
      `<span class="as-pp">${esc(store.P(pid)?.name || '项目')} · ${items.length}</span></div>` +
      `<div class="as-rpop-list">${rowsHtml}</div>`
    );
  }

  function renderTreeChildren(pid, convs, sec) {
    const sorted = convs.slice().sort(store.byState);
    const staged = [];
    const normal = [];
    for (let i = 0; i < sorted.length; i++) {
      if (store.isStaged(sorted[i])) staged.push(sorted[i]);
      else normal.push(sorted[i]);
    }
    return (
      renderRail(pid, staged) +
      normal.map((c) => convRow(c, sec, CFG.TREE_INDENT, { noSub: true, noRing: true })).join('')
    );
  }

  function projectBlock(p) {
    const h = projectRow(p, false);
    if (store.modeOf(p.id) === 'collapsed') return h;
    return h + renderTreeChildren(p.id, store.mainOf(p.id), 'tree');
  }

  function renderStage() {
    const convs = getLive().convs;
    let h = '';
    for (const g of GROUPS) {
      const items = convs.filter((c) => store.alive(c) && g.pred(c, store)).sort((a, b) => a.ago - b.ago);
      const n = items.length;
      const key = `g:${g.id}`;
      const collapsed = Boolean(S.gc[g.id]);
      const icon =
        g.id === 'attention'
          ? ICONS.spark(n ? 'var(--as-amber)' : 'var(--as-label3)')
          : g.id === 'running'
            ? ring({ s: 'running', staticHead: n === 0 })
            : ring({ s: 'ready' });
      const cntCls = n === 0 ? 'zero' : (g.id === 'attention' ? 'att' : '');
      h +=
        `<div class="as-row as-ghead ${S.sel === key ? 'sel' : ''}" data-key="${key}" data-type="group" data-id="${g.id}">` +
        `<div class="as-line">${icon}<span class="as-title">${g.name}</span>${collapsed && n ? ICONS.chev(false) : ''}<span class="as-cnt ${cntCls}">${n}</span></div></div>`;
      if (!collapsed) h += items.map((c) => convRow(c, 'stage', 22, { tail: true, noMeta: true })).join('');
    }
    return h;
  }

  function renderResults() {
    const res = getLive().convs.filter(store.matchFilter).sort(store.byState);
    let h = `<div class="as-sec"><span class="as-grow">${res.length} 个结果</span><span class="as-act" data-action="clearfilter">清除</span></div>`;
    if (!res.length) return h + `<div class="as-empty">没有匹配的窗口</div>`;
    const groups = new Map();
    for (const c of res) {
      const k = store.pidOf(c);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(c);
    }
    for (const [k, cs] of groups) {
      const p = store.P(k) || LOOSE;
      h += `<div class="as-sec" style="height:22px;padding-top:6px;font-weight:500"><span class="as-grow">${esc(p.name)}${store.isProjParked(p) ? '<span class="as-tag">搁置</span>' : ''}</span></div>`;
      h += cs.map((c) => convRow(c, 'res', 16, { noRing: true, tagHtml: store.inClip(c) ? '<span class="as-tag">夹子</span>' : '' })).join('');
    }
    return h;
  }

  function renderScroll() {
    if (S.q.trim()) return renderResults();
    const vis = store.visibleProjects();
    return (
      renderStage() +
      `<div class="as-hr"></div>` +
      `<div class="as-sec"><span class="as-grow">项目</span><span class="as-act" data-action="allmode">${store.anyProjectOpen() ? '全部收起' : '全部展开'}</span></div>` +
      (vis.length ? vis.map(projectBlock).join('') : `<div class="as-empty">当前没有活跃项目</div>`)
    );
  }

  function renderDrawer() {
    const pp = getLive().projects.filter(store.isProjParked);
    const auto = pp.filter(store.isAutoParked).length;
    const meta = pp.length ? `${pp.length} 项目${auto ? ` · ${auto} 自动` : ''}` : '空';
    let h =
      `<div class="as-row as-dh ${S.sel === 'dh' ? 'sel' : ''}" data-key="dh" data-type="drawer">` +
      `<div class="as-line">${ICONS.chev(S.drawer && pp.length)}${ICONS.tray}<span class="as-title">搁置中</span><span class="as-meta">${meta}</span></div></div>`;
    if (S.drawer && pp.length) {
      h += '<div class="as-drawer-body">';
      for (const p of pp) {
        h += projectRow(p, true);
        if (S.pexp[p.id]) h += renderTreeChildren(p.id, store.convsOf(p.id), 'dr');
      }
      h += '</div>';
    }
    return h;
  }

  function renderPopHtml(items, pid, popSel, popKb) {
    const quick = items.filter((c) => store.ageInClip(c) > CFG.CLIP_QUICK_DAYS * DAY).length;
    return (
      `<div class="as-pop-arrow"></div>` +
      `<div class="as-pop-head">${ICONS.clip}<span class="as-pt">待归档</span><span class="as-pp">${esc(store.P(pid)?.name || '项目')} · ${items.length}</span>` +
      `<button class="as-pbtn" data-pact="all" data-tip="全部归档" data-tip-kbd="⌘⌫" data-tip-sub="夹子里的会话全部在本地隐藏归档，可撤销">全部归档</button></div>` +
      `<div class="as-pop-list">${items
        .map((c, i) => {
          const cls = ['as-pop-row'];
          if (popKb && popSel === i) cls.push('sel');
          else if (S.open === c.id) cls.push('open');
          const cm = S.clip[c.id];
          const left = cm && cm.noAuto ? '' : ` · 剩 ${store.daysLeft(c)}d`;
          return (
            `<div class="${cls.join(' ')}" data-cid="${esc(c.id)}" data-i="${i}"><div class="as-line">${ring(c)}<span class="as-title">${esc(c.t)}</span>` +
            `<span class="as-meta">${fmtAgo(c.ago)}${left}</span>` +
            `<button class="as-pico" data-pact="back" data-tip="拿回" data-tip-kbd="H" data-tip-sub="回到项目主区">${ICONS.back}</button>` +
            `<button class="as-pico" data-pact="arch" data-tip="本地归档" data-tip-kbd="E" data-tip-sub="从侧栏隐藏，可撤销">${ICONS.archive}</button></div></div>`
          );
        })
        .join('')}</div>` +
      `<div class="as-pop-foot"><span>在夹子里超过 ${CFG.CLIP_AUTO_ARCHIVE_DAYS} 天自动归档</span>${quick ? `<button class="as-pbtn" data-pact="quick">归档 ${CFG.CLIP_QUICK_DAYS} 天以上的（${quick}）</button>` : ''}</div>`
    );
  }

  function buildShellHtml() {
    return (
      `<div class="as-topbar">` +
      `<button type="button" class="as-tgl search-trigger" data-tip="筛选窗口 / 项目" data-tip-kbd="⌘⇧K">${ICONS.search}</button>` +
      `<label class="as-search">` +
      `${ICONS.search}` +
      `<input class="as-q" placeholder="筛选窗口 / 项目" spellcheck="false" autocomplete="off">` +
      `<button type="button" class="as-search-x" data-tip="关闭筛选">${ICONS.close}</button>` +
      `</label>` +
      `<div class="as-tools">` +
      `<button type="button" class="as-tgl glass" data-tip="${CFG.HOT_HOURS}h 毛玻璃：已开启" data-tip-sub="点此关闭，全部会话保持清晰">${ICONS.glass}</button>` +
      `<button type="button" class="as-tgl native" data-tip="临时切回原版侧栏" data-tip-sub="随时可切回增强侧栏">${ICONS.eye}</button>` +
      `</div>` +
      `</div>` +
      `<div class="as-scroll"></div>` +
      `<div class="as-drawer"></div>` +
      `<div class="as-toast"></div>`
    );
  }

  return { renderScroll, renderDrawer, renderPopHtml, renderRailPopHtml, buildShellHtml };
}

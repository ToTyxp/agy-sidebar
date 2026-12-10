/* AGY Sidebar Runtime — Native DOM Discovery, Theme Sampling & Scraper */
import { CFG, norm, normKey, parseAgoMinutes, parseCssColor } from './config.js';

export const DOMAdapter = {
  diagnose() {
    const keywords = ['New Conversation', 'Automations', 'Plugins', 'Pinned', 'Projects', 'Conversations', 'Settings'];
    let iframesCount = 0;
    let webviewsCount = 0;
    let shadowRootsCount = 0;
    const scopes = [];

    const collectShadows = (root, baseScope) => {
      if (!root || !root.querySelectorAll) return;
      const all = root.querySelectorAll('*');
      for (let i = 0; i < all.length; i++) {
        const el = all[i];
        if (el.id && el.id.startsWith('agy-as-')) continue;
        if (el.tagName === 'IFRAME') {
          iframesCount++;
          try {
            if (el.contentDocument) {
              const subScope = `iframe#${iframesCount - 1}`;
              scopes.push({ root: el.contentDocument, scope: subScope });
              collectShadows(el.contentDocument, subScope);
            }
          } catch {}
        } else if (el.tagName === 'WEBVIEW') {
          webviewsCount++;
        }
        if (el.shadowRoot) {
          shadowRootsCount++;
          const sScope = baseScope === 'top' ? 'shadow' : `${baseScope}/shadow`;
          scopes.push({ root: el.shadowRoot, scope: sScope });
          collectShadows(el.shadowRoot, sScope);
        }
      }
    };

    scopes.push({ root: document, scope: 'top' });
    collectShadows(document, 'top');

    const summarizeAttrs = (el) => {
      const out = {};
      if (!el || !el.attributes) return out;
      for (let i = 0; i < el.attributes.length; i++) {
        const a = el.attributes[i];
        if (a.name.startsWith('data-') && a.name !== CFG.HIDDEN_ATTR) {
          out[a.name] = String(a.value).slice(0, 40);
        }
      }
      return out;
    };

    const describeAncestors = (el) => {
      const list = [];
      let cur = el.parentElement;
      while (cur && list.length < 8) {
        const r = cur.getBoundingClientRect();
        const cs = getComputedStyle(cur);
        list.push({
          tag: cur.tagName,
          id: cur.id || undefined,
          role: cur.getAttribute('role') || undefined,
          dataAttrs: summarizeAttrs(cur),
          w: Math.round(r.width),
          h: Math.round(r.height),
          ovY: cs.overflowY,
          children: cur.children.length,
        });
        if (cur.parentElement) {
          cur = cur.parentElement;
        } else {
          const rn = cur.getRootNode ? cur.getRootNode() : null;
          cur = rn && rn.host ? rn.host : null;
        }
      }
      return list;
    };

    const anchors = {};
    const anchorEls = {};

    for (const kw of keywords) {
      const kwLower = kw.toLowerCase();
      for (const sc of scopes) {
        if (anchors[kw]) break;
        const nodes = sc.root.querySelectorAll ? sc.root.querySelectorAll('*') : [];
        for (let i = 0; i < nodes.length; i++) {
          const el = nodes[i];
          if (el.id && el.id.startsWith('agy-as-')) continue;
          if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.tagName === 'SVG') continue;
          const txt = norm(el.textContent);
          if (!txt || txt.length > 40) continue;
          const lower = txt.toLowerCase();
          if (lower !== kwLower && !lower.includes(kwLower)) continue;
          let childHas = false;
          for (let c = 0; c < el.children.length; c++) {
            if (norm(el.children[c].textContent).toLowerCase().includes(kwLower)) {
              childHas = true;
              break;
            }
          }
          if (childHas) continue;
          const r = el.getBoundingClientRect();
          if (r.width <= 0 || r.height <= 0) continue;
          anchors[kw] = {
            scope: sc.scope,
            text: txt,
            rect: { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) },
            ancestors: describeAncestors(el),
          };
          anchorEls[kw] = el;
          break;
        }
      }
    }

    const sidebarCandidates = [];
    const sbNodes = document.querySelectorAll('.bg-sidebar, [class*="sidebar"], aside, nav');
    for (let i = 0; i < sbNodes.length && sidebarCandidates.length < 8; i++) {
      const el = sbNodes[i];
      if (el.id && el.id.startsWith('agy-as-')) continue;
      const r = el.getBoundingClientRect();
      sidebarCandidates.push({
        tag: el.tagName,
        className: String(typeof el.className === 'string' ? el.className : (el.getAttribute('class') || '')).slice(0, 120),
        rect: { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) },
        children: el.children.length,
        textHead: norm(el.innerText || el.textContent || '').slice(0, 120),
      });
    }

    return { iframesCount, webviewsCount, shadowRootsCount, sidebarCandidates, anchors };
  },

  findNativeLayout() {
    const topKeywords = ['New Conversation', 'Automations', 'Plugins', '新建对话', '自动化', '插件'];
    const slotKeywords = ['Projects', 'Pinned', 'Conversations', '项目', '已置顶', '对话'];
    const forbidden = ['New Conversation', 'Automations', 'Plugins', 'Settings', '新建对话', '自动化', '插件', '设置'];

    const getTxt = (el) => el.innerText || el.textContent || '';
    const validRect = (r) => r.width >= 150 && r.width <= 560 && r.height >= 250 && r.left <= 120;

    // 1. 最优先：Antigravity 2.0 官方精准 testid
    const directSlot = document.querySelector('[data-testid="conversation-list-sidebar"], [data-sidebar-scroll-container="true"]');
    if (directSlot && !(directSlot.id && directSlot.id.startsWith('agy-as-'))) {
      const directRoot = directSlot.closest('.bg-sidebar, [role="navigation"]') || directSlot.parentElement;
      if (directRoot) return { sidebarRoot: directRoot, nativeSlot: directSlot };
    }

    // 2. 回退：语义容器遍历（兼容离线测试页与中英文壳层）
    let sidebarRoot = null;
    const candidates = [];
    const all = document.querySelectorAll('.bg-sidebar, [class*="bg-sidebar"], aside, nav, section, div');
    for (let i = 0; i < all.length; i++) {
      const el = all[i];
      if (el.id && el.id.startsWith('agy-as-')) continue;
      const r = el.getBoundingClientRect();
      if (!validRect(r)) continue;
      const txt = getTxt(el);
      if (topKeywords.some((k) => txt.includes(k)) && slotKeywords.some((k) => txt.includes(k))) {
        candidates.push({ el, area: r.width * r.height, depth: el.querySelectorAll('*').length });
      }
    }
    if (candidates.length) {
      candidates.sort((a, b) => a.area - b.area || a.depth - b.depth);
      sidebarRoot = candidates[0].el;
    }
    if (!sidebarRoot) return null;

    let slot = null;
    const walk = (parent) => {
      for (let i = 0; i < parent.children.length; i++) {
        const ch = parent.children[i];
        if (ch.id && ch.id.startsWith('agy-as-')) continue;
        const txt = getTxt(ch);
        if (!slotKeywords.some((k) => txt.includes(k))) continue;
        if (!forbidden.some((k) => txt.includes(k))) {
          slot = ch;
          return true;
        }
        if (walk(ch)) return true;
      }
      return false;
    };
    walk(sidebarRoot);

    if (!slot) {
      const scrollCandidates = [];
      const inner = sidebarRoot.querySelectorAll('div, section, nav');
      for (let i = 0; i < inner.length; i++) {
        const el = inner[i];
        if (el.id && el.id.startsWith('agy-as-')) continue;
        const r = el.getBoundingClientRect();
        if (r.height <= 120) continue;
        const ovY = getComputedStyle(el).overflowY;
        if (ovY !== 'auto' && ovY !== 'scroll' && ovY !== 'overlay') continue;
        const txt = getTxt(el);
        if (forbidden.some((k) => txt.includes(k))) continue;
        scrollCandidates.push({ el, h: r.height, hasSlot: slotKeywords.some((k) => txt.includes(k)) });
      }
      if (scrollCandidates.length) {
        scrollCandidates.sort((a, b) => Number(b.hasSlot) - Number(a.hasSlot) || b.h - a.h);
        slot = scrollCandidates[0].el;
      }
    }

    if (!slot) slot = sidebarRoot.querySelector('[data-agy-native-slot]');
    return { sidebarRoot, nativeSlot: slot || null };
  },

  sampleTheme(sidebarRoot) {
    let bg = null;
    let cur = sidebarRoot;
    while (cur && cur !== document.documentElement) {
      const parsed = parseCssColor(getComputedStyle(cur).backgroundColor);
      if (parsed && parsed.a > 0.4) {
        bg = parsed;
        break;
      }
      cur = cur.parentElement;
    }
    if (!bg) bg = parseCssColor(getComputedStyle(document.body).backgroundColor) || { r: 242, g: 242, b: 245, a: 1 };
    const lum = (0.299 * bg.r + 0.587 * bg.g + 0.114 * bg.b) / 255;
    const theme = lum < 0.5 ? 'dark' : 'light';
    const solid = `rgb(${Math.round(bg.r)}, ${Math.round(bg.g)}, ${Math.round(bg.b)})`;
    const font = getComputedStyle(sidebarRoot).fontFamily;

    const nativeSel = sidebarRoot.querySelector('[data-testid="conversation-row-sidebar"][data-selected="true"]');
    let selBg = '';
    let selShadow = '';
    if (nativeSel) {
      const sc = getComputedStyle(nativeSel);
      if (sc.backgroundColor && sc.backgroundColor !== 'rgba(0, 0, 0, 0)' && sc.backgroundColor !== 'transparent') {
        selBg = sc.backgroundColor;
      }
      if (sc.boxShadow && sc.boxShadow !== 'none') {
        selShadow = sc.boxShadow;
      }
    }
    return { theme, solid, font, selBg, selShadow };
  },

  /**
   * 从原生 Antigravity 行/项目头的 React 包装组件中读取完整原生右键菜单项（确定性）
   * 兼容函数懒加载（会话行）与静态数组（项目头）。
   */
  getNativeContextItems(el) {
    if (!el || !el.isConnected) return [];
    try {
      const pk = Object.keys(el).find((k) => k.startsWith('__reactProps'));
      if (pk && typeof el[pk]?.onContextMenuCapture === 'function') {
        el[pk].onContextMenuCapture();
      }
      const fk = Object.keys(el).find((k) => k.startsWith('__reactFiber'));
      let f = fk ? el[fk] : null;
      for (let i = 0; i < 8 && f; i++) {
        const mp = f.memoizedProps;
        if (mp && 'items' in mp) {
          const raw = typeof mp.items === 'function' ? mp.items() : mp.items;
          if (Array.isArray(raw)) return raw;
        }
        f = f.return;
      }
    } catch {}
    return [];
  },

  /**
   * 确定性抓取 Antigravity 2.0 官方侧栏虚拟列表
   * 状态映射（与原生 status 组件 1:1 对应）：
   *   attention-dot / attention-count → attention（待处理）
   *   status-task-running             → running + bg:true（后台任务运行中）
   *   status-loading-spinner          → running（运行中）
   *   status-unread-dot               → ready（待验收）
   */
  scrapeAgyOfficial(nativeSlot, readySet, prevRunningSet, approvedAtMap, readyDismissedSet) {
    const listRoot = nativeSlot.firstElementChild;
    const wrappers = listRoot ? [...listRoot.children] : [];
    if (!wrappers.length) return null;

    wrappers.sort((a, b) => {
      const ia = Number(a.getAttribute('data-index'));
      const ib = Number(b.getAttribute('data-index'));
      return Number.isFinite(ia) && Number.isFinite(ib) ? ia - ib : 0;
    });

    const projects = [];
    const projById = new Map();
    const convs = [];
    const convById = new Map();
    const liveNodeMap = new Map();
    const liveRowElMap = new Map();
    const newConvBtnMap = new Map();
    const projHeaderBtnMap = new Map();
    const nowRunning = new Set();
    let openConvId = null;

    const ensureProject = (pid, name) => {
      let p = projById.get(pid);
      if (!p) {
        p = { id: pid, name };
        projById.set(pid, p);
        projects.push(p);
      }
      return p;
    };

    for (let i = 0; i < wrappers.length; i++) {
      const wrap = wrappers[i];

      const projBtn = wrap.querySelector('[data-testid="project-header"]');
      if (projBtn) {
        const name = norm(
          projBtn.getAttribute('data-project-label') ||
          projBtn.querySelector('[data-testid="project-header-name"]')?.textContent ||
          projBtn.textContent
        );
        if (!name) continue;
        const pid = wrap.getAttribute('data-sidebar-section-drop-id') || ('proj:' + normKey(name));
        ensureProject(pid, name);
        projHeaderBtnMap.set(pid, { btn: projBtn, expanded: projBtn.getAttribute('aria-expanded') !== 'false' });
        const addBtn = wrap.querySelector(
          '[data-testid="project-header-actions"] a[href*="?project="], [data-testid="project-header-actions"] a[aria-label*="New" i], [data-testid="project-header-actions"] button[aria-label*="New" i]'
        );
        if (addBtn) newConvBtnMap.set(pid, addBtn);
        continue;
      }

      const row = wrap.querySelector('[data-testid="conversation-row-sidebar"]');
      if (!row) continue;

      const convId = row.getAttribute('data-cascade-id') || wrap.getAttribute('data-sidebar-row-id') || '';
      const secId = wrap.getAttribute('data-sidebar-section-id') || '';
      const link = row.querySelector('a[href]');
      const title = norm(link?.getAttribute('aria-label') || row.querySelector('span.truncate')?.textContent || '');
      if (!title) continue;

      const isPinnedRow = secId === 'pinned' || row.getAttribute('data-pinned') === 'true';
      const isStandalone = secId === 'standalone' || !secId;
      const pid = (isPinnedRow && secId === 'pinned') || isStandalone ? null : secId;
      const stableId = convId || ('conv:' + (pid || '_loose') + '::' + normKey(title));

      let agoMin = null;
      const statusBox = row.querySelector('.agy-row-status');
      if (statusBox) {
        const timeEl = statusBox.querySelector('[data-screenshot-volatile="true"]');
        if (timeEl) agoMin = parseAgoMinutes(timeEl.textContent);
        if (agoMin === null) {
          const leaves = statusBox.querySelectorAll('span, div, time');
          for (let j = leaves.length - 1; j >= 0; j--) {
            if (leaves[j].children.length > 0) continue;
            const parsed = parseAgoMinutes(leaves[j].textContent);
            if (parsed !== null) { agoMin = parsed; break; }
          }
        }
      }

      const isSelected = row.getAttribute('data-selected') === 'true';
      const attEl = statusBox?.querySelector('[data-testid="attention-dot"], [data-testid="attention-count"]') || null;
      const bgEl = statusBox?.querySelector('[data-testid="status-task-running"]') || null;
      const spinEl = statusBox?.querySelector('[data-testid="status-loading-spinner"]') || null;
      const unreadEl = statusBox?.querySelector('[data-testid="status-unread-dot"]') || null;

      const hasAttention = Boolean(attEl);
      const isBgTask = Boolean(bgEl);
      const hasSpinner = isBgTask || Boolean(spinEl || statusBox?.querySelector('[data-agent-state-dot]'));
      const hasUnread = !hasAttention && !hasSpinner && Boolean(unreadEl);

      let nativeIconHtml = '';
      if (attEl) {
        const wrapEl = attEl.closest('.relative') || attEl.parentElement || attEl;
        nativeIconHtml = wrapEl.outerHTML;
      } else if (bgEl) {
        nativeIconHtml = bgEl.outerHTML;
      } else if (spinEl) {
        nativeIconHtml = spinEl.outerHTML;
      } else if (unreadEl) {
        nativeIconHtml = unreadEl.outerHTML;
      }

      const existing = convById.get(stableId);
      if (existing) {
        if (pid && !existing.p) existing.p = pid;
        if (isPinnedRow) existing.nativePin = true;
        if (isSelected) openConvId = stableId;
        if (agoMin !== null) existing.ago = Math.min(existing.ago, agoMin);
        if (nativeIconHtml && !existing.nativeIconHtml) existing.nativeIconHtml = nativeIconHtml;
        liveNodeMap.set(stableId, link || row);
        liveRowElMap.set(stableId, row);
        continue;
      }

      let status = 'idle';
      if (hasAttention) status = 'attention';
      else if (hasSpinner) status = 'running';

      if (status === 'running') {
        nowRunning.add(stableId);
        readyDismissedSet?.delete(stableId);
      } else if (status === 'attention') {
        readyDismissedSet?.delete(stableId);
      } else if (status === 'idle') {
        const dismissed = Boolean(readyDismissedSet?.has(stableId));
        if (!dismissed && (prevRunningSet.has(stableId) || hasUnread || readySet.has(stableId))) {
          status = 'ready';
          readySet.add(stableId);
        }
      }

      if (isSelected) {
        openConvId = stableId;
      }

      const ago = agoMin !== null ? agoMin : (status === 'running' || status === 'attention' || isSelected ? 0 : 60);
      if (status === 'idle' && approvedAtMap.has(stableId)) status = 'done';

      const clickTarget = link || row;
      const conv = {
        id: stableId,
        p: pid,
        t: title,
        s: status,
        ago,
        bg: isBgTask,
        nativeIconHtml,
        hint: hasAttention ? '等待你确认' : '',
        nativePin: isPinnedRow,
        liveEl: clickTarget,
      };
      convs.push(conv);
      convById.set(stableId, conv);
      liveNodeMap.set(stableId, clickTarget);
      liveRowElMap.set(stableId, row);
    }

    return { projects, convs, liveNodeMap, liveRowElMap, newConvBtnMap, projHeaderBtnMap, nowRunning, openConvId };
  },

  /** 通用回退抓取（用于离线测试页 test/harness.html 或原生 DOM 大改版降级） */
  scrapeGeneric(nativeSlot, readySet, prevRunningSet, approvedAtMap, readyDismissedSet) {
    const cleanLabel = (el) => {
      const clone = el.cloneNode(true);
      clone.querySelectorAll('svg, button, [aria-hidden="true"]').forEach((n) => {
        if (n !== clone) n.remove();
      });
      return norm(clone.textContent);
    };

    const isHeading = (el) => {
      const direct = cleanLabel(el);
      if (/^(Pinned|Projects|Conversations|已置顶|项目|对话)$/i.test(direct) && el.getBoundingClientRect().height <= 42) {
        return direct;
      }
      return null;
    };

    const extractRow = (el) => {
      const rect = el.getBoundingClientRect();
      if (rect.height <= 0 || rect.height > 64) return null;

      let agoText = null;
      let agoMin = null;
      const leaves = el.querySelectorAll('span, div, time, small');
      for (let i = leaves.length - 1; i >= 0; i--) {
        if (leaves[i].children.length > 0) continue;
        const txt = norm(leaves[i].textContent);
        const parsed = parseAgoMinutes(txt);
        if (parsed !== null) { agoText = txt; agoMin = parsed; break; }
      }

      const titleCand = el.querySelector('[data-title], [data-conv-title], [data-project-title], .lbl');
      let title = titleCand ? norm(titleCand.textContent) : '';
      if (!title) {
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
        let tn;
        while ((tn = walker.nextNode())) {
          const v = norm(tn.nodeValue);
          if (!v || v === agoText || tn.parentElement?.closest('svg, kbd, [aria-hidden="true"]')) continue;
          if (/^([⌘⌃⌥⇧]+[0-9A-Z]|\+|\.\.\.|…|×)$/i.test(v)) continue;
          title = v;
          break;
        }
      }
      if (!title) return null;

      const ariaAll = [
        el.getAttribute('aria-label') || '',
        ...[...el.querySelectorAll('[aria-label], [title]')].map((n) => n.getAttribute('aria-label') || n.getAttribute('title') || ''),
      ].join(' ').toLowerCase();

      const hasFolderAttr = el.hasAttribute('data-project-id') || el.getAttribute('data-role') === 'project';
      const hasConvAttr = el.hasAttribute('data-conversation-id') || el.getAttribute('data-conv-id');
      const hasQuestionOrAlert =
        el.dataset.status === 'attention' ||
        /question|attention|approval|blocked|alert|waiting|确认|审批/.test(ariaAll) ||
        Boolean(el.querySelector('[data-status="attention"], [data-icon="question"]'));
      const hasSpinner =
        el.dataset.status === 'running' ||
        /running|generating|thinking|loading|运行/.test(ariaAll) ||
        Boolean(el.querySelector('[data-status="running"], .animate-spin, .animate-pulse'));
      const hasUnreadDot =
        !hasQuestionOrAlert &&
        !hasSpinner &&
        Boolean(el.dataset.status === 'ready' || el.querySelector('[data-unread], [data-status="ready"]'));
      const isSelected =
        el.getAttribute('aria-selected') === 'true' ||
        el.hasAttribute('aria-current') ||
        el.dataset.selected === 'true';

      return {
        el,
        title,
        agoMin,
        isProject: hasFolderAttr || (!hasConvAttr && Boolean(el.querySelector('svg[data-icon="folder"]')) && agoText === null),
        isSelected,
        hasQuestionOrAlert,
        hasSpinner,
        hasUnreadDot,
        hint: el.getAttribute('data-hint') || (hasQuestionOrAlert ? '等待你确认' : ''),
        explicitId: el.getAttribute('data-conversation-id') || el.getAttribute('data-conv-id') || el.getAttribute('data-project-id') || '',
      };
    };

    const entries = [];
    const visit = (node) => {
      if (!node || node.nodeType !== 1) return;
      const head = isHeading(node);
      if (head && node.querySelectorAll('button, a, [role="treeitem"], [role="button"], [data-conversation-id], [data-project-id]').length <= 2) {
        entries.push({ kind: 'section', name: head });
        return;
      }
      if (node.matches('[data-conversation-id], [data-conv-id], [data-project-id], [role="treeitem"], [role="button"], a[href]')) {
        const info = extractRow(node);
        if (info) entries.push({ kind: 'row', info });
        return;
      }
      for (let i = 0; i < node.children.length; i++) visit(node.children[i]);
    };
    visit(nativeSlot);

    const projects = [];
    const projById = new Map();
    const convs = [];
    const convByKey = new Map();
    const liveNodeMap = new Map();
    const liveRowElMap = new Map();
    const newConvBtnMap = new Map();
    const projHeaderBtnMap = new Map();
    const nowRunning = new Set();
    let section = 'projects';
    let currentProjId = null;
    let openConvId = null;

    for (const entry of entries) {
      if (entry.kind === 'section') {
        const n = entry.name.toLowerCase();
        if (n.includes('pinned') || n.includes('置顶')) { section = 'pinned'; currentProjId = null; }
        else if (n.includes('project') || n.includes('项目')) { section = 'projects'; currentProjId = null; }
        else if (n.includes('conversation') || n.includes('对话')) { section = 'conversations'; currentProjId = null; }
        continue;
      }
      const info = entry.info;
      if (section === 'projects' && info.isProject) {
        const pid = info.explicitId || ('proj:' + normKey(info.title));
        if (!projById.has(pid)) {
          const p = { id: pid, name: info.title };
          projById.set(pid, p);
          projects.push(p);
        }
        const addBtn = info.el.querySelector('[aria-label*="New" i], .add-btn');
        if (addBtn) newConvBtnMap.set(pid, addBtn);
        currentProjId = pid;
        continue;
      }

      const pid = section === 'projects' ? currentProjId : null;
      const stableId = info.explicitId || ('conv:' + (pid || '_loose') + '::' + normKey(info.title));
      const existing = convByKey.get(normKey(info.title));
      if (existing) {
        if (section === 'pinned') existing.nativePin = true;
        else if (existing.p === null) { existing.p = pid; liveNodeMap.set(existing.id, info.el); }
        continue;
      }

      let status = 'idle';
      if (info.hasQuestionOrAlert) status = 'attention';
      else if (info.hasSpinner) status = 'running';

      if (status === 'running') {
        nowRunning.add(stableId);
        readyDismissedSet?.delete(stableId);
      } else if (status === 'attention') {
        readyDismissedSet?.delete(stableId);
      } else if (status === 'idle' && !readyDismissedSet?.has(stableId) && (prevRunningSet.has(stableId) || info.hasUnreadDot || readySet.has(stableId))) {
        status = 'ready';
        readySet.add(stableId);
      }

      if (info.isSelected) {
        openConvId = stableId;
      }

      const ago = info.agoMin !== null ? info.agoMin : (status === 'running' || status === 'attention' ? 0 : 60);
      if (status === 'idle' && approvedAtMap.has(stableId)) status = 'done';

      const conv = {
        id: stableId,
        p: pid,
        t: info.title,
        s: status,
        ago,
        bg: info.el.dataset.bg === 'true',
        nativeIconHtml: '',
        hint: info.hint,
        nativePin: section === 'pinned',
        liveEl: info.el,
      };
      convs.push(conv);
      convByKey.set(normKey(info.title), conv);
      liveNodeMap.set(stableId, info.el);
      liveRowElMap.set(stableId, info.el);
    }

    return { projects, convs, liveNodeMap, liveRowElMap, newConvBtnMap, projHeaderBtnMap, nowRunning, openConvId };
  },

  scrape(nativeSlot, readySet, prevRunningSet, approvedAtMap, readyDismissedSet) {
    if (nativeSlot.querySelector('[data-testid="conversation-row-sidebar"], [data-testid="project-header"]')) {
      const official = this.scrapeAgyOfficial(nativeSlot, readySet, prevRunningSet, approvedAtMap, readyDismissedSet);
      if (official && (official.projects.length || official.convs.length)) return official;
    }
    return this.scrapeGeneric(nativeSlot, readySet, prevRunningSet, approvedAtMap, readyDismissedSet);
  },
};

/* AGY Sidebar Runtime — Drag-and-Drop to/from Clip Controller */
import { CFG, esc } from './config.js';
import { ringSvg } from './icons.js';

export function createDragController({ getRoot, getTheme, getConv, pidOf, beforeStart, onDrop, onCancel }) {
  function clearDropMarks() {
    const root = getRoot();
    if (!root) return;
    root.querySelectorAll('.drop, .droprow').forEach((x) => x.classList.remove('drop', 'droprow'));
    root.classList.remove('dropback');
  }

  function startDrag(s, e) {
    beforeStart?.();
    const c = getConv(s.cid);
    if (!c) return;
    s.from = s.pr ? 'clip' : 'main';
    s.pid = pidOf(c);
    const g = document.createElement('div');
    g.id = CFG.GHOST_ID;
    g.setAttribute('data-as-theme', getTheme());
    g.innerHTML = `${ringSvg(c)}<span class="as-title">${esc(c.t)}</span><span class="as-gl"></span>`;
    document.body.appendChild(g);
    s.ghost = g;
    document.body.classList.add('agy-as-dragging');
    s.row.classList.add('agy-as-dragsrc');
    moveDrag(s, e);
  }

  function moveDrag(s, e) {
    if (!s.ghost) return;
    const root = getRoot();
    if (!root) return;
    s.ghost.style.left = e.clientX + 'px';
    s.ghost.style.top = e.clientY + 'px';
    clearDropMarks();
    const el = document.elementFromPoint(e.clientX, e.clientY);
    let ok = false;
    if (s.from === 'main') {
      const b = el && el.closest('#agy-as-root .as-clipb');
      const prow = el && el.closest('#agy-as-root .as-prow[data-type="project"]');
      const pid = (b && b.dataset.id) || (prow && prow.dataset.id);
      if (pid === s.pid) {
        ok = true;
        root.querySelector(`.as-clipb[data-id="${CSS.escape(pid)}"]`)?.classList.add('drop');
        root.querySelector(`.as-prow[data-id="${CSS.escape(pid)}"]`)?.classList.add('droprow');
      }
      s.ghost.querySelector('.as-gl').textContent = ok ? '松手放进夹子' : '拖到本项目的 📎';
    } else {
      ok = Boolean(el && el.closest('#agy-as-root'));
      if (ok) root.classList.add('dropback');
      s.ghost.querySelector('.as-gl').textContent = ok ? '松手拿回' : '拖到侧栏拿回';
    }
    s.ok = ok;
    s.ghost.classList.toggle('ok', ok);
  }

  function endDrag(s) {
    clearDropMarks();
    if (s.ghost) s.ghost.remove();
    document.body.classList.remove('agy-as-dragging');
    if (s.ok) onDrop(s.cid);
    else onCancel?.();
  }

  return { startDrag, moveDrag, endDrag };
}

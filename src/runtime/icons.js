/* AGY Sidebar Runtime — Icons & Native Status Indicators */

export const ICONS = {
  folder: `<svg class="as-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"><path d="M1.8 4.2c0-.6.5-1.1 1.1-1.1h3.2l1.4 1.5h5.6c.6 0 1.1.5 1.1 1.1v6.4c0 .6-.5 1.1-1.1 1.1H2.9c-.6 0-1.1-.5-1.1-1.1Z"/></svg>`,
  bubble: `<svg class="as-ico" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"><path d="M2 3.4c0-.7.6-1.3 1.3-1.3h7.4c.7 0 1.3.6 1.3 1.3v5c0 .7-.6 1.3-1.3 1.3H6.2L3.6 12V9.7h-.3C2.6 9.7 2 9.1 2 8.4Z"/></svg>`,
  tray: `<svg class="as-ico" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"><path d="M1.8 8.2 3.4 2.6h7.2l1.6 5.6v3.2H1.8Z"/><path d="M1.8 8.2h3l.7 1.4h3l.7-1.4h3"/></svg>`,
  clip: `<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"><path d="M9.6 4.6 5.4 8.8a1.3 1.3 0 0 0 1.8 1.8l4.4-4.4a2.6 2.6 0 0 0-3.7-3.7L3.5 6.9a3.9 3.9 0 0 0 5.5 5.5l3.4-3.4"/></svg>`,
  back: `<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M5.5 3.5 2.5 6.5l3 3"/><path d="M2.8 6.5h5.7a3 3 0 0 1 0 6H7"/></svg>`,
  archive: `<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"><rect x="1.8" y="2.4" width="10.4" height="2.8" rx=".6"/><path d="M2.8 5.2v6c0 .5.4.9.9.9h6.6c.5 0 .9-.4.9-.9v-6"/><path d="M5.6 7.6h2.8" stroke-linecap="round"/></svg>`,
  pin: `<svg class="as-pin" viewBox="0 0 10 10" fill="currentColor" data-tip="已置顶" data-tip-sub="按 P 取消"><path d="M3.2 1h3.6l-.5 3 1.6 1.6H5.4L5 9.4 4.6 5.6H2.1L3.7 4Z"/></svg>`,
  chev: (open) =>
    `<svg class="as-chev ${open ? 'down' : ''}" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="m3.5 2 3 3-3 3"/></svg>`,
  spark: (color) =>
    `<svg class="as-ico" style="color:${color}" viewBox="0 0 14 14" fill="currentColor"><path d="M7 1.2c.3 2.9 1.9 4.5 4.8 4.8-2.9.3-4.5 1.9-4.8 4.8C6.7 7.9 5.1 6.3 2.2 6c2.9-.3 4.5-1.9 4.8-4.8Z"/></svg>`,
  glass: `<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round"><rect x="2" y="2.5" width="10" height="9" rx="2"/><path d="M4.5 5.5 7 3M5 9l4.5-4.5" stroke-linecap="round"/></svg>`,
  glassOff: `<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round"><rect x="2" y="2.5" width="10" height="9" rx="2" opacity=".6"/><path d="M2.2 2.2 11.8 11.8" stroke-linecap="round"/></svg>`,
  eye: `<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"><path d="M1.4 7s2-3.6 5.6-3.6S12.6 7 12.6 7s-2 3.6-5.6 3.6S1.4 7 1.4 7Z"/><circle cx="7" cy="7" r="1.5"/></svg>`,
  plus: `<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"><path d="M7 2.8v8.4M2.8 7h8.4"/></svg>`,
  search: `<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><circle cx="5" cy="5" r="3.6"/><path d="m7.8 7.8 2.6 2.6"/></svg>`,
  close: `<svg viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="M2.2 2.2 7.8 7.8M7.8 2.2 2.2 7.8"/></svg>`,
};

export function nativeDotsHtml(animate = true) {
  const delays = ['0s', '-1.05s', '-0.35s', '-0.7s'];
  return `<span aria-hidden="true" class="as-dots" style="display:grid;place-content:center;width:14px;height:14px;grid-template-columns:repeat(2,3.5px);gap:2px;opacity:.75">${delays
    .map(
      (d) =>
        `<span style="width:3.5px;height:3.5px;border-radius:999px;background:currentColor${animate ? `;animation:agentStateDot 1.4s ease-in-out ${d} infinite` : ''}"></span>`
    )
    .join('')}</span>`;
}

export function nativeTaskHtml(animate = true) {
  return `<svg aria-hidden="true" viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" style="opacity:.75"><path d="M3.7 5.2L6.7 8L3.7 10.8"/><path d="M8.3 10.8H12.3"${animate ? ' style="animation:agentStateCaret 2.8s ease-in-out infinite"' : ''}/></svg>`;
}

export function ringTip(c) {
  if (c.s === 'attention') return '待处理';
  if (c.s === 'running') return c.bg ? '后台任务运行中' : '运行中';
  return { ready: '已完成，待验收', done: '已结束', idle: '空闲' }[c.s] || '';
}

export function ringSvg(c) {
  if (c.s === 'attention') {
    return `<svg class="as-ring st-att" viewBox="0 0 14 14"><path d="M7 1.8 12.6 11.9H1.4Z" fill="currentColor" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><path d="M7 5.4v3" stroke="var(--as-ink)" stroke-width="1.4" stroke-linecap="round"/><circle cx="7" cy="10.1" r=".8" fill="var(--as-ink)"/></svg>`;
  }
  if (c.s === 'running' && c.bg) {
    return `<span class="as-ring as-native-ring st-run">${nativeTaskHtml(!c.staticHead)}</span>`;
  }
  if (c.s === 'running') {
    return `<span class="as-ring as-native-ring st-run">${nativeDotsHtml(!c.staticHead)}</span>`;
  }
  if (c.s === 'ready') {
    return `<svg class="as-ring st-rdy" viewBox="0 0 14 14" fill="none" stroke="currentColor"><circle cx="7" cy="7" r="5.6" stroke-width="1.2"/><path d="m4.6 7.2 1.7 1.7 3.2-3.5" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }
  if (c.s === 'done') {
    return `<svg class="as-ring st-done" viewBox="0 0 14 14"><circle cx="7" cy="7" r="6" fill="currentColor"/><path d="m4.6 7.2 1.7 1.7 3.2-3.5" fill="none" stroke="var(--as-ink)" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }
  return `<svg class="as-ring st-idle" viewBox="0 0 14 14"><circle cx="7" cy="7" r="5.6" fill="none" stroke="currentColor" stroke-width="1.2" stroke-dasharray="2.2 2.2"/></svg>`;
}

export function ring(c) {
  if (c.nativeIconHtml) {
    return `<span class="as-ring as-native-ring" data-tip="${ringTip(c)}">${c.nativeIconHtml}</span>`;
  }
  const raw = ringSvg(c);
  return raw.startsWith('<svg ')
    ? raw.replace('<svg ', `<svg data-tip="${ringTip(c)}" `)
    : raw.replace('<span ', `<span data-tip="${ringTip(c)}" `);
}

export function railDotIcon(c, groupId) {
  if (groupId === 'attention') {
    return `<svg class="as-att-star" width="9" height="9" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true"><path d="M7 1.2c.3 2.9 1.9 4.5 4.8 4.8-2.9.3-4.5 1.9-4.8 4.8C6.7 7.9 5.1 6.3 2.2 6c2.9-.3 4.5-1.9 4.8-4.8Z"/></svg>`;
  }
  if (groupId === 'running') {
    if (c.bg) {
      return `<svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 5 6.8 8 3.5 11"/><path d="M8.5 11h4" style="animation:agentStateCaret 2.8s ease-in-out infinite"/></svg>`;
    }
    const delays = ['0s', '-1.05s', '-0.35s', '-0.7s'];
    return `<span class="as-mdots" aria-hidden="true">${delays
      .map((d) => `<i style="animation-delay:${d}"></i>`)
      .join('')}</span>`;
  }
  return `<svg width="10" height="10" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3.2 7.2 2.5 2.5 5.1-5.4"/></svg>`;
}

/* AGY Sidebar Runtime — Top-level Configuration & Pure Utilities */

export const CFG = {
  STORE_KEY: 'agy-as-state-v1',
  STYLE_ID: 'agy-as-style',
  ROOT_ID: 'agy-as-root',
  POP_ID: 'agy-as-pop',
  RAIL_POP_ID: 'agy-as-rail-pop',
  CTX_ID: 'agy-as-ctx',
  TIP_ID: 'agy-as-tip',
  GHOST_ID: 'agy-as-ghost',
  NATIVE_BAR_ID: 'agy-as-native-bar',
  HIDDEN_ATTR: 'data-agy-as-hidden',

  STALE_DAYS: 3,               // 项目主区为空且最后活动超过 N 天 → 自动搁置
  HOT_HOURS: 12,               // N 小时内有活动的会话保持清晰，其余毛玻璃
  TREE_INDENT: 10,             // 项目树内会话行内左留白 px（卡片整体内缩 20px，标题与项目名对齐）
  CLIP_AUTO_ARCHIVE_DAYS: 7,   // 在夹子里超过 N 天 → 自动本地归档
  CLIP_QUICK_DAYS: 3,          // 浮层「归档 N 天以上的」

  POP_HOVER_MS: 280,           // 悬停 📎 多久弹出浮层
  POP_CLOSE_MS: 300,           // 离开后多久收起（未固定时）
  POP_LEAVE_MS: 180,           // 浮层里一行拿回 / 归档时的收起动画
  TIP_DELAY_MS: 450,           // 悬停多久显示说明
  TIP_WARM_MS: 700,            // 说明刚收起的 N ms 内移到别的图标，立即显示
  DRAG_START: 6,               // 拖拽起步距离 px

  SWIPE_REVEAL: 84,            // 滑开后露出的按钮区宽度 px
  SWIPE_PROJECT: 0.25,         // 松手时沿运动方向前推「按钮宽 × N」再取最近停靠点
  SWIPE_RUBBER: 0.15,          // 撞到两端挡板后的阻尼
  SWIPE_OVER_RAW: 28,          // 两端挡板外最多吃进的位移 px
  NOTCH_PX: 18,                // 中间软挡板：手指继续推 N px 才越过
  NOTCH_GIVE: 6,               // 被中间挡板接住时最多让出的位移 px
  NOTCH_ARM: 0.5,              // 从一侧回来时，曾滑开超过「按钮宽 × N」才启用中间挡板
  INERTIA_STEPS: 4,            // 触控板：同向位移连续 N 次不增大
  INERTIA_RATIO: 0.7,          //   且已降到峰值的 N 倍以下 → 判定为松手后的惯性
  WHEEL_REACCEL: 1.6,          // 惯性期间同向位移突增 N 倍 = 手指又开始滑
  WHEEL_QUIET_MS: 120,         // 触控板 N ms 无事件视为手势结束
  WHEEL_REVERSE_MIN: 2,        // 吸附后出现 ≥N 的反向位移 = 手指新动作
  WHEEL_AXIS_RATIO: 1.2,       // 横向位移需大于竖向的 N 倍才算横扫
  SCROLL_CLOSE_PX: 16,         // 已滑开的行，列表滚动超过 N px 自动收起

  TOAST_MS: 2600,
  TOAST_UNDO_MS: 5000,
  LIST_ANIM_MS: 220,           // 列表项移动 / 展开 / 跨区迁移 FLIP 过渡时长 ms
  ATTENTION_HOLD_MS: 8000,     // 待处理会话解除待处理态后在「待处理」停留 N ms 再移出
  READY_BLUR_DISMISS_MS: 10000, // 待验收会话查看过并在失焦 N ms 后自动移出（聚焦期间始终保留）

  SYNC_DEBOUNCE_MS: 180,
  POLL_MS: 4000,
  MOUNT_RETRY_MS: 600,
  MOUNT_MAX_RETRIES: 30,
};

export const DAY = 1440;
export const MIN_MS = 60000;
export const LOOSE = { id: '_loose', name: '无项目对话', loose: true };

export const esc = (s) =>
  String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
export const normKey = (s) => norm(s).toLowerCase();

export function parseAgoMinutes(text) {
  const t = norm(text).toLowerCase();
  if (!t) return null;
  if (t === 'now' || t === '刚刚' || t === 'just now') return 0;
  const m = t.match(/^(\d+)\s*(s|sec|秒|m|min|分|分钟|h|hr|小时|d|day|天|w|wk|周|mo|月)$/i);
  if (!m) return null;
  const n = Number(m[1]);
  const u = m[2].toLowerCase();
  if (u === 's' || u === 'sec' || u === '秒') return 0;
  if (u === 'm' || u === 'min' || u === '分' || u === '分钟') return n;
  if (u === 'h' || u === 'hr' || u === '小时') return n * 60;
  if (u === 'd' || u === 'day' || u === '天') return n * DAY;
  if (u === 'w' || u === 'wk' || u === '周') return n * 7 * DAY;
  if (u === 'mo' || u === '月') return n * 30 * DAY;
  return null;
}

export function fmtAgo(m) {
  if (!Number.isFinite(m)) return '';
  if (m < 1) return 'now';
  if (m < 60) return Math.floor(m) + 'm';
  if (m < DAY) return Math.floor(m / 60) + 'h';
  return Math.floor(m / DAY) + 'd';
}

export function parseCssColor(str) {
  if (!str || str === 'transparent') return null;
  const m = str.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)/i);
  if (!m) return null;
  const a = m[4] !== undefined ? Number(m[4]) : 1;
  if (a <= 0.02) return null;
  return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a };
}

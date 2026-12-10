/* AGY Sidebar CLI — Antigravity Target Guard */
import { CLI_CFG } from './config.mjs';
import { cdpEval } from './cdp.mjs';

export function assertAntigravityTargets(targets, port) {
  const nonAgy = targets.find((t) => CLI_CFG.NON_AGY_TARGET_RE.test(`${t.title || ''} ${t.url || ''}`));
  if (nonAgy) {
    throw new Error(
      `端口 ${port} 上检测到的不是 Antigravity（命中 ${nonAgy.url || nonAgy.title}，疑似 Codex / ChatGPT），已拒绝注入。\n` +
      `  1) 如需清理误注页面，可运行: node cli.mjs remove --port ${port}\n` +
      `  2) 请先完全退出 Antigravity (⌘Q)，再使用默认端口 ${CLI_CFG.DEFAULT_PORT} 启动: node cli.mjs launch --inject`
    );
  }
}

export async function assertAntigravityPage(wsUrl, port) {
  const check = await cdpEval(
    wsUrl,
    `(() => {
      const hasCodexShell = Boolean(document.querySelector('aside.app-shell-left-panel'));
      const hasAgyHint = Boolean(
        document.querySelector('[data-testid="conversation-list-sidebar"], .bg-sidebar, body[data-agy-theme], [class*="agy-"]')
      );
      const headerTxt = (document.querySelector('aside, nav')?.innerText || '').slice(0, 120);
      return { hasCodexShell, hasAgyHint, headerTxt };
    })()`
  );
  if (check && check.hasCodexShell && !check.hasAgyHint && /\bCodex\b/i.test(check.headerTxt || '')) {
    throw new Error(
      `端口 ${port} 上的目标页面是 Codex 桌面端（非 Antigravity），已拒绝注入。\n` +
      `请先完全退出 Antigravity (⌘Q)，再执行: node cli.mjs launch --inject`
    );
  }
}

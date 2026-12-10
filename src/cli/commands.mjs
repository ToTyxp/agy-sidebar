/* AGY Sidebar CLI — Subcommand Implementations */
import { watch as fsWatch, existsSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { CLI_CFG, RUNTIME_DIR, STYLES_DIR } from './config.mjs';
import { sleep, fetchTargets, pickPageTarget, cdpEval } from './cdp.mjs';
import { assertAntigravityTargets, assertAntigravityPage } from './guard.mjs';
import { loadAssets, buildInjectExpr, buildInspectExpr } from './bundle.mjs';

async function getTargetOrThrow(port, { guardAntigravity = false } = {}) {
  let targets;
  try {
    targets = await fetchTargets(port);
  } catch (e) {
    throw new Error(`无法连接本机 CDP 端口 ${port} (${e.message})。请先运行 launch 启动 Antigravity。`);
  }
  if (guardAntigravity) assertAntigravityTargets(targets, port);
  const target = pickPageTarget(targets);
  if (!target) {
    throw new Error(`端口 ${port} 上未找到 Antigravity 主窗口页面`);
  }
  if (guardAntigravity) await assertAntigravityPage(target.webSocketDebuggerUrl, port);
  return target;
}

export async function cmdLaunch(port, autoInject) {
  if (!existsSync(CLI_CFG.APP_PATH)) {
    throw new Error(`未找到应用: ${CLI_CFG.APP_PATH}（可通过 AGY_APP_PATH 指定）`);
  }
  try {
    const existing = await fetchTargets(port);
    assertAntigravityTargets(existing, port);
    const existingPage = pickPageTarget(existing);
    if (existingPage) {
      await assertAntigravityPage(existingPage.webSocketDebuggerUrl, port);
      console.log(`Antigravity 已在端口 ${port} 就绪: ${existingPage.title || existingPage.url}`);
      if (autoInject) await cmdInject(port);
      return;
    }
  } catch (e) {
    if (/已拒绝注入/.test(e.message || '')) throw e;
  }

  await new Promise((resolve, reject) => {
    execFile('open', ['-a', CLI_CFG.APP_PATH, '--args', `--remote-debugging-port=${port}`], (err) => {
      if (err) reject(err);
      else resolve();
    });
  });
  console.log(`已触发启动 Antigravity（调试端口 ${port}），等待端口就绪...`);
  const deadline = Date.now() + CLI_CFG.LAUNCH_TIMEOUT_MS;
  while (Date.now() < deadline) {
    try {
      const targets = await fetchTargets(port);
      assertAntigravityTargets(targets, port);
      const target = pickPageTarget(targets);
      if (target) {
        await assertAntigravityPage(target.webSocketDebuggerUrl, port);
        const ready = await cdpEval(
          target.webSocketDebuggerUrl,
          `Boolean(document.querySelector('[data-testid="conversation-list-sidebar"], .bg-sidebar'))`
        ).catch(() => false);
        if (!ready && Date.now() + CLI_CFG.LAUNCH_POLL_MS < deadline) {
          await sleep(CLI_CFG.LAUNCH_POLL_MS);
          continue;
        }
        console.log(`目标窗口已就绪: ${target.title || target.url}`);
        if (autoInject) await cmdInject(port);
        else console.log(`下一步执行: node cli.mjs inject --port ${port}`);
        return;
      }
    } catch (e) {
      if (/已拒绝注入/.test(e.message || '')) throw e;
    }
    await sleep(CLI_CFG.LAUNCH_POLL_MS);
  }
  throw new Error(
    `在 ${CLI_CFG.LAUNCH_TIMEOUT_MS / 1000}s 内未检测到端口 ${port} 上的 Antigravity CDP 窗口。如果 Antigravity 之前已在运行，请先完全退出 (⌘Q) 后再执行 launch。`
  );
}

export async function cmdInject(port) {
  const target = await getTargetOrThrow(port, { guardAntigravity: true });
  const { css, js } = loadAssets();
  const res = await cdpEval(target.webSocketDebuggerUrl, buildInjectExpr(css, js));
  console.log(`已注入 [${target.title || target.url}]`, JSON.stringify(res));
  return target.id;
}

export async function cmdRemove(port) {
  const target = await getTargetOrThrow(port);
  const res = await cdpEval(
    target.webSocketDebuggerUrl,
    'window.__agySidebar ? window.__agySidebar.unmount() : { unmounted: false, reason: "未挂载" }'
  );
  console.log('卸载结果:', JSON.stringify(res));
}

export async function cmdInspect(port) {
  let targets;
  try {
    targets = await fetchTargets(port);
  } catch (e) {
    throw new Error(`无法连接本机 CDP 端口 ${port} (${e.message})。请先运行 launch 启动 Antigravity。`);
  }
  const summary = targets.map((t) => ({
    type: t.type,
    title: t.title,
    url: String(t.url || '').split('?')[0],
  }));
  console.log('CDP targets:', JSON.stringify(summary, null, 2));

  const target = pickPageTarget(targets);
  if (!target) {
    throw new Error(`端口 ${port} 上未找到 Antigravity 主窗口页面`);
  }
  const { js } = loadAssets();
  const res = await cdpEval(target.webSocketDebuggerUrl, buildInspectExpr(js));
  console.log('Inspect result:', JSON.stringify(res, null, 2));
}

export async function cmdWatch(port) {
  let lastTargetId = null;
  let debounceTimer = null;
  let stopped = false;

  const tryInject = async (reason) => {
    if (stopped) return;
    try {
      const id = await cmdInject(port);
      lastTargetId = id;
    } catch (e) {
      console.error(`[watch:${reason}] ${e.message}`);
    }
  };

  await tryInject('init');

  const onFsChange = () => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => tryInject('reload'), CLI_CFG.WATCH_DEBOUNCE_MS);
  };

  const wRuntime = fsWatch(RUNTIME_DIR, onFsChange);
  const wStyles = fsWatch(STYLES_DIR, onFsChange);

  const poll = setInterval(async () => {
    if (stopped) return;
    try {
      const targets = await fetchTargets(port);
      assertAntigravityTargets(targets, port);
      const t = pickPageTarget(targets);
      if (t && t.id !== lastTargetId) {
        await tryInject('target-changed');
      } else if (t) {
        const mounted = await cdpEval(t.webSocketDebuggerUrl, 'Boolean(document.getElementById("agy-as-root"))');
        if (!mounted) await tryInject('remount');
      }
    } catch {}
  }, CLI_CFG.WATCH_POLL_MS);

  const cleanup = () => {
    if (stopped) return;
    stopped = true;
    clearTimeout(debounceTimer);
    clearInterval(poll);
    wRuntime.close();
    wStyles.close();
    console.log('\n已退出 watch 监听（侧栏保持挂载，执行 remove 可还原）。');
    process.exit(0);
  };

  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);
  console.log('watch 监听中，修改 src/runtime/*.js 或 src/styles/sidebar.css 会自动热重载（Ctrl+C 退出）...');
}

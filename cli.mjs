#!/usr/bin/env node
/* AGY Sidebar CLI — Entry Point */
import { CLI_CFG } from './src/cli/config.mjs';
import { cmdLaunch, cmdInject, cmdWatch, cmdRemove, cmdInspect } from './src/cli/commands.mjs';

function printHelp() {
  console.log(`AGY Sidebar — Antigravity 增强侧栏 CDP 控制器（无侵入运行时注入）

用法:
  node cli.mjs <command> [options]

命令:
  launch [--port N] [--inject]   通过 open -a 启动带本地调试端口的 Antigravity（不改 .app）
  inject [--port N]              注入增强侧栏（替换 Pinned + Projects 列表区）
  watch  [--port N]              注入并监听 src/runtime 与 src/styles 变动热重载
  remove [--port N]              卸载增强侧栏，瞬间恢复原版界面
  inspect [--port N]             只读探测原生侧栏 DOM 与主题匹配情况
  --help                         显示本帮助

环境变量:
  AGY_CDP_PORT   默认调试端口（默认 ${CLI_CFG.DEFAULT_PORT}）
  AGY_APP_PATH   Antigravity.app 路径（默认 ${CLI_CFG.APP_PATH}）`);
}

function parseArgs(argv) {
  const args = argv.slice(2);
  let cmd = null;
  let port = CLI_CFG.DEFAULT_PORT;
  let autoInject = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--help' || a === '-h' || a === 'help') return { cmd: 'help', port, autoInject };
    if (a === '--port' && args[i + 1]) {
      port = Number(args[++i]);
      if (!Number.isInteger(port) || port <= 0 || port > 65535) {
        throw new Error(`无效端口号: ${args[i]}`);
      }
    } else if (a === '--inject') {
      autoInject = true;
    } else if (!a.startsWith('-') && !cmd) {
      cmd = a;
    }
  }
  return { cmd: cmd || 'help', port, autoInject };
}

async function main() {
  const { cmd, port, autoInject } = parseArgs(process.argv);
  if (cmd === 'help') {
    printHelp();
    return;
  }
  if (cmd === 'launch') await cmdLaunch(port, autoInject);
  else if (cmd === 'inject') await cmdInject(port);
  else if (cmd === 'watch') await cmdWatch(port);
  else if (cmd === 'remove') await cmdRemove(port);
  else if (cmd === 'inspect') await cmdInspect(port);
  else {
    console.error(`未知命令: ${cmd}`);
    printHelp();
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('错误:', err.message || err);
  process.exit(1);
});

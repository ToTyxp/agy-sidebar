#!/usr/bin/env node
/* Build standalone demo/prototype.html directly from live src/runtime + src/styles/sidebar.css */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadAssets } from '../src/cli/bundle.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_FILE = path.join(ROOT, 'demo', 'prototype.html');

const { css, js } = loadAssets();
const safeJson = (s) => JSON.stringify(s).replace(/<\/script/gi, '<\\/script');
const safeJs = js.replace(/<\/script/gi, '<\\/script');

const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>AGY Sidebar Demo — 增强侧栏交互演示</title>
<style>
  :root {
    --font: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Hiragino Sans GB", "Helvetica Neue", sans-serif;
    --mono: ui-monospace, "SF Mono", Menlo, monospace;
    --bg-wall: linear-gradient(135deg, #eceae6 0%, #dde3ee 100%);
    --bg-app: #ffffff;
    --bg-side: #f3f3f5;
    --sidebar-muted: rgba(0, 0, 0, .045);
    --sidebar-secondary: rgba(0, 0, 0, .075);
    --text: rgba(16, 16, 16, .92);
    --text2: rgba(16, 16, 16, .62);
    --text3: rgba(16, 16, 16, .42);
    --sep: rgba(0, 0, 0, .08);
    --fill: rgba(0, 0, 0, .045);
    --fill2: rgba(0, 0, 0, .08);
    --amber: #e08600;
    --ready: #2a9d68;
    --win-shadow: 0 28px 72px rgba(20, 24, 40, .18), 0 0 0 .5px rgba(0, 0, 0, .12);
  }
  :root[data-theme="dark"] {
    --bg-wall: linear-gradient(135deg, #16171b 0%, #1d2029 100%);
    --bg-app: #1c1c1e;
    --bg-side: #252529;
    --sidebar-muted: rgba(255, 255, 255, .06);
    --sidebar-secondary: rgba(255, 255, 255, .1);
    --text: rgba(255, 255, 255, .92);
    --text2: rgba(255, 255, 255, .64);
    --text3: rgba(255, 255, 255, .44);
    --sep: rgba(255, 255, 255, .09);
    --fill: rgba(255, 255, 255, .06);
    --fill2: rgba(255, 255, 255, .1);
    --amber: #ffaa33;
    --ready: #4ade80;
    --win-shadow: 0 28px 72px rgba(0, 0, 0, .55), 0 0 0 .5px rgba(255, 255, 255, .1);
  }
  * { box-sizing: border-box; }
  html, body {
    height: 100%;
    margin: 0;
    font: 14px/20px var(--font);
    color: var(--text);
    background: var(--bg-wall);
    overflow: hidden;
    overscroll-behavior: none;
  }

  /* Antigravity 原生呼吸动画 keyframes */
  @keyframes agentStateDot { 0%, 100% { opacity: .25; } 50% { opacity: 1; } }
  @keyframes agentStateCaret { 0%, 100% { opacity: .25; } 50% { opacity: 1; } }
  @keyframes spin { to { transform: rotate(360deg); } }
  .animate-spin { animation: spin 1.1s linear infinite; }

  .win {
    position: fixed;
    inset: 20px;
    display: flex;
    border-radius: 12px;
    overflow: hidden;
    background: var(--bg-app);
    box-shadow: var(--win-shadow);
  }

  /* 模拟 Antigravity 2.0 左侧栏壳层（顶部/底部原生保留，中间由真实 runtime 接管） */
  aside.bg-sidebar {
    width: 304px;
    flex: none;
    display: flex;
    flex-direction: column;
    background: var(--bg-side);
    border-right: 1px solid var(--sep);
    height: 100%;
    min-height: 0;
  }
  .native-top {
    flex: none;
    padding: 10px 8px 8px;
  }
  .win-bar {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 2px 6px 12px;
    color: var(--text3);
    font-size: 13px;
  }
  .dots { display: flex; gap: 7px; margin-right: auto; }
  .dots i { width: 12px; height: 12px; border-radius: 50%; display: block; }
  .dots i:nth-child(1) { background: #ff5f57; }
  .dots i:nth-child(2) { background: #febc2e; }
  .dots i:nth-child(3) { background: #28c840; }
  .top-btn {
    display: flex;
    align-items: center;
    gap: 9px;
    width: 100%;
    height: 32px;
    padding: 0 10px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--text);
    font: 400 13.5px/20px var(--font);
    text-align: left;
    cursor: pointer;
    transition: background .12s ease;
  }
  .top-btn:hover { background: var(--fill); }
  .top-btn svg { width: 15px; height: 15px; color: var(--text2); flex: none; }
  .top-btn kbd {
    margin-left: auto;
    font: 11px var(--font);
    color: var(--text3);
  }

  .native-slot-wrap {
    position: relative;
    flex: 1 1 0%;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }
  .native-scroll {
    flex: 1 1 0%;
    min-height: 0;
    overflow-y: auto;
    padding: 4px 8px 12px;
  }
  .native-sec {
    padding: 10px 8px 4px;
    font-size: 12px;
    font-weight: 500;
    color: var(--text3);
  }
  .native-proj {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 32px;
    padding: 0 8px;
    margin-top: 4px;
    border-radius: 7px;
    color: var(--text2);
    cursor: pointer;
    font-size: 13.5px;
  }
  .native-proj:hover { background: var(--fill); }
  .native-proj .lbl { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .native-proj .add-btn {
    border: 0;
    background: none;
    color: var(--text3);
    cursor: pointer;
    padding: 2px 6px;
    border-radius: 5px;
    font-size: 14px;
  }
  .native-proj .add-btn:hover { background: var(--fill2); color: var(--text); }
  .native-row {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 32px;
    padding: 0 8px 0 28px;
    border-radius: 8px;
    color: var(--text);
    cursor: pointer;
    font-size: 13.5px;
  }
  .native-row:hover { background: var(--fill); }
  .native-row[aria-selected="true"] { background: var(--fill2); }
  .native-row .lbl { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .native-row .ago { flex: none; font-size: 12px; color: var(--text3); }

  .native-bottom {
    flex: none;
    padding: 6px 8px 8px;
    border-top: .5px solid var(--sep);
  }

  /* 右侧主区 + 演示控制台 */
  main.canvas {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    background: var(--bg-app);
  }
  .chead {
    flex: none;
    height: 44px;
    padding: 0 22px;
    display: flex;
    align-items: center;
    gap: 10px;
    border-bottom: .5px solid var(--sep);
    font-size: 13px;
    color: var(--text2);
  }
  .chead .crumb {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .chead .crumb b { color: var(--text); font-weight: 500; }
  .badge {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 22px;
    padding: 0 8px;
    border-radius: 999px;
    font-size: 11.5px;
    font-weight: 500;
    background: var(--fill);
    color: var(--text2);
  }
  .badge.att { background: color-mix(in srgb, var(--amber) 14%, transparent); color: var(--amber); }
  .badge.rdy { background: color-mix(in srgb, var(--ready) 13%, transparent); color: var(--ready); }

  .cbody {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 24px 32px 28px;
  }
  .cwrap {
    max-width: 700px;
    margin: 0 auto;
  }
  h1.ctitle {
    margin: 0 0 6px;
    font-size: 20px;
    font-weight: 600;
    line-height: 28px;
    letter-spacing: -.015em;
  }
  .csub {
    margin: 0 0 18px;
    font-size: 13px;
    color: var(--text2);
  }
  .panel {
    margin: 14px 0;
    padding: 14px 16px;
    border-radius: 10px;
    border: .5px solid var(--sep);
    background: var(--fill);
  }
  .panel-title {
    margin: 0 0 10px;
    font-size: 11.5px;
    font-weight: 600;
    letter-spacing: .03em;
    color: var(--text3);
  }
  .btn-row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .btn {
    border: .5px solid var(--sep);
    background: var(--bg-app);
    color: var(--text);
    border-radius: 7px;
    padding: 5px 11px;
    font: 450 12.5px/18px var(--font);
    cursor: pointer;
    transition: background .12s ease, border-color .12s ease;
  }
  .btn:hover { background: var(--fill2); }
  .btn.amber { color: var(--amber); border-color: color-mix(in srgb, var(--amber) 35%, transparent); }
  .btn.ready { color: var(--ready); border-color: color-mix(in srgb, var(--ready) 35%, transparent); }

  .log {
    margin-top: 10px;
    padding: 8px 10px;
    border-radius: 7px;
    background: var(--bg-app);
    border: .5px solid var(--sep);
    font: 12px/18px var(--mono);
    color: var(--text2);
  }

  .guide {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
    gap: 10px;
    margin-top: 14px;
  }
  .gcard {
    padding: 12px 14px;
    border-radius: 9px;
    border: .5px solid var(--sep);
    background: var(--bg-app);
  }
  .gcard b {
    display: block;
    margin-bottom: 4px;
    font-size: 13px;
    font-weight: 550;
    color: var(--text);
  }
  .gcard p {
    margin: 0;
    font-size: 12.5px;
    line-height: 1.55;
    color: var(--text2);
  }
  kbd.k {
    display: inline-block;
    min-width: 18px;
    padding: 0 5px;
    border-radius: 4px;
    border: .5px solid var(--sep);
    background: var(--fill);
    font: 11px/18px var(--font);
    color: var(--text);
    text-align: center;
  }

  .chat-foot {
    flex: none;
    padding: 12px 32px 18px;
    border-top: .5px solid var(--sep);
  }
  .chat-box {
    max-width: 700px;
    margin: 0 auto;
    border: .5px solid var(--sep);
    border-radius: 10px;
    padding: 8px 12px;
    background: var(--fill);
  }
  .chat-box textarea {
    width: 100%;
    height: 44px;
    border: 0;
    outline: 0;
    resize: none;
    background: transparent;
    color: var(--text);
    font: 13px/19px var(--font);
  }
  .chat-box textarea::placeholder { color: var(--text3); }

  @media (max-width: 820px) {
    .win { inset: 0; border-radius: 0; }
    aside.bg-sidebar { width: 268px; }
    .cbody, .chat-foot { padding-left: 16px; padding-right: 16px; }
  }
</style>
</head>
<body>
<div class="win">
  <aside class="bg-sidebar" id="native-sidebar" role="navigation">
    <div class="native-top">
      <div class="win-bar">
        <div class="dots"><i></i><i></i><i></i></div>
        <span>Antigravity</span>
      </div>
      <button class="top-btn" type="button" id="btn-new-global">
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="M8 3.2v9.6M3.2 8h9.6"/></svg>
        <span>New Conversation</span><kbd>⌘N</kbd>
      </button>
      <button class="top-btn" type="button">
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="5.5"/><path d="M8 5v3.2l2.1 1.4"/></svg>
        <span>Automations</span>
      </button>
      <button class="top-btn" type="button">
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"><rect x="2.5" y="2.5" width="4.6" height="4.6" rx="1"/><rect x="8.9" y="2.5" width="4.6" height="4.6" rx="1"/><rect x="2.5" y="8.9" width="4.6" height="4.6" rx="1"/><rect x="8.9" y="8.9" width="4.6" height="4.6" rx="1"/></svg>
        <span>Plugins</span>
      </button>
    </div>

    <div class="native-slot-wrap">
      <div class="native-scroll" id="native-scroll"></div>
    </div>

    <div class="native-bottom">
      <button class="top-btn" type="button" id="btn-settings-theme">
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3"><circle cx="8" cy="8" r="2.2"/><path d="M8 2.2v1.5M8 12.3v1.5M2.2 8h1.5M12.3 8h1.5M3.9 3.9l1 1M11.1 11.1l1 1M12.1 3.9l-1 1M4.9 11.1l-1 1" stroke-linecap="round"/></svg>
        <span>Settings</span>
      </button>
    </div>
  </aside>

  <main class="canvas">
    <div class="chead">
      <div class="crumb"><span id="cur-proj">acme-web</span> / <b id="cur-title">并行单测回归</b></div>
      <span class="badge" id="cur-badge">运行中</span>
    </div>

    <div class="cbody">
      <div class="cwrap">
        <h1 class="ctitle" id="hero-title">并行单测回归</h1>
        <p class="csub" id="hero-sub">本页直接运行与桌面注入完全一致的真实 Runtime 与样式，无需后端服务，离线双击即可体验全部交互。</p>

        <div class="panel">
          <div class="panel-title">实时状态模拟（改动同步到原生 DOM，由 MutationObserver 驱动 FLIP 与状态迁移）</div>
          <div class="btn-row">
            <button type="button" class="btn" id="sim-run">+ 新建运行任务</button>
            <button type="button" class="btn amber" id="sim-att">触发「待处理」</button>
            <button type="button" class="btn ready" id="sim-ready">运行完成 → 待验收</button>
            <button type="button" class="btn" id="sim-resolve">解除待处理（8s 停留）</button>
            <button type="button" class="btn" id="sim-native">切回原版对比</button>
            <button type="button" class="btn" id="sim-theme">切换浅色 / 深色</button>
            <button type="button" class="btn" id="sim-reset">重置演示</button>
          </div>
          <div class="log" id="event-log">就绪：悬停项目下的状态微点（✦ / :: / ✓）可在正下方柔和弹出列表，直接点击微点可一步直达最上方一条。</div>
        </div>

        <div class="guide">
          <div class="gcard">
            <b>树枝状态微点轨 + 向下浮层</b>
            <p>活跃会话在项目树内按状态去重，每种图标至多 1 枚（多条附数字）。悬停 280ms 向下弹出浮层列表，点击列表项或直接点图标即跳转并柔和淡出；点顶部行不联动展开下面。</p>
          </div>
          <div class="gcard">
            <b>12h 毛玻璃降噪</b>
            <p>超过 12 小时无活动的会话自动收紧行高并轻度模糊，与清晰锐利的树枝微点轨一眼区隔；点顶栏右上角毛玻璃图标可随时开关。</p>
          </div>
          <div class="gcard">
            <b>待归档夹 📎 &amp; 触控板横扫</b>
            <p>拖拽会话到项目 📎、按 <kbd class="k">H</kbd> 或左滑即可放进夹子；悬停 📎 右侧弹出浮层预览。主区为空且超 3 天无活动的项目自动收入底部「搁置中」。</p>
          </div>
          <div class="gcard">
            <b>快捷键与右键菜单</b>
            <p><kbd class="k">⌘⇧K</kbd> 展开筛选，<kbd class="k">↑</kbd><kbd class="k">↓</kbd> 导航，<kbd class="k">Space</kbd> 切入待处理/标为已阅，<kbd class="k">P</kbd> 置顶，<kbd class="k">E</kbd> 隐藏归档，<kbd class="k">Esc</kbd> 逐层关闭。右键支持完整菜单。</p>
          </div>
        </div>
      </div>
    </div>

    <div class="chat-foot">
      <div class="chat-box">
        <textarea id="chat-input" placeholder="模拟主聊天输入框（聚焦此处输入 h / e / p / 空格，绝不误触侧栏单键快捷键）"></textarea>
      </div>
    </div>
  </main>
</div>

<script>
${safeJs}
</script>
<script>
(() => {
  const CSS_TEXT = ${safeJson(css)};
  const nativeScroll = document.getElementById('native-scroll');
  const eventLog = document.getElementById('event-log');
  const curProj = document.getElementById('cur-proj');
  const curTitle = document.getElementById('cur-title');
  const curBadge = document.getElementById('cur-badge');
  const heroTitle = document.getElementById('hero-title');

  const INITIAL_DATA = () => ({
    selectedId: 'conv-run-1',
    nextSeq: 1,
    projects: [
      {
        id: 'proj-web',
        name: 'acme-web',
        convs: [
          { id: 'conv-att-1', t: 'OAuth PKCE 回调确认', s: 'attention', hint: '等待你确认重定向白名单方案', ago: 'now' },
          { id: 'conv-run-1', t: '并行单测回归', s: 'running', ago: 'now' },
          { id: 'conv-run-2', t: '构建生产包 (vite build)', s: 'running', bg: true, ago: '1m' },
          { id: 'conv-rdy-1', t: '深色主题对比度修复', s: 'ready', ago: '4m' },
          { id: 'conv-idle-1', t: '前端维护指南', s: 'idle', ago: '18m' },
          { id: 'conv-cold-1', t: '移除旧版 Polyfill 兼容层', s: 'idle', ago: '2d' },
        ],
      },
      {
        id: 'proj-cli',
        name: 'devtools-cli',
        convs: [
          { id: 'conv-run-3', t: '插件打包流水线优化', s: 'running', ago: 'now' },
          { id: 'conv-idle-2', t: '补充 CLI 参数校验与报错文案', s: 'idle', ago: '2h' },
          { id: 'conv-cold-2', t: '命令行帮助页排版整理', s: 'idle', ago: '18h' },
        ],
      },
      {
        id: 'proj-api',
        name: 'cloud-api',
        convs: [
          { id: 'conv-idle-3', t: '限流中间件压测报告', s: 'idle', ago: '5h' },
          { id: 'conv-cold-3', t: 'Webhook 签名验签重构', s: 'idle', ago: '3d' },
        ],
      },
      {
        id: 'proj-docs',
        name: 'docs-site',
        convs: [
          { id: 'conv-cold-4', t: 'API 文档侧栏目录结构', s: 'idle', ago: '5d' },
        ],
      },
    ],
  });

  let model = INITIAL_DATA();

  const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  const statusLabel = { attention: '待处理', running: '运行中', ready: '待验收', idle: '空闲' };

  function findConv(id) {
    for (const p of model.projects) {
      const c = p.convs.find((x) => x.id === id);
      if (c) return { p, c };
    }
    return null;
  }

  function updateCanvas() {
    const found = findConv(model.selectedId);
    if (!found) return;
    curProj.textContent = found.p.name;
    curTitle.textContent = found.c.t;
    heroTitle.textContent = found.c.t;
    curBadge.textContent = found.c.bg ? '后台任务运行中' : (statusLabel[found.c.s] || '空闲');
    curBadge.className = 'badge' + (found.c.s === 'attention' ? ' att' : (found.c.s === 'ready' ? ' rdy' : ''));
  }

  function renderNativeDom() {
    let html = '<div class="native-sec"><span>Projects</span></div>';
    for (const p of model.projects) {
      html +=
        '<div class="native-proj" role="treeitem" data-project-id="' + esc(p.id) + '">' +
        '<svg data-icon="folder" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M2 4.5c0-.6.4-1 1-1h3.2l1.3 1.4H13c.6 0 1 .4 1 1v5.8c0 .6-.4 1-1 1H3c-.6 0-1-.4-1-1V4.5Z"/></svg>' +
        '<span class="lbl">' + esc(p.name) + '</span>' +
        '<button class="add-btn" type="button" aria-label="New Conversation in ' + esc(p.name) + '">+</button>' +
        '</div>';
      for (const c of p.convs) {
        const sel = c.id === model.selectedId ? ' aria-selected="true"' : ' aria-selected="false"';
        const st = c.s !== 'idle' ? ' data-status="' + esc(c.s) + '"' : '';
        const bg = c.bg ? ' data-bg="true"' : '';
        const hint = c.hint ? ' data-hint="' + esc(c.hint) + '"' : '';
        html +=
          '<div class="native-row" role="button" data-conversation-id="' + esc(c.id) + '"' + sel + st + bg + hint + '>' +
          '<span class="lbl">' + esc(c.t) + '</span>' +
          '<span class="ago">' + esc(c.ago) + '</span>' +
          '</div>';
      }
    }
    nativeScroll.innerHTML = html;
    updateCanvas();
  }

  function log(msg) {
    eventLog.textContent = msg;
  }

  nativeScroll.addEventListener('click', (e) => {
    const addBtn = e.target.closest('.add-btn');
    if (addBtn) {
      const projEl = addBtn.closest('[data-project-id]');
      const p = model.projects.find((x) => x.id === projEl?.dataset.projectId);
      if (p) {
        const n = model.nextSeq++;
        const id = 'conv-new-' + n;
        p.convs.unshift({ id, t: '新建对话 #' + n, s: 'idle', ago: 'now' });
        model.selectedId = id;
        renderNativeDom();
        log('在 ' + p.name + ' 中新建对话：新建对话 #' + n);
      }
      return;
    }
    const row = e.target.closest('.native-row[data-conversation-id]');
    if (!row) return;
    model.selectedId = row.dataset.conversationId;
    renderNativeDom();
    const found = findConv(model.selectedId);
    if (found) log('已切换对话：' + found.p.name + ' / ' + found.c.t);
  });

  document.getElementById('btn-new-global').onclick = () => {
    const p = model.projects[0];
    const n = model.nextSeq++;
    const id = 'conv-new-' + n;
    p.convs.unshift({ id, t: '新建对话 #' + n, s: 'idle', ago: 'now' });
    model.selectedId = id;
    renderNativeDom();
    log('新建对话：' + p.name + ' / 新建对话 #' + n);
  };

  document.getElementById('sim-run').onclick = () => {
    const p = model.projects[0];
    const n = model.nextSeq++;
    const id = 'conv-sim-run-' + n;
    p.convs.unshift({ id, t: '并发任务 #' + n + '（验证微点计数 +1）', s: 'running', ago: 'now' });
    renderNativeDom();
    log('已在 acme-web 新增运行中任务，悬停 :: 数字微点查看向下浮层列表');
  };

  document.getElementById('sim-att').onclick = () => {
    const p = model.projects[1];
    const target = p.convs.find((c) => c.s !== 'attention');
    if (!target) return;
    target.s = 'attention';
    target.hint = '等待你审批命令执行';
    target.ago = 'now';
    renderNativeDom();
    log('已将「' + target.t + '」切为待处理（顶部出现 ✦，devtools-cli 树枝同步出现琥珀微点）');
  };

  document.getElementById('sim-ready').onclick = () => {
    for (const p of model.projects) {
      const run = p.convs.find((c) => c.s === 'running');
      if (run) {
        run.s = 'idle'; // scrapeGeneric 检测到 prevRunning -> idle 自动升级为 ready
        run.bg = false;
        run.ago = 'now';
        renderNativeDom();
        log('「' + run.t + '」运行完成 → 自动进入待验收（聚焦期间保留，离开 10s 后移出）');
        return;
      }
    }
    log('当前没有运行中任务，可先点「+ 新建运行任务」');
  };

  document.getElementById('sim-resolve').onclick = () => {
    for (const p of model.projects) {
      const att = p.convs.find((c) => c.s === 'attention');
      if (att) {
        att.s = 'running';
        att.hint = '';
        renderNativeDom();
        log('「' + att.t + '」已解除待处理：先在「待处理」原地停留 8 秒防误点，随后平滑滑入「运行中」');
        return;
      }
    }
    log('当前没有待处理任务，可先点「触发『待处理』」');
  };

  document.getElementById('sim-native').onclick = () => {
    window.__agySidebar?.toggleNative();
  };

  const toggleTheme = () => {
    const cur = document.documentElement.dataset.theme;
    document.documentElement.dataset.theme = cur === 'dark' ? 'light' : 'dark';
    window.__agySidebar?.mount(CSS_TEXT);
    log('已切换为' + (document.documentElement.dataset.theme === 'dark' ? '深色' : '浅色') + '主题');
  };
  document.getElementById('sim-theme').onclick = toggleTheme;
  document.getElementById('btn-settings-theme').onclick = toggleTheme;

  document.getElementById('sim-reset').onclick = () => {
    try { localStorage.removeItem('agy-as-state-v1'); } catch {}
    model = INITIAL_DATA();
    renderNativeDom();
    window.__agySidebar?.mount(CSS_TEXT);
    log('已重置全部演示数据与本地偏好');
  };

  renderNativeDom();
  window.__agySidebar.mount(CSS_TEXT);
})();
</script>
</body>
</html>
`;

fs.writeFileSync(OUT_FILE, html, 'utf8');
console.log(`Generated ${path.relative(ROOT, OUT_FILE)} (${(Buffer.byteLength(html) / 1024).toFixed(1)} KB)`);

import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

import { CFG, DAY, parseAgoMinutes, fmtAgo, parseCssColor, esc } from '../src/runtime/config.js';
import { createStateStore } from '../src/runtime/state.js';
import { GROUPS } from '../src/runtime/render.js';
import { serializeElectronMenu } from '../src/runtime/overlays.js';
import { bundleRuntime, loadAssets } from '../src/cli/bundle.mjs';
import { pickPageTarget } from '../src/cli/cdp.mjs';
import { assertAntigravityTargets } from '../src/cli/guard.mjs';

test('config utilities parse time, colors and escape HTML', () => {
  assert.equal(parseAgoMinutes('now'), 0);
  assert.equal(parseAgoMinutes('15m'), 15);
  assert.equal(parseAgoMinutes('2h'), 120);
  assert.equal(parseAgoMinutes('3d'), 3 * DAY);
  assert.equal(parseAgoMinutes('invalid'), null);

  assert.equal(fmtAgo(0), 'now');
  assert.equal(fmtAgo(42), '42m');
  assert.equal(fmtAgo(180), '3h');
  assert.equal(fmtAgo(2 * DAY), '2d');

  assert.deepEqual(parseCssColor('rgba(240, 240, 245, 0.9)'), { r: 240, g: 240, b: 245, a: 0.9 });
  assert.equal(parseCssColor('transparent'), null);
  assert.equal(esc('<a "x">&'), '&lt;a &quot;x&quot;&gt;&amp;');
});

test('state store deterministic selectors: main, clip, hot, auto-park, auto-archive, undo', () => {
  const mem = new Map();
  const storage = {
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => mem.set(k, v),
  };

  const live = {
    projects: [
      { id: 'p1', name: 'acme-web' },
      { id: 'p2', name: 'old-repo' },
    ],
    convs: [
      { id: 'c1', p: 'p1', t: 'Auth Fix', s: 'running', ago: 2 },
      { id: 'c2', p: 'p1', t: 'Old Idle', s: 'idle', ago: 20 * 60 },
      { id: 'c3', p: 'p2', t: 'Ancient Task', s: 'idle', ago: 10 * DAY },
    ],
  };

  const store = createStateStore(() => live, storage);
  const { S } = store;

  // 默认全部未夹入的存活会话都在主区（不错误隐藏 idle）
  assert.equal(store.inMain(live.convs[0]), true);
  assert.equal(store.inMain(live.convs[1]), true);
  assert.equal(store.isHot(live.convs[0]), true);
  assert.equal(store.isHot(live.convs[1]), false); // 20h > 12h

  // 放进夹子后：普通会话离开主区；急件即使标记 clipped 也强制留在主区
  const before = store.snapshot();
  S.clip.c1 = { clipped: true };
  S.clip.c2 = { clipped: true };
  S.clip.c3 = { clipped: true };
  assert.equal(store.inMain(live.convs[0]), true);
  assert.equal(store.inClip(live.convs[1]), true);

  // p2 主区为空且超过 STALE_DAYS (3d) → 自动搁置
  assert.equal(store.isAutoParked(live.projects[1]), true);
  assert.equal(store.isProjParked(live.projects[1]), true);
  // 搁置中的项目内会话不会触发自动归档
  assert.equal(store.shouldAutoArchive(live.convs[2]), false);

  // 唤醒 p2 后，超过 CLIP_AUTO_ARCHIVE_DAYS (7d) 的会话满足自动归档（排除 wokeAt 保护窗口时）
  S.park.p2 = { parked: false, keep: true };
  assert.equal(store.isProjParked(live.projects[1]), false);
  assert.equal(store.shouldAutoArchive(live.convs[2]), true);

  // 搜索过滤按标题与项目名匹配
  S.q = 'acme';
  assert.equal(store.matchFilter(live.convs[0]), true);
  assert.equal(store.matchFilter(live.convs[2]), false);

  // 快照回滚恢复状态
  store.restore(before);
  assert.equal(store.inClip(live.convs[1]), false);
  assert.equal(store.isProjParked(live.projects[1]), false);

  // 持久化不保存临时搜索词
  S.q = 'temp-query';
  store.saveState();
  const saved = JSON.parse(storage.getItem(CFG.STORE_KEY));
  assert.equal(saved.q, undefined);
});

test('runtime bundler produces valid zero-ESM IIFE and mounts global API', () => {
  const { css, js } = loadAssets();
  assert.ok(css.includes('#agy-as-root'));
  assert.ok(!/^\s*(import|export)\b/m.test(js), 'bundled runtime must not contain ESM import/export statements');

  // 语法校验
  const script = new vm.Script(js, { filename: 'agy-sidebar.bundle.js' });

  // 在隔离沙箱中执行并验证 window.__agySidebar 导出
  const sandbox = {
    window: {},
    document: {},
    localStorage: { getItem: () => null, setItem: () => {} },
    console,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
  };
  sandbox.globalThis = sandbox;
  script.runInNewContext(sandbox);

  assert.equal(typeof sandbox.window.__agySidebar?.mount, 'function');
  assert.equal(typeof sandbox.window.__agySidebar?.unmount, 'function');
  assert.equal(typeof sandbox.window.__agySidebar?.inspect, 'function');
  assert.equal(typeof sandbox.window.__agySidebar?.toggleNative, 'function');
});

test('CDP target selection skips splash data: URLs and guards against Codex/ChatGPT', () => {
  const targets = [
    { type: 'page', title: 'data:text/html,...', url: 'data:text/html;charset=utf-8,splash', webSocketDebuggerUrl: 'ws://1/splash' },
    { type: 'iframe', title: 'plugin', url: 'plugin://swarm', webSocketDebuggerUrl: 'ws://1/iframe' },
    { type: 'page', title: 'Workspace - Antigravity', url: 'https://127.0.0.1:61709/c/abc', webSocketDebuggerUrl: 'ws://1/main' },
  ];
  const picked = pickPageTarget(targets);
  assert.equal(picked?.webSocketDebuggerUrl, 'ws://1/main');
  assert.doesNotThrow(() => assertAntigravityTargets(targets, 9333));

  assert.throws(
    () => assertAntigravityTargets([{ type: 'page', title: 'Codex', url: 'https://chatgpt.com/codex' }], 9222),
    /已拒绝注入/
  );
});

test('Electron native menu serializer & stage group hold rules', () => {
  assert.equal(CFG.ATTENTION_HOLD_MS, 8000);
  assert.equal(CFG.READY_BLUR_DISMISS_MS, 10000);

  // 待处理 8 秒停留期间不重复出现在「运行中」或「待验收」
  const heldRunning = { id: 'c1', s: 'running', holdAtt: true };
  const dummyStore = { isClipped: () => false };
  assert.equal(GROUPS[0].pred(heldRunning, dummyStore), true);
  assert.equal(GROUPS[1].pred(heldRunning, dummyStore), false);
  assert.equal(GROUPS[2].pred(heldRunning, dummyStore), false);
  const cbMap = new Map();
  let called = '';
  const serialized = serializeElectronMenu(
    [
      '-',
      { id: 'rename', label: '重命名', onClick: () => { called = 'rename'; } },
      '-',
      '-',
      {
        id: 'copy',
        label: '复制',
        submenu: [
          { id: 'copy-name', label: '复制会话名', onClick: () => { called = 'copy-name'; } },
        ],
      },
      { id: 'clip', label: '放进夹子', kbd: 'H', onClick: () => { called = 'clip'; } },
      '-',
    ],
    cbMap
  );
  // 首尾与连续分隔线自动折叠
  assert.equal(serialized.length, 4);
  assert.equal(serialized[0].label, '重命名');
  assert.equal(serialized[1].type, 'separator');
  assert.equal(serialized[2].type, 'submenu');
  assert.equal(serialized[2].submenu[0].label, '复制会话名');
  assert.equal(serialized[3].label, '放进夹子  (H)');
  cbMap.get('copy-name')();
  assert.equal(called, 'copy-name');
});

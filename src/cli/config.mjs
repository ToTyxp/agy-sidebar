/* AGY Sidebar CLI — Top-level Configuration (Single Source of Truth) */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = join(HERE, '..', '..');
export const RUNTIME_DIR = join(ROOT_DIR, 'src', 'runtime');
export const STYLES_DIR = join(ROOT_DIR, 'src', 'styles');

/** 运行时模块拓扑组装顺序（确定性，零第三方打包器） */
export const RUNTIME_MODULES = [
  'config.js',
  'icons.js',
  'adapter.js',
  'state.js',
  'render.js',
  'swipe.js',
  'drag.js',
  'overlays.js',
  'index.js',
];

export const STYLE_FILE = join(STYLES_DIR, 'sidebar.css');

export const CLI_CFG = {
  HOST: '127.0.0.1',
  DEFAULT_PORT: Number(process.env.AGY_CDP_PORT) || 9333,
  APP_PATH: process.env.AGY_APP_PATH || '/Applications/Antigravity.app',
  NON_AGY_TARGET_RE: /(?:chatgpt\.com|openai\.com|\/codex\b)/i,
  WATCH_POLL_MS: 2500,
  WATCH_DEBOUNCE_MS: 180,
  LAUNCH_TIMEOUT_MS: 20000,
  LAUNCH_POLL_MS: 400,
  CDP_TIMEOUT_MS: 8000,
};

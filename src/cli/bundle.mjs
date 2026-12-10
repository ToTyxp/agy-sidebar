/* AGY Sidebar CLI — Deterministic Zero-dep Runtime Bundler */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { RUNTIME_DIR, RUNTIME_MODULES, STYLE_FILE } from './config.mjs';

/**
 * 将 src/runtime/*.js 标准 ES 模块按显式拓扑顺序拼装为单 IIFE，
 * 供 CDP Runtime.evaluate 直接执行，无需任何构建工具或外部依赖。
 */
export function stripModuleSyntax(source) {
  return source
    .replace(/^import\s+[\s\S]*?\s+from\s+['"][^'"]+['"];?\s*$/gm, '')
    .replace(/^export\s+(?=(?:const|let|var|function|class)\b)/gm, '')
    .replace(/^export\s*\{[\s\S]*?\};?\s*$/gm, '');
}

export function bundleRuntime(runtimeDir = RUNTIME_DIR, modules = RUNTIME_MODULES) {
  const parts = modules.map((name) => {
    const raw = readFileSync(join(runtimeDir, name), 'utf8');
    return `/* --- module: ${name} --- */\n${stripModuleSyntax(raw).trim()}`;
  });
  return `(function () {\n  'use strict';\n\n${parts.join('\n\n')}\n})();\n`;
}

export function loadAssets() {
  return {
    css: readFileSync(STYLE_FILE, 'utf8'),
    js: bundleRuntime(),
  };
}

export function buildInjectExpr(css, js) {
  return `(() => { ${js}\n; return window.__agySidebar.mount(${JSON.stringify(css)}); })()`;
}

export function buildInspectExpr(js) {
  return `(() => { ${js}\n; return window.__agySidebar.inspect(); })()`;
}

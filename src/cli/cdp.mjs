/* AGY Sidebar CLI — Zero-dependency CDP Client */
import { CLI_CFG } from './config.mjs';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function fetchTargets(port, host = CLI_CFG.HOST) {
  const url = `http://${host}:${port}/json/list`;
  const res = await fetch(url, { signal: AbortSignal.timeout(2500) });
  if (!res.ok) throw new Error(`HTTP ${res.status} (${url})`);
  return res.json();
}

export function pickPageTarget(targets) {
  const pages = targets.filter((t) => {
    const url = String(t.url || '');
    return (
      t.type === 'page' &&
      t.webSocketDebuggerUrl &&
      !url.startsWith('devtools://') &&
      !url.startsWith('data:') &&
      url !== 'about:blank'
    );
  });
  if (!pages.length) return null;
  const preferred = pages.find((t) =>
    /antigravity|workbench|index\.html|https?:\/\/127\.0\.0\.1:/i.test(`${t.title} ${t.url}`)
  );
  return preferred || pages[0];
}

export function cdpEval(wsUrl, expression, timeoutMs = CLI_CFG.CDP_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { ws.close(); } catch {}
      reject(new Error('CDP 执行超时'));
    }, timeoutMs);

    const finish = (err, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { ws.close(); } catch {}
      if (err) reject(err);
      else resolve(val);
    };

    ws.addEventListener('open', () => {
      ws.send(JSON.stringify({
        id: 1,
        method: 'Runtime.evaluate',
        params: {
          expression,
          returnByValue: true,
          awaitPromise: true,
        },
      }));
    });

    ws.addEventListener('message', (ev) => {
      try {
        const msg = JSON.parse(String(ev.data));
        if (msg.id !== 1) return;
        if (msg.error) return finish(new Error(msg.error.message || 'CDP error'));
        const res = msg.result;
        if (res && res.exceptionDetails) {
          const desc = res.exceptionDetails.exception?.description || res.exceptionDetails.text || '页面执行异常';
          return finish(new Error(desc));
        }
        finish(null, res?.result?.value);
      } catch (e) {
        finish(e);
      }
    });

    ws.addEventListener('error', (ev) => {
      finish(new Error(ev?.message || 'WebSocket 连接失败'));
    });
  });
}

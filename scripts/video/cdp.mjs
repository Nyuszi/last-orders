// A tiny Chrome DevTools Protocol client: launches a private headless Chrome (its own temporary
// profile, never the user's) and talks to it over Node's built-in WebSocket. No npm packages.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';

export async function launch({ port = 9333, headless = true } = {}) {
  const profile = mkdtempSync(join(tmpdir(), 'lo-video-'));
  const args = [
    `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
    '--autoplay-policy=no-user-gesture-required', '--hide-scrollbars', '--mute-audio',
    ...(headless ? ['--headless=new'] : []), 'about:blank',
  ];
  const proc = spawn(CHROME, args, { stdio: 'ignore' });
  let targets;
  for (let i = 0; i < 50; i++) {
    try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if (targets.length) break; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  const page = targets.find((t) => t.type === 'page');
  const client = await connect(page.webSocketDebuggerUrl);
  client.close = async () => { try { proc.kill(); } catch { /* gone */ } await new Promise((r) => setTimeout(r, 500)); try { rmSync(profile, { recursive: true, force: true }); } catch { /* locked */ } };
  return client;
}

function connect(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    let id = 0;
    const pending = new Map();
    const listeners = new Map();
    ws.onmessage = (m) => {
      const msg = JSON.parse(m.data);
      if (msg.id && pending.has(msg.id)) {
        const { ok, ko } = pending.get(msg.id);
        pending.delete(msg.id);
        msg.error ? ko(new Error(`${msg.error.message} ${msg.error.data ?? ''}`)) : ok(msg.result);
      } else if (msg.method) for (const f of listeners.get(msg.method) ?? []) f(msg.params);
    };
    ws.onerror = reject;
    ws.onopen = () => resolve({
      send: (method, params = {}) => new Promise((ok, ko) => { const i = ++id; pending.set(i, { ok, ko }); ws.send(JSON.stringify({ id: i, method, params })); }),
      on: (method, f) => { if (!listeners.has(method)) listeners.set(method, []); listeners.get(method).push(f); },
      off: (method) => listeners.delete(method),
      eval: async function (expr) {
        const r = await this.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
        return r.result.value;
      },
    });
  });
}

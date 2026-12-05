// Records the demo video's gameplay clips from the local dev server (npm run dev) in a private
// headless Chrome: phone-sized screencast frames, named timing marks, and the game's own sound
// effects (its Web Audio output, recorded in the page). The pours are real ones found by
// find-shots.ts and played through the dev-only autopilot (window.__lastOrders.pour).
// Usage: node scripts/video/capture.mjs [clip ...]     Output: scripts/video/out/<clip>/
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { launch } from './cdp.mjs';

const BASE = 'http://localhost:5173/';
const OUT = new URL('./out/', import.meta.url);
// The phone: 540 × 960 CSS pixels at 2× = a 1080 × 1920 frame.
const VIEW = { width: 540, height: 960, deviceScaleFactor: 2, mobile: true };

// Highlight night, 5 Dec 2026 ("Pete's Clock"): bank + cheat exposed + combo, perfect, perfect (won).
const HIGHLIGHT = [[-1.2915436464758039, 0.55], [-2.5656340004316642, 0.225], [-2.478367537831948, 0.525]];
const HAT = [-2.4085543677521746, 0.875];
const LANGS = ['en', 'es', 'fr', 'de', 'hu', 'ru', 'ja', 'ko', 'zh', 'hi', 'pt', 'tr', 'en'];

// Each clip: the night, the language, and what to do on the page once recording runs. Page code
// can call mark('name') to note a moment for the edit.
const CLIPS = {
  highlight: { date: '2026-12-05', page: `
    const lo = window.__lastOrders;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const settle = async () => { while (lo.status() === 'rolling') await wait(50); };
    await wait(1200);
    let i = 0;
    for (const [a, p] of ${JSON.stringify(HIGHLIGHT)}) {
      i++; mark('aim' + i);
      await lo.pour(a, p); mark('fire' + i);
      await settle(); mark('stop' + i);
      if (lo.status() !== 'aiming') break;
      await wait(2600);
    }
    // Last call, the group photo, then the result card.
    while (document.getElementById('result').hidden) await wait(50);
    mark('card');
    lo.boardLoading();
    await wait(1300);
    const score = parseInt(document.getElementById('r-score').textContent, 10) || 400;
    // Sample scoreboard rows (the dev server has no Reddit board).
    lo.board({ total: 48, place: 2, better: 97, best: score, top: [
      { place: 1, name: 'dusty_spurs', score: score + 30 }, { place: 2, name: 'you', score, me: true }, { place: 3, name: 'tumbleweed_tess', score: score - 35 } ], around: [] });
    mark('board');
    await wait(5000);
  ` },
  howto: { date: '2026-12-04', page: `
    // The first-visit demo: the hand turns the aim, pulls the tap and lets go (twice).
    await new Promise((r) => setTimeout(r, 9000));
  ` },
  hat: { date: '2026-12-05', page: `
    const lo = window.__lastOrders;
    await new Promise((r) => setTimeout(r, 800));
    mark('aim'); await lo.pour(${HAT[0]}, ${HAT[1]}); mark('fire');
    await new Promise((r) => setTimeout(r, 4500));
  ` },
  langs: { date: '2026-12-05', page: `
    await new Promise((r) => setTimeout(r, 900));
    document.getElementById('menu-btn').click();
    await new Promise((r) => setTimeout(r, 700));
    const sel = document.getElementById('lang-select');
    for (const l of ${JSON.stringify(LANGS)}) {
      sel.value = l; sel.dispatchEvent(new Event('change')); mark('lang-' + l);
      await new Promise((r) => setTimeout(r, 520));
    }
  ` },
};

// Before the game's code runs: sound effects on, music off (the edit lays one track over all the
// clips), and the game's Web Audio output sent into a recorder instead of the speakers.
const BOOT = (lang) => `
  localStorage.setItem('lo-sound-on', JSON.stringify({ music: false, sfx: true, vib: false }));
  localStorage.setItem('lo-lang', ${JSON.stringify(lang)});
  window.__marks = [];
  window.mark = (name) => window.__marks.push({ name, t: Date.now() });
  const Orig = window.AudioContext;
  window.AudioContext = class extends Orig {
    constructor(...a) {
      super(...a);
      const dest = super.createMediaStreamDestination();
      Object.defineProperty(this, 'destination', { get: () => dest });
      window.__sfxDest = dest;
    }
  };`;

async function record(name) {
  const clip = CLIPS[name];
  const dir = new URL(`${name}/`, OUT);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const c = await launch({ port: 9333 + Object.keys(CLIPS).indexOf(name) });
  await c.send('Page.enable');
  await c.send('Runtime.enable');
  await c.send('Emulation.setDeviceMetricsOverride', VIEW);
  await c.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await c.send('Page.addScriptToEvaluateOnNewDocument', { source: BOOT(clip.lang ?? 'en') });
  await c.send('Page.navigate', { url: `${BASE}?date=${clip.date}` });
  // Tonight's night arrives a moment after the page (the practice night shows first).
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 200));
    if (await c.eval(`window.__lastOrders?.sim().level.id === 'daily-${clip.date}'`)) break;
  }
  await new Promise((r) => setTimeout(r, 400));
  // A key press is the gesture that lets the game start its sound.
  for (const type of ['keyDown', 'keyUp']) await c.send('Input.dispatchKeyEvent', { type, key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16 });
  await c.eval(`(async () => {
    for (let i = 0; i < 40 && !window.__sfxDest; i++) await new Promise((r) => setTimeout(r, 50));
    if (!window.__sfxDest) return 'no audio';
    window.__chunks = [];
    window.__rec = new MediaRecorder(window.__sfxDest.stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 160000 });
    window.__rec.ondataavailable = (e) => window.__chunks.push(e.data);
    window.__rec.start(250);
    window.__recStart = Date.now();
    return 'ok';
  })()`).then((r) => console.log(name, 'audio:', r));

  const frames = [];
  const writes = [];
  c.on('Page.screencastFrame', (p) => {
    const n = frames.length;
    frames.push({ n, t: Math.round(p.metadata.timestamp * 1000) });
    writes.push(new Promise((ok) => { writeFileSync(new URL(`${String(n).padStart(5, '0')}.jpg`, dir), Buffer.from(p.data, 'base64')); ok(); }));
    void c.send('Page.screencastFrameAck', { sessionId: p.sessionId });
  });
  await c.send('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: 1080, maxHeight: 1920, everyNthFrame: 1 });
  const start = await c.eval('Date.now()');
  await c.eval(`(async () => { ${clip.page} })()`);
  await new Promise((r) => setTimeout(r, 300));
  await c.send('Page.stopScreencast');
  const marks = await c.eval('window.__marks');
  const audio = await c.eval(`(async () => {
    if (!window.__rec) return null;
    await new Promise((r) => { window.__rec.onstop = r; window.__rec.stop(); });
    const b = new Blob(window.__chunks, { type: 'audio/webm' });
    const s = await new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); });
    return { start: window.__recStart, data: s.split(',')[1] };
  })()`);
  await Promise.all(writes);
  if (audio) writeFileSync(new URL('sfx.webm', dir), Buffer.from(audio.data, 'base64'));
  // Times in ms from the start of recording.
  const manifest = {
    name, date: clip.date, size: [1080, 1920],
    frames: frames.map((f) => ({ n: f.n, t: f.t - start })),
    marks: Object.fromEntries(marks.map((m) => [m.name, m.t - start])),
    sfxStart: audio ? audio.start - start : null,
  };
  writeFileSync(new URL('clip.json', dir), JSON.stringify(manifest));
  const dur = (frames.at(-1).t - frames[0].t) / 1000;
  console.log(`${name}: ${frames.length} frames, ${dur.toFixed(1)} s, ${(frames.length / dur).toFixed(0)} fps, marks ${Object.keys(manifest.marks).join(' ')}`);
  await c.close();
}

const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(CLIPS);
for (const n of names) await record(n);

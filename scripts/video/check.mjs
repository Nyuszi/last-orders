// Checks the rendered video: size, length, frame timing (gaps = dropped frames), and saves a few
// frames from the file itself to scripts/video/out/check/<s>.png.
// Usage: node scripts/video/check.mjs [file under submission/] [seconds ...]
import { mkdirSync, writeFileSync } from 'node:fs';
import { launch } from './cdp.mjs';

const [file = 'last-orders-demo.mp4', ...times] = process.argv.slice(2);
const c = await launch({ port: 9395 });
await c.send('Page.enable');
await c.send('Emulation.setDeviceMetricsOverride', { width: 540, height: 960, deviceScaleFactor: 2, mobile: false });
await c.send('Page.navigate', { url: 'http://localhost:5173/scripts/video/compose.html?still=0' });
await new Promise((r) => setTimeout(r, 1500));
const info = await c.eval(`(async () => {
  document.body.innerHTML = '<video id="m" muted playsinline style="width:540px;height:960px;display:block"></video>';
  const v = document.getElementById('m');
  v.src = '/submission/${file}?' + Date.now();
  await new Promise((r) => v.onloadeddata = r);
  // Frame timing: play it through and note every frame's media time.
  const times = [];
  await new Promise((done) => {
    const cb = (_, m) => { times.push(m.mediaTime); if (!v.ended) v.requestVideoFrameCallback(cb); };
    v.requestVideoFrameCallback(cb);
    v.onended = done;
    v.play();
  });
  const gaps = times.slice(1).map((t, i) => t - times[i]);
  return { w: v.videoWidth, h: v.videoHeight, duration: v.duration, frames: times.length,
    avgGapMs: 1000 * gaps.reduce((a, b) => a + b, 0) / gaps.length, longGaps: gaps.map((g, i) => [times[i], g]).filter(([, g]) => g > 0.05).map(([t, g]) => t.toFixed(2) + 's+' + Math.round(g * 1000) + 'ms').join(' '), maxGapMs: 1000 * Math.max(...gaps) };
})()`);
console.log(JSON.stringify(info));
const dir = new URL('./out/check/', import.meta.url);
mkdirSync(dir, { recursive: true });
for (const s of times) {
  await c.eval(`(async () => { const v = document.getElementById('m'); v.pause(); v.currentTime = ${s}; await new Promise((r) => v.onseeked = r); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); })()`);
  const shot = await c.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(new URL(`${s}.png`, dir), Buffer.from(shot.data, 'base64'));
}
await c.close();

// Renders the demo video with compose.html in a private headless Chrome.
//   node scripts/video/render.mjs                 -> submission/last-orders-demo.mp4
//   node scripts/video/render.mjs --stills 0 2 5  -> scripts/video/out/stills/<s>.png (frame checks)
// Needs the dev server (npm run dev) and the clips from capture.mjs.
import { createServer } from 'node:http';
import { mkdirSync, writeFileSync } from 'node:fs';
import { launch } from './cdp.mjs';

const PAGE = 'http://localhost:5173/scripts/video/compose.html';
const args = process.argv.slice(2);
const sub = args.find((a) => a.startsWith('--sub='))?.slice(6);
const vbr = args.find((a) => a.startsWith('--vbr='))?.slice(6);
const name = args.find((a) => a.startsWith('--name='))?.slice(7) ?? 'last-orders-demo';
const query = (sub ? `&sub=${encodeURIComponent(sub)}` : '') + (vbr ? `&vbr=${vbr}` : '');

const c = await launch({ port: 9390 });
await c.send('Page.enable');
await c.send('Emulation.setDeviceMetricsOverride', { width: 540, height: 960, deviceScaleFactor: 2, mobile: false });
const waitTitle = async (prefix, ms) => {
  for (let i = 0; i < ms / 250; i++) {
    const t = await c.eval('document.title').catch(() => '');
    if (t.startsWith(prefix)) return t;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`timed out waiting for "${prefix}"`);
};

if (args[0] === '--stills') {
  const dir = new URL('./out/stills/', import.meta.url);
  mkdirSync(dir, { recursive: true });
  for (const s of args.slice(1).filter((a) => !a.startsWith('--'))) {
    await c.send('Page.navigate', { url: `${PAGE}?still=${s}${query}` });
    await waitTitle('ready', 60000);
    const shot = await c.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(new URL(`${s}.png`, dir), Buffer.from(shot.data, 'base64'));
    console.log(`still ${s}s`);
  }
} else {
  const port = 9450;
  let saved = null;
  const server = createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', '*');
    if (req.method === 'OPTIONS') { res.end(); return; }
    const body = [];
    req.on('data', (d) => body.push(d));
    req.on('end', () => {
      const type = new URL(req.url, 'http://x').searchParams.get('type') ?? '';
      const ext = type.includes('mp4') ? 'mp4' : 'webm';
      const file = new URL(`../../submission/${name}.${ext}`, import.meta.url);
      writeFileSync(file, Buffer.concat(body));
      saved = file;
      res.end('ok');
    });
  }).listen(port);
  await c.send('Page.navigate', { url: `${PAGE}?out=${port}${query}` });
  const title = await waitTitle('done', 240000);
  for (let i = 0; i < 40 && !saved; i++) await new Promise((r) => setTimeout(r, 250));
  console.log(title, '->', saved?.pathname);
  server.close();
}
await c.close();

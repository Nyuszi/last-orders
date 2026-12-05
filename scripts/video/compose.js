// The demo video's editor: cuts the clips from capture.mjs into one 1080 × 1920 video with
// pop-in captions in the game's pixel font, the game's CC0 music and the recorded sound effects,
// then records it with the browser's MediaRecorder (MP4). Driven by render.mjs.
//   ?out=<port>   record and upload the MP4 to render.mjs on that port
//   ?still=<s>    draw the single frame at <s> seconds (for checking a frame)
//   (neither)     play it in the browser
const W = 1080, H = 1920, FPS = 30;
const params = new URLSearchParams(location.search);

// ---------------- The edit ----------------
// Each cut plays a clip from one moment to another; moments are capture marks plus milliseconds.
const CUTS = [
  { clip: 'highlight', from: ['aim1', 1000], to: ['stop1', 1900] },  // the hook: bank, cheat exposed, combo
  { clip: 'howto', from: [null, 400], to: [null, 6600] },            // the first-visit demo hand
  { clip: 'highlight', from: ['aim2', 300], to: ['stop2', 1100] },   // a perfect pour
  { clip: 'hat', from: ['aim', 900], to: ['fire', 4600] },           // Pete's slap, the sheriff's hat
  { clip: 'highlight', from: ['fire3', -1100], to: ['card', -50] },  // last pour, last call, the photo
  { clip: 'highlight', from: ['card', -50], to: ['board', 4700] },   // the result card and scoreboard
  { clip: 'langs', from: ['lang-es', -400], to: ['lang-tr', 480] },  // the languages (English, then 11 more)
  { end: true, dur: 5200 },                                          // the end card
];
// Captions: on which cut, from when (a capture mark, or ms into the cut). *Words* in stars are amber.
// The pixel font has no ellipsis and its full stop reads as a dash, so captions end on ! or nothing.
const CAPTIONS = [
  { cut: 0, at: 0, text: 'ONE SLIDE' },
  { cut: 0, mark: ['stop1', -150], text: '*TWO ORDERS* + A *CHEAT CAUGHT!*' },
  { cut: 1, at: 0, text: '*DRAG* TO AIM' },
  { cut: 1, at: 2300, text: '*PULL* THE TAP & *LET GO*' },
  { cut: 2, at: 0, text: 'DEAD CENTRE = *BIGGER TIP*' },
  { cut: 3, at: 0, text: 'MIND OLD *PETE\'S ARM*' },
  { cut: 3, mark: ['fire', 1150], text: 'AND NEVER TOUCH THE *SHERIFF\'S HAT!*' },
  { cut: 4, at: 0, text: 'SERVE THE *WHOLE SALOON*' },
  { cut: 4, mark: ['stop3', 1950], text: '*EVERYONE SERVED!* FIRST TRY!' },
  { cut: 5, at: 450, text: 'A *NEW BAR* EVERY NIGHT' },
  { cut: 5, mark: ['board', 0], text: 'SAME BAR FOR *ALL OF REDDIT*', note: 'Scoreboard shown with sample scores' },
  { cut: 6, at: 0, text: 'PLAYS IN *19 LANGUAGES*' },
];
// Narration: line i of narrate.mjs's LINES (out/voice/lines/<i>.mp3), from when (ms into a cut;
// cut 7 is the end card). Without the files the video has no narration.
const NARRATION = [
  { cut: 0, at: -550 }, { cut: 1, at: 150 }, { cut: 2, at: 150 }, { cut: 3, at: 100 },
  { cut: 4, at: 250 }, { cut: 5, at: 350 }, { cut: 6, at: 150 }, { cut: 7, at: 900 },
];
const END = {
  line1: 'A DAILY BARTENDING PUZZLE',
  cta: 'PLAY FREE ON REDDIT',
  where: params.get('sub') ?? 'r/last_orders_saloo_dev',
  line3: 'NEW BAR EVERY NIGHT · 00:05 UTC',
};

// ---------------- Assets ----------------
const COLORS = { bg: '#120a06', plank: '#1b100a', ink: '#120a06', cream: '#f3e6cc', amber: '#f2b53a', brass: '#c8a46a' };
const HEAD = '"Silkscreen", "Pixelify Sans", monospace';
const canvas = document.getElementById('v');
const g = canvas.getContext('2d');

const clips = {};
for (const name of [...new Set(CUTS.filter((c) => c.clip).map((c) => c.clip))]) {
  clips[name] = await (await fetch(`./out/${name}/clip.json`)).json();
}
const at = (clip, [mark, dt]) => (mark ? clips[clip].marks[mark] : clips[clip].frames[0].t) + dt;
// Lay the cuts end to end.
let t0 = 0;
for (const c of CUTS) {
  c.start = t0;
  if (!c.end) { c.a = at(c.clip, c.from); c.b = at(c.clip, c.to); c.dur = c.b - c.a; }
  t0 += c.dur;
}
const TOTAL = t0;
for (const cap of CAPTIONS) {
  const c = CUTS[cap.cut];
  cap.start = c.start + (cap.mark ? at(c.clip, cap.mark) - c.a : cap.at);
}
CAPTIONS.sort((a, b) => a.start - b.start);
// The opening hold (see the recording below); the first caption pops in during it.
const HOLD = 800;
CAPTIONS[0].start = -HOLD + 150;
// A caption stays until the next one, and never onto the end card.
const endStart = CUTS.find((c) => c.end).start;
CAPTIONS.forEach((cap, i) => { cap.end = Math.min(CAPTIONS[i + 1]?.start ?? TOTAL, endStart); });

/** The clip frame nearest to a clip time (frames are ~56 fps, the video 30). */
function frameAt(clip, t) {
  const f = clips[clip].frames;
  let lo = 0, hi = f.length - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (f[mid].t < t) lo = mid + 1; else hi = mid; }
  if (lo > 0 && Math.abs(f[lo - 1].t - t) < Math.abs(f[lo].t - t)) lo--;
  return f[lo].n;
}
const frameUrl = (clip, n) => `./out/${clip}/${String(n).padStart(5, '0')}.jpg`;
/** Which clip frame shows at video time t (ms), or null on the end card. */
function sourceAt(t) {
  const c = CUTS.findLast((x) => x.start <= t) ?? CUTS[0];
  if (c.end) return null;
  return { clip: c.clip, n: frameAt(c.clip, c.a + Math.min(c.dur, t - c.start)) };
}

const images = async (src) => { const i = new Image(); i.src = src; await i.decode(); return i; };
const sign = await images('/src/assets/sprites/bar-sign.webp');
const faces = await Promise.all(['dutch-any', 'lavinia-happy', 'sheriff-happy', 'twofist-happy', 'pete-happy'].map((f) => images(`/src/assets/portraits/${f}.webp`)));
await document.fonts.load(`700 80px Silkscreen`);
await document.fonts.load(`400 40px "Pixelify Sans"`);

// Every frame the video needs, fetched up front (JPEG bytes, decoded just ahead of use).
const needed = new Map();
for (let t = 0; t <= TOTAL; t += 1000 / FPS) { const s = sourceAt(t); if (s) needed.set(`${s.clip}/${s.n}`, s); }
const bytes = new Map();
await Promise.all([...needed].map(async ([k, s]) => bytes.set(k, await (await fetch(frameUrl(s.clip, s.n))).blob())));
const decoded = new Map();
// Only frames the video shows were fetched; the look-ahead may name others (it samples off-grid).
const decode = (k) => {
  if (!bytes.has(k)) return null;
  if (!decoded.has(k)) decoded.set(k, createImageBitmap(bytes.get(k)).then((b) => (decoded.set(k, b), b)));
  return decoded.get(k);
};

// ---------------- Drawing ----------------
const GAME = { x: 95, y: 312, w: 890, h: 1582 };
function background() {
  g.fillStyle = COLORS.bg; g.fillRect(0, 0, W, H);
  g.fillStyle = COLORS.plank;
  for (let x = 0; x < W; x += 90) g.fillRect(x, 0, 4, H);
  for (let y = 0; y < H; y += 640) for (let x = 0; x < W; x += 90) g.fillRect(x + ((y / 640) % 2) * 45, y, 90, 4);
}
function roundRect(x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }
function gameFrame(bitmap) {
  g.save();
  roundRect(GAME.x - 10, GAME.y - 10, GAME.w + 20, GAME.h + 20, 34); g.fillStyle = COLORS.ink; g.fill();
  roundRect(GAME.x - 5, GAME.y - 5, GAME.w + 10, GAME.h + 10, 30); g.fillStyle = COLORS.brass; g.fill();
  roundRect(GAME.x, GAME.y, GAME.w, GAME.h, 26); g.clip();
  if (bitmap) { g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(bitmap, GAME.x, GAME.y, GAME.w, GAME.h); }
  g.restore();
}
/** Splits "A *B* C" into runs, amber for the starred ones. */
const runs = (text) => text.split('*').map((s, i) => ({ s, amber: i % 2 === 1 })).filter((r) => r.s);
function layout(text, size, maxW) {
  g.font = `700 ${size}px ${HEAD}`;
  const words = runs(text).flatMap((r) => r.s.split(/(?<= )/).map((w) => ({ w, amber: r.amber })));
  const lines = [[]];
  let width = 0;
  for (const word of words) {
    const ww = g.measureText(word.w).width;
    if (width + ww > maxW && lines.at(-1).length) { lines.push([]); width = 0; }
    lines.at(-1).push(word); width += ww;
  }
  return lines.map((l) => { const last = l.at(-1); last.w = last.w.trimEnd(); return l; });
}
function caption(cap, t) {
  const k = Math.min(1, (t - cap.start) / 160);
  const pop = 1 + 0.22 * (1 - k) * (1 - k);
  const fadeOut = Math.min(1, (cap.end - t) / 120);
  let size = 84, lines;
  for (; size >= 48; size -= 4) { lines = layout(cap.text, size, 980); if (lines.length <= 2) break; }
  g.save();
  g.globalAlpha = Math.max(0, fadeOut);
  g.translate(W / 2, 156);
  g.rotate(((1 - k) * -3 * Math.PI) / 180);
  g.scale(pop, pop);
  g.font = `700 ${size}px ${HEAD}`;
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  const lh = size * 1.18;
  lines.forEach((line, i) => {
    const total = line.reduce((n, w) => n + g.measureText(w.w).width, 0);
    let x = -total / 2;
    const y = (i - (lines.length - 1) / 2) * lh;
    for (const w of line) {
      const ww = g.measureText(w.w).width;
      g.fillStyle = '#000'; g.fillText(w.w, x + 6, y + 7);
      g.strokeStyle = COLORS.ink; g.lineWidth = 16; g.strokeText(w.w, x, y);
      g.fillStyle = w.amber ? COLORS.amber : COLORS.cream; g.fillText(w.w, x, y);
      x += ww;
    }
  });
  g.restore();
  if (cap.note) {
    g.save();
    g.globalAlpha = Math.max(0, fadeOut) * 0.85;
    g.font = `400 28px "Pixelify Sans"`;
    g.textAlign = 'center';
    g.fillStyle = COLORS.cream;
    g.fillText(cap.note, W / 2, 1906);
    g.restore();
  }
}
function endCard(t) {
  background();
  const e = (from, dur) => Math.min(1, Math.max(0, (t - from) / dur));
  const back = (x) => { const c = 1.9; return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2; };
  // The saloon sign drops in.
  const s = back(e(0, 520));
  const sw = 860, sh = (sign.height / sign.width) * sw;
  g.imageSmoothingEnabled = false;
  g.drawImage(sign, (W - sw) / 2, 250 - (1 - s) * 500, sw, sh);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const text = (str, y, size, color, appear, font = `700 ${size}px ${HEAD}`) => {
    const a = e(appear, 250);
    if (!a) return;
    g.save(); g.globalAlpha = a;
    g.font = font; g.lineJoin = 'round';
    g.fillStyle = '#000'; g.fillText(str, W / 2 + 5, y + 6);
    g.strokeStyle = COLORS.ink; g.lineWidth = 14; g.strokeText(str, W / 2, y);
    g.fillStyle = color; g.fillText(str, W / 2, y);
    g.restore();
  };
  text(END.line1, 250 + sh + 70, 46, COLORS.cream, 450);
  // The regulars pop up one by one.
  const fw = 196;
  faces.forEach((f, i) => {
    const p = back(e(700 + i * 110, 380));
    if (p <= 0) return;
    const fh = (f.height / f.width) * fw;
    const x = W / 2 + (i - 2) * (fw - 6) - fw / 2;
    g.save();
    g.translate(x + fw / 2, 1240);
    g.scale(i > 2 ? -p : p, p);
    g.imageSmoothingEnabled = true;
    g.drawImage(f, -fw / 2, -fh, fw, fh);
    g.restore();
  });
  const pulse = 1 + 0.04 * Math.sin(Math.max(0, t - 1600) / 160);
  g.save();
  g.translate(W / 2, 1420); g.scale(pulse, pulse); g.translate(-W / 2, -1420);
  text(END.cta, 1420, 62, COLORS.amber, 1500);
  g.restore();
  // The subreddit keeps its lower case (the pixel title font only has capitals).
  text(END.where, 1530, 56, COLORS.cream, 1800, `500 56px "Pixelify Sans", monospace`);
  text(END.line3, 1660, 34, COLORS.brass, 2100);
}

/** Draws video time t (ms). Before 0 (the opening hold) the first frame stands still. */
async function draw(tt) {
  const t = Math.max(0, tt);
  const cut = CUTS.findLast((c) => c.start <= t) ?? CUTS[0];
  if (cut.end) { endCard(t - cut.start); return; }
  const s = sourceAt(t);
  const k = `${s.clip}/${s.n}`;
  const d = decoded.get(k);
  const bitmap = d instanceof ImageBitmap ? d : lastBitmap;
  if (!(d instanceof ImageBitmap)) late++;
  background();
  gameFrame(bitmap);
  if (bitmap) lastBitmap = bitmap;
  // A short white flash on each cut.
  const into = t - cut.start;
  if (cut.start > 0 && into < 90) { g.fillStyle = `rgba(255,244,228,${0.55 * (1 - into / 90)})`; g.fillRect(0, 0, W, H); }
  const cap = CAPTIONS.findLast((c) => c.start <= tt && tt < c.end);
  if (cap) caption(cap, tt);
}
let lastBitmap = null;
/** Frames drawn before their picture was decoded (shown as the previous one); reported at the end. */
let late = 0;
/** Decode the frames for the next second; free the ones already shown. */
function prefetch(t) {
  const keep = new Set();
  // On the video's own frame grid (t is a frame time), from a few frames back to a second ahead.
  for (let j = -4; j <= FPS; j++) { const s = sourceAt(Math.max(0, t + (j * 1000) / FPS)); if (s) keep.add(`${s.clip}/${s.n}`); }
  for (const k of keep) void decode(k);
  for (const [k, b] of decoded) if (!keep.has(k) && b instanceof ImageBitmap && b !== lastBitmap) { b.close(); decoded.delete(k); }
}

// ---------------- Still, preview or record ----------------
if (params.has('still')) {
  const t = Number(params.get('still')) * 1000;
  const s = sourceAt(t);
  if (s) await decode(`${s.clip}/${s.n}`);
  await draw(t);
  document.title = 'ready';
} else {
  const ac = new AudioContext({ sampleRate: 48000 });
  const out = ac.createMediaStreamDestination();
  // The mix goes through a compressor and back up, so the video isn't quiet next to others
  // (sites like YouTube turn loud videos down but don't turn quiet ones up).
  const bus = ac.createGain();
  const comp = new DynamicsCompressorNode(ac, { threshold: -18, knee: 8, ratio: 4, attack: 0.004, release: 0.2 });
  const makeup = new GainNode(ac, { gain: 1.1 });
  const limit = new DynamicsCompressorNode(ac, { threshold: -3, knee: 0, ratio: 20, attack: 0.001, release: 0.05 });
  bus.connect(comp).connect(makeup).connect(limit).connect(out);
  if (!params.has('out')) limit.connect(ac.destination);
  const audio = async (url) => ac.decodeAudioData(await (await fetch(url)).arrayBuffer());
  const music = await audio('/src/assets/music/lassolady_4.ogg');
  const sfx = {};
  for (const name of Object.keys(clips)) { try { sfx[name] = await audio(`./out/${name}/sfx.webm`); } catch { /* no sound for this clip */ } }
  for (let t = 0; t < 1500; t += 1000 / FPS) { const s = sourceAt(t); if (s) await decode(`${s.clip}/${s.n}`); }
  // Narration (narrate.mjs): line i starts on its moment, but never over the line before it.
  const lines = [];
  for (const [i, n] of NARRATION.entries()) {
    let buffer;
    try { buffer = await audio(`./out/voice/lines/${i}.mp3`); } catch { break; }
    const want = CUTS[n.cut].start + n.at;
    const at = Math.max(want, lines.length ? lines.at(-1).end + 150 : -Infinity);
    lines.push({ buffer, at, end: at + buffer.duration * 1000, late: Math.round(at - want) });
  }
  window.__narration = lines.map((l) => `${(l.at / 1000).toFixed(2)}-${(l.end / 1000).toFixed(2)}s${l.late ? ` (+${l.late}ms)` : ''}`);

  // Frames are pushed by hand, one every 1/30 s on a timer, each drawn for its exact moment, so the
  // video keeps an even 30 fps instead of following the screen's refresh.
  const video = canvas.captureStream(0).getVideoTracks()[0];
  const stream = new MediaStream([video, out.stream.getAudioTracks()[0]]);
  const type = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/webm;codecs=vp9,opus'].find((m) => MediaRecorder.isTypeSupported(m));
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: Number(params.get('vbr') ?? 14_000_000), audioBitsPerSecond: 160_000 });
  const chunks = [];
  rec.ondataavailable = (e) => chunks.push(e.data);

  await draw(0);
  rec.start(1000);
  // The video opens on its first frame for HOLD ms while the first caption pops in: the encoder
  // stalls for about half a second as it starts, and this way the stall can't eat the action.
  const start = ac.currentTime + 0.25 + HOLD / 1000;
  // Music: the whole video, fading in and out.
  const m = ac.createBufferSource(); m.buffer = music; m.loop = true;
  const mg = ac.createGain();
  // Music and effects dip under the narrator's voice.
  const musicDuck = ac.createGain(), sfxDuck = ac.createGain();
  m.connect(mg).connect(musicDuck).connect(bus);
  sfxDuck.connect(bus);
  const m0 = start - HOLD / 1000;
  mg.gain.setValueAtTime(0, m0); mg.gain.linearRampToValueAtTime(0.5, m0 + 0.3);
  mg.gain.setValueAtTime(0.5, start + TOTAL / 1000 - 1.6); mg.gain.linearRampToValueAtTime(0, start + TOTAL / 1000);
  m.start(m0); m.stop(start + TOTAL / 1000 + 0.1);
  for (const l of lines) {
    const a = start + l.at / 1000, b = start + l.end / 1000;
    for (const [g, low] of [[musicDuck.gain, 0.35], [sfxDuck.gain, 0.6]]) {
      g.setValueAtTime(1, a - 0.2); g.linearRampToValueAtTime(low, a);
      g.setValueAtTime(low, b); g.linearRampToValueAtTime(1, b + 0.35);
    }
    const s = ac.createBufferSource(); s.buffer = l.buffer;
    const vg = new GainNode(ac, { gain: 1.0 });
    s.connect(vg).connect(bus);
    s.start(a);
  }
  // Sound effects: each cut plays its own stretch of the clip's recording.
  for (const c of CUTS) {
    if (c.end || !sfx[c.clip]) continue;
    const offset = (c.a - clips[c.clip].sfxStart) / 1000;
    if (offset < 0) continue;
    const s = ac.createBufferSource(); s.buffer = sfx[c.clip];
    const sg = ac.createGain(); sg.gain.value = 3;
    s.connect(sg).connect(sfxDuck);
    s.start(start + c.start / 1000, offset, c.dur / 1000);
  }
  // Frame k shows video time k/30 s - HOLD. Frames go out in step with the screen's 60 Hz refresh
  // (one on every second refresh), which keeps their timestamps an even 33.3 ms apart; the audio
  // clock decides when frame 0 goes out.
  await new Promise((done) => {
    let t0 = null, last = -1;
    const frame = (now) => {
      if (t0 === null && ac.currentTime >= start - HOLD / 1000) t0 = now;
      if (t0 !== null) {
        const k = Math.round(((now - t0) * FPS) / 1000);
        if (k > last) {
          last = k;
          const t = (k * 1000) / FPS - HOLD;
          prefetch(Math.max(0, t));
          void draw(Math.min(TOTAL - 1, t));
          video.requestFrame();
          if (t > TOTAL + 300) { done(); return; }
        }
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  await new Promise((r) => { rec.onstop = r; rec.stop(); });
  const blob = new Blob(chunks, { type: type.split(';')[0] });
  if (params.has('out')) await fetch(`http://127.0.0.1:${params.get('out')}/upload?type=${encodeURIComponent(blob.type)}`, { method: 'POST', body: blob });
  document.title = `done ${(blob.size / 1e6).toFixed(1)} MB ${(TOTAL / 1000).toFixed(1)} s, ${late} late frames, narration ${window.__narration.join(" ")}`;
}

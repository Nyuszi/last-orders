// Reads the video frame durations straight from an MP4 (fragmented, as MediaRecorder writes it),
// so dropped frames show without depending on how smoothly a player plays it back.
// Usage: node scripts/video/mp4-frames.mjs submission/last-orders-demo.mp4
import { readFileSync } from 'node:fs';

const buf = readFileSync(process.argv[2]);
const u32 = (o) => buf.readUInt32BE(o);
function* boxes(start, end) {
  for (let o = start; o + 8 <= end;) {
    let size = u32(o), head = 8;
    if (size === 1) { size = Number(buf.readBigUInt64BE(o + 8)); head = 16; }
    if (size === 0) size = end - o;
    yield { type: buf.toString('latin1', o + 4, o + 8), start: o, body: o + head, end: o + size };
    o += size;
  }
}
const find = (b, type) => [...boxes(b.body, b.end)].filter((x) => x.type === type);

const tracks = {};
let videoId = null;
const durations = [];
for (const top of boxes(0, buf.length)) {
  if (top.type === 'moov') {
    for (const trak of find(top, 'trak')) {
      const tkhd = find(trak, 'tkhd')[0];
      const id = u32(tkhd.body + (buf[tkhd.body] === 1 ? 20 : 12));
      const mdia = find(trak, 'mdia')[0];
      const mdhd = find(mdia, 'mdhd')[0];
      const scale = u32(mdhd.body + (buf[mdhd.body] === 1 ? 20 : 12));
      const handler = buf.toString('latin1', find(mdia, 'hdlr')[0].body + 8, find(mdia, 'hdlr')[0].body + 12);
      tracks[id] = { scale, handler, def: 0 };
      if (handler === 'vide') videoId = id;
    }
    for (const mvex of find(top, 'mvex')) for (const trex of find(mvex, 'trex')) { const id = u32(trex.body + 4); if (tracks[id]) tracks[id].def = u32(trex.body + 12); }
  }
  if (top.type === 'moof') {
    for (const traf of find(top, 'traf')) {
      const tfhd = find(traf, 'tfhd')[0];
      const flags = buf.readUIntBE(tfhd.body + 1, 3);
      const id = u32(tfhd.body + 4);
      if (id !== videoId) continue;
      let o = tfhd.body + 8, def = tracks[id].def;
      if (flags & 1) o += 8;
      if (flags & 2) o += 4;
      if (flags & 8) def = u32(o);
      for (const trun of find(traf, 'trun')) {
        const tflags = buf.readUIntBE(trun.body + 1, 3);
        const count = u32(trun.body + 4);
        let p = trun.body + 8;
        if (tflags & 1) p += 4;
        if (tflags & 4) p += 4;
        for (let i = 0; i < count; i++) {
          durations.push(tflags & 0x100 ? u32(p) : def);
          p += ((tflags & 0x100) ? 4 : 0) + ((tflags & 0x200) ? 4 : 0) + ((tflags & 0x400) ? 4 : 0) + ((tflags & 0x800) ? 4 : 0);
        }
      }
    }
  }
}
const scale = tracks[videoId].scale;
const ms = durations.map((d) => (1000 * d) / scale);
let t = 0;
const long = [];
ms.forEach((d) => { if (d > 50) long.push(`${(t / 1000).toFixed(2)}s+${Math.round(d)}ms`); t += d; });
console.log(JSON.stringify({ frames: ms.length, seconds: +(t / 1000).toFixed(2), avgMs: +(t / ms.length).toFixed(1), dropped: long.length, where: long.join(' ') }));

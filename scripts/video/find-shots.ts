// Finds real pours for the demo video, with the game's own deterministic physics: a highlight
// night (every order served, as many big moments as possible) and single showcase pours.
// Usage: npx tsx scripts/video/find-shots.ts <highlight|hat|bonus> <YYYY-MM-DD> [prefix.json]
import { readFileSync, writeFileSync } from 'node:fs';
import type { Level } from '../../src/levels';
import { Sim, type Shot, type SimEvent } from '../../src/sim';
import { momentOf } from '../../src/moments';

const DEG = Math.PI / 180;
const [mode, date, prefixFile] = process.argv.slice(2);
const night = (JSON.parse(readFileSync('public/nights.json', 'utf8')) as { nights: { date: string; level: Level; solution?: Shot[] }[] }).nights.find((n) => n.date === date);
if (!night) throw new Error(`no night for ${date}`);
const level = night.level;

function replay(shots: Shot[]): Sim {
  const sim = new Sim(level);
  for (const s of shots) {
    if (sim.status !== 'aiming') break;
    sim.playShot({ ...s, tick: Math.max(s.tick, sim.tick) });
  }
  sim.events = [];
  return sim;
}

interface Outcome { shot: Shot; events: SimEvent[]; served: number; status: string; result: string; score: number; tags: string[] }

/** What one pour did, and how good it looks on video. */
function grade(prefix: Shot[], shot: Shot, want: string): Outcome {
  const sim = replay(prefix);
  const before = sim.servedCount;
  sim.playShot({ ...shot, tick: Math.max(shot.tick, sim.tick) });
  const ev = sim.events;
  const m = momentOf(ev);
  const tags: string[] = [];
  if (m) tags.push(m.word);
  if (ev.some((e) => e.t === 'bonus' && e.kind === 'peanuts')) tags.push('PEANUTS');
  if (ev.some((e) => e.t === 'bonus' && e.kind === 'cards')) tags.push('CARDS');
  if (ev.some((e) => e.t === 'bank')) tags.push('BANK');
  if (ev.some((e) => e.t === 'warn')) tags.push('WARN');
  if (ev.some((e) => e.t === 'leave')) tags.push('LEAVE');
  if (ev.some((e) => e.t === 'smash' || e.t === 'tip')) tags.push('SPILL');
  const served = sim.servedCount - before;
  let score = 0;
  if (want === 'highlight') {
    score += served * 100;
    score += tags.includes('COMBO!') ? 90 : 0;
    score += tags.includes('TRICK SHOT!') ? 70 : 0;
    score += tags.includes('DOUBLE!') ? 50 : 0;
    score += tags.includes('PERFECT!') ? 45 : 0;
    score += tags.includes('PEANUTS') || tags.includes('CARDS') ? 60 : 0;
    score += tags.includes('BANK') ? 15 : 0;
    score -= tags.includes('WARN') || tags.includes('LEAVE') ? 1000 : 0;
    score -= tags.includes('SPILL') ? 200 : 0;
    score -= sim.status === 'failed' || sim.status === 'out' ? 1000 : 0;
  } else if (want === 'hat') {
    // Only the hat: no serve (the sheriff's happy face would muddle the warning) and no spill.
    score = (tags.includes('WARN') ? 100 : 0) + (tags.includes('LEAVE') ? 200 : 0) - (tags.includes('SPILL') ? 50 : 0) - served * 60;
  } else if (want === 'bonus') {
    score = (tags.includes('PEANUTS') ? 100 : 0) + (tags.includes('CARDS') ? 100 : 0) - (tags.includes('WARN') ? 500 : 0) - (tags.includes('SPILL') ? 200 : 0);
  }
  return { shot, events: ev, served, status: sim.status, result: sim.pourResults.at(-1) ?? '', score, tags };
}

function candidates(baseTick: number): Shot[] {
  const out: Shot[] = [];
  const waits = level.arm ? [0, 30, 60, 90] : [0];
  for (const w of waits) for (let a = -170; a <= -10; a += 1) for (let p = 0.15; p <= 1.0001; p += 0.025) out.push({ tick: baseTick + 40 + w, angle: a * DEG, power: Math.round(Math.min(1, p) * 1000) / 1000, spin: 0 });
  return out;
}

function best(prefix: Shot[], want: string, keep = 5): Outcome[] {
  const base = replay(prefix);
  const all = candidates(base.tick).map((s) => grade(prefix, s, want)).filter((o) => o.score > 0);
  all.sort((a, b) => b.score - a.score);
  return all.slice(0, keep);
}

const t0 = Date.now();
const prefix: Shot[] = prefixFile ? JSON.parse(readFileSync(prefixFile, 'utf8')) : [];
const out = best(prefix, mode, 8);
for (const o of out) console.log(o.score, o.tags.join(' '), o.result, o.status, JSON.stringify(o.shot));
writeFileSync(`scripts/video/out-${mode}-${date}-${prefix.length}.json`, JSON.stringify(out.map((o) => ({ ...o, events: undefined })), null, 1));
console.log(`(${((Date.now() - t0) / 1000).toFixed(0)}s, ${level.orders.length} orders, ${level.pours} pours)`);

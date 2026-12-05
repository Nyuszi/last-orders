// Do these pours still do the same thing when they're fired a bit earlier or later? The video
// plays them through the real controls, so the fire tick isn't exact.
// Usage: npx tsx scripts/video/robust.ts <YYYY-MM-DD> '<angle°,power;angle°,power;...>' [trials]
import { readFileSync } from 'node:fs';
import type { Level } from '../../src/levels';
import { Sim } from '../../src/sim';
import { momentOf } from '../../src/moments';

const [date, spec, trialsArg] = process.argv.slice(2);
const level = (JSON.parse(readFileSync('public/nights.json', 'utf8')) as { nights: { date: string; level: Level }[] }).nights.find((n) => n.date === date)!.level;
const pours = spec.split(';').map((p) => p.split(',').map(Number)).map(([deg, power]) => ({ angle: (deg * Math.PI) / 180, power }));
const trials = Number(trialsArg ?? 60);

const seen = new Map<string, number>();
let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
for (let t = 0; t < trials; t++) {
  const sim = new Sim(level);
  const story: string[] = [];
  for (const p of pours) {
    if (sim.status !== 'aiming') break;
    sim.events = [];
    // Real play: the next pour comes 1.5 to 6 seconds after the last one stopped.
    sim.playShot({ tick: sim.tick + 90 + Math.floor(rand() * 270), angle: p.angle, power: p.power, spin: 0 });
    const m = momentOf(sim.events);
    const tags = [m?.word ?? '', sim.events.some((e) => e.t === 'bonus') ? 'BONUS' : '', sim.events.some((e) => e.t === 'warn' || e.t === 'leave') ? 'HAT' : ''].filter(Boolean);
    story.push(`${sim.pourResults.at(-1)}${tags.length ? '+' + tags.join('+') : ''}`);
  }
  const key = `${story.join(' > ')} => ${sim.status} ${sim.servedCount}/${level.orders.length}`;
  seen.set(key, (seen.get(key) ?? 0) + 1);
}
for (const [k, n] of [...seen].sort((a, b) => b[1] - a[1])) console.log(`${String(n).padStart(3)}/${trials}  ${k}`);

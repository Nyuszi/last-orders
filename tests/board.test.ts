// The leaderboard: best try counts, places and "around you" rows, and scores that can't be faked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { boardFor, recordTry, sanitizeShots, seedTestPlayers, verifiedScore, type BoardStore } from '../src/server/board';
import { nightScore, FINISH_BONUS } from '../src/score';
import { LEVELS } from '../src/levels';
import { SOLUTIONS } from '../src/solutions';
import { replay } from '../src/solver';

/** The Redis calls the board uses, kept in memory (sorted sets order ties by member, like Redis). */
function fakeStore(): BoardStore {
  const z = new Map<string, Map<string, number>>(), h = new Map<string, Map<string, string>>();
  const sorted = (key: string) => [...(z.get(key) ?? new Map()).entries()].sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1));
  return {
    async zAdd(key, ...members) { const m = z.get(key) ?? new Map(); z.set(key, m); for (const x of members) m.set(x.member, x.score); return members.length; },
    async zScore(key, member) { return z.get(key)?.get(member); },
    async zRank(key, member) { const i = sorted(key).findIndex(([m]) => m === member); return i < 0 ? undefined : i; },
    async zCard(key) { return z.get(key)?.size ?? 0; },
    async zRange(key, start, stop, options) {
      const list = sorted(key); if (options?.reverse) list.reverse();
      return list.slice(start, stop + 1).map(([member, score]) => ({ member, score }));
    },
    async hSet(key, fv) { const m = h.get(key) ?? new Map(); h.set(key, m); for (const [k, v] of Object.entries(fv)) m.set(k, v); return 1; },
    async hMGet(key, fields) { return fields.map((f) => h.get(key)?.get(f) ?? null); },
    async expire() {},
  };
}

test('only your best try of the day counts: a worse retry never lowers it', async () => {
  const s = fakeStore();
  assert.deepEqual(await recordTry(s, 'd', 'u1', 'ann', 90, []), { best: 90, improved: true });
  assert.deepEqual(await recordTry(s, 'd', 'u1', 'ann', 40, []), { best: 90, improved: false });
  assert.deepEqual(await recordTry(s, 'd', 'u1', 'ann', 130, []), { best: 130, improved: true });
  assert.equal((await boardFor(s, 'd', 'u1')).best, 130);
});

test('the board shows the top three, then two above and two below you', async () => {
  const s = fakeStore();
  for (let i = 1; i <= 20; i++) await recordTry(s, 'd', `u${i}`, `p${i}`, i * 10, []);
  const b = await boardFor(s, 'd', 'u10'); // 100 points: 11th of 20
  assert.equal(b.total, 20);
  assert.equal(b.place, 11);
  assert.deepEqual(b.top.map((r) => r.place), [1, 2, 3]);
  assert.deepEqual(b.top.map((r) => r.score), [200, 190, 180]);
  assert.deepEqual(b.around.map((r) => r.place), [9, 10, 11, 12, 13]);
  assert.ok(b.around.find((r) => r.place === 11)!.me);
  assert.equal(b.better, Math.round((100 * 9) / 19)); // beats 9 of the 19 others
});

test('near the top, "around you" never repeats the top three', async () => {
  const s = fakeStore();
  for (let i = 1; i <= 6; i++) await recordTry(s, 'd', `u${i}`, `p${i}`, i * 10, []);
  const b = await boardFor(s, 'd', 'u5'); // 2nd
  assert.equal(b.place, 2);
  assert.deepEqual(b.around.map((r) => r.place), [4]);
  const solo = fakeStore();
  await recordTry(solo, 'd', 'only', 'me', 50, []);
  const one = await boardFor(solo, 'd', 'only');
  assert.equal(one.place, 1);
  assert.equal(one.better, 100);
});

test('the server replays the pours: the score is the one they really earn', () => {
  const level = LEVELS.find((l) => SOLUTIONS[l.id])!;
  const sol = SOLUTIONS[level.id];
  const sim = replay(level, sol);
  assert.equal(sim.status, 'won');
  const v = verifiedScore(level, sanitizeShots(sol));
  assert.equal(v.score, nightScore(sim));
  assert.equal(v.score, sim.tips + FINISH_BONUS);
  // An unfinished night scores its tips, without the bonus.
  const part = verifiedScore(level, sanitizeShots(sol.slice(0, 1)));
  assert.equal(part.won, false);
  assert.equal(part.score, replay(level, sol.slice(0, 1)).tips);
});

test('pours from a client are cleaned: junk is refused, spin is dropped, power is clamped', () => {
  assert.deepEqual(sanitizeShots('nope'), []);
  assert.deepEqual(sanitizeShots([{ tick: 'x', angle: 1, power: 1 }]), []);
  assert.deepEqual(sanitizeShots([{ tick: 3.7, angle: -1.5, power: 4, spin: 0.6 }]), [{ tick: 3, angle: -1.5, power: 1, spin: 0 }]);
  assert.equal(sanitizeShots(Array.from({ length: 99 }, () => ({ tick: 0, angle: -1.5, power: 0.5 }))).length, 24);
});

test('test players fill only the listed dates, once, and never replace a real player', async () => {
  const s = fakeStore();
  await seedTestPlayers(s, '2026-12-03');
  assert.equal((await boardFor(s, '2026-12-03')).total, 0);
  await recordTry(s, '2026-12-02', 't2_me', 'me', 190, []);
  await seedTestPlayers(s, '2026-12-02');
  await seedTestPlayers(s, '2026-12-02');
  const b = await boardFor(s, '2026-12-02', 't2_me');
  assert.equal(b.total, 21);
  assert.equal(b.place, 8); // 190 sits between 195 and 185
  assert.ok(b.top[0].name.endsWith('(test)'));
  assert.ok(b.around.some((r) => r.me && r.name === 'me'));
});

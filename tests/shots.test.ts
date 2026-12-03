// Shared games: a link replays a whole try, then whoever opened it plays the night or tries the try's
// best shot from the same bar. The server checks every claim by replaying the pours.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS } from '../src/levels';
import { SOLUTIONS } from '../src/solutions';
import { barBefore, bestMoment, madeShot } from '../src/moments';
import { createShot, getShot, recordAttempt, type ShotStore } from '../src/server/shots';
import { replay } from '../src/solver';
import { nightScore } from '../src/score';

function fakeStore(): ShotStore {
  const h = new Map<string, Map<string, string>>();
  const get = (k: string) => { const m = h.get(k) ?? new Map<string, string>(); h.set(k, m); return m; };
  return {
    async hSet(k, fv) { for (const [f, v] of Object.entries(fv)) get(k).set(f, v); return 1; },
    async hGetAll(k) { return Object.fromEntries(h.get(k) ?? []); },
    async hSetNX(k, f, v) { const m = get(k); if (m.has(f)) return 0; m.set(f, v); return 1; },
    async hIncrBy(k, f, n) { const m = get(k); const v = Number(m.get(f) ?? 0) + n; m.set(f, String(v)); return v; },
    async expire() {},
  };
}

// Night 3's lesson: its second pour knocks Lavinia's cards and serves her (a combo).
const n3 = LEVELS.find((l) => l.id === 'n3')!;
const sol = SOLUTIONS.n3;

test('the shot to share is the best moment of the try', () => {
  const best = bestMoment(n3, sol)!;
  assert.deepEqual(best, { pour: 1, moment: { word: 'COMBO!', owner: 'lavinia' } });
});

test('the bar before the shot is rebuilt exactly, and the same pour makes the same shot', () => {
  const sim = barBefore(n3, sol, 1);
  assert.equal(sim.shots.length, 1);
  assert.equal(sim.status, 'aiming');
  const target = { word: 'COMBO!' as const, owner: 'lavinia' as const };
  assert.equal(madeShot(n3, sol, 1, target, sol[1]), true);
  // Well off line: no combo.
  assert.equal(madeShot(n3, sol, 1, target, { ...sol[1], angle: sol[1].angle + 0.3 }), false);
});

test('the server keeps the whole try, its score and its best shot, and counts each player once', async () => {
  const s = fakeStore();
  assert.equal(await createShot(s, n3, '2026-12-02', 'ann', 'junk'), null);
  const id = (await createShot(s, n3, '2026-12-02', 'ann', sol))!;
  assert.match(id, /^[a-z0-9]{8}$/);
  const shot = (await getShot(s, id))!;
  assert.equal(shot.by, 'ann');
  assert.equal(shot.shots.length, sol.length, 'the whole try is kept, not just the best shot');
  assert.equal(shot.pour, 1);
  assert.equal(shot.word, 'COMBO!');
  assert.equal(shot.score, nightScore(replay(n3, sol)));
  assert.equal(shot.served, n3.orders.length);
  assert.equal(await getShot(s, 'nope'), null);

  const miss = await recordAttempt(s, n3, shot, 'u1', { ...sol[1], angle: sol[1].angle + 0.3 });
  assert.deepEqual(miss, { made: false, tried: 1, madeBy: 0 });
  const hit = await recordAttempt(s, n3, (await getShot(s, id))!, 'u1', sol[1]);
  assert.deepEqual(hit, { made: true, tried: 1, madeBy: 1 }, 'the same player counts once as tried');
  const again = await recordAttempt(s, n3, (await getShot(s, id))!, 'u1', sol[1]);
  assert.deepEqual(again, { made: true, tried: 1, madeBy: 1 }, '...and once as made');
  const other = await recordAttempt(s, n3, (await getShot(s, id))!, 'u2', sol[1]);
  assert.deepEqual(other, { made: true, tried: 2, madeBy: 2 });
});

test('a try without a big moment is shared too, with no shot to try', async () => {
  const s = fakeStore();
  const weak = [{ tick: 0, angle: -Math.PI / 2, power: 0.05, spin: 0 }];
  const shot = (await getShot(s, (await createShot(s, n3, '2026-12-02', 'bob', weak))!))!;
  assert.equal(shot.pour, -1);
  assert.equal(shot.word, '');
  assert.equal(shot.served, 0);
  assert.deepEqual(await recordAttempt(s, n3, shot, 'u1', weak[0]), { made: false, tried: 0, madeBy: 0 });
});

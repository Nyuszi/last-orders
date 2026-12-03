import { test } from 'node:test';
import assert from 'node:assert/strict';
import Matter from 'matter-js';
import { LEVELS, type Level } from '../src/levels';
import { DOUBLE_TIP, Sim } from '../src/sim';

// Playtest (Dec 2): a drink just like the one a customer asked for counts when it's knocked into
// their circle, even one that was standing on the bar. A second one there is a double, for a bonus.

// Night 1, with two whiskeys standing on the bar (the sheriff's drink) and pours to spare.
const level: Level = {
  ...LEVELS[0],
  pours: 12,
  glasses: [
    { id: 'w1', x: 240, y: 250, drink: 'whiskey', owner: 'sheriff' },
    { id: 'w2', x: 240, y: 200, drink: 'whiskey', owner: 'sheriff' },
  ],
};
const SHERIFF = 0; // night 1's first order: the sheriff's whiskey
const glass = (sim: Sim, id: string) => sim.glasses.find((g) => g.id === id)!;
const move = (sim: Sim, id: string, x: number, y: number) => Matter.Body.setPosition(glass(sim, id).body!, { x, y });
/** A weak pour that touches nothing, so the bar settles again. */
function settle(sim: Sim) {
  sim.events = [];
  sim.fire(-Math.PI / 2 + 0.6, 0.05, 0);
  for (let i = 0; i < 4000 && sim.status === 'rolling'; i++) sim.step();
}

test('a standing drink only counts once it is knocked, not where the night put it', () => {
  const o = level.orders[SHERIFF];
  // Just inside reach of the sheriff's circle, but never moved.
  const sim = new Sim({ ...level, glasses: [{ id: 'w1', x: o.x + o.r + 8.5, y: o.y, drink: 'whiskey', owner: 'sheriff' }] });
  settle(sim);
  assert.equal(sim.orders[SHERIFF].served, false);
});

test('a drink like the one ordered, knocked into the circle, serves; a second one is a double', () => {
  const sim = new Sim(level);
  const o = sim.orders[SHERIFF];
  move(sim, 'w1', o.x, o.y);
  move(sim, 'w2', o.x, o.y + 17);
  settle(sim);
  assert.ok(o.served, 'the knocked-in whiskey serves the sheriff');
  assert.ok(o.double, 'the second whiskey in his circle is a double');
  assert.equal(o.tip, 50 + 25 + DOUBLE_TIP, 'perfect (50) + trick shot (25) + double');
  assert.ok(sim.badges.has('Trick shot') && sim.badges.has('Double'));
  assert.ok(sim.events.some((e) => e.t === 'double'));
  assert.equal(glass(sim, 'w1').role, 'served');
  assert.equal(glass(sim, 'w2').second, true);

  // The double knocked out: he keeps his drink, only the double's tip goes.
  move(sim, 'w2', 240, 200);
  settle(sim);
  assert.ok(o.served && !o.double);
  assert.equal(o.tip, 75);
  assert.ok(!sim.events.some((e) => e.t === 'say' && e.text === 'Hey! I had that!'));

  // A double again, then his first drink knocked out: the second one takes its place.
  move(sim, 'w2', o.x, o.y + 17);
  settle(sim);
  assert.ok(o.double);
  move(sim, 'w1', 240, 250);
  settle(sim);
  assert.ok(o.served && !o.double, 'still served by his second whiskey');
  assert.equal(o.tip, 75);

  // His last whiskey knocked out: now he wants another.
  move(sim, 'w2', 240, 200);
  settle(sim);
  assert.equal(o.served, false);
  assert.ok(sim.events.some((e) => e.t === 'say' && e.text === 'Hey! I had that!'));
});

test('a drink of the wrong kind in a circle still does nothing', () => {
  const sim = new Sim({ ...level, glasses: [{ id: 'b1', x: 240, y: 250, drink: 'beer', owner: 'dutch' }] });
  const o = sim.orders[SHERIFF];
  move(sim, 'b1', o.x, o.y);
  settle(sim);
  assert.equal(o.served, false);
});

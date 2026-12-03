// Shots worth sharing (playtest, Dec 2: "a link that replays, then you can try it yourself").
// A pour's moment is what earned the gold slam: a combo, a trick shot, a double or a perfect pour.
// The game is deterministic, so a shared shot is just the night and its pours: replaying the pours
// before it rebuilds the bar exactly as it was, and anyone can try the same shot from there.
import type { Level, NpcId } from './levels';
import { Sim, type Shot, type SimEvent } from './sim';

export type MomentWord = 'COMBO!' | 'TRICK SHOT!' | 'DOUBLE!' | 'PERFECT!';
export interface Moment { word: MomentWord; owner: NpcId }
/** Best first, the same order as the gold slam in the game. */
export const MOMENT_ORDER: MomentWord[] = ['COMBO!', 'TRICK SHOT!', 'DOUBLE!', 'PERFECT!'];

/** The moment in one pour's events, if any. The owner is the customer it was for. */
export function momentOf(events: SimEvent[]): Moment | null {
  let combo = false, trick = false, double = false, perfect = false;
  let owner: NpcId | null = null;
  for (const e of events) {
    if (e.t === 'served') { owner ??= e.owner; trick ||= e.trick; perfect ||= e.quality === 3; }
    if (e.t === 'double') { owner ??= e.owner; double = true; }
    if (e.t === 'combo') combo = true;
  }
  if (!owner) return null;
  const word: MomentWord | null = combo ? 'COMBO!' : trick ? 'TRICK SHOT!' : double ? 'DOUBLE!' : perfect ? 'PERFECT!' : null;
  return word ? { word, owner } : null;
}

/** Plays the pours one by one and returns each pour's moment (null for an ordinary pour). */
export function momentsOf(level: Level, shots: Shot[]): (Moment | null)[] {
  const sim = new Sim(level);
  const out: (Moment | null)[] = [];
  for (const s of shots) {
    if (sim.status !== 'aiming') break;
    sim.events = [];
    sim.playShot({ ...s, tick: Math.max(s.tick, sim.tick) });
    out.push(momentOf(sim.events));
  }
  return out;
}

/** The pour to share from a try: the best kind of moment, the latest one of that kind. */
export function bestMoment(level: Level, shots: Shot[]): { pour: number; moment: Moment } | null {
  const ms = momentsOf(level, shots);
  for (const word of MOMENT_ORDER) {
    for (let i = ms.length - 1; i >= 0; i--) if (ms[i]?.word === word) return { pour: i, moment: ms[i]! };
  }
  return null;
}

/** The bar as it was just before pour `pour`: the earlier pours replayed. */
export function barBefore(level: Level, shots: Shot[], pour: number): Sim {
  const sim = new Sim(level);
  for (const s of shots.slice(0, pour)) {
    if (sim.status !== 'aiming') break;
    sim.playShot({ ...s, tick: Math.max(s.tick, sim.tick) });
  }
  sim.events = [];
  return sim;
}

/** Did this pour, played on the bar before the shared one, make the same shot (same moment, same customer)? */
export function madeShot(level: Level, shots: Shot[], pour: number, target: Moment, attempt: Shot): boolean {
  const sim = barBefore(level, shots, pour);
  if (sim.status !== 'aiming') return false;
  sim.playShot({ ...attempt, tick: Math.max(attempt.tick, sim.tick) });
  const m = momentOf(sim.events);
  return !!m && m.word === target.word && m.owner === target.owner;
}

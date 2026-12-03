// The night's score (L1): the tips you earned, plus a bonus for serving everyone. The same
// function runs in the game and on the server, which replays your pours to check it.
import type { Sim } from './sim';

/** Added to the tips when every customer was served (nobody walked out). */
export const FINISH_BONUS = 50;

/** Everyone served: the night was won and nobody walked out. */
export function servedEveryone(sim: Pick<Sim, 'status' | 'left'>): boolean {
  return sim.status === 'won' && sim.left.size === 0;
}

export function nightScore(sim: Pick<Sim, 'tips' | 'status' | 'left'>): number {
  return sim.tips + (servedEveryone(sim) ? FINISH_BONUS : 0);
}

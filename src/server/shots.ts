// Shared nights: "Copy link to your game" stores a whole try's pours under a short id. The id
// travels in a link to the same night's post (Reddit's share data, no new post), so the link plays
// the whole night, then lets whoever opened it play the night themselves, or try the try's best
// shot from the same bar. The server replays the pours for every claim: the score, the best shot,
// and every "made it".
import type { Level, NpcId } from '../levels';
import type { Shot } from '../sim';
import { bestMoment, madeShot, type Moment, type MomentWord } from '../moments';
import { replay } from '../solver';
import { nightScore } from '../score';
import { sanitizeShots } from './board';

/** The few Redis calls shared shots need (Devvit's client has them; the tests use a fake). */
export interface ShotStore {
  hSet(key: string, fieldValues: Record<string, string>): Promise<number>;
  hGetAll(key: string): Promise<Record<string, string>>;
  hSetNX(key: string, field: string, value: string): Promise<number>;
  hIncrBy(key: string, field: string, value: number): Promise<number>;
  expire(key: string, seconds: number): Promise<void>;
}

export interface SharedShot {
  id: string;
  date: string;
  /** Who made it (their Reddit name). */
  by: string;
  /** The whole try's pours. */
  shots: Shot[];
  /** The try's best shot (index into shots), or -1 when it had none to try. */
  pour: number;
  word: MomentWord | '';
  owner: NpcId | '';
  /** How the try went: its score, and how many of the night's customers were served. */
  score: number;
  served: number;
  orders: number;
  /** People who tried it, and how many of them made it. */
  tried: number;
  made: number;
}

const KEEP_S = 30 * 86400;
const ID = /^[a-z0-9]{8}$/;
const key = {
  shot: (id: string) => `shot:${id}`,
  tried: (id: string) => `shottried:${id}`,
  made: (id: string) => `shotmade:${id}`,
  stats: (id: string) => `shotstats:${id}`,
};
export const isShotId = (id: unknown): id is string => typeof id === 'string' && ID.test(id);

function newId(): string {
  let s = '';
  while (s.length < 8) s += Math.random().toString(36).slice(2);
  return s.slice(0, 8);
}

/** Stores a whole try (the server replays it for the score and the best shot). Returns its id, or null. */
export async function createShot(store: ShotStore, level: Level, date: string, by: string, rawShots: unknown): Promise<string | null> {
  const shots = sanitizeShots(rawShots);
  if (!shots.length) return null;
  const sim = replay(level, shots);
  const kept = shots.slice(0, sim.shots.length); // pours after the night ended never happened
  const best = bestMoment(level, kept);
  let id = newId();
  for (let i = 0; i < 5 && Object.keys(await store.hGetAll(key.shot(id))).length; i++) id = newId();
  await store.hSet(key.shot(id), {
    date, by, shots: JSON.stringify(kept),
    pour: String(best?.pour ?? -1), word: best?.moment.word ?? '', owner: best?.moment.owner ?? '',
    score: String(nightScore(sim)), served: String(sim.servedCount), orders: String(level.orders.length),
  });
  await store.expire(key.shot(id), KEEP_S);
  return id;
}

export async function getShot(store: ShotStore, id: unknown): Promise<SharedShot | null> {
  if (!isShotId(id)) return null;
  const h = await store.hGetAll(key.shot(id));
  if (!h.date || !h.shots) return null;
  const stats = await store.hGetAll(key.stats(id));
  return {
    id, date: h.date, by: h.by || 'a bartender', shots: sanitizeShots(JSON.parse(h.shots)), pour: Number(h.pour),
    word: (h.word ?? '') as MomentWord | '', owner: (h.owner ?? '') as NpcId | '', tried: Number(stats.tried ?? 0), made: Number(stats.made ?? 0),
    score: Number(h.score ?? NaN), served: Number(h.served ?? NaN), orders: Number(h.orders ?? NaN),
  };
}

/**
 * One try at a shared shot: the server replays it on the same bar to see whether it made the same
 * shot. Each player counts once as "tried", and once as "made it" the first time they make it.
 */
export async function recordAttempt(store: ShotStore, level: Level, shot: SharedShot, user: string | undefined, rawAttempt: unknown): Promise<{ made: boolean; tried: number; madeBy: number }> {
  const attempt = sanitizeShots([rawAttempt])[0];
  if (shot.pour < 0 || !shot.word || !shot.owner) return { made: false, tried: shot.tried, madeBy: shot.made };
  const target: Moment = { word: shot.word, owner: shot.owner };
  const made = !!attempt && madeShot(level, shot.shots, shot.pour, target, attempt);
  let tried = shot.tried, madeBy = shot.made;
  if (user) {
    if (await store.hSetNX(key.tried(shot.id), user, '1')) tried = await store.hIncrBy(key.stats(shot.id), 'tried', 1);
    if (made && (await store.hSetNX(key.made(shot.id), user, '1'))) madeBy = await store.hIncrBy(key.stats(shot.id), 'made', 1);
    for (const k of [key.tried(shot.id), key.made(shot.id), key.stats(shot.id)]) await store.expire(k, KEEP_S);
  }
  return { made, tried, madeBy };
}

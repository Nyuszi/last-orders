// Tonight's leaderboard (M1 + M2). Your best try of the day is your score (a worse retry never
// lowers it). The server replays your pours with the game's own simulation, so the score can't be
// faked, and keeps your best pours (a few numbers) for ghost replays later.
import type { Level } from '../levels';
import type { Shot } from '../sim';
import { replay } from '../solver';
import { nightScore } from '../score';

/** The few Redis calls the board needs (Devvit's client has them; the tests use a fake). */
export interface BoardStore {
  zAdd(key: string, ...members: { member: string; score: number }[]): Promise<number>;
  zScore(key: string, member: string): Promise<number | undefined>;
  zRank(key: string, member: string): Promise<number | undefined>;
  zCard(key: string): Promise<number>;
  zRange(key: string, start: number, stop: number, options?: { by: 'rank'; reverse?: boolean }): Promise<{ member: string; score: number }[]>;
  hSet(key: string, fieldValues: Record<string, string>): Promise<number>;
  hMGet(key: string, fields: string[]): Promise<(string | null)[]>;
  expire(key: string, seconds: number): Promise<void>;
}

export interface BoardRow { place: number; name: string; score: number; me: boolean }
export interface Board {
  /** Bartenders on tonight's board. */
  total: number;
  /** Your place (1 = best) and best score tonight, if you're on the board. */
  place?: number;
  best?: number;
  /** Share of the others you beat, 0-100 (M2). */
  better?: number;
  /** The top three, then the two above and below you (M1). */
  top: BoardRow[];
  around: BoardRow[];
}

const KEEP_S = 30 * 86400;
export const boardKey = {
  scores: (date: string) => `lb:${date}`,
  names: (date: string) => `lbnames:${date}`,
  ghosts: (date: string) => `lbghost:${date}`,
};

/** At most this many pours are replayed (a night never has more than a dozen glasses). */
const MAX_SHOTS = 24;
/** Cleans pours sent by a client: numbers only, inside the game's ranges, no spin. */
export function sanitizeShots(raw: unknown): Shot[] {
  if (!Array.isArray(raw)) return [];
  const out: Shot[] = [];
  for (const s of raw.slice(0, MAX_SHOTS)) {
    const o = s as Partial<Shot>;
    const tick = Number(o.tick), angle = Number(o.angle), power = Number(o.power);
    if (![tick, angle, power].every(Number.isFinite)) return [];
    out.push({ tick: Math.max(0, Math.min(1e6, Math.floor(tick))), angle, power: Math.max(0, Math.min(1, power)), spin: 0 });
  }
  return out;
}

/** The score these pours really earn on this night (replayed with the game's own physics). */
export function verifiedScore(level: Level, shots: Shot[]): { score: number; won: boolean } {
  const sim = replay(level, shots);
  return { score: nightScore(sim), won: sim.status === 'won' };
}

/** Records a try. Only a better score replaces your best (L3: the best try of the day counts). */
export async function recordTry(store: BoardStore, date: string, user: string, name: string, score: number, shots: Shot[]): Promise<{ best: number; improved: boolean }> {
  const k = boardKey.scores(date);
  const prev = await store.zScore(k, user);
  const improved = prev === undefined || score > prev;
  if (improved) {
    await store.zAdd(k, { member: user, score });
    await store.hSet(boardKey.ghosts(date), { [user]: JSON.stringify(shots) });
  }
  await store.hSet(boardKey.names(date), { [user]: name });
  for (const key of [k, boardKey.names(date), boardKey.ghosts(date)]) await store.expire(key, KEEP_S);
  return { best: improved ? score : prev!, improved };
}

/** The board as one player sees it: the top three, the two above and below them, and their place. */
export async function boardFor(store: BoardStore, date: string, user?: string): Promise<Board> {
  const k = boardKey.scores(date);
  const total = await store.zCard(k);
  const ascRank = user ? await store.zRank(k, user) : undefined;
  const best = user ? await store.zScore(k, user) : undefined;
  // Places count from the top (zRank counts from the lowest score).
  const placeIdx = ascRank === undefined ? undefined : total - 1 - ascRank;
  const top = await store.zRange(k, 0, 2, { by: 'rank', reverse: true });
  const around = placeIdx === undefined ? [] : await store.zRange(k, Math.max(0, placeIdx - 2), placeIdx + 2, { by: 'rank', reverse: true });
  const aroundStart = placeIdx === undefined ? 0 : Math.max(0, placeIdx - 2);
  const members = [...new Set([...top, ...around].map((r) => r.member))];
  const names = members.length ? await store.hMGet(boardKey.names(date), members) : [];
  const nameOf = new Map(members.map((m, i) => [m, names[i] ?? 'bartender']));
  const row = (r: { member: string; score: number }, place: number): BoardRow => ({ place, name: nameOf.get(r.member)!, score: r.score, me: r.member === user });
  return {
    total,
    place: placeIdx === undefined ? undefined : placeIdx + 1,
    best,
    better: ascRank === undefined ? undefined : total > 1 ? Math.round((100 * ascRank) / (total - 1)) : 100,
    top: top.map((r, i) => row(r, i + 1)),
    // Rows the top three already show are left out of "around you".
    around: around.map((r, i) => row(r, aroundStart + i + 1)).filter((r) => r.place > 3),
  };
}

// ---------------- Test players (playtest, asked for on Dec 2, 2026) ----------------
// A full board to test with: these names fill tonight's board on the listed dates only, and are
// told apart from real players by their "test:" ids and "(test)" names. Remove the date to stop.
export const TEST_BOARD_DATES = new Set(['2026-12-02']);
const TEST_PLAYERS: [string, number][] = [
  ['barkeep_ace', 265], ['dusty_rye', 250], ['tumbleweed', 240], ['saloon_sue', 230], ['colt45', 215],
  ['piano_pete', 205], ['goldrush', 195], ['lucky_lou', 185], ['whiskey_jack', 180], ['sarsaparilla_sam', 170],
  ['two_step', 160], ['high_noon', 150], ['dust_devil', 140], ['prairie_rose', 125], ['spur_rattler', 110],
  ['cactus_kid', 95], ['mesa_mae', 80], ['lone_ranger', 65], ['sundown', 45], ['greenhorn', 25],
];
export async function seedTestPlayers(store: BoardStore, date: string): Promise<void> {
  if (!TEST_BOARD_DATES.has(date)) return;
  const k = boardKey.scores(date);
  if ((await store.zScore(k, 'test:1')) !== undefined) return; // already there
  await store.zAdd(k, ...TEST_PLAYERS.map(([, score], i) => ({ member: `test:${i + 1}`, score })));
  await store.hSet(boardKey.names(date), Object.fromEntries(TEST_PLAYERS.map(([name], i) => [`test:${i + 1}`, `${name} (test)`])));
  for (const key of [k, boardKey.names(date)]) await store.expire(key, KEEP_S);
}

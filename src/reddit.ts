// Everything that only works inside Reddit: tonight's community stats, sharing to the
// comments and Devvit Journeys events. Outside Reddit (a plain web page) all of it quietly
// switches off and the game plays the same.
import { telemetry } from '@devvit/analytics/client/reddit';
import { getShareData, showShareSheet } from '@devvit/web/client';
import type { Shot } from './sim';
import type { Board } from './server/board';
export type { Board, BoardRow } from './server/board';
import type { SharedShot } from './server/shots';
export type { SharedShot } from './server/shots';

export interface NightStats { players: number; clearRate: number; avgTries: number; tries: number[]; streak: number; best: number; score?: number; board?: Board }

let reddit = false;
export const onReddit = () => reddit;

async function call<T>(url: string, body?: unknown): Promise<T | null> {
  try {
    const r = await fetch(url, body === undefined ? { headers: { Accept: 'application/json' } } : {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null;
  }
}

/** Finds out whether the game is running in a Reddit post (its server answers). */
export async function detectReddit(): Promise<boolean> {
  reddit = !!(await call<NightStats>('/api/stats'));
  if (reddit) void safe(() => telemetry.appReady());
  return reddit;
}

async function safe(f: () => Promise<unknown>) {
  try { await f(); } catch { /* telemetry is best-effort */ }
}

// Journeys: a journey is one try at tonight's night.
export const journey = {
  start: () => reddit && void safe(() => telemetry.startJourney()),
  served: (served: number, total: number) => reddit && void safe(() => telemetry.progress({ progress: Math.min(1, served / total), action: 'order_served' })),
  end: (won: boolean, tips: number) => reddit && void safe(() => telemetry.endJourney({ complete: won, game: { win: won, score: tips } })),
  share: () => reddit && void safe(() => telemetry.interaction({ action: 'share_result' })),
};

export function reportResult(r: { tries: number; won: boolean; pours: number; tips: number; help: boolean; shots: Shot[] }): Promise<NightStats | null> {
  return reddit ? call<NightStats>('/api/result', r) : Promise.resolve(null);
}

/** The player's Reddit username (null when logged out), for "Post as u/…". */
export async function fetchMe(): Promise<string | null> {
  return reddit ? (await call<{ username: string | null }>('/api/me'))?.username ?? null : null;
}

/** The exact text "Comment the replay link" would post, shown before the player confirms. */
export async function previewShotComment(id: string): Promise<string | null> {
  return reddit ? (await call<{ text: string }>('/api/shot/comment', { id, preview: true }))?.text ?? null : null;
}

export async function shareResult(text: string): Promise<boolean> {
  return !!(await call<{ ok: boolean }>('/api/share', { text }))?.ok;
}

/** Tonight's leaderboard, or null outside Reddit. */
export function fetchBoard(): Promise<Board | null> {
  return reddit ? call<Board>('/api/board') : Promise.resolve(null);
}

// ---------------- Shared shots ----------------
// "Share this shot" stores the pours up to a try's best moment on the server and opens Reddit's
// share sheet with a link to this same post that carries the shot's id (no new post). Opening the
// link plays the shot, then lets the viewer try it.

/** Stores the whole try (the server replays it for the score and the best shot) and returns its id and link. */
export async function shareShot(shots: Shot[]): Promise<{ id: string; url: string | null } | null> {
  if (!reddit) return null;
  return call<{ id: string; url: string | null }>('/api/shot', { shots });
}

/** Posts the shot's link in the night's comments (as a reply to the pinned comment). */
export async function postShotComment(id: string): Promise<boolean> {
  return !!(await call<{ ok: boolean }>('/api/shot/comment', { id }))?.ok;
}

export function fetchShot(id: string): Promise<SharedShot | null> {
  return reddit ? call<SharedShot>(`/api/shot?id=${encodeURIComponent(id)}`) : Promise.resolve(null);
}

/** One try at a shared shot; the server replays it and answers with the counts. */
export function reportAttempt(id: string, attempt: Shot): Promise<{ made: boolean; tried: number; madeBy: number } | null> {
  return reddit ? call('/api/shot/try', { id, attempt }) : Promise.resolve(null);
}

const SHOT_ID = /^[a-z0-9]{8}$/;
const SHOT_HANDOFF = 'lo-open-shot';
/**
 * The shot id the link carried, if this post was opened from a shared shot. The start screen also
 * leaves it for the game screen (with the time), in case Reddit only gives it to the start screen.
 */
export function sharedShotId(): string | null {
  let d: string | undefined;
  try { d = getShareData(); } catch { /* not inside Reddit */ }
  if (d && SHOT_ID.test(d)) return d;
  try {
    const h = JSON.parse(localStorage.getItem(SHOT_HANDOFF) ?? 'null') as { id: string; at: number } | null;
    localStorage.removeItem(SHOT_HANDOFF);
    if (h && SHOT_ID.test(h.id) && Date.now() - h.at < 10 * 60_000) return h.id;
  } catch { /* storage unavailable */ }
  return null;
}
/** The start screen hands a shared shot's id to the game screen. */
export function handOffShot(id: string) {
  try { localStorage.setItem(SHOT_HANDOFF, JSON.stringify({ id, at: Date.now() })); } catch { /* storage unavailable */ }
}

/** Reddit's share sheet (or copy to clipboard), with a link to this post carrying the shot's id. */
export async function openShareSheet(id: string, title: string, text: string): Promise<boolean> {
  try {
    await showShareSheet({ data: id, title, text });
    return true;
  } catch {
    return false;
  }
}

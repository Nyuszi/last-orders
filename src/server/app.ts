// The Last Orders server on Reddit: serves tonight's night, keeps stats and streaks,
// posts a new night every day and gives moderators a few safety switches.
import express from 'express';
import { context, reddit, redis } from '@devvit/web/server';
import { createTelemetryRouter } from '@devvit/analytics/server/reddit';
import { todayKey } from '../generator';
import { nightNumber } from '../daily';
import { CALENDAR_END, daysLeft, key, nightFor } from './nights';
import { boardFor, recordTry, sanitizeShots, seedTestPlayers, verifiedScore } from './board';
import { createShot, getShot, recordAttempt } from './shots';

export const app = express();
app.use(express.json({ limit: '64kb' }));
app.use(createTelemetryRouter());
const DAY_S = 86400;
const KEEP_S = 30 * DAY_S; // per-player data is kept for 30 days, as the Devvit rules recommend

/** The date this post is for (set when the post is made), or today in UTC. */
function postDate(): string {
  const d = (context.postData as { date?: string } | undefined)?.date;
  return typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : todayKey();
}

// ---------------- Player endpoints ----------------

app.get('/api/night', async (_req, res) => {
  res.json(await nightFor(postDate()));
});

interface ResultReq { tries: number; won: boolean; pours: number; tips: number; help: boolean; shots?: unknown }

/** Called once per finished night attempt. Counts players, clears, tries and streaks. */
app.post('/api/result', async (req, res) => {
  const date = postDate();
  const user = context.userId;
  const r = req.body as ResultReq;
  const tries = Math.max(1, Math.min(99, Math.floor(Number(r.tries) || 1)));
  const stats = `stats:${date}`;
  if (user) {
    const first = await redis.hSetNX(`played:${date}`, user, '1');
    if (first) await redis.hIncrBy(stats, 'players', 1);
    await redis.expire(`played:${date}`, KEEP_S);
    if (r.won && !r.help && (await redis.hSetNX(`cleared:${date}`, user, String(tries)))) {
      await redis.hIncrBy(stats, 'clears', 1);
      await redis.hIncrBy(stats, `tries${Math.min(tries, 7)}`, 1);
      await redis.hIncrBy(stats, 'triesSum', tries);
      // Streak: nights cleared in a row (by UTC date).
      const s = await redis.hGetAll(`streak:${user}`);
      const yesterday = new Date(Date.parse(date + 'T00:00:00Z') - 864e5).toISOString().slice(0, 10);
      const count = s.last === yesterday ? Number(s.count ?? 0) + 1 : s.last === date ? Number(s.count ?? 1) : 1;
      await redis.hSet(`streak:${user}`, { last: date, count: String(count), best: String(Math.max(count, Number(s.best ?? 0))) });
      await redis.expire(`streak:${user}`, KEEP_S);
    }
    await redis.expire(`cleared:${date}`, KEEP_S);
  }
  // The leaderboard (M1 + M2): the server replays the pours with the game's own physics, so the
  // score is the one they really earn, and only your best try of the day counts. A night played
  // with "Show me how" is not ranked.
  let score: number | undefined;
  const shots = sanitizeShots(r.shots);
  if (shots.length) {
    const night = await nightFor(date);
    score = verifiedScore(night.level, shots).score;
    if (user && !r.help) {
      const name = context.username ?? (await reddit.getCurrentUsername().catch(() => undefined)) ?? 'bartender';
      await recordTry(redis, date, user, name, score, shots);
    }
  }
  await seedTestPlayers(redis, date);
  res.json({ ...(await statsFor(date, user)), score, board: await boardFor(redis, date, user) });
});

/** Tonight's board as this player sees it (for opening it again later). */
app.get('/api/board', async (_req, res) => {
  await seedTestPlayers(redis, postDate());
  res.json(await boardFor(redis, postDate(), context.userId));
});

async function statsFor(date: string, user?: string) {
  const s = await redis.hGetAll(`stats:${date}`);
  const players = Number(s.players ?? 0), clears = Number(s.clears ?? 0);
  const streak = user ? await redis.hGetAll(`streak:${user}`) : {};
  return {
    date,
    players,
    clearRate: players ? clears / players : 0,
    avgTries: clears ? Number(s.triesSum ?? 0) / clears : 0,
    tries: [1, 2, 3, 4, 5, 6, 7].map((t) => Number(s[`tries${t}`] ?? 0)),
    streak: streak.last === date || streak.last === new Date(Date.parse(date + 'T00:00:00Z') - 864e5).toISOString().slice(0, 10) ? Number(streak.count ?? 0) : 0,
    best: Number(streak.best ?? 0),
  };
}

app.get('/api/stats', async (_req, res) => {
  res.json(await statsFor(postDate(), context.userId));
});

// ---------------- Score comments ----------------
// Reddit's rules for game scores: a comment is only posted after the player presses a button that
// says so, it is posted from the player's own account, and it is a reply to the post's one
// stickied comment (never a top-level comment), where it's easy to report or delete.

const PIN_TEXT = '**Scores go here.** Finish the night, then tap *Comment my result* on the result card. It posts a reply here from your own account. No spoilers, just your pours and tries.';

/** The post's stickied score comment. Made now if it's missing (an older post, or a pin that
 * failed when the night was posted), so a score never ends up as a top-level comment. */
async function scorePin(postId: string): Promise<string | null> {
  const k = `pin:post:${postId}`;
  const known = await redis.get(k);
  if (known) return known;
  // Nights posted before pins were kept per post keep theirs under the date.
  const date = postDate();
  if ((await redis.get(key.post(date))) === postId) {
    const old = await redis.get(`pin:${date}`);
    if (old) { await redis.set(k, old); return old; }
  }
  try {
    const pin = await reddit.submitComment({ id: postId as `t3_${string}`, text: PIN_TEXT, runAs: 'APP' });
    await pin.distinguish(true);
    await redis.set(k, pin.id);
    return pin.id;
  } catch (e) {
    console.error('could not make the score comment', e);
    return null;
  }
}

/** Who the player is, so the game can say whose account a comment comes from before posting. */
app.get('/api/me', async (_req, res) => {
  res.json({ username: context.username ?? (await reddit.getCurrentUsername().catch(() => undefined)) ?? null });
});

/** "Comment my result": the player's own spoiler-free summary, as a reply to the stickied score comment. */
app.post('/api/share', async (req, res) => {
  const text = String((req.body as { text?: string }).text ?? '').slice(0, 600);
  // Only the game's own share format is accepted, so this can't be used to post arbitrary text.
  if (!/^LAST ORDERS · Night \d+/.test(text)) { res.status(400).json({ error: 'not a Last Orders result' }); return; }
  const parent = context.postId && (await scorePin(context.postId));
  if (!parent) { res.status(503).json({ error: 'no score comment to reply to' }); return; }
  // Reddit markdown joins single newlines into one line; two trailing spaces force a line break.
  const body = text.split('\n').map((l) => l.trimEnd()).join('  \n');
  const comment = await reddit.submitComment({ id: parent as `t1_${string}`, text: body, runAs: 'USER' });
  res.json({ ok: true, id: comment.id });
});

// ---------------- Shared shots ----------------
// "Share this shot": the pours up to a try's best moment, under a short id that rides in Reddit's
// share link (no new post). Whoever opens the link watches it, then tries the same shot.

async function playerName(): Promise<string> {
  return context.username ?? (await reddit.getCurrentUsername().catch(() => undefined)) ?? 'a bartender';
}

/**
 * A link to this post that carries the shot's id. Reddit reads the `devvitshare` query parameter
 * and hands its user data to the game (getShareData). Built here because Reddit's share sheet on
 * desktop copied the subreddit's address without it (playtest).
 */
function shotLink(id: string): string | null {
  const post = context.postId, sub = context.subredditName;
  if (!post || !sub) return null;
  // presentation 1 = EXPANDED: Reddit opens the post straight into the big view (playtest: "can it
  // instantly open the game"); the start screen then goes on to the game by itself.
  const share = JSON.stringify({ path: '', params: {}, hash: '', userData: id, presentation: 1, title: 'Watch the replay' });
  return `https://www.reddit.com/r/${sub}/comments/${post.replace(/^t3_/, '')}/?devvitshare=${encodeURIComponent(share)}`;
}

/** "Copy link to your game": the whole try (the server replays it for the score and the best shot). */
app.post('/api/shot', async (req, res) => {
  const b = req.body as { shots?: unknown };
  const date = postDate();
  const id = await createShot(redis, (await nightFor(date)).level, date, await playerName(), b.shots);
  if (!id) { res.status(400).json({ error: 'no pours to share' }); return; }
  res.json({ id, url: shotLink(id) });
});

/** "Comment the replay link": the replay's link as a reply to the stickied score comment. With
 * `preview`, only answers the exact text, so the game can show it before the player confirms. */
app.post('/api/shot/comment', async (req, res) => {
  const b = req.body as { id?: unknown; preview?: unknown };
  const shot = await getShot(redis, b.id);
  const url = shot && shotLink(shot.id);
  if (!shot || !url) { res.status(404).json({ error: 'no such shot' }); return; }
  const how = shot.served === shot.orders ? 'everyone served' : `${shot.served} of ${shot.orders} served`;
  // Written by the player, from their own account: first person, no name.
  const text = `I played Night ${nightNumber(shot.date)}: ${shot.score}¢, ${how}. Can you beat it?  \n[Watch my replay](${url})`;
  if (b.preview) { res.json({ text }); return; }
  const parent = context.postId && (await scorePin(context.postId));
  if (!parent) { res.status(503).json({ error: 'no score comment to reply to' }); return; }
  const comment = await reddit.submitComment({ id: parent as `t1_${string}`, text, runAs: 'USER' });
  res.json({ ok: true, id: comment.id });
});

app.get('/api/shot', async (req, res) => {
  const shot = await getShot(redis, req.query.id);
  if (!shot) { res.status(404).json({ error: 'no such shot' }); return; }
  res.json(shot);
});

app.post('/api/shot/try', async (req, res) => {
  const b = req.body as { id?: unknown; attempt?: unknown };
  const shot = await getShot(redis, b.id);
  if (!shot) { res.status(404).json({ error: 'no such shot' }); return; }
  res.json(await recordAttempt(redis, (await nightFor(shot.date)).level, shot, context.userId, b.attempt));
});

// ---------------- Daily post ----------------

/** Posts the night for `date` once. Safe to call again: the second call does nothing. */
async function postNight(date: string): Promise<string | null> {
  if (await redis.get(key.paused)) return null;
  const fresh = await redis.set(key.posted(date), new Date().toISOString(), { nx: true });
  if (!fresh) return (await redis.get(key.post(date))) ?? null;
  try {
    const night = await nightFor(date);
    const post = await reddit.submitCustomPost({
      subredditName: context.subredditName!,
      title: `Last Orders · Night ${nightNumber(date)} · ${night.level.title}`,
      entry: 'default',
      postData: { date },
    });
    await redis.set(key.post(date), post.id);
    try {
      const pin = await reddit.submitComment({ id: post.id, text: PIN_TEXT, runAs: 'APP' });
      await pin.distinguish(true);
      await redis.set(`pin:${date}`, pin.id);
      await redis.set(`pin:post:${post.id}`, pin.id);
    } catch (e) {
      console.error('could not pin the share comment', e);
    }
    return post.id;
  } catch (e) {
    await redis.del(key.posted(date)); // let the watchdog try again
    throw e;
  }
}

app.post('/internal/scheduler/daily-post', async (_req, res) => {
  await postNight(todayKey());
  res.json({ status: 'ok' });
});

/** Hourly: if today's post is missing (a failed or skipped run), make it now. */
app.post('/internal/scheduler/watchdog', async (_req, res) => {
  const date = todayKey();
  if (!(await redis.get(key.post(date)))) await postNight(date);
  res.json({ status: 'ok' });
});

app.post('/internal/on/app/install', async (_req, res) => {
  await postNight(todayKey());
  res.json({ status: 'ok' });
});

// ---------------- Moderator menu ----------------

const toast = (text: string, appearance: 'success' | 'neutral' = 'success') => ({ showToast: { text, appearance } });

app.post('/internal/menu/post-tonight', async (_req, res) => {
  const date = todayKey();
  const id = await postNight(date);
  const url = id ? `https://www.reddit.com/r/${context.subredditName}/comments/${id.replace('t3_', '')}` : undefined;
  res.json(id ? { ...toast(`Night ${nightNumber(date)} is up.`), navigateTo: url } : toast('Posting is paused. Use "Resume daily posts" first.', 'neutral'));
});

app.post('/internal/menu/replace-tonight', async (_req, res) => {
  const date = postDate();
  const on = (await redis.get(key.override(date))) === 'fallback';
  if (on) await redis.del(key.override(date)); else await redis.set(key.override(date), 'fallback');
  res.json(toast(on ? `Night ${nightNumber(date)} is back to the generated map.` : `Night ${nightNumber(date)} now uses a handmade night. Players' tries carry on.`));
});

app.post('/internal/menu/toggle-pause', async (_req, res) => {
  const paused = !!(await redis.get(key.paused));
  if (paused) await redis.del(key.paused); else await redis.set(key.paused, '1');
  res.json(toast(paused ? 'Daily posts resumed.' : 'Daily posts paused. Nothing new is posted until you resume.'));
});

app.post('/internal/menu/calendar-status', async (_req, res) => {
  const left = daysLeft(todayKey());
  res.json(toast(left < 60 ? `Only ${left} days of tested nights left (to ${CALENDAR_END}). Time to build more.` : `${left} days of tested nights ready (to ${CALENDAR_END}).`, left < 60 ? 'neutral' : 'success'));
});

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err);
  res.status(500).json({ error: 'server error' });
});

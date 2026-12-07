# Last Orders

A daily trick-shot game for Reddit built with Devvit Web. Players act as a bartender sliding drinks down a bar to land in customers' target circles. A new procedurally generated map releases daily at 00:05 UTC, shared by all players for score comparison.

## Stack

- **Language**: TypeScript
- **Framework**: Devvit Web (Reddit platform), Vite for client build
- **Physics**: matter-js (deterministic fixed-step simulation, shared client/server)
- **Rendering**: Canvas pixel rendering, scaled pixel art
- **Server**: Express on Node.js 22 (Devvit server entry)
- **Storage**: Redis (stats, streaks, daily maps, overrides)
- **Scheduler**: Devvit cron (daily post at 00:05 UTC, watchdog every hour at :17)
- **Build**: `npm run build` (typecheck → vite build → esbuild server bundle)
- **Test**: `npm test` (tsx --test)
- **Solve/Fairness**: `npm run solve`, `npm run fair`, `npm run daily`, `npm run calendar`

## State

The game is playable with core mechanics complete: pour physics (matter-js with custom rail bounces, round-body collision, spin english), daily map generator with solver validation, result card with tips/badges/leaderboard, share-to-comments, moderator menu (replace tonight, pause posts, calendar status), i18n (19 languages), demo hand tutorial, and sound. Last commit `9a9cdc3` (Dec 2026) added demo video tooling, Devpost text, and persistent speech bubbles. Devvit upload/playtest works; app is not published.

## Open questions

- Whether the community story arc (section 8 of DESIGN.md: top comment naming Sunday's customer, player-submitted orders, "Bartender of the Night" flair) is implemented or planned
- Whether streaks and flair ranks (section 8) are wired to Redis
- Whether the handmade fallback map system is fully tested for all edge cases
- How the "shared games" feature (moments.ts, shots.ts) integrates with the Reddit post (devvitshare data vs new posts)
# Develop, test, release

Commands, the local dev server, versions, and machine quirks.

## Commands

```
npm run dev                 # local game at http://localhost:5173 (?date=YYYY-MM-DD picks a night)
npm test                    # all tests (physics tests take ~5 min)
npx tsx --test tests/i18n.test.ts   # translations only (fast)
npm run typecheck
npm run upload              # typecheck + build + devvit upload (bumps the version)
npx devvit install r/last_orders_saloo_dev last-orders-saloon@<version>
npx devvit logs r/last_orders_saloo_dev last-orders-saloon --since=1d
npx devvit list installs    # which version the test sub runs
```

- Full `npm test` took over 10 min on 26 Nov: the "two weeks of daily maps" test also proves combos. The "~5 min" may be newer.
- Calendar and lessons commands: see [gameplay.md](gameplay.md), "Changing physics".

## Release

- Release = `npm run upload`, then `devvit install` on the test sub. **Never `devvit publish`.**
- Ask the user before each ship.
- A tester seeing an old bug: check `npx devvit list installs` first. The test sub once sat on 0.0.11 after two uploads.
- Uploaded and installed versions stay live with the PC off. `devvit playtest` stops when the PC restarts.
- When other chats leave uncommitted changes in the folder, release from a clean `git worktree` of the commit (`npm run build`, then `npx devvit upload`) so their work doesn't ship. Remove the `node_modules` junction before `git worktree remove`.

## Logs

- `devvit logs` is flooded with "Telemetry event dropped … playtest app versions" lines (Journeys aren't recorded for unpublished versions). Filter them out with `grep -v`.

## Local dev server

- Resets progress and "seen" flags on every reload, so the first-visit demo always plays.
- Outside Reddit there's no scoreboard, comments or login.
- Dev-only hooks on `window.__lastOrders`: `result()`, `board(b)`, `boardLoading()`, `pour(angle, power)`, `sim()`, `status()`, `aim()` (current aim angle).
- A dev-only autopilot in `src/main.ts` plays given pours (used by the demo video).
- Sharing or stats tests must be logged in: a logged-out view sends no `userId`/`username` (looked like a bug).

## Browser testing

- Mute first (see [rules.md](rules.md)).
- The built-in browser pane runs no animation frames while hidden: show the pane before testing anything animated.
- The built-in browser's emulated window resize fires no `resize` event; dispatch one by hand when testing layout.
- Launch config `cutout` serves the art cut-out tool (see [art.md](art.md)).

## Stack and versions

- TypeScript, no game engine. Devvit Web, hand-written Canvas 2D (`src/render.ts`), Matter.js physics (`src/sim.ts`), Vite + esbuild, Express server, tests on Node's built-in runner via `tsx`.
- From `package.json`: `@devvit/web` and `devvit` 0.15.4 (pinned), `matter-js` 0.20.0, `express` 5.3.0, `vite` ^8.3.8, `typescript` ^7.0.2, `esbuild` 0.28.2, server target `node22`.

## Machine (Windows PC)

- Node 24.22.3, installed from the nodejs.org MSI (`winget` is not on this PC). Node 20 broke the build (TypeScript 7 bin) and the `tests/*.test.ts` glob in `npm test`.
- `npx tsx -e "…"` hangs on this machine: put the code in a script file.
- There is no `python`; use `node`.
- Absolute `/home/user/...` imports in `scripts/research/*.ts` were fixed.
- `scripts/calendar.ts` uses `fileURLToPath` (it broke on Windows paths).

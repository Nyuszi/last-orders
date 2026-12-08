# Code map

Which file does what, and how the screen is laid out. Check the code for exact current details.

## Client

- `src/main.ts`: the game UI. Result card, share flow, confirm sheet (`confirmComment`), menu, demo hand, autopilot (dev only), relative aiming, `fitStamp`, `howToHint`, sound hook-up (`EVENT_SFX`, `playEvent`, `OWN_SOUND`).
- `src/render.ts`: canvas renderer. Aim line (`drawGuide`), speech bubbles kept inside the visible bar (`setHiddenEdge`), Japanese/Chinese bubbles wrap between characters. Exports `smoothShaded` for sprite refs.
- `src/sim.ts`: deterministic physics, shared with the server, which replays every score and shared game. **Don't change it lightly**: the calendar and the solutions depend on it. See [gameplay.md](gameplay.md).
- `src/solver.ts`: `findCombo`, `hasCombos`, `findSolution`.
- `src/generator.ts`: map generator, `placeBowl`.
- `src/levels.ts`: handmade levels (Night 2's bowl spot).
- `src/daily.ts`: daily map serving, intro scene lines (`sceneFor`, `withScene`).
- `src/score.ts`: score rules from the UI overhaul (see [ui.md](ui.md)).
- `src/audio.ts`: sound effects, music, vibration (`buzz`, `hum`, `unlock`). See [audio-haptics.md](audio-haptics.md).
- `src/i18n.ts` + `src/i18n/<lang>.ts`: translations. See [i18n.md](i18n.md).
- `src/moments.ts`: shared games (with `src/server/shots.ts`).
- `src/assets/portraits/*.webp`: portraits, loaded automatically. `src/assets/music/`: music + `CREDITS.md`.
- `index.html` (game, entrypoint `game`), `splash.html` (inline launch card, entrypoint `default`).

## Server

- `src/server/app.ts`: Devvit server. Daily post + watchdog, scoreboard, score comments (`scorePin`), shared shots, moderator menu. See [reddit.md](reddit.md).
- `src/server/board.ts`: scoreboard. `src/server/shots.ts`: shared shots.

## Data and scripts

- `public/nights.json`, `calendar/`: the tested daily maps, built a year ahead with `npm run calendar`.
- `scripts/solutions.ts`: "Show me how" lessons (`npm run solutions`).
- `scripts/calendar.ts`: calendar build.
- `scripts/video/`: demo video tooling. See [video.md](video.md).
- `scripts/sprite-sheet.ts`: sprite tooling. See [art.md](art.md).

## Tests

`tests/`: `physics` (aim line within 0.5°), `bonus` (bonus-only pours, lessons skip the hat), `walkout`, `daily` (scene lines), `i18n`, `board`, `shots`, `generator`, `fairness`, `double`.

## Layout

From the 20 Nov setup chat; the UI overhaul changed it since (see [ui.md](ui.md)).
- The inline post is a launch card (`splash.html`, entrypoint `default`). Play opens the game in Reddit's expanded view (entrypoint `game`, `requestExpandedMode`).
- Desktop: side column + full-height bar. Phones: one-line header, one-row orders, meter in the bottom bar, empty floor edges cropped (`FLOOR_CROP`).
- On phones the canvas is wider than what's visible (floor edges cropped), so anything clamped to the canvas edge can be cut off.
- Pours-left count: `.bottles.many` shrinks long rows; compact side panel on short landscape screens.

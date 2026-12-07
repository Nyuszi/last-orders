# Decisions

## 2026-12-07 Platform: Reddit Devvit Web
Chosen for native Reddit integration (daily posts, comments, mod menu, Redis, scheduler, Journeys analytics). Inferred from devvit.json and package.json dependencies.

## 2026-12-07 Framework: TypeScript + Vite + Devvit
Client built with Vite, server bundled with esbuild for Node 22. Inferred from package.json scripts and devvit.json server entry.

## 2026-12-07 Physics: matter-js with custom collision
Deterministic fixed-step (1/60s) simulation shared by client and server. Custom rail bounces (80% brass, 12% timber), 40-sided round bodies, hand-resolved circle-circle collisions, swept hits for grazes. Inferred from DESIGN.md sections 6, 7, 9 and src/sim.ts, src/render.ts.

## 2026-12-07 Rendering: Canvas pixel art at fixed resolution
Bar drawn into 195×300 pixel image, scaled up with nearest-neighbor to keep pixels square. Pixel fonts (Silkscreen, Pixelify Sans). Inferred from DESIGN.md section v4 and src/render.ts, src/style.css.

## 2026-12-07 Daily content: UTC date-seeded deterministic generator
Same map for all players on a given UTC date. Weekday difficulty arc (Mon easy → Sat hard, Sun showpiece). Solver validates each candidate (up to 20 variations); handmade fallback if none pass. Inferred from DESIGN.md section 9b and src/generator.ts, src/solver.ts, src/daily.ts.

## 2026-12-07 Server validation: replay submitted pours
Server re-runs pours from client to verify scores, prevent cheating. Best try stored per user per day for leaderboard. Inferred from DESIGN.md section 9 and src/server/board.ts, src/server/shots.ts.

## 2026-12-07 Controls: Drag aim + pull strength + optional spin (removed in v9)
Drag anywhere on bar to aim; pull tap knob for power; tap glass corner for spin. Spin removed in v9 (only needed for 1 order in 396 nights). Keyboard: Q/E aim, Space pull, Esc cancel. Inferred from README.md and DESIGN.md v9.

## 2026-12-07 Localization: 19 languages via i18n files
Strings in src/i18n/*.ts with language picker. Inferred from DESIGN.md v9 and src/i18n.ts, src/i18n/ directory.

## 2026-12-07 Sharing: devvitshare data on existing post
Shared games replay on same post using Reddit's devvitshare mechanism (no new posts). Server stores pours under 8-letter ID. Inferred from DESIGN.md v9 section "Share your game" and src/moments.ts, src/server/shots.ts.

## 2026-12-07 Moderator tools: Menu items in subreddit/post context
Replace tonight, pause/resume posts, calendar status. Inferred from devvit.json menu section and src/server/app.ts.
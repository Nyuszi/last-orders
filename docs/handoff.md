# Last Orders: handoff notes

Everything a new chat needs to pick up this project. Read this first, then `docs/brief.md` (stack and state), `DESIGN.md` (game design) and `SETUP.md` (first-time Devvit setup).

Last updated: 7 Dec 2026, live version **0.0.24**, `main` at `c02d172`.

## The project in one paragraph

A daily skill game for Reddit (Devvit Web). You're the bartender: drag sideways on the bar to aim, pull the beer tap to set strength, let go to slide the drink into the ordering customer's circle. Missed drinks stay on the bar (trick shots, combos). A new tested map is posted every day at 00:05 UTC, the same for everyone, with a result card, scoreboard and shareable replays. 19 languages. Entered in **Reddit's Game of the Day Hackathon** on Devpost (deadline **8 Dec 2026**).

## Links

| What | Where |
|---|---|
| Test subreddit (public) | https://www.reddit.com/r/last_orders_saloo_dev/ |
| Judges' test post | https://www.reddit.com/r/last_orders_saloo_dev/comments/1yeoqyc/last_orders_night_7_straight_pour/ |
| App page | https://developers.reddit.com/apps/last-orders-saloon |
| Devpost entry (submitted) | https://devpost.com/software/last-orders-3skz7y |
| Devpost edit | https://devpost.com/submit-to/31644-reddit-s-game-of-the-day-hackathon/manage/submissions/1313656-last-orders/project_details/edit |
| Demo video (public) | https://www.youtube.com/watch?v=C8jRW0HREJ4 |
| Code | https://github.com/Nyuszi/last-orders |
| Reddit account | u/No-Adhesiveness-5356 (Devvit CLI is logged in as this) |

## Status (7 Dec 2026)

Done:
- Devpost submitted: story, tagline, video, links, gallery captions, judges' test post (Night 7). Text kept in `submission/DEVPOST.md`.
- Devvit feedback survey submitted (needed for the Feedback Awards prize).
- Subreddit is public. Member count not checked (it's a private test sub, surely under 200).
- Reddit app review (score comments) answered and fixed in 0.0.23/0.0.24. Waiting for their reply.

Open:
- The user should revoke the two API keys pasted in the chat (OpenAI, OpenRouter).
- Optional: the five Devpost gallery images show the old UI (only captions were updated).
- If the Reddit reviewers reply with more requests, fix and release (see "Releasing").

## Rules and preferences

- **Never run `devvit publish`.** The hackathon wants apps unpublished until it ends. Releasing means `npm run upload` plus `devvit install` on the test sub.
- **Mute the game before testing it in a browser:** `localStorage['lo-sound-on'] = '{"music":false,"sfx":false}'` on the localhost:5173 origin, then reload.
- Git: work on a short branch, fast-forward `main`, push. Other sessions (the PM system) also push to `main`, so `git fetch` and rebase before pushing. End commit messages with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Keys: never write API keys to files. `scripts/video/narrate.mjs` reads them from the environment only.
- The user wants things done, not questions: decide sensible defaults, ask only for real decisions (money, publishing, personal facts).
- Reddit (reddit.com and developers.reddit.com) is **blocked** for both the built-in browser and Claude in Chrome. Use the Devvit CLI (`npx devvit logs`, `npx devvit list installs`) or ask the user for links and screenshots.
- Files use CRLF line endings; git warnings about LF/CRLF are harmless.

## Running, testing, releasing

```
npm run dev                 # local game at http://localhost:5173 (?date=YYYY-MM-DD picks a night)
npm test                    # all tests (physics tests take ~5 min)
npx tsx --test tests/i18n.test.ts   # translations only (fast)
npm run typecheck
npm run upload              # typecheck + build + devvit upload (bumps the version)
npx devvit install r/last_orders_saloo_dev last-orders-saloon@<version>
npx devvit logs r/last_orders_saloo_dev last-orders-saloon --since=1d
```

The local dev server resets progress and "seen" flags on every reload (so the first-visit demo always plays). Outside Reddit there's no scoreboard, comments or login; `window.__lastOrders` has dev-only hooks (`result()`, `board(b)`, `boardLoading()`, `pour(angle, power)`, `sim()`, `status()`).

## Code map (what changed in this chat)

- `src/main.ts`: the game UI. Result card, share flow, confirm sheet, menu, demo hand, autopilot (dev only).
- `src/render.ts`: canvas renderer. Speech bubbles stay inside the visible part of the bar (`setHiddenEdge`), and Japanese/Chinese bubbles wrap between characters.
- `src/sim.ts`: deterministic physics. Shared with the server, which replays every score and shared game. Don't change it lightly: the calendar and the solutions depend on it.
- `src/server/app.ts`: Devvit server. Daily post + watchdog, scoreboard, score comments, shared shots, moderator menu.
- `src/i18n.ts` + `src/i18n/<lang>.ts`: translations (see below).
- `scripts/video/`: demo video tooling (see below).
- `public/nights.json`, `calendar/`: the tested daily maps (built a year ahead with `npm run calendar`).

### Translations (i18n)

- English text in the code is the key: `t('Start over')`, with `{values}`: `t('Cracked it on try {n}', { n })`. Missing lines fall back to English.
- Static page text uses `data-i18n` (its own text) or `data-i18n-attr="aria-label"`.
- 19 languages: en, id, de, es, fr, it, hu, nl, pl, pt (Brazil), ro, vi, tr, ru, uk, hi, zh (Simplified), ja, ko. Arabic, Persian and Urdu are left out (right-to-left needs a mirrored layout).
- Language: the player's saved choice, else the first of the device's languages the game has, else English. Picker: menu (☰) → globe row.
- `tests/i18n.test.ts` fails if any language misses a line, keeps an unused line, or changes the `{values}`. Adding a `t('…')` line means adding it to all 18 files.
- Customer names stay English except where noted per language (Sheriff is translated; "OLD PETE" stays English in Latin scripts because longer names clipped on phones).
- Reddit comments stay English on purpose: the server only accepts the English share format (`LAST ORDERS · Night N…`).

### Score comments (Reddit's review rules)

Required by Reddit: post as the user only after an explicit button, make clear it's from their account and what will appear, and reply to the post's single stickied comment.
- Buttons: "Comment my result" and "Comment the replay link". Both open a confirm sheet (`confirmComment` in main.ts) showing the exact comment, "from your account u/name", and posting only on "Post as u/name".
- Hidden when logged out (the game fetches `/api/me` once at start).
- Server: `scorePin(postId)` always finds or creates the stickied comment (`pin:post:<postId>` in Redis, older posts under `pin:<date>`). Never a top-level comment.
- Outside Reddit, "Share" copies the text instead.

### Answers to open questions in docs/brief.md

- Streaks are tracked on the server (Redis `streak:<user>`) but **not shown** to players anymore.
- Shared games don't make new posts: the replay id rides in Reddit's share link (`devvitshare` user data → `getShareData()`), on the same night's post.
- The community story arc and flair ranks (DESIGN.md section 8) were not checked in this chat.

## Demo video (`submission/last-orders-demo.mp4`, not in git)

47 s, 1080×1920, real gameplay, captions, Callum's narration (ElevenLabs v3 via OpenRouter), "Lasso Lady" CC0 music. Shot list and reasons in `submission/VIDEO.md`. To redo it (needs `npm run dev` and Google Chrome, nothing to install):

```
node scripts/video/capture.mjs                      # records the clips into scripts/video/out/
node scripts/video/narrate.mjs lines callum western # needs OPENROUTER_API_KEY and TTS_MODEL=elevenlabs/eleven-v3
node scripts/video/render.mjs                       # -> submission/last-orders-demo.mp4
node scripts/video/render.mjs --vbr=1400000 --name=last-orders-demo-upload   # under 10 MB, for browser upload
node scripts/video/mp4-frames.mjs submission/last-orders-demo.mp4           # frame timing check
```

- The pours are real ones found with `scripts/video/find-shots.ts` and checked with `robust.ts`; the dev-only autopilot plays them.
- The cut, captions and narration timing are at the top of `scripts/video/compose.js`.
- Headless Chrome via the DevTools protocol (`cdp.mjs`); encoding is Chrome's MediaRecorder (MP4). Frames go out on every second 60 Hz refresh, which keeps the timing even.
- The YouTube upload was the smaller copy (the Chrome upload tool takes files under 10 MB).

## Gotchas learned the hard way

- The pixel font Silkscreen has capitals only, no "…", and its full stop looks like a dash. Captions avoid them; usernames use Pixelify Sans.
- Long translations of stamps ("TRICK SHOT!") overflowed phones; `fitStamp` in main.ts now shrinks any stamp to fit.
- On phones the canvas is wider than what's visible (the floor edges are cropped), so anything clamped to the canvas edge can be cut off.
- `devvit logs` is flooded with "Telemetry event dropped … playtest app versions" lines (Journeys aren't recorded for unpublished versions). Filter them out with `grep -v`.
- The OpenAI account had no API credits. OpenRouter worked for ElevenLabs voices, but Gemini voices failed for lack of purchased credits.

## From the gameplay, physics and haptics chat (26 Nov – 7 Dec 2026)

Commits `9540467`, `e791bc3`, `f2b0222`, `0fac11c`, `d2343ac`, `fd26254`, `86ea96b` (released as 0.0.12–0.0.16). Later chats built on top; numbers below are from that time.

### Built
- **+1 glass for a perfect serve** (`sim.extraPours`, `extra` event, "+1 GLASS" float, glowing glass in the row).
- **Combo**: one pour that earns the peanuts or cards bonus and serves a drink pays `COMBO_TIP` (30¢) + "Combo" badge. A bonus-only pour still counts but uses a glass.
- **Every bonus can be combo'd**: `placeBowl` in `src/generator.ts` (pool cut shot: 25–65° cut, drink's bounce within 8° of an order, using the same bounce formula as the physics); `findCombo` / `hasCombos` in `src/solver.ts` (aim in 0.25° steps, ±14°); the calendar only keeps nights where `hasCombos` passes. Structure check: the bowl starts at least `bonus.r + 22` from Pete's spot.
- **Round hitboxes + exact aim line** (`src/sim.ts`): round bodies are 40-gons (`roundBody`, `ROUND_SIDES`); round-on-round hits resolved by hand at the moment the true circles touch, along the line of centres (`roundHit`); grazes between steps still count (`sweptHits`). `drawGuide` in `src/render.ts` finds the first touch analytically and its stubs use the same formulas (bounce 0.9, brass cushion e/grip, spin english). Guarded by `tests/physics.test.ts` (within 0.5°).
- **"Show me how" lessons play the combos** and never touch the sheriff's hat: `scripts/solutions.ts` (`findCombo` options `from`, `clean`; `findSolution` option `prefix`). Guarded by a test in `tests/bonus.test.ts`.
- **Fixes**: a customer who walked out never gets an order reopened (`tests/walkout.test.ts`); crash when the hat slid off the bar after a warning (removed twice); `scripts/calendar.ts` broke on Windows paths (now `fileURLToPath`); pours-left count no longer clipped (`.bottles.many` shrinks long rows; compact side panel on short landscape screens).
- **Phone vibration** (`src/audio.ts`): `buzz()` for events (release kick, clinks, spills, serve/perfect/bonus/combo patterns, sheriff warning/walk-out; Pete's slap removed on request), `hum()` while pulling the tap. On/off in the sound menu (saved in `lo-sound-on` as `vib`), shown only on touch screens with `navigator.vibrate`.
- **Relative aiming** (`src/main.ts`): drag sideways anywhere on the bar turns the aim from where it is, `AIM_PER_UNIT = 0.7 / 250` (30% finer than pointing mid-bar was); a tap explains an item and leaves the aim. Old "Touch the bar to aim" hints are reworded on display (`howToHint`).

### Decisions and why
- Perfect = +1 glass was the user's pick over "every score refunds a glass".
- Pull vibration is pulse-width over a 20 ms period (40% on at the top, solid buzz from ~60% of the pull): web vibration is on/off only, and slower pulses (3 ms on / 44 off) felt like ticking.
- Aim line keeps a 0.05-unit `GRAZE` tolerance: thinner grazes are float noise in the physics.
- Night 2's bowl moved for a combo (205,456 at the time; check `src/levels.ts` for the current spot).

### Unfinished or untested
- Vibration never confirmed on a real Android phone inside the Reddit app (an embedded frame may block `navigator.vibrate`). Hum strength may need tuning.
- **iPhone (Reddit app): no vibration is possible.** WebKit has no Vibration API and Devvit 0.15.4 has no haptics API (checked `node_modules/@devvit`). The only workaround is the iOS 18 `<input type="checkbox" switch>` haptic tick (light clicks, likely only right after a touch, may not work in the Reddit app). Offered, not built; no decision from the user.
- Daily nights' "Show me how" (from the calendar) finishes the night but doesn't play the combos.

### Preferences learned
- The user relays tester reports (often in Hungarian) and wants to feel changes on a phone: after each fix they say "ship it" = push, `npm run upload`, `devvit install` on the test sub. Ask before each ship.
- Prefers a steady, building feel over pulses/ticks in haptics.

### Gotchas
- Any change to `src/sim.ts` physics: rebuild the calendar (`npm run calendar -- build <from> <to>`, then `pack`), regenerate lessons (`npm run solutions`), and rerun the combo tests (a handmade bowl may need moving). Don't edit `src/sim.ts` or `src/solver.ts` while a calendar build runs: each date's worker loads the source fresh.
- Matter's `Bodies.circle` caps sides at the radius (a bowl got 13 sides whatever `maxSides` says); use `roundBody`.
- A tester seeing an old bug: check `npx devvit list installs` first. The test sub sat on 0.0.11 after two uploads.
- `npx tsx -e "…"` hangs on this machine; put the code in a script file. There is no `python`; use `node`.
- The built-in browser pane runs no animation frames while hidden: show the pane before testing anything animated.
- `window.__lastOrders` also has `aim()` (current aim angle), missing from the hook list above.
- On 26 Nov the full `npm test` took over 10 min: the "two weeks of daily maps" test also proves combos. The "~5 min" above may be newer.

## From the stack questions chat (26 Nov – 7 Dec 2026)

A short Q&A chat; nothing was built or changed in the code.

- Answered "what framework and language": TypeScript, no game engine. Devvit Web, hand-written Canvas 2D (`src/render.ts`), Matter.js physics (`src/sim.ts`), Vite + esbuild, Express server, tests on Node's built-in runner via `tsx`. Matches the Stack section of `docs/brief.md`.
- Exact versions not written elsewhere (from `package.json`): `@devvit/web` and `devvit` 0.15.4 (pinned), `matter-js` 0.20.0, `express` 5.3.0, `vite` ^8.3.8, `typescript` ^7.0.2, `esbuild` 0.28.2, server target `node22`.
- No contradictions with this file or the brief found.

## From the setup, Reddit launch and playtest-fixes chat (20 Nov – 7 Dec 2026)

The first chat on the user's PC: setup, first Reddit upload, Devpost draft, GitHub repo, and the first round of friends' playtest fixes. Later chats built on all of it; check the code for the current state.

### Built or changed
- Setup: Node 24.22.3 installed from the nodejs.org MSI (`winget` is not on this PC). Node 20 broke the build (TypeScript 7 bin) and the `tests/*.test.ts` glob in `npm test`. Fixed absolute `/home/user/...` imports in `scripts/research/*.ts`.
- App renamed `last-orders` → `last-orders-saloon` (name taken). The first upload auto-created r/last_orders_saloo_dev **as private**; the user made it public on 22 Nov.
- Layout: inline post is a launch card (`splash.html`, entrypoint `default`); Play opens the game in Reddit's expanded view (entrypoint `game`, `requestExpandedMode`). Desktop: side column + full-height bar; phones: one-line header, one-row orders, meter in the bottom bar, empty floor edges cropped (`FLOOR_CROP`).
- Server fixes: share comments keep line breaks; "calendar status" counted 0 days before Dec 1 (`daysLeft`); shares name the player (`— poured by **name**`, bold, not `u/name`, so no mention ping). `permissions.journeys: true` added.
- Gameplay fixes from friends' first playtest (commits `6d0560f`, `4df3022`, `2f68378`, `ee1c93a`): longer pull + dead zone + smoothed aim, cancel by sliding back, sheriff warns once before walking out (`hatWarned`), how-to overlay that blocks the first tap and plays a real demo pour on a copy of the bar, item labels, "?" toggle, spin hidden on phones, bonus-only pours log 🥜/🃏 not ❌ (`tests/bonus.test.ts`), meter display-only.
- Content: 24 rotating intro scene lines picked at serve time (`sceneFor`/`withScene` in `src/daily.ts`, `tests/daily.test.ts`), so stored calendar maps and hashes stay untouched. "Tonight: N bartenders" text removed from the cards (stats still recorded).
- Art: 7 missing portraits + sheriff redrawn with brown hair and mustache, same poses (`8620406`). Portraits load automatically from `src/assets/portraits/*.webp`. Python-free cut-out tool `art/cutout-server.mjs` + `art/cutout.html` (launch config `cutout`); `art/gallery-fix.html` repainted the sheriff in the Devpost cover/regulars images.
- Sprite tooling: `scripts/sprite-sheet.ts` writes `art/sprite-sheet.svg`, `art/sprite-prompts.html`, `art/SPRITE_PROMPTS.md` and `art/sprite-refs/*-ref.png`; `art/sprite-preview.html` shows a new sprite at game size. `smoothShaded` is exported from `src/render.ts` for the refs.
- GitHub repo `Nyuszi/last-orders` created (public). Devpost draft filled, captions rewritten in a casual voice, Feedback Awards opt-in ticked.
- 11 Google Calendar reminders (21 Nov – 17 Dec) in the user's calendar; dates match the original plan, not later changes.

### Decisions and why
- Keep the chunky pixel style. A high-res top-down sheriff was mocked up in the game and clashed with the other art; a straight-down view hid the face. New sprite prompts redraw a blown-up reference of the current sprite on the same grid, because words alone made Gemini draw portraits.
- Sheriff has no hat in his bar sprite: his hat lies on the bar as its own item.
- UI fixes never touch physics, so every tested calendar map stays valid.
- Uploaded + installed versions stay live with the PC off; `devvit playtest` stops when the PC restarts.

### Unfinished or untested
- Sprite redraw: handed to a side session (`sprite-redraw`); two rejected sheriff tries are in `art/new-sprites/`. Check what it shipped.
- Physics only checked in Chrome and Android Chrome; Safari/Firefox not checked in this chat.
- The old Phoenix-Wright-like sheriff is still in the first commit's history on GitHub. Old portrait backups are local only (`art/new/out/`, gitignored).
- `.gitignore` keeps `PLAN.md`, `submission/CHECKLIST.md`, `art/PORTRAIT_PROMPTS.md`, `art/MISSING_PORTRAITS.md` out of the public repo (they discuss the IP resemblance).

### Preferences learned
- Show a mockup in the real game before any style change; the user judges by eye.
- "Commit and push" after each change; often "push it to Reddit" = upload + install.
- Reddit display name stays "nyuszi"; no work on making the account look less like a bot.
- Wants copy-paste prompts with nothing to fill in.

### Gotchas
- Images the user sends **while a turn is running** arrive only as pictures, not files; ask them to resend between turns or save into the folder.
- Sharing or stats tests must be logged in: a logged-out view sends no `userId`/`username` (looked like a bug).
- The built-in browser's emulated window resize fires no `resize` event; dispatch one by hand when testing layout.
- `curl` to reddit.com JSON is blocked too (bot wall), not only the browsers.

### Contradictions with this file
- "Status" says the subreddit is "a private test sub": it is public since 22 Nov (created private by Devvit).

## From the sound design chat (24 Nov 2026)

Commit `d011aad` (sound). Later chats built on top (vibration, menu), so check the current code for exact placement.

### Built
- **Sound effects** in `src/audio.ts`: synthesized in code with Web Audio, NES-style (12.5/25/50% pulse, triangle, 15-bit shift-register noise). No sound files. One fixed sound per interaction: buttons, help open/close, night pick, spin, aim tick (every 3°), tap grab, tap ratchet (every 10% of the pull, pitch rises), cancel, pour (pitch follows strength), clink, brass bank, thud, spill, smash, serve, perfect, trick, peanuts, cards, sheriff warn/walk-out, Pete's slap, speech blip, portrait cut-in, win and lose jingles.
- Hook-up in `src/main.ts`: `EVENT_SFX` / `playEvent` map sim events to sounds; a document click listener gives every button the click sound, except buttons with their own sound (`OWN_SOUND`, night buttons); `aimTick()` and `pullTick()` for the aim and tap ratchets.
- **Music**: "Lasso Lady (seamless loop)" by congusbongus, CC0, `src/assets/music/lassolady_4.ogg` (917 KB), imported with `?url` so Vite bundles it. Credits in `src/assets/music/CREDITS.md`.
- Players only get **Music on/off** and **Effects on/off** (saved in `lo-sound-on`), behind a pixel speaker icon (`.snd-icon` in `index.html`; turns red with an ✕ when both are off).

### Decisions and why
- Effects are synthesized, not downloaded: no licences, no bytes, and they match the 8-bit look.
- The user picked each sound from 4 versions in a temporary picker; only their pick was kept and the other versions were deleted. Players can't change sounds, by the user's rule.
- Volumes are the user's picks: `MUSIC_VOL = 0.05`, `SFX_VOL = 0.1`.
- 3 other CC0 tracks were tried and dropped to save 5.3 MB: [My Street](https://opengameart.org/content/my-street), [Upbeat Chiptune Theme](https://opengameart.org/content/upbeat-chiptune-theme), [Cunning plan](https://opengameart.org/content/cunning-plan-short-seamless-loop).

### Unfinished or untested
- Sounds never checked on a real phone or inside the Reddit app.
- Music is OGG Vorbis: may not play on iPhones before iOS 17 (untested). Effects still work there.

### Gotchas
- Browsers start sound only after the first tap or key press (`unlock()` in `src/audio.ts`). Music and the audio context pause on `visibilitychange`.
- The same sound within 45 ms plays once (pile-ups). Fast-forwarded replays (`fast` in the main loop) are silent.
- OpenGameArt returns HTTP 403 to WebFetch, but the built-in browser can read it (`fetch()` from a page on opengameart.org works).
- The user approves each file download before it happens.

## From the sprite redraw chat (24 Nov – 26 Nov 2026)

Replaced the game's pixel-art sprites with Gemini-made art, plus animations and puddle effects. Released as 0.0.5–0.0.11 at the time; later chats (UI overhaul `119b1c0`) built on top, so check the code for exact placement.

### Built
- **Customers** (`62d0332`): `src/assets/sprites/npc-<id>.png`, 32×28, facing down; the renderer turns them toward the counter. Hands sit on the rail and stop short of the play area (`HAND_EDGE_LEFT/RIGHT` in `src/render.ts`; image padding found automatically). Missing image = old map.
- **Old Pete** (`c46592f`, hole fix in `70c5fdb`): `npc-pete-lean/slip/drop.png` (asleep, head down on the bar, startled). Head stays down while the arm reaches out, startled until it's back; white impact star + sparks when his head hits the bar. Slap arm is `pete-arm.png` (48×10), trimmed to end at his shoulder, mirrored for the left side, drawn 2 px lower than centred.
- **Animations** (`70c5fdb`): `anim-<id>-drink-1..3.png` (sheriff, Dutch, Lavinia, Two-Fist) and `anim-pete-peanuts-1..3.png`. Driven from game state each frame (`syncAnims`): a customer drinks in a loop while an order is served, until a later pour knocks the glass out; Pete eats while the bowl sits in his spot.
- **Bar items** (`0e3a0af`, `285649b`): `item-<name>.png`, drawn centred at their own size (`setItemImage`/`drawItem`): hat 18×13, peanuts 18×13 (also in Pete's dream bubble), tap 11×13, tip jar 14×13, ace 8×8, cards 16×12 (hand-drawn by Claude after Gemini tries blurred), glasses ~14×14 (sarsaparilla = rye recoloured). Knocked-over glass (`item-tipped.png`, 18×10) is recoloured per drink and turned the way it fell (`tippedArt`).
- **Glasses at 2/3-size pixels** (`6eadc19`): drawn on a finer layer (`FINE = 6`× the buffer, `GLASS_PX = 4`), so ~14 px art comes out 9–10 game px, matching the hit size. Everything drawn after the glasses goes to a transparent top buffer (`bufTop`) so hands, customers and effects still cover them; the drink in hand is on a second fine layer on top.
- **Puddles** (`da44c84`): wet look (dark rim, upper-left shine, wood showing through), slippery streaks, sticky sarsaparilla gloss + one bubble at a time; splash, ripple and trail when a glass crosses (`puddleEffects`); the aiming line shows streaks with long gaps over slippery puddles and a solid line over sticky ones (`guideLine`). Test bench: `art/puddle-demo.html`.
- Tooling: `scripts/anim-prompts.ts` → `art/anim-prompts.html`, `art/ANIM_PROMPTS.md`; `scripts/sprite-sheet.ts` now lists only unfinished sprites (with the new block grid drawn in the reference picture); `art/cutout-server.mjs` has `POST /save-sprite?name=<npc|anim|pete|item>-…` (base64 body) to save sprites baked in a browser page. Gemini originals are in `art/new-sprites/`.

### Decisions and why
- Sprites only change pictures: hit areas and physics untouched, so every tested map stays valid.
- Sizes: the user chose bigger items (hat/bowl 18×13) because the old ones were unreadable, and 2/3-size glass pixels over shrunk or redrawn glasses (keeps the Gemini detail at hit size).
- Bake Gemini art by sampling its own block grid (centre of each block) when it is near the target size; averaging blurs it.

### Unfinished or untested
- Knocked-over glass, Lavinia's/Two-Fist's drinking, Pete's peanut animation and the sarsaparilla glass were never seen in actual play, only in isolation.
- Old map sprites still used for the small bowl on Pete's peanut-spot marker.
- 2/3-size glass pixels can be slightly uneven on fractional phone scales; not checked on a phone.

### Preferences learned
- Show each sprite at real game size next to the old one before it goes in; the user decides by eye.
- Copy-paste prompts with a copyable reference picture on the page (inline SVG can't be copied).

### Gotchas
- Gemini draws on its own grid (often ~14–15 blocks for glasses) whatever the prompt says; copying the reference's grid lines happens too (they key out as magenta).
- Pinkish skin can be keyed out with a too-loose magenta key and leave see-through holes; check for interior holes after cutting.
- Opening the `cutout` launch config re-saves all portraits from `art/new/` (byte-identical so far).
- When other chats leave uncommitted changes in the folder, release from a clean `git worktree` of the commit (`npm run build`, then `npx devvit upload`) so their work doesn't ship. Remove the `node_modules` junction before `git worktree remove`.

### Contradictions with this file
- "Sprite redraw: handed to a side session … check what it shipped" (setup chat section): it shipped everything above; no sprite is left on the prompts page.

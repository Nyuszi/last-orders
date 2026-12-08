# Gameplay and physics

Physics, scoring rules, combos, aiming, the calendar and the lessons.

## Changing physics

Any change to `src/sim.ts` physics means:
1. Rebuild the calendar: `npm run calendar -- build <from> <to>`, then `pack`.
2. Regenerate lessons: `npm run solutions`.
3. Rerun the combo tests (a handmade bowl may need moving).

Don't edit `src/sim.ts` or `src/solver.ts` while a calendar build runs: each date's worker loads the source fresh. UI fixes never touch physics, so every tested calendar map stays valid.

## Physics details (`src/sim.ts`)

- Deterministic fixed step, shared with the server, which replays every score.
- Round bodies are 40-gons (`roundBody`, `ROUND_SIDES`). Matter's `Bodies.circle` caps sides at the radius (a bowl got 13 sides whatever `maxSides` says): use `roundBody`.
- Round-on-round hits are resolved by hand at the moment the true circles touch, along the line of centres (`roundHit`). Grazes between steps still count (`sweptHits`).
- Aim line (`drawGuide` in `src/render.ts`) finds the first touch analytically; its stubs use the same formulas (bounce 0.9, brass cushion e/grip, spin english). Guarded by `tests/physics.test.ts` (within 0.5°).
- The aim line keeps a 0.05-unit `GRAZE` tolerance: thinner grazes are float noise in the physics.

## Scoring and bonuses

- **+1 glass for a perfect serve** (`sim.extraPours`, `extra` event, "+1 GLASS" float, glowing glass in the row). The user picked this over "every score refunds a glass".
- **Combo**: one pour that earns the peanuts or cards bonus and serves a drink pays `COMBO_TIP` (30¢) + "Combo" badge. A bonus-only pour still counts but uses a glass, and logs 🥜/🃏, not ❌ (`tests/bonus.test.ts`).
- **Every bonus can be combo'd**: `placeBowl` in `src/generator.ts` places a pool cut shot (25–65° cut, the drink's bounce within 8° of an order, same bounce formula as the physics). `findCombo` / `hasCombos` in `src/solver.ts` aim in 0.25° steps, ±14°. The calendar only keeps nights where `hasCombos` passes. The bowl starts at least `bonus.r + 22` from Pete's spot.
- Night 2's bowl moved for a combo (205,456 at the time; check `src/levels.ts` for the current spot). The UI overhaul later removed practice night 2's peanut bowl (see [ui.md](ui.md)).
- Score rules from the UI overhaul live in `src/score.ts` (see [ui.md](ui.md)).

## Customers

- The sheriff warns once before walking out (`hatWarned`). His hat lies on the bar as its own item.
- A customer who walked out never gets an order reopened (`tests/walkout.test.ts`).
- Fixed: a crash when the hat slid off the bar after a warning (removed twice).
- Pete's slap vibration was removed on request.

## Controls

- **Relative aiming** (`src/main.ts`): drag sideways anywhere on the bar turns the aim from where it is, `AIM_PER_UNIT = 0.7 / 250` (30% finer than pointing mid-bar was). A tap explains an item and leaves the aim. Old "Touch the bar to aim" hints are reworded on display (`howToHint`).
- From the first playtest: longer pull + dead zone + smoothed aim, cancel by sliding back, meter display-only, spin hidden on phones (spin later removed, see [ui.md](ui.md)).
- Keyboard: Q/E aim, Space pull, Esc cancel.

## Onboarding

- How-to overlay blocks the first tap and plays a real demo pour on a copy of the bar. Item labels, "?" toggle.

## Lessons ("Show me how")

- Lessons play the combos and never touch the sheriff's hat: `scripts/solutions.ts` (`findCombo` options `from`, `clean`; `findSolution` option `prefix`). Guarded by a test in `tests/bonus.test.ts`.
- Not done: daily nights' "Show me how" (from the calendar) finishes the night but doesn't play the combos.

## Daily content

- 24 rotating intro scene lines picked at serve time (`sceneFor`/`withScene` in `src/daily.ts`, `tests/daily.test.ts`), so stored calendar maps and hashes stay untouched.
- "Tonight: N bartenders" text removed from the cards (stats still recorded).

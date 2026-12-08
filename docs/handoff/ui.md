# UI overhaul (2 Dec 2026)

The UI mix the user chose from a friend's review, and the defaults built without an answer. Check the code for the current state.

## Why

The review said the UI was a text dump, misses were louder than wins, retries read as failure, and there was no score to compare. Options were backtested in the "Last Orders UI Workbook" artifact: https://claude.ai/artifact/7Fg8qt4dj6fM8AYuHGghKC

## Chosen options

- A1 bar only (no title line: Reddit's expanded view shows the post title).
- B1 one menu sheet.
- C1 silent demo + C2 one-time cards for new things.
- D3 the next customer calls their drink (no ring digits).
- E1 glasses by the tap, tips on the tap head.
- F1 remove spin (generator change waits for a calendar rebuild, shared with N3).
- G1 objection slam + G3 last-call fever + G4 coins to the tips.
- H4 "So close!" only.
- I2 group photo.
- J1 try count only on a win.
- K1 score-first result card.
- L1 tips are the score.
- M1 around-me board + M2 percentile.
- N3 a bonus target every night.
- Desktop: O2 phone layout centred + O4 glasses on a back-bar shelf on the left (no piano).
- Controls: the mouse plays exactly like touch (drag sideways to aim, pull the tap to pour), with mouse aim 1.5× faster. P1 point-to-aim was tried and rejected.

## Phase 1 refinements

- No pictogram row in the demo (only the demo hand).
- The game fills the whole window (no 480 px cap) with saloon floor around the bar.
- On portrait screens the glasses stand free (no box, no column) on the floor in the bar's bottom-right corner by the tap, 28 × 36 px, two columns when needed.

## Build order

1 clear the screen, 2 loud wins / quiet misses, 3 score + result card, 4 leaderboard, 5 one calendar rebuild for F1 + N3.

## Defaults built without the user's answer

The user said "do all the phases" while away, so the recommended defaults were built:
- The best try of the day counts on the board.
- An unfinished night scores its tips; serving everyone adds 50¢ (`src/score.ts`).
- Practice night 2 lost its peanut bowl (no spin-free spot kept a combo).

The user's confirmation of these is not recorded.

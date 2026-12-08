# Overview

What Last Orders is, where everything lives, and what is still open. Status as of 7 Dec 2026.

## The game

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

## Done

- Live version **0.0.24** on the test sub, `main` at `c02d172` (code) and in sync with `origin/main`.
- Devpost submitted: story, tagline, video, links, gallery captions, judges' test post (Night 7). Text kept in `submission/DEVPOST.md`.
- Devvit feedback survey submitted (needed for the Feedback Awards prize). Feedback Awards opt-in ticked on Devpost.
- Subreddit is public since 22 Nov (Devvit created it private). Member count not checked; it's a test sub, surely under 200.
- Reddit app review (score comments) answered and fixed in 0.0.23/0.0.24. Waiting for their reply.
- Branches `beer-tap-control`, `localization` and `ui-overhaul` are fully merged into `main`.

## Open items

- The user should revoke the two API keys pasted in a chat (OpenAI, OpenRouter).
- Optional: the five Devpost gallery images show the old UI (only captions were updated).
- If the Reddit reviewers reply with more requests, fix and release (see [dev.md](dev.md), "Release").

## Never confirmed

- Vibration on a real Android phone inside the Reddit app. See [audio-haptics.md](audio-haptics.md).
- iPhone haptics workaround: offered, not built, no decision. See [audio-haptics.md](audio-haptics.md).
- Sounds on a real phone or inside the Reddit app; OGG music on iPhones before iOS 17.
- Physics only checked in Chrome and Android Chrome, not Safari or Firefox.
- Some new sprites and animations were never seen in actual play. See [art.md](art.md), "Untested art".
- Daily nights' "Show me how" finishes the night but doesn't play the combos. See [gameplay.md](gameplay.md).
- Community story arc and flair ranks (`DESIGN.md` section 8) were not checked.
- UI overhaul scoring defaults (best try counts, unfinished nights score) were built without the user's answer. See [ui.md](ui.md).

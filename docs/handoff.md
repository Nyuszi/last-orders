# Last Orders: handoff index

Read this page, then open only the topic file you need. Don't read them all.

Last updated 8 Dec 2026. The project is finished: Devpost submitted, live version **0.0.24** on r/last_orders_saloo_dev, `main` in sync with `origin/main`.

## Find things fast

- Every heading in every topic file: `grep -n "^#" docs/handoff/*.md`
- A keyword: `grep -rn -i "<keyword>" docs/handoff/`
- Each topic file starts with a one-line summary, then short `##` sections. Files link to each other where topics meet.
- New notes go into the matching topic file (and a line in [history.md](handoff/history.md)), not into this page.

## Topic files

| File | Read it for | Keywords |
|---|---|---|
| [overview.md](handoff/overview.md) | what the game is, links, status, open and unconfirmed items | devpost, links, status, hackathon, deadline, keys, todo |
| [rules.md](handoff/rules.md) | hard rules and how the user likes to work | publish, mute, git, ship, commit, ask, browser blocked |
| [dev.md](handoff/dev.md) | run, test, release, logs, dev hooks, versions, machine quirks | npm, upload, install, worktree, logs, node, tsx, `__lastOrders` |
| [code-map.md](handoff/code-map.md) | which file does what, screen layout | main.ts, render.ts, sim.ts, app.ts, splash, layout |
| [gameplay.md](handoff/gameplay.md) | physics, scoring, combos, aiming, calendar, lessons | sim, combo, glass, hitbox, aim, calendar, solutions, sheriff |
| [ui.md](handoff/ui.md) | the 2 Dec UI overhaul choices and unconfirmed defaults | menu, result card, board, score, spin, desktop |
| [reddit.md](handoff/reddit.md) | score comments, review rules, sharing, streaks, daily posts, mod menu | comment, sticky, scorePin, share, devvitshare, streak, review |
| [i18n.md](handoff/i18n.md) | translations | `t()`, data-i18n, languages, RTL, fitStamp |
| [audio-haptics.md](handoff/audio-haptics.md) | sound effects, music, vibration, iPhone limits | sfx, music, ogg, vibrate, buzz, hum, iPhone |
| [art.md](handoff/art.md) | style, sprites, animations, puddles, portraits, fonts, Gemini, art tools | npc, item, glass, anim, puddle, portraits, cutout, Silkscreen |
| [video.md](handoff/video.md) | the demo video and how to redo it | capture, narrate, render, ElevenLabs, YouTube |
| [history.md](handoff/history.md) | which chat built what, with commits and versions | commits, chats, dates |

## Other docs

- `docs/brief.md`: stack and state. `docs/decisions.md`: decisions. `docs/tasks.md`: tasks.
- `DESIGN.md`: game design. `SETUP.md`: first-time Devvit setup. `README.md`.
- `submission/DEVPOST.md`: Devpost text. `submission/VIDEO.md`: video shot list.

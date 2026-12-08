# Rules and preferences

Hard rules first, then how the user likes to work.

## Hard rules

- **Never run `devvit publish`.** The hackathon wants apps unpublished until it ends. Releasing means `npm run upload` plus `devvit install` on the test sub.
- **Mute the game before testing it in a browser:** `localStorage['lo-sound-on'] = '{"music":false,"sfx":false}'` on the localhost:5173 origin, then reload.
- **Never write API keys to files.** `scripts/video/narrate.mjs` reads them from the environment only.
- **Ask before each ship** (push + upload + install).
- The user approves each file download before it happens.

## Git

- Work on a short branch, fast-forward `main`, push.
- Other sessions (the PM system) also push to `main`: `git fetch` and rebase before pushing.
- End commit messages with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Files use CRLF line endings; git warnings about LF/CRLF are harmless.
- The repo is public. `.gitignore` keeps `PLAN.md`, `submission/CHECKLIST.md`, `art/PORTRAIT_PROMPTS.md`, `art/MISSING_PORTRAITS.md` out of it (they discuss the IP resemblance).
- The old Phoenix-Wright-like sheriff is still in the first commit's history on GitHub. Old portrait backups are local only (`art/new/out/`, gitignored).

## Working style

- Do, don't ask: decide sensible defaults; ask only for real decisions (money, publishing, personal facts).
- The user relays tester reports, often in Hungarian, and wants to feel each fix on a phone.
- Phrases: "ship it" = push, `npm run upload`, `devvit install` on the test sub. "Push it to Reddit" = upload + install. "Commit and push" after each change.
- Show a mockup in the real game before any style change; the user judges by eye. Show each new sprite at real game size next to the old one.
- Copy-paste prompts with nothing to fill in, with a copyable reference picture on the page when there is one.
- Haptics: a steady, building feel over pulses or ticks.
- Players can't change sounds (the user's rule).
- Reddit display name stays "nyuszi"; no work on making the account look less like a bot.

## Access limits

- Reddit (reddit.com and developers.reddit.com) is **blocked** for both the built-in browser and Claude in Chrome. `curl` to reddit.com JSON is blocked too (bot wall). Use the Devvit CLI (`npx devvit logs`, `npx devvit list installs`) or ask the user for links and screenshots.
- Images the user sends **while a turn is running** arrive only as pictures, not files. Ask them to resend between turns or save into the folder.

# Demo video: `last-orders-demo.mp4` (47 seconds)

Rules: optional, **under 1 minute** (judges don't have to watch past 1:00), public on YouTube or Vimeo, showing the game running on its target device.

The video is 1080 × 1920 (vertical, for phones), 30 fps, H.264 + AAC. Everything in it is real gameplay from the game itself: real pours, found with the game's own physics and played through its normal controls. The only staged part is the scoreboard rows, which the local dev server can't fetch from Reddit. The video labels them "Scoreboard shown with sample scores".

## The cut

| Time | Shot | Caption |
|---|---|---|
| 0:00–0:05 | One pour banks off the brass rail, knocks Lavinia's cards and serves two customers: COMBO, her cut-in | ONE SLIDE → TWO ORDERS + A CHEAT CAUGHT! |
| 0:05–0:12 | The first-visit demo hand turns the aim and pulls the beer tap | DRAG TO AIM → PULL THE TAP & LET GO |
| 0:12–0:16 | A bank shot stops dead centre: PERFECT | DEAD CENTRE = BIGGER TIP |
| 0:16–0:21 | Old Pete's arm slaps the bar; a pour clips the sheriff's hat and he warns you | MIND OLD PETE'S ARM → AND NEVER TOUCH THE SHERIFF'S HAT! |
| 0:21–0:30 | The last pour, PERFECT, LAST CALL! with the coin rain, the group photo | SERVE THE WHOLE SALOON → EVERYONE SERVED! FIRST TRY! |
| 0:30–0:36 | Result card: score, first try, six badges, scoreboard | A NEW BAR EVERY NIGHT → SAME BAR FOR ALL OF REDDIT |
| 0:36–0:42 | The menu switching through 12 of the 19 languages | PLAYS IN 19 LANGUAGES |
| 0:42–0:47 | End card: the saloon sign, the regulars, PLAY FREE ON REDDIT, r/last_orders_saloo_dev | |

Narration: ElevenLabs v3, voice "Callum", made through OpenRouter (`scripts/video/narrate.mjs`, script in its `LINES`). Music and effects dip under the voice.

Music: "Lasso Lady" (CC0, see src/assets/music/CREDITS.md). Sound effects: the game's own, recorded from the game.

## Why it's cut this way

- It opens on the flashiest real moment in the first two seconds, with no logo. Trailer guides agree that viewers decide in the first few seconds and skip intros.
- Every shot is gameplay, and captions carry the message without sound. Most phone viewers watch muted, and nearly all top mobile game ads have big captions.
- It is vertical, because that's how the game is played, on a phone inside Reddit.
- It explains the one mechanic that needs explaining (aim and pull), shows what makes the game different (customers with personalities, trick shots, a daily shared bar), and ends on a single call to action.

## Re-recording it

Needs the dev server (`npm run dev`) and Google Chrome. Nothing else to install.

```
node scripts/video/capture.mjs      # records the clips (scripts/video/out/)
node scripts/video/narrate.mjs lines callum western   # the narration (needs OPENROUTER_API_KEY and TTS_MODEL=elevenlabs/eleven-v3)
node scripts/video/render.mjs       # edits and encodes -> submission/last-orders-demo.mp4
node scripts/video/mp4-frames.mjs submission/last-orders-demo.mp4   # frame timing check
```

- `render.mjs --sub=r/YourSubreddit` changes the subreddit on the end card.
- `render.mjs --stills 3 12 30` saves single frames to check the edit.
- The cut and the captions are at the top of `scripts/video/compose.js`.
- The pours are in `scripts/video/capture.mjs`. To find new ones on another night, use `npx tsx scripts/video/find-shots.ts highlight 2026-12-05` and `scripts/video/robust.ts`.

Before uploading, you could put a few seconds of real phone footage inside the Reddit app at the start: the feed, then tapping Play. That proves the "runs on Reddit" part better than anything recorded locally.

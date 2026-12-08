# Sound, music and vibration

All in `src/audio.ts`, hooked up in `src/main.ts`.

## Sound effects

- Synthesized in code with Web Audio, NES-style (12.5/25/50% pulse, triangle, 15-bit shift-register noise). No sound files: no licences, no bytes, matches the 8-bit look.
- One fixed sound per interaction: buttons, help open/close, night pick, spin, aim tick (every 3°), tap grab, tap ratchet (every 10% of the pull, pitch rises), cancel, pour (pitch follows strength), clink, brass bank, thud, spill, smash, serve, perfect, trick, peanuts, cards, sheriff warn/walk-out, Pete's slap, speech blip, portrait cut-in, win and lose jingles.
- The user picked each sound from 4 versions in a temporary picker; only the picks were kept. Players can't change sounds.
- Hook-up: `EVENT_SFX` / `playEvent` map sim events to sounds. A document click listener gives every button the click sound, except buttons with their own sound (`OWN_SOUND`, night buttons). `aimTick()` and `pullTick()` drive the aim and tap ratchets.

## Music

- "Lasso Lady (seamless loop)" by congusbongus, CC0, `src/assets/music/lassolady_4.ogg` (917 KB), imported with `?url` so Vite bundles it. Credits in `src/assets/music/CREDITS.md`.
- 3 other CC0 tracks were tried and dropped to save 5.3 MB: [My Street](https://opengameart.org/content/my-street), [Upbeat Chiptune Theme](https://opengameart.org/content/upbeat-chiptune-theme), [Cunning plan](https://opengameart.org/content/cunning-plan-short-seamless-loop).

## Settings

- Players get **Music on/off**, **Effects on/off** and, on touch screens with `navigator.vibrate`, **Vibration on/off**. Saved in `localStorage['lo-sound-on']` (`music`, `sfx`, `vib`).
- Volumes are the user's picks: `MUSIC_VOL = 0.05`, `SFX_VOL = 0.1`.
- The switches sit in the ☰ menu sheet (`<div class="sound" id="sound">` in `index.html`, built in `src/audio.ts`). The old pixel speaker icon (`.snd-icon`) is gone.

## Vibration

- `buzz()` for events: release kick, clinks, spills, serve/perfect/bonus/combo patterns, sheriff warning/walk-out. Pete's slap removed on request.
- `hum()` while pulling the tap: pulse-width over a 20 ms period, 40% on at the top, solid buzz from ~60% of the pull. Web vibration is on/off only, and slower pulses (3 ms on / 44 off) felt like ticking. The user prefers a steady, building feel.

## iPhone

- **No vibration is possible in the Reddit app on iPhone.** WebKit has no Vibration API and Devvit 0.15.4 has no haptics API (checked `node_modules/@devvit`).
- The only workaround is the iOS 18 `<input type="checkbox" switch>` haptic tick (light clicks, likely only right after a touch, may not work in the Reddit app). Offered, not built; no decision from the user.
- Music is OGG Vorbis: may not play on iPhones before iOS 17 (untested). Effects still work there.

## Untested

- Sounds never checked on a real phone or inside the Reddit app.
- Vibration never confirmed on a real Android phone inside the Reddit app (an embedded frame may block `navigator.vibrate`). Hum strength may need tuning.

## Gotchas

- Browsers start sound only after the first tap or key press (`unlock()`). Music and the audio context pause on `visibilitychange`.
- The same sound within 45 ms plays once (pile-ups). Fast-forwarded replays (`fast` in the main loop) are silent.
- OpenGameArt returns HTTP 403 to WebFetch, but the built-in browser can read it (`fetch()` from a page on opengameart.org works).

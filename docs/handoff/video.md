# Demo video

`submission/last-orders-demo.mp4` (not in git): 47 s, 1080×1920, real gameplay, captions, Callum's narration (ElevenLabs v3 via OpenRouter), "Lasso Lady" CC0 music. Shot list and reasons in `submission/VIDEO.md`. Public copy: https://www.youtube.com/watch?v=C8jRW0HREJ4

## Redo it

Needs `npm run dev` and Google Chrome, nothing to install.

```
node scripts/video/capture.mjs                      # records the clips into scripts/video/out/
node scripts/video/narrate.mjs lines callum western # needs OPENROUTER_API_KEY and TTS_MODEL=elevenlabs/eleven-v3
node scripts/video/render.mjs                       # -> submission/last-orders-demo.mp4
node scripts/video/render.mjs --vbr=1400000 --name=last-orders-demo-upload   # under 10 MB, for browser upload
node scripts/video/mp4-frames.mjs submission/last-orders-demo.mp4           # frame timing check
```

## How it works

- The pours are real ones found with `scripts/video/find-shots.ts` and checked with `robust.ts`; the dev-only autopilot plays them.
- The cut, captions and narration timing are at the top of `scripts/video/compose.js`.
- Headless Chrome via the DevTools protocol (`cdp.mjs`); encoding is Chrome's MediaRecorder (MP4). Frames go out on every second 60 Hz refresh, which keeps the timing even.
- The YouTube upload was the smaller copy (the Chrome upload tool takes files under 10 MB).

## Keys and providers

- `narrate.mjs` reads keys from the environment only. Never write keys to files.
- The OpenAI account had no API credits. OpenRouter worked for ElevenLabs voices, but Gemini voices failed for lack of purchased credits.
- Never call a paid OpenRouter model without asking the user.

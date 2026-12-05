// Narration for the demo video with OpenAI's text-to-speech, directly or through OpenRouter (its
// /audio/speech endpoint takes the same request). The key comes from the environment
// (OPENROUTER_API_KEY or OPENAI_API_KEY) and is never written anywhere.
//   node scripts/video/narrate.mjs samples         -> scripts/video/out/voice/samples/<voice>-<style>.mp3
//   node scripts/video/narrate.mjs lines <voice> <style>  -> scripts/video/out/voice/lines/<n>.mp3
import { mkdirSync, writeFileSync } from 'node:fs';

const ROUTER = !!process.env.OPENROUTER_API_KEY;
const KEY = process.env.OPENROUTER_API_KEY ?? process.env.OPENAI_API_KEY;
if (!KEY) throw new Error('Set OPENROUTER_API_KEY (or OPENAI_API_KEY) first.');
const URL_SPEECH = ROUTER ? 'https://openrouter.ai/api/v1/audio/speech' : 'https://api.openai.com/v1/audio/speech';
const MODEL = process.env.TTS_MODEL ?? (ROUTER ? 'openai/gpt-4o-mini-tts-2025-12-15' : 'gpt-4o-mini-tts');

export const STYLES = {
  western: 'An old Wild West saloon narrator: deep, gravelly, unhurried drawl, warm and a little wry, like telling a tall tale by the bar. Short dramatic pauses at the ellipses.',
  trailer: 'An energetic video game trailer announcer: punchy, upbeat, confident, crisp consonants, a playful grin in the voice. Quick but clear.',
};
// One line per moment of the cut (see compose.js).
export const LINES = [
  'One slide… two orders, and a card cheat caught red-handed.',
  'Drag to aim. Pull the tap. Let it go.',
  'Stop it dead centre, and the tip gets bigger.',
  'Mind old Pete\'s arm… and never, ever touch the sheriff\'s hat.',
  'Serve the whole saloon before last call.',
  'A new bar every night. The same bar for everyone on Reddit.',
  'In nineteen languages.',
  'Last Orders. Play free, on Reddit.',
];

/** Gemini voices take a written style direction and answer in wav; ElevenLabs voices act from the
 * text itself and answer in mp3. */
const formatOf = (model) => (model.startsWith('google/') ? 'wav' : 'mp3');
async function speak(text, voice, style, file, model = MODEL) {
  const body = { model, voice, input: text, response_format: formatOf(model) };
  if (!model.startsWith('elevenlabs/')) body.instructions = STYLES[style];
  const r = await fetch(URL_SPEECH, {
    method: 'POST',
    headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 300)}`);
  writeFileSync(file, Buffer.from(await r.arrayBuffer()));
}

const [mode, voice, style] = process.argv.slice(2);
const out = new URL('./out/voice/', import.meta.url);
if (mode === 'samples') {
  const dir = new URL('samples/', out);
  mkdirSync(dir, { recursive: true });
  const text = `${LINES[0]} ${LINES[3]}`;
  const picks = ROUTER
    ? [['elevenlabs/eleven-v3', 'bill', 'western'], ['elevenlabs/eleven-v3', 'brian', 'western'], ['elevenlabs/eleven-v3', 'callum', 'western'],
      ['elevenlabs/eleven-v3', 'liam', 'trailer'], ['google/gemini-3.8-flash-tts', 'Algenib', 'western'], ['google/gemini-3.8-flash-tts', 'Fenrir', 'trailer']]
    : [[MODEL, 'onyx', 'western'], [MODEL, 'ash', 'western'], [MODEL, 'ballad', 'western'], [MODEL, 'onyx', 'trailer'], [MODEL, 'echo', 'trailer'], [MODEL, 'coral', 'trailer']];
  for (const [m, v, s] of picks) {
    const name = `${m.split('/').pop()}-${v}-${s}.${formatOf(m)}`;
    try { await speak(text, v, s, new URL(name, dir), m); console.log(name); } catch (e) { console.log(`${name}: ${e.message}`); }
  }
} else if (mode === 'lines') {
  const dir = new URL('lines/', out);
  mkdirSync(dir, { recursive: true });
  for (const [i, text] of LINES.entries()) { await speak(text, voice, style, new URL(`${i}.${formatOf(MODEL)}`, dir)); console.log(`${i}.${formatOf(MODEL)}`); }
}

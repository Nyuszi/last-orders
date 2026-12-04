import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { DICTS, LANGS } from '../src/i18n';
import { DRINK_NAME, LEVELS, NPCS } from '../src/levels';
import { SIGNATURE_TITLE } from '../src/metrics';
import { TITLES } from '../src/generator';
import { SCENES } from '../src/daily';
import { MOMENT_ORDER } from '../src/moments';

const ROOT = new URL('../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, ROOT), 'utf8');
const unescape = (s: string) => s.replace(/\\(.)/g, '$1');

/** Every English line the player can see, as the code asks for it. */
export function usedKeys(): Set<string> {
  const keys = new Set<string>();
  const sources = readdirSync(new URL('src/', ROOT)).filter((f) => f.endsWith('.ts')).map((f) => read(`src/${f}`));
  // t('...') calls.
  for (const src of sources) for (const m of src.matchAll(/\bt\(\s*(['"])((?:\\.|(?!\1).)*)\1/g)) keys.add(unescape(m[2]));
  // Static text in the pages and the sound panel: data-i18n (the element's text) and data-i18n-attr.
  for (const src of [read('index.html'), read('splash.html'), read('src/audio.ts')]) {
    for (const m of src.matchAll(/<\w+[^>]*\sdata-i18n(?:\s[^>]*)?>([^<]*)</g)) keys.add(m[1].trim());
    for (const m of src.matchAll(/<\w+[^>]*\sdata-i18n-attr="([^"]+)"[^>]*>/g)) {
      for (const a of m[1].split(' ')) keys.add(new RegExp(`\\s${a}="([^"]*)"`).exec(m[0])![1]);
    }
  }
  // Text that reaches t() as data: customers, drinks, nights, speech and badges from the simulation.
  for (const n of Object.values(NPCS)) for (const s of [n.name, n.short, n.lines.bonus, n.lines.hat, n.lines.knocked]) if (s) keys.add(s);
  for (const d of Object.values(DRINK_NAME)) keys.add(d);
  for (const s of [...Object.values(SIGNATURE_TITLE), ...TITLES, ...SCENES, ...LEVELS.flatMap((l) => [l.title, l.blurb])]) keys.add(s);
  for (const w of [...MOMENT_ORDER, 'BONUS!']) keys.add(w);
  const sim = read('src/sim.ts');
  for (const m of sim.matchAll(/this\.(?:say|unserve)\([^;]*?(['"])((?:\\.|(?!\1).)*)\1\)/g)) keys.add(unescape(m[2]));
  for (const m of sim.matchAll(/badges\.add\('([^']+)'\)/g)) if (m[1] !== 'Sheriff walked out') keys.add(m[1]);
  keys.add('Used help');
  return keys;
}

const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

test('every language has every line, with the same {values}', () => {
  const keys = usedKeys();
  assert.ok(keys.size > 150, `only ${keys.size} lines found: the scan is broken`);
  for (const l of LANGS.filter((x) => x.id !== 'en')) {
    const dict = DICTS[l.id as keyof typeof DICTS];
    const missing = [...keys].filter((k) => !(k in dict));
    assert.deepEqual(missing, [], `${l.id} is missing ${missing.length} lines`);
    const stale = Object.keys(dict).filter((k) => !keys.has(k));
    assert.deepEqual(stale, [], `${l.id} has lines the game no longer uses`);
    for (const k of keys) assert.equal(vars(dict[k]), vars(k), `${l.id}: "${dict[k]}" must keep the {values} of "${k}"`);
  }
});

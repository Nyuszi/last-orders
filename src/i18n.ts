// Languages. The English text in the code is the key: t('Start over') looks it up in the player's
// language and falls back to the English when a line has no translation yet. {name} marks a value
// filled in at the call: t('Cracked it on try {n}', { n: 3 }). tests/i18n.test.ts checks that every
// language has every line the game uses, with the same {values}.
// Static text in the pages carries data-i18n (its own text is the key) or data-i18n-attr (the
// attributes to translate, e.g. "aria-label"); localize() fills them in.
// Reddit comments stay in English (the server only takes the game's own English share format).
import de from './i18n/de';
import es from './i18n/es';
import fr from './i18n/fr';
import id from './i18n/id';
import it from './i18n/it';
import hu from './i18n/hu';
import nl from './i18n/nl';
import pl from './i18n/pl';
import pt from './i18n/pt';
import ro from './i18n/ro';
import tr from './i18n/tr';
import vi from './i18n/vi';
import ru from './i18n/ru';
import uk from './i18n/uk';
import hi from './i18n/hi';
import zh from './i18n/zh';
import ja from './i18n/ja';
import ko from './i18n/ko';

export type Dict = Record<string, string>;

/** Each language in its own name, as the menu lists it. Right-to-left languages (Arabic, Persian,
 * Urdu) wait for a mirrored layout. */
export const LANGS = [
  { id: 'en', name: 'English' },
  { id: 'id', name: 'Bahasa Indonesia' },
  { id: 'de', name: 'Deutsch' },
  { id: 'es', name: 'Español' },
  { id: 'fr', name: 'Français' },
  { id: 'it', name: 'Italiano' },
  { id: 'hu', name: 'Magyar' },
  { id: 'nl', name: 'Nederlands' },
  { id: 'pl', name: 'Polski' },
  { id: 'pt', name: 'Português' },
  { id: 'ro', name: 'Română' },
  { id: 'vi', name: 'Tiếng Việt' },
  { id: 'tr', name: 'Türkçe' },
  { id: 'ru', name: 'Русский' },
  { id: 'uk', name: 'Українська' },
  { id: 'hi', name: 'हिन्दी' },
  { id: 'zh', name: '中文（简体）' },
  { id: 'ja', name: '日本語' },
  { id: 'ko', name: '한국어' },
] as const;
export type Lang = (typeof LANGS)[number]['id'];
export const DICTS: Record<Exclude<Lang, 'en'>, Dict> = { de, es, fr, id, it, hu, nl, pl, pt, ro, tr, vi, ru, uk, hi, zh, ja, ko };

const KEY = 'lo-lang';
const isLang = (s: unknown): s is Lang => LANGS.some((l) => l.id === s);

/** The saved choice, else the first of the browser's languages we have, else English. */
function detect(): Lang {
  try {
    const saved = localStorage.getItem(KEY);
    if (isLang(saved)) return saved;
  } catch { /* storage unavailable */ }
  const wanted = typeof navigator === 'undefined' ? [] : navigator.languages?.length ? navigator.languages : [navigator.language];
  for (const tag of wanted) {
    let base = String(tag).toLowerCase().split('-')[0];
    if (base === 'in') base = 'id'; // the old code for Indonesian, still sent by some Android phones
    if (isLang(base)) return base;
  }
  return 'en';
}

let current: Lang = detect();
const listeners = new Set<() => void>();
if (typeof document !== 'undefined') document.documentElement.lang = current;

export const lang = () => current;
/** BCP 47 tag for dates and numbers. */
export const locale = () => (current === 'pt' ? 'pt-BR' : current === 'zh' ? 'zh-CN' : current);

export function setLang(l: Lang) {
  if (!isLang(l) || l === current) return;
  current = l;
  try { localStorage.setItem(KEY, l); } catch { /* storage unavailable */ }
  document.documentElement.lang = l;
  localize();
  for (const f of listeners) f();
}
/** Called after the language changes (static text is already done by then). */
export function onLangChange(f: () => void) { listeners.add(f); }

export function t(en: string, vars?: Record<string, string | number>): string {
  const s = current === 'en' ? en : DICTS[current][en] ?? en;
  return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s;
}

/** First letter up, for phrases that start a sentence ("a trick shot" -> "A trick shot"). */
export const cap = (s: string) => s.charAt(0).toLocaleUpperCase(locale()) + s.slice(1);

/** A night's title, in the player's language. */
export const nightTitle = (title: string) => t(title);
/** A night's intro: handmade ones as a whole, generated ones ("3 orders tonight. <scene>") in two parts. */
export function nightBlurb(blurb: string): string {
  const m = /^(\d+) orders? tonight\. (.+)$/.exec(blurb);
  return m ? `${t('{n} orders tonight.', { n: m[1] })} ${t(m[2])}` : t(blurb);
}

/** Fills in the page's static text (and again after a language change). */
export function localize(root: ParentNode = document) {
  root.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
    if (!el.dataset.i18n) el.dataset.i18n = el.textContent!.trim();
    el.textContent = t(el.dataset.i18n);
  });
  root.querySelectorAll<HTMLElement>('[data-i18n-attr]').forEach((el) => {
    for (const a of el.dataset.i18nAttr!.split(' ')) {
      const en = el.getAttribute(`data-en-${a}`) ?? el.getAttribute(a) ?? '';
      el.setAttribute(`data-en-${a}`, en);
      el.setAttribute(a, t(en));
    }
  });
}

/** A language menu: a native select (phones show their own picker), each language in its own name. */
export function mountLangPicker(select: HTMLSelectElement) {
  select.innerHTML = LANGS.map((l) => `<option value="${l.id}" lang="${l.id}">${l.name}</option>`).join('');
  select.value = current;
  select.addEventListener('change', () => setLang(select.value as Lang));
}

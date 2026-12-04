// Inline launch card. Reddit's inline post frame is too small for a precision game, so
// "Play" opens the game (devvit.json entrypoint "game") in Reddit's expanded view.
// Outside Reddit it simply goes to the game page.
import { getShareData, getWebViewMode, requestExpandedMode } from '@devvit/web/client';
import portrait from './assets/portraits/dutch-any.webp';
import sign from './assets/sprites/bar-sign.webp';
import type { DailyNight } from './daily';
import { handOffShot } from './reddit';
import { locale, localize, nightBlurb, nightTitle, t } from './i18n';

const $ = (id: string) => document.getElementById(id)!;
($('who') as HTMLImageElement).src = portrait;
// The saloon's hanging sign is the title (the same art as over the glasses in the game).
($('brand-sign') as HTMLImageElement).src = sign;
localize();

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const r = await fetch(url, { headers: { Accept: 'application/json' } });
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null;
  }
}

void getJson<DailyNight>('/api/night').then((n) => {
  if (!n?.level) return;
  $('night').textContent = t('NIGHT {n} · {title}', { n: n.level.night, title: nightTitle(n.level.title).toLocaleUpperCase(locale()) });
  if (n.level.blurb) $('blurb').textContent = nightBlurb(n.level.blurb);
});

// Opened from a shared game's link: say whose game it is (the game replays it when it opens).
let shotId: string | undefined;
try { shotId = getShareData(); } catch { /* outside Reddit */ }
if (shotId && /^[a-z0-9]{8}$/.test(shotId)) {
  handOffShot(shotId);
  void getJson<{ by: string; score: number | null }>(`/api/shot?id=${shotId}`).then((s) => {
    if (!s) return;
    $('blurb').textContent = s.score === null || s.score === undefined
      ? t('{by} shared their night. Tap to watch the replay, then play it yourself.', { by: s.by })
      : t('{by} scored {score}¢ tonight. Tap to watch the replay, then try to beat it.', { by: s.by, score: s.score });
  });
}

// A shot's link asks Reddit to open the post expanded. The start screen is only for the small
// inline view, so in the big view it goes straight on to the game (Reddit's context lives in the
// frame's name, which a page change keeps, so the game still gets the shot and the sign-in).
let viewMode = 'inline';
try { viewMode = getWebViewMode(); } catch { /* outside Reddit */ }
if (viewMode === 'expanded') location.replace('index.html');

function play(e: MouseEvent) {
  try {
    requestExpandedMode(e, 'game');
  } catch {
    location.href = 'index.html';
  }
}
// The whole card is the button, so a tap anywhere starts the game.
$('splash').addEventListener('click', play);

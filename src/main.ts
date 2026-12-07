import { LEVELS, NPCS, type Level, type NpcId } from './levels';
import { Renderer, W, H, PW, type Aim } from './render';
import { SERVE_REACH, Sim, STEP_MS, pointInPoly, type Shot, type SimEvent, type Status } from './sim';
import { SOLUTIONS } from './solutions';
import { fetchNight, requestedDate } from './daily';
import { detectReddit, fetchBoard, fetchMe, fetchShot, journey, onReddit, postShotComment, previewShotComment, reportAttempt, reportResult, shareResult, shareShot, sharedShotId, type Board, type BoardRow, type SharedShot } from './reddit';
import { bestMoment, madeShot, type MomentWord } from './moments';
import { FINISH_BONUS, nightScore, servedEveryone } from './score';
import { buzz, hum, stopHum, sfx, mountSoundPanel, type SfxId } from './audio';
import { cap, locale, localize, mountLangPicker, nightTitle, onLangChange, t } from './i18n';// Every portrait in assets/portraits is picked up automatically, keyed by its file name
// ("<customer>-<mood>.webp"), so new art only has to be dropped into the folder.
const PORTRAIT_FILES = import.meta.glob<string>('./assets/portraits/*.webp', { eager: true, query: '?inline', import: 'default' });
// The beer tap's sprites (tower head, column strip, drip tray, knob), inlined like the portraits.
const TAP_FILES = import.meta.glob<string>('./assets/tap/*.png', { eager: true, query: '?inline', import: 'default' });
const tapSprite = (name: string) => TAP_FILES[`./assets/tap/${name}.png`];

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('game');
const board = $('board');
const renderer = new Renderer(canvas);
// Hand-drawn customer sprites ("npc-<id>.png", 32×28 facing down; Pete: "npc-pete-<lean|slip|drop>.png") replace the built-in maps.
const NPC_FILES = import.meta.glob<string>('./assets/sprites/npc-*.png', { eager: true, query: '?inline', import: 'default' });
for (const [path, url] of Object.entries(NPC_FILES)) renderer.setNpcImage(path.match(/npc-([\w-]+)\.png$/)![1], url);
// Hand-drawn bar items ("item-<name>.png", e.g. item-peanuts.png), drawn at their own size.
const ITEM_FILES = import.meta.glob<string>('./assets/sprites/item-*.png', { eager: true, query: '?inline', import: 'default' });
for (const [path, url] of Object.entries(ITEM_FILES)) renderer.setItemImage(path.match(/item-([\w-]+)\.png$/)![1], url);
// Reaction animations ("anim-<id>-drink-<n>.png", "anim-pete-peanuts-<n>.png"), keyed by file name.
const ANIM_FILES = import.meta.glob<string>('./assets/sprites/anim-*.png', { eager: true, query: '?inline', import: 'default' });
for (const [path, url] of Object.entries(ANIM_FILES)) renderer.setNpcImage(path.match(/(anim-[\w-]+)\.png$/)![1], url);
// Pete's slapping arm, drawn across the bar from the hand-drawn sleeve and hand.
import peteArmUrl from './assets/sprites/pete-arm.png?inline';
import barSignUrl from './assets/sprites/bar-sign.webp?inline';
renderer.setArmImage(peteArmUrl);

const DRINK_COLOR: Record<string, string> = { beer: '#e8b24a', rye: '#b5652c', whiskey: '#c77b2e', sarsaparilla: '#5a2c17', water: '#bfe0ea' };

let levelIndex = 0;
/** Tonight's daily night first (once loaded), then the handmade practice nights. */
const NIGHTS: Level[] = [...LEVELS];
let dailyLoaded = false;
let reportedTry = '';
/** Tonight's night (not a practice night). Only these count towards stats and streaks. */
const isDaily = () => dailyLoaded && levelIndex === 0;
let sim: Sim;
let mode: 'play' | 'replay' = 'play';
let replayShots: Shot[] = [];
/** A shot opened from a share link, and where we are with it: watching it, or trying it yourself. */
let shared: SharedShot | null = null;
let shotStage: 'watch' | 'try' | null = null;
/** Big moments get the full show (coins, freeze, gold slam) in play, and while watching a shared shot. */
const loud = () => mode === 'play' || shotStage === 'watch';
let recorded: Shot[] = [];
let aim: Aim | null = null;
/** A finger (or the mouse) held on the bar, aiming. */
let drag: { x0: number; y0: number; moved: boolean; wx0: number; aim0: number } | null = null;
let acc = 0;
let last = performance.now();
let lastStatus: Status = 'aiming';
let resultTimer = 0;
let shownHint = '';
let hintTimer = 0;
/** The night's intro text is up and the next tap on the bar only closes it. */
let introOpen = false;
let replayKind: 'REPLAY' | 'SOLUTION' = 'REPLAY';
// After release a small direction arrow rides ahead of the drink for about half a second.
// (There used to be a slow-motion start here. Handing back to full speed made the drink look
// like it sped up mid-slide, so the clock now always runs at real speed: a pour starts fast
// and only ever slows down.)
const SLOW_STEPS = 30;
const EASE_STEPS = 14;
let slowSteps = 0;

// ---------------- Today's progress: tries and help, per night ----------------
// Kept per day (UTC, like the daily map), so yesterday's help or tries never follow you.
// On this device only for now; on Reddit it moves to the server, keyed by player and day.
interface NightProgress { tries: number; help: boolean; solvedOnTry: number }
const PROGRESS_KEY = 'last-orders-progress';
// Local dev server: every reload starts from zero (first tries, demo pour, no help used), for testing.
if (import.meta.env.DEV) try { localStorage.removeItem(PROGRESS_KEY); } catch { /* private mode */ }
const today = new Date().toISOString().slice(0, 10);
let progress: { date: string; nights: Record<string, NightProgress> } = { date: today, nights: {} };
try {
  localStorage.removeItem('last-orders-help-used'); // the old, never-expiring help flag
  const saved = JSON.parse(localStorage.getItem(PROGRESS_KEY) ?? 'null');
  if (saved && saved.date === today && saved.nights) progress = saved;
} catch { /* storage unavailable: start fresh */ }
function night(id: string): NightProgress {
  return (progress.nights[id] ??= { tries: 0, help: false, solvedOnTry: 0 });
}
function saveProgress() {
  try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress)); } catch { /* storage unavailable */ }
}
const helpUsed = { has: (id: string) => night(id).help };
function markHelpUsed(id: string) { night(id).help = true; saveProgress(); }
/** A try starts when the first drink of a fresh night is poured (switching nights doesn't count). */
function countTryIfFirstPour() {
  if (mode !== 'play' || sim.shots.length !== 1 || shotStage) return;
  night(sim.level.id).tries++;
  if (isDaily()) journey.start();
  saveProgress();
  updateHud();
}
/** The try you're on: the last one counted, or the next one if you haven't poured yet. */
function currentTry(id: string) {
  const n = night(id);
  return sim && sim.level.id === id && mode === 'play' && sim.shots.length === 0 ? n.tries + 1 : Math.max(1, n.tries);
}

// ---------------- The beer tap (strength) ----------------
// Pull the knob down the slot to set the strength; the slot fills with beer, green for a nudge
// up to red for a hard pour. Let go to pour. The tap is its own control, so a shaky pull can't
// swing the aim (playtest: "still too sensitive" with one drag doing both).
const tapEl = $('power');
const tapKnob = $<HTMLImageElement>('tap-knob');
const tapBeer = $('tap-beer');
const tapLast = $('tap-last');
$<HTMLImageElement>('tap-top').src = tapSprite('tap-top');
// The saloon's sign hangs on the left wall above the glasses (desktop only, where the wall shows).
$<HTMLImageElement>('bar-sign').src = barSignUrl;
$<HTMLImageElement>('tap-tray').src = tapSprite('tap-tray');
tapKnob.src = tapSprite('tap-knob');
$('tap-column').style.backgroundImage = `url(${tapSprite('tap-mid')})`;
const tapScale = () => parseFloat(getComputedStyle(tapEl).getPropertyValue('--s')) || 1.5;
/** Top of the beer inside the slot, and the slot's inner height, in CSS px. Match style.css. */
const slotTop = () => 28 * tapScale() + 2;
const slotH = () => Math.max(40, tapEl.clientHeight - 62 * tapScale() - 4);

/** Shows a strength on the tap: the knob's pin rides just above the beer level. */
function showPower(power: number, resting: boolean) {
  const p = resting ? 0 : Math.max(0, Math.min(1, power));
  const h = slotH();
  tapKnob.classList.toggle('back', resting);
  // The pin's lower edge is 7 sprite px down the knob sprite. Resting it there keeps the pin off
  // the colours still to come (at 0% it sits on the tower head, so the whole scale shows).
  tapKnob.style.top = `${slotTop() - 7 * tapScale() + p * h}px`;
  tapBeer.style.clipPath = `inset(0 0 ${h - p * h}px 0)`;
  tapEl.setAttribute('aria-valuenow', String(Math.round(p * 100)));
  // After a pour, a cream line marks how far that pour was pulled.
  if (resting && power > 0) { tapLast.style.top = `${slotTop() + power * h - 1}px`; tapLast.hidden = false; }
}
function clearLastPull() { tapLast.hidden = true; }

// ---------------- Spin pad: tap the glass where you want to hit it ----------------
const pad = $<HTMLCanvasElement>('spinpad');
const pg = pad.getContext('2d')!;
const PAD = 28, PC = 14, PR = 11;
let spin = 0;
let spinY = 0;

function drawPad() {
  const next = sim ? sim.nextOrder : -1;
  const drink = next >= 0 ? sim.orders[next].drink : 'beer';
  pg.fillStyle = '#1a0f0a';
  pg.fillRect(0, 0, PAD, PAD);
  const disc = (r: number, col: string) => {
    pg.fillStyle = col;
    for (let dy = -r; dy <= r; dy++) {
      const hw = Math.floor(Math.sqrt((r + 0.5) ** 2 - dy * dy));
      pg.fillRect(PC - hw, PC + dy, 2 * hw + 1, 1);
    }
  };
  disc(PR + 1, '#5a3a24');
  disc(PR, '#a9bcbc');
  disc(PR - 1, DRINK_COLOR[drink]);
  if (drink === 'beer') disc(PR - 5, '#f6ebd3');
  pg.fillStyle = '#ffffff';
  pg.fillRect(PC - 7, PC - 7, 2, 1);
  // Centre tick marks.
  pg.fillStyle = '#1a0f0a88';
  pg.fillRect(PC, PC - PR + 1, 1, 2);
  pg.fillRect(PC, PC + PR - 2, 1, 2);
  // The hit point.
  const mx = Math.round(PC + spin * (PR - 2)), my = Math.round(PC + spinY * (PR - 2));
  pg.fillStyle = '#1a0f0a';
  pg.fillRect(mx - 2, my - 2, 5, 5);
  pg.fillStyle = '#f2b53a';
  pg.fillRect(mx - 1, my - 1, 3, 3);
  // Curve arrows show which way the drink will bend.
  if (spin !== 0) {
    const dir = Math.sign(spin);
    pg.fillStyle = '#f3e6cc';
    const ax = dir > 0 ? PAD - 3 : 2;
    for (let i = 0; i < 3; i++) pg.fillRect(ax - dir * i, PC - i, 1, 1 + 2 * i);
  }
  const amount = Math.round(Math.abs(spin) * 100);
  $('spin-val').textContent = spin === 0 ? 'NONE' : `${spin < 0 ? 'LEFT' : 'RIGHT'} ${amount}%`;
  $('spin-short').textContent = spin === 0 ? 'off' : `${spin < 0 ? 'L' : 'R'} ${amount}%`;
}

function setSpinFromPointer(e: PointerEvent) {
  const r = pad.getBoundingClientRect();
  let dx = ((e.clientX - r.left) / r.width) * PAD - PC;
  let dy = ((e.clientY - r.top) / r.height) * PAD - PC;
  const len = Math.hypot(dx, dy);
  const max = PR - 2;
  if (len > max) { dx = (dx / len) * max; dy = (dy / len) * max; }
  let s = dx / max;
  if (Math.abs(s) < 0.12) s = 0; // a small dead zone makes "no spin" easy to hit
  const before = spin;
  spin = Math.round(s * 20) / 20;
  spinY = dy / max;
  if (e.type === 'pointerdown' || spin !== before) sfx('spin');
  drawPad();
}
pad.addEventListener('pointerdown', (e) => { pad.setPointerCapture(e.pointerId); setSpinFromPointer(e); });
pad.addEventListener('pointermove', (e) => { if (e.buttons) setSpinFromPointer(e); });
pad.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    spin = Math.max(-1, Math.min(1, Math.round((spin + (e.key === 'ArrowLeft' ? -0.1 : 0.1)) * 20) / 20));
    sfx('spin');
    drawPad();
    e.preventDefault();
  }
});
pad.tabIndex = 0;
$('spin-reset').onclick = () => { spin = 0; spinY = 0; drawPad(); sfx('spinReset'); };

// The practice nights (1, 2, 3) are for development and testing: release builds show tonight only.
const SHOW_PRACTICE = import.meta.env.DEV;
if (!SHOW_PRACTICE) $('nights-row').hidden = true;

// ---------------- Sound and language (inside the menu sheet) ----------------
mountSoundPanel($('sound'));
localize();
mountLangPicker($<HTMLSelectElement>('lang-select'));
// A new language: static text is redone by i18n; redo what this file wrote. Canvas text follows by itself.
onLangChange(() => {
  renderNights();
  updateHud();
  tipEl.hidden = true;
  if (shownCards.length) showCards();
  if (!$('result').hidden) showResult();
});
// Every button clicks, except the ones that have a sound of their own.
const OWN_SOUND = new Set(['help-btn', 'spin-reset']);
document.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button');
  if (!b || OWN_SOUND.has(b.id) || b.closest('#nights')) return;
  sfx('click');
});

// Spin is leaving the game (it serves 1 order in the whole calendar that a straight pour can't).
// The pad stays in the page, hidden, so "Show me how" can still replay stored solutions that use it.

// ---------------- Menu: one button, one sheet ----------------
const menuEl = $('menu'), menuBtn = $('menu-btn'), menuScrim = $('menu-scrim');
function setMenu(open: boolean) {
  if (open === !menuEl.hidden) return;
  if (open) cancelCharge();
  menuEl.hidden = !open;
  menuScrim.hidden = !open;
  menuBtn.setAttribute('aria-expanded', String(open));
  sfx(open ? 'open' : 'close');
}
menuBtn.onclick = () => setMenu(menuEl.hidden === true);
menuScrim.addEventListener('pointerdown', (e) => { e.preventDefault(); setMenu(false); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menuEl.hidden) setMenu(false); });

// ---------------- Things you've been shown once (demo, one-time cards) ----------------
const SEEN_KEY = 'lo-seen';
// Local dev server: every reload is a first visit again, like the progress below.
if (import.meta.env.DEV) try { localStorage.removeItem(SEEN_KEY); } catch { /* private mode */ }
const seen = new Set<string>();
try { for (const k of JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]')) seen.add(String(k)); } catch { /* storage unavailable */ }
function markSeen(...keys: string[]) {
  for (const k of keys) seen.add(k);
  try { localStorage.setItem(SEEN_KEY, JSON.stringify([...seen])); } catch { /* storage unavailable */ }
}

// ---------------- Levels and HUD ----------------
function loadLevel(i: number, asReplay = false, kind: 'REPLAY' | 'SOLUTION' = 'REPLAY') {
  if (replayKind === 'SOLUTION' && mode === 'replay') { spin = savedSpin; drawPad(); }
  if (asReplay && kind === 'SOLUTION') savedSpin = spin;
  replayKind = kind;
  lesson = null;
  shotStage = null;
  $('shotcard').hidden = true;
  if (document.getElementById('cutin')) clearCutIns();
  // A new night: no coins still flying from the last one, no show still on screen.
  document.querySelectorAll('.coin').forEach((c) => c.remove());
  coinsInFlight = 0;
  if (document.getElementById('photo')) { $('photo').hidden = true; $('fever').hidden = true; $('soclose').hidden = true; canvas.classList.remove('fever-zoom'); }
  pourShow = null;
  if (document.getElementById('joy')) { clearTimeout(joyTimer); joyEl.hidden = true; }
  peteSlapShown = false; lastServed = null;
  aimAngle = -Math.PI / 2; charging = null; charge = 0;
  if (document.getElementById('coach')) hideCoach();
  showPower(0, true);
  clearLastPull();
  levelIndex = i;
  const level = NIGHTS[i];
  sim = new Sim(level);
  renderer.reset();
  mode = asReplay ? 'replay' : 'play';
  if (!asReplay) recorded = [];
  lastStatus = 'aiming';
  aim = null;
  drag = null;
  clearTimeout(resultTimer);
  $('result').hidden = true;
  $('skip').hidden = !asReplay;
  shownHint = '';
  if (!asReplay) {
    $('hint').classList.add('fade');
    // The demo plays until you've poured your first drink ever; after that a night just starts.
    if (seen.has('demo')) closeIntro(true); else showHowto(true);
    showCards(false);
  } else {
    closeIntro(true);
    hideCards();
    setHint(kind === 'SOLUTION' ? t("Here's one way to serve everyone.") : t('Replay'));
  }
  renderNights();
  updateHud();
}

function setHint(text: string) {
  if (text === shownHint) return;
  shownHint = text;
  const el = $('hint');
  el.textContent = text;
  el.classList.remove('fade');
  clearTimeout(hintTimer);
  hintTimer = window.setTimeout(() => el.classList.add('fade'), 7000);
}

// ---------------- How to play, without words ----------------
// On a first visit the real game plays a demo pour on a throwaway copy of tonight's bar: the
// hand turns the aim, pulls the tap and lets go, over three pictograms (aim, pull, stop). It never
// blocks the bar: the first touch on the bar or the tap ends the demo and starts the night.
let wantDemo = false;
type DemoShot = { angle: number; power: number };
let demo: null | {
  sim: Sim; acc: number; shots: DemoShot[]; i: number; from: number;
  phaseAt: number; fired: boolean; settledAt: number;
} = null;
// Each demo pour: the hand touches the bar and sweeps the aim to the target (so you see aiming),
// moves over to the beer tap, pulls the knob down, holds, lets go. Then wait for the drink to
// stop before the next pour.
const DEMO_START_MS = 500, DEMO_PRESS_MS = 450, DEMO_SWEEP_MS = 1100, DEMO_REACH_MS = 650, DEMO_PULL_MS = 900, DEMO_HOLD_MS = 550;
// The hand lives on the page, not inside the bar, so it can reach the tap beside the bar.
const ghostEl = $('ghost');
document.body.appendChild(ghostEl);
const DEMO_BETWEEN_MS = 500, DEMO_AFTER_MS = 1400, DEMO_MAX_ROLL_MS = 5000;
/** Only physical effects show during the demo: no speech bubbles, tips or bonus pop-ups. */
const DEMO_EVENTS = new Set<SimEvent['t']>(['tip', 'smash', 'thud', 'contact', 'bank', 'slam', 'settled']);

function showHowto(withDemo: boolean) {
  $('howto').hidden = false;
  introOpen = true;
  wantDemo = withDemo;
  demo = null;
  $('ghost').hidden = true;
}
function closeIntro(quiet = false) {
  if (introOpen && !quiet) sfx('close');
  const wasDemo = !!demo;
  introOpen = false;
  wantDemo = false;
  demo = null;
  $('howto').hidden = true;
  $('ghost').hidden = true;
  // Clear the demo's splashes and bubbles (and its tap pull); the real bar is untouched.
  if (wasDemo) { renderer.reset(); showPower(0, true); }
}
// Menu > How to play: the demo pour (only before the first pour: closing it resets the
// renderer, which would wipe this night's broken glass and walk-outs), and the cards for
// everything on tonight's bar, seen before or not, until the next pour.
$('help-btn').onclick = () => {
  setMenu(false);
  if (mode !== 'play' || sim.status !== 'aiming' || drag) return;
  cancelCharge();
  if (sim.shots.length === 0) showHowto(true);
  showCards(true);
};

const toScreen = (x: number, y: number) => {
  const c = canvas.getBoundingClientRect(), b = board.getBoundingClientRect();
  return { x: c.left - b.left + (x / W) * c.width, y: c.top - b.top + (y / H) * c.height };
};

/** What the demo aims at: an item it can bump, so you see that hitting things is allowed. */
type DemoTarget = { x: number; y: number; label: string };
function demoTarget(level: Level): DemoTarget {
  // A bonus item (peanuts, cards) if there is one, else an old drink; the nearest of those, so
  // the demo is short and the hit is easy to see.
  const s = level.start;
  const near = (a: DemoTarget, b: DemoTarget) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y);
  const bonus: DemoTarget[] = [
    ...(level.bowl ? [{ x: level.bowl.x, y: level.bowl.y, label: 'Peanuts: hit them for a bonus' }] : []),
    ...level.props.filter((p) => p.kind === 'cards').map((p) => ({ x: p.x, y: p.y, label: 'Cards: hit them for a bonus' })),
  ].sort(near);
  const old = level.glasses.map((g) => ({ x: g.x, y: g.y, label: 'Old drink: knock it in = trick shot' })).sort(near);
  const items = bonus.length ? bonus : old;
  // No item at all: a bank shot off the left rail, about a third of the way up.
  return items[0] ?? { x: level.counter.x, y: s.y - level.counter.h * 0.35, label: 'Gold rail: bounces' };
}
function aimAt(level: Level, t: { x: number; y: number }): DemoShot {
  const s = level.start;
  const dx = t.x - s.x, dy = t.y - s.y;
  return { angle: Math.atan2(dy, dx), power: Math.max(0.35, Math.min(0.8, 0.2 + Math.hypot(dx, dy) / 600)) };
}
/** Two pours: into the bonus item, then the aim swings to the other side, at the first circle. */
function demoShots(level: Level): DemoShot[] {
  const s = level.start, item = demoTarget(level);
  const itemSide = Math.sign(item.x - s.x) || -1;
  const other = level.orders.find((o) => Math.sign(o.x - s.x) === -itemSide)
    ?? { x: s.x - itemSide * level.counter.w * 0.3, y: item.y };
  return [aimAt(level, item), aimAt(level, other)];
}

function runDemo(now: number, dt: number) {
  const level = sim.level;
  if (!demo) {
    renderer.reset();
    demo = { sim: new Sim(level), acc: 0, shots: demoShots(level), i: 0, from: -Math.PI / 2, phaseAt: now + DEMO_START_MS, fired: false, settledAt: 0 };
  }
  const d = demo;
  let a: Aim | null = null;
  const shot = d.shots[d.i];
  if (shot && !d.fired) {
    const t = now - d.phaseAt;
    if (t >= 0) {
      // A finger touches the bar on the old aim and slides to the new one (the line follows it),
      // then the hand moves over to the beer tap, pulls the knob down to the strength, holds,
      // and lets go.
      const ease = (k: number) => 1 - (1 - Math.min(1, Math.max(0, k))) ** 2;
      const aimed = DEMO_PRESS_MS + DEMO_SWEEP_MS;
      const k2 = ease((t - DEMO_PRESS_MS) / DEMO_SWEEP_MS);
      const kReach = ease((t - aimed) / DEMO_REACH_MS);
      const k3 = ease((t - aimed - DEMO_REACH_MS) / DEMO_PULL_MS);
      const turn = Math.atan2(Math.sin(shot.angle - d.from), Math.cos(shot.angle - d.from));
      const angle = d.from + turn * k2;
      const power = shot.power * k3;
      a = { angle, power };
      showPower(power, false);
      const onBar = barPoint(angle), onKnob = knobPoint();
      placeHand(onBar.x + (onKnob.x - onBar.x) * kReach, onBar.y + (onKnob.y - onBar.y) * kReach);
      if (t > aimed + DEMO_REACH_MS + DEMO_PULL_MS + DEMO_HOLD_MS) {
        d.sim.fire(shot.angle, shot.power, 0);
        d.fired = true;
        d.settledAt = 0;
        d.phaseAt = now;
        $('ghost').hidden = true;
        showPower(0, true);
      }
    }
  }
  // Run the copy's physics at the game's fixed step. Only physical effects reach the screen.
  d.acc += dt;
  for (let n = 0; d.acc >= STEP_MS && n < 6; n++, d.acc -= STEP_MS) {
    d.sim.step();
    for (const ev of d.sim.events) if (DEMO_EVENTS.has(ev.t)) renderer.handle(ev, d.sim);
    d.sim.events = [];
  }
  if (d.fired && !d.settledAt && ((d.sim.status !== 'rolling' && now - d.phaseAt > 500) || now - d.phaseAt > DEMO_MAX_ROLL_MS)) d.settledAt = now;
  if (d.fired && d.settledAt) {
    const last = d.i >= d.shots.length - 1;
    if (now - d.settledAt > (last ? DEMO_AFTER_MS : DEMO_BETWEEN_MS)) {
      if (last || d.sim.status !== 'aiming') demo = null; // loop from the start
      else { d.from = shot.angle; d.i++; d.fired = false; d.phaseAt = now; }
    }
  }
  renderer.draw(d.sim, a, false, 0);
}

/** Where the demo finger touches the bar: along the aim, well up from the drink, where aiming
 * is finest. In page (viewport) pixels. */
function barPoint(angle: number) {
  const s = sim.level.start, reach = 200; // world units from the drink
  const c = canvas.getBoundingClientRect();
  return { x: c.left + ((s.x + Math.cos(angle) * reach) / W) * c.width, y: c.top + ((s.y + Math.sin(angle) * reach) / H) * c.height };
}
/** The middle of the tap's wooden knob, in page pixels (it moves as the tap is pulled). */
function knobPoint() {
  const k = tapKnob.getBoundingClientRect();
  return { x: k.left + k.width * 0.22, y: k.top + k.height * 0.5 };
}
/** Puts the demo hand's fingertip on a point of the page. */
function placeHand(x: number, y: number) {
  ghostEl.style.left = `${x}px`;
  ghostEl.style.top = `${y}px`;
  ghostEl.hidden = false;
}

/** One-time cards: the first time a thing appears for you, a small card points at it with an
 * icon and a word or two. It goes after your first pour and never comes back (remembered per
 * browser). Bonus items need no card: their rings and Pete's dream already say "hit me". */
type NewThing = { key: string; x: number; y: number; icon: string; text: string; danger: boolean };
let shownCards: string[] = [];
/** Tonight's things worth a card: only the ones you haven't seen, or all of them (`all`, from the menu). */
function newThings(L: Level, all = false): NewThing[] {
  const out: NewThing[] = [];
  const hat = L.props.find((p) => p.kind === 'hat');
  if (hat) out.push({ key: 'hat', x: hat.x, y: hat.y - 8, icon: `<img src="${ITEM_FILES['./assets/sprites/item-hat.png']}" width="27" height="20" alt="">`, text: t('HANDS OFF'), danger: true });
  const pete = L.arm && L.npcs.find((n) => n.id === L.arm!.owner);
  if (pete) out.push({ key: 'arm', x: pete.side === 'left' ? 120 : 270, y: L.arm!.y - 10, icon: `<img src="${peteArmUrl}" width="36" height="8" alt="">`, text: t('IT SLAPS'), danger: true });
  const timber = L.rails.find((r) => (r.side === 'left' || r.side === 'right') && r.type === 'timber');
  if (timber) out.push({ key: 'timber', x: timber.side === 'left' ? L.counter.x + 4 : L.counter.x + L.counter.w - 4, y: (timber.from + timber.to) / 2, icon: '<span style="display:block;width:6px;height:18px;background:#3a2518;border:2px solid #1a0f0a"></span>', text: t('STOPS DEAD'), danger: false });
  const pd = sim.puddles[0];
  if (pd) {
    const cx = pd.poly.reduce((n, p) => n + p.x, 0) / pd.poly.length, cy = pd.poly.reduce((n, p) => n + p.y, 0) / pd.poly.length;
    const sticky = pd.drink === 'sarsaparilla';
    out.push({ key: sticky ? 'sticky' : 'slick', x: cx, y: cy, icon: `<span style="display:block;width:18px;height:10px;border-radius:40%;background:${sticky ? '#7a3a1e' : '#e8b24a'};border:2px solid #1a0f0a"></span>`, text: sticky ? t('STICKY') : t('SLIPPERY'), danger: false });
  }
  return out.filter((t) => all || !seen.has('card-' + t.key)).slice(0, 3);
}
/** Bumped on every showCards/hideCards, so a placement queued for an earlier night is dropped. */
let cardsToken = 0;
let cardsAll = false;
function showCards(all = cardsAll) {
  const box = $('cards');
  box.innerHTML = '';
  const token = ++cardsToken;
  cardsAll = all;
  const things = newThings(sim.level, all);
  shownCards = things.map((t) => 'card-' + t.key);
  if (!things.length) return;
  // Wait a frame so the canvas has its size, then place each card above its thing.
  requestAnimationFrame(() => {
    if (token !== cardsToken) return;
    box.innerHTML = '';
    const bw = box.clientWidth;
    const placed: { x: number; y: number }[] = [];
    for (const th of things) {
      const p = toScreen(th.x, th.y);
      const el = document.createElement('div');
      el.className = `newcard${th.danger ? ' danger' : ''}`;
      el.innerHTML = `${th.icon}<span>${th.text}</span><span class="new">${t('NEW')}</span>`;
      box.appendChild(el);
      let y = p.y;
      while (placed.some((q) => Math.abs(q.y - y) < 30 && Math.abs(q.x - p.x) < 110)) y -= 30;
      const w = el.offsetWidth;
      const x = Math.max(w / 2 + 4, Math.min(bw - w / 2 - 4, p.x));
      el.style.left = `${x}px`; el.style.top = `${y}px`;
      el.style.setProperty('--arrow', `${Math.max(10, Math.min(w - 10, w / 2 + (p.x - x)))}px`);
      placed.push({ x, y });
    }
  });
}
/** After the first pour the cards have done their job: hide them and never show them again. */
function hideCards(remember = false) {
  if (remember && shownCards.length) markSeen(...shownCards);
  shownCards = [];
  cardsAll = false;
  cardsToken++;
  $('cards').innerHTML = '';
}

function renderNights() {
  const nav = $('nights');
  nav.innerHTML = '';
  NIGHTS.forEach((l, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    const daily = dailyLoaded && i === 0;
    b.textContent = daily ? t('TODAY') : String(dailyLoaded ? i : l.night);
    if (daily) b.classList.add('today');
    const vars = { n: l.night, title: nightTitle(l.title) };
    b.setAttribute('aria-label', daily ? t('Tonight: night {n}, {title}', vars) : t('Practice night {n}: {title}', vars));
    if (i === levelIndex) b.setAttribute('aria-current', 'true');
    b.onclick = () => { sfx('night'); setMenu(false); loadLevel(i); };
    nav.appendChild(b);
  });
}

type PourMark = 'miss' | 'served' | 'perfect' | 'bonus' | '';
/** One pour in the HUD: a 9x11 pixel glass, stamped with what happened to it (drawn as rects so it stays crisp). */
function pixelGlass(fill: string, mark: PourMark = '') {
  const K = '#1a0f0a';
  const r = (x: number, y: number, w: number, h: number, c: string) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/>`;
  let s = r(0, 1, 9, 1, K) + r(0, 1, 1, 11, K) + r(8, 1, 1, 11, K) + r(0, 11, 9, 1, K) + r(1, 2, 7, 9, '#a9bcbc') + r(2, 4, 5, 6, fill) + r(2, 3, 1, 1, '#ffffff');
  if (mark === 'miss') {
    // A big red X over the glass, with a dark outline.
    for (let i = 0; i < 7; i++) s += r(i, 2 + i, 2, 2, K) + r(6 - i, 2 + i, 2, 2, K);
    for (let i = 0; i < 7; i++) s += r(i, 2 + i, 2, 1, '#e8664a') + r(6 - i, 2 + i, 2, 1, '#e8664a');
  } else if (mark === 'served' || mark === 'perfect') {
    // A tick; a perfect pour gets a brighter tick and a white sparkle.
    const steps = [[0, 3], [1, 4], [2, 5], [3, 4], [4, 3], [5, 2], [6, 1]];
    const y0 = mark === 'perfect' ? 4 : 3;
    s += steps.map(([x, y]) => r(x, y + y0, 2, 2, K)).join('') + steps.map(([x, y]) => r(x + 1, y + y0, 1, 1, mark === 'perfect' ? '#f2c14a' : '#d9a441')).join('');
    if (mark === 'perfect') s += r(6, 1, 1, 3, '#ffffff') + r(5, 2, 3, 1, '#ffffff') + r(1, 1, 1, 1, '#ffffff') + r(8, 6, 1, 1, '#ffffff');
  } else if (mark === 'bonus') {
    s += r(3, 2, 3, 9, K) + r(0, 5, 9, 3, K) + r(4, 3, 1, 7, '#6dbb4a') + r(1, 6, 7, 1, '#6dbb4a');
  }
  return `<svg width="20" height="26" viewBox="0 0 10 13" shape-rendering="crispEdges" aria-hidden="true">${s}</svg>`;
}

/** How many earned glasses the HUD has already shown, so only a new one plays its pop. */
let earnedShown = 0;
function updateHud() {
  const level: Level = sim.level;
  // Who to pour for is on the bar itself (the next customer calls their drink), so the HUD is
  // only the glasses left and the tips, both on the beer tap.
  const pours = $('bottles');
  pours.innerHTML = '';
  // Pours left are all the same full glass; used ones get a stamp: red X miss/spill, gold tick
  // served, star perfect, green plus bonus.
  // Glasses earned by perfect serves join the row at the end.
  const total = level.pours + sim.extraPours;
  pours.classList.toggle("many", total > 6); // long rows shrink instead of wrapping
  for (let i = 0; i < total; i++) {
    const result = sim.pourResults[i];
    const mark: PourMark = !result ? '' : result === 'perfect' ? 'perfect' : result === 'served' || result === 'trick' ? 'served' : result === 'peanuts' || result === 'cards' || result === 'double' ? 'bonus' : 'miss';
    const fill = !result ? '#f2b53a' : '#3a2a20'; // used glasses are emptied, so the stamp stands out
    pours.insertAdjacentHTML('beforeend', pixelGlass(fill, mark));
    if (i >= level.pours) {
      const g = pours.lastElementChild as SVGElement;
      g.classList.add('earned');
      if (i - level.pours >= earnedShown) g.classList.add('new'); // only a glass earned just now pops in
    }
  }
  earnedShown = sim.extraPours;
  pours.setAttribute('aria-label', t('{n} of {total} pours left', { n: sim.poursLeft, total }));
  sizeGlasses();
  // While coins are flying the total waits for them (they count it up when they land).
  if (!coinsInFlight) setTips(sim.tips);
  drawPad();
}

// Size the bar from the whole stage (minus the beer tap), not from the board, so the
// board can shrink to the bar's width and keep the tap right next to it.
const stage = $('stage');
// Must match the landscape media query in style.css: there the phone layout stands centred at
// full height, with the saloon wall on both sides and the back-bar shelf on the left wall.
const landscape = matchMedia('(min-width: 600px) and (min-aspect-ratio: 1/1)');
/** Desktop: the narrowest each wall beside the bar may get (the shelf needs room). */
const WING_MIN = 130;
// Portrait: the bar may lose up to FLOOR_CROP world units of empty floor on each side (nobody
// stands that far out) so it can be as big as the screen's width allows.
const FLOOR_CROP = 44;
/** Tonight's glasses: on the back-bar shelf on desktop. On portrait screens they stand on the floor
 * in the bar's bottom-right corner, beside the tap (E1), stacked from the bottom up. */
function placeBottles() {
  const bottles = $('bottles');
  const home = landscape.matches ? $('backbar') : board;
  if (bottles.parentElement !== home) home.appendChild(bottles);
}
/** Bar units down the bar below which no customer sits or has their name (the lowest seat in the
 * calendar is at 430), so the glasses never cover anyone. */
const GLASSES_FROM_Y = 478;
/** Portrait: full-size glasses (36 px tall) between the floor's bottom and GLASSES_FROM_Y. When one
 * column would make them small (a bar that fills the height leaves little floor), they stand in two
 * columns, which still stay clear of the bar's rail; only then do they shrink. */
function sizeGlasses() {
  const el = $('bottles'), n = el.children.length;
  if (landscape.matches || !n) return;
  const c = canvas.getBoundingClientRect(), b = board.getBoundingClientRect();
  const room = b.bottom - 8 - (c.top + (GLASSES_FROM_Y / H) * c.height);
  const gap = 4, full = 36;
  let cols = 1, gh = full;
  for (; cols <= 2; cols++) {
    const rows = Math.ceil(n / cols);
    gh = (room - gap * (rows - 1)) / rows;
    if (gh >= 30 || cols === 2) break;
  }
  el.style.setProperty('--gh', `${Math.max(16, Math.min(full, gh))}px`);
  el.style.setProperty('--cols', String(cols));
}
/** Desktop: the back-bar shelf fits its wall (Reddit's window leaves a narrow one): up to four
 * glasses a row at full size, fewer columns before smaller glasses. */
function sizeShelf() {
  const wall = $('wing-left').clientWidth - 24; // the wall's own side padding
  const room = wall - 2 * 14 - 2 * 3; // the shelf's padding and frame
  const gap = 10;
  let cols = 4, g = 34;
  while (cols > 2 && cols * g + (cols - 1) * gap > room) cols--;
  if (cols * g + (cols - 1) * gap > room) g = Math.max(16, Math.floor((room - (cols - 1) * gap) / cols));
  const shelf = $('backbar');
  shelf.style.setProperty('--cols', String(cols));
  shelf.style.setProperty('--g', `${g}px`);
  shelf.style.setProperty('--row', `${Math.round(g * 1.3) + 22}px`);
}
function fit() {
  placeBottles();
  requestAnimationFrame(() => showPower(0, true));
  const s = stage.getBoundingClientRect();
  const tap = tapEl.getBoundingClientRect().width;
  // Desktop: size from the window height, not the stage (the bar itself would hold the stage open
  // when the window shrinks), and leave room for both walls.
  const height = landscape.matches ? document.documentElement.clientHeight : s.height;
  let w = (landscape.matches ? document.documentElement.clientWidth - 2 * WING_MIN : s.width) - tap;
  if (!landscape.matches) w = (w * W) / (W - 2 * FLOOR_CROP); // the board clips the empty floor edges
  renderer.resize(Math.max(100, w), Math.max(100, height));
  // Any floor around the bar continues the canvas's floor boards (one line every 9 buffer
  // pixels, from x = 4), so no part of the screen reads as empty.
  const cw = parseFloat(canvas.style.width);
  const k = cw / PW;
  board.style.setProperty('--fk', `${k}px`);
  board.style.setProperty('--fx', `${(board.clientWidth - cw) / 2 + 4 * k}px`);
  // Speech bubbles stay inside the part of the bar the board shows.
  renderer.setHiddenEdge((cw - board.clientWidth) / 2);
  sizeGlasses();
  if (landscape.matches) sizeShelf();
  // Keep the one-time cards on their things when the bar is resized.
  if (shownCards.length) requestAnimationFrame(() => showCards());
}
new ResizeObserver(fit).observe(stage);
addEventListener('resize', fit);
addEventListener('resize', () => fitCard());

// ---------------- What's this? Hover (mouse) or tap (touch) to explain things ----------------
type Tip = { title: string; text: string; tone: 'danger' | 'order' | 'bonus' | 'info' };
const QUIRK: Record<string, () => string> = {
  sheriff: () => t('His hat is on the bar. Touch it or splash it and he walks out.'),
  dutch: () => t('Loud, thirsty, and fond of his beer.'),
  twofist: () => t('Drinks rye with both hands.'),
  lavinia: () => t('Card shark. Knock her deck to expose her cheating, for a bonus.'),
  pete: () => t('Asleep on his elbow. When it slips, his arm slaps across the bar.'),
};
/** Upper case the way the player's language does it. */
const up = (s: string) => s.toLocaleUpperCase(locale());
/** "Dutch's beer", in the player's language. */
const whose = (owner: NpcId, drink: string) => t("{who}'s {drink}", { who: t(NPCS[owner].short), drink: t(drink) });
function npcOrders(id: string) {
  const list = sim.orders.map((o, i) => ({ o, i })).filter(({ o }) => o.owner === id);
  if (!list.length) return t('Not ordering tonight.');
  if (sim.left.has(id as never)) return t('Walked out.');
  return list.map(({ o, i }) => {
    const vars = { n: i + 1, drink: t(o.drink) };
    return o.served ? t('Order {n}: {drink} (served).', vars) : i === sim.nextOrder ? t('Order {n}: {drink} (pour this now).', vars) : t('Order {n}: {drink}.', vars);
  }).join(' ');
}
function describeAt(wx: number, wy: number): Tip | null {
  const L = sim.level;
  const near = (x: number, y: number, r: number) => Math.hypot(wx - x, wy - y) <= r;
  for (const p of sim.props) {
    if (!p.body || !near(p.body.position.x, p.body.position.y, 18)) continue;
    if (p.kind === 'hat') return { tone: 'danger', title: t("SHERIFF'S HAT · AVOID"), text: t('Touch it or splash it and the sheriff walks out, taking his order and his tip with him.') };
    return { tone: 'bonus', title: t("LAVINIA'S DECK · BONUS"), text: t('Knock it with a drink to expose her hidden ace.') };
  }
  if (sim.bowl && near(sim.bowl.position.x, sim.bowl.position.y, 17)) {
    return { tone: 'bonus', title: t('PEANUT BOWL · BONUS'), text: L.bonus ? t("Push it into Pete's dotted spot for a bonus. It's heavy: a straight hit bounces your drink back.") : t('Heavy. A straight hit bounces your drink back.') };
  }
  for (const g of sim.glasses) {
    if (!g.body || !near(g.body.position.x, g.body.position.y, 13)) continue;
    const who = up(g.owner ? whose(g.owner, g.drink) : t(g.drink));
    if (g.role === 'served') return { tone: 'info', title: t('{what} · SERVED', { what: who }), text: g.second ? t('Their second drink: a double (+25c).') : t("Knock it out of its circle and they'll want another. Knock another of theirs in for a double (+25c).") };
    if (g.role === 'stray') return { tone: 'order', title: t('{what} · MISSED', { what: who }), text: t('Still counts if you knock it into its circle (a trick shot, +25c). Drinks bounce off each other.') };
    // Any drink just like the one a customer asked for counts in their circle (playtest, Dec 2).
    const wants = sim.orders.find((o) => o.drink === g.drink && !o.cancelled);
    if (wants) return { tone: 'order', title: who, text: t("Knock it into {who}'s circle and it counts: a trick shot (+25c), or a double if they're already served.", { who: t(NPCS[wants.owner].short) }) };
    return { tone: 'info', title: who, text: t('A drink already on the bar. Drinks bounce off each other.') };
  }
  for (const p of L.posts) {
    if (!near(p.x, p.y, p.r + 6)) continue;
    return { tone: 'info', title: p.kind === 'tap' ? t('BEER TAP') : t('TIP JAR'), text: t("Doesn't move. Drinks bounce off it, but slam into it too hard and yours spills.") };
  }
  for (const n of L.npcs) {
    const x = n.side === 'left' ? 82 : 310;
    if (Math.abs(wx - x) < 32 && Math.abs(wy - n.y) < 36) return { tone: n.id === 'sheriff' ? 'danger' : 'info', title: t(NPCS[n.id].name), text: `${npcOrders(n.id)} ${QUIRK[n.id]()}` };
  }
  for (let i = 0; i < sim.orders.length; i++) {
    const o = sim.orders[i];
    if (!near(o.x, o.y, o.r + 3)) continue;
    return { tone: 'order', title: t('ORDER {n} · {what}', { n: i + 1, what: up(whose(o.owner, o.drink)) }), text: o.served ? t('Served.') : t('Stop the drink inside this circle. Closer to the middle, bigger tip.') };
  }
  if (L.bonus && near(L.bonus.x, L.bonus.y, L.bonus.r + 3)) return { tone: 'bonus', title: t("PETE'S PEANUT SPOT"), text: t('Slide the peanut bowl in here for a bonus.') };
  for (let i = sim.puddles.length - 1; i >= 0; i--) {
    const pd = sim.puddles[i];
    if (!pointInPoly(wx, wy, pd.poly)) continue;
    const sticky = pd.drink === 'sarsaparilla';
    return { tone: 'info', title: t('{drink} PUDDLE', { drink: up(t(pd.drink)) }), text: sticky ? t('Sticky: drinks slow down fast in it.') : t('Slippery: drinks slide further across it.') };
  }
  const c = L.counter;
  const side = wx < c.x + 10 ? 'left' : wx > c.x + c.w - 10 ? 'right' : null;
  if (side && wy > c.y && wy < c.y + c.h) {
    const rail = L.rails.find((r) => r.side === side && wy >= r.from && wy <= r.to);
    if (!rail) return { tone: 'danger', title: t('NO RAIL'), text: t('Drinks slide straight off here and smash.') };
    return rail.type === 'brass'
      ? { tone: 'info', title: t('BRASS RAIL'), text: t('Bouncy. Bank shots off it earn +15c. Spin changes the bounce.') }
      : { tone: 'info', title: t('TIMBER RAIL'), text: t('Dead wood. Drinks stop with a thud.') };
  }
  return null;
}
const tipEl = $('tip');
let tipTimer = 0;
function showTip(e: PointerEvent, linger: boolean) {
  const p = toWorld(e);
  const t = describeAt(p.x, p.y);
  if (!t) { tipEl.hidden = true; return; }
  tipEl.className = `tip tip-${t.tone}`;
  tipEl.innerHTML = `<strong>${t.title}</strong><span>${t.text}</span>`;
  tipEl.hidden = false;
  const b = board.getBoundingClientRect();
  const x = e.clientX - b.left, y = e.clientY - b.top;
  const w = tipEl.offsetWidth, h = tipEl.offsetHeight;
  tipEl.style.left = `${Math.max(4, Math.min(b.width - w - 4, x - w / 2))}px`;
  tipEl.style.top = `${y - h - 14 < 4 ? y + 18 : y - h - 14}px`;
  clearTimeout(tipTimer);
  if (linger) tipTimer = window.setTimeout(() => { tipEl.hidden = true; }, 3200);
}
// Hovering an item with the mouse only shows a small "?"; clicking it (without aiming) explains it.
const qmark = document.createElement('span');
qmark.className = 'qmark';
qmark.textContent = '?';
qmark.hidden = true;
board.appendChild(qmark);
function hoverMark(e: PointerEvent) {
  const p = toWorld(e);
  const t = describeAt(p.x, p.y);
  if (!t || !tipEl.hidden) { qmark.hidden = true; return; }
  const b = board.getBoundingClientRect();
  qmark.style.left = `${e.clientX - b.left + 12}px`;
  qmark.style.top = `${e.clientY - b.top - 14}px`;
  qmark.hidden = false;
}
canvas.addEventListener('pointermove', (e) => { if (!drag && e.pointerType === 'mouse') hoverMark(e); else qmark.hidden = true; });
canvas.addEventListener('pointerdown', () => { qmark.hidden = true; });
// Touch fires pointerleave right after lifting the finger, so only a mouse leaving hides these.
canvas.addEventListener('pointerleave', (e) => { if (!drag && e.pointerType === 'mouse') { tipEl.hidden = true; qmark.hidden = true; } });

// ---------------- Reaction cut-ins: a big portrait slides in for the big moments ----------------
// Art is keyed "<customer>-<mood>", with "<customer>-any" as that customer's fallback for
// any mood. A moment without art simply shows no cut-in (the small speech bubble still appears).
const PORTRAITS: Record<string, string> = Object.fromEntries(
  Object.entries(PORTRAIT_FILES).map(([file, src]) => [file.split('/').pop()!.replace('.webp', ''), src]),
);
/** Background colour of the cut-in band per mood. */
const CUTIN_MOOD: Record<string, string> = { angry: 'mood-angry', happy: 'mood-happy', surprised: 'mood-surprised', sly: 'mood-sly' };
let peteSlapShown = false;
let lastServed: NpcId | null = null;
const DRY_LINES: Record<string, string> = {
  sheriff: "Outta bottles? I'll be at the next saloon.",
  dutch: 'That was the LAST bottle?! I came here thirsty!',
  twofist: 'Both hands empty. Not a good look, barkeep.',
  lavinia: 'All night and not a single drink. Charming.',
  pete: '*SLAP* ...where\'s my drink?!',
};
const SLY_LINES: Record<string, string> = {
  sheriff: "Not bad, kid. Not bad at all.",
  dutch: 'Same again tomorrow, eh? Ha!',
  twofist: 'Steady hands. I could use you at the tables.',
  lavinia: "Darling, you'd clean up at poker.",
  pete: '...zzz... same again... zzz',
};
// Two cut-in slots: the usual one, and a second one just below it for when the night ends
// with two reactions at once (the last customer served, then the one still waiting).
const cutinEl = $('cutin');
const cutinLow = cutinEl.cloneNode(true) as HTMLElement;
cutinLow.id = 'cutin-low';
cutinLow.classList.add('lower');
cutinLow.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
cutinEl.after(cutinLow);
const cutinTimers = new Map<HTMLElement, number>();
/** A reaction cut-in. With `stamp` (the big wins, G1) the band shows a stamp, e.g. "PERFECT!"
 * and "+50¢", instead of a speech line. */
function cutIn(npc: string, mood: string, line: string, el: HTMLElement = cutinEl, ms = 2200, stamp?: { word: string; plus: string }) {
  const src = PORTRAITS[`${npc}-${mood}`] ?? PORTRAITS[`${npc}-any`];
  if (!src) return;
  el.classList.remove(...Object.values(CUTIN_MOOD));
  el.classList.add(CUTIN_MOOD[mood] ?? 'mood-angry');
  el.classList.toggle('stamp-mode', !!stamp);
  el.querySelector('.cutin-stamp b')!.textContent = stamp?.word ?? '';
  el.querySelector('.cutin-stamp span')!.textContent = stamp?.plus ?? '';
  // The portrait stands on the side of the bar where the customer sits, facing the bar.
  el.classList.toggle('right', sim.level.npcs.find((n) => n.id === npc)?.side === 'right');
  el.querySelector('img')!.src = src;
  const name = NPCS[npc as keyof typeof NPCS]?.name;
  el.querySelector('.cutin-bubble span')!.textContent = name ? t(name) : '';
  el.querySelector('.cutin-bubble strong')!.textContent = line;
  el.hidden = false;
  if (stamp) fitStamp(el.querySelector('.cutin-stamp b'));
  sfx('cutin');
  el.classList.remove('in', 'out');
  void el.offsetWidth; // restart the slide-in
  el.classList.add('in');
  clearTimeout(cutinTimers.get(el));
  cutinTimers.set(el, window.setTimeout(() => hideCutIn(el), ms));
}
/** A stamp stays on one line: in a language where its word is long, the word shrinks to fit the bar. */
function fitStamp(el: HTMLElement | null) {
  if (!el) return;
  el.style.fontSize = '';
  const max = board.clientWidth * 0.86, w = el.scrollWidth;
  if (w > max) el.style.fontSize = `${(parseFloat(getComputedStyle(el).fontSize) * max) / w}px`;
}
function hideCutIn(el: HTMLElement = cutinEl) {
  if (el.hidden) return;
  el.classList.add('out');
  clearTimeout(cutinTimers.get(el));
  cutinTimers.set(el, window.setTimeout(() => { el.hidden = true; }, 260));
}
function clearCutIns() {
  for (const el of [cutinEl, cutinLow]) { clearTimeout(cutinTimers.get(el)); el.hidden = true; }
}
/** A customer's reaction portrait (happy, angry, surprised), no text, in the floor space on their side of the bar. */
const joyEl = $('joy') as HTMLImageElement;
let joyTimer = 0;
function reactPop(owner: NpcId, mood: 'happy' | 'angry' | 'surprised') {
  const src = PORTRAITS[`${owner}-${mood}`] ?? PORTRAITS[`${owner}-any`];
  const npc = sim.level.npcs.find((n) => n.id === owner);
  if (!src || !npc) return;
  const c = sim.level.counter, bw = board.clientWidth, bh = board.clientHeight;
  const barL = toScreen(c.x, 0).x, barR = toScreen(c.x + c.w, 0).x;
  const left = npc.side === 'left';
  const room = left ? barL : bw - barR; // floor between the board edge and the bar
  const w = Math.max(44, Math.min(150, room - 14));
  joyEl.src = src;
  // Portraits face right; customers on the right of the bar get a mirrored one, facing the bar.
  joyEl.style.setProperty('--flip', left ? '1' : '-1');
  joyEl.style.width = `${w}px`;
  joyEl.style.left = `${left ? Math.max(2, barL - 10 - w) : Math.min(bw - w - 2, barR + 10)}px`;
  joyEl.style.top = `${Math.max(w * 0.6, Math.min(bh - w * 0.6, toScreen(0, npc.y).y))}px`;
  joyEl.hidden = false;
  joyEl.classList.remove('in', 'out');
  void joyEl.offsetWidth; // restart the pop
  joyEl.classList.add('in');
  holdReact(1500);
}
function hideReact() { clearTimeout(joyTimer); joyEl.hidden = true; }
/** Keeps the current reaction portrait up for `ms` more, then fades it. */
function holdReact(ms: number) {
  clearTimeout(joyTimer);
  joyTimer = window.setTimeout(() => {
    joyEl.classList.add('out');
    joyTimer = window.setTimeout(() => { joyEl.hidden = true; }, 200);
  }, ms);
}
for (const el of [cutinEl, cutinLow]) el.addEventListener('pointerdown', (e) => { e.stopPropagation(); hideCutIn(el); });

// ---------------- Input: drag on the bar to turn the aim, pull the beer tap to pour ----------------
// Playtesters found one drag doing both jobs (angle = aim, length = strength) too sensitive:
// any wobble while pulling for strength also swung the aim. Now they're two controls, like the
// cue and the power stick in 8 Ball Pool. Dragging sideways anywhere on the bar turns the aim
// from where it is (playtest: pointing the aim at the finger made it jump to each touch, and the
// finger hid the line), 30% finer than pointing used to be. Lifting the finger never pours. The
// tap sets the strength and pours when you let go.
function toWorld(e: PointerEvent) {
  const r = canvas.getBoundingClientRect();
  return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
}
/** Screen px a finger may wander on the bar and still count as a tap (which explains an item). */
const TAP_SLOP = 8;

/**
 * Radians the aim turns per unit (bar coordinates) the finger slides sideways. Pointing at a
 * finger mid-bar (about 250 units from the drink) turned it 1/250 per unit; this is 30% less.
 * A full drag across the bar turns the aim about 62 degrees.
 */
const AIM_PER_UNIT = 0.7 / 250;
/** A mouse aims the same way as a finger, but turns the aim this much faster: mouse sweeps are
 * longer than finger slides, and a desktop bar is drawn bigger. A full drag across turns ~93°. */
const MOUSE_AIM_BOOST = 1.5;
/** Turns the aim by how far the finger (or mouse) has slid sideways since it touched down. */
function aimByDrag(e: PointerEvent) {
  if (!drag) return;
  const rate = AIM_PER_UNIT * (e.pointerType === 'mouse' ? MOUSE_AIM_BOOST : 1);
  aimAngle = clampAngle(drag.aim0 + (toWorld(e).x - drag.wx0) * rate);
  aimTick();
}
/** A soft tick for every few degrees the aim turns, like a ratchet. */
let tickAngle = -Math.PI / 2;
function aimTick() {
  if (Math.abs(aimAngle - tickAngle) < (3 * Math.PI) / 180) return;
  tickAngle = aimAngle;
  sfx('aim');
}
/** The tap ratchets every tenth of a pull, higher the further down it goes. */
let pullStep = 0;
function pullTick() {
  const step = Math.floor(charge * 10);
  if (step !== pullStep) { if (step > 0) sfx('tapPull', charge); pullStep = step; }
}

// Mouse and touch play the same: drag sideways on the bar to aim (a mouse a bit faster), pull the
// beer tap down to pour. A click or tap without dragging explains the thing under it.
canvas.addEventListener('pointerdown', (e) => {
  if (mode !== 'play' || sim.status !== 'aiming' || sim.poursLeft <= 0) return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  // The bar is never covered: the first touch ends the demo and goes straight to aiming, and the
  // cards go as soon as you grab to aim (playtest).
  if (introOpen) closeIntro(true);
  if (shownCards.length) hideCards(true);
  canvas.setPointerCapture(e.pointerId);
  $('hint').classList.add('fade');
  tipEl.hidden = true;
  drag = { x0: e.clientX, y0: e.clientY, moved: false, wx0: toWorld(e).x, aim0: aimAngle };
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag) return;
  if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > TAP_SLOP) drag.moved = true;
  aimByDrag(e);
});
canvas.addEventListener('pointerup', (e) => {
  const tapped = !drag || !drag.moved;
  if (tapped && drag) aimAngle = drag.aim0; // a tap explains an item; it doesn't nudge the aim
  drag = null;
  if (tapped) showTip(e, true);
});
canvas.addEventListener('pointercancel', () => { drag = null; });

// The tap: press anywhere on it and drag down. The knob follows the finger 1:1 down the slot,
// so a full pull is the whole height of the bar. Push back to the top and let go to cancel.
tapEl.addEventListener('pointerdown', (e) => {
  if (mode === 'play' && introOpen) closeIntro();
  if (mode === 'play' && shownCards.length) hideCards(true);
  if (!canShoot() || charging) return;
  e.preventDefault();
  tapEl.setPointerCapture(e.pointerId);
  tapEl.classList.add('grab');
  tipEl.hidden = true;
  charging = { by: 'tap', started: performance.now(), y0: e.clientY };
  charge = 0; pullStep = 0;
  sfx('tapGrab');
  showPower(0, false);
});
tapEl.addEventListener('pointermove', (e) => {
  if (charging?.by !== 'tap') return;
  charge = Math.max(0, Math.min(1, (e.clientY - charging.y0) / slotH()));
  pullTick();
  showPower(charge, false);
});
tapEl.addEventListener('pointerup', () => { if (charging?.by === 'tap') { $('hint').classList.add('fade'); shootCharged(TAP_MIN); } });
tapEl.addEventListener('pointercancel', () => { if (charging?.by === 'tap') { cancelCharge(); sfx('tapCancel'); $('hint').classList.add('fade'); } });

// ---------------- Keyboard: Q/E to aim, hold Space to pull the tap ----------------
// Like 8 Ball Pool: turn the aim with Q and E (hold Shift for fine aim), then hold Space and
// the tap's knob slides down by itself; let go to pour.
let aimAngle = -Math.PI / 2;
let turning = 0; // -1 (Q), 0, 1 (E)
let fine = false;
let charge = 0;
let charging: null | { by: 'space' | 'tap'; started: number; y0: number } = null;
const TURN_SPEED = Math.PI / 3; // radians per second (60°/s); Shift: a quarter of that
const CHARGE_MS = 1600; // Space: empty to full, then it stays full until you let go
const TAP_MIN = 0.03; // a tap pulled less than this (or pushed back up) doesn't pour

function clampAngle(a: number) {
  // Keep aims pointing up the bar (between nearly flat left and nearly flat right).
  const deg = (a * 180) / Math.PI;
  return (Math.max(-178, Math.min(-2, deg > 90 ? deg - 360 : deg)) * Math.PI) / 180;
}
function canShoot() {
  if (shotStage === 'try' && (!shared || sim.shots.length > shared.pour || !$('shotcard').hidden)) return false;
  return mode === 'play' && sim.status === 'aiming' && sim.poursLeft > 0 && !introOpen;
}
function cancelCharge() {
  charging = null; charge = 0;
  stopHum();
  tapEl.classList.remove('grab');
  showPower(0, true);
}
function shootCharged(min: number) {
  const power = charge;
  cancelCharge();
  // A quick Space tap (e.g. mashing to restart) or a tap pushed back up doesn't pour.
  if (power < min || !canShoot()) { if (power > 0.01) sfx('tapCancel'); return; }
  if (sim.fire(aimAngle, power, spin)) {
    // Your first pour: the demo and tonight's one-time cards have done their job.
    if (!seen.has('demo')) markSeen('demo');
    hideCards(true);
    sfx('pour', power);
    buzz(12 + Math.round(power * 18)); // the tap lets go: a harder pull kicks harder
    recorded = [...sim.shots];
    slowSteps = SLOW_STEPS;
    countTryIfFirstPour();
    showPower(power, true);
    updateHud();
  }
}

window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|BUTTON|SELECT)$/.test(e.target.tagName) && e.code === 'Space') return;
  const k = e.key.toLowerCase();
  if ((k === 'q' || k === 'e' || e.code === 'Space') && mode === 'play') { if (introOpen) closeIntro(); if (shownCards.length) hideCards(true); }
  if (k === 'q' || k === 'e') { turning = k === 'q' ? -1 : 1; fine = e.shiftKey; e.preventDefault(); }
  if (e.key === 'Shift') fine = true;
  if (e.code === 'Space') {
    e.preventDefault();
    // Didn't finish the night? Space starts it again straight away, even before the card shows.
    if (!e.repeat && mode === 'play' && !shotStage && (sim.status === 'failed' || sim.status === 'out' || !$('result').hidden)) { loadLevel(levelIndex); return; }
    if (!e.repeat && canShoot() && !charging) { charging = { by: 'space', started: performance.now(), y0: 0 }; pullStep = 0; sfx('tapGrab'); }
  }
  if (e.key === 'Escape' && charging) { cancelCharge(); sfx('tapCancel'); }
});
window.addEventListener('keyup', (e) => {
  const k = e.key.toLowerCase();
  if ((k === 'q' && turning === -1) || (k === 'e' && turning === 1)) turning = 0;
  if (e.key === 'Shift') fine = false;
  if (e.code === 'Space' && charging?.by === 'space') { e.preventDefault(); shootCharged(0.1); }
});

/** Development only: the demo video's autopilot. It turns the aim and pulls the tap on screen like
 * a player, then pours exactly `angle` and `power` through the normal play code. */
let autopilot: { from: number; to: number; power: number; t0: number; aimMs: number; pullMs: number; done: () => void } | null = null;
function runAutopilot(now: number) {
  const a = autopilot!;
  const ease = (k: number) => { const x = Math.min(1, Math.max(0, k)); return x * x * (3 - 2 * x); };
  const t = now - a.t0;
  aimAngle = a.from + (a.to - a.from) * ease(t / a.aimMs);
  if (t < a.aimMs) { aimTick(); return; }
  if (!charging) { charging = { by: 'tap', started: now, y0: 0 }; pullStep = 0; tapEl.classList.add('grab'); sfx('tapGrab'); }
  charge = a.power * ease((t - a.aimMs) / a.pullMs);
  pullTick();
  showPower(charge, false);
  if (t < a.aimMs + a.pullMs + 250) return;
  aimAngle = a.to; charge = a.power;
  autopilot = null;
  shootCharged(0);
  a.done();
}

/** Called every frame: turn the aim, slide the tap down while Space is held, and show the guideline. */
function updatePoolControls(dt: number, now: number) {
  if (autopilot) runAutopilot(now);
  if (turning) { aimAngle = clampAngle(aimAngle + turning * TURN_SPEED * (fine ? 0.25 : 1) * (dt / 1000)); aimTick(); }
  if (charging?.by === 'space') { charge = Math.min(1, (now - charging.started) / CHARGE_MS); pullTick(); showPower(charge, false); }
  // Feel the weight of the pull: the phone hums harder the further the tap is down.
  if (charging && charge > 0.02) hum(charge); else if (charging) stopHum();
  // The guideline is always up while you can pour; the bartender's hand pulls back with the tap.
  if (!lesson) aim = canShoot() ? { angle: aimAngle, power: charging ? charge : 0, spin } : null;
}

/** When the last pour stopped just outside its circle, says which way it was off. */
function nearMiss(): string | null {
  const g = [...sim.glasses].reverse().find((x) => x.id.startsWith('pour-'));
  const o = g && g.order >= 0 ? sim.orders[g.order] : null;
  if (!g?.body || !o || o.served) return null;
  const { x, y } = g.body.position;
  const d = Math.hypot(x - o.x, y - o.y);
  const reach = o.r + SERVE_REACH;
  if (d <= reach || d > reach + 14) return null;
  // Compare with the line from the start to the circle: along it is short/long, across it is wide.
  const s = sim.level.start;
  const len = Math.hypot(o.x - s.x, o.y - s.y) || 1;
  const ux = (o.x - s.x) / len, uy = (o.y - s.y) / len;
  const along = (x - o.x) * ux + (y - o.y) * uy;
  const across = (x - o.x) * -uy + (y - o.y) * ux;
  const by = d - reach < 5 ? 'a hair' : 'a glass-width';
  if (Math.abs(along) >= Math.abs(across)) return along < 0 ? `Just short, by ${by}.` : `Just long, by ${by}.`;
  return across > 0 ? `Just wide to the right.` : `Just wide to the left.`;
}

// ---------------- Result card ----------------
// A miss used to be ▫️, which looks like a broken character in Reddit comments.
const RESULT_ICON: Record<string, string> = { perfect: '⭐', served: '🍺', trick: '🎱', double: '🥃', peanuts: '🥜', cards: '🃏', miss: '❌', spill: '💦', smash: '💥' };

function shareText(): string {
  const L = sim.level;
  const icons = sim.pourResults.map((r) => RESULT_ICON[r] ?? '❌').join('');
  const lines = [`LAST ORDERS · Night ${L.night} · ${L.title}`, `${icons}  Score ${nightScore(sim)}¢ · Served ${sim.servedCount}/${L.orders.length}`];
  if (sim.badges.size) lines.push([...sim.badges].filter((b) => b !== 'Sheriff walked out').join(' · '));
  // J1: the try count only as a trophy, on a win.
  const tail: string[] = [];
  if (servedEveryone(sim)) tail.push(trophyText(currentTry(L.id)));
  if (helpUsed.has(L.id)) tail.push('Used help');
  if (tail.length) lines.push(tail.join(' · '));
  return lines.filter(Boolean).join('\n');
}
/** J1: persistence as a trophy. */
function trophyText(n: number) { return n === 1 ? 'First try!' : `Cracked it on try ${n}`; }
/** The same trophy on the card, in the player's language (the shared text above stays English). */
function trophyLine(n: number) { return n === 1 ? t('First try!') : t('Cracked it on try {n}', { n }); }

/** Badges as icons (K1). The name is the tooltip and what a screen reader says. */
const ITEM = (name: string) => ITEM_FILES[`./assets/sprites/item-${name}.png`];
// Badge icons: smooth shapes on a 24-unit grid, drawn in the card's ink (sharp at any screen size).
const ICON = (body: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
const RING = (cx: number, cy: number, r: number) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="currentColor" stroke-width="2.6"/>`;
const BADGE_ICON: Record<string, string> = {
  'Perfect pour': ICON('<path d="M12 1.5l3.1 6.8 7.4.8-5.5 5 1.6 7.4L12 17.8l-6.6 3.7 1.6-7.4-5.5-5 7.4-.8z"/>'),
  'Bank pour': ICON('<path d="M1 1h5v6.5H1zM1 9h5v6.5H1zM1 17h5v6H1z"/><path d="M19 20.5 9 12.5l7-5.6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-dasharray="3.2 2"/><circle cx="20.2" cy="21" r="2.4"/><path d="M19.3 4.3 14.2 4.6 17.8 9.2z"/>'),
  'Trick shot': ICON(RING(12, 12, 9) + RING(12, 12, 4.6) + '<circle cx="12" cy="12" r="1.7"/>'),
  'Combo': ICON(RING(8.5, 12, 5.6) + RING(15.5, 12, 5.6)),
  'No wasted pours': ICON('<path d="M4.5 2.5h15l-2.2 19H6.7z" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/><path d="M8.2 12.2l2.6 2.6 5-5.2" fill="none" stroke="currentColor" stroke-width="2.6"/>'),
  'Double': ICON('<path d="M2 4h8.5l-1.3 17H3.3zM13.5 4H22l-1.3 17h-5.9z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><path d="M3.1 11h6.3l-.75 8.5H3.85zM14.6 11h6.3l-.75 8.5h-4.8z"/>'),
  'Clean bar': ICON('<path d="M10 2l2 6.5 6.5 2-6.5 2-2 6.5-2-6.5-6.5-2 6.5-2z"/><path d="M18.5 14l1.1 3.4 3.4 1.1-3.4 1.1-1.1 3.4-1.1-3.4-3.4-1.1 3.4-1.1z"/>'),
};
function badgeIcon(name: string): string {
  if (name === 'Peanuts for Pete') return `<img src="${ITEM('peanuts')}" alt="">`;
  if (name === 'Cheat exposed') return `<img src="${ITEM('cards')}" alt="">`;
  return BADGE_ICON[name] ?? ICON('<path d="M6 6h12v12H6z"/>');
}
/** Tonight's board, as the server last sent it (on Reddit only). */
let lastBoard: Board | null = null;
function showBoard(b: Board | null | undefined, improvedTo?: number) {
  lastBoard = b ?? null;
  // Someone not on tonight's board yet (logged out, or only tries with Show me how) still sees the top three.
  const has = !!b && b.total > 0;
  const placed = has && b!.place !== undefined;
  $('r-rank').hidden = !placed;
  $('r-pct').hidden = !placed || (b!.total < 2);
  $('r-boardlist').hidden = !has;
  if (!has) { fitCard(); return; }
  if (placed) {
    $('r-place').textContent = t('#{place} OF {total}', { place: b!.place!, total: b!.total });
    $('r-best').hidden = !(improvedTo !== undefined && b!.best === improvedTo);
    $('r-pct').textContent = t('Better than {pct}% tonight', { pct: b!.better ?? '' });
  }
  // Each row says where it sits (top three, or how far from you), so a short screen can drop the farthest first.
  const row = (r: BoardRow, at: string) => `<li class="${r.me ? 'me' : ''}" ${at}><span>${r.place}</span><span>${r.me ? t('YOU') : r.name.replace(/[<>&]/g, '')}</span><span>${r.score}¢</span></li>`;
  const gap = b!.around.length && b!.around[0].place > 4 ? '<li class="gap">· · ·</li>' : '';
  $('r-boardlist').innerHTML = `<p class="r-board-title">${t('SCOREBOARD · {date}', { date: boardDate() })}</p><ol>${b!.top.map((r, i) => row(r, `data-top="${i + 1}"`)).join('')}${gap}${b!.around.map((r) => row(r, `data-d="${Math.abs(r.place - b!.place!)}"`)).join('')}</ol>`;
  fitCard();
}

/** Counts result cards, so a board that arrives after the card moved on is dropped. */
let boardToken = 0;
/** The board's place while it loads: the title, your place chip and empty rows the size of a full board. */
function showBoardLoading() {
  $('r-rank').hidden = false;
  $('r-place').textContent = t('#{place} OF {total}', { place: '…', total: '…' });
  $('r-best').hidden = true;
  $('r-pct').hidden = true;
  // Tagged like real rows, so a short screen trims them the same way (fitCard).
  const empty = (at: string) => `<li ${at}><span>&nbsp;</span><span></span><span></span></li>`;
  const rows = [1, 2, 3].map((i) => empty(`data-top="${i}"`)).join('') + '<li class="gap">· · ·</li>' + [2, 1, 0, 1, 2].map((d) => empty(`data-d="${d}"`)).join('');
  $('r-boardlist').innerHTML = `<p class="r-board-title">${t('SCOREBOARD · {date}', { date: boardDate() })}</p><ol class="loading">${rows}</ol>`;
  $('r-boardlist').hidden = false;
  fitCard();
}

/** Tonight's date for the board title, like "DEC 2" (daily nights carry it in their id). */
function boardDate(): string {
  const m = /^daily-(\d{4}-\d{2}-\d{2})$/.exec(sim.level.id);
  const d = m ? new Date(`${m[1]}T00:00:00Z`) : new Date();
  return up(d.toLocaleDateString(locale(), { month: 'short', day: 'numeric', timeZone: 'UTC' }));
}

/** The card never scrolls: if it is taller than the screen it tightens, then drops board rows, farthest from you first. */
const FIT_STEPS = ['fit-1', 'fit-2', 'fit-3', 'fit-4'];
function fitCard() {
  const card = $('r-card');
  card.classList.toggle('has-board', !$('r-boardlist').hidden);
  card.classList.remove(...FIT_STEPS);
  if ($('result').hidden) return;
  for (const step of FIT_STEPS) {
    if (card.scrollHeight <= card.clientHeight + 1) return;
    card.classList.add(step);
  }
}

/** The score counts up on the card (a Balatro-style count). */
let scoreCount = 0;
function countScore(target: number) {
  cancelAnimationFrame(scoreCount);
  const el = $('r-score');
  if (reduceMotion.matches) { el.textContent = `${target}¢`; return; }
  const t0 = performance.now();
  const step = (t: number) => {
    const k = Math.min(1, (t - t0) / 900);
    el.textContent = `${Math.round(target * (1 - (1 - k) ** 3))}¢`;
    if (k < 1) scoreCount = requestAnimationFrame(step);
  };
  scoreCount = requestAnimationFrame(step);
}

function showResult() {
  $('skip').hidden = true;
  const L = sim.level;
  const watchingSolution = mode === 'replay' && replayKind === 'SOLUTION';
  const score = nightScore(sim);
  $('r-night').textContent = nightLine(L);
  countScore(score);
  // One short line under the score: how many you served, and the bonus for serving everyone
  // (not when the sheriff walked out: then not everyone was served).
  const servedAll = servedEveryone(sim);
  $('r-line').textContent = watchingSolution ? t('One way to serve everyone') : servedAll ? t('Everyone served · +{n}¢', { n: FINISH_BONUS }) : sim.status === 'won' ? t('Everyone else served') : t('{n} of {total} served', { n: sim.servedCount, total: L.orders.length });
  // J1: the try count only on a win, as a trophy.
  const tryN = currentTry(L.id);
  $('r-trophy').hidden = !(servedAll && !watchingSolution);
  $('r-trophy').textContent = `${trophyLine(tryN)} ★`;
  if (servedAll && !watchingSolution && !night(L.id).solvedOnTry) { night(L.id).solvedOnTry = tryN; saveProgress(); }
  // Badges as icons.
  const names = [...sim.badges].filter((b) => b !== 'Sheriff walked out');
  const usedHelp = t('Used help');
  $('r-badges').innerHTML = names.map((n) => `<li title="${t(n)}" aria-label="${t(n)}">${badgeIcon(n)}</li>`).join('')
    + (helpUsed.has(L.id) ? `<li class="used-help" title="${usedHelp}" aria-label="${usedHelp}">?</li>` : '');
  $('r-help').hidden = !(mode === 'play' && sim.status !== 'won' && SOLUTIONS[L.id]);
  $('r-next').hidden = !SHOW_PRACTICE || levelIndex >= NIGHTS.length - 1;
  $('r-replay').hidden = watchingSolution;
  // Copy link to your game: the whole try of tonight's night, after a replay of it too (playtest:
  // "share the whole game I played, not just the one that had a bonus").
  const canShare = isDaily() && !watchingSolution && !shotStage && sim.shots.length > 0 && (onReddit() || import.meta.env.DEV);
  $('r-shot').hidden = !canShare;
  $('r-shot-label').textContent = copyLabel();
  $<HTMLButtonElement>('r-shot').disabled = false;
  $('r-shotlink').hidden = true;
  $('r-shotpost').textContent = t('Comment the replay link');
  $<HTMLButtonElement>('r-shotpost').disabled = false;
  shotLink = null;
  // On Reddit, posting a comment needs a logged-in player: logged out, the button isn't offered.
  $('r-share').hidden = watchingSolution || (onReddit() && isDaily() && !me);
  $('r-share-label').textContent = onReddit() && isDaily() ? t('Comment my result') : t('Share');
  $<HTMLButtonElement>('r-share').disabled = false;
  const counts = mode === 'play' && isDaily();
  // On Reddit the board is on its way: its place on the card is kept from the start, so the card
  // doesn't jump wider when it arrives (playtest). A board that never comes takes its place away.
  const token = ++boardToken;
  const arrived = (b: Board | null | undefined, improvedTo?: number) => { if (token === boardToken && !$('result').hidden) showBoard(b, improvedTo); };
  // After a replay of tonight's night the board stays too, so the card keeps its shape.
  const wantsBoard = isDaily() && onReddit() && !watchingSolution;
  if (wantsBoard) showBoardLoading(); else showBoard(null);
  const tryKey = `${L.id}:${currentTry(L.id)}`;
  if (counts && reportedTry !== tryKey) {
    reportedTry = tryKey;
    journey.end(servedAll, score);
    // The server replays the pours, keeps your best try and answers with tonight's board.
    void reportResult({ tries: currentTry(L.id), won: servedAll, pours: sim.shots.length, tips: sim.tips, help: helpUsed.has(L.id), shots: sim.shots })
      .then((st) => arrived(st?.board, st?.score));
  } else if (wantsBoard) void fetchBoard().then((b) => arrived(b));
  $('result').hidden = false;
  fitCard();
  $('r-retry').focus({ preventScroll: true });
}

// On Reddit: "Comment my result" posts your spoiler-free line from your account, after you've seen
// it and said yes (confirmComment). Elsewhere: "Share" copies it.
$('r-share').onclick = async () => {
  const btn = $<HTMLButtonElement>('r-share'), label = $('r-share-label');
  if (onReddit() && isDaily()) {
    btn.disabled = true;
    const name = me ?? (me = await fetchMe());
    btn.disabled = false;
    if (!name || !(await confirmComment(shareText(), name))) { if (!name) label.textContent = t('Try again'); return; }
    btn.disabled = true; label.textContent = t('Sharing…');
    const ok = await shareResult(shareText());
    if (ok) journey.share();
    label.textContent = ok ? t('Shared ✓') : t('Try again');
    btn.disabled = ok;
    return;
  }
  try { await navigator.clipboard.writeText(shareText()); label.textContent = t('Copied ✓'); } catch { label.textContent = t('Copy failed'); }
};
$('r-retry').onclick = () => loadLevel(levelIndex);

// ---------------- Shared games: a link that replays your night, then lets others play it ----------------
/** The moment as words, with its article ('a trick shot') and without ('trick shot'), so each
 * language can get the article right for the word. */
const MOMENT_A: Record<string, () => string> = { 'COMBO!': () => t('a combo'), 'TRICK SHOT!': () => t('a trick shot'), 'DOUBLE!': () => t('a double'), 'PERFECT!': () => t('a perfect pour') };
const MOMENT_NAME: Record<string, () => string> = { 'COMBO!': () => t('combo'), 'TRICK SHOT!': () => t('trick shot'), 'DOUBLE!': () => t('double'), 'PERFECT!': () => t('perfect pour') };
const nightIndexFor = (date: string) => NIGHTS.findIndex((n) => n.id === `daily-${date}`);
const copyLabel = () => t('Copy link to your game!');
/** "NIGHT 4 · BANK NIGHT" over the cards. */
const nightLine = (L: Level) => t('NIGHT {n} · {title}', { n: L.night, title: up(nightTitle(L.title)) });

/** The logged-in player's Reddit username, or null (logged out, or outside Reddit). */
let me: string | null = null;
/** The link to the game on the result card, once made (another tap copies the same link). */
let shotLink: { id: string; url: string } | null = null;
let shotLabelTimer = 0;

/** Makes the game's link: the server replays the pours, keeps them and builds a link to this post carrying the id. */
async function makeShotLink(): Promise<{ id: string; url: string } | null> {
  const shots = [...sim.shots];
  if (onReddit()) {
    const r = await shareShot(shots);
    return r?.url ? { id: r.id, url: r.url } : null;
  }
  // Development, outside Reddit: the game rides in the page's address instead.
  const best = bestMoment(sim.level, shots);
  const local: SharedShot = {
    id: 'local', date: sim.level.id.replace(/^daily-/, ''), by: 'you', shots,
    pour: best?.pour ?? -1, word: best?.moment.word ?? '', owner: best?.moment.owner ?? '',
    score: nightScore(sim), served: sim.servedCount, orders: sim.level.orders.length, tried: 0, made: 0,
  };
  return { id: 'local', url: `${location.origin}${location.pathname}?shot=${encodeURIComponent(btoa(JSON.stringify(local)))}` };
}
/** Copies text; the last resort is a hidden text box and the browser's copy command. */
async function copyText(t: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(t); return true; } catch { /* blocked: try the old way */ }
  const ta = document.createElement('textarea');
  ta.value = t; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
  document.body.appendChild(ta); ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  return ok;
}

// "Copy link to your game!": one tap copies the link (playtest: no text box, no extra copy button).
$('r-shot').onclick = async () => {
  if (!sim.shots.length) return;
  const btn = $<HTMLButtonElement>('r-shot'), label = $('r-shot-label');
  clearTimeout(shotLabelTimer);
  let copied: boolean;
  if (shotLink) copied = await copyText(shotLink.url);
  else {
    btn.disabled = true; label.textContent = t('Getting the link…');
    const pending = makeShotLink();
    // The copy starts inside the tap, so it keeps the tap's permission while the link is made.
    let viaItem: Promise<boolean> | null = null;
    try {
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        const blob = pending.then((l) => { if (!l) throw new Error('no link'); return new Blob([l.url], { type: 'text/plain' }); });
        viaItem = navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })]).then(() => true, () => false);
      }
    } catch { viaItem = null; }
    const link = await pending;
    btn.disabled = false;
    if (!link) { label.textContent = t('Try again'); return; }
    shotLink = link;
    copied = (viaItem && (await viaItem)) || (await copyText(link.url));
  }
  label.textContent = copied ? t('Link copied ✓') : t('Tap again to copy');
  if (copied) {
    $('r-shotlink').hidden = !onReddit() || !me;
    fitCard();
    shotLabelTimer = window.setTimeout(() => { label.textContent = copyLabel(); }, 2500);
  }
};
$('r-shotpost').onclick = async () => {
  if (!shotLink) return;
  const b = $<HTMLButtonElement>('r-shotpost');
  const label = b.textContent;
  b.disabled = true;
  const [text, name] = await Promise.all([previewShotComment(shotLink.id), fetchMe()]);
  b.disabled = false;
  if (!text || !name) { b.textContent = t('Try again'); return; }
  if (!(await confirmComment(text, name))) { b.textContent = label; return; }
  b.disabled = true; b.textContent = t('Posting…');
  const ok = await postShotComment(shotLink.id);
  b.textContent = ok ? t('Posted in the comments ✓') : t('Try again');
  b.disabled = ok;
};

// ---------------- Before anything is posted from the player's account ----------------
// Reddit's rule for score comments: only after a button that says so, and the player sees exactly
// what will appear, where, and under which name. This sheet shows all three and waits for a yes.
function confirmComment(text: string, name: string): Promise<boolean> {
  const sheet = $('confirm'), scrim = $('confirm-scrim');
  $('confirm-title').textContent = t('Post a comment as you?');
  $('confirm-text').textContent = text.replace(/ {2}\n/g, '\n');
  $('confirm-note').textContent = t('It goes under the pinned comment, from your account u/{name}. Anyone can see it, and you can delete it any time.', { name });
  $('confirm-go').textContent = t('Post as u/{name}', { name });
  $('confirm-no').textContent = t('Cancel');
  sheet.hidden = false; scrim.hidden = false;
  sfx('open');
  $('confirm-go').focus({ preventScroll: true });
  return new Promise((done) => {
    const close = (yes: boolean) => {
      sheet.hidden = true; scrim.hidden = true;
      $('confirm-go').onclick = null; $('confirm-no').onclick = null; scrim.onpointerdown = null;
      done(yes);
    };
    $('confirm-go').onclick = () => close(true);
    $('confirm-no').onclick = () => close(false);
    scrim.onpointerdown = (e) => { e.preventDefault(); close(false); };
  });
}

/** Plays pours at once (no show), so the bar stands exactly as it did after them. */
function fastForward(prefix: Shot[]) {
  for (const s of prefix) {
    if (sim.status !== 'aiming') break;
    sim.playShot({ ...s, tick: Math.max(s.tick, sim.tick) });
  }
  sim.events = [];
  renderer.reset();
  lastStatus = sim.status;
  updateHud();
}
/** The shared game's best shot, if it had one worth trying. */
const bestShot = (s: SharedShot) => (s.pour >= 0 && s.word && s.owner && MOMENT_A[s.word]
  ? { a: MOMENT_A[s.word](), what: MOMENT_NAME[s.word](), who: t(NPCS[s.owner as NpcId].short), word: s.word, owner: s.owner } : null);
/** Watch the shared game: the whole night, each pour's aim and pull shown, big moments with their show. */
function watchShot() {
  const s = shared, i = s ? nightIndexFor(s.date) : -1;
  if (!s || i < 0) return;
  replayShots = s.shots;
  loadLevel(i, true);
  shotStage = 'watch';
  setHint(Number.isFinite(s.score) ? t("{by}'s night · {score}¢", { by: s.by, score: s.score }) : t("{by}'s night", { by: s.by }));
}
/** Try their best shot: the same bar as just before it, one pour. */
function tryShot() {
  const s = shared, i = s ? nightIndexFor(s.date) : -1, b = s && bestShot(s);
  if (!s || !b || i < 0) return;
  loadLevel(i);
  shotStage = 'try';
  closeIntro(true);
  hideCards();
  fastForward(s.shots.slice(0, s.pour));
  setHint(t('Your turn: {what} for {who}', { what: b.a, who: b.who }));
}
function playSharedNight() {
  const i = shared ? nightIndexFor(shared.date) : 0;
  loadLevel(Math.max(0, i));
}
function showShotStats() {
  const s = shared, el = $('s-stats'), b = s && bestShot(s);
  if (!s || !b) { el.hidden = true; return; }
  el.hidden = false;
  el.textContent = s.tried ? t('{n} tried their {what} · {made} made it', { n: s.tried, what: b.what, made: s.made }) : t('Their best shot: {what} for {who}', { what: b.a, who: b.who });
}
/** The card after the replay (their score, play the night or try their best shot), or after your try at the shot. */
function showShotCard(result: 'watched' | 'made' | 'missed') {
  const s = shared;
  if (!s) return;
  const L = sim.level, b = bestShot(s);
  $('skip').hidden = true;
  $('s-night').textContent = nightLine(L);
  const title = $('s-title');
  title.className = `s-stamp${result === 'made' ? ' made' : result === 'missed' ? ' missed' : ''}`;
  const served = Number.isFinite(s.served) ? (s.served === s.orders ? t('everyone served') : t('{n} of {total} served', { n: s.served, total: s.orders })) : '';
  title.textContent = result === 'made' ? t('YOU MADE IT!') : result === 'missed' ? t('NOT QUITE') : Number.isFinite(s.score) ? `${s.score}¢` : t('REPLAY');
  $('s-line').textContent = result === 'watched' ? [s.by, served].filter(Boolean).join(' · ')
    : result === 'made' ? cap(t('{what} for {who}, just like {by}.', { what: b?.a ?? '', who: b?.who ?? '', by: s.by }))
    : t('It takes {what} for {who}. Same bar, try again.', { what: b?.a ?? '', who: b?.who ?? '' });
  showShotStats();
  const tryLabel = b ? t('Try their {what}', { what: b.what }) : '';
  const play = t('Play the night'), again = t('Try again'), watch = t('Watch again');
  const buttons: [string, () => void][] = result === 'made'
    ? [[play, playSharedNight], [again, tryShot], [watch, watchShot]]
    : result === 'missed'
      ? [[again, tryShot], [watch, watchShot], [play, playSharedNight]]
      : b ? [[play, playSharedNight], [tryLabel, tryShot], [watch, watchShot]]
        : [[play, playSharedNight], [watch, watchShot], ['', () => {}]];
  (['s-main', 's-second', 's-third'] as const).forEach((id, k) => {
    $(id).textContent = buttons[k][0];
    $(id).onclick = buttons[k][1];
    $(id).hidden = !buttons[k][0];
  });
  $('shotcard').hidden = false;
  $('s-main').focus({ preventScroll: true });
}
/** Opened from a shared game's link: load it and play it. */
async function openSharedShot(reddit: Promise<boolean>) {
  let s: SharedShot | null = null;
  const id = sharedShotId();
  if (id) { await reddit; s = await fetchShot(id); }
  else if (import.meta.env.DEV) {
    const raw = new URLSearchParams(location.search).get('shot');
    if (raw) try { s = JSON.parse(atob(raw)) as SharedShot; } catch { s = null; }
  }
  if (!s || nightIndexFor(s.date) < 0 || sim.shots.length > 0) return;
  // Numbers the server couldn't fill come back as null.
  s.score = s.score ?? NaN; s.served = s.served ?? NaN; s.orders = s.orders ?? NaN;
  shared = s;
  watchShot();
}
// Menu > Start over: at any point, not only from the results card.
$('retry-btn').onclick = () => { setMenu(false); loadLevel(levelIndex); };
$('r-help').onclick = () => {
  const id = NIGHTS[levelIndex].id;
  markHelpUsed(id);
  replayShots = SOLUTIONS[id];
  loadLevel(levelIndex, true, 'SOLUTION');
};
$('r-next').onclick = () => loadLevel(Math.min(NIGHTS.length - 1, levelIndex + 1));
// Skip: play the rest of a replay or lesson at once (the same pours give the same night) and show the card.
$('skip').onclick = () => {
  if (mode !== 'replay') return;
  lesson = null; aim = null; hideCoach();
  let guard = 0;
  while ((sim.status === 'aiming' || sim.status === 'rolling') && guard++ < 400000) {
    if (sim.status === 'aiming') {
      const next = replayShots[sim.shots.length];
      if (!next) break;
      if (sim.tick >= next.tick) sim.fire(next.angle, next.power, next.spin);
    }
    sim.step();
    sim.events = [];
  }
  renderer.reset();
  lastStatus = sim.status;
  clearTimeout(resultTimer);
  updateHud();
  $('hint').classList.add('fade');
  if (shotStage === 'watch') showShotCard('watched'); else showResult();
};
$('r-replay').onclick = () => {
  replayShots = [...recorded];
  loadLevel(levelIndex, true, 'REPLAY');
};

// ---------------- Main loop: fixed 60 Hz simulation steps ----------------
const EVENT_SFX: Partial<Record<SimEvent['t'], SfxId>> = {
  contact: 'clink', bank: 'bank', thud: 'thud', tip: 'spill', smash: 'smash',
  warn: 'warn', leave: 'leave', slam: 'slap', say: 'say',
};
/** Phone vibration for what happens on the bar (ms, or buzz-pause-buzz patterns). Play only. */
const EVENT_BUZZ: Partial<Record<SimEvent['t'], number | number[]>> = {
  contact: 10, bank: 10, thud: 16, tip: 35, smash: 60, warn: [40, 60, 40], leave: 120,
  bonus: [15, 30, 15], combo: [30, 40, 30, 40, 60], double: [25, 40, 25, 40, 40],
};
function playEvent(ev: SimEvent) {
  if (mode === 'play') {
    if (ev.t === 'served') buzz(ev.trick || ev.quality === 3 ? [25, 40, 25, 40, 40] : [18, 40, 18]);
    else { const b = EVENT_BUZZ[ev.t]; if (b) buzz(b); }
  }
  if (ev.t === 'served') sfx(ev.trick ? 'trick' : ev.quality === 3 ? 'perfect' : 'serve');
  else if (ev.t === 'bonus') sfx(ev.kind === 'peanuts' ? 'peanuts' : 'cards');
  else if (ev.t === 'combo' || ev.t === 'double') sfx('trick');
  else { const id = EVENT_SFX[ev.t]; if (id) sfx(id); }
}
// ---------------- The feedback ladder (Phase 2): loud wins, quiet misses ----------------
// Each event gets exactly one show, never two cut-ins at once:
//   a serve: coins fly to the tips (G4) · perfect, trick shot, bonus, combo: the gold slam (G1)
//   the night's last serve: last call (G3) · a near miss: "SO CLOSE!" (H4) · a wide miss: nothing
//   the night is over: the group photo (I2), then the result card.
/** What the pour in flight has earned, for one show when it ends. */
let pourShow: { tipsBefore: number; perfect: boolean; trick: boolean; bonus: '' | 'peanuts' | 'cards'; combo: boolean; double: boolean; owner: NpcId | null; x: number; y: number } | null = null;
/** Wall-clock time until which the bar freezes after a big hit (hit-stop: the sim pauses, it never skips). */
let hitStopUntil = 0;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

// G4: coins fly from the served glass to the tips on the tap's head; the total counts up as they land.
let tipsShown = 0, coinsInFlight = 0, tipsCount = 0;
const COIN_SVG = '<svg viewBox="0 0 7 7" shape-rendering="crispEdges"><rect x="2" y="0" width="3" height="7" fill="#1a0f0a"/><rect x="0" y="2" width="7" height="3" fill="#1a0f0a"/><rect x="1" y="1" width="5" height="5" fill="#1a0f0a"/><rect x="2" y="1" width="3" height="5" fill="#f2b53a"/><rect x="1" y="2" width="5" height="3" fill="#f2b53a"/><rect x="2" y="2" width="1" height="1" fill="#fff4c0"/><rect x="4" y="2" width="1" height="3" fill="#c98a1a"/></svg>';
function setTips(n: number, punch = false) {
  tipsShown = n;
  $('tips').textContent = `${n}¢`;
  if (punch) { const t = $('tips'); t.classList.remove('punch'); void t.offsetWidth; t.classList.add('punch'); }
}
function countTipsTo(target: number) {
  cancelAnimationFrame(tipsCount);
  const from = tipsShown, t0 = performance.now();
  const step = (t: number) => {
    const k = Math.min(1, (t - t0) / 320);
    setTips(Math.round(from + (target - from) * k), k >= 1);
    if (k < 1) tipsCount = requestAnimationFrame(step);
  };
  tipsCount = requestAnimationFrame(step);
}
function spawnCoins(wx: number, wy: number, amount: number) {
  if (mode !== 'play' || amount <= 0) return;
  if (reduceMotion.matches) { countTipsTo(sim.tips); return; }
  const b = board.getBoundingClientRect(), p = toScreen(wx, wy), to = $('tips').getBoundingClientRect();
  const x0 = b.left + p.x, y0 = b.top + p.y, x1 = to.left + to.width / 2, y1 = to.top + to.height / 2;
  const n = Math.max(2, Math.min(6, Math.round(amount / 10)));
  for (let i = 0; i < n; i++) {
    const c = document.createElement('span');
    c.className = 'coin';
    c.innerHTML = COIN_SVG;
    c.style.left = `${x0 + (i - n / 2) * 4}px`; c.style.top = `${y0}px`;
    document.body.appendChild(c);
    coinsInFlight++;
    const dx = x1 - x0, dy = y1 - y0;
    const anim = c.animate([
      { transform: 'translate(0, 0) scale(0.6)', opacity: 0 },
      { transform: `translate(${dx * 0.45}px, ${dy * 0.45 - 70}px) scale(1.2)`, opacity: 1, offset: 0.45 },
      { transform: `translate(${dx}px, ${dy}px) scale(0.8)`, opacity: 1 },
    ], { duration: 620, delay: i * 70, easing: 'cubic-bezier(.35, 0, .65, 1)', fill: 'both' });
    anim.onfinish = () => {
      c.remove();
      if (--coinsInFlight === 0) countTipsTo(sim.tips);
    };
  }
}
/** The moment a big hit lands: a short freeze, a white flash and a shake. */
function bigHit() {
  hitStopUntil = performance.now() + 80;
  renderer.kick(6, 2);
  if (reduceMotion.matches) return;
  const f = $('flash'); f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
}
/** The word for a pour's best moment, or null when it was an ordinary serve or a miss. */
function showWord(p: NonNullable<typeof pourShow>): string | null {
  if (p.combo) return 'COMBO!';
  if (p.trick) return 'TRICK SHOT!';
  if (p.double) return 'DOUBLE!';
  if (p.perfect) return 'PERFECT!';
  if (p.bonus) return 'BONUS!';
  return null;
}
/** G1: the customer slides in on a gold band and a stamp slams down. Under a second. */
function slam(p: NonNullable<typeof pourShow>, word: string) {
  hideReact();
  const who: NpcId = p.owner ?? (p.bonus === 'cards' ? 'lavinia' : 'pete');
  const mood = p.bonus === 'cards' && !p.owner ? 'surprised' : 'happy';
  const plus = sim.tips - p.tipsBefore;
  cutIn(who, mood, '', cutinEl, 1000, { word: t(word), plus: plus > 0 ? `+${plus}¢` : '' });
}
/** H4: one amber word by the ring, only for a real near miss (within a glass-width). */
function soClose(o: { x: number; y: number; r: number }) {
  const el = $('soclose'), p = toScreen(o.x, o.y - o.r - 4);
  el.style.left = `${p.x}px`; el.style.top = `${p.y}px`;
  el.hidden = false; el.classList.remove('go'); void el.offsetWidth; el.classList.add('go');
  clearTimeout(soCloseTimer);
  soCloseTimer = window.setTimeout(() => { el.hidden = true; }, 1200);
}
let soCloseTimer = 0;
/** G3 slow-mo: while the pour that can finish the night slides into the last open ring, the clock
 * runs at a third (pacing only: the sim takes the same steps, so replays and server checks match). */
function lastCallPace(): number {
  if (mode !== 'play' || sim.status !== 'rolling') return 1;
  const open = sim.orders.filter((o) => !o.served && !o.cancelled);
  if (open.length !== 1) return 1;
  const o = open[0];
  const g = [...sim.glasses].reverse().find((x) => x.id.startsWith('pour-'));
  if (!g?.body) return 1;
  return Math.hypot(g.body.position.x - o.x, g.body.position.y - o.y) < o.r + 26 ? 0.35 : 1;
}
/** G3: the night's last serve. Zoom on the ring, darken around it, LAST CALL!, a rain of coins. */
function lastCall(p: typeof pourShow, then: () => void) {
  const x = p?.x ?? sim.level.start.x, y = p?.y ?? sim.level.start.y;
  const word = p ? showWord(p) : null;
  canvas.style.transformOrigin = `${(x / W) * 100}% ${(y / H) * 100}%`;
  if (!reduceMotion.matches) canvas.classList.add('fever-zoom');
  const c = canvas.getBoundingClientRect(), b = board.getBoundingClientRect();
  const fever = $('fever');
  fever.style.setProperty('--fx-at', `${c.left - b.left + (x / W) * c.width}px ${c.top - b.top + (y / H) * c.height}px`);
  $('fever-sub').textContent = word && word !== 'BONUS!' ? t(word) : '';
  const rain = $('coin-rain');
  rain.innerHTML = reduceMotion.matches ? '' : Array.from({ length: 14 }, (_, i) => `<i style="left:${4 + ((i * 37) % 92)}%;animation-delay:${(i * 0.09).toFixed(2)}s">${COIN_SVG}</i>`).join('');
  fever.hidden = false;
  fitStamp(fever.querySelector('.fever-stamp b'));
  fitStamp($('fever-sub'));
  sfx('win');
  buzz([30, 40, 30, 40, 80]);
  window.setTimeout(() => {
    fever.hidden = true;
    canvas.classList.remove('fever-zoom');
    then();
  }, 1900);
}
/** I2: everyone who ordered tonight in one picture: served customers cheer, the rest stand greyed out.
 * Tap to skip; then the result card. */
function groupPhoto(then: () => void) {
  const owners = [...new Set(sim.orders.map((o) => o.owner))];
  const served = (id: NpcId) => !sim.left.has(id) && sim.orders.filter((o) => o.owner === id).every((o) => o.served);
  const pic = (id: NpcId, cheer: boolean) => (cheer ? PORTRAITS[`${id}-happy`] ?? PORTRAITS[`${id}-sly`] : PORTRAITS[`${id}-angry`]) ?? PORTRAITS[`${id}-any`];
  // Cheering customers in the middle, the ones still waiting at the edges.
  const sorted = [...owners].sort((p, q) => Number(served(q)) - Number(served(p)));
  const row = sorted.length > 2 ? [sorted[1], sorted[0], ...sorted.slice(2)] : sorted;
  $('photo-pic').innerHTML = row.map((id, i) => {
    const src = pic(id, served(id));
    // Portraits face right; the ones right of centre turn to face the middle.
    return src ? `<img src="${src}" alt="" class="${served(id) ? 'cheer' : 'waiting'}" style="${row.length > 1 && i > (row.length - 1) / 2 ? 'transform:scaleX(-1)' : ''}">` : '';
  }).join('');
  $('photo-pic').style.setProperty('--n', String(Math.max(2, row.length)));
  const n = owners.filter(served).length;
  $('photo-cap').textContent = n === owners.length ? t('NIGHT {n} · EVERYONE SERVED', { n: sim.level.night })
    : t('NIGHT {n} · {served} OF {total} SERVED', { n: sim.level.night, served: n, total: owners.length });
  const el = $('photo');
  el.hidden = false;
  let done = false;
  const finish = () => { if (done) return; done = true; clearTimeout(timer); el.hidden = true; el.onclick = null; then(); };
  el.onclick = finish;
  const timer = window.setTimeout(finish, 2300);
}

function onStatusChange(prev: Status) {
  // A pour started by any route (tap, mouse, keys, a lesson): the one-time cards go.
  if (prev === 'aiming' && shownCards.length) hideCards(mode === 'play');
  if (prev === 'aiming' && sim.status === 'rolling') {
    pourShow = { tipsBefore: sim.tips, perfect: false, trick: false, bonus: '', combo: false, double: false, owner: null, x: 0, y: 0 };
  }
  const p = pourShow;
  if (prev === 'rolling') pourShow = null;
  if (prev === 'rolling' && shotStage) {
    const word = p && showWord(p);
    if (p && word) slam(p, word);
    // Watching a shared game: the night goes on until its last pour.
    if (shotStage === 'watch' && sim.status === 'aiming' && shared && sim.shots.length < shared.shots.length) return;
    let result: 'watched' | 'made' | 'missed' = 'watched';
    if (shotStage === 'try' && shared && shared.word && shared.owner) {
      const s = shared, attempt = sim.shots[sim.shots.length - 1];
      result = madeShot(sim.level, s.shots, s.pour, { word: s.word as MomentWord, owner: s.owner as NpcId }, attempt) ? 'made' : 'missed';
      // The server replays it too, and counts who tried and who made it.
      void reportAttempt(s.id, attempt).then((r) => {
        if (!r || shared !== s) return;
        s.tried = r.tried; s.made = r.madeBy;
        if (!$('shotcard').hidden) showShotStats();
      });
    }
    clearTimeout(resultTimer);
    resultTimer = window.setTimeout(() => showShotCard(result), word ? 1200 : 600);
    return;
  }
  if (prev === 'rolling' && sim.status === 'aiming' && mode === 'play') {
    // A pour ended and the night goes on: one show for its best moment, or for a near miss.
    const word = p && showWord(p);
    if (p && word) slam(p, word);
    else if (sim.pourResults[sim.pourResults.length - 1] === 'miss' && nearMiss()) {
      const g = [...sim.glasses].reverse().find((x) => x.id.startsWith('pour-'));
      const o = g && g.order >= 0 ? sim.orders[g.order] : null;
      if (o) soClose(o);
    }
  }
  if (sim.status === 'won' || sim.status === 'failed' || sim.status === 'out') {
    if (sim.status === 'failed') renderer.setMood('sheriff', 'angry');
    if (mode === 'replay') {
      setHint(t('Replay finished.'));
      resultTimer = window.setTimeout(showResult, 1200);
      return;
    }
    if (sim.status === 'won') { lastCall(p, () => groupPhoto(showResult)); return; }
    sfx('lose');
    // Out of pours (or the sheriff left): the last pour's slam first if it earned one, then the photo.
    const word = p && showWord(p);
    if (p && word) slam(p, word);
    resultTimer = window.setTimeout(() => groupPhoto(showResult), word ? 1100 : 500);
  }
}

// ---------------- "Show me how": a step-by-step lesson ----------------
// Before each pour the lesson stops, draws the guideline, sets the spin glass, pulls the
// hand back to the right strength while a card spells out aim, pull and spin, and then
// pours in slow motion. The simulation is paused during the explanation, so the pour
// still happens on exactly the same tick as the proven solution.
const LESSON_PULL_MS = 1400;
const LESSON_HOLD_MS = 1100;
let lesson: { shot: number; started: number } | null = null;
let savedSpin = 0;

function strengthWord(p: number) {
  return p < 0.3 ? t('gentle') : p < 0.55 ? t('medium') : p < 0.8 ? t('firm') : t('full');
}
function showCoach(i: number, total: number, shot: Shot) {
  const o = sim.orders[sim.nextOrder] ?? sim.orders[i];
  // (No spin row: spin left the game, and the rebuilt solutions never use it.)
  $('coach').innerHTML = `<p class="coach-step">${t('POUR {n} OF {total} · {what}', { n: i + 1, total, what: up(whose(o.owner, o.drink)) })}</p>
    <dl class="coach-rows">
      <div><dt>${t('AIM')}</dt><dd>${t('Follow the dotted line')}</dd></div>
      <div><dt>${t('PULL')}</dt><dd>${Math.round(shot.power * 100)}% (${strengthWord(shot.power)})</dd></div>
    </dl>${sim.level.arm ? `<p class="coach-tip">${t("Wait for Pete's arm to pull back before you let go.")}</p>` : ''}`;
  $('coach').hidden = false;
  $('hint').classList.add('fade');
}
function hideCoach() { $('coach').hidden = true; }

function frame(now: number) {
  const dt = Math.min(100, now - last);
  last = now;
  updatePoolControls(dt, now);
  // While the how-to overlay is up on a first try, the bar shows the demo pour instead.
  if (introOpen && wantDemo && mode === 'play') {
    runDemo(now, dt);
    requestAnimationFrame(frame);
    return;
  }
  // During a lesson's explanation, hold the bar still and animate the hand instead.
  if (lesson) {
    const shot = replayShots[lesson.shot];
    const t = now - lesson.started;
    // A replay shows each pour's aim and pull quicker than a lesson.
    const pullMs = replayKind === 'SOLUTION' ? LESSON_PULL_MS : 650, holdMs = replayKind === 'SOLUTION' ? LESSON_HOLD_MS : 350;
    aim = { angle: shot.angle, power: shot.power * Math.min(1, t / pullMs), spin: shot.spin };
    showPower(aim.power, false);
    if (t >= pullMs + holdMs) {
      aim = null;
      hideCoach();
      lesson = null;
      sim.fire(shot.angle, shot.power, shot.spin);
      showPower(shot.power, true);
      slowSteps = SLOW_STEPS;
      updateHud();
    }
    renderer.draw(sim, aim, replayKind, 0);
    requestAnimationFrame(frame);
    return;
  }
  // Hit-stop: after a big hit the bar holds still for a moment (the sim pauses; it never skips).
  if (now < hitStopUntil) {
    renderer.draw(sim, aim, mode === 'replay' ? replayKind : false, 0);
    requestAnimationFrame(frame);
    return;
  }
  acc += dt * lastCallPace();
  let steps = 0;
  const fast = mode === 'replay' && sim.status === 'aiming' && !lesson;
  while ((acc >= STEP_MS || fast) && steps < (fast ? 40 : 6)) {
    if (mode === 'replay' && sim.status === 'aiming') {
      const next = replayShots[sim.shots.length];
      if (next && sim.tick >= next.tick) {
        // Before each pour the bar holds still while the aim line and the tap's pull are shown (a
        // replay too, playtest: "replay is not showing the aim"); a lesson adds its instruction card.
        lesson = { shot: sim.shots.length, started: now };
        spin = next.spin;
        drawPad();
        if (replayKind === 'SOLUTION') showCoach(sim.shots.length, replayShots.length, next);
        break;
      } else if (!next) break;
    }
    sim.step();
    if (slowSteps > 0 && sim.status === 'rolling') slowSteps--; else if (sim.status !== 'rolling') slowSteps = 0;
    if (!fast) acc -= STEP_MS;
    steps++;
    let hud = false;
    for (const ev of sim.events) {
      renderer.handle(ev, sim);
      if (!fast) playEvent(ev);
      // During the night every reaction is a portrait beside the bar, no text; the full cut-in
      // with a line is kept for the end of the night.
      if ((ev.t === 'leave' || ev.t === 'warn') && ev.npc === 'sheriff') reactPop('sheriff', 'angry');
      if (ev.t === 'warn' && ev.npc === 'sheriff') hud = true;
      if (ev.t === 'served' && loud()) {
        if (pourShow) { pourShow.owner = ev.owner; pourShow.x = ev.x; pourShow.y = ev.y; pourShow.perfect ||= ev.quality === 3; pourShow.trick ||= ev.trick; }
        spawnCoins(ev.x, ev.y, ev.tip);
        // An ordinary serve: the customer's small happy face. A perfect or a trick shot: the big hit
        // now, and the gold slam when the pour ends.
        if (ev.quality === 3 || ev.trick) bigHit(); else reactPop(ev.owner, 'happy');
      }
      if (ev.t === 'bonus' && loud()) { if (pourShow) pourShow.bonus = ev.kind; bigHit(); }
      if (ev.t === 'combo' && loud()) { if (pourShow) pourShow.combo = true; spawnCoins(ev.x, ev.y, ev.tip); }
      if (ev.t === 'double' && loud()) {
        if (pourShow) { pourShow.double = true; pourShow.owner ??= ev.owner; pourShow.x ||= ev.x; pourShow.y ||= ev.y; }
        spawnCoins(ev.x, ev.y, ev.tip);
        bigHit();
      }
      if (ev.t === 'slam' && !peteSlapShown && mode === 'play') { peteSlapShown = true; reactPop('pete', 'angry'); }
      // A customer's own drink knocked over (not the sheriff walking out, which has its own reaction).
      if ((ev.t === 'tip' || ev.t === 'smash') && ev.owner && !sim.left.has(ev.owner) && mode === 'play') reactPop(ev.owner, 'angry');
      if (ev.t === 'served') { lastServed = ev.owner; if (mode === 'play' && isDaily() && !shotStage) journey.served(sim.servedCount, sim.level.orders.length); }
      if (ev.t === 'tip' || ev.t === 'bonus' || ev.t === 'smash' || ev.t === 'served' || ev.t === 'double') hud = true;
    }
    sim.events = [];
    if (hud) updateHud();
    if (sim.status !== lastStatus) {
      const prev = lastStatus;
      lastStatus = sim.status;
      updateHud();
      onStatusChange(prev);
    }
  }
  if (fast) acc = 0;
  renderer.draw(sim, aim, mode === 'replay' ? replayKind : false, slowSteps > 0 ? Math.min(1, slowSteps / EASE_STEPS) : 0);
  requestAnimationFrame(frame);
}

// Read-only handle for automated checks (frame-by-frame motion tests).
(window as unknown as { __lastOrders: object }).__lastOrders = {
  sim: () => sim,
  aim: () => aimAngle,
  // Development only: show a board or the card without Reddit (layout checks).
  ...(import.meta.env.DEV ? {
    board: (b: Board) => showBoard(b), boardLoading: () => showBoardLoading(), result: () => showResult(), record: () => { recorded = [...sim.shots]; },
    // The demo video's autopilot: one pour, aimed and pulled on screen (resolves once poured).
    pour: (angle: number, power: number, aimMs = 900, pullMs = 650) => new Promise<void>((done) => {
      if (introOpen) closeIntro(true);
      if (shownCards.length) hideCards(true);
      $('hint').classList.add('fade');
      // The exact angle (no clamping round trip), so the pour matches the planned one bit for bit.
      autopilot = { from: aimAngle, to: angle, power, t0: performance.now(), aimMs, pullMs, done };
    }),
    status: () => sim.status,
  } : {}),
  demo: () => demo && { shot: demo.i, fired: demo.fired, status: demo.sim.status, glasses: demo.sim.glasses?.map((g) => g.body ? [Math.round(g.body.position.x), Math.round(g.body.position.y), g.role] : null) },
};

// Start on a practice night straight away, then switch to tonight's night as soon as it arrives.
loadLevel(0);
fit();
requestAnimationFrame(frame);
const redditReady = detectReddit();
// Who's playing (null when logged out): comment buttons only show for a logged-in player.
void redditReady.then(async (on) => { if (on) me = await fetchMe(); });
fetchNight(requestedDate()).then((n) => {
  NIGHTS.unshift(n.level);
  if (n.solution) SOLUTIONS[n.level.id] = n.solution;
  dailyLoaded = true;
  if (sim.shots.length === 0 && mode === 'play') loadLevel(0); else { levelIndex++; renderNights(); }
  void openSharedShot(redditReady);
});

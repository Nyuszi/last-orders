# Art

Style decisions, sprites, animations, puddles, portraits, fonts and the art tools.

## Style decisions

- Keep the chunky pixel style. A high-res top-down sheriff was mocked up in the game and clashed with the other art; a straight-down view hid the face.
- The sheriff has no hat in his bar sprite: his hat lies on the bar as its own item.
- Sprites only change pictures: hit areas and physics untouched, so every tested map stays valid.
- Sizes: the user chose bigger items (hat/bowl 18×13) because the old ones were unreadable, and 2/3-size glass pixels over shrunk or redrawn glasses (keeps the Gemini detail at hit size).
- Show a mockup in the real game before any style change. Show each sprite at real game size next to the old one before it goes in; the user decides by eye.

## Sprites (sprite redraw chat, 24–26 Nov, 0.0.5–0.0.11)

Gemini-made art replaced the game's pixel-art sprites. The UI overhaul (`119b1c0`) built on top, so check the code for exact placement. No sprite is left on the prompts page.
- **Customers** (`62d0332`): `src/assets/sprites/npc-<id>.png`, 32×28, facing down; the renderer turns them toward the counter. Hands sit on the rail and stop short of the play area (`HAND_EDGE_LEFT/RIGHT` in `src/render.ts`; image padding found automatically). Missing image = old map.
- **Old Pete** (`c46592f`, hole fix in `70c5fdb`): `npc-pete-lean/slip/drop.png` (asleep, head down on the bar, startled). Head stays down while the arm reaches out, startled until it's back; white impact star + sparks when his head hits the bar. Slap arm is `pete-arm.png` (48×10), trimmed to end at his shoulder, mirrored for the left side, drawn 2 px lower than centred.
- **Bar items** (`0e3a0af`, `285649b`): `item-<name>.png`, drawn centred at their own size (`setItemImage`/`drawItem`): hat 18×13, peanuts 18×13 (also in Pete's dream bubble), tap 11×13, tip jar 14×13, ace 8×8, cards 16×12 (hand-drawn by Claude after Gemini tries blurred), glasses ~14×14 (sarsaparilla = rye recoloured). Knocked-over glass (`item-tipped.png`, 18×10) is recoloured per drink and turned the way it fell (`tippedArt`).
- **Glasses at 2/3-size pixels** (`6eadc19`): drawn on a finer layer (`FINE = 6`× the buffer, `GLASS_PX = 4`), so ~14 px art comes out 9–10 game px, matching the hit size. Everything drawn after the glasses goes to a transparent top buffer (`bufTop`) so hands, customers and effects still cover them; the drink in hand is on a second fine layer on top.

## Animations

- `70c5fdb`: `anim-<id>-drink-1..3.png` (sheriff, Dutch, Lavinia, Two-Fist) and `anim-pete-peanuts-1..3.png`.
- Driven from game state each frame (`syncAnims`): a customer drinks in a loop while an order is served, until a later pour knocks the glass out; Pete eats while the bowl sits in his spot.

## Puddles

- `da44c84`: wet look (dark rim, upper-left shine, wood showing through), slippery streaks, sticky sarsaparilla gloss + one bubble at a time.
- Splash, ripple and trail when a glass crosses (`puddleEffects`).
- The aiming line shows streaks with long gaps over slippery puddles and a solid line over sticky ones (`guideLine`).
- Test bench: `art/puddle-demo.html`.

## Portraits

- 7 missing portraits added and the sheriff redrawn with brown hair and mustache, same poses (commit `8620406`).
- Portraits load automatically from `src/assets/portraits/*.webp`.
- Old portrait backups are local only (`art/new/out/`, gitignored).

## Untested art

- Knocked-over glass, Lavinia's/Two-Fist's drinking, Pete's peanut animation and the sarsaparilla glass were never seen in actual play, only in isolation.
- Old map sprites still used for the small bowl on Pete's peanut-spot marker.
- 2/3-size glass pixels can be slightly uneven on fractional phone scales; not checked on a phone.

## Tools

- `scripts/sprite-sheet.ts` writes `art/sprite-sheet.svg`, `art/sprite-prompts.html`, `art/SPRITE_PROMPTS.md` and `art/sprite-refs/*-ref.png`. It now lists only unfinished sprites (with the new block grid drawn in the reference picture). `smoothShaded` is exported from `src/render.ts` for the refs.
- `scripts/anim-prompts.ts` writes `art/anim-prompts.html`, `art/ANIM_PROMPTS.md`.
- `art/sprite-preview.html` shows a new sprite at game size.
- Python-free cut-out tool: `art/cutout-server.mjs` + `art/cutout.html` (launch config `cutout`). `POST /save-sprite?name=<npc|anim|pete|item>-…` (base64 body) saves sprites baked in a browser page.
- Opening the `cutout` launch config re-saves all portraits from `art/new/` (byte-identical so far).
- `art/gallery-fix.html` repainted the sheriff in the Devpost cover/regulars images.
- Gemini originals are in `art/new-sprites/` (also two rejected sheriff tries).

## Working with Gemini

- New sprite prompts redraw a blown-up reference of the current sprite on the same grid, because words alone made Gemini draw portraits.
- Prompts are copy-paste, with a copyable reference picture on the page (inline SVG can't be copied).
- Gemini draws on its own grid (often ~14–15 blocks for glasses) whatever the prompt says; it sometimes copies the reference's grid lines too (they key out as magenta).
- Bake Gemini art by sampling its own block grid (centre of each block) when it is near the target size; averaging blurs it.
- Pinkish skin can be keyed out with a too-loose magenta key and leave see-through holes; check for interior holes after cutting.

## Fonts

- Silkscreen (pixel font) has capitals only, no "…", and its full stop looks like a dash. Captions avoid them.
- Usernames use Pixelify Sans.

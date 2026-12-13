# Manducat — Art Direction

The visual bible of the game: lore, style, palette, the cards, effects and the battle screen.
Living mockup: [`design/mockup.html`](design/mockup.html) (open in a browser), card art: [`design/art.js`](design/art.js),
screenshots: [`design/screens/`](design/screens/). References: [`image references/`](image%20references/).

## Lore

After death, beyond our world and beyond the edge of reality, lies the **In-Between** (Междумирье).
Through its dark a **great feathered Serpent** flies, and nobody knows how long the flight lasts.
Souls ride on its **scales**.

The **cards** are souls of people and creatures who once lived. The **players** are souls who proved themselves
in life: for that the Serpent granted them the honor of playing against each other for its amusement.
While the flight goes on, the game is an **endless series of tournaments** between them.

What follows from the lore for the visuals:

- The board is a **scale of the Serpent** that we fly on; a face-down card is a scale too (a soul not yet revealed).
- The background is the **night of the In-Between**: deep indigo, stars, the Serpent's body coiling below.
- Card characters are **souls**: Mesoamerican (Aztec / Maya) creatures, masks and people.

## Style

- **Flat vector "glyph" style**, as in the main reference (`Reference for design.jpg`): thick dark outline,
  bright flat fills, no gradients inside the figures, stepped Aztec ornaments (meanders, zigzags, step-frets, sun rays).
- **Brightness** of the main reference, but **more detail** than a pixel / icon style: feathers, beads, mosaic, spots.
- **Not pixel art.** Everything is SVG: sharp on any screen, tiny in size, recolorable.
- Readability first: on a phone a card is ~59×79 px, so every figure has a strong silhouette and big shapes;
  details are a bonus at large size, never needed to recognize the card.
- `Reference for design b/c.jpg`: accents of teal/jade and red on a dark ground (used for the card backgrounds and
  the night scene). `899035….jpg` (Quetzalcoatl head of Teotihuacan): the Serpent.

### Line and shape rules

| Thing | Rule |
|---|---|
| Outline | `#241527`, 2.4 units in the 120×160 card box (≈1.2 px on a phone card), round joins |
| Fills | flat Apollo colors, at most a halo/radial gradient in the card background |
| Highlights | a second flat shape or a light stroke, never a gloss gradient |
| Ornament | step-frets, zigzag bands, discs, bead rows, feather fans |

## Palette — Apollo (46 colors), only these

`image references/apollo-32x.png`. Roles:

| Role | Colors |
|---|---|
| Ink / outlines | `#241527`, `#341c27` |
| Night (background) | `#090a14`, `#10141f`, `#172038`, `#1e1d39` |
| Gold / ochre (figures, frames) | `#884b2b`, `#be772b`, `#de9e41`, `#e8c170` |
| Bone / stone | `#e7d5b3`, `#ebede9`, `#c7cfcc`, `#819796`, `#577277` |
| Skin | `#7a4841`, `#ad7757`, `#c09473` |
| Jade (backs, beads) | `#19332d`, `#25562e`, `#468232`, `#75a743`, `#a8ca58` |
| **Red team** | bg `#411d31`→`#752438`, halo `#a53030`, frame/accent `#cf573c`, light `#da863e`, tips `#e8c170` |
| **Blue team** | bg `#172038`→`#253a5e`, halo `#3c5e8b`, frame/accent `#4f8fba`, light `#73bed3`, tips `#a4dddb` |
| Curse (Witch) | `#402751`, `#7a367b`, `#a23e8c`, `#df84a5` |
| Blessing (Monk) | `#de9e41`, `#e8c170` |
| Poison | `#75a743`, `#a8ca58` |
| Shield | `#c7cfcc` + jade |
| Haste | `#a4dddb` |
| Stone (Gargoyle) | `#819796`, `#577277`, grayscale |

## Cards

### Anatomy (3:4 portrait, drawn in a 120×160 box)

1. **Background plate** in the team color: dark radial gradient, a halo disc with sun-ray ticks behind the figure,
   a zigzag ground band at the bottom.
2. **The figure** (the soul), centered a little to the right and down: the **top-left corner stays free**.
3. **Frame**: team-colored band + thin gold line.
4. **Number plaque** in the top-left corner: a stepped (Aztec step-fret) plaque, dark with a bone-white number,
   framed in the team color. ~33% of the card width → ~20 px on a phone. The number is HTML text on top of the art,
   so it can change (curse / blessing).
5. **Effect badges** (top-right corner, stacked) and **timer bars** (bottom, one row per effect).

### Red and blue

Every unit exists in a red and a blue version. The drawing is the same; team colors are passed into it
(background, frame, plus the team accent inside the figure: frog skin, mask mosaic, feathers, war paint, collars).
So a player tells the sides apart by the whole card tint, not by a small detail.

### Roster

| Value | Soul | Look | Team accent |
|---|---|---|---|
| **1** | **Frog** | poison-dart frog sitting frontally, big eyes, golden belly with chevrons, dark spots, spiral knees | the skin (red frog / blue frog — both real poison-dart frogs) |
| **2** | **Mask** | mosaic ritual mask: tile mosaic face, gold step-fret headband, bone eyes, teeth, gold ear spools, jade beads, feather crown | the mosaic and feathers |
| **3** | **Priestess** | Aztec woman, frontal bust: long black hair, fan of feathers, gold headband with a gem, war paint across the eyes, jade collar | feathers, war paint, gem |
| **5** | **Jaguar** | jaguar warrior, frontal head: gold fur with rosettes, lime eyes, roaring mouth, helmet band, feather crest | helmet band, collar, feathers |
| **8** | **Eagle** | sky eagle with spread wings (heraldic glyph pose), head in profile: phoenix in red, quetzal in blue | wings and tail |
| **M** | **Manducat** | the skull ("the devourer"): bone skull, flower glyph on the forehead, glowing eye sockets, jade ear spools, feather crown | eye glow, feathers, glyph |
| **G** | **Sun gold** | neutral sun disc with a face and rays (+3 points) | none: gold frame on dark brown |
| back | **Serpent scale** | jade scale pattern with a gold diamond and the Serpent's eye | none: the same for everybody |

Summoned cards (Necromancer) are the normal 3 with a ghostly aqua glow from below and a skull badge.

## Effects

Each effect = a color + a badge (top-right) + a timer bar (bottom, segments = turns left) + an overlay.

| Effect | Overlay | Number plaque |
|---|---|---|
| Curse (Witch) | purple vignette, thorn vines from the bottom corners | **purple** plaque with the current strength + a `−1` chip |
| Blessing (Monk) | gold sun rays and a gold inner glow | **gold** plaque with the current strength + a `+3` chip |
| Poison (Poisoner) | green drips from the top edge, green inner glow | unchanged |
| Shield (Defender) | stone-and-jade rim inside the frame, glassy sheen | unchanged |
| Haste (Runner) | aqua wind streaks on the sides | unchanged |
| Stone (Gargoyle) | the art goes grey, cracks, grey frame | grey plaque |
| Kept effects (Gravedigger) | the badge and timer stay on the face-down scale | — |

The plaque always shows the **strength the card fights with now**; the chip says why it differs from the printed value.
Points stay the printed value (rules).

## Battle screen (mobile first)

Target: portrait phone, 390×844 (iPhone 12–15). Screenshot: `design/screens/battle-screen.png`.

- **Board edge to edge**: frame 4 px from the screen edge, 5 px padding, **3 px gaps** between cells,
  cards **3:4** → **59×79 px** per card (was 52×52: +73% area). The board takes ~500 px of height.
- **Top — opponent HUD** (compact, ~86 px): portrait medallion with the character glyph, name + character,
  score as a big number `/ 39` and a progress bar, ability button with the cooldown number, hand slot.
- **Between board and player**: the turn banner (gold plaque, glows in the color of the side to move),
  menu button on the left, the quiet-move counter on the right.
- **Bottom — player HUD** (~112 px, in thumb reach): bigger portrait, score, a big **ability button**
  (glows gold when ready), the M in hand as a mini-card.
- **Board states**: selected card lifts and glows gold; attack targets get a pulsing crosshair; move cells a
  glowing gold diamond; the opponent's last move a light outline; empty cells are dark recessed slots.
- **Background**: night gradient, stars, the scaled body of the Serpent coiling behind the board; the board frame
  is bronze with glyph plates on top and bottom.

## Typography

- Numbers: system UI font at weight 900 (SF Pro Black on iOS). Later: a custom stepped numeral set (0–9, M, G)
  drawn in the glyph style.
- Headings and banners: a serif in caps with wide letter spacing (Georgia for now).

## Next steps

1. Feedback on the cards and the battle screen → fix the drawings.
2. Move the art into the client (`apps/client/src/ui/art.ts`), portrait cards and the new board in the game screen.
3. Character portraits (Witch, Monk, Miner…) for the HUD and the character picker.
4. Menu, setup, campaign map and result screens in the same style.
5. Animations: card flip (the scale turns into a soul), capture, effects.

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
- The **Serpent itself** watches the game: a stone face on top of the board (see *The Serpent*).
- Card characters are **souls**: creatures, masks and people. Mesoamerican art is the inspiration, not the source to copy.

## Style

- **Flat vector style**, as in the main reference (`Reference for design.jpg`): thick dark outline,
  bright flat fills, no gradients inside the figures.
- **Inspired by, not copied from** Aztec / Mesoamerican art: take the palette, the warm-gold + jade + red feel,
  the stepped number plaque, feathers. Do **not** make literal Aztec pictures: no calendar stones, no sugar skulls,
  no mosaic masks, no step-fret bands on everything, no full feather headdresses.
- **Low detail**: the card is ~59 px wide on a phone. Few big shapes, a strong silhouette, no ornament.
  Anything smaller than ~5 units in the 120×160 box (≈2.5 px on a phone) is noise — leave it out.
- **Not pixel art.** Everything is SVG: sharp on any screen, tiny in size, recolorable.
- Readability first: on a phone a card is ~59×79 px, so every figure has a strong silhouette and big shapes;
  details are a bonus at large size, never needed to recognize the card.
- `Reference for design b/c.jpg`: accents of teal/jade and red on a dark ground (used for the card backgrounds and
  the night scene). `899035….jpg` (Quetzalcoatl head of Teotihuacan): the Serpent.

### Line and shape rules

| Thing | Rule |
|---|---|
| Outline | `#241527`, 3 units in the 120×160 card box (≈1.5 px on a phone card), round joins |
| Fills | flat Apollo colors, at most a halo/radial gradient in the card background |
| Highlights | a second flat shape or a light stroke, never a gloss gradient |
| Detail budget | ~10–15 shapes per figure; at most 5 feathers in a fan; no beads, mosaic, tiny dots or ornament bands |
| Background | team gradient + one soft halo disc; nothing else |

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

1. **Background plate** in the team color: dark radial gradient and one soft halo disc behind the figure.
2. **The figure** (the soul), centered a little to the right and down: the **top-left corner stays free**.
3. **Frame**: team-colored band + thin gold line.
4. **Number plaque** in the top-left corner: a stepped (Aztec step-fret) plaque, dark with a bone-white number,
   framed in the team color. ~33% of the card width → ~20 px on a phone. The number is HTML text on top of the art,
   so it can change (curse / blessing).
5. **Effect badges** (top-right corner, stacked) and **timer bars** (bottom, one row per effect).

### Red and blue

Every unit exists in a red and a blue version. The drawing is the same; team colors are passed into it
(background, frame, plus the team accent inside the figure: frog skin, priestess cloak and war paint, the mask's hood,
the leopard's half face, the eagle's wings, the skull's flame).
So a player tells the sides apart by the whole card tint, not by a small detail.

### Roster

| Value | Soul | Look | Team accent |
|---|---|---|---|
| **1** | **Frog** | poison-dart frog sitting frontally, big eyes, golden belly | the skin (red frog / blue frog — both real poison-dart frogs) |
| **2** | **Priestess** | a woman, frontal bust: long black hair, a gold crescent diadem, war paint across the eyes, a gold torc | the cloak, the war paint |
| **3** | **Mask** | a soul from beyond: a pale mask floating in a dark hood, hollow glowing eyes, tear lines (the Necromancer summons these) | the hood, the eye glow, the tears |
| **5** | **Leopard** | a fat-cheeked, sly big cat in three-quarter view: half-closed eyes, a smirk, fluffy white jowls | the far half of the face (split coloring, after the tiger reference) |
| **8** | **Eagle** | sky eagle with spread wings, head in profile: phoenix in red, quetzal in blue | wings, tail, crest |
| **M** | **Manducat** | "the devourer": a cracked skull with big teeth and glowing sockets, in a flame | the flame, the eye glow |
| **G** | **Sun gold** | a calm smiling sun coin with rays (+3 points) | none: gold frame on dark brown |
| back | **Serpent scale** | jade scale pattern with a gold diamond and the Serpent's eye | none: the same for everybody |

Summoned cards (Necromancer) are the normal 3 (the Mask) with a ghostly aqua glow from below and a skull badge.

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

## The Serpent

The great Serpent we fly on is a character too: a **stone face in the relief** on top of the board frame, looking at
the player. It never acts — it watches, and its mood shows how the game goes. Drawn in `art.js` (`serpent(state)`):
a viper-like arrowhead head of grey-blue stone, big head plates, a gem on the forehead.

| Mood | When | Look |
|---|---|---|
| **Calm** | normal play | eyes of cold dark stone, closed mouth |
| **Displeased** | a repeat was banned (Rule of Three Repeats) | eyes glow amber, brows lower; the banned cell is outlined red |
| **Rage** | the final countdown (15 quiet moves) — it wants the game over | eyes burn red, brows angry, mouth open with fangs and a forked tongue, cracks glow, the forehead gem shows the moves left |

Next: animate the change of mood (eyes lighting up, a short shake on rage).

## Battle screen (mobile first)

Screenshots: `design/screens/battle-screen.png` (390×844), `design/screens/serpent-moods-safari.png` (390×664, three moods).

**Everything on one screen, no scrolling** — top to bottom:

1. **Header with both players** (~92 px): you on the left (blue), the rival on the right (red, mirrored). Each: portrait
   medallion with the character glyph, character name, score `22/39` + bar, the **ability button** (cooldown number,
   or gold glow when ready), M in hand as a mini card. The player to move gets a gold outline and "YOUR MOVE".
2. **The Serpent row** (72 px): the Serpent's face sits on the board frame; menu button on the left, the quiet-move
   counter on the right (the Serpent counts them), a short line above it when it is displeased / in rage.
3. **The board**: takes all the height that is left, keeps 3:4 cards and 3 px gaps. 59×79 px per card when the width
   limits it (390×844), ~58×77 in Safari with its bars (390×664). The Serpent and the board are anchored to the bottom
   (thumb reach); extra height goes between the header and the Serpent.

- **Board states**: selected card lifts and glows gold; attack targets get a pulsing crosshair; move cells a glowing
  gold diamond; the opponent's last move a light outline; empty cells are dark recessed slots; a banned cell a red outline.
- **Background**: night gradient, stars, the scaled body of the Serpent coiling behind the board; the board frame is
  the Serpent's stone (grey-blue).

## Typography

- Numbers: system UI font at weight 900 (SF Pro Black on iOS). Later: a custom stepped numeral set (0–9, M, G)
  drawn in the glyph style.
- Headings and banners: a serif in caps with wide letter spacing (Georgia for now).

## Next steps

1. Feedback on the cards and the battle screen → fix the drawings.
2. Move the art into the client (`apps/client/src/ui/art.ts`), portrait cards and the new board in the game screen.
3. Character portraits (Witch, Monk, Miner…) for the header and the character picker.
4. The Serpent's moods in the game (repeat ban, final countdown) with animation.
5. Menu, setup, campaign map and result screens in the same style.
6. Animations: card flip (the scale turns into a soul), capture, effects.

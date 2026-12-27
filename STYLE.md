# Chaturanga style

The feeling: playing chess on a warm night in ancient India, around the time the game was born (the Gupta age, 4th to 6th centuries; the painted caves of Ajanta). It is the sibling of Weiqi, the Go app: same layout, same quiet, but each app belongs to the culture its game comes from. Nothing Chinese here: no guqin, no ink mountains, no Chinese characters. It should be quiet, warm and a little poetic, and never a theme park. When in doubt, take one thing out.

## Colours
The tokens are in `app/style.css` under `:root`.

**The room** (page, panel and controls):

| Use | Colour |
| --- | --- |
| Page: indigo night, the dye India gave the world | `#1f2542` |
| Panel | `#181d37` |
| Deepest shade: the board's flat offset shadow, dark buttons | `#12162b` |
| Main text and icons: turmeric | `#ebba6c` |
| Titles and the status line: ivory | `#fbf1dd` |
| Quiet text: sand | `#b8ab96` |
| Thin dividers | `rgba(235,186,108,.18)` |

**Accents** (use them sparingly):

| Use | Colour |
| --- | --- |
| Saffron: active controls, the chosen square | `#d9772b` |
| Kumkum red: the seal, the teacher's ideas, the better move, a king in check | `#b3321f` |
| Rosewood: the flat block behind buttons | `#93492f` |
| Indigo `#2b3570`: the first hint, on the wood | |

**The board:**
- Pale sandalwood (`#e2b57c`) with soft straight grain; the dark squares are rosewood (`#93492f`) let into it, with their own grain.
- Thin dark lines, and a stronger one around the 64 squares. Coordinates on the wooden margin, on all four sides, with a small eight-petalled flower at each corner.
- A 2 px dark border and a flat offset shadow. No blur.

**The pieces** (`app/pieces.js`) are carved ivory with fine red lines, and ebony with fine gold ones, matte and softly lit from the top left. They are the army of chaturanga: see the table in `README.md`. Each must be readable at a glance at 40 px, so keep every silhouette different, and close enough to the modern set that nobody has to learn it: the elephant is slim, in a pointed cap that recalls the modern bishop.

## Type
- **Lora** for titles, the status line and numbers. Weights 400 to 700.
- **Hanken Grotesk** for everything else.
- Both are bundled in `app/fonts/`. The app works offline, so never load web fonts.
- **Devanagari** (the seal, music titles) uses the Mac's Devanagari Sangam MN, and only as small accents beside the English, never instead of it.

## Ancient touches (the complete list; don't add more without asking)
- The round clay seal next to the name in the panel, as in Gupta times: an elephant above, चतुरङ्ग (chaturanga) below.
- The line under the name, from the time: "In the likeness of battle" comes from the *Chatrang-namak*, the Persian tale of how the game arrived from India (around the 6th or 7th century): its maker shaped it after a battle.
- Far away along the bottom of the window, in layers just lighter than the page: hills with temples, palms and an elephant, and in the middle a great temple with the army of the game passing by: foot soldiers, horses, a chariot, and the king on his elephant under a parasol. The middle appears only on the story page, where no board covers it.
- The last-move mark: a small four-petalled flower on the square the piece left, and golden light on the square it reached.
- The teacher's ideas: a translucent piece with a red edge and a thin arrow, or a red ring around a square.
- The better move: a dashed red line and ring, only after mistakes of 10% or more of the winning chances.
- A move waiting for its turn: an indigo wash over its two squares.
- **Hints** are arrows with a small tag: indigo for the first choice ("best"), pale turmeric for the others, with what they give up against it. Going over a game, the move that was played has a dark ring around its tag, and a dark arrow when it isn't among the best.
- **Sound:** real stones on wood for the pieces (the same as Weiqi's), at a modest volume; veena music, mostly slow and solo; an optional background of forest birds over a stream. Nothing synthetic or metallic.

## Layout and motion
- The board comes first. The panel slides away completely ("board only"), and then even the status line hides unless it has something to say.
- Use lots of space and few colours, with no gradients in the interface. Gradients belong only to the wood, the pieces and the glow under a king in check.
- Motion is soft and short: a fade, a slide, nothing that bounces.
- On a phone the panel goes under the board.

## App icon
`mac/icon.html` draws the icon in a canvas, and the result is saved as `mac/icon.png`:
- a rounded tile of indigo lacquer with a soft gloss at the top;
- a gilded horseshoe arch with a line of beads, like the arches carved over the Ajanta caves, opening onto an inlaid board;
- two pieces from the board, an ebony elephant and an ivory king under his parasol;
- a small round red seal with च (cha), the first letter of चतुरङ्ग, over the lower right.

Unlike the interface, the icon may shine. It is meant to look like a precious object.

## The story page
`app/about.js`, opened from the panel or the app menu. The page colour, the whole landscape, and above it four short chapters, one for each name the game has had (native script, name, place and date, a few lines), then the six pieces. Only facts that can be traced; a legend is told as a legend.

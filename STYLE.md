# Shatranj style

The same look as Weiqi, the Go app: the two should feel like one pair. The feeling: playing chess under a tree in ancient China, on a warm evening. It should be quiet, warm and a little poetic, and never a theme park. One or two ancient touches per screen are enough. When in doubt, take one out.

## Colours
The tokens are in `app/style.css` under `:root`.

**The room** (page, panel and controls):

| Use | Colour |
| --- | --- |
| Page: wine-coffee (never black) | `#381c19` |
| Panel | `#2b1512` |
| Deepest shade: the board's flat offset shadow, dark buttons | `#251110` |
| Main text and icons: peach | `#e8a77e` |
| Titles and the status line: ivory | `#fbf1e4` |
| Quiet text: soft tan | `#c9a487` |
| Thin dividers | `rgba(232,167,126,.18)` |

**Accents** (use them sparingly):

| Use | Colour |
| --- | --- |
| Terracotta: active controls | `#c9622f` |
| Vermilion: the seal, the teacher's ideas, the better move, a king in check | `#a9481a` |
| Coffee | `#8a4f32` |
| Ink: the board's lines, outline and dots | `#2a1f18` |

**The board:**
- Honey kaya wood with soft straight grain; the dark squares are a darker wood (`#9b6039`) let into it, with their own grain.
- Thin ink lines, and a stronger one around the 64 squares. Coordinates on the wooden margin, on all four sides.
- A 2 px ink border and a flat offset shadow in `#251110`. No blur.

**The pieces** (`app/pieces.js`) are turned slate and porcelain, the materials of the Yunzi stones: matte and rounded, softly lit from the top left, with a faint warm bounce light from the wood.
- Black is deep slate (`#5a5047` to `#120e0c`), never pure black with a bright highlight.
- White is warm porcelain (`#fffdf6` to `#d3bf9e`).
- Classic Staunton shapes, readable at a glance, with a few fine cut lines and a soft shadow at the foot.

## Type
- **Lora** for titles, the status line and numbers. Weights 400 to 700.
- **Hanken Grotesk** for everything else.
- Both are bundled in `app/fonts/`. The app works offline, so never load web fonts.
- **Chinese characters** (the seal, music titles) use Songti (`'Songti TC','Songti SC','STSong'`), and only as small accents beside the English, never instead of it.

## Ancient touches (the complete list; don't add more without asking)
- The vermilion seal next to the name in the panel: 國際象棋 (chess), read in columns from the right.
- Faint ink mountains along the bottom of the window, two layers just lighter than the page.
- The last-move mark: a single brush dot (丶) in ink on the square the piece left, and golden light on the square it reached.
- The teacher's ideas: a translucent piece with a vermilion edge and a thin arrow, or a vermilion ring around a square.
- The better move: a dashed vermilion line and ring, only after mistakes of 10% or more of the winning chances.
- **Hints** are arrows with their worth in a small tag: terracotta for the first choice, peach for the others.
- **Sound:** real stones on wood for the pieces, at a modest volume; guqin music; an optional bamboo-grove background (wind, birds, a stream). Nothing synthetic or metallic.

## Layout and motion
- The board comes first. The panel slides away completely ("board only"), and then even the status line hides unless it has something to say.
- Use lots of space and few colours, with no gradients in the interface. Gradients belong only to the wood, the pieces and the glow under a king in check.
- Motion is soft and short: a fade, a slide, nothing that bounces.
- On a phone the panel goes under the board.

## App icon
`mac/icon.html` draws the icon in a canvas, and the result is saved as `mac/icon.png`:
- a rounded tile of dark wine lacquer with a soft gloss at the top;
- a round "moon gate" with a bronze-wood rim, opening onto an inlaid board;
- two polished pieces from the board, a slate knight and a porcelain king;
- a small vermilion seal 象 (xiàng, elephant: the heart of 國際象棋, "chess") over the lower right.

Unlike the interface, the icon may shine. It is meant to look like a precious object.

# Chaturanga

A quiet chess board for the Mac, with the look and the music of ancient India, where chess was born. It is the sibling of [Weiqi](https://github.com/NicoSerenade/weiqi) (the Go board, from ancient China) and has two modes:
- **Game**: you play against the computer, from someone who just learned the rules up to Stockfish at full strength. No internet needed. **Invite** opens that same game to other people, or to your own iPad: one link lets everyone in, up to seven people. Inside, everyone chooses to play White, to play Black, or to be a teacher, and the computer can keep a seat or give it up.
- **Free board** (offline): an empty board to try things on. You set up any position, move by the rules, and Stockfish gives hints for it.

*Chaturanga* (चतुरङ्ग, "four limbs") is the first known name of chess, from India around the 6th century. The four limbs are those of an army: foot soldiers, horses, elephants and chariots. The name, the look and the music honour that first home; **the rules are today's**, the ones that took shape in Valencia around 1475. Panel → **The story of the game** tells it all.

For a few days in December 2026 the app was also called Shatranj and Axedrez.

![Chaturanga](docs/screenshot.jpg)

## Install
You need a Mac with macOS 13 or later and [Homebrew](https://brew.sh). Only tried on Apple silicon. There is no ready-made download: your Mac builds the app, which takes a few minutes the first time.
```
xcode-select --install            # Apple's tools; skip it if you have them
brew install stockfish node cloudflared
git clone https://github.com/NicoSerenade/chaturanga.git
cd chaturanga
engine/get-engines.sh           # builds Leela and downloads the Maia networks
./build.sh --install
```
The last line puts **Chaturanga** in your Applications. `node` and `cloudflared` are only needed to invite other people.

## The pieces
They move as in any chess set; only their shape is older. They follow the *Chatrang-namak*, the Persian tale of how the game arrived from India, shaped like a battle.

| Today | Here |
| --- | --- |
| King | A tall crown under the royal parasol |
| Queen | The king's counsellor: a lotus crown |
| Rook | A tower with the wheel of the war chariot |
| Bishop | The elephant, slim, in a pointed cap |
| Knight | The horse |
| Pawn | A foot soldier in a small turban |

## Open it
- Applications → **Chaturanga**. To keep it in the Dock: right-click its icon while it's open → Options → Keep in Dock.
- Or press ⌘Space, type "Chaturanga", Enter.

## Using it
- Drag a piece, or click it and then click a square. Dots show where it can go. **Right-click** (or Esc) while you hold it, and it goes back to its square. Your game is saved; it comes back when you reopen the app.
- Panel → **The story of the game**, or the app menu → About Chaturanga: where chess comes from, over the whole landscape. Esc goes back.
- **S** (or the small icon top right, or Esc) shows or hides the panel. Hidden, you see only the board.
- **Move ahead of time:** while the other side thinks, move one of your pieces. The two squares turn indigo, and the move is played as soon as it's your turn, if it's still legal. Right-click, Esc or any click on the board calls it off; choosing another one replaces it. A pawn that reaches the end this way becomes a queen. To be ready to take back on a square where you have a piece, drag onto it.
- **H** hint: the moves that matter now, the indigo one is Stockfish's first choice (`best`, or `#3` for mate in three), and the others say what they give up against it, in pawns (−0.3, or `=` for nothing). What the whole position is worth is in "Who's ahead"; moves that give up more than 5% of your winning chances stay hidden (`HINT_RANGE` in `app/app.js`).
- **U** or ⌘Z undo · **F** or ⌘T turn the board around · **T** who holds each square · ⇧⌘D offer a draw · ⌘N new game.
- The opponent's level changes at once, even mid-game. Colour and odds apply when you start a new game. With odds, White starts without a pawn, a knight, a rook or the queen.
- The computer accepts a draw only after move 15, when its position isn't better.
- **M** mutes or brings back the music and the forest birds · **N** next veena piece. Volumes are in the panel's Sound section.
- A dashed red line and ring appear only after a real mistake (10% or more of your winning chances), on the move that was better.
- "Who holds each square" counts attackers by the rules, without an engine. Pieces under attack that nobody protects look faded.

## The opponents
- **Newcomer to 1900: Maia**, neural networks from the University of Toronto trained on millions of Lichess games to play like people of each rating, with their typical mistakes. The numbers are Lichess ratings. "Newcomer" and "Beginner" are the 1100 network, choosing more loosely.
- **2300 and 2700: Stockfish** holding back. These numbers are on the scale of chess engines, so the step up from 1900 is approximate.
- **Stockfish** at full strength, the strongest chess engine there is.
- Hints, "Who's ahead" and the feedback always come from Stockfish at full strength, whatever the opponent. Its "pawns" measure winning chances, so losing a bishop early can cost more than 3.

## Free board
1. Panel → **Free board**. Your other game waits, saved, and continues when you go back to **Game**.
2. **Set up**: choose a piece and click an empty square to place it; click a piece to take it off; drag to carry one anywhere, or out of the board. If the rules allow that move, it counts as played and the other side goes next.
3. **Move** (**A**): pieces move by the rules, either colour.
4. **Goes next**: White (**W**) or Black (**B**). Hints are for that side. They need both kings and a possible position; if something is wrong, the line under the board says what.
5. **Set out** puts every piece on its starting square. **U** undoes any step, even **Clear**. The board is still there after quitting the app.

## Going over a game
1. When a game ends, press **Go over the game** (it's also in the panel). It works alone, in a room, and for each guest in their own browser. It opens on the last move.
2. Move with the arrows under the board, **←** and **→**, your mouse's back and forward buttons, or ⌘[ and ⌘]. **↑** jumps to the next mistake, by either player, and **↓** to the one before. The buttons at both ends go to the start and to the end.
3. At each stop, the board shows the best moves for whoever plays next, and the one that was really played has a dark ring. The numbers are the same as in a hint: what a move gives up against the best one. The panel says what the played move cost. **H** hides the best moves, if you want to think first.
4. **Mistakes** lists the moves of both players that cost the most; click one to go there. Stockfish reads the whole game in the background, starting with what's on the screen.
5. **A game from a file:** panel → **Open a file** (⌘O), or drop it on the window. The format is PGN, which chess.com, Lichess and the others let you download. The game you were playing waits, untouched.
6. **Save as a file** writes the game as PGN, to open it anywhere else.

## Inviting: friends, teachers, or your iPad
1. In **Game**, press **Invite** (it needs the internet). Your game goes on, with the computer in its seat. After 10 to 30 seconds (some days Cloudflare needs several minutes; keep the room open), **Copy the link** and send it to everyone: the same link works for the whole room, up to seven people, you included. It stays open until you close the room, so anyone who has it can come in while there's a place.
2. Inside, everyone sets **I am**: White, Black, or Teacher, and a name if they like. Roles can change at any time, even in the middle of a game: the game and its clock wait until both seats are taken. A seat is free when nobody has it or its player has left. Choosing the computer's seat takes its place.
3. The host chooses what the **Computer plays**: White, Black or nothing, and its level.
4. **To play from the iPad:** set yourself as Teacher on the Mac, open the link on the iPad and choose the free colour. The Mac has to stay on with the lid open; while a room is open it doesn't fall asleep by itself.
5. **Who gets Stockfish's help** (who's ahead, feedback, best moves and hints): teachers always, and a player who plays against the computer, as when alone. Between two people the players get none of it: it is not even sent to their browsers. If you host and play a friend, your own board doesn't show it either. Once the game is over, anyone can go over it with Stockfish.
6. Teachers show ideas: a moved piece (translucent, with an arrow) or a ring around a square, in red. They vanish when a real move is played.
7. Undo and draw ask the other player. The computer always allows an undo, and takes a draw as it does when you play alone.
8. The host starts the next game, with the same people: **Play again, colours swapped** when a game ends, or **Next game** in the panel, with other odds or another clock. Clocks: increment, delay, classical (more time after a number of moves), sudden death, or none. They start with the first move. If your time runs out but the other side can't give mate any more, it's a draw.
9. A person can reload, or open the link again in the same browser, and keeps their place.
10. **Close the room** (or quit the app) and the link stops working for good. The game against the computer stays on your Mac, with every move played in the room. A game between two people is not saved, and never replaces an unfinished one against the computer.

How it works: a small server (`server/server.mjs`, Node) listens only on this Mac (127.0.0.1). A Cloudflare quick tunnel (`cloudflared`, no account) gives it a random temporary https address. Only the board is reachable through it, never your files; the address dies when the room closes.

## What's in this folder
- `app/`: the board itself (HTML, CSS, JavaScript). `rules.js` has the rules, `pieces.js` draws the pieces, `view.js` the board, `app.js` runs the game, `engine.js` talks to the engines.
- `app/review.js`: going over a game; `app/record.js`: PGN files; `app/about.js`: the story of the game; `app/study.js`: the free board; `app/online.js`: the room; `app/sound.js`: pieces, music and ambience; `app/music/`: 7 veena pieces; `app/sounds/`: clicks and the forest birds.
- `server/server.mjs`: the room server (rules, people and roles, one link for all, clocks).
- `test/`: tests of the rules, the PGN files, the engines' answers and the room.
- `mac/`: the Mac window (`main.swift`) and the icon (`icon.png`, drawn by `icon.html` with `draw-icon.sh`).
- `engine/get-engines.sh`: builds Leela (`lc0`, which runs Maia) and downloads the nine Maia networks. Both stay out of git and travel inside the app.
- `media-src/music/sources.md`: where the music and the forest came from, and which part is used.
- `STYLE.md`: the look and sound; `CLAUDE.md`: rules for Claude when working here.
- `build.sh`: builds `Chaturanga.app`.

The folder works from anywhere.

## After changing something
```
node --test test/*.test.mjs
./build.sh --install
```
This builds `Chaturanga.app` and replaces the one in Applications (quit Chaturanga first, or the script closes it). The game, the free board and the settings stay: they are kept by the bundle id, `com.nicoserenade.shatranj`, which is still the app's first name on purpose.

## Notes
- The music: no sound survives from the 6th century. The veena is the closest living link: the emperor Samudragupta, two centuries before the first mentions of chess, had himself shown playing an early one on his coins. Today's veena is a later instrument, and these pieces are Carnatic music, the classical tradition of South India.
- Speed: Stockfish thinks 0.7 seconds after each move and 2.5 for a hint. Change `THINK` in `app/app.js` if you want it faster or deeper.
- If Stockfish stops, the status line says so; press R to start it again. If Maia can't start, Stockfish plays its levels at reduced strength (never below 1320).

## Credits
- Veena: L. Ramakrishnan and Veena Kinhal, via the Internet Archive (public domain / CC0), and M. V. N. Murthy, recorded by Xavier Serra, Freesound 125655 (CC BY 4.0). Shown in the app's panel; each piece and its licence is in [sources.md](media-src/music/sources.md).
- Forest birds: "kerala-5" by Xavier Serra, Freesound 320511 (CC BY 4.0), over a stream from "OshoNisargaBirdSong" by niyambhushan, Freesound 23537 (CC BY 3.0). Both were edited.
- Piece clicks: "Yunzi go stone on shin-kaya board" by billhails2, Freesound 588317 (CC0).
- Stockfish, by the Stockfish developers (GPL-3.0). Leela Chess Zero, by the LCZero authors (GPL-3.0). Maia, by the Computational Social Science Lab, University of Toronto (GPL-3.0).
- The pieces and the icon were drawn for this app.

## Licence
The code, the drawings and the icon are free software under the [GNU GPL, version 3](LICENSE): use, study, change and share them, and keep what you share under the same licence. Not covered by it, and under their own licences:
- **Music and sounds:** public domain, CC0 and CC BY; see [sources.md](media-src/music/sources.md).
- **Stockfish, Leela and Maia:** not included here; you install them yourself (GPL-3.0).
- **Fonts:** Lora and Hanken Grotesk, under the [SIL Open Font License](app/fonts/).

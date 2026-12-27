# Chaturanga

Nicolás's private chess app for his Mac, sibling of Weiqi (his Go app, in `../weiqi`), with the same structure and quiet but its own repo, and its own culture: ancient India, where chess was born, as Weiqi has ancient China. Never reuse Weiqi's music or Chinese touches here (the piece clicks are the one exception). It is a WKWebView app, built with `./build.sh` (`--install` copies it to /Applications). It plays Maia (human-like) and Stockfish offline, it has a free board for trying things out, and it can invite other people to the game (friends, teachers, or his own iPad), serving the board through a temporary Cloudflare quick tunnel. `README.md` explains how to use it and how it is built. `STYLE.md` describes the look and the sound: follow it for every visual or sound change.

## Rules
- **Public code.** The GitHub repo is public since 25 December 2026, by his decision. Never commit personal data, keys or anything private: the whole history is visible. Code is GPL-3.0; the music and sounds keep their own licences.
- **Only on GitHub.** Don't host the app or the board on a website or put it in a store without asking him.
- **Never touch the saved game while testing.** The real game lives in the app's WebKit localStorage (key `shatranj.game`, bundle id `com.nicoserenade.shatranj`). The free board is saved next to it, in `shatranj.study`; the two must never mix.
  - Test only with `--snapshot`, which uses non-persistent storage and makes no sound (`--js` runs a script, `--log` writes a file).
  - Or use a separate browser profile.
  - Never run test moves in the installed app.
- **Bundle id.** Keep `com.nicoserenade.shatranj`. It is the app's first name (it was called Shatranj, and for a day Axedrez, in December 2026; the user settled on the Indian name, Chaturanga, to go with the look and the music), and so are the `shatranj.*` keys. Changing either would lose the saved game and settings.
- **Between two people, only teachers have the engine.** The players, and anyone still choosing, get nothing from Stockfish: the server never sends it to them. Once the game is over, anyone can go over it with Stockfish (`review-ask`). Someone who plays against the computer does get its help, as when playing alone. `test/room.test.mjs` checks this; keep it passing.
- **Hints always use Stockfish at full strength,** whatever level the opponent is set to.
- **Leela writes castling as king takes rook** (`e1h1`); `readHabits` in `app/engine.js` translates it.
- **The engines are not in git.** `engine/get-engines.sh` builds and downloads them; Stockfish comes from Homebrew.
- **Run the tests** after touching the rules, the engines or the server: `node --test test/*.test.mjs`.
- **No choosing for him.** Find, download and set up media yourself, and don't ask him to choose between sounds. Skip anything that needs him to do something by hand.
- **Keep the credits.** The veena (L. Ramakrishnan, Veena Kinhal, M. V. N. Murthy) and the forest (Xavier Serra, niyambhushan; CC BY) must stay credited in the app's panel and in `README.md`; `media-src/music/sources.md` has the details. The clicks are CC0. Stockfish, Leela and Maia are GPL-3.0.
- **Commits.** Technical fixes can be made, committed and pushed without asking. Ask before changing the look or the feel.
- **Language.** Reply in Spanish, using "tú", when he writes in Spanish.

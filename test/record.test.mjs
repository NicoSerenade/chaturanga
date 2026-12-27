// Games as PGN files, from the sites people play on and back. Run: node --test test/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const ctx = vm.createContext({ TextDecoder, console });
vm.runInContext(['rules', 'record'].map(f => fs.readFileSync(new URL(`../app/${f}.js`, import.meta.url), 'utf8')).join('\n') + '\n;this.F = GameFile; this.R = { Position };', ctx);
const F = ctx.F, plain = x => JSON.parse(JSON.stringify(x)), moves = r => r.moves.map(m => m.v).join(' ');

test('a game as chess.com writes it, with clocks', () => {
    const r = F.read(`[Event "Live Chess"]\n[Site "Chess.com"]\n[Date "2026.12.20"]\n[White "ana"]\n[Black "beto"]\n[Result "1-0"]\n[TimeControl "600"]\n[Termination "ana won by resignation"]\n
1. e4 {[%clk 0:09:58.1]} 1... e5 {[%clk 0:09:57]} 2. Nf3 {[%clk 0:09:50]} 2... Nc6 3. Bb5 a6 4. O-O {hi (there)} 1-0\n\n[Event "Another"]\n\n1. d4 d5 *`);
    assert.equal(moves(r), 'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 e1g1');
    assert.deepEqual([r.names.W, r.date, r.over.winner, r.over.why, r.cut], ['ana', '2026-12-20', 'W', 'By resignation.', false]);
});
test('a game as Lichess writes it, with side lines, marks and symbols', () => {
    const r = F.read(`[Event "Rated"]\n[Result "0-1"]\n[Variant "Standard"]\n[Termination "Time forfeit"]\n\n1. e4! $1 c5 (1... e5 2. Nf3 (2. f4 exf4) 2... Nc6) 2.Nf3?! d6 ; a note\n3. d4 cxd4 4. Nxd4 Nf6 0-1`);
    assert.equal(moves(r), 'e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6'); assert.equal(r.over.why, 'On time.');
});
test('castling with zeros, promotion, en passant, twins, and full names of squares', () => {
    assert.equal(moves(F.read('[FEN "r3k3/7P/8/8/8/8/8/R3K2R w KQq - 0 1"]\n\n1. 0-0 0-0-0 2. h8=N Kb8 3. Rfd1 *')), 'e1g1 e8c8 h7h8n c8b8 f1d1');
    assert.equal(moves(F.read('1. e2-e4 a7a6 2. e5 d5 3. exd6 e.p. *')), 'e2e4 a7a6 e4e5 d7d5 e5d6');
    assert.equal(moves(F.read('[FEN "7k/P7/8/8/8/8/8/K7 w - - 0 1"]\n\n1. a8Q+ *')), 'a7a8q');
});
test('mate is mate, whatever the file says', () => {
    const r = F.read('1. f3 e5 2. g4 Qh4#');
    assert.deepEqual([r.over.winner, r.over.why], ['B', 'Checkmate.']);
});
test('a move the board can\'t follow ends the record there', () => {
    const r = F.read('1. e4 e5 2. Ke3 Nf6 1-0');
    assert.equal(r.moves.length, 2); assert.equal(r.cut, true); assert.equal(r.over.result, 'End of the record');
});
test('what is not a game of chess is refused', () => {
    for (const s of ['', 'hello there', '(;GM[1]SZ[9];B[ee])', '[Variant "Atomic"]\n\n1. e4 *', '[FEN "8/8/8/8/8/8/8/8 w - - 0 1"]\n\n1. e4 *']) assert.throws(() => F.read(s), undefined, s);
});
test('written and read again, the game is the same', () => {
    for (const s of ['[White "a\\"b\\\\"]\n[Date "2026.12.27"]\n[Result "1/2-1/2"]\n[Termination "Agreed."]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6 8. c3 O-O 9. h3 Nb8 10. d4 Nbd7 1/2-1/2', '[FEN "4k3/8/8/8/8/8/4P3/4K3 b - - 0 7"]\n\n7... Kd7 8. e4 *']) {
        const a = F.read(s), text = F.write(a), b = F.read(text);
        assert.equal(b.cut, false);
        assert.deepEqual(plain({ ...a, positions: 0 }), plain({ ...b, positions: 0 }));
        assert.ok(text.split('\n').every(l => l.length < 100));
    }
});

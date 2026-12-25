// The rules, checked against known counts of legal moves (perft) and known positions. Run: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const ctx = {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(new URL('../app/rules.js', import.meta.url), 'utf8') + '\n;this.R = { Position, verdict, startFEN, START_FEN };', ctx);
const { Position, verdict, startFEN, START_FEN } = ctx.R;
const perft = (p, d) => { const l = p.legal(); return d === 1 ? l.length : l.reduce((n, m) => n + perft(p.after(m).pos, d - 1), 0); };
const line = (fen, ...vs) => { const ps = [new Position(fen)]; for (const v of vs) { const r = ps.at(-1).play(v); assert.ok(r.pos, `${v}: ${r.error}`); ps.push(r.pos); } return ps; };

for (const [name, fen, counts] of [
    ['start', START_FEN, [20, 400, 8902]],
    ['kiwipete', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862]],
    ['endgame', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812, 43238]],
    ['promotions', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467]],
    ['position 5', 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486, 62379]],
    ['position 6', 'r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10', [46, 2079, 89890]],
]) test(`perft ${name}`, () => counts.forEach((n, d) => assert.equal(perft(new Position(fen), d + 1), n)));

test('FEN goes in and out unchanged', () => { for (const f of [START_FEN, 'r3k2r/8/8/8/3pP3/8/8/R3K2R b KQkq e3 0 1']) assert.equal(new Position(f).fen(), f); });
test('notation', () => {
    assert.equal(new Position('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1').san('a1a8'), 'Ra8#');
    assert.equal(new Position('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1').san('e1g1'), 'O-O');
    assert.equal(new Position('4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1').san('e1c1'), 'O-O-O');
    assert.equal(new Position('8/P3k3/8/8/8/8/8/4K3 w - - 0 1').san('a7a8q'), 'a8=Q');
    assert.equal(new Position('4k3/8/8/8/8/5N2/8/1N2K3 w - - 0 1').san('b1d2'), 'Nbd2');
    assert.equal(new Position('4k3/8/8/R7/8/8/8/R3K3 w - - 0 1').san('a1a3'), 'R1a3');
    assert.equal(line(START_FEN, 'e2e4', 'a7a6', 'e4e5', 'd7d5').at(-1).san('e5d6'), 'exd6');
});
test('a pinned piece, and a king that would stay in check', () => {
    assert.equal(new Position('4r1k1/8/8/8/8/8/4N3/4K3 w - - 0 1').play('e2c3').error, 'check');
    assert.equal(new Position().play('e2e5').error, 'illegal');
    assert.equal(new Position().play('<b>').error, 'illegal');
});
test('how games end', () => {
    assert.equal(verdict(line(START_FEN, 'f2f3', 'e7e5', 'g2g4', 'd8h4')).winner, 'B');
    assert.match(verdict([new Position('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')]).why, /Stalemate/);
    assert.match(verdict([new Position('4k3/8/8/8/8/8/8/4KB2 w - - 0 1')]).why, /enough pieces/);
    assert.equal(verdict([new Position('4k3/8/8/8/8/8/8/4KR2 w - - 0 1')]), null);
    assert.match(verdict([new Position('4k3/8/8/8/8/8/8/4KR2 w - - 100 80')]).why, /Fifty/);
    const shuffle = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
    assert.equal(verdict(line(START_FEN, ...shuffle)), null);
    assert.match(verdict(line(START_FEN, ...shuffle, ...shuffle)).why, /three times/);
});
test('odds', () => {
    assert.equal(startFEN('none'), START_FEN);
    assert.equal(startFEN('rook'), 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1');
    for (const o of ['none', 'pawn', 'knight', 'rook', 'queen']) assert.equal(new Position(startFEN(o)).problem(), null);
});
test('impossible positions are named', () => {
    assert.match(new Position('8/8/8/8/8/8/8/K7 w - - 0 1').problem(), /both kings/);
    assert.match(new Position('4k3/8/8/8/8/8/8/K3R3 w - - 0 1').problem(), /Black goes next/);
});

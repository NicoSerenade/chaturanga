// Moves chosen before their turn: every answer the rules may allow later can be chosen now.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(new URL('../app/rules.js', import.meta.url), 'utf8') + '\nthis.R = { Position, premoveSquares, squareAt, squareName, START_FEN };', ctx);
const { Position, premoveSquares, squareAt, squareName, START_FEN } = ctx.R;
const from = (fen, sq) => [...premoveSquares(new Position(fen), squareAt(sq))].map(squareName).sort().join(' ');

test('no legal answer is out of reach', () => {
    let seen = 0;
    for (const fen of [START_FEN, 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 b kq - 0 1',
        '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', '4k3/3p4/8/4P3/8/8/8/4K3 b - - 0 1']) {
        const p = new Position(fen);
        for (const m of p.legal()) for (const a of p.after(m).pos.legal()) { seen++; assert.ok(premoveSquares(p, a.from).includes(a.to), `${fen} ${squareName(a.from)}${squareName(a.to)}`); }
    }
    assert.ok(seen > 1000);
});
test('each piece keeps to its own way of moving', () => {
    assert.equal(from(START_FEN, 'e7'), 'd6 e5 e6 f6');
    assert.equal(from(START_FEN, 'e2'), 'd3 e3 e4 f3');
    assert.equal(from(START_FEN, 'g8'), 'e7 f6 h6');
    assert.equal(from(START_FEN, 'e8'), 'c8 d7 d8 e7 f7 f8 g8');
    assert.equal(from('4k3/8/8/8/8/8/8/R3K2R w - - 0 1', 'e1'), 'd1 d2 e2 f1 f2');
    assert.equal(from('4k3/8/8/8/8/8/8/B3K3 w - - 0 1', 'a1'), 'b2 c3 d4 e5 f6 g7 h8');
});

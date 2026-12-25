// Reading what the engines say. Run: node --test test/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const ctx = { window: {}, console };
vm.createContext(ctx);
vm.runInContext(['rules', 'engine'].map(f => fs.readFileSync(new URL(`../app/${f}.js`, import.meta.url), 'utf8')).join('\n') + '\n;this.E = { Position, readHabits, chooseHabit, readLook };', ctx);
const { Position, readHabits, chooseHabit, readLook } = ctx.E;
const plain = x => JSON.parse(JSON.stringify(x));

test('Maia castles: Leela writes it as the king taking the rook', () => {
    const lines = ['info string e1h1  (103 ) N:       0 (+ 0) (P:  8.42%) (WL:  -.-----)', 'info string e1a1  (97  ) N:       0 (+ 0) (P:  8.94%) (WL:', 'info string e1e2  (106 ) N: 0 (+ 0) (P:  0.13%) (WL:', 'info string node  (  29) N:       1 (+ 0) (P:  0.00%)'];
    assert.deepEqual(plain(readHabits({ lines }, new Position('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1')).map(x => x.v)), ['e1g1', 'e1c1', 'e1e2']);
    assert.deepEqual(plain(readHabits({ lines: ['info string e8h8  (103 ) N: 0 (+ 0) (P: 50.00%)'] }, new Position('r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1')).map(x => x.v)), ['e8g8']);
});
test('choosing like a person', () => {
    const list = [{ v: 'a', p: 0.7 }, { v: 'b', p: 0.295 }, { v: 'c', p: 0.005 }];
    assert.equal(chooseHabit(list, 1, 0.01, () => 0), 'a');
    assert.equal(chooseHabit(list, 1, 0.01, () => 0.9999), 'b');
    assert.equal(chooseHabit([], 1, 0.01), null);
});
test('Stockfish scores are kept from White\'s side', () => {
    const lines = ['info depth 9 seldepth 9 multipv 1 score cp 80 nodes 1 pv e7e5 g1f3', 'info depth 9 seldepth 9 multipv 2 score mate -3 nodes 1 pv f7f6', 'info depth 10 currmove e7e5'];
    const a = plain(readLook({ best: 'e7e5', lines }, -1));
    assert.deepEqual([a.cp, a.mate, a.depth, a.moves.length], [-0.8, null, 9, 2]);
    assert.ok(a.win < 0.5);
    assert.deepEqual([a.moves[1].mate, a.moves[1].win], [3, 1]);
});

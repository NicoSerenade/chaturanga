// The free board: every piece of either colour moves by the rules, whoever's turn it is.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read = f => fs.readFileSync(new URL('../app/' + f, import.meta.url), 'utf8');

// The page around it, reduced to what the free board touches
const element = () => ({ innerHTML: '', textContent: '', hidden: false, disabled: false, dataset: {}, classList: { toggle() {} }, addEventListener() {} });
const ctx = vm.createContext({
    console, setTimeout: () => 0, clearTimeout() {}, document: { querySelectorAll: () => [] }, $: element, pieceImage: () => '',
    settings: { study: { tool: 'hand' }, aids: {} }, view: { anim: [], placed() {}, removed() {}, slid() {} }, Sound: { stone() {} },
    eng: { fish: { cutDeep() {} } }, loadJSON: () => ctx.savedSteps, savedSteps: null, saveJSON(k, v) { ctx.savedSteps = JSON.parse(JSON.stringify(v)); }, saveSettings() {},
    render() {}, disarm() {}, setupView() {}, proceed() {}, say() {}, showMove() {}, engineReady: () => false,
});
vm.runInContext(`${read('rules.js')}
let mode = 'offline', game = { moves: [] }, positions = [], analyses = [], epoch = 0, hintAt = -1, hintPending = -1, botThinking = false, sel = -1, turned = false, dropped = false, become = 'q';
const k = () => positions.length - 1, cur = () => positions[k()];
function withPromotion(pos, from, to, go) { const v = squareName(from) + squareName(to); go(pos.legal().some(m => m.from === from && m.to === to && m.promo) ? v + become : v); }
${read('study.js')}
this.T = { Study, Position, squareAt, squareName, letterOf, sideName, START_FEN, cur: () => cur(), set: fen => { positions = [new Position(fen)]; game = { moves: [] }; } };`, ctx);
const { Study, Position, squareAt, squareName, letterOf, sideName, START_FEN, cur, set } = ctx.T;
Study.open();

test('the colour of every piece', () => {
    for (let t = 1; t <= 6; t++) { assert.equal(letterOf(t) + sideName(t), 'WWhite'); assert.equal(letterOf(-t) + sideName(-t), 'BBlack'); }
});

test('Black can answer 1. e4 with any legal move, knights too', () => {
    Study.fresh();
    Study.move(squareAt('e2'), squareAt('e4'));
    Study.move(squareAt('g8'), squareAt('f6'));
    assert.equal(cur().fen(), 'rnbqkb1r/pppppppp/5n2/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 1 2');
    Study.undo();
    const after = cur().fen(), moves = cur().legal();
    assert.equal(moves.length, 20);
    for (const m of moves) { Study.move(m.from, m.to); assert.equal(cur().fen(), new Position(after).after(m).pos.fen()); Study.undo(); }
});

test('every pair of squares, both colours, does what the rules say', () => {
    for (const fen of [START_FEN, 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 b kq - 0 1',
        '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1']) {
        const p = new Position(fen);
        for (const side of [1, -1]) {
            const q = p.clone(); q.toPlay = side; if (side !== p.toPlay) q.ep = -1;
            const legal = new Map(q.legal().map(m => [m.from * 64 + m.to, null]));
            for (const m of q.legal()) if (!m.promo || Math.abs(m.promo) === 5) legal.set(m.from * 64 + m.to, q.after(m).pos.fen());
            for (let from = 0; from < 64; from++) if (p.grid[from] * side > 0) for (let to = 0; to < 64; to++) {
                if (from === to) continue;
                set(fen);
                Study.move(from, to);
                assert.equal(cur().fen(), legal.get(from * 64 + to) || fen, `${fen}: ${squareName(from)}${squareName(to)}`);
            }
        }
    }
});

test('the board comes back after closing the app, whoever moved', () => {
    Study.close(); ctx.savedSteps = null; Study.open(); Study.fresh();
    for (const v of ['e2e4', 'g8f6', 'b8c6', 'f1c4', 'd2d4', 'd7d5', 'c8g4']) Study.move(squareAt(v.slice(0, 2)), squareAt(v.slice(2)));
    const fen = cur().fen(), steps = JSON.stringify(ctx.savedSteps);
    assert.equal(ctx.savedSteps.length, 8);
    Study.close(); Study.open();
    assert.equal(cur().fen(), fen); assert.equal(JSON.stringify(ctx.savedSteps), steps);
});

test('while setting up, a piece that makes a legal move passes the turn; carried anywhere else, it does not', () => {
    set(START_FEN); ctx.settings.study.tool = 'P';
    Study.move(squareAt('g1'), squareAt('f3'));
    assert.equal(cur().fen(), 'rnbqkbnr/pppppppp/8/8/8/5N2/PPPPPPPP/RNBQKB1R b KQkq - 1 1');
    Study.move(squareAt('g8'), squareAt('f6'));
    assert.equal(cur().toPlay, 1);
    Study.move(squareAt('b1'), squareAt('h5'));
    assert.equal(cur().toPlay, 1, 'no such move: the board is being set up');
    set('8/8/8/8/8/8/8/1N6 w - - 0 1');
    Study.move(squareAt('b1'), squareAt('c3'));
    assert.equal(cur().toPlay, 1, 'without kings there is no game yet');
    ctx.settings.study.tool = 'hand';
});

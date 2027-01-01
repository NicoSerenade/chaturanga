// Hints against the computer: H has to work whenever it's pressed. Run: node --test test/*.test.mjs
// The app's own scripts run here, on an empty page, with a made-up engine.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const element = () => ({
    textContent: '', innerHTML: '', value: '', hidden: false, disabled: false, dataset: {}, style: {},
    classList: { add() {}, remove() {}, contains: () => false, toggle() {} },
    addEventListener() {}, querySelector: () => null, querySelectorAll: () => [],
});
const els = {}, listeners = {};
const ctx = vm.createContext({
    console, performance, URL, TextDecoder, clearTimeout, setInterval: () => 0, setImmediate,
    setTimeout: (f, ms) => setTimeout(f, Math.min(ms, 5)).unref(),
    document: { ...element(), body: element(), fonts: { ready: Promise.resolve() }, getElementById: id => (els[id] ||= element()), addEventListener(type, f) { (listeners[type] ||= []).push(f); } },
    location: { hash: '' }, navigator: {}, addEventListener() {}, localStorage: { getItem: () => null, setItem() {} },
    webkit: { messageHandlers: { engine: { postMessage: m => answer(m) } } },
});
ctx.window = ctx;
const run = code => vm.runInContext(code, ctx);
const load = f => vm.runInContext(fs.readFileSync(new URL('../app/' + f, import.meta.url), 'utf8'), ctx, { filename: f });

// Stockfish and Maia, as far as the app asks: the first legal move is always their choice
function answer({ type, to, text = '' }) {
    if (type !== 'send') return;
    const say = line => setImmediate(() => ctx.__engine.receive([to, line]));
    if (text === 'isready') say('readyok');
    if (!text.startsWith('go ')) return;
    const v = run('moveName(cur().legal()[0])');
    say(`info depth 12 seldepth 14 multipv 1 score cp 30 nodes 100 pv ${v}`); say(`bestmove ${v}`);
}

load('rules.js'); load('engine.js');
run(`class BoardView { constructor() { this.layers = {}; this.anim = []; this.hover = -1; } setup() {} draw() {} placed() {} removed() {} slid() {} release() {} }
const pieceImage = () => '';
const Sound = { init() {}, stone() {}, current: () => null };`);
for (const f of ['record.js', 'app.js', 'study.js', 'about.js', 'online.js', 'review.js']) load(f);

const press = (repeat = false) => listeners.keydown.forEach(f => f({ key: 'h', repeat, target: { tagName: 'BODY' }, preventDefault() {}, stopImmediatePropagation() {} }));
const shown = () => run('!!(view.layers.hints && view.layers.hints.length)');
async function until(code) { for (let j = 0; j < 400; j++) { if (run(code)) return; await new Promise(r => setTimeout(r, 5)); } assert.fail('never: ' + code); }
const calm = () => until('isHumanTurn() && analyses[k()] && analyses[k()].depth && !eng.fish.cur');
const play = () => run('humanPlay(moveName(cur().legal()[0]))');

listeners.DOMContentLoaded.forEach(f => f());
await calm();

test('H shows the hints, and again hides them', async () => {
    press(); assert.ok(shown());
    await until('hintPending < 0 && analyses[k()].deep'); assert.ok(shown());
    press(); assert.ok(!shown());
});

test('asked while the computer thinks, the hint comes with the turn', async () => {
    play(); assert.ok(run('botThinking'));
    press(); press(); // impatience doesn't call it off
    await calm(); await until('hintAt === k() && analyses[k()].deep');
    assert.ok(shown());
    play(); await calm(); // it was for that move only
    assert.ok(!shown());
});

test('asked while the computer thinks, a new game forgets it', async () => {
    play(); press(); run('newGame()');
    await calm(); play(); await calm();
    assert.ok(!shown());
});

test('held down, H counts once', async () => {
    press(); for (let j = 0; j < 5; j++) press(true);
    assert.ok(shown());
    await until('hintPending < 0'); press();
});

test('asked before the board has been read, a second press doesn\'t call it off', async () => {
    run('newGame()');
    press(); press();
    await until('hintPending < 0 && analyses[k()] && analyses[k()].deep');
    assert.ok(shown());
});

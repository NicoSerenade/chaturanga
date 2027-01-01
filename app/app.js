// Chaturanga: the board, offline against Maia (which plays like a person of the chosen rating) or Stockfish.
// The online room (online.js), the free board (study.js) and going over a game (review.js) share the board, the panel and the drawing.
'use strict';

const LEVELS = [
    { maia: 1100, temp: 1.7, floor: 0.002, name: 'Newcomer', note: 'Just learned the rules' },
    { maia: 1100, temp: 1.25, floor: 0.005, name: 'Beginner', note: 'Learning, below 1100' },
    { maia: 1100, temp: 0.8, name: '1100', note: 'Beginner' },
    { maia: 1200, temp: 0.75, name: '1200', note: 'Casual player' },
    { maia: 1300, temp: 0.7, name: '1300', note: 'Casual player' },
    { maia: 1400, temp: 0.65, name: '1400', note: 'Casual player' },
    { maia: 1500, temp: 0.6, name: '1500', note: 'Club player' },
    { maia: 1600, temp: 0.55, name: '1600', note: 'Club player' },
    { maia: 1700, temp: 0.5, name: '1700', note: 'Strong club player' },
    { maia: 1800, temp: 0.45, name: '1800', note: 'Strong club player' },
    { maia: 1900, temp: 0.4, name: '1900', note: 'Strong club player' },
    { elo: 2300, name: '2300', note: 'Master' },
    { elo: 2700, name: '2700', note: 'Top grandmaster' },
    { name: 'Stockfish', note: 'Full strength, beyond any human' },
];
// temp: how much Maia varies its moves (stronger players vary less). FLOOR: the least likely move it still plays
const FLOOR = 0.01;
// How long Stockfish thinks, in milliseconds: after each move, for a hint, and for its own moves
const THINK = { look: 700, hint: 2500, move: 1000 };
const LINES = { look: 4, hint: 5 };   // how many moves it compares
const SLIP = 0.05, MISTAKE = 0.10, BLUNDER = 0.15; // winning chances lost; from a mistake on, the board marks the better move
const HINT_RANGE = 0.05; // a hint shows every move within this much of the best one's winning chances
const MAX_HINTS = 4;

const DEFAULTS = {
    human: 'W', odds: 'none', level: 2, panel: true, tab: 'game', // tab: 'game' or 'study'
    aids: { score: true, feedback: true, control: false, best: false, coords: true },
    sound: { stones: true, music: true, nature: true, musicVol: 0.45, natureVol: 0.35 },
    study: { tool: 'P' }, // 'hand' to move by the rules, or a piece to set up: 'P' white, 'p' black
    review: { best: true },
    online: { name: '', odds: 'none', time: { system: 'fischer', main: 10, inc: 5, delay: 5, moves: 40, second: 30 } },
};

const $ = id => document.getElementById(id);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fmt = x => Math.abs(x).toFixed(1).replace(/\.0$/, '');
const pawns = x => `${fmt(x)} pawn${fmt(x) === '1' ? '' : 's'}`;
const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

function loadJSON(key) { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } }
function saveJSON(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch {} }

const saved = loadJSON('shatranj.settings') || {};
const settings = {
    ...DEFAULTS, ...saved,
    aids: { ...DEFAULTS.aids, ...(saved.aids || {}) },
    sound: { ...DEFAULTS.sound, ...(saved.sound || {}) },
    study: { ...DEFAULTS.study, ...(saved.study || {}) },
    review: { ...DEFAULTS.review, ...(saved.review || {}) },
    online: { ...DEFAULTS.online, ...(saved.online || {}), time: { ...DEFAULTS.online.time, ...((saved.online || {}).time || {}) } },
};
settings.level = Math.min(LEVELS.length - 1, Math.max(0, settings.level | 0));
if (settings.tab !== 'study') settings.tab = 'game';
const saveSettings = () => saveJSON('shatranj.settings', settings);

const eng = new Engine();
const view = new BoardView($('board'));

let mode = 'offline';   // 'offline', 'online', 'study' (the free board) or 'review' (going over a game)
let game = null;        // { start: fen, human, moves: [{ c, v }], over }
let positions = [];     // positions[k]: the board after k moves
let analyses = [];      // analyses[k]: Stockfish's view of positions[k]
let epoch = 0;          // bumps whenever the game is replaced or taken back
let botThinking = false;
let hintAt = -1;
let hintPending = -1;
let hintNext = '';      // a hint asked for while the other side thinks: the board it is for (see boardKey)
let flash = null;
let sel = -1;           // the piece picked up with a click
let turned = false;     // the board turned around by hand
let pre = null;         // a move chosen before its turn: { from, to }

const cur = () => positions[positions.length - 1];
const k = () => game.moves.length;
const humanColor = () => colorOf(game.human);
const level = () => LEVELS[settings.level];
const foe = () => (level().maia && (eng.maia.ready || eng.state !== 'ready') ? 'Maia' : 'Stockfish');
const twoPlayers = () => mode === 'offline' && eng.state === 'absent';
const isHumanTurn = () => mode === 'offline' && game && !game.over && !botThinking && (twoPlayers() || cur().toPlay === humanColor());
const engineReady = () => eng.state === 'ready';
const goodGame = g => !!(g && typeof g.start === 'string' && Array.isArray(g.moves) && !new Position(g.start).problem());

// ---------- the game record ----------
function rebuild() {
    positions = [new Position(game.start)];
    for (const m of game.moves) {
        const r = cur().play(m.v);
        if (!r.pos || colorOf(m.c) !== cur().toPlay) { game.moves = game.moves.slice(0, positions.length - 1); break; }
        positions.push(r.pos);
    }
    sel = -1; pre = null;
}

const saveGame = () => { if (mode === 'offline') saveJSON('shatranj.game', game); };
const setupView = () => view.setup(settings.aids.coords, (viewerColor() === 'B') !== turned);

// Shows a move on the board: a slide, what it took, and its sound. Dropped by hand, the piece is already there.
let dropped = false;
function showMove(r, before) {
    if (!dropped) view.slid(r.move.from, r.move.to);
    dropped = false;
    if (r.rook) view.slid(r.rook.from, r.rook.to);
    if (r.taken) view.removed(r.taken.at, before.grid[r.taken.at]);
    Sound.stone(!!r.taken);
}

function commit(v, r) {
    const before = cur();
    game.moves.push({ c: letterOf(before.toPlay), v });
    positions.push(r.pos);
    hintAt = -1;
    showMove(r, before);
    saveGame();
}

// ---------- talking to the engines ----------
// They look at the game on the board, or at another one (rec: { start, moves, positions }) when going over it
function uciPosition(at = k(), rec) {
    if (!rec && mode === 'study') return `position fen ${positions[at].fen()}`;
    const g = rec || game, moves = g.moves.slice(0, at).map(m => m.v).join(' ');
    return `position fen ${g.start}${moves ? ` moves ${moves}` : ''}`;
}

// A finished game needs no engine
function endLook(at, rec) {
    if (rec && at < rec.moves.length) return null; // people may play on after a draw they could have had
    const all = rec ? rec.positions : positions, end = verdict(!rec && mode === 'study' ? [all[at]] : all.slice(0, at + 1));
    if (!end) return null;
    const win = end.winner ? (end.winner === 'W' ? 1 : 0) : 0.5;
    return { moves: [], cp: end.winner ? null : 0, mate: end.winner ? 0 : null, win, depth: 0, deep: true, end: true };
}

// One look at a position with Stockfish at full strength, whatever the opponent's level
function look(at, ms = THINK.look, lines = LINES.look, fresh = null, rec = null) {
    const end = endLook(at, rec);
    if (end) return Promise.resolve(end);
    const side = (rec ? rec.positions : positions)[at].toPlay;
    return eng.fish.search({ opts: { UCI_LimitStrength: 'false', MultiPV: lines }, position: uciPosition(at, rec), go: `go movetime ${ms}`, deep: ms > THINK.look, fresh })
        .then(r => readLook(r, side));
}
const deepAnalyze = at => look(at, THINK.hint, LINES.hint).then(a => { a.deep = true; return a; });

async function analyze(my, at = k()) {
    if (!engineReady() || (analyses[at] && analyses[at].depth)) return;
    try {
        const a = await look(at, THINK.look, LINES.look, () => my === epoch);
        if (my !== epoch) return; // positions[at] stays the same until an undo or a new game
        if (!(analyses[at] && analyses[at].deep)) analyses[at] = a;
        render();
    } catch (e) { engineError(e); }
}

// The opponent's move. Maia is asked what a person of this rating would play; Stockfish plays the top levels.
async function chooseMove(L, position) {
    if (L.maia && eng.maia.ready) {
        const r = await eng.maia.search({ opts: { WeightsFile: `maia-${L.maia}.pb.gz` }, position, go: 'go nodes 1' });
        const v = chooseHabit(readHabits(r, cur()), L.temp, L.floor || FLOOR);
        if (v) return v;
    }
    const elo = L.elo || (L.maia ? Math.max(1320, L.maia) : 0);
    const opts = { MultiPV: 1, UCI_LimitStrength: elo ? 'true' : 'false', ...(elo ? { UCI_Elo: elo } : {}) };
    return (await eng.fish.search({ opts, position, go: `go movetime ${THINK.move}` })).best;
}

async function botMove(my) {
    botThinking = true; render();
    const t0 = performance.now();
    analyze(my); // what the player just did is judged meanwhile
    let v;
    try { v = await chooseMove(level(), uciPosition()); }
    catch (e) { if (my === epoch) botThinking = false; engineError(e); return; }
    if (my !== epoch) return;
    await sleep(Math.max(0, 650 - (performance.now() - t0)));
    if (my !== epoch) return;
    botThinking = false;
    const r = v ? cur().play(v) : {};
    if (!r.pos) { render(); console.warn('unexpected move', v); return; }
    commit(v, r);
    if (!checkEnd()) render();
    analyze(my);
    hintNow();
    playPremove();
}

function checkEnd() {
    const end = verdict(positions);
    if (!end) return false;
    analyses[k()] = endLook(k());
    finish({ winner: end.winner, result: end.result, why: end.why });
    return true;
}

// Picks up the game where it was left
function proceed(my) {
    if (my !== epoch || mode !== 'offline' || !game || game.over || !engineReady()) { render(); return; }
    if (cur().toPlay !== humanColor()) { if (!botThinking) botMove(my); }
    else { if (k()) analyze(my, k() - 1); analyze(my); }
}

function engineError(e) {
    if (e && /stale|restart/.test(e.message)) return;
    if (eng.state === 'failed') render(); else console.warn(e);
}

eng.onState = s => {
    if (s === 'failed') { botThinking = false; hintPending = -1; }
    if (s === 'ready' && game) {
        if (mode === 'offline') proceed(epoch);
        else if (mode === 'study') Study.lookSoon();
        else if (mode === 'review') Review.work();
        else Online.engineReady();
    }
    render();
};

// ---------- moves ----------
const teaching = () => mode === 'online' && Online.teacher && Online.started() && !game.over;

// While the other side thinks, a player can already choose the next move
const premoving = () => !!game && !game.over && (mode === 'online' ? Online.waiting() : mode === 'offline' && !twoPlayers() && cur().toPlay !== humanColor());

function premove(from, to) {
    pre = premoveSquares(cur(), from).includes(to) ? { from, to } : null;
    render();
}

// The turn has come: the chosen move is played, if the rules still allow it. After a breath, so the other side's move is seen.
function playPremove() {
    const p = pre;
    if (!p || premoving()) return;
    setTimeout(() => {
        if (pre !== p) return;
        pre = null;
        const m = (mode === 'online' ? Online.myTurn() : isHumanTurn()) && cur().legal().find(x => x.from === p.from && x.to === p.to && (!x.promo || x.promo === QUEEN));
        if (!m) { render(); return; }
        sel = -1; view.release();
        if (mode === 'online') Online.move(moveName(m)); else humanPlay(moveName(m));
    }, 200);
}

function letGo() { sel = -1; pre = null; render(); }

function canGrab(i) { // whose pieces the hand can lift now
    if (!game || !cur().grid[i]) return false;
    if (mode === 'study') return Study.canGrab(i);
    if (premoving()) return cur().grid[i] * colorOf(viewerColor()) > 0;
    if (mode === 'online') return teaching() || (Online.myTurn() && cur().grid[i] * colorOf(Online.myColor) > 0);
    return isHumanTurn() && cur().grid[i] * cur().toPlay > 0;
}

function boardClick(i) {
    if (!game) return;
    pre = null; // touching the board again calls off the move that was waiting
    if (mode === 'study' && !Study.hand) { Study.click(i); return; }
    if (sel >= 0 && sel !== i) {
        const own = !teaching() && canGrab(i) && cur().grid[i] * cur().grid[sel] > 0;
        if (!own) { const from = sel; sel = -1; moveFromTo(from, i); return; }
    }
    if (teaching() && (sel === i || (sel < 0 && !cur().grid[i]))) { sel = -1; Online.teach(squareName(i)); render(); return; }
    sel = sel !== i && canGrab(i) ? i : -1;
    render();
}
function boardDrop(from, to) {
    sel = -1;
    if (from === to || (to < 0 && mode !== 'study')) { render(); return; }
    dropped = true;
    moveFromTo(from, to);
    dropped = false;
}

function moveFromTo(from, to) {
    if (mode === 'study') { Study.move(from, to); return; }
    if (teaching()) { Online.teach(squareName(from) + squareName(to)); render(); return; }
    if (premoving()) { premove(from, to); return; }
    withPromotion(cur(), from, to, v => { if (mode === 'online') Online.move(v); else humanPlay(v); });
}

// Asks which piece a pawn becomes, when it reaches the last rank
function withPromotion(pos, from, to, go) {
    const v = squareName(from) + squareName(to);
    if (!pos.legal().some(m => m.from === from && m.to === to && m.promo)) { go(v); return; }
    const box = $('promo'), color = Math.sign(pos.grid[from]), at = epoch, n = k();
    box.innerHTML = [QUEEN, ROOK, BISHOP, KNIGHT].map(t => `<button type="button" data-t="${PIECE_LETTERS[t].toLowerCase()}" aria-label="${['', '', 'Knight', 'Bishop', 'Rook', 'Queen'][t]}"><img src="${pieceImage(t, color, 144)}" alt=""></button>`).join('');
    box.hidden = false;
    box.onclick = e => { const b = e.target.closest('button'); box.hidden = true; if (b && at === epoch && n === k()) go(v + b.dataset.t); else render(); };
    render();
}

function humanPlay(v) {
    if (!isHumanTurn()) return;
    const r = cur().play(v);
    if (r.error) { illegal(r.error); return; }
    eng.fish.cutDeep();
    commit(v, r);
    if (checkEnd()) return;
    render();
    if (twoPlayers() || !engineReady()) return;
    botMove(epoch);
}

function illegal(why) { say(why === 'check' ? (cur().inCheck() ? 'Your king is in check: answer that first.' : 'That would leave your king in check.') : ''); }

// Offering a draw: the computer takes it when it isn't better, once the game is well under way
const takesDraw = (a, asker) => k() >= 30 && (asker === 'W' ? 1 - a.win : a.win) <= 0.54;
function draw() {
    if (mode === 'online') { Online.draw(); return; }
    if (mode === 'study') { Study.fresh(); return; }
    if (!isHumanTurn() || twoPlayers()) return;
    const a = analyses[k()];
    if (!a || a.win == null) { say('One moment: the position is still being read.'); return; }
    if (takesDraw(a, game.human)) finish({ winner: null, result: 'A draw', why: `Agreed: ${foe()} accepts.` });
    else say(`${foe()} would rather play on.`);
}

function resign() {
    if (mode === 'online') { Online.resign(); return; }
    if (mode !== 'offline' || !game || game.over) return;
    epoch++; // whatever the opponent was about to play no longer counts
    const winner = game.human === 'B' ? 'W' : 'B';
    finish({ winner, result: `${sideName(winner)} wins`, why: 'By resignation.', resigned: true });
}

function finish(over) {
    game.over = over;
    botThinking = false;
    saveGame();
    showOver(over.result, overDetail(over));
    render();
}
const overDetail = o => (mode === 'offline' && !twoPlayers() && o.winner === game.human ? `${o.why} You win.` : o.why || '');

function showOver(result, detail) {
    $('overResult').textContent = result;
    $('overDetail').textContent = detail || '';
    $('over').hidden = false;
}

function undo() {
    if (mode === 'online') { Online.undo(); return; }
    if (mode === 'study') { Study.undo(); return; }
    if (mode === 'review') { Review.step(-1); return; }
    if (!game || botThinking) return;
    if (game.over && !verdict(positions)) { epoch++; game.over = null; $('over').hidden = true; saveGame(); render(); proceed(epoch); return; } // resigned or agreed: play on
    const hc = twoPlayers() ? null : game.human;
    let m = game.moves.length - 1;
    while (m >= 0 && hc && game.moves[m].c !== hc) m--;
    if (m < 0) return;
    epoch++;
    eng.fish.cutDeep();
    game.over = null; $('over').hidden = true; pre = null;
    game.moves.splice(m); positions.splice(m + 1); analyses.length = Math.min(analyses.length, m + 1);
    hintAt = -1; hintPending = -1; sel = -1; view.anim = [];
    saveGame(); render();
    proceed(epoch);
}

function newGame() {
    if (mode !== 'offline') return;
    epoch++;
    eng.fish.cutDeep();
    game = { start: startFEN(settings.odds), odds: settings.odds, human: settings.human, moves: [], over: null };
    analyses = []; hintAt = -1; hintPending = -1; botThinking = false; turned = false; view.anim = [];
    $('over').hidden = true;
    rebuild(); saveGame(); setupView();
    render();
    proceed(epoch);
}

// Back from the online room to the game on this Mac
function backToOffline() {
    mode = 'offline';
    epoch++;
    hintAt = -1; hintPending = -1; botThinking = false; turned = false; view.anim = [];
    $('over').hidden = true;
    const g = loadJSON('shatranj.game');
    if (goodGame(g)) { game = g; analyses = []; rebuild(); setupView(); render(); proceed(epoch); }
    else newGame();
}

function turnBoard() { turned = !turned; setupView(); render(); }

// ---------- hints ----------
// In a room, Stockfish helps the teachers and whoever plays against the computer. Two people, and anyone still choosing, get nothing from it.
const onlinePlayer = () => mode === 'online' && !Online.help;
function hintVisible() {
    if (mode === 'review') return settings.review.best && Review.at < Review.length;
    if (!game || game.over) return false;
    if (mode === 'offline') return isHumanTurn() && !twoPlayers();
    if (mode === 'study') return Study.askable();
    return Online.started() && Online.help && (Online.teacher || Online.myTurn());
}

// Asked for while the computer thinks, the hint comes as soon as the turn does
const boardKey = at => `${epoch}.${at}`;
const nextTurn = () => k() + (letterOf(cur().toPlay) === viewerColor() ? 2 : 1); // my own move may still be on its way to the room
function hintLater() {
    const against = mode === 'offline' ? !twoPlayers() : mode === 'online' && Online.started() && Online.help && !Online.teacher;
    if (!against || !game || game.over) return;
    hintNext = boardKey(nextTurn());
    render();
}
function hintNow() {
    if (hintNext !== boardKey(k()) || !hintVisible()) return;
    hintNext = '';
    if (hintAt !== k()) hint();
}

function hint() {
    if (mode === 'review') { Review.toggleBest(); return; }
    if (!hintVisible()) { hintLater(); return; }
    const at = k();
    if (hintAt === at && hintPending === at && !view.layers.hints) { // still on its way: asking again doesn't call it off
        if (mode === 'online') Online.requestHint(at);
        return;
    }
    hintAt = hintAt === at ? -1 : at;
    sel = -1;
    render();
    if (hintAt === at && !(analyses[at] && analyses[at].deep)) {
        if (mode === 'online') { Online.requestHint(at); return; }
        if (!engineReady()) return;
        const my = epoch;
        hintPending = at; render();
        deepAnalyze(at).then(a => { if (my === epoch) analyses[at] = a; }).catch(engineError)
            .finally(() => { if (hintPending === at) hintPending = -1; render(); if (mode === 'study') Study.lookSoon(); });
    }
}

// What a position is worth for one side: +1.2, −0.4, or #3 when there is a mate in three
function worthText(m, side) {
    if (m.mate != null) return `${m.mate * side < 0 ? '−' : ''}#${Math.abs(m.mate)}`;
    const x = m.cp * side;
    return Math.abs(x) < 0.05 ? '0.0' : `${x > 0 ? '+' : '−'}${Math.abs(x).toFixed(Math.abs(x) >= 10 ? 0 : 1)}`;
}
// What a move gives up against the best one: it is the other side's turn after either of them, so the two can be compared.
// What the whole position is worth is another matter ("Who's ahead"): being three pawns up doesn't make every move worth three.
function changeText(m, top, side) {
    if (m.mate != null || top.mate != null) return worthText(m, side);
    const x = (top.cp - m.cp) * side;
    return x < 0.05 ? '=' : `−${x.toFixed(x >= 10 ? 0 : 1)}`;
}
// The moves that matter now: the best one, and what each of the others gives up against it
function hintMoves(a, pos) {
    if (!a.moves.length) return [];
    const s = pos.toPlay, top = a.moves[0], mates = m => m.mate != null && m.mate * s > 0;
    return a.moves
        .filter((m, j) => j === 0 || (s * (top.win - m.win) <= HINT_RANGE && !(mates(top) && !mates(m))))
        .slice(0, MAX_HINTS)
        .map((m, j) => ({ ...readMove(m.v), v: m.v, best: j === 0, text: j === 0 && m.mate == null ? 'best' : changeText(m, top, s) }))
        .filter(h => pos.play(h.v).pos);
}

// ---------- feedback: how much the last move of a colour cost ----------
function feedbackFor(color) {
    const m = game.moves;
    let j = m.length - 1;
    if (color) while (j >= 0 && m[j].c !== color) j--;
    if (j < 0 || j < m.length - 2 || !m[j].c) return null;
    return moveCost(j, m, positions, analyses);
}
// Compares the position before move j, with the best answer, and after it
function moveCost(j, m, boards, looks) {
    const before = looks[j], after = looks[j + 1];
    if (!before || !after || !before.moves.length) return null;
    const s = colorOf(m[j].c), best = before.moves[0];
    return { drop: Math.max(0, s * (before.win - after.win)), cost: before.cp != null && after.cp != null ? Math.max(0, s * (before.cp - after.cp)) : null,
        before, after, boards, side: s, best: best.v, played: m[j].v, color: m[j].c, at: j };
}

function viewerColor() { // whose moves get feedback and whose lead is "yours"
    if (mode === 'online') return Online.myColor;
    if (mode === 'study') return null;
    if (mode === 'review') return game.human;
    return twoPlayers() ? null : game.human;
}

function feedbackHTML(f) {
    if (!f) return '';
    const pos = f.boards[f.at], next = f.boards[f.at + 1], who = viewerColor() && f.color === viewerColor() ? 'Your' : `${sideName(f.color)}'s`;
    const mv = `<strong>${esc(pos.san(f.played))}</strong>`, better = f.best !== f.played ? ` Better was <strong>${esc(pos.san(f.best))}</strong>.` : '';
    if (next.legal().length === 0 && next.inCheck()) return ['good', `${who} ${mv} gives mate.`];
    if (f.best === f.played) return ['good', `${who} ${mv} was Stockfish's first choice.`];
    if (mode === 'review' && f.drop < SLIP) { // the chances hardly change, but the move still says something
        if (f.after.mate != null && f.after.mate * f.side < 0 && f.before.mate == null) return ['bad', `${who} ${mv} allows mate in ${Math.max(1, Math.abs(f.after.mate))}.${better}`];
        if (f.cost >= 1) return ['', `${who} ${mv}: −${pawns(f.cost)}, though it changes little by now.${better}`];
    }
    if (f.drop < SLIP) return ['good', `${who} ${mv}: a good move${mode === 'review' && f.cost >= 0.05 ? `, −${pawns(f.cost)}` : ''}.`];
    const allowed = f.after.mate != null && f.after.mate * f.side < 0, missed = f.before.mate != null && f.before.mate * f.side > 0;
    const cost = allowed ? `, it allows mate in ${Math.max(1, Math.abs(f.after.mate))}` : missed ? `, it misses mate in ${Math.abs(f.before.mate)}` : f.cost != null ? `, −${pawns(f.cost)}` : '';
    if (f.drop < MISTAKE) return ['', `${who} ${mv}: a small slip${cost}.${better}`];
    return ['bad', `${who} ${mv}: a ${f.drop < BLUNDER ? '' : 'big '}mistake${cost}.${better}`];
}

// ---------- control: who holds each square (counted by the rules, not by an engine) ----------
function controlOf(pos) {
    const held = new Array(64).fill(0), loose = new Set();
    for (let i = 0; i < 64; i++) {
        const w = pos.attackers(i, WHITE).length, b = pos.attackers(i, BLACK).length, p = pos.grid[i];
        held[i] = w - b;
        if (p && Math.abs(p) !== KING && (p > 0 ? b && !w : w && !b)) loose.add(i);
    }
    return { held, loose };
}

// ---------- drawing the page ----------
function say(text) {
    flash = text ? { text, until: performance.now() + 2600 } : null;
    render();
    if (text) setTimeout(render, 2700);
}

function latestAnalysis() {
    for (let j = k(); j >= Math.max(0, k() - (mode === 'study' || mode === 'review' ? 0 : 1)); j--) if (analyses[j]) return analyses[j];
    return null;
}

function statusText() {
    if (flash && performance.now() < flash.until) return [flash.text, true];
    if (!$('promo').hidden) return ['Choose what the pawn becomes', true];
    if (mode === 'online') return Online.statusText();
    if (eng.state === 'loading') return ['Setting out the pieces…', true];
    if (eng.state === 'failed') {
        return /missing/.test(eng.failDetail || '')
            ? ['Stockfish is not installed. In Terminal: brew install stockfish', true]
            : ['Stockfish stopped. Press R to wake it up.', true];
    }
    if (!game) return ['', false];
    if (mode === 'study') return Study.statusText();
    if (mode === 'review') return Review.statusText();
    if (game.over) return [`${game.over.result}. ${overDetail(game.over)}`, true];
    const check = cur().inCheck() ? 'Check. ' : '';
    if (twoPlayers()) return [`${check}${sideName(cur().toPlay)} to play · two players, one board`, false];
    if (botThinking) return [`${check}${foe()} is thinking…`, false];
    return [`${check}Your move`, false];
}

function capsHTML(pos) {
    const value = { 1: 1, 2: 3, 3: 3, 4: 5, 5: 9, 6: 0 };
    let lead = 0;
    pos.grid.forEach(p => { if (p) lead += Math.sign(p) * value[Math.abs(p)]; });
    return [WHITE, BLACK].map(c => {
        const men = [...pos.caps[c]].sort((a, b) => a - b).map(t => `<img src="${pieceImage(t, -c)}" alt="">`).join('');
        return `<span class="taken"><i class="chip ${c === WHITE ? 'w' : 'b'}"></i><span class="men">${men || '<em>nothing taken</em>'}</span>${lead * c > 0 ? `<b>+${lead * c}</b>` : ''}</span>`;
    }).join('');
}

let capsKey = '';
function render() {
    const cls = document.body.classList;
    cls.toggle('panel-open', settings.panel);
    cls.toggle('online', mode === 'online');
    cls.toggle('study', mode === 'study');
    cls.toggle('review', mode === 'review');
    cls.toggle('guest', !eng.native);
    cls.toggle('teacher', mode === 'online' && Online.teacher);
    cls.toggle('online-player', onlinePlayer());
    cls.toggle('with-computer', mode === 'online' && Online.isHost && !!Online.ai);
    document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === settings.tab));
    renderSoundPanel();
    if (mode === 'online') Online.renderPanel();
    Online.renderForm();
    if (!game) {
        const [st, loud] = statusText();
        $('status').textContent = st; $('status').classList.toggle('loud', loud);
        return;
    }
    const free = mode === 'study', again = mode === 'review', helped = !onlinePlayer();
    const a = helped ? latestAnalysis() : null, pos = cur(), aids = settings.aids, at = k();

    // board
    if (sel >= 0 && !canGrab(sel)) sel = -1;
    if (view.drag && !canGrab(view.drag.from)) view.release(); // taken while it was in the hand
    if (pre && (game.over || !viewerColor() || pos.grid[pre.from] * colorOf(viewerColor()) <= 0)) pre = null;
    const hintsOn = hintVisible() && (aids.best || again || hintAt === at) && analyses[at];
    const hints = hintsOn ? Review.withPlayed(hintMoves(analyses[at], pos)) : null;
    // going over a game, the words are about the move played from here, which the board shows among the best ones
    const fb = again ? (aids.feedback ? Review.cost() : null) : aids.feedback && helped && !twoPlayers() ? feedbackFor(free ? null : viewerColor() || Online.student) : null;
    const mark = fb && fb.drop >= MISTAKE && fb.best !== fb.played && at - fb.at <= 2;
    const control = aids.control && helped ? controlOf(pos) : null;
    const held = view.drag && view.drag.moved ? view.drag.from : sel;
    view.pos = pos;
    view.layers = {
        last: free ? Study.lastMove() : at ? readMove(game.moves[at - 1].v) : null,
        pre,
        sel: held,
        targets: held >= 0 && !teaching() ? targetsOf(held) : null,
        check: pos.inCheck() ? pos.king(pos.toPlay) : -1,
        hints,
        better: mark && !hints ? readMove(fb.best) : null,
        teach: free ? null : Online.teachMarks(),
        control: control && control.held,
        loose: control && control.loose,
        ghost: free ? Study.ghost() : 0,
    };
    view.draw();
    $('board').classList.toggle('grab', view.hover >= 0 && canGrab(view.hover));

    // status line
    const [st, loud] = statusText();
    const status = $('status');
    status.textContent = st;
    status.classList.toggle('loud', loud);
    $('thinking').classList.toggle('on', botThinking || eng.state === 'loading' || hintPending >= 0 || (mode === 'online' && Online.computerTurn()));

    // panel: now
    const turnChip = c => `<span class="chip ${c === 'B' || c === BLACK ? 'b' : 'w'}"></span>`;
    let turn;
    if (game.over) turn = `${game.over.winner ? turnChip(game.over.winner) : ''}${esc(game.over.result)}`;
    else if (mode === 'online') turn = `${turnChip(pos.toPlay)}${Online.turnText()}`;
    else if (free) turn = `${turnChip(pos.toPlay)}${sideName(pos.toPlay)} next`;
    else if (again) turn = `${turnChip(pos.toPlay)}${viewerColor() && pos.toPlay === humanColor() ? 'Your move' : `${sideName(pos.toPlay)} to play`}`;
    else if (botThinking) turn = `${turnChip(game.human === 'B' ? 'W' : 'B')}${foe()} is thinking`;
    else if (twoPlayers()) turn = `${turnChip(pos.toPlay)}${sideName(pos.toPlay)} to play`;
    else turn = `${turnChip(game.human)}Your move`;
    const men = pos.grid.reduce((n, p) => n + (p ? 1 : 0), 0);
    $('turn').innerHTML = `${turn}<span class="movenum">${free ? `${men} piece${men === 1 ? '' : 's'}` : `Move ${pos.full}`}</span>`;
    const caps = free ? '' : pos.fen() + pos.caps[WHITE] + '|' + pos.caps[BLACK];
    if (caps !== capsKey) { capsKey = caps; $('caps').innerHTML = free ? '' : capsHTML(pos); }

    const leadOK = aids.score && a && a.win != null && !twoPlayers();
    $('leadBox').hidden = !leadOK;
    if (leadOK) {
        $('barFill').style.width = ((1 - a.win) * 100).toFixed(1) + '%'; // the bar follows the winning chances: Black's share is the dark part
        $('leadText').textContent = leadText(a, viewerColor());
    }
    const f = feedbackHTML(fb);
    $('feedback').className = 'feedback ' + (f ? f[0] : '');
    $('feedback').innerHTML = f ? f[1] : '';

    Review.renderPanel();
    $('reviewBtn').hidden = !Review.ready();

    // panel: buttons
    const giveUp = $('resignBtn'), drawBtn = $('drawBtn');
    if (mode !== 'online' && !giveUp.classList.contains('armed')) giveUp.textContent = free ? 'Clear' : 'Resign';
    if (mode !== 'online') { drawBtn.textContent = free ? 'Set out' : 'Draw'; drawBtn.title = free ? 'Every piece on its starting square' : 'Offer a draw'; $('undoBtn').textContent = 'Undo'; }
    if (mode === 'online') Online.renderButtons();
    else if (free) { $('hintBtn').disabled = !engineReady() || !hintVisible(); Study.renderPanel(); }
    else {
        $('hintBtn').disabled = !hintVisible() || !engineReady();
        $('undoBtn').disabled = botThinking || (!game.over && !game.moves.some(m => twoPlayers() || m.c === game.human));
        drawBtn.disabled = !isHumanTurn() || twoPlayers() || !engineReady();
        giveUp.disabled = !!game.over || twoPlayers();
    }
    $('hintBtn').classList.toggle('on', hintAt === at && !aids.best);
    $('hintBtn').textContent = hintPending === at || hintNext === boardKey(nextTurn()) ? 'Hint…' : 'Hint';

    // panel: settings
    const L = level();
    $('level').max = LEVELS.length - 1;
    $('level').value = settings.level;
    $('levelName').textContent = L.name;
    $('levelNote').textContent = L.note;
    $('foeNote').textContent = L.maia ? (eng.state === 'ready' && !eng.maia.ready ? 'Maia isn\'t available, so Stockfish plays at reduced strength.' : 'Maia: plays like a person, learned from millions of games.') : L.elo ? 'Stockfish, holding back.' : 'The strongest chess engine there is.';
    document.querySelectorAll('[data-aid]').forEach(el => { el.checked = !!aids[el.dataset.aid]; });
    document.querySelectorAll('#humanSeg button').forEach(b => b.classList.toggle('on', b.dataset.v === settings.human));
    $('odds').value = settings.odds;
    $('oddsNote').textContent = oddsNote(settings.odds);
}

function leadText(a, vc) {
    const them = mode === 'review' && vc ? sideName(-colorOf(vc)) : mode === 'online' ? Online.aiName || 'Your opponent' : foe();
    if (a.end) return a.mate != null ? 'Checkmate' : 'A draw';
    if (a.mate != null) return `${vc ? (a.mate * colorOf(vc) > 0 ? 'You have' : `${them} has`) : `${a.mate > 0 ? 'White' : 'Black'} has`} mate in ${Math.abs(a.mate)}`;
    if (Math.abs(a.cp) < 0.3) return 'An even game';
    if (!vc) return `${a.cp > 0 ? 'White' : 'Black'} leads by ${pawns(a.cp)}`;
    return a.cp * colorOf(vc) > 0 ? `You lead by ${pawns(a.cp)}` : `${them} leads by ${pawns(a.cp)}`;
}

function targetsOf(from) {
    if (premoving()) return premoveSquares(cur(), from).map(i => ({ i, takes: false }));
    const p = mode === 'study' ? Study.forPiece(from) : cur(), seen = new Set();
    if (!p) return null;
    return p.legal().filter(m => m.from === from && !seen.has(m.to) && seen.add(m.to)).map(m => ({ i: m.to, takes: !!p.grid[m.to] || (Math.abs(p.grid[from]) === PAWN && m.to === p.ep) }));
}

const oddsNote = o => (ODDS[o] ? `White starts without the ${o} on ${ODDS[o]}.` : 'White plays first, with every piece.');

// ---------- sound panel ----------
function renderSoundPanel() {
    const S = settings.sound;
    document.querySelectorAll('[data-sound]').forEach(el => { el.checked = !!S[el.dataset.sound]; });
    $('musicVol').value = Math.round(S.musicVol * 100);
    $('natureVol').value = Math.round(S.natureVol * 100);
    $('musicVol').disabled = !S.music; $('natureVol').disabled = !S.nature;
    const t = Sound.current();
    $('nowPlaying').innerHTML = S.music && t ? `<span class="deva">${esc(t.deva)}</span> ${esc(t.title)}` : '';
    $('nextTrack').disabled = !S.music;
}

function soundChanged() { saveSettings(); renderSoundPanel(); }

// ---------- controls ----------
function disarm(btn) {
    if (!btn.classList.contains('armed')) return;
    btn.classList.remove('armed'); btn.textContent = btn.dataset.label; clearTimeout(btn._t);
}
function arm(btn, label, action) {
    if (btn.classList.contains('armed')) { disarm(btn); action(); return; }
    btn.dataset.label = btn.textContent;
    btn.classList.add('armed'); btn.textContent = label;
    btn._t = setTimeout(() => disarm(btn), 2600);
}

view.canGrab = canGrab;
view.onPlay = boardClick;
view.onGrab = i => { sel = i; pre = null; render(); };
view.onCancel = letGo;
view.onDrop = boardDrop;
$('hintBtn').onclick = hint;
$('undoBtn').onclick = undo;
$('drawBtn').onclick = draw;
$('resignBtn').onclick = e => { if (mode === 'study') Study.clear(); else if (mode === 'online' && Online.teacher) Online.clearTeach(); else arm(e.currentTarget, 'Sure?', resign); };
$('newBtn').onclick = e => {
    const playing = game && game.moves.length && !game.over;
    playing ? arm(e.currentTarget, 'This ends the game. Again?', newGame) : newGame();
};
$('overNew').onclick = () => { if (mode === 'online') Online.rematch(); else newGame(); };
$('overLook').onclick = () => { $('over').hidden = true; };
$('panelToggle').onclick = () => togglePanel();
$('turnBoard').onclick = turnBoard;
document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => {
    if (mode === 'online') return;
    openTab(b.dataset.tab);
});

function openTab(tab) {
    settings.tab = tab; saveSettings();
    if (tab === 'study') Study.open(); else Study.close();
    render();
}

$('level').oninput = e => { settings.level = +e.target.value; saveSettings(); render(); if (mode === 'online') Online.levelChanged(); };
document.querySelectorAll('[data-aid]').forEach(el => el.onchange = () => {
    settings.aids[el.dataset.aid] = el.checked; saveSettings();
    if (el.dataset.aid === 'coords' && game) setupView();
    render();
    if (mode === 'study') Study.lookSoon();
});
$('humanSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { settings.human = b.dataset.v; saveSettings(); render(); } });
$('odds').onchange = e => { settings.odds = e.target.value; saveSettings(); render(); };
document.querySelectorAll('[data-sound]').forEach(el => el.onchange = () => { settings.sound[el.dataset.sound] = el.checked; Sound.set(el.dataset.sound, el.checked); soundChanged(); });
$('musicVol').oninput = e => { settings.sound.musicVol = e.target.value / 100; Sound.set('musicVol', settings.sound.musicVol); saveSettings(); };
$('natureVol').oninput = e => { settings.sound.natureVol = e.target.value / 100; Sound.set('natureVol', settings.sound.natureVol); saveSettings(); };
$('nextTrack').onclick = () => Sound.next();

function togglePanel(open = !settings.panel) { settings.panel = open; saveSettings(); render(); }

function toggleAllSound() {
    const S = settings.sound, on = S.music || S.nature;
    if (on) { settings._soundWas = { music: S.music, nature: S.nature }; S.music = false; S.nature = false; }
    else { const w = settings._soundWas || { music: true, nature: true }; S.music = w.music; S.nature = w.nature; }
    Sound.set('music', S.music); Sound.set('nature', S.nature); soundChanged();
    say(on ? 'Music and nature off (M to bring them back)' : 'Music and nature on');
}

document.addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== 'range' && e.target.type !== 'checkbox') return;
    const key = e.key.toLowerCase();
    if (key === 's' || key === 'escape') {
        if (key === 'escape' && !$('promo').hidden) { $('promo').hidden = true; render(); }
        else if (key === 'escape' && !$('over').hidden) $('over').hidden = true;
        else if (key === 'escape' && (sel >= 0 || pre)) letGo();
        else togglePanel();
    }
    else if (key === 'h') { if (!e.repeat) hint(); } // held down, it would turn on and off
    else if (key === 'u') undo();
    else if (key === 'f') turnBoard();
    else if (key === 't' && !onlinePlayer()) { settings.aids.control = !settings.aids.control; saveSettings(); render(); }
    else if (key === 'm') toggleAllSound();
    else if (key === 'n' && settings.sound.music) Sound.next();
    else if (mode === 'study' && key === 'a') Study.setTool('hand');
    else if (mode === 'study' && (key === 'w' || key === 'b')) Study.setNext(key);
    else if (key === 'r' && eng.state === 'failed') eng.start().catch(() => {});
    else return;
    e.preventDefault();
});

// Called from the Mac menu bar
window.app = {
    command(name) {
        if (name === 'undo') undo();
        else if (name === 'settings') togglePanel();
        else if (name === 'hint') hint();
        else if (name === 'draw') { if (mode !== 'study') draw(); }
        else if (name === 'back') Review.step(-1);
        else if (name === 'forward') Review.step(1);
        else if (name === 'turn') turnBoard();
        else if (name === 'new') {
            Review.close();
            if (mode === 'online') return;
            openTab('game');
            togglePanel(true);
            const ng = $('newgame'); ng.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            ng.classList.remove('flash'); void ng.offsetWidth; ng.classList.add('flash');
        }
    },
    openFile(name, base64) { Review.openFile(name, Uint8Array.from(atob(base64), c => c.charCodeAt(0))); },
};

// ---------- start: runs once every script has loaded (online.js comes after this file) ----------
document.addEventListener('DOMContentLoaded', () => {
    Sound.init(window.__quiet ? { ...settings.sound, stones: false, music: false, nature: false } : settings.sound, renderSoundPanel);
    document.fonts.ready.then(() => { view.static = null; view.draw(); });

    if (eng.native) {
        game = loadJSON('shatranj.game');
        if (goodGame(game)) {
            rebuild(); setupView();
            if (game.over) showOver(game.over.result, overDetail(game.over));
            render();
        } else newGame();
        if (settings.tab === 'study') Study.open();
        eng.start().catch(() => {});
    } else Online.startGuest();
});

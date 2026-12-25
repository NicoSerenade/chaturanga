// Talks to the two chess engines through the Mac app (window.webkit.messageHandlers.engine).
// Stockfish judges every position, gives the hints and plays the top levels. Maia, a network trained on
// millions of games between people, plays like a person of a given rating; it runs inside Leela (lc0).
// Both speak UCI: one search at a time, and each answer ends with "bestmove".
'use strict';

class Channel {
    constructor(name, post) {
        this.name = name; this.post = post;
        this.queue = []; this.cur = null; this.ready = false; this.waiting = null;
    }

    send(text) { this.post({ type: 'send', to: this.name, text }); }

    start(options) {
        this.fail('restart');
        this.post({ type: 'start', to: this.name });
        this.send('uci');
        for (const [k, v] of Object.entries(options)) this.send(`setoption name ${k} value ${v}`);
        this.send('ucinewgame'); this.send('isready');
        return new Promise((resolve, reject) => { this.waiting = { resolve, reject }; });
    }

    // job: { opts, position, go, deep, fresh }. fresh() says, when its turn comes, whether it is still worth doing.
    search(job) {
        return new Promise((resolve, reject) => { this.queue.push({ ...job, resolve, reject, lines: [] }); this.pump(); });
    }

    pump() {
        while (this.ready && !this.cur && this.queue.length) {
            const job = this.queue.shift();
            if (job.fresh && !job.fresh()) { job.reject(new Error('stale')); continue; }
            this.cur = job;
            for (const [k, v] of Object.entries(job.opts || {})) this.send(`setoption name ${k} value ${v}`);
            this.send(job.position);
            this.send(job.go);
        }
    }

    // A long look that nobody waits for any more ends now, with what it has found
    cutDeep() { if (this.cur && this.cur.deep) this.send('stop'); }

    receive(line) {
        if (line === 'readyok' && this.waiting) { const w = this.waiting; this.waiting = null; this.ready = true; w.resolve(); this.pump(); return; }
        const job = this.cur;
        if (!job) return;
        if (line.startsWith('bestmove')) {
            this.cur = null;
            const best = line.split(' ')[1];
            job.resolve({ best: /^[a-h][1-8]/.test(best || '') ? best : null, lines: job.lines });
            this.pump();
        } else if (line.startsWith('info')) job.lines.push(line);
    }

    fail(why) {
        const all = (this.cur ? [this.cur] : []).concat(this.queue, this.waiting ? [this.waiting] : []);
        this.cur = null; this.queue = []; this.waiting = null; this.ready = false;
        all.forEach(j => j.reject(new Error(why)));
    }
}

class Engine {
    constructor() {
        const h = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.engine;
        this.native = !!h;
        this.handler = h;
        this.state = this.native ? 'idle' : 'absent'; // idle, loading, ready, failed, absent (that is Stockfish)
        this.onState = () => {};
        this.fish = new Channel('stockfish', m => this.post(m));
        this.maia = new Channel('maia', m => this.post(m));
        window.__engine = { receive: ([stream, line]) => this.receive(stream, line) };
    }

    post(msg) { if (this.handler) this.handler.postMessage(msg); }
    setState(s) { this.state = s; this.onState(s); }

    start() {
        if (!this.native) return Promise.reject(new Error('absent'));
        this.setState('loading');
        const maia = this.maia.start({ VerboseMoveStats: 'true', SmartPruningFactor: 0, Threads: 1 }).catch(() => {}); // without Maia, Stockfish takes its place
        return Promise.all([this.fish.start({ Threads: 4, Hash: 128 }), maia]).then(() => this.setState('ready'));
    }

    receive(stream, line) {
        if (stream === 'online') { try { window.__online && window.__online(JSON.parse(line)); } catch (e) { console.warn(e); } return; }
        const [who, what] = stream.split('-'), ch = who === 'maia' ? this.maia : this.fish;
        if (!what) { ch.receive(line); return; }
        ch.fail(what); // 'stockfish-missing', 'maia-exit'…
        if (ch === this.fish) { this.failDetail = what; this.setState('failed'); }
    }
}

// ---------- reading the answers ----------
// Scores are kept from White's side: cp in pawns, mate in moves (positive: White mates), win from 0 to 1
const winFor = cp => 1 / (1 + Math.exp(-0.368208 * cp)); // how often White scores with this advantage, from games between people
const scoreOf = (kind, n, side) => (kind === 'mate' ? { cp: null, mate: n * side, win: (n > 0 ? 1 : 0) === (side > 0 ? 1 : 0) ? 1 : 0 } : { cp: n * side / 100, mate: null, win: winFor(n * side / 100) });

function readLook({ best, lines }, side) {
    const rows = new Map();
    let depth = 0;
    for (const s of lines) {
        const m = / depth (\d+) .*?multipv (\d+) score (cp|mate) (-?\d+).* pv ([a-h][1-8]\S*)/.exec(s);
        if (!m) continue; // the last line of each rank is the freshest, even when its score is only a bound
        rows.set(+m[2], { v: m[5], ...scoreOf(m[3], +m[4], side) });
        depth = Math.max(depth, +m[1]);
    }
    const moves = [], seen = new Set();
    for (const [, r] of [...rows].sort((a, b) => a[0] - b[0])) if (!seen.has(r.v)) { seen.add(r.v); moves.push(r); }
    if (best && moves.length && moves[0].v !== best) { const j = moves.findIndex(x => x.v === best); if (j > 0) moves.unshift(moves.splice(j, 1)[0]); }
    const top = moves[0] || { cp: 0, mate: null, win: 0.5 };
    return { moves, cp: top.cp, mate: top.mate, win: top.win, depth };
}

// How likely a person of this rating is to choose each move. Leela writes castling as the king taking its own rook (e1h1).
function readHabits({ lines }, pos) {
    const legal = new Set(pos.legal().map(moveName)), out = [];
    for (const s of lines) {
        const m = /^info string ([a-h][1-8][a-h][1-8][qrbn]?) .*\(P:\s*([\d.]+)%\)/.exec(s);
        if (!m) continue;
        const { from, to } = readMove(m[1]);
        const castles = Math.abs(pos.grid[from]) === KING && pos.grid[to] === Math.sign(pos.grid[from]) * ROOK;
        const v = castles ? squareName(from) + squareName(from + (to > from ? 2 : -2)) : m[1];
        if (legal.has(v)) out.push({ v, p: +m[2] / 100 });
    }
    return out;
}
// Chooses as a person would: usually the natural move, sometimes another. A higher temp wanders more.
function chooseHabit(list, temp, floor, rand = Math.random) {
    if (!list.length) return null;
    const top = Math.max(...list.map(x => x.p));
    const kept = list.filter(x => x.p >= Math.min(floor, top)).map(x => ({ v: x.v, w: Math.pow(x.p, 1 / temp) }));
    let r = rand() * kept.reduce((s, x) => s + x.w, 0);
    for (const x of kept) { r -= x.w; if (r <= 0) return x.v; }
    return kept[kept.length - 1].v;
}

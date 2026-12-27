// Chaturanga room server. Runs inside the Mac app only while a room is open, listening on this Mac alone
// (127.0.0.1). Friends reach it through a temporary Cloudflare tunnel address.
// One room at a time, and it stays open from game to game. Each link lets one person in, once; inside, everyone
// chooses to play White, to play Black, or to be a teacher, and can change at any time.
// The computer can sit in a seat too ('ai'): the host's Mac thinks for it and sends its moves. The room opens on the game
// the host was playing alone, with the computer in its seat.
// What Stockfish sees goes to the teachers, and to whoever plays against the computer. Between two people, nothing of it
// is ever sent to a player.
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const WEB = path.resolve(process.env.CHATURANGA_WEB || '');
const HOST_SECRET = process.env.CHATURANGA_HOST_SECRET || '';
if (!WEB || HOST_SECRET.length < 32) { console.error('missing CHATURANGA_WEB or CHATURANGA_HOST_SECRET'); process.exit(2); }

// The same rules the board uses
const rulesCtx = {};
vm.createContext(rulesCtx);
vm.runInContext(fs.readFileSync(path.join(WEB, 'rules.js'), 'utf8') + '\n;this.Chess = { Position, WHITE, colorOf, sideName, squareAt, squareName, readMove, startFEN, verdict, START_FEN };', rulesCtx);
const { Position, WHITE, colorOf, sideName, squareAt, readMove, startFEN, verdict } = rulesCtx.Chess;

const token = () => crypto.randomBytes(18).toString('base64url');
const same = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const other = c => (c === 'B' ? 'W' : 'B');

// ---------- static files ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json',
    '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.mp3': 'audio/mpeg' };
const HEADERS = {
    'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self'; connect-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
};

function serve(req, res) {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, HEADERS).end(); return; }
    let rel;
    try { rel = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400, HEADERS).end(); return; }
    if (rel === '/') rel = '/index.html';
    const file = path.resolve(WEB, '.' + rel);
    if (!file.startsWith(WEB + path.sep) || !TYPES[path.extname(file)]) { res.writeHead(404, HEADERS).end('Not found'); return; }
    fs.stat(file, (err, st) => {
        if (err || !st.isFile()) { res.writeHead(404, HEADERS).end('Not found'); return; }
        const head = { ...HEADERS, 'Content-Type': TYPES[path.extname(file)], 'Accept-Ranges': 'bytes' };
        const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
        if (range) { // audio seeking
            const start = range[1] ? +range[1] : st.size - +range[2];
            const end = range[1] && range[2] ? Math.min(+range[2], st.size - 1) : st.size - 1;
            if (!(start >= 0 && start <= end)) { res.writeHead(416, { ...head, 'Content-Range': `bytes */${st.size}` }).end(); return; }
            res.writeHead(206, { ...head, 'Content-Range': `bytes ${start}-${end}/${st.size}`, 'Content-Length': end - start + 1 });
            if (req.method === 'HEAD') { res.end(); return; }
            fs.createReadStream(file, { start, end }).pipe(res);
            return;
        }
        res.writeHead(200, { ...head, 'Content-Length': st.size });
        if (req.method === 'HEAD') { res.end(); return; }
        fs.createReadStream(file).pipe(res);
    });
}

// ---------- a small WebSocket (RFC 6455) ----------
const MAX_FRAME = 256 * 1024;
class Socket {
    constructor(sock) {
        this.sock = sock; this.buf = Buffer.alloc(0); this.parts = []; this.open = true;
        this.onmessage = () => {}; this.onclose = () => {};
        this.bucket = { n: 40, t: Date.now() };
        sock.on('data', d => this.data(d));
        sock.on('close', () => this.closed());
        sock.on('error', () => this.closed());
        sock.setNoDelay(true);
    }
    closed() { if (!this.open) return; this.open = false; this.onclose(); }
    close() { if (this.open) { try { this.sock.end(Buffer.from([0x88, 0])); } catch {} this.sock.destroy(); this.closed(); } }
    send(obj) {
        if (!this.open) return;
        const p = Buffer.from(JSON.stringify(obj));
        let h;
        if (p.length < 126) h = Buffer.from([0x81, p.length]);
        else if (p.length < 65536) { h = Buffer.alloc(4); h[0] = 0x81; h[1] = 126; h.writeUInt16BE(p.length, 2); }
        else { h = Buffer.alloc(10); h[0] = 0x81; h[1] = 127; h.writeBigUInt64BE(BigInt(p.length), 2); }
        this.sock.write(Buffer.concat([h, p]));
    }
    ping() { if (this.open) this.sock.write(Buffer.from([0x89, 0])); }
    data(d) {
        this.buf = Buffer.concat([this.buf, d]);
        while (this.buf.length >= 2) {
            const b0 = this.buf[0], b1 = this.buf[1], op = b0 & 15, fin = b0 & 128, masked = b1 & 128;
            let len = b1 & 127, off = 2;
            if (len === 126) { if (this.buf.length < 4) return; len = this.buf.readUInt16BE(2); off = 4; }
            else if (len === 127) { if (this.buf.length < 10) return; const big = this.buf.readBigUInt64BE(2); if (big > BigInt(MAX_FRAME)) { this.close(); return; } len = Number(big); off = 10; }
            if (!masked || len > MAX_FRAME) { this.close(); return; }
            if (this.buf.length < off + 4 + len) return;
            const mask = this.buf.subarray(off, off + 4), payload = Buffer.from(this.buf.subarray(off + 4, off + 4 + len));
            for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
            this.buf = this.buf.subarray(off + 4 + len);
            if (op === 8) { this.close(); return; }
            if (op === 9) { this.sock.write(Buffer.concat([Buffer.from([0x8a, payload.length]), payload.subarray(0, 125)])); continue; }
            if (op === 10) continue;
            if (op === 1 || op === 0) {
                this.parts.push(payload);
                if (Buffer.concat(this.parts).length > MAX_FRAME) { this.close(); return; }
                if (fin) { const text = Buffer.concat(this.parts).toString('utf8'); this.parts = []; this.message(text); }
            }
        }
    }
    message(text) {
        const now = Date.now(), b = this.bucket; // about 20 messages a second, bursts of 40
        b.n = Math.min(40, b.n + (now - b.t) / 50); b.t = now;
        if (b.n < 1) return;
        b.n -= 1;
        let m; try { m = JSON.parse(text); } catch { return; }
        if (m && typeof m === 'object' && typeof m.t === 'string') this.onmessage(m);
    }
}

// ---------- the room ----------
let room = null;
const clients = new Set(); // { ws, id }
const ONLINE = id => id === 'ai' || [...clients].some(c => c.id === id);
const MAX_PEOPLE = 7; // two players and five teachers

const TIME_LIMITS = { main: [0, 180 * 60e3], inc: [0, 180e3], delay: [0, 60e3], moves: [10, 80], second: [60e3, 180 * 60e3] };
function cleanTime(t) {
    const sys = ['none', 'fischer', 'delay', 'classical', 'absolute'].includes(t && t.system) ? t.system : 'none';
    const num = (k, d) => { const v = Number(t && t[k]); const [lo, hi] = TIME_LIMITS[k]; return Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : d; };
    return { system: sys, main: Math.max(num('main', 600e3), 60e3), inc: num('inc', 5e3), delay: num('delay', 5e3), moves: num('moves', 40), second: num('second', 1800e3) };
}
function freshClock(time) { return { main: time.main, played: 0 }; }

// With a delay, the first seconds of every move are free
const spent = e => (room.time.system === 'delay' ? Math.max(0, e - room.time.delay) : e);
function msToFlag(c, elapsed) {
    const t = room.time;
    return t.system === 'none' ? Infinity : room.clocks[c].main + (t.system === 'delay' ? t.delay : 0) - elapsed;
}

// Charges the time a move took. Returns false if the player ran out.
function charge(c, e) {
    const t = room.time, k = room.clocks[c];
    if (t.system === 'none') return true;
    k.main -= spent(e);
    if (k.main <= 0) return false;
    k.played++;
    if (t.system === 'fischer' || t.system === 'classical') k.main += t.inc;
    if (t.system === 'classical' && k.played === t.moves) k.main += t.second;
    return true;
}

// The clock runs from the first move on, while both seats are taken; if a player leaves the seat, it waits
const seated = () => !!(room.seats.B && room.seats.W);
const running = () => seated() && room.moves.length > 0 && !room.over;
const elapsed = () => (room.turnStart == null ? room.held : Date.now() - room.turnStart);
function reclock(fresh) {
    if (fresh) { room.held = 0; room.turnStart = null; }
    if (running()) { if (room.turnStart == null) { room.turnStart = Date.now() - room.held; room.held = 0; } }
    else if (room.turnStart != null) { room.held = Date.now() - room.turnStart; room.turnStart = null; }
    armFlag();
}

let flagTimer = null;
function armFlag() {
    clearTimeout(flagTimer);
    if (!room || !running() || room.time.system === 'none') return;
    const c = toPlay();
    flagTimer = setTimeout(() => {
        if (!room || !running() || toPlay() !== c) return;
        if (msToFlag(c, elapsed()) <= 0) outOfTime(c);
        else armFlag();
    }, Math.max(20, Math.min(msToFlag(c, elapsed()) + 30, 2 ** 31 - 1)));
}

// Out of time loses, unless the other side has too little left to ever give mate
function outOfTime(c) {
    const o = other(c);
    if (cur().canMate(colorOf(o))) finish({ winner: o, result: `${sideName(o)} wins`, why: 'On time.' });
    else finish({ winner: null, result: 'A draw', why: `${sideName(c)} ran out of time, but ${sideName(o)} can\'t give mate.` });
}

function cur() { return room.positions[room.positions.length - 1]; }
function toPlay() { return cur().toPlay === WHITE ? 'W' : 'B'; }

const ODDS = ['none', 'pawn', 'knight', 'rook', 'queen'];
function newBoard(opts) { return { start: startFEN(ODDS.includes(opts.odds) ? opts.odds : 'none'), time: cleanTime(opts.time) }; }

// A new game for the same people, in the same seats
function startGame(board) {
    Object.assign(room, board, { moves: [], positions: [new Position(board.start)], over: null, teach: [], undoAsk: null, drawAsk: null, drawSaid: {},
        clocks: { B: freshClock(board.time), W: freshClock(board.time) } });
    room.analyses.clear(); room.looks.clear();
    room.rev++; room.number++;
    reclock(true);
}

// Plays a list of moves from the start, as far as they follow the rules
function replay(start, list) {
    const moves = [], positions = [start];
    for (const x of Array.isArray(list) ? list.slice(0, 2000) : []) {
        const p = positions[positions.length - 1], r = x && typeof x.v === 'string' ? p.play(x.v) : {};
        if (!r.pos) break;
        moves.push({ c: p.toPlay === WHITE ? 'W' : 'B', v: x.v }); positions.push(r.pos);
    }
    return { moves, positions };
}

function createRoom(opts) {
    const hc = opts.hostColor === 'B' ? 'B' : 'W', o = opts.over, text = (s, n) => (typeof s === 'string' ? s.slice(0, n) : '');
    let start = startFEN('none');
    if (typeof opts.start === 'string' && opts.start.length < 100) { const p = new Position(opts.start); if (!p.problem()) start = p.fen(); }
    clearTimeout(flagTimer);
    room = {
        ai: cleanName(opts.ai) || 'Stockfish', seats: { [hc]: 'host', [other(hc)]: 'ai' }, rev: 0, number: 0,
        members: new Map(), guests: 0, invites: new Set(), analyses: new Map(), looks: new Map(), held: 0, turnStart: null,
    };
    room.members.set('host', { id: 'host', name: '', teaching: false, secret: null });
    startGame({ start, time: cleanTime(opts.time) });
    Object.assign(room, replay(room.positions[0], opts.moves));
    if (o && typeof o.result === 'string') room.over = { winner: ['W', 'B'].includes(o.winner) ? o.winner : null, result: text(o.result, 80), why: text(o.why, 120) };
    reclock(true);
    for (const c of [...clients]) if (c.id && c.id !== 'host') { c.ws.send({ t: 'closed' }); c.ws.close(); }
}

const colorOfMember = id => (room.seats.B === id ? 'B' : room.seats.W === id ? 'W' : null);
// Who gets Stockfish's help: the teachers, and whoever plays against the computer. Between two people, no player does.
const helped = id => isTeacher(id) || !!(colorOfMember(id) && colorOfMember('ai'));
const isTeacher = id => !colorOfMember(id) && !!(room.members.get(id) || {}).teaching;
const nameOf = id => {
    if (id === 'ai') return room.ai;
    const m = room.members.get(id);
    return m ? m.name || (id === 'host' ? 'Host' : `Guest ${m.number}`) : '';
};

// Black, White or teacher. A seat is free when nobody has it or its player is not connected.
function setRole(id, want) {
    const m = room.members.get(id);
    if (!m || !['B', 'W', 'T'].includes(want)) return;
    const had = colorOfMember(id);
    if (want === had || (want === 'T' && isTeacher(id))) return;
    const there = want === 'T' ? null : room.seats[want];
    if (there && there !== 'ai' && ONLINE(there)) return;
    if (had) room.seats[had] = null;
    if (want === 'T') m.teaching = true;
    else {
        const was = room.members.get(there);
        if (was) was.teaching = false; // they choose again when they come back
        if (there === 'ai' && had) room.seats[had] = 'ai'; // changing sides with the computer
        room.seats[want] = id; m.teaching = false;
    }
    seatsChanged();
}

// The host seats the computer at a free colour, or takes it away (want: null)
function seatComputer(want) {
    const had = colorOfMember('ai');
    if (want === had || (want && room.seats[want] && ONLINE(room.seats[want]))) return;
    if (had) room.seats[had] = null;
    if (want) {
        const was = room.members.get(room.seats[want]);
        if (was) was.teaching = false;
        room.seats[want] = 'ai';
    }
    seatsChanged();
}

function seatsChanged() {
    room.undoAsk = null; room.drawAsk = null;
    reclock();
    broadcast();
    for (const c of clients) if (c.id) sendLooks(c); // who may see Stockfish can be different now
}

function stateFor(id) {
    const seat = c => { const s = room.seats[c]; return s ? { id: s, name: nameOf(s), online: ONLINE(s) } : null; };
    const role = m => colorOfMember(m) || (isTeacher(m) ? 'T' : null);
    return {
        t: 'state',
        you: { id, role: role(id), color: colorOfMember(id), teacher: isTeacher(id), help: helped(id) },
        game: { start: room.start, moves: room.moves, over: room.over },
        time: room.time, clocks: room.clocks, started: seated(), ai: colorOfMember('ai'), rev: room.rev, number: room.number,
        running: running() ? toPlay() : null, turn: toPlay(), elapsed: elapsed(),
        seats: { B: seat('B'), W: seat('W') },
        people: [...room.members.keys()].map(m => ({ id: m, name: nameOf(m), role: role(m), online: ONLINE(m) })),
        max: MAX_PEOPLE, teach: room.teach, undoAsk: room.undoAsk, drawAsk: room.drawAsk,
    };
}

// What Stockfish sees goes only to those it helps (and the host, whose Mac computed it)
const seesLooks = id => id === 'host' || helped(id);
function sendLooks(cl) {
    if (!seesLooks(cl.id)) return;
    for (const k of [room.moves.length - 2, room.moves.length - 1, room.moves.length]) { const a = room.analyses.get(k); if (a) cl.ws.send(a); }
}

function broadcast() { if (room) for (const c of clients) if (c.id) c.ws.send(stateFor(c.id)); }

function finish(over) {
    room.over = { ...over, players: { ...room.seats } }; room.undoAsk = null; room.drawAsk = null;
    reclock();
    broadcast();
}

function play(c, v) {
    if (!seated() || room.over || toPlay() !== c) return;
    const r = cur().play(v);
    if (!r.pos) return;
    if (!charge(c, elapsed())) { outOfTime(c); return; }
    room.moves.push({ c, v });
    room.positions.push(r.pos);
    room.teach = []; room.undoAsk = null;
    if (room.drawAsk && room.drawAsk !== c) room.drawAsk = null; // a move is an answer: the offer is declined
    const end = verdict(room.positions);
    reclock(true);
    if (end) finish(end); else broadcast();
}

function undo(c) { // takes back the asker's last move (and the reply after it, if any)
    let m = room.moves.length;
    while (m > 0) { m--; if (room.moves[m].c === c) break; }
    if (!room.moves.length || room.moves[m].c !== c) return;
    room.moves.splice(m); room.positions.splice(m + 1);
    for (const key of [...room.analyses.keys()]) if (key > m) room.analyses.delete(key);
    room.over = null; room.teach = []; room.undoAsk = null; room.drawAsk = null; room.rev++; room.looks.clear();
    reclock(true);
    broadcast();
}

const cleanName = s => (typeof s === 'string' ? s.replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, 20) : '');

function handle(cl, m) {
    if (m.t === 'ping') { cl.ws.send({ t: 'pong' }); return; }
    if (!cl.id) { hello(cl, m); return; }
    const id = cl.id, host = id === 'host';
    if (host && m.t === 'create') { createRoom(m); broadcast(); return; }
    if (!room) return;
    const color = colorOfMember(id), teacher = isTeacher(id);
    switch (m.t) {
        case 'ai-seat': if (host) seatComputer(m.role === 'B' || m.role === 'W' ? m.role : null); break;
        case 'ai-name': if (host && cleanName(m.name) && cleanName(m.name) !== room.ai) { room.ai = cleanName(m.name); broadcast(); } break;
        case 'ai-move': // the host's Mac answers for the computer; an answer to a board that has changed since doesn't count
            if (host && room.seats[toPlay()] === 'ai' && m.rev === room.rev && m.k === room.moves.length && typeof m.v === 'string' && m.v.length <= 5) play(toPlay(), m.v);
            break;
        case 'ai-draw': // and it says whether the computer takes a draw
            if (!host || !room.drawAsk || room.over || room.seats[other(room.drawAsk)] !== 'ai' || m.rev !== room.rev || m.k !== room.moves.length) break;
            if (m.ok === true) finish({ winner: null, result: 'A draw', why: `Agreed: ${room.ai} accepts.` }); else { room.drawAsk = null; broadcast(); }
            break;
        case 'invite': // a new link for one more person
            if (host) {
                const t = token();
                room.invites.add(t);
                if (room.invites.size > 40) room.invites.delete(room.invites.values().next().value);
                cl.ws.send({ t: 'invite', token: t });
            }
            break;
        case 'role': setRole(id, m.role); break;
        case 'name': room.members.get(id).name = cleanName(m.name); broadcast(); break;
        case 'move': if (color && typeof m.v === 'string' && m.v.length <= 5) play(color, m.v); break;
        case 'resign': if (color && seated() && !room.over) finish({ winner: other(color), result: `${sideName(other(color))} wins`, why: 'By resignation.' }); break;
        case 'undo-ask':
            if (!color || !seated() || room.over || room.undoAsk || !room.moves.some(x => x.c === color)) break;
            if (room.seats[other(color)] === 'ai') undo(color); // the computer never minds
            else { room.undoAsk = color; broadcast(); }
            break;
        case 'undo-answer':
            if (color && room.undoAsk && room.undoAsk !== color) { if (m.ok === true) undo(room.undoAsk); else { room.undoAsk = null; broadcast(); } }
            break;
        case 'undo-cancel': if (color && room.undoAsk === color) { room.undoAsk = null; broadcast(); } break;
        case 'draw-ask': // once per move; asking back is accepting
            if (!color || !seated() || room.over || !room.moves.length) break;
            if (room.seats[other(color)] === 'ai' && toPlay() !== color) break; // the computer is asked on your own turn
            if (room.drawAsk && room.drawAsk !== color) finish({ winner: null, result: 'A draw', why: 'By agreement.' });
            else if (!room.drawAsk && !(room.drawSaid[color] > room.moves.length - 2)) { room.drawAsk = color; room.drawSaid[color] = room.moves.length; broadcast(); }
            break;
        case 'draw-answer':
            if (!color || room.over || !room.drawAsk || room.drawAsk === color) break;
            if (m.ok === true) finish({ winner: null, result: 'A draw', why: 'By agreement.' }); else { room.drawAsk = null; broadcast(); }
            break;
        case 'teach': { // a move shown on the board ('g1f3'), or a ring around a square ('e5')
            if (!teacher || !seated() || room.over || typeof m.v !== 'string') break;
            const mv = readMove(m.v);
            if (mv ? mv.promo || mv.from === mv.to || !cur().grid[mv.from] : squareAt(m.v) < 0) break;
            const at = room.teach.indexOf(m.v);
            if (at >= 0) room.teach.splice(at, 1);
            else if (room.teach.length < 30) room.teach.push(m.v);
            broadcast();
            break;
        }
        case 'teach-clear': if (teacher) { room.teach = []; broadcast(); } break;
        case 'new-game': if (host) { startGame(newBoard(m)); broadcast(); } break;
        case 'rematch': // the same game, colours swapped
            if (host && room.over) {
                room.seats = { B: room.seats.W, W: room.seats.B };
                startGame({ start: room.start, time: room.time });
                broadcast();
            }
            break;
        case 'hint-request':
            if (helped(id) && Number.isInteger(m.k) && m.k === room.moves.length) for (const c of clients) if (c.id === 'host') c.ws.send({ t: 'hint-request', k: m.k });
            break;
        case 'analysis':
            if (host && Number.isInteger(m.k) && m.k >= 0 && m.k <= room.moves.length && m.data && typeof m.data === 'object') {
                const msg = { t: 'analysis', k: m.k, data: m.data, deep: !!m.deep };
                room.analyses.set(m.k, msg);
                for (const c of clients) if (c.id && seesLooks(c.id)) c.ws.send(msg);
            }
            break;
        // Going over a finished game: anyone may ask what Stockfish thinks of any position of it, and the host's Mac answers.
        // While a game is being played nothing gets through here.
        case 'review-ask':
            if (room.over && Number.isInteger(m.k) && m.k >= 0 && m.k <= room.moves.length) {
                const known = room.looks.get(m.k);
                if (known) cl.ws.send(known);
                else for (const c of clients) if (c.id === 'host') c.ws.send({ t: 'review-ask', k: m.k, number: room.number });
            }
            break;
        case 'review-look':
            if (host && room.over && m.number === room.number && Number.isInteger(m.k) && m.k >= 0 && m.k <= room.moves.length && m.data && typeof m.data === 'object') {
                const msg = { t: 'review-look', k: m.k, number: m.number, data: m.data };
                room.looks.set(m.k, msg);
                for (const c of clients) if (c.id && c.id !== 'host') c.ws.send(msg);
            }
            break;
    }
}

function hello(cl, m) {
    if (m.t !== 'hello') return;
    const deny = why => { cl.ws.send({ t: 'denied', why }); cl.ws.close(); };
    let id = null;
    if (same(m.seat, HOST_SECRET)) id = 'host';
    else if (!room) { deny('noroom'); return; }
    else if (typeof m.join === 'string' && room.invites.has(m.join)) {
        if (room.members.size >= MAX_PEOPLE) { // someone who left and isn't playing gives up their place
            const gone = [...room.members.keys()].find(x => x !== 'host' && !ONLINE(x) && !colorOfMember(x));
            if (!gone) { deny('full'); return; } // the link still works later
            room.members.delete(gone);
        }
        room.invites.delete(m.join); // the link works once
        const number = ++room.guests + 1, secret = token();
        id = `guest${number}`;
        room.members.set(id, { id, number, name: '', teaching: false, secret });
        cl.ws.send({ t: 'seat', secret });
    } else if (typeof m.seat === 'string') id = [...room.members.values()].reduce((a, x) => (x.secret && same(m.seat, x.secret) ? x.id : a), null);
    if (!id) { deny(typeof m.join === 'string' ? 'used' : 'unknown'); return; }
    for (const c of [...clients]) if (c !== cl && c.id === id) { c.ws.send({ t: 'replaced' }); c.ws.close(); } // one device per person
    cl.id = id;
    cl.ws.send({ t: 'welcome' });
    if (room) { cl.ws.send(stateFor(id)); sendLooks(cl); }
    broadcast();
}

// ---------- start ----------
const server = http.createServer(serve);
server.on('upgrade', (req, sock) => {
    const key = req.headers['sec-websocket-key'];
    if (new URL(req.url, 'http://x').pathname !== '/ws' || !key || clients.size >= 20) { sock.destroy(); return; }
    const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    const cl = { ws: new Socket(sock), id: null };
    clients.add(cl);
    cl.ws.onmessage = m => { try { handle(cl, m); } catch (e) { console.error(e); } };
    cl.ws.onclose = () => { clients.delete(cl); if (cl.id && room) broadcast(); };
    setTimeout(() => { if (!cl.id) cl.ws.close(); }, 10000);
});
setInterval(() => { for (const c of clients) c.ws.ping(); }, 25000);
server.listen(0, '127.0.0.1', () => { console.log('READY ' + server.address().port); });
process.stdin.on('end', () => process.exit(0)); // the app closed
process.stdin.resume();

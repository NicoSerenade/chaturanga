// The rules of chess: legal moves, check, castling, en passant, promotion, and every way a game ends.
// The board and the room server both use this file, so they always agree.
'use strict';

const WHITE = 1, BLACK = -1;
const PAWN = 1, KNIGHT = 2, BISHOP = 3, ROOK = 4, QUEEN = 5, KING = 6;
const PIECE_LETTERS = ' PNBRQK';
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const EMPTY_FEN = '8/8/8/8/8/8/8/8 w - - 0 1';
const colorOf = c => (c === 'B' ? BLACK : WHITE);
// Both take a side (1, -1) or any piece (-2 is a black knight)
const letterOf = s => (s < 0 ? 'B' : 'W');
const sideName = c => (c === 'B' || c < 0 ? 'Black' : 'White');

const DIAGONALS = [[-1, -1], [-1, 1], [1, -1], [1, 1]], STRAIGHTS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const JUMPS = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
const AROUND = [...DIAGONALS, ...STRAIGHTS];
const CASTLE = { K: 1, Q: 2, k: 4, q: 8 };
// Which castling rights end when something leaves or lands on a square (0 is a8, 63 is h1)
const CASTLE_KEEP = new Array(64).fill(15);
CASTLE_KEEP[60] = 12; CASTLE_KEEP[63] = 14; CASTLE_KEEP[56] = 13; CASTLE_KEEP[4] = 3; CASTLE_KEEP[7] = 11; CASTLE_KEEP[0] = 7;

const pieceLetter = p => (p > 0 ? PIECE_LETTERS[p] : PIECE_LETTERS[-p].toLowerCase());
const pieceFrom = ch => { const t = PIECE_LETTERS.indexOf(ch.toUpperCase()); return t < 1 ? 0 : ch === ch.toUpperCase() ? t : -t; };
const squareName = i => 'abcdefgh'[i % 8] + (8 - (i >> 3));
function squareAt(s) {
    if (typeof s !== 'string' || !/^[a-h][1-8]$/.test(s)) return -1;
    return (8 - +s[1]) * 8 + s.charCodeAt(0) - 97;
}
function readMove(v) { // 'e2e4', 'e7e8q'
    const m = /^([a-h][1-8])([a-h][1-8])([qrbn]?)$/.exec(v);
    return m ? { from: squareAt(m[1]), to: squareAt(m[2]), promo: m[3] ? PIECE_LETTERS.indexOf(m[3].toUpperCase()) : 0 } : null;
}
// Where a piece could go on its next turn, whatever the other side plays first: along its own lines, through and onto
// anything. It is only a wish: the rules decide when the turn comes.
function premoveSquares(pos, from) {
    const p = pos.grid[from], type = Math.abs(p), s = Math.sign(p), r = from >> 3, c = from % 8, out = [];
    const add = (y, x) => { const on = y >= 0 && y < 8 && x >= 0 && x < 8; if (on) out.push(y * 8 + x); return on; };
    if (type === PAWN) {
        for (const dx of [-1, 0, 1]) add(r - s, c + dx);
        if (r === (s > 0 ? 6 : 1)) add(r - 2 * s, c);
    } else if (type === KNIGHT) for (const [dy, dx] of JUMPS) add(r + dy, c + dx);
    else if (type === KING) {
        for (const [dy, dx] of AROUND) add(r + dy, c + dx);
        if (pos.castle & (s > 0 ? CASTLE.K : CASTLE.k)) add(r, c + 2);
        if (pos.castle & (s > 0 ? CASTLE.Q : CASTLE.q)) add(r, c - 2);
    } else for (const [dy, dx] of type === BISHOP ? DIAGONALS : type === ROOK ? STRAIGHTS : AROUND) for (let n = 1; add(r + dy * n, c + dx * n); n++);
    return out;
}
const moveName = m => squareName(m.from) + squareName(m.to) + (m.promo ? PIECE_LETTERS[m.promo].toLowerCase() : '');

class Position {
    constructor(fen = START_FEN) {
        this.grid = new Int8Array(64); // from a8 to h1: positive is White, negative is Black
        this.toPlay = WHITE;
        this.castle = 0;
        this.ep = -1;                  // the square a pawn can be taken on, en passant
        this.half = 0;                 // moves since the last capture or pawn move
        this.full = 1;
        this.caps = { [WHITE]: [], [BLACK]: [] }; // the pieces each colour has taken
        const [board, turn, castle, ep, half, full] = String(fen).trim().split(/\s+/);
        let i = 0;
        for (const ch of board || '') {
            if (ch === '/') continue;
            if (/[1-8]/.test(ch)) i += +ch;
            else { const p = pieceFrom(ch); if (p && i < 64) this.grid[i] = p; i++; }
        }
        if (turn === 'b') this.toPlay = BLACK;
        for (const ch of castle || '') if (CASTLE[ch]) this.castle |= CASTLE[ch];
        this.castle &= this.castleOnBoard();
        this.ep = squareAt(ep);
        this.half = Math.max(0, parseInt(half, 10) || 0);
        this.full = Math.max(1, parseInt(full, 10) || 1);
    }

    clone() {
        const p = Object.create(Position.prototype);
        p.grid = this.grid.slice();
        p.toPlay = this.toPlay; p.castle = this.castle; p.ep = this.ep; p.half = this.half; p.full = this.full;
        p.caps = this.caps;
        return p;
    }

    fen() {
        const rows = [];
        for (let r = 0; r < 8; r++) {
            let s = '', gap = 0;
            for (let c = 0; c < 8; c++) {
                const p = this.grid[r * 8 + c];
                if (!p) { gap++; continue; }
                if (gap) { s += gap; gap = 0; }
                s += pieceLetter(p);
            }
            rows.push(s + (gap || ''));
        }
        return `${rows.join('/')} ${this.toPlay === WHITE ? 'w' : 'b'} ${this.rights()} ${this.ep < 0 ? '-' : squareName(this.ep)} ${this.half} ${this.full}`;
    }
    rights() { return Object.keys(CASTLE).filter(ch => this.castle & CASTLE[ch]).join('') || '-'; }
    // Two positions are the same when the pieces, the turn, the castling rights and the en passant square are
    key() { return this.fen().split(' ').slice(0, 4).join(' '); }

    // The castling the pieces' places still allow
    castleOnBoard() {
        const g = this.grid;
        return (g[60] === KING ? (g[63] === ROOK ? 1 : 0) | (g[56] === ROOK ? 2 : 0) : 0)
            | (g[4] === -KING ? (g[7] === -ROOK ? 4 : 0) | (g[0] === -ROOK ? 8 : 0) : 0);
    }

    king(color) { return this.grid.indexOf(color * KING); }

    // Squares from which `by` attacks square i
    attackers(i, by) {
        const g = this.grid, r = i >> 3, c = i % 8, out = [];
        const at = (y, x) => (y >= 0 && y < 8 && x >= 0 && x < 8 ? g[y * 8 + x] : 0);
        for (const dx of [-1, 1]) if (at(r + by, c + dx) === by * PAWN) out.push((r + by) * 8 + c + dx);
        for (const [dy, dx] of JUMPS) if (at(r + dy, c + dx) === by * KNIGHT) out.push((r + dy) * 8 + c + dx);
        for (const [dy, dx] of AROUND) if (at(r + dy, c + dx) === by * KING) out.push((r + dy) * 8 + c + dx);
        for (const [dirs, type] of [[DIAGONALS, BISHOP], [STRAIGHTS, ROOK]]) for (const [dy, dx] of dirs) {
            for (let y = r + dy, x = c + dx; y >= 0 && y < 8 && x >= 0 && x < 8; y += dy, x += dx) {
                const p = g[y * 8 + x];
                if (!p) continue;
                if (p === by * type || p === by * QUEEN) out.push(y * 8 + x);
                break;
            }
        }
        return out;
    }
    inCheck(color = this.toPlay) { const k = this.king(color); return k >= 0 && this.attackers(k, -color).length > 0; }

    // Every move the pieces can make, before asking whether the king is safe
    pseudo() {
        const g = this.grid, me = this.toPlay, out = [];
        const add = (from, to) => out.push({ from, to, promo: 0 });
        const pawnTo = (from, to) => {
            if (to < 8 || to > 55) for (const promo of [QUEEN, ROOK, BISHOP, KNIGHT]) out.push({ from, to, promo });
            else add(from, to);
        };
        for (let i = 0; i < 64; i++) {
            if (g[i] * me <= 0) continue;
            const type = Math.abs(g[i]), r = i >> 3, c = i % 8;
            if (type === PAWN) {
                const y = r - me;
                if (y < 0 || y > 7) continue;
                const one = y * 8 + c;
                if (!g[one]) {
                    pawnTo(i, one);
                    const two = one - me * 8;
                    if (r === (me === WHITE ? 6 : 1) && !g[two]) add(i, two);
                }
                for (const x of [c - 1, c + 1]) {
                    if (x < 0 || x > 7) continue;
                    const j = y * 8 + x;
                    if (g[j] * me < 0) pawnTo(i, j);
                    else if (j === this.ep && !g[j] && y === (me === WHITE ? 2 : 5) && g[j + me * 8] === -me * PAWN) add(i, j);
                }
                continue;
            }
            const dirs = type === KNIGHT ? JUMPS : type === BISHOP ? DIAGONALS : type === ROOK ? STRAIGHTS : AROUND;
            const slides = type === BISHOP || type === ROOK || type === QUEEN;
            for (const [dy, dx] of dirs) {
                for (let y = r + dy, x = c + dx; y >= 0 && y < 8 && x >= 0 && x < 8; y += dy, x += dx) {
                    const j = y * 8 + x;
                    if (g[j] * me > 0) break;
                    add(i, j);
                    if (g[j] || !slides) break;
                }
            }
            if (type === KING) {
                const home = me === WHITE ? 60 : 4;
                if (i !== home) continue;
                const safe = j => !this.attackers(j, -me).length;
                const short = me === WHITE ? 1 : 4, long = short * 2;
                if (this.castle & short && !g[home + 1] && !g[home + 2] && safe(home) && safe(home + 1)) add(home, home + 2);
                if (this.castle & long && !g[home - 1] && !g[home - 2] && !g[home - 3] && safe(home) && safe(home - 1)) add(home, home - 2);
            }
        }
        return out;
    }

    // The position after a move that the pieces can make
    after({ from, to, promo }) {
        const p = this.clone(), g = p.grid, me = this.toPlay, type = Math.abs(g[from]);
        let taken = g[to], takenAt = to;
        if (type === PAWN && to === this.ep && !taken && (from - to) % 8) { takenAt = to + me * 8; taken = g[takenAt]; g[takenAt] = 0; }
        g[to] = promo ? me * promo : g[from];
        g[from] = 0;
        let rook = null;
        if (type === KING && Math.abs(to - from) === 2) {
            rook = to > from ? { from: from + 3, to: from + 1 } : { from: from - 4, to: from - 1 };
            g[rook.to] = g[rook.from]; g[rook.from] = 0;
        }
        p.castle &= CASTLE_KEEP[from] & CASTLE_KEEP[to];
        p.half = type === PAWN || taken ? 0 : this.half + 1;
        if (me === BLACK) p.full++;
        p.toPlay = -me;
        p.ep = -1;
        if (taken) p.caps = { ...this.caps, [me]: [...this.caps[me], Math.abs(taken)] };
        if (type === PAWN && Math.abs(to - from) === 16) { // only noted when a pawn can really take it
            p.ep = (from + to) / 2;
            if (!p.pseudo().some(m => m.to === p.ep && Math.abs(g[m.from]) === PAWN && !p.after(m).pos.inCheck(-me))) p.ep = -1;
        }
        return { pos: p, taken: taken ? { type: Math.abs(taken), color: Math.sign(taken), at: takenAt } : null, rook };
    }

    legal() {
        if (!this._legal) this._legal = this.pseudo().filter(m => !this.after(m).pos.inCheck(this.toPlay));
        return this._legal;
    }

    // Plays 'e2e4' (or 'e7e8q'). Returns the new position, or the reason it can't be played.
    play(v) {
        const m = readMove(v);
        if (!m) return { error: 'illegal' };
        const same = x => x.from === m.from && x.to === m.to && x.promo === m.promo;
        if (!this.legal().some(same)) return { error: this.pseudo().some(same) ? 'check' : 'illegal' };
        return { ...this.after(m), move: m };
    }

    // The move as chess players write it: Nf3, exd5, O-O, e8=Q+
    san(v) {
        const m = readMove(v), r = this.play(v);
        if (!r.pos) return v;
        const type = Math.abs(this.grid[m.from]);
        let s;
        if (r.rook) s = m.to > m.from ? 'O-O' : 'O-O-O';
        else if (type === PAWN) s = (r.taken ? squareName(m.from)[0] + 'x' : '') + squareName(m.to) + (m.promo ? '=' + PIECE_LETTERS[m.promo] : '');
        else {
            const twins = this.legal().filter(x => x.to === m.to && x.from !== m.from && this.grid[x.from] === this.grid[m.from]);
            let which = '';
            if (twins.length) {
                const name = squareName(m.from);
                which = !twins.some(x => x.from % 8 === m.from % 8) ? name[0] : !twins.some(x => x.from >> 3 === m.from >> 3) ? name[1] : name;
            }
            s = PIECE_LETTERS[type] + which + (r.taken ? 'x' : '') + squareName(m.to);
        }
        return s + (r.pos.inCheck() ? (r.pos.legal().length ? '+' : '#') : '');
    }

    // Could this colour still give mate? A lone king, or a king with one knight or bishop, can't.
    canMate(color) {
        const men = [...this.grid].filter(p => p * color > 0).map(Math.abs).filter(t => t !== KING);
        return men.length > 1 || men.some(t => t === PAWN || t === ROOK || t === QUEEN);
    }
    // Neither side has enough left to give mate
    dead() {
        const men = [];
        this.grid.forEach((p, i) => { if (p && Math.abs(p) !== KING) men.push({ t: Math.abs(p), shade: ((i >> 3) + i) % 2 }); });
        if (men.length <= 1) return men.every(m => m.t === KNIGHT || m.t === BISHOP);
        return men.every(m => m.t === BISHOP && m.shade === men[0].shade);
    }

    // Why this can't be a real chess position (the free board lets you build anything), or null
    problem() {
        const count = p => this.grid.reduce((n, x) => n + (x === p ? 1 : 0), 0);
        if (count(KING) !== 1 || count(-KING) !== 1) return 'Place both kings and Stockfish can help';
        for (let c = 0; c < 8; c++) if (Math.abs(this.grid[c]) === PAWN || Math.abs(this.grid[56 + c]) === PAWN) return 'Pawns can\'t stand on the first or last rank';
        for (const s of [WHITE, BLACK]) {
            const pawns = count(s * PAWN), extra = [[KNIGHT, 2], [BISHOP, 2], [ROOK, 2], [QUEEN, 1]].reduce((n, [t, max]) => n + Math.max(0, count(s * t) - max), 0);
            if (pawns + extra > 8) return `${sideName(s)} has more pieces than a game allows`;
        }
        if (this.inCheck(-this.toPlay)) return `${sideName(-this.toPlay)} is in check, so ${sideName(-this.toPlay)} goes next`;
        return null;
    }
}

// How the game ended, looking at every position so far; null while it goes on
function verdict(positions) {
    const p = positions[positions.length - 1], me = p.toPlay;
    if (!p.legal().length) {
        return p.inCheck() ? { winner: letterOf(-me), result: `${sideName(-me)} wins`, why: 'Checkmate.' }
            : { winner: null, result: 'A draw', why: `Stalemate: ${sideName(me)} has no legal move.` };
    }
    if (p.dead()) return { winner: null, result: 'A draw', why: 'Neither side has enough pieces left to give mate.' };
    if (p.half >= 100) return { winner: null, result: 'A draw', why: 'Fifty moves without a capture or a pawn move.' };
    const key = p.key();
    let times = 0;
    for (let j = positions.length - 1; j >= 0; j--) { if (positions[j].key() === key) times++; if (!positions[j].half) break; }
    if (times >= 3) return { winner: null, result: 'A draw', why: 'The same position came up three times.' };
    return null;
}

// Odds, the old handicap of chess: White starts without one piece
const ODDS = { none: null, pawn: 'f2', knight: 'b1', rook: 'a1', queen: 'd1' };
function startFEN(odds) {
    const p = new Position(START_FEN);
    if (ODDS[odds]) { p.grid[squareAt(ODDS[odds])] = 0; p.castle &= p.castleOnBoard(); }
    return p.fen();
}

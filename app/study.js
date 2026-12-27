// The free board: put down any pieces, move them, take them off, and ask Stockfish about any position.
// It has its own board and its own saved record (shatranj.study): the game against the computer waits untouched.
'use strict';

const Study = (() => {
    const BOARD_KEY = 'shatranj.study';
    // A step is a move by the rules { c, v }, a piece put down { put: 'N', at: 'f3' }, one taken off { off: 'f3' },
    // one carried anywhere { carry: 'g1f3' }, whose turn it is { next: 'w' }, all the pieces set out { fresh: true }, or none { clear: true }
    let parked = null; // the other game, while the free board is out
    let busy = false, timer = 0;

    const active = () => mode === 'study';
    const settle = p => { p.castle = p.castleOnBoard(); p.ep = -1; p.half = 0; p._legal = null; p.caps = { [WHITE]: [], [BLACK]: [] }; return p; };
    // The same board with the other side to play
    function withTurn(p, side) { if (p.toPlay === side) return p; const q = p.clone(); q.toPlay = side; q.ep = -1; return q; }

    // The board after one more step, or the reason it can't be done
    function after(p, step) {
        if (step.fresh) return { pos: settle(new Position(START_FEN)) };
        if (step.clear) return { pos: settle(new Position(EMPTY_FEN)) };
        if (step.next) return { pos: withTurn(p, step.next === 'b' ? BLACK : WHITE) };
        if (step.v) return withTurn(p, colorOf(step.c)).play(step.v);
        const q = p.clone(), at = squareAt(step.at || step.off);
        if (step.carry) {
            const m = readMove(step.carry);
            if (!m || !p.grid[m.from] || m.from === m.to) return { error: 'empty' };
            if (Math.abs(p.grid[m.from]) === PAWN && (m.to < 8 || m.to > 55)) return { error: 'pawn' };
            q.grid[m.to] = p.grid[m.from]; q.grid[m.from] = 0;
            return { pos: settle(q) };
        }
        if (at < 0) return { error: 'empty' };
        if (step.off) { if (!p.grid[at]) return { error: 'empty' }; q.grid[at] = 0; return { pos: settle(q) }; }
        const piece = pieceFrom(String(step.put || ' '));
        if (!piece) return { error: 'empty' };
        if (Math.abs(piece) === PAWN && (at < 8 || at > 55)) return { error: 'pawn' };
        if (Math.abs(piece) === KING) { const old = q.grid.indexOf(piece); if (old >= 0) q.grid[old] = 0; } // one king each: it moves
        q.grid[at] = piece;
        return { pos: settle(q) };
    }

    function load() {
        const steps = loadJSON(BOARD_KEY);
        epoch++; hintAt = -1; hintPending = -1; botThinking = false; sel = -1; turned = false;
        game = { start: EMPTY_FEN, human: null, moves: [], over: null };
        positions = [settle(new Position(EMPTY_FEN))]; analyses = [];
        for (const step of Array.isArray(steps) ? steps : []) {
            const r = step && typeof step === 'object' ? after(cur(), step) : {};
            if (!r.pos) break;
            game.moves.push(step); positions.push(r.pos);
        }
        view.anim = [];
        setupView();
        render();
        lookSoon();
    }

    function open() {
        if (mode !== 'offline') return;
        parked = { game, positions, analyses };
        mode = 'study';
        eng.fish.cutDeep();
        disarm($('resignBtn'));
        $('over').hidden = true; $('promo').hidden = true;
        load();
    }

    // Back to the game against the computer, exactly as it was
    function close() {
        if (!active()) return;
        clearTimeout(timer);
        eng.fish.cutDeep();
        epoch++; hintAt = -1; hintPending = -1; botThinking = false; sel = -1; turned = false;
        ({ game, positions, analyses } = parked);
        parked = null;
        mode = 'offline';
        $('promo').hidden = true;
        view.anim = [];
        setupView();
        render();
        proceed(epoch);
    }

    // ---------- the pieces ----------
    const tool = () => settings.study.tool;
    const hand = () => tool() === 'hand';

    function add(step) {
        const r = after(cur(), step);
        if (r.error) {
            if (r.error === 'pawn') say('Pawns can\'t stand on the first or last rank.');
            else if (r.error === 'check') say('That would leave the king in check.');
            else render();
            return null;
        }
        eng.fish.cutDeep();
        game.moves.push(step); positions.push(r.pos);
        hintAt = -1; hintPending = -1; sel = -1;
        saveJSON(BOARD_KEY, game.moves);
        return r;
    }
    const done = r => { if (r) { render(); lookSoon(); } };

    // Setting up: an empty square gets the chosen piece, a piece comes off
    function click(i) {
        const there = cur().grid[i], old = pieceFrom(tool()), was = Math.abs(old) === KING ? cur().grid.indexOf(old) : -1;
        const r = add(there ? { off: squareName(i) } : { put: tool(), at: squareName(i) });
        if (!r) return;
        if (there) view.removed(i, there);
        else { view.placed(i); if (was >= 0) view.removed(was, old); Sound.stone(false); }
        done(r);
    }

    // Moving: by the rules with the hand (either colour can go), anywhere while setting up. Out of the board, it comes off.
    function move(from, to) {
        const p = cur(), piece = p.grid[from], byHand = dropped;
        if (!piece) return;
        if (to < 0) { const r = add({ off: squareName(from) }); done(r); return; }
        const c = letterOf(piece), side = withTurn(p, colorOf(c));
        // While setting up, a piece that goes where the rules let it has played its move, and the turn passes.
        // Otherwise the same side would always go next, and Stockfish would judge every position with a move too many.
        if (!hand() && (side.problem() || !side.legal().some(m => m.from === from && m.to === to))) {
            const r = add({ carry: squareName(from) + squareName(to) });
            if (r) { if (!byHand) view.slid(from, to); Sound.stone(!!p.grid[to]); }
            done(r); return;
        }
        withPromotion(side, from, to, v => {
            const r = add({ c, v });
            if (r) { dropped = byHand; showMove(r, side); }
            done(r);
        });
    }

    function swap(step) { // the whole board changes at once
        const old = cur().grid, r = add(step);
        if (r) old.forEach((p, i) => { if (p && r.pos.grid[i] !== p) view.removed(i, p); });
        done(r);
    }
    const empty = () => cur().grid.every(p => !p);
    function clear() { if (!empty()) swap({ clear: true }); }
    function fresh() { if (cur().fen() !== START_FEN) { Sound.stone(false); swap({ fresh: true }); } setTool('hand'); }
    function setNext(c) { if (cur().toPlay !== (c === 'b' ? BLACK : WHITE)) done(add({ next: c })); }

    function undo() {
        if (!game.moves.length) return;
        epoch++; hintAt = -1; hintPending = -1; sel = -1;
        eng.fish.cutDeep();
        game.moves.pop(); positions.pop();
        analyses.length = Math.min(analyses.length, positions.length);
        view.anim = [];
        saveJSON(BOARD_KEY, game.moves);
        render(); lookSoon();
    }

    function setTool(t) { settings.study.tool = t; saveSettings(); sel = -1; render(); }

    // ---------- Stockfish ----------
    const askable = () => !cur().problem() && cur().legal().length > 0;
    const wanted = () => { const a = settings.aids; return a.score || a.feedback || a.best; };

    function lookSoon() { clearTimeout(timer); timer = setTimeout(look1, 250); }

    // One look at a time, always at the latest board: pieces placed quickly don't pile up
    async function look1() {
        if (!active() || busy || !engineReady() || hintPending >= 0 || !wanted() || cur().problem() || analyses[k()]) return;
        const my = epoch, at = k();
        busy = true;
        let failed = false;
        try {
            const a = await look(at, THINK.look, LINES.look, () => my === epoch);
            if (my === epoch && !(analyses[at] && analyses[at].deep)) { analyses[at] = a; render(); }
        } catch (e) { failed = !/stale/.test(e.message); engineError(e); }
        busy = false;
        if (!failed) lookSoon(); // the board may have changed meanwhile
    }

    // ---------- the panel ----------
    function statusText() {
        const p = cur(), bad = p.problem(), side = sideName(p.toPlay);
        if (!bad && !p.legal().length) return [p.inCheck() ? `Checkmate: ${sideName(-p.toPlay)} wins` : `Stalemate: ${side} has no legal move`, true];
        if (empty()) return ['An empty board. Choose a piece and click a square.', true];
        if (bad) return [bad, false];
        return [`${p.inCheck() ? 'Check. ' : ''}${side} next${hand() ? '' : ' · click a piece to take it off'}`, false];
    }

    function renderPanel() {
        document.querySelectorAll('#toolSeg button').forEach(b => b.classList.toggle('on', (b.dataset.v === 'hand') === hand()));
        document.querySelectorAll('#nextSeg button').forEach(b => b.classList.toggle('on', (b.dataset.v === 'b') === (cur().toPlay === BLACK)));
        $('palette').hidden = hand();
        document.querySelectorAll('#palette button').forEach(b => b.classList.toggle('on', b.dataset.v === tool()));
        $('studyNote').textContent = hand() ? 'Move by the rules, either colour. Drag a piece off the board to take it away.' : 'Click an empty square to place the piece, or a piece to take it off. Drag to carry one anywhere.';
        $('undoBtn').disabled = !game.moves.length;
        $('drawBtn').disabled = false;
        $('resignBtn').disabled = empty();
    }

    $('palette').innerHTML = ['KQRBNP', 'kqrbnp'].map(row => `<div>${[...row].map(ch => {
        const p = pieceFrom(ch), name = `${sideName(Math.sign(p))} ${['', 'pawn', 'knight', 'bishop', 'rook', 'queen', 'king'][Math.abs(p)]}`;
        return `<button type="button" data-v="${ch}" title="${name}" aria-label="${name}"><img src="${pieceImage(Math.abs(p), Math.sign(p), 96)}" alt=""></button>`;
    }).join('')}</div>`).join('');
    let lastPiece = hand() ? 'P' : tool();
    $('palette').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { lastPiece = b.dataset.v; setTool(b.dataset.v); } });
    $('toolSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setTool(b.dataset.v === 'hand' ? 'hand' : lastPiece); });
    $('nextSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setNext(b.dataset.v); });

    return {
        open, close, click, move, clear, fresh, undo, setTool, setNext, askable, lookSoon, statusText, renderPanel,
        canGrab: () => true,
        get hand() { return hand(); },
        ghost: () => (hand() ? 0 : pieceFrom(tool())),
        lastMove: () => { const s = game.moves[k() - 1]; return s && s.v ? readMove(s.v) : null; },
        forPiece: i => (hand() ? withTurn(cur(), Math.sign(cur().grid[i])) : null),
    };
})();

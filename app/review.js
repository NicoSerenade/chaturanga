// Going over a finished game, move by move: the one just played (alone or in a room), or one from a file.
// At every stop the board shows the best moves for whoever plays next, and the one that was really played.
// The game it was opened from waits underneath, untouched, and nothing here is saved over it.
'use strict';

const Review = (() => {
    let rec = null;     // the whole game, see record.js: rec.positions[j] is the board after j moves
    let looks = [];     // looks[j]: what Stockfish sees in rec.positions[j]
    let at = 0;         // how many moves are on the board
    let parked = null;  // what was open before
    let busy = false, timer = 0;
    let seek = 0;       // 1 or -1 while looking for the next mistake or the one before
    const kept = new Map(); // what Stockfish saw of the last games, so that coming back to one doesn't start from nothing

    const active = () => mode === 'review';
    const last = () => rec.positions.length - 1;
    const inRoom = () => active() && parked.mode === 'online';
    const keyOf = r => JSON.stringify([r.start, r.moves]);

    // ---------- opening and closing ----------
    function start(record, note) {
        if (mode === 'study') openTab('game');
        if (active()) close(true);
        if (mode === 'online' && !(game && game.over)) return;
        parked = { mode, game, positions, analyses, turned };
        rec = record;
        looks = looksOf(rec);
        clean();
        disarm($('resignBtn')); disarm($('newBtn'));
        $('over').hidden = true; $('promo').hidden = true;
        mode = 'review'; turned = false;
        at = last(); seek = 0;
        put();
        setupView();
        if (note) say(note); else render();
        work();
    }
    function clean() { epoch++; eng.fish.cutDeep(); hintAt = -1; hintPending = -1; botThinking = false; sel = -1; pre = null; view.release(); view.anim = []; }

    function looksOf(r) {
        const key = keyOf(r);
        const was = kept.get(key) || [];
        kept.delete(key); kept.set(key, was);
        if (kept.size > 4) kept.delete(kept.keys().next().value);
        return was;
    }

    // The game on the board, once it's over
    const ready = () => !!(game && game.over && game.moves.length && (mode === 'offline' || mode === 'online'));
    function recordNow() {
        const people = mode === 'online' ? Online.players() : null, L = level(), who = `${foe()}${L.maia || L.elo ? ` (${L.name})` : ''}`;
        const mine = people ? people.mine : twoPlayers() ? null : game.human;
        return {
            start: game.start, moves: game.moves.map(m => ({ ...m })), positions: positions.slice(), over: { ...game.over }, human: mine,
            names: people ? people.names : { W: mine === 'W' ? 'You' : who, B: mine === 'B' ? 'You' : who }, date: today(),
        };
    }
    const today = () => { const d = new Date(), two = x => String(x).padStart(2, '0'); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
    function open() { if (ready()) start(recordNow()); }

    // Back to whatever was there before
    function close(quiet) {
        if (!active()) return;
        clearTimeout(timer);
        clean();
        ({ mode, game, positions, analyses, turned } = parked);
        parked = null; rec = null; looks = []; seek = 0;
        setupView();
        if (quiet) return;
        render();
        if (mode === 'offline') proceed(epoch);
    }

    // ---------- moving through the game ----------
    function put() { // the shared drawing sees a game that has come this far
        game = { start: rec.start, human: rec.human, moves: rec.moves.slice(0, at), over: at === last() ? rec.over : null };
        positions = rec.positions.slice(0, at + 1);
        analyses = looks;
    }

    function go(to) {
        if (!active()) return;
        seek = 0;
        to = Math.max(0, Math.min(last(), to));
        if (to === at) return;
        const step = to - at, before = rec.positions[Math.min(at, to)], r = before.play(rec.moves[Math.min(at, to)].v);
        if (looks[at] && !looks[at].deep) eng.fish.cutDeep();
        at = to;
        view.anim = [];
        if (step === 1) { dropped = false; showMove(r, before); }
        else if (step === -1) { // the same move, backwards
            view.slid(r.move.to, r.move.from);
            if (r.rook) view.slid(r.rook.to, r.rook.from);
            if (r.taken) view.placed(r.taken.at);
        }
        put(); render(); work();
    }
    const step = d => go(at + d);

    // To the next mistake of either player (d = 1), or the one before (d = -1). It stops with the mistake about to be played.
    // What Stockfish hasn't read on the way is read first, so that none is skipped.
    function jump(d) { if (active()) { seek = d; hunt(); } }
    function ahead() {
        for (let j = at + seek; j >= 0 && j < last(); j += seek) {
            const unread = [j, j + 1].find(i => !looks[i]);
            if (unread != null) return { unread };
            if (mistakeAt(j)) return { at: j };
        }
        return null;
    }
    function hunt() {
        const found = ahead(), d = seek;
        if (found && found.at != null) { go(found.at); return; }
        if (found && canRead()) { render(); work(); return; }
        seek = 0;
        say(found ? 'Stockfish hasn\'t read that part of the game yet.' : d > 0 ? 'No more mistakes from here on.' : 'No mistakes before this move.');
    }

    // ---------- Stockfish reads the game ----------
    // One position of a game, from what is already known if possible (in a room, the host's Mac reads for its guests too)
    async function read(r, j) {
        const list = looksOf(r);
        if (!list[j]) { const a = await look(j, THINK.look, LINES.look, null, r); if (!list[j]) list[j] = a; }
        return list[j];
    }

    const canRead = () => (eng.native ? engineReady() : inRoom() && Online.connected());
    // First what is on the screen, then the rest of the game in order; with everything read, a longer look at this position
    function next() {
        const wanted = seek ? ahead() : null;
        if (wanted && wanted.unread != null) return { j: wanted.unread };
        for (const j of [at, at + 1, at - 1]) if (j >= 0 && j <= last() && !looks[j]) return { j };
        for (let j = 0; j <= last(); j++) if (!looks[j]) return { j };
        return eng.native && settings.review.best && !looks[at].deep ? { j: at, deep: true } : null;
    }

    async function work() {
        clearTimeout(timer);
        if (busy || !active() || !canRead()) return;
        const job = next(), r = rec, list = looks;
        if (!job) return;
        busy = true;
        let ok = false;
        try {
            const a = !eng.native ? await Online.askLook(job.j) : await look(job.j, job.deep ? THINK.hint : THINK.look, job.deep ? LINES.hint : LINES.look, null, r);
            // a longer look that was cut short, because another move was asked for, doesn't count
            if (a && (!job.deep || (rec === r && at === job.j))) list[job.j] = job.deep ? { ...a, deep: true } : a;
            ok = !!a;
        } catch (e) { engineError(e); }
        busy = false;
        if (!active()) return;
        if (seek && ok) hunt(); else render();
        if (ok || rec !== r) work(); else timer = setTimeout(work, 3000);
    }

    // ---------- what each move gave or took ----------
    const costAt = j => (j >= 0 && j < last() ? moveCost(j, rec.moves, rec.positions, looks) : null);

    // The move that was really played from here, among the best ones: with what it lost against the first
    function withPlayed(hints) {
        const m = active() && at < last() ? rec.moves[at] : null, a = looks[at], b = looks[at + 1];
        if (!m) return hints;
        const same = hints.find(h => h.v === m.v);
        if (same) { same.played = true; return hints; }
        if (!a || !a.moves.length || !b) return hints;
        return [...hints, { ...readMove(m.v), v: m.v, best: false, played: true, text: changeText(b, a.moves[0], rec.positions[at].toPlay) }];
    }

    // The mistakes of both players: moves that lost enough to matter
    function mistakeAt(j) {
        const f = costAt(j);
        if (!f || f.best === f.played) return null;
        const mated = f.after.mate != null && f.after.mate * f.side < 0 && f.before.mate == null; // even when all was lost already
        return f.drop >= MISTAKE || mated ? f : null;
    }
    const mistakes = () => rec.moves.map((m, j) => mistakeAt(j)).filter(Boolean);
    function lostText(f) {
        if (f.after.mate != null && f.after.mate * f.side < 0) return `#${Math.max(1, Math.abs(f.after.mate))} against`;
        if (f.before.mate != null) return `missed #${Math.abs(f.before.mate)}`;
        return f.cost != null ? `−${fmt(f.cost)}` : '';
    }

    // ---------- files ----------
    function openFile(name, bytes) {
        if (mode === 'online' || inRoom()) { say('Close the room first, then open the file.'); return; }
        let r;
        try { r = GameFile.read(GameFile.decode(bytes)); }
        catch (e) {
            say(/variant|position/.test(e.message) ? 'That file is from another kind of chess.' : 'That file has no game of chess in it. The format is PGN.');
            return;
        }
        togglePanel(true);
        start(r, r.cut ? `Read up to move ${Math.ceil(r.moves.length / 2)}: the board can't follow what comes next.` : '');
    }

    function save() {
        if (!active()) return;
        const mine = settings.online.name || 'Player', name = n => (n === 'You' ? mine : n);
        const text = GameFile.write({ ...rec, names: { W: name(rec.names.W), B: name(rec.names.B) } });
        const file = `${[name(rec.names.W) || 'White', name(rec.names.B) || 'Black'].join(' vs ').replace(/[^\p{L}\p{N} .()-]/gu, '')}${rec.date ? ` ${rec.date}` : ''}.${GameFile.extension}`;
        if (eng.native) { eng.post({ type: 'save', name: file, text }); return; }
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([text], { type: 'application/vnd.chess-pgn' })); a.download = file;
        a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    }

    // ---------- the panel ----------
    const known = () => { let n = 0; for (let j = 0; j <= last(); j++) if (looks[j]) n++; return n; };

    function statusText() {
        const all = last() + 1, n = known();
        if (seek) return [`Looking for the ${seek > 0 ? 'next' : 'previous'} mistake… ${n} of ${all} positions read`, false];
        if (at === last()) return [`${rec.over.result}. ${rec.over.why || ''}`.trim(), true];
        if (n < all) return [canRead() ? `Stockfish is reading the game… ${n} of ${all}` : '', false];
        return [cur().inCheck() ? 'Check.' : '', false];
    }

    const count = list => ['W', 'B'].map(c => `${sideName(c)} ${list.filter(f => f.color === c).length}`).join(', ');

    let listKey = '';
    function renderPanel() {
        if (!active()) return;
        const chip = c => `<span class="chip ${c === 'B' ? 'b' : 'w'}"></span>`, n = known();
        $('reviewWho').innerHTML = ['W', 'B'].map(c => `<span>${chip(c)}${esc(rec.names[c] || sideName(c))}</span>`).join('');
        $('reviewResult').textContent = rec.over.result;
        $('stepAt').textContent = `${at} / ${last()}`;
        $('stepFirst').disabled = $('stepBack').disabled = at === 0;
        $('stepNext').disabled = $('stepLast').disabled = at === last();
        $('reviewBest').checked = settings.review.best;
        $('lossBox').hidden = !settings.aids.feedback;
        const list = mistakes(), key = JSON.stringify([at, n, last(), list.map(f => [f.at, lostText(f)])]);
        if (key === listKey) return;
        listKey = key;
        $('lossNote').textContent = n <= last() ? `Stockfish has read ${n} of ${last() + 1} positions.` : list.length ? `${count(list)}. The numbers are pawns lost. Click one to see it.` : 'No serious mistakes.';
        $('losses').innerHTML = list.map(f => {
            const p = rec.positions[f.at];
            return `<button type="button" data-j="${f.at}"${f.at === at ? ' class="on"' : ''}>${chip(f.color)}<i>${p.full}</i><b>${esc(p.san(f.played))}</b><span>${lostText(f)}</span></button>`;
        }).join('');
        const box = $('losses'), on = box.querySelector('.on'); // the list follows the board
        if (on) box.scrollTop += on.getBoundingClientRect().top - box.getBoundingClientRect().top - (box.clientHeight - on.offsetHeight) / 2;
    }

    function toggleBest() { settings.review.best = !settings.review.best; saveSettings(); render(); work(); }

    $('losses').addEventListener('click', e => { const b = e.target.closest('button'); if (b) go(+b.dataset.j); });
    $('stepFirst').onclick = () => go(0);
    $('stepBack').onclick = () => step(-1);
    $('stepNext').onclick = () => step(1);
    $('stepLast').onclick = () => go(last());
    $('reviewBest').onchange = toggleBest;
    $('reviewSave').onclick = save;
    $('reviewClose').onclick = () => close();
    $('reviewBtn').onclick = $('overReview').onclick = open;
    $('openFile').onclick = () => eng.post({ type: 'open' });

    // ← and → move by one, ↑ and ↓ go to the next mistake and the one before. Also the mouse's back and forward buttons (in the Mac app they arrive through the window, see main.swift)
    document.addEventListener('keydown', e => {
        if (!active() || About.isOpen || e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== 'checkbox') return;
        const act = { ArrowLeft: () => step(-1), ArrowRight: () => step(1), ArrowUp: () => jump(1), ArrowDown: () => jump(-1) }[e.key];
        if (act) { act(); e.preventDefault(); }
    });
    for (const type of ['mousedown', 'mouseup', 'auxclick']) addEventListener(type, e => {
        if (!active() || (e.button !== 3 && e.button !== 4)) return;
        e.preventDefault(); // the browser would leave the page
        if (type === 'mousedown') step(e.button === 3 ? -1 : 1);
    });
    // A file dropped on the window
    addEventListener('dragover', e => e.preventDefault());
    addEventListener('drop', e => {
        e.preventDefault();
        const f = e.dataTransfer && e.dataTransfer.files[0];
        if (f && eng.native && f.size < 4e6) f.arrayBuffer().then(b => openFile(f.name, new Uint8Array(b)));
    });

    return {
        open, close, go, step, jump, openFile, save, ready, work, read, toggleBest, withPlayed, statusText, renderPanel,
        cost: () => costAt(at),
        get active() { return active(); }, get inRoom() { return inRoom(); }, get at() { return at; }, get length() { return last(); }, get record() { return rec; },
    };
})();

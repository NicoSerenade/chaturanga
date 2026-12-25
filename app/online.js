// Shatranj online: a room on this Mac (host) that friends join from a link in their browser.
// Every link lets one person in. Inside, each one chooses White, Black or teacher, and can change without leaving.
// Or the host plays the computer alone, as always, and teachers watch from a link ("sharing"):
// the game stays on this Mac, and the room only mirrors it.
// The host's Stockfish reads every position. Only teachers get to see it: the players have to think.
'use strict';

const Online = (() => {
    const O = {
        isHost: false, myColor: null, status: 'off', why: '',
        room: null, receivedAt: 0, url: null, local: null,
        ws: null, retry: null, seat: null, created: false, closing: false, sent: -1, dropped: false, overShown: false,
        sharing: false, sharedGame: '', sharedLooks: [], hintFor: -1,
    };

    const send = obj => { if (O.ws && O.ws.readyState === 1) O.ws.send(JSON.stringify(obj)); };
    const started = () => !!(O.room && O.room.started);
    const teacher = () => !!(O.room && O.room.you.teacher);
    const seatOf = c => O.room && O.room.seats[c];
    const others = () => (O.room ? O.room.people.filter(p => p.id !== O.room.you.id) : []);
    const nameAt = c => (seatOf(c) ? seatOf(c).name : sideName(c));

    // ---------- connection ----------
    function connect(url, hello) {
        let ws;
        try { ws = new WebSocket(url); } catch { O.status = 'reconnecting'; scheduleRetry(); return; }
        O.ws = ws;
        ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', ...hello }));
        ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } onMsg(m); };
        ws.onclose = () => {
            if (O.ws !== ws) return;
            O.ws = null;
            if (O.closing || ['denied', 'closed', 'replaced', 'error'].includes(O.status)) { render(); return; }
            O.status = 'reconnecting'; render();
            scheduleRetry();
        };
    }
    function scheduleRetry() { clearTimeout(O.retry); O.retry = setTimeout(reconnect, 2000); }
    function reconnect() {
        if (O.closing) return;
        if (O.isHost) { if (O.local) connect(`ws://127.0.0.1:${O.local.port}/ws`, { seat: O.local.secret }); }
        else if (O.seat) connect(guestUrl(), { seat: O.seat });
    }
    const guestUrl = () => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
    setInterval(() => send({ t: 'ping' }), 20000);

    // Messages from the Mac app (the room server and the tunnel)
    window.__online = evt => {
        if (!O.isHost) return;
        if (evt.state === 'local') { O.local = evt; connect(`ws://127.0.0.1:${evt.port}/ws`, { seat: evt.secret }); }
        else if (evt.state === 'public') { O.url = evt.url.replace(/\/$/, ''); render(); }
        else if (evt.state === 'error') { O.status = 'error'; O.why = evt.why || ''; render(); }
        else if (evt.state === 'stopped' && (mode === 'online' || O.sharing) && !O.closing) { O.status = 'error'; O.why = 'stopped'; render(); }
    };

    function onMsg(m) {
        switch (m.t) {
            case 'welcome':
                O.status = 'ready';
                if (O.isHost && !O.created) { const g = Study.parkedGame || game; O.created = true; send(O.sharing ? { t: 'create', vsAI: true, ai: foe(), hostColor: g.human } : { t: 'create', hostColor: settings.online.color, ...boardMessage() }); }
                if (settings.online.name) send({ t: 'name', name: settings.online.name });
                O.sharedGame = ''; O.sharedLooks = []; // send the game again after a lost connection
                break;
            case 'seat':
                O.seat = m.secret;
                try { localStorage.setItem('shatranj.seat', m.secret); } catch {}
                history.replaceState(null, '', location.pathname); // the link has done its job
                break;
            case 'denied':
                O.status = 'denied'; O.why = m.why;
                if (!O.isHost && m.why !== 'used' && m.why !== 'full') { try { localStorage.removeItem('shatranj.seat'); } catch {} }
                break;
            case 'closed': O.status = 'closed'; break;
            case 'replaced': O.status = 'replaced'; break;
            case 'invite': eng.post({ type: 'copy', text: `${O.url}/#join=${m.token}` }); return;
            case 'state': if (O.sharing) { O.room = m; break; } applyState(m); return;
            case 'analysis': {
                if (O.sharing) return; // it came from here
                if (!game || m.k > k()) return;
                const old = analyses[m.k];
                if (!old || m.deep || !old.deep) analyses[m.k] = Object.assign(m.data, { deep: !!m.deep });
                if (m.deep && hintPending === m.k) hintPending = -1;
                break;
            }
            case 'hint-request': if (O.sharing) shareHint(m.k); else if (O.isHost) hostHint(m.k); return;
            default: return;
        }
        render();
    }

    function applyState(m) {
        const prev = game && O.room ? game.moves : null, moves = m.game.moves;
        const sameGame = !!(prev && O.room.game.start === m.game.start && prev.every((x, i) => i >= moves.length || x.v === moves[i].v));
        const appended = sameGame && moves.length === prev.length + 1, unchanged = sameGame && moves.length === prev.length;
        const had = O.room && O.room.you.role;
        O.room = m; O.receivedAt = Date.now();
        O.myColor = m.you.color;
        if (had !== m.you.role) { hintAt = -1; hintPending = -1; sel = -1; O.sent = -1; turned = false; $('promo').hidden = true; }
        if (!m.you.teacher && !O.isHost) analyses = []; // players keep nothing of what Stockfish saw
        if (O.isHost && m.you.role && settings.online.color !== m.you.role) { settings.online.color = m.you.role; saveSettings(); }
        if (!sameGame) { analyses = []; epoch++; }
        else if (!appended && !unchanged) { analyses = analyses.slice(0, Math.min(analyses.length, moves.length + 1)); epoch++; hintAt = -1; hintPending = -1; }
        game = { start: m.game.start, moves: moves.map(x => ({ c: x.c, v: x.v })), over: m.game.over, human: O.myColor || 'W' };
        if (appended) {
            const before = cur(), r = before.play(moves[moves.length - 1].v);
            if (r.pos) { positions.push(r.pos); dropped = O.dropped; O.dropped = false; showMove(r, before); } else rebuild();
            hintAt = -1; hintPending = -1; sel = -1;
        } else if (!unchanged) { view.anim = []; $('promo').hidden = true; rebuild(); }
        if (!unchanged) { O.sent = -1; O.dropped = false; }
        setupView();
        if (m.game.over && !O.overShown) { O.overShown = true; showOver(m.game.over.result, overText(m.game.over)); }
        if (!m.game.over) { O.overShown = false; $('over').hidden = true; }
        if (O.isHost) hostWork();
        render();
    }

    function overText(over) {
        const me = O.room.you.id, p = over.players || {}; // whoever played it, even if they changed seats since
        if (!over.winner || O.room.vsAI || (p.B !== me && p.W !== me)) return over.why || '';
        return `${over.why || ''} ${p[over.winner] === me ? 'You win.' : 'Well played.'}`.trim();
    }

    // ---------- the host: open and close the room ----------
    function boardMessage() {
        const s = settings.online, t = s.time;
        return {
            odds: s.odds,
            time: { system: t.system, main: Math.round(t.main * 60e3), inc: Math.round(t.inc * 1e3), delay: Math.round(t.delay * 1e3), moves: t.moves, second: Math.round(t.second * 60e3) },
        };
    }

    function openRoom() {
        if (!eng.native || mode === 'online') return;
        if (O.sharing) stopSharing();
        Object.assign(O, { isHost: true, myColor: null, status: 'starting', why: '', room: null, url: null, local: null, created: false, closing: false, sent: -1, overShown: false });
        mode = 'online';
        epoch++; hintAt = -1; hintPending = -1; botThinking = false; sel = -1; turned = false; view.anim = [];
        $('over').hidden = true;
        const s = settings.online;
        game = { start: startFEN(s.odds), human: s.color === 'B' ? 'B' : 'W', moves: [], over: null };
        analyses = [];
        rebuild();
        setupView();
        eng.post({ type: 'online-start' });
        render();
    }

    function shutRoom() {
        O.closing = true;
        clearTimeout(O.retry);
        if (O.ws) { const ws = O.ws; O.ws = null; try { ws.close(); } catch {} }
        eng.post({ type: 'online-stop' });
        Object.assign(O, { isHost: false, myColor: null, status: 'off', room: null, url: null, local: null, sharing: false });
    }

    function closeRoom() {
        shutRoom();
        settings.tab = 'friends'; saveSettings();
        backToOffline();
    }

    // ---------- alone against the computer, with a teacher watching ----------
    function startSharing() {
        if (!eng.native || mode !== 'offline' || O.sharing || !game) return;
        Object.assign(O, { isHost: true, sharing: true, status: 'starting', why: '', room: null, url: null, local: null, created: false, closing: false, sharedGame: '', sharedLooks: [], hintFor: -1 });
        eng.post({ type: 'online-start' });
        render();
    }
    function stopSharing() { shutRoom(); render(); }

    // Runs after every render: sends whatever changed in the game, and what Stockfish saw
    function share() {
        renderTeacherBox();
        if (!O.sharing || !O.created || !O.ws || O.ws.readyState !== 1 || !game) return;
        const msg = {
            t: 'sync', start: game.start, moves: game.moves, hostColor: game.human, ai: foe(),
            over: game.over ? { winner: game.over.winner, result: game.over.result, why: game.over.why } : null,
        };
        const sig = JSON.stringify(msg);
        if (sig !== O.sharedGame) { O.sharedGame = sig; send(msg); }
        for (let j = Math.max(0, k() - 2); j <= k(); j++) {
            const a = analyses[j];
            if (a && O.sharedLooks[j] !== a) { O.sharedLooks[j] = a; send({ t: 'analysis', k: j, data: a, deep: !!a.deep }); }
        }
    }

    // The teacher asks for a hint: the answer goes to the teacher, without showing it on this board
    function shareHint(at) {
        if (at !== k() || !isHumanTurn() || !engineReady() || O.hintFor === at || (analyses[at] && analyses[at].deep)) return;
        const my = epoch;
        O.hintFor = at;
        deepAnalyze(at).then(a => { if (my === epoch) analyses[at] = a; }).catch(engineError)
            .finally(() => { O.hintFor = -1; render(); });
    }

    function renderTeacherBox() {
        const on = O.sharing, here = others().filter(p => p.online && p.id !== 'ai'), left = others().some(p => !p.online);
        const names = here.map(p => p.name).join(', ');
        $('teacherNote').textContent = !on ? 'A teacher opens a link, watches this game with Stockfish and shows you moves on the board. You can invite up to five.'
            : O.status === 'error' ? (/stopped/.test(O.why) ? 'The link stopped working. Stop sharing and invite again.' : errorText(O.why))
            : here.length ? 'Moves and rings in vermilion are theirs. They vanish when a real move is played.'
            : left ? 'Your teacher left. The same browser can come back, or copy a new link.'
            : 'Each link lets one teacher in. You can keep playing meanwhile.';
        $('teacherLink').hidden = !on || O.status === 'error';
        $('teacherHere').textContent = here.length ? `Here: ${names}` : 'For a teacher';
        $('copyTeacher').hidden = !O.url;
        $('teacherState').hidden = !!O.url;
        const b = $('inviteTeacher');
        if (!b.classList.contains('armed')) b.textContent = on ? 'Stop sharing' : 'Invite a teacher';
    }

    // Every click makes a new link, for one more person
    function copyLink(e) {
        const b = e.currentTarget;
        send({ t: 'invite' });
        b.textContent = 'Copied'; clearTimeout(b._c); b._c = setTimeout(() => { b.textContent = 'Copy a link'; }, 1600);
    }
    $('copyTeacher').onclick = copyLink;
    $('copyInvite').onclick = copyLink;
    $('inviteTeacher').onclick = e => {
        if (!O.sharing) startSharing();
        else if (others().some(p => p.online && p.id !== 'ai')) arm(e.currentTarget, 'The link will stop. Sure?', stopSharing);
        else stopSharing();
    };

    // ---------- the host's Stockfish works for the teachers ----------
    const teachersHere = () => !!(O.room && O.room.people.some(p => p.role === 'T' && p.online));

    function hostWork() {
        if (!engineReady() || !game || !O.room || !teachersHere()) return;
        const my = epoch;
        for (const at of [k() - 1, k()]) {
            if (at < 0 || analyses[at] || O.looking === `${my}.${at}`) continue;
            O.looking = `${my}.${at}`;
            look(at, THINK.look, LINES.look, () => my === epoch && mode === 'online')
                .then(a => { if (my === epoch && mode === 'online') send({ t: 'analysis', k: at, data: a }); }).catch(engineError);
        }
    }

    function hostHint(at) {
        if (!engineReady() || at !== k() || O.hintFor === at || (analyses[at] && analyses[at].deep)) return;
        const my = epoch;
        O.hintFor = at;
        deepAnalyze(at).then(a => { if (my === epoch && mode === 'online') send({ t: 'analysis', k: at, data: a, deep: true }); }).catch(engineError)
            .finally(() => { O.hintFor = -1; });
    }

    // ---------- the guest ----------
    function startGuest() {
        mode = 'online';
        O.isHost = false;
        try { O.seat = localStorage.getItem('shatranj.seat'); } catch {}
        const m = location.hash.match(/join=([\w-]{16,64})/);
        if (m) { O.status = 'connecting'; connect(guestUrl(), { join: m[1], seat: O.seat }); } // someone who comes back with a used link keeps their place
        else if (O.seat) { O.status = 'connecting'; connect(guestUrl(), { seat: O.seat }); }
        else O.status = 'nolink';
        render();
    }

    // ---------- playing ----------
    function myTurn() {
        return !!(O.room && O.status === 'ready' && O.room.started && game && !game.over && O.myColor
            && letterOf(cur().toPlay) === O.myColor && O.sent !== k());
    }

    function move(v) {
        if (!myTurn()) return;
        const r = cur().play(v);
        if (r.error) { illegal(r.error); return; }
        O.sent = k(); O.dropped = dropped;
        send({ t: 'move', v });
        render();
    }

    function teach(v) { if (teacher() && started()) send({ t: 'teach', v }); }
    function resign() { if (O.myColor && started() && !game.over) send({ t: 'resign' }); }
    function draw() { if (O.myColor && started() && !game.over && O.room.drawAsk !== O.myColor) send({ t: 'draw-ask' }); }
    function undo() {
        if (!O.room || !O.myColor || game.over) return;
        if (O.room.undoAsk === O.myColor) send({ t: 'undo-cancel' });
        else if (!O.room.undoAsk && game.moves.some(m => m.c === O.myColor)) send({ t: 'undo-ask' });
    }
    function clearTeach() { send({ t: 'teach-clear' }); }
    function chooseRole(b) {
        const want = b.dataset.v, r = O.room;
        if (!r || r.you.role === want) return;
        const go = () => send({ t: 'role', role: want });
        if (O.myColor && r.started && game.moves.length && !game.over) arm(b, 'Sure?', go); else go(); // don't leave a game by accident
    }
    function newRoomGame() { send({ t: 'new-game', ...boardMessage() }); }
    function rematch() { if (O.isHost) send({ t: 'rematch' }); $('over').hidden = true; }

    function requestHint(at) {
        if (!teacher()) return;
        hintPending = at;
        if (O.isHost) hostHint(at); else send({ t: 'hint-request', k: at });
        render();
    }

    function teachMarks() {
        if (!O.room || !game || O.room.game.start !== game.start || O.room.game.moves.length !== k()) return null;
        return O.room.teach.map(v => { const m = readMove(v); return m ? { from: m.from, to: m.to } : { to: squareAt(v) }; });
    }

    // ---------- words on the page ----------
    function errorText(why) {
        if (/node/.test(why)) return 'Rooms need Node.js. In Terminal: brew install node';
        if (/cloudflared-missing/.test(why)) return 'Rooms need cloudflared. In Terminal: brew install cloudflared';
        if (/tunnel/.test(why)) return 'Could not open the internet link. Check the connection and try again.';
        if (/stopped/.test(why)) return 'The room stopped. Close it and open a new one.';
        return 'Something went wrong with the room. Close it and try again.';
    }

    function statusText() {
        switch (O.status) {
            case 'starting': return ['Opening the room…', true];
            case 'error': return [errorText(O.why), true];
            case 'connecting': return ['Joining the room…', true];
            case 'denied': return [O.why === 'used' ? 'This invitation was already used. Ask for a new link.' : O.why === 'full' ? 'The room is full. Try again when someone leaves.' : 'This room is closed.', true];
            case 'closed': return ['The host closed the room.', true];
            case 'replaced': return ['This seat was opened on another device.', true];
            case 'reconnecting': return ['Connection lost. Reconnecting…', true];
            case 'nolink': return ['This board opens from an invitation link.', true];
        }
        if (!O.room || !game) return ['Opening the room…', true];
        if (game.over) return [`${game.over.result}. ${overText(game.over)}`.trim(), true];
        if (!O.room.you.role) return ['Choose what you are: White, Black or teacher', true];
        if (!O.room.started) {
            const free = ['W', 'B'].filter(c => !seatOf(c));
            return [free.length === 2 ? 'Waiting for two players' : `Waiting for someone to play ${sideName(free[0])}`, true];
        }
        const check = cur().inCheck() ? 'Check. ' : '';
        if (O.myColor && O.room.undoAsk && O.room.undoAsk !== O.myColor) return [`${nameAt(O.room.undoAsk)} asks to take back a move`, true];
        if (O.myColor && O.room.drawAsk && O.room.drawAsk !== O.myColor) return [`${nameAt(O.room.drawAsk)} offers a draw`, true];
        if (teacher()) return [`${check}${sideName(cur().toPlay)} to play · move a piece to show an idea, or click a square to ring it`, false];
        if (myTurn()) return [`${check}Your move${!k() && O.room.time.system !== 'none' ? ' · the clock starts when White plays' : ''}`, false];
        return [`${check}${nameAt(letterOf(cur().toPlay))} is thinking…`, false];
    }

    function turnText() {
        if (!started()) return 'Waiting for players';
        if (!O.myColor) return `${sideName(cur().toPlay)} to play`;
        return myTurn() || (O.sent === k() && letterOf(cur().toPlay) === O.myColor) ? 'Your move' : 'Opponent to play';
    }

    // ---------- clocks ----------
    const mmss = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
    function clock(c) {
        const r = O.room; if (!r || r.time.system === 'none') return null;
        const t = r.time, kk = r.clocks[c];
        const e = r.running === c ? r.elapsed + (Date.now() - O.receivedAt) : r.turn === c ? r.elapsed : 0; // a waiting clock keeps what it had
        const left = kk.main - (t.system === 'delay' ? Math.max(0, e - t.delay) : e), out = { main: mmss(left), low: left < 30e3 };
        if (t.system === 'fischer') out.extra = `+${t.inc / 1000} s`;
        if (t.system === 'delay') out.extra = `${t.delay / 1000} s free`;
        if (t.system === 'classical') out.extra = kk.played < t.moves ? `${t.moves - kk.played} moves, then +${t.second / 60e3} min` : t.inc ? `+${t.inc / 1000} s` : '';
        return out;
    }

    function renderClocks() {
        if (!O.room) return;
        let line = [];
        for (const c of ['W', 'B']) {
            const el = document.querySelector(`#roomBox [data-clock="${c}"]`), k2 = clock(c);
            if (el) {
                el.textContent = k2 ? k2.main : '';
                el.classList.toggle('low', !!(k2 && k2.low));
                const ex = document.querySelector(`#roomBox [data-extra="${c}"]`);
                if (ex) ex.textContent = k2 && k2.extra ? k2.extra : '';
            }
            if (k2) line.push(`<span class="${O.room.running === c ? 'run' : ''}"><i class="chip ${c === 'B' ? 'b' : 'w'}"></i>${k2.main}</span>`);
        }
        $('clockline').innerHTML = line.join('');
        document.querySelectorAll('#roomBox .seat').forEach(s => s.classList.toggle('run', O.room.running === s.dataset.c));
    }
    setInterval(() => { if (mode === 'online' && O.room && O.room.running) renderClocks(); }, 250);

    function renderPanel() {
        const r = O.room, you = r && r.you;
        const label = p => `${esc(p.name)}${p.id === you.id ? ' <small>(you)</small>' : ''}`;
        const dot = p => `<span class="dot ${p.online ? 'on' : ''}" title="${p.online ? 'Connected' : 'Not connected'}"></span>`;
        let h = '';
        if (r) {
            h += '<div class="seats">';
            for (const c of ['W', 'B']) {
                const p = seatOf(c);
                h += `<div class="seat" data-c="${c}"><i class="chip ${c === 'B' ? 'b' : 'w'}"></i><span class="who${p ? '' : ' free'}">${p ? label(p) : 'Free'}</span>${p ? dot(p) : ''}`
                    + `<span class="clk"><b data-clock="${c}"></b><small data-extra="${c}"></small></span></div>`;
            }
            const rest = r.people.filter(p => p.role !== 'B' && p.role !== 'W' && p.online);
            rest.forEach((p, j) => {
                h += `<div class="seat${j ? '' : ' teacher-seat'}"><span class="${p.role ? 'brush' : 'brush none'}"></span><span class="who">${label(p)}</span>${dot(p)}`
                    + `<span class="clk"><small>${p.role ? 'Teacher' : 'Choosing…'}</small></span></div>`;
            });
            h += '</div>';
            const ask = (who, what, yes, act) => `<div class="ask"><p>${esc(nameAt(who))} ${what}</p><button type="button" class="small-btn" data-act="${act}-yes">${yes}</button><button type="button" class="small-btn ghost" data-act="${act}-no">Decline</button></div>`;
            if (O.myColor && !game.over) {
                if (r.undoAsk && r.undoAsk !== O.myColor) h += ask(r.undoAsk, 'asks to take back the last move.', 'Allow', 'undo');
                if (r.drawAsk && r.drawAsk !== O.myColor) h += ask(r.drawAsk, 'offers a draw.', 'Accept', 'draw');
            }
            if (teacher()) h += '<p class="sub">Move any piece to show an idea, or click a square to ring it; do it again to take it away. Everyone sees it, until a real move is played.</p>';
        }
        $('roomBox').innerHTML = h;
        renderClocks();

        // who I am: a seat is free when nobody has it, or when its player is gone
        $('roleBox').hidden = !r;
        $('roleRow').hidden = !!(r && r.vsAI);
        document.querySelectorAll('#roleSeg button').forEach(b => {
            const v = b.dataset.v, s = v === 'T' ? null : seatOf(v), taken = !!(s && s.online && s.id !== you.id);
            b.classList.toggle('on', !!you && you.role === v);
            b.disabled = taken;
            b.title = taken ? `${s.name} is playing ${sideName(v)}` : '';
        });
        $('roleNote').textContent = !r || r.vsAI ? '' : you.role ? 'You can change at any time. Only teachers have Stockfish.' : 'Choose to begin. Only teachers have Stockfish.';
        if (document.activeElement !== $('myName')) $('myName').value = settings.online.name;
        $('myName').placeholder = you ? (r.people.find(p => p.id === you.id) || {}).name || '' : '';

        // the host's links and the next game
        $('copyInvite').hidden = !O.url; $('inviteState').hidden = !!O.url;
        $('peopleCount').textContent = r ? `${r.people.filter(p => p.online).length} of ${r.max} here` : '';
        $('overNew').hidden = !O.isHost;
        $('overNew').textContent = O.isHost ? 'Play again, colours swapped' : 'New game';
    }

    $('roomBox').addEventListener('click', e => {
        const b = e.target.closest('[data-act]'); if (!b) return;
        const [what, answer] = b.dataset.act.split('-');
        send({ t: `${what}-answer`, ok: answer === 'yes' });
    });

    function renderButtons() {
        const tch = teacher(), over = !game || game.over;
        $('hintBtn').disabled = !tch || !started() || over;
        const db = $('drawBtn'), asked = O.room && O.room.drawAsk;
        db.textContent = O.myColor && asked === O.myColor ? 'Offered…' : 'Draw';
        db.title = 'Offer a draw';
        db.disabled = !O.myColor || !started() || over || !game.moves.length || asked === O.myColor;
        $('undoBtn').disabled = tch || !started() || over || !O.myColor || !(O.room.undoAsk === O.myColor || (!O.room.undoAsk && game.moves.some(m => m.c === O.myColor)));
        $('undoBtn').textContent = O.myColor && O.room && O.room.undoAsk === O.myColor ? 'Asked…' : 'Undo';
        const rb = $('resignBtn');
        if (!rb.classList.contains('armed')) rb.textContent = tch ? 'Clear' : 'Resign';
        rb.disabled = tch ? !(O.room && O.room.teach.length) : (!started() || over || !O.myColor);
    }

    // ---------- the form to open a room ----------
    function renderForm() {
        const s = settings.online, t = s.time, inRoom = mode === 'online', b = $('openRoom');
        $('roomFormTitle').textContent = inRoom ? 'Next game' : 'Open a room';
        $('roomFormNote').textContent = inRoom ? 'Everyone stays in the room, in the same seats.' : 'Friends join from a link in any browser. Inside, each one chooses to play or to be a teacher, and can change between games.';
        if (!b.classList.contains('armed')) b.textContent = inRoom ? 'Start a new game' : 'Open the room';
        b.disabled = inRoom && !O.room;
        $('roomOdds').value = s.odds;
        $('roomOddsNote').textContent = oddsNote(s.odds);
        $('timeSystem').value = t.system;
        for (const [id, key] of [['tMain', 'main'], ['tInc', 'inc'], ['tDelay', 'delay'], ['tMoves', 'moves'], ['tSecond', 'second']]) if (document.activeElement !== $(id)) $(id).value = t[key];
        document.querySelectorAll('[data-for]').forEach(el => { el.hidden = !el.dataset.for.split(' ').includes(t.system); });
        const notes = {
            none: 'No clock: take all the time you like.',
            fischer: 'Each move you play adds a few seconds to your clock.',
            delay: 'The first seconds of each move are free. Unused ones are not saved.',
            classical: 'More time arrives after a number of moves, as in tournaments.',
            absolute: 'One amount of time for the whole game.',
        };
        $('timeNote').textContent = notes[t.system];
    }
    $('roomOdds').onchange = e => { settings.online.odds = e.target.value; saveSettings(); renderForm(); };
    $('timeSystem').onchange = e => { settings.online.time.system = e.target.value; saveSettings(); renderForm(); };
    for (const [id, key, lo, hi] of [['tMain', 'main', 1, 180], ['tInc', 'inc', 0, 180], ['tDelay', 'delay', 0, 60], ['tMoves', 'moves', 10, 80], ['tSecond', 'second', 1, 180]]) {
        $(id).onchange = e => { const v = Math.min(hi, Math.max(lo, +e.target.value || lo)); settings.online.time[key] = v; saveSettings(); renderForm(); };
    }
    $('openRoom').onclick = e => {
        if (mode !== 'online') openRoom();
        else if (game && game.moves.length && !game.over) arm(e.currentTarget, 'This ends the game. Again?', newRoomGame);
        else newRoomGame();
    };
    $('roleSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (b) chooseRole(b); });
    $('myName').onchange = e => { settings.online.name = e.target.value.trim().slice(0, 20); saveSettings(); send({ t: 'name', name: settings.online.name }); };
    $('myName').onkeydown = e => { if (e.key === 'Enter') e.target.blur(); };
    $('closeRoom').onclick = e => arm(e.currentTarget, 'Close it for everyone?', closeRoom);
    renderForm();

    return {
        get myColor() { return O.myColor; }, get teacher() { return teacher(); },
        // whose moves the teacher follows when the other side is the computer
        get student() { const s = O.room && O.room.vsAI && O.room.seats; return s && s.B ? (s.B.id === 'host' ? 'B' : 'W') : null; },
        share, startSharing, stopSharing,
        started, myTurn, move, teach, draw, resign, undo, rematch, clearTeach, requestHint, teachMarks,
        statusText, turnText, renderForm, renderPanel, renderButtons, startGuest,
        engineReady: () => { O.looking = ''; hostWork(); },
    };
})();

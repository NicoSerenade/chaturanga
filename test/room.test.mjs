// The room server: links, roles, moves, clocks, draws, and above all that no player ever receives anything
// from Stockfish. Run: node --test test/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SECRET = 'x'.repeat(64), here = p => fileURLToPath(new URL(p, import.meta.url));
const sleep = ms => new Promise(r => setTimeout(r, ms));

class Person {
    constructor(port, hello) {
        this.log = [];
        this.ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
        this.ws.onopen = () => this.send({ t: 'hello', ...hello });
        this.ws.onmessage = e => this.log.push(JSON.parse(e.data));
    }
    send(m) { this.ws.send(JSON.stringify(m)); }
    last(t) { return this.log.filter(m => m.t === t).at(-1); }
    get state() { return this.last('state'); }
    async until(ok, what) { for (let i = 0; i < 200; i++) { try { if (ok(this.state, this)) return this.state; } catch {} await sleep(10); } assert.fail('never happened: ' + what); }
}

async function room(t, create = {}) {
    const p = spawn(process.execPath, [here('../server/server.mjs')], { env: { CHATURANGA_WEB: here('../app'), CHATURANGA_HOST_SECRET: SECRET }, stdio: ['pipe', 'pipe', 'inherit'] });
    const people = [];
    t.after(() => { people.forEach(x => x.ws.close()); p.kill(); });
    const port = await new Promise(r => p.stdout.on('data', d => { const m = /READY (\d+)/.exec(d); if (m) r(+m[1]); }));
    const add = hello => { const x = new Person(port, hello); people.push(x); return x; };
    const host = add({ seat: SECRET });
    await host.until((s, x) => x.last('welcome'), 'welcome');
    host.send({ t: 'create', hostColor: 'W', odds: 'none', time: { system: 'none' }, ...create });
    await host.until(s => s, 'state');
    const invite = async role => {
        const n = host.log.filter(m => m.t === 'invite').length;
        host.send({ t: 'invite' });
        await host.until((s, x) => x.log.filter(m => m.t === 'invite').length > n, 'invite');
        const token = host.last('invite').token, x = add({ join: token });
        x.token = token;
        await x.until(s => s, 'guest state');
        if (role) { x.send({ t: 'role', role }); await x.until(s => s.you.role === role, 'role'); }
        return x;
    };
    return { host, invite, add, port };
}
const LOOK = { moves: [{ v: 'e2e4', cp: 0.3, mate: null, win: 0.53 }], cp: 0.3, mate: null, win: 0.53, depth: 15 };
async function play(host, guest, ...moves) {
    for (const v of moves) {
        const n = host.state.game.moves.length;
        (n % 2 ? guest : host).send({ t: 'move', v });
        await host.until(s => s.game.moves.length === n + 1, v); await guest.until(s => s.game.moves.length === n + 1, v);
    }
}

test('only teachers receive what Stockfish sees', async t => {
    const { host, invite } = await room(t);
    const black = await invite('B'), teacher = await invite('T'), unsure = await invite();
    host.send({ t: 'analysis', k: 0, data: LOOK });
    await teacher.until((s, x) => x.last('analysis'), 'analysis');
    black.send({ t: 'hint-request', k: 0 }); unsure.send({ t: 'hint-request', k: 0 });
    await play(host, black, 'e2e4');
    assert.equal(host.last('hint-request'), undefined);
    teacher.send({ t: 'hint-request', k: 1 });
    await host.until((s, x) => x.last('hint-request'), 'hint request');
    for (const x of [black, unsure]) { assert.equal(x.last('analysis'), undefined); assert.ok(!/0\.53|"win"/.test(JSON.stringify(x.log))); }
    // a guest who becomes a teacher gets it from then on
    unsure.send({ t: 'role', role: 'T' });
    await unsure.until((s, x) => x.last('analysis'), 'analysis for the new teacher');
});
test('a link works once, and the seat comes back', async t => {
    const { host, invite, add } = await room(t);
    const black = await invite('B');
    const thief = add({ join: black.token });
    await thief.until((s, x) => x.last('denied'), 'denied');
    assert.equal(thief.last('denied').why, 'used');
    black.ws.close();
    await host.until(s => !s.seats.B.online, 'left');
    const back = add({ seat: black.last('seat').secret });
    await back.until(s => s.you.color === 'B', 'back in the seat');
});
test('moves follow the rules, and checkmate ends the game', async t => {
    const { host, invite } = await room(t);
    const black = await invite('B'), teacher = await invite('T');
    black.send({ t: 'move', v: 'e7e5' }); host.send({ t: 'move', v: 'e2e5' }); teacher.send({ t: 'move', v: 'e2e4' });
    await play(host, black, 'f2f3', 'e7e5', 'g2g4');
    assert.deepEqual(host.state.game.moves.map(m => m.v), ['f2f3', 'e7e5', 'g2g4']);
    await play(host, black, 'd8h4');
    assert.equal(host.state.game.over.winner, 'B');
    assert.equal(host.state.game.over.why, 'Checkmate.');
    host.send({ t: 'rematch' });
    await host.until(s => !s.game.over && s.you.color === 'B', 'colours swapped');
});
test('the teacher shows ideas, and they go with the next move', async t => {
    const { host, invite } = await room(t);
    const black = await invite('B'), teacher = await invite('T');
    for (const v of ['g1f3', 'e5', 'e5e6', 'zz', 'd4']) teacher.send({ t: 'teach', v });
    black.send({ t: 'teach', v: 'a1a2' });
    await host.until(s => s.teach.includes('d4'), 'ideas');
    assert.deepEqual(host.state.teach, ['g1f3', 'e5', 'd4']);
    teacher.send({ t: 'teach', v: 'e5' });
    await host.until(s => s.teach.length === 2, 'taken away');
    await play(host, black, 'e2e4');
    assert.deepEqual(black.state.teach, []);
});
test('draws and take-backs need the other player', async t => {
    const { host, invite } = await room(t);
    const black = await invite('B');
    await play(host, black, 'e2e4', 'e7e5');
    host.send({ t: 'draw-ask' });
    await black.until(s => s.drawAsk === 'W', 'offer');
    host.send({ t: 'draw-answer', ok: true });
    black.send({ t: 'draw-answer', ok: false });
    await host.until(s => !s.drawAsk, 'declined');
    assert.equal(host.state.game.over, null);
    host.send({ t: 'draw-ask' }); // not twice on the same move
    host.send({ t: 'undo-ask' });
    await black.until(s => s.undoAsk === 'W', 'undo asked');
    assert.equal(black.state.drawAsk, null);
    black.send({ t: 'undo-answer', ok: true });
    await host.until(s => s.game.moves.length === 0, 'taken back');
    await play(host, black, 'd2d4', 'd7d5');
    black.send({ t: 'draw-ask' }); await host.until(s => s.drawAsk === 'B', 'offer');
    host.send({ t: 'draw-answer', ok: true });
    await black.until(s => s.game.over && s.game.over.winner === null, 'agreed');
});
test('clocks: increment and delay', async t => {
    for (const [system, check] of [['fischer', ms => ms > 60e3 && ms <= 65e3], ['delay', ms => ms === 60e3]]) {
        const { host, invite } = await room(t, { time: { system, main: 60e3, inc: 5e3, delay: 5e3 } });
        const black = await invite('B');
        assert.equal(host.state.running, null);
        await play(host, black, 'e2e4');
        assert.equal(host.state.running, 'B');
        await sleep(60);
        await play(host, black, 'e7e5');
        assert.ok(check(host.state.clocks.B.main), `${system} ${host.state.clocks.B.main}`);
    }
});
test('alone with teachers: the room mirrors the game on the Mac', async t => {
    const { host, invite } = await room(t, { vsAI: true, ai: 'Maia', hostColor: 'W' });
    const teacher = await invite();
    assert.equal(teacher.state.you.role, 'T');
    host.send({ t: 'sync', start: teacher.state.game.start, moves: [{ c: 'W', v: 'e2e4' }, { c: 'B', v: 'c7c5' }], hostColor: 'W', ai: 'Maia', over: null });
    await teacher.until(s => s.game.moves.length === 2, 'mirrored');
    assert.equal(teacher.state.seats.B.name, 'Maia');
    host.send({ t: 'sync', start: 'garbage', moves: [{ c: 'W', v: 'e2e9' }], hostColor: 'W' });
    await teacher.until(s => s.game.moves.length === 0, 'bad data ignored');
});
test('only the board is served', async t => {
    const { port } = await room(t);
    const get = p => fetch(`http://127.0.0.1:${port}${p}`).then(r => r.status);
    assert.equal(await get('/'), 200);
    for (const p of ['/../server/server.mjs', '/%2e%2e/server/server.mjs', '/..%2fbuild.sh']) assert.equal(await get(p), 404);
});

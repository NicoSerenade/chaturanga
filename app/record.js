// Games as files: reads and writes PGN, the format every chess site and program shares.
'use strict';

const GameFile = (() => {
    function decode(bytes) {
        try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('latin1').decode(bytes); }
    }

    // The tags and the moves of the first game in the file. Comments and side lines are left out.
    function split(text) {
        const tags = {}, words = [];
        let i = 0, depth = 0, m;
        text = text.replace(/^\uFEFF/, '');
        while (i < text.length) {
            const ch = text[i], rest = () => text.slice(i, i + 2000);
            if (ch === '{') { const e = text.indexOf('}', i); i = e < 0 ? text.length : e + 1; }
            else if (ch === ';' || (ch === '%' && (!i || text[i - 1] === '\n'))) { const e = text.indexOf('\n', i); i = e < 0 ? text.length : e; }
            else if (ch === '(') { depth++; i++; }
            else if (ch === ')') { depth = Math.max(0, depth - 1); i++; }
            else if (ch === '[' && !depth && (m = /^\[\s*(\w+)\s+"((?:\\.|[^"\\])*)"\s*\]/.exec(rest()))) {
                if (words.length) break; // the next game
                tags[m[1]] = m[2].replace(/\\(.)/g, '$1'); i += m[0].length;
            } else if (/\s/.test(ch)) i++;
            else if ((m = /^(1-0|0-1|1\/2-1\/2|\*)/.exec(rest()))) { i += m[0].length; if (!depth) { tags.Result = tags.Result || m[0]; break; } }
            else {
                m = /^\$\d+|^\d+\s*\.+|^[^\s{}();]+/.exec(rest());
                i += m ? m[0].length : 1;
                if (m && !depth && !/^(\$|\d+\s*\.)/.test(m[0]) && /[a-z0-9]/i.test(m[0])) words.push(m[0]);
            }
        }
        return { tags, words };
    }

    // 'Nbd7+!' as the board writes it: 'b8d7'
    function readSAN(pos, word) {
        const s = word.replace(/[+#!?]+$/g, '').replace(/^0/, 'O').replace(/-0/g, '-O');
        let list = pos.legal();
        if (/^O-O(-O)?$/.test(s)) {
            const d = s === 'O-O' ? 2 : -2;
            list = list.filter(m => Math.abs(pos.grid[m.from]) === KING && m.to - m.from === d);
        } else {
            const m = /^([KQRBNP])?([a-h])?([1-8])?[x:-]?([a-h][1-8])(?:=?\(?([QRBNqrbn])\)?)?$/.exec(s);
            if (!m) return null;
            const type = m[1] ? PIECE_LETTERS.indexOf(m[1]) : m[2] && m[3] ? 0 : PAWN, to = squareAt(m[4]), promo = m[5] ? PIECE_LETTERS.indexOf(m[5].toUpperCase()) : 0;
            list = list.filter(x => x.to === to && (!type || Math.abs(pos.grid[x.from]) === type) && (!m[2] || squareName(x.from)[0] === m[2]) && (!m[3] || squareName(x.from)[1] === m[3])
                && x.promo === (promo || (x.promo ? QUEEN : 0)));
        }
        return list.length === 1 ? moveName(list[0]) : null;
    }

    function readOver(tags, positions) {
        const end = verdict(positions), re = tags.Result, how = tags.Termination || '';
        if (end && (end.winner || re === '1/2-1/2' || !re)) return end;
        const why = /time/i.test(how) ? 'On time.' : /resign/i.test(how) ? 'By resignation.' : /abandon/i.test(how) ? 'The other side left.' : /agree/i.test(how) ? 'Agreed.' : /repetition/i.test(how) ? 'The same position came up three times.' : '';
        if (re === '1-0' || re === '0-1') { const winner = re === '1-0' ? 'W' : 'B'; return { winner, result: `${sideName(winner)} wins`, why }; }
        if (re === '1/2-1/2') return { winner: null, result: 'A draw', why };
        return { winner: null, result: 'End of the record', why: '' };
    }

    // A record: { start, moves: [{ c, v }], positions, over, names, human, date, cut }
    // cut: the file goes on, but the board can't follow it.
    function read(text) {
        const { tags, words } = split(text);
        if (tags.Variant && !/^(standard|chess|from position|normal)$/i.test(tags.Variant.trim())) throw new Error('variant');
        const p0 = new Position(tags.FEN || START_FEN);
        if (p0.problem()) throw new Error('position');
        const moves = [], positions = [p0];
        let cut = false;
        for (const w of words) {
            if (/^e\.?p\.?$/i.test(w)) continue; // 'exd6 e.p.'
            const p = positions[positions.length - 1], v = readSAN(p, w);
            if (!v) { cut = true; break; }
            moves.push({ c: letterOf(p.toPlay), v }); positions.push(p.play(v).pos);
        }
        if (!moves.length && !tags.FEN) throw new Error('not a game');
        const name = s => (s && s !== '?' ? s.slice(0, 40) : '');
        return { start: p0.fen(), moves, positions, human: null, names: { W: name(tags.White), B: name(tags.Black) }, date: /^\d{4}\.\d\d\.\d\d$/.test(tags.Date || '') ? tags.Date.replace(/\./g, '-') : '', cut,
            over: cut ? { winner: null, result: 'End of the record', why: '' } : readOver(tags, positions) };
    }

    function write(rec) {
        const o = rec.over || {}, re = o.winner === 'W' ? '1-0' : o.winner === 'B' ? '0-1' : /draw/i.test(o.result || '') ? '1/2-1/2' : '*';
        const tag = (k, v) => `[${k} "${String(v).replace(/[\\"]/g, '\\$&')}"]\n`;
        let out = tag('Event', 'Casual game') + tag('Site', 'Chaturanga') + tag('Date', rec.date ? rec.date.replace(/-/g, '.') : '????.??.??') + tag('Round', '-') + tag('White', rec.names.W || '?') + tag('Black', rec.names.B || '?') + tag('Result', re);
        if (rec.start !== START_FEN) out += tag('SetUp', '1') + tag('FEN', rec.start);
        if (o.why) out += tag('Termination', o.why);
        let line = '';
        const add = w => { if (line.length + w.length > 78) { out += line + '\n'; line = ''; } line += (line ? ' ' : '') + w; };
        out += '\n';
        rec.moves.forEach((m, j) => {
            const p = rec.positions[j];
            if (p.toPlay === WHITE || !j) add(`${p.full}.${p.toPlay === WHITE ? '' : '..'}`);
            add(p.san(m.v));
        });
        add(re);
        return out + line + '\n';
    }

    return { decode, read, write, extension: 'pgn' };
})();

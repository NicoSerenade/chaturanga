// Draws the board on a canvas: wood, squares, pieces, arrows and hints. Also turns clicks and drags into squares.
'use strict';

const INK = '#2a1f18', VERMILION = '#a9481a';

function rng(seed) { // mulberry32
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

class BoardView {
    constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.coords = true;
        this.flip = false;         // Black at the bottom
        this.pos = null;
        this.layers = {};          // what to draw on top: last, sel, targets, hints, control, teach, better, check, ghost
        this.hover = -1;
        this.anim = [];            // pieces sliding, appearing or leaving
        this.drag = null;          // { from, x, y, moved }
        this.canGrab = () => false;
        this.onPlay = () => {};    // a click on a square
        this.onGrab = () => {};    // a piece starts to be dragged
        this.onDrop = () => {};    // a piece dropped from one square on another (-1: outside the board)
        this.static = null;

        canvas.addEventListener('pointerdown', e => this.down(e));
        canvas.addEventListener('pointermove', e => this.move(e));
        canvas.addEventListener('pointerup', e => this.up(e));
        canvas.addEventListener('pointercancel', () => { this.drag = null; this.draw(); });
        canvas.addEventListener('pointerleave', () => { if (!this.drag) this.setHover(-1); });
        new ResizeObserver(() => this.resize()).observe(canvas.parentElement);
    }

    resize() {
        const box = this.canvas.parentElement.getBoundingClientRect();
        const side = Math.max(200, Math.floor(Math.min(box.width, box.height)));
        if (side === this.side) return;
        this.side = side;
        this.dpr = window.devicePixelRatio || 1;
        this.canvas.style.width = side + 'px';
        this.canvas.style.height = side + 'px';
        this.canvas.width = Math.round(side * this.dpr);
        this.canvas.height = Math.round(side * this.dpr);
        this.static = null;
        this.draw();
    }

    setup(coords, flip = this.flip) {
        if (coords !== this.coords || flip !== this.flip) { this.coords = coords; this.flip = flip; this.static = null; this.anim = []; }
        this.draw();
    }

    geometry() {
        const f = this.coords ? 0.36 : 0.14, cell = this.side / (8 + 2 * f);
        return { cell, m: f * cell };
    }
    corner(i) { // the top left corner of a square
        const { cell, m } = this.geometry(), j = this.flip ? 63 - i : i;
        return [m + (j % 8) * cell, m + (j >> 3) * cell];
    }
    xy(i) { const { cell } = this.geometry(), [x, y] = this.corner(i); return [x + cell / 2, y + cell / 2]; }

    // ---------- the hand ----------
    point(e) { const r = this.canvas.getBoundingClientRect(); return [e.clientX - r.left - this.canvas.clientLeft, e.clientY - r.top - this.canvas.clientTop]; }
    pick(e) {
        const [px, py] = this.point(e), { cell, m } = this.geometry();
        const x = Math.floor((px - m) / cell), y = Math.floor((py - m) / cell);
        if (x < 0 || y < 0 || x > 7 || y > 7) return -1;
        return this.flip ? 63 - (y * 8 + x) : y * 8 + x;
    }
    setHover(i) { if (i !== this.hover) { this.hover = i; this.draw(); } }
    down(e) {
        if (e.button) return;
        const i = this.pick(e);
        this.pressed = i;
        if (i < 0 || !this.pos || !this.pos.grid[i] || !this.canGrab(i)) return;
        const [x, y] = this.point(e);
        this.drag = { from: i, x, y, x0: x, y0: y, moved: false };
        try { this.canvas.setPointerCapture(e.pointerId); } catch {}
    }
    move(e) {
        if (this.drag) {
            const d = this.drag;
            [d.x, d.y] = this.point(e);
            if (!d.moved && Math.hypot(d.x - d.x0, d.y - d.y0) > 5) { d.moved = true; this.onGrab(d.from); }
            this.hover = this.pick(e);
            if (d.moved) this.draw();
        } else this.setHover(this.pick(e));
    }
    up(e) {
        const d = this.drag, i = this.pick(e);
        this.drag = null;
        if (d && d.moved) { this.onDrop(d.from, i); this.draw(); }
        else if (i >= 0 && i === this.pressed) this.onPlay(i);
        this.pressed = -1;
    }

    // ---------- the wood and the squares, drawn once per size ----------
    buildStatic() {
        const c = document.createElement('canvas');
        c.width = this.canvas.width; c.height = this.canvas.height;
        const g = c.getContext('2d');
        g.scale(this.dpr, this.dpr);
        const S = this.side, rand = rng(15), { cell, m } = this.geometry();

        g.fillStyle = '#dcaa72';
        g.fillRect(0, 0, S, S);
        const grain = (count, light, darkA, lightA) => { // long, slightly wavy strokes, lighter and darker than the wood
            for (let k = 0; k < count; k++) {
                const y0 = rand() * S, amp = 2 + rand() * 7, freq = 0.002 + rand() * 0.006, ph = rand() * 6.28;
                const dark = rand() < 0.62;
                g.strokeStyle = dark ? `rgba(${light ? '160, 98, 50' : '58, 26, 14'}, ${darkA + rand() * 0.10})` : `rgba(${light ? '246, 214, 160' : '214, 142, 92'}, ${lightA + rand() * 0.12})`;
                g.lineWidth = 0.5 + rand() * (rand() < 0.15 ? 4 : 1.4);
                g.beginPath();
                for (let x = -10; x <= S + 10; x += 8) {
                    const y = y0 + Math.sin(x * freq + ph) * amp + Math.sin(x * freq * 3.1 + ph * 2) * amp * 0.25;
                    x < 0 ? g.moveTo(x, y) : g.lineTo(x, y);
                }
                g.stroke();
            }
        };
        grain(150, true, 0.05, 0.08);

        // the dark squares: a darker wood let into the board, with its own grain
        g.save();
        g.beginPath();
        for (let j = 0; j < 64; j++) if (((j >> 3) + j) % 2) g.rect(m + (j % 8) * cell, m + (j >> 3) * cell, cell, cell);
        g.clip();
        g.fillStyle = '#9b6039';
        g.fillRect(0, 0, S, S);
        grain(130, false, 0.05, 0.05);
        g.restore();

        const lw = Math.max(1, S / 700);
        g.strokeStyle = 'rgba(42, 31, 24, 0.86)';
        g.lineWidth = lw * 1.7;
        g.strokeRect(m, m, cell * 8, cell * 8);
        g.strokeStyle = 'rgba(42, 31, 24, 0.20)';
        g.lineWidth = lw * 0.8;
        g.beginPath();
        for (let k = 1; k < 8; k++) { g.moveTo(m + k * cell, m); g.lineTo(m + k * cell, S - m); g.moveTo(m, m + k * cell); g.lineTo(S - m, m + k * cell); }
        g.stroke();

        if (this.coords) {
            g.fillStyle = 'rgba(74, 36, 22, 0.72)';
            g.font = `500 ${Math.max(9, cell * 0.185)}px Lora, Georgia, serif`;
            g.textAlign = 'center'; g.textBaseline = 'middle';
            for (let k = 0; k < 8; k++) {
                const p = m + (k + 0.5) * cell, file = 'abcdefgh'[this.flip ? 7 - k : k], rank = String(this.flip ? k + 1 : 8 - k);
                g.fillText(file, p, m * 0.5); g.fillText(file, p, S - m * 0.48);
                g.fillText(rank, m * 0.5, p); g.fillText(rank, S - m * 0.5, p);
            }
        }
        this.static = c;
    }

    // ---------- pieces ----------
    piece(g, p, cx, cy, o = {}) {
        const { cell } = this.geometry(), size = cell * (o.scale || 1);
        const px = Math.round(cell * this.dpr), type = Math.abs(p), color = Math.sign(p);
        g.save();
        g.globalAlpha = o.alpha == null ? 1 : o.alpha;
        if (!o.ghost) { // a soft shadow at its foot
            g.fillStyle = `rgba(37, 17, 16, ${o.lifted ? 0.22 : 0.32})`;
            g.beginPath(); g.ellipse(cx + size * (o.lifted ? 0.10 : 0.05), cy + size * (o.lifted ? 0.47 : 0.385), size * (type === PAWN ? 0.26 : 0.32), size * 0.075, 0, 0, 7); g.fill();
        }
        g.drawImage(pieceSprite(type, color, px, o.edge), cx - size / 2, cy - size / 2 - (o.lifted ? size * 0.05 : 0), size, size);
        g.restore();
    }

    // From one square to another; `short` leaves room for what sits on the target
    arrow(g, from, to, width, style, short = 0, dash = null) {
        const { cell } = this.geometry(), [x1, y1] = this.xy(from), [x2, y2] = this.xy(to);
        const a = Math.atan2(y2 - y1, x2 - x1), len = Math.hypot(x2 - x1, y2 - y1) - short * cell, head = width * 2.6, start = cell * 0.2;
        g.save();
        g.translate(x1, y1); g.rotate(a);
        g.fillStyle = g.strokeStyle = style;
        if (dash) {
            g.lineWidth = width; g.setLineDash(dash.map(d => d * cell));
            g.beginPath(); g.moveTo(start, 0); g.lineTo(len, 0); g.stroke();
        } else {
            g.beginPath();
            g.moveTo(start, -width * 0.32); g.lineTo(len - head, -width / 2); g.lineTo(len - head * 1.1, -width * 1.35);
            g.lineTo(len, 0);
            g.lineTo(len - head * 1.1, width * 1.35); g.lineTo(len - head, width / 2); g.lineTo(start, width * 0.32);
            g.closePath(); g.fill();
        }
        g.restore();
    }

    // One brush dot (丶), a small teardrop
    brush(g, x, y, len, style) {
        const R = len * 0.3, hx = len / 2 - R;
        g.save();
        g.translate(x, y); g.rotate(0.7);
        g.fillStyle = style;
        g.beginPath();
        g.moveTo(-len / 2, -R * 0.1);
        g.quadraticCurveTo(-len * 0.05, -R * 1.15, hx, -R);
        g.arc(hx, 0, R, -Math.PI / 2, Math.PI / 2);
        g.quadraticCurveTo(-len * 0.1, R * 0.55, -len / 2, -R * 0.1);
        g.closePath(); g.fill();
        g.restore();
    }

    // ---------- everything ----------
    draw() {
        if (!this.side) return;
        if (!this.static) this.buildStatic();
        const g = this.ctx, now = performance.now();
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.drawImage(this.static, 0, 0);
        g.scale(this.dpr, this.dpr);
        const pos = this.pos;
        if (!pos) return;
        const { cell } = this.geometry(), L = this.layers, grid = pos.grid;
        const wash = (i, style) => { const [x, y] = this.corner(i); g.fillStyle = style; g.fillRect(x, y, cell, cell); };

        // The last move: golden light where the piece landed, one brush dot where it stood
        if (L.last) {
            wash(L.last.to, ((L.last.to >> 3) + L.last.to) % 2 ? 'rgba(236, 158, 52, 0.50)' : 'rgba(255, 210, 96, 0.55)');
            if (L.last.from >= 0 && !grid[L.last.from]) this.brush(g, ...this.xy(L.last.from), cell * 0.22, 'rgba(42, 31, 24, 0.62)');
        }
        if (L.check >= 0) {
            const [x, y] = this.xy(L.check), glow = g.createRadialGradient(x, y, cell * 0.12, x, y, cell * 0.62);
            glow.addColorStop(0, 'rgba(169, 72, 26, 0.95)'); glow.addColorStop(1, 'rgba(169, 72, 26, 0)');
            wash(L.check, glow);
        }
        if (L.sel >= 0) wash(L.sel, 'rgba(201, 98, 47, 0.42)');

        this.anim = this.anim.filter(a => now - a.t < a.d);
        const moving = new Map(this.anim.filter(a => a.kind !== 'out').map(a => [a.i, a]));
        const ease = a => { const k = Math.min(1, (now - a.t) / a.d); return 1 - (1 - k) ** 3; };
        for (const a of this.anim) if (a.kind === 'out') this.piece(g, a.p, ...this.xy(a.i), { alpha: 1 - ease(a) });

        const order = [...grid.keys()].filter(i => grid[i]).sort((a, b) => moving.has(a) - moving.has(b));
        for (const i of order) {
            const a = moving.get(i), dragged = this.drag && this.drag.moved && this.drag.from === i;
            let [x, y] = this.xy(i), alpha = dragged ? 0.28 : L.loose && L.loose.has(i) ? 0.5 : 1, scale = 1;
            if (a && a.kind === 'slide') { const [x0, y0] = this.xy(a.from), e = ease(a); x = x0 + (x - x0) * e; y = y0 + (y - y0) * e; }
            else if (a) { const e = ease(a); scale = 1.08 - 0.08 * e; alpha *= 0.4 + 0.6 * e; }
            this.piece(g, grid[i], x, y, { alpha, scale });
        }

        // Control: who holds each square
        if (L.control) for (let i = 0; i < 64; i++) {
            const o = L.control[i];
            if (!o) continue;
            const s = cell * Math.min(0.27, 0.12 + Math.abs(o) * 0.05), [cx, cy] = this.corner(i), x = cx + cell * 0.18, y = cy + cell * 0.18;
            g.fillStyle = o > 0 ? 'rgba(251, 241, 228, 0.92)' : 'rgba(35, 24, 20, 0.85)';
            g.beginPath(); g.roundRect(x - s / 2, y - s / 2, s, s, s * 0.22); g.fill();
            if (o > 0) { g.strokeStyle = 'rgba(42, 31, 24, 0.55)'; g.lineWidth = 1; g.stroke(); }
        }

        // Where the chosen piece can go: ink dots, and a ring around what it can take
        for (const t of L.targets || []) {
            const [x, y] = this.xy(t.i);
            g.beginPath();
            if (t.takes) { g.strokeStyle = 'rgba(42, 31, 24, 0.55)'; g.lineWidth = cell * 0.05; g.arc(x, y, cell * 0.44, 0, 7); g.stroke(); }
            else { g.fillStyle = 'rgba(42, 31, 24, 0.55)'; g.arc(x, y, cell * (this.hover === t.i ? 0.15 : 0.105), 0, 7); g.fill(); }
        }

        // The teacher's moves and rings, always edged in vermilion
        for (const t of L.teach || []) {
            const thin = Math.max(1.8, cell * 0.032);
            if (t.from == null) { const [x, y] = this.xy(t.to); g.strokeStyle = VERMILION; g.lineWidth = thin * 1.5; g.beginPath(); g.arc(x, y, cell * 0.43, 0, 7); g.stroke(); continue; }
            if (!grid[t.from]) continue;
            this.arrow(g, t.from, t.to, thin * 1.7, VERMILION, 0.4);
            this.piece(g, grid[t.from], ...this.xy(t.to), { alpha: 0.62, ghost: true, edge: VERMILION });
        }

        // The better move, after a real mistake
        if (L.better) {
            const [x, y] = this.xy(L.better.to), w = Math.max(1.6, cell * 0.035);
            this.arrow(g, L.better.from, L.better.to, w, VERMILION, 0.42, [0.08, 0.07]);
            g.strokeStyle = VERMILION; g.lineWidth = w;
            g.beginPath(); // dash by dash: Safari's engine ignores setLineDash on arcs
            for (let d = 0, r = cell * 0.42, step = Math.PI / 9; d < 18; d++) { g.moveTo(x + Math.cos(d * step) * r, y + Math.sin(d * step) * r); g.arc(x, y, r, d * step, (d + 0.55) * step); }
            g.stroke();
        }

        if (L.hints) {
            const last = L.hints.length - 1, used = new Set();
            for (let j = last; j >= 0; j--) { const h = L.hints[j]; this.arrow(g, h.from, h.to, cell * (h.best ? 0.15 : 0.11), h.best ? 'rgba(201, 98, 47, 0.88)' : 'rgba(251, 214, 180, 0.80)', 0.16); }
            L.hints.forEach(h => { // what each one is worth, on the square it goes to (or on its way, if two go to the same one)
                const [x1, y1] = this.xy(h.from), [x2, y2] = this.xy(h.to), t = used.has(h.to) ? 0.5 : 1, r = cell * 0.24;
                used.add(h.to);
                const x = x1 + (x2 - x1) * t, y = y1 + (y2 - y1) * t;
                g.fillStyle = h.best ? '#c9622f' : '#e8a77e';
                g.beginPath(); g.roundRect(x - r * 1.45, y - r * 0.78, r * 2.9, r * 1.56, r * 0.78); g.fill();
                g.strokeStyle = 'rgba(42, 31, 24, 0.6)'; g.lineWidth = 1; g.stroke();
                g.fillStyle = h.best ? '#fbf1e4' : '#46261a';
                g.font = `600 ${r * (h.text.length > 4 ? 0.86 : 1)}px Lora, Georgia, serif`;
                g.textAlign = 'center'; g.textBaseline = 'middle';
                g.fillText(h.text, x, y + r * 0.06);
            });
        }

        if (L.ghost && this.hover >= 0 && !grid[this.hover] && !this.drag) this.piece(g, L.ghost, ...this.xy(this.hover), { alpha: 0.42, ghost: true });
        if (this.drag && this.drag.moved) this.piece(g, grid[this.drag.from], this.drag.x, this.drag.y, { scale: 1.08, lifted: true });

        if (this.anim.length && !this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.draw(); });
    }

    // Motion: a slide for a move, a fade for a piece that arrives or leaves
    slid(from, to) { this.anim.push({ kind: 'slide', i: to, from, t: performance.now(), d: 190 }); }
    placed(i) { this.anim.push({ kind: 'in', i, t: performance.now(), d: 150 }); }
    removed(i, p) { this.anim.push({ kind: 'out', i, p, t: performance.now(), d: 260 }); }
}

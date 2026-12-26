// The chess pieces, drawn on a canvas in a 45 × 45 box: carved ivory and ebony with fine inlaid lines, lit softly
// from the top left. They are the army of chaturanga: foot soldiers, horses, elephants (now the bishops), chariots
// (now the rooks), the minister (now the queen) and the king under his parasol. The board, the panel and the app
// icon all use these shapes.
'use strict';

const PIECE_BOX = 45;
const FOOT = 'M9.8 40.2 C9.2 36.8 10.8 35.2 13.6 34.9 L31.4 34.9 C34.2 35.2 35.8 36.8 35.2 40.2 Q22.5 42.4 9.8 40.2 Z';
const FOOT_LINE = 'M12.6 37.3 Q22.5 38.7 32.4 37.3';
const oval = (cx, cy, rx, ry) => `M${cx - rx} ${cy} A${rx} ${ry} 0 1 0 ${cx + rx} ${cy} A${rx} ${ry} 0 1 0 ${cx - rx} ${cy} Z`;
const spokes = (cx, cy, r, n) => Array.from({ length: n }, (_, i) => { const a = i * Math.PI / n, x = Math.cos(a) * r, y = Math.sin(a) * r; return `M${cx - x} ${cy - y} L${cx + x} ${cy + y}`; }).join(' ');

// Each piece: its solid parts from back to front, the fine lines inlaid in it, small dots, and the elephant's tusks
const PIECE_SHAPES = {
    1: { // pawn: a foot soldier in a small turban
        parts: ['M16.6 35.2 C20.2 31.6 20.9 26.8 20.3 21.6 L24.7 21.6 C24.1 26.8 24.8 31.6 28.4 35.2 Z',
            'M12.4 40.2 C11.9 36.9 13.3 35.2 16 34.9 L29 34.9 C31.7 35.2 33.1 36.9 32.6 40.2 Q22.5 42 12.4 40.2 Z',
            oval(22.5, 21.8, 5.6, 1.8), 'M22.5 7.6 C23.4 9.4 28.1 10.8 28.1 15.6 C28.1 18.8 25.6 21 22.5 21 C19.4 21 16.9 18.8 16.9 15.6 C16.9 10.8 21.6 9.4 22.5 7.6 Z'],
        lines: ['M14.6 37.2 Q22.5 38.5 30.4 37.2', 'M17.2 16.6 Q22.5 18.6 27.8 16.6'],
    },
    2: { // knight: a horse with its bridle and plume
        parts: ['M19.4 10.6 C17.6 7.2 18.9 4 22.4 2.6 C22 5 24.4 6.6 24.4 10.8 Z',
            'M13.2 35.3 C13 29.6 16.9 26.9 19.9 23.3 C18.2 23.8 16.6 24.3 15.4 25.8 C13.9 27.6 10.9 27.2 10.3 24.9 C9.8 22.7 11.6 20.6 13.3 18.5 C14.9 16.4 15.6 14.6 16.6 12.3 C16.5 10.6 16.3 9 16.6 7.1 C18.1 7.7 19.3 8.6 20.2 9.8 C27.6 9.4 33.6 15.6 33.8 24.2 C33.9 28.6 32.8 32.2 31.8 35.3 Z', FOOT],
        lines: [FOOT_LINE, 'M12.4 24.1 L13.4 23.6', 'M13.9 18 C14.6 20.4 16.2 22.4 18 23.7', 'M17.4 11.6 C19.4 14.6 19.8 18.6 17.3 22.8', 'M18.9 20.2 C22.6 22.6 26.4 22.4 30.6 20.4', 'M15 32 Q22.8 33.8 31.8 32'],
        dots: [[17, 15.4, 1.1], [17.9, 21.5, 0.8]],
    },
    3: { // bishop: the elephant, slim, in a pointed cap like the cleft hat of today's bishop
        parts: ['M16.2 35.2 C17.8 31.6 18.2 28 18 22 L27 22 C26.8 28 27.2 31.6 28.8 35.2 Z', FOOT,
            'M17.6 13.4 C14 10.6 10.4 12.4 10.2 17.2 C10 21.4 12.4 25 13.2 29.6 C16 28.4 18.2 25.6 18.6 21.6 Z', 'M27.4 13.4 C31 10.6 34.6 12.4 34.8 17.2 C35 21.4 32.6 25 31.8 29.6 C29 28.4 26.8 25.6 26.4 21.6 Z',
            'M22.5 9.2 C19.2 9.2 16.6 11.6 16.4 15.2 C16.3 18.2 17.6 20.6 18.9 22.6 C20 24.6 20.1 26.8 20.1 29 C20.1 31.4 20 33.2 21.3 34.7 C22.8 36.3 25.8 36 27 34 C27.7 32.7 26.9 31.4 25.7 31.8 C24.9 32.1 24.9 30.6 24.9 29 C24.9 26.8 25 24.6 26.1 22.6 C27.4 20.6 28.7 18.2 28.6 15.2 C28.4 11.6 25.8 9.2 22.5 9.2 Z',
            'M16.8 12.8 C18 9 21 7.6 22.5 4.6 C24 7.6 27 9 28.2 12.8 Q22.5 15 16.8 12.8 Z', oval(22.5, 4.2, 1.7, 1.7)],
        tusks: ['M18.7 23.4 C16.9 25.4 15.8 28 16.2 31.2 C18.2 29.8 19.6 27.6 19.8 25.2 Z', 'M26.3 23.4 C28.1 25.4 29.2 28 28.8 31.2 C26.8 29.8 25.4 27.6 25.2 25.2 Z'],
        lines: ['M12.8 16.4 C12.8 20 14 22.6 14.8 25.6', 'M32.2 16.4 C32.2 20 31 22.6 30.2 25.6', 'M20.7 26.6 Q22.5 27.3 24.3 26.6', 'M20.7 29.2 Q22.5 29.9 24.3 29.2', 'M17.6 11.2 Q22.5 13.2 27.4 11.2'],
        dots: [[19.4, 18.2, 0.9], [25.6, 18.2, 0.9], [22.5, 17, 0.8]],
    },
    4: { // rook: a tower with the wheel of the war chariot
        parts: ['M14.6 35.2 C16.6 30.4 17 24.8 16.4 18.6 L28.6 18.6 C28 24.8 28.4 30.4 30.4 35.2 Z', FOOT,
            'M12.4 18.6 L11.8 11.2 Q11.9 8.5 14.4 7 Q16.8 8.5 16.9 11.2 L17 12.7 L20 12.7 L20.1 11.2 Q20.1 8.5 22.5 7 Q24.9 8.5 24.9 11.2 L25 12.7 L28 12.7 L28.1 11.2 Q28.2 8.5 30.6 7 Q33.1 8.5 33.2 11.2 L32.6 18.6 Q22.5 21.2 12.4 18.6 Z'],
        lines: [FOOT_LINE, 'M13.4 15.8 Q22.5 17.8 31.6 15.8', oval(22.5, 27.4, 4.1, 4.1), spokes(22.5, 27.4, 4.1, 4)],
        dots: [[22.5, 27.4, 1.15]],
    },
    5: { // queen: the king's minister, a lotus crown
        parts: ['M14.2 35.2 C15.6 32.4 15 30 13.6 27.4 L31.4 27.4 C30 30 29.4 32.4 30.8 35.2 Z', FOOT,
            'M14.4 27.8 C8.2 25.6 5 19.2 6 11.8 C11.4 14 16 19.4 17.4 27 Z', 'M30.6 27.8 C36.8 25.6 40 19.2 39 11.8 C33.6 14 29 19.4 27.6 27 Z',
            'M15.4 27.8 C11.2 21.8 11.2 14 14.6 8.4 C18.8 13 20.8 20.4 20.2 27.8 Z', 'M29.6 27.8 C33.8 21.8 33.8 14 30.4 8.4 C26.2 13 24.2 20.4 24.8 27.8 Z',
            'M22.5 6 C27.2 11.8 28 20.8 25.6 27.8 L19.4 27.8 C17 20.8 17.8 11.8 22.5 6 Z', oval(22.5, 27.8, 9.5, 1.9)],
        lines: [FOOT_LINE, 'M22.5 11.6 L22.5 22.6', 'M15.2 13.4 C16.6 16.6 17.3 19.6 17.4 22.6', 'M29.8 13.4 C28.4 16.6 27.7 19.6 27.6 22.6', 'M15.2 32 Q22.5 33.6 29.8 32'],
    },
    6: { // king: a tall crown under the royal parasol
        parts: ['M21.5 8 L23.5 8 L23.6 15 L21.4 15 Z', oval(22.5, 2.9, 1.3, 1.3),
            'M13.2 10 C13.8 6 17.6 3.7 22.5 3.7 C27.4 3.7 31.2 6 31.8 10 Q29.6 8.7 27.3 9.6 Q24.9 8.4 22.5 9.4 Q20.1 8.4 17.7 9.6 Q15.4 8.7 13.2 10 Z',
            'M14.2 35.2 C15.6 32.4 15 30 13.6 27.4 L31.4 27.4 C30 30 29.4 32.4 30.8 35.2 Z', FOOT,
            'M22.5 12.4 C24 14.4 31.2 15.4 32.2 21.4 C32.6 24 32.2 26 31.6 27.8 L13.4 27.8 C12.8 26 12.4 24 12.8 21.4 C13.8 15.4 21 14.4 22.5 12.4 Z', oval(22.5, 27.8, 10.2, 2)],
        lines: [FOOT_LINE, 'M13.4 22.4 Q22.5 25.2 31.6 22.4', 'M22.5 15.4 C20.6 17.4 20.6 19.6 22.5 21.6 C24.4 19.6 24.4 17.4 22.5 15.4 Z', 'M15.2 32 Q22.5 33.6 29.8 32',
            'M17 23.2 C16.4 20.4 17.4 17.9 19.2 16.2', 'M28 23.2 C28.6 20.4 27.6 17.9 25.8 16.2', 'M13.2 25 Q22.5 27.4 31.8 25'],
    },
};
for (const s of Object.values(PIECE_SHAPES)) for (const k of ['parts', 'lines', 'tusks']) s[k] = (s[k] || []).map(d => new Path2D(d));

const GLAZE = {
    b: { stops: ['#5b463b', '#32231d', '#150d0b'], edge: '#0b0706', line: 'rgba(232, 184, 98, 0.78)', dot: 'rgba(244, 204, 126, 0.95)', bounce: 'rgba(214, 140, 84, 0.20)', sheen: 'rgba(255, 232, 200, 0.14)' },
    w: { stops: ['#fffcf0', '#f6ead0', '#d8bd8e'], edge: 'rgba(58, 32, 22, 0.90)', line: 'rgba(150, 52, 28, 0.62)', dot: 'rgba(124, 36, 20, 0.88)', bounce: 'rgba(214, 140, 84, 0.24)', sheen: 'rgba(255, 255, 255, 0.55)' },
};

// Draws a piece in its 45 × 45 box, at the canvas's current origin and scale. edge: another colour for the outline.
function paintPiece(g, type, color, edge) {
    const shape = PIECE_SHAPES[type], glaze = GLAZE[color > 0 ? 'w' : 'b'];
    const body = g.createRadialGradient(15, 10, 1, 21, 22, 27);
    glaze.stops.forEach((c, i) => body.addColorStop([0, 0.42, 1][i], c));
    g.lineJoin = 'round'; g.lineCap = 'round';
    for (const p of shape.parts) {
        g.fillStyle = body; g.fill(p);
        g.save();
        g.clip(p);
        const warm = g.createRadialGradient(32, 36, 0, 32, 36, 17); // the wood shines back a little
        warm.addColorStop(0, glaze.bounce); warm.addColorStop(1, 'rgba(214, 150, 92, 0)');
        g.fillStyle = warm; g.fillRect(0, 0, PIECE_BOX, PIECE_BOX);
        g.translate(1.5, 1.7); // a soft light along the upper left edge
        g.strokeStyle = glaze.sheen; g.lineWidth = 1.5; g.stroke(p);
        g.restore();
        g.strokeStyle = edge || glaze.edge; g.lineWidth = edge ? 2 : 1.15; g.stroke(p);
    }
    for (const p of shape.tusks) { g.fillStyle = '#fbf0d8'; g.fill(p); g.strokeStyle = edge || GLAZE.w.edge; g.lineWidth = 0.9; g.stroke(p); }
    g.strokeStyle = glaze.line; g.lineWidth = 1;
    for (const p of shape.lines) g.stroke(p);
    g.fillStyle = glaze.dot;
    for (const [x, y, r] of shape.dots || []) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
}

// A ready-made picture of a piece, for drawing it many times
const pieceSprites = new Map();
function pieceSprite(type, color, px, edge = '') {
    const key = `${type}|${color}|${px}|${edge}`;
    let c = pieceSprites.get(key);
    if (!c) {
        if (pieceSprites.size > 80) pieceSprites.clear();
        c = document.createElement('canvas');
        c.width = c.height = px;
        const g = c.getContext('2d');
        g.scale(px / PIECE_BOX, px / PIECE_BOX);
        paintPiece(g, type, color, edge);
        pieceSprites.set(key, c);
    }
    return c;
}
const pieceImages = new Map();
function pieceImage(type, color, px = 72) { // the same picture for an <img>
    const key = `${type}|${color}|${px}`;
    if (!pieceImages.has(key)) pieceImages.set(key, pieceSprite(type, color, px).toDataURL());
    return pieceImages.get(key);
}

// The chess pieces, drawn on a canvas in a 45 × 45 box: turned slate and porcelain, matte, lit softly from the
// top left like the Yunzi stones of the Go board. The board, the panel and the app icon all use these shapes.
'use strict';

const PIECE_BOX = 45;
const FOOT = 'M9.8 40.2 C9.2 36.8 10.8 35.2 13.6 34.9 L31.4 34.9 C34.2 35.2 35.8 36.8 35.2 40.2 Q22.5 42.4 9.8 40.2 Z';
const oval = (cx, cy, rx, ry) => `M${cx - rx} ${cy} A${rx} ${ry} 0 1 0 ${cx + rx} ${cy} A${rx} ${ry} 0 1 0 ${cx - rx} ${cy} Z`;

// Each piece: its solid parts from back to front, then the fine lines cut into it
const PIECE_SHAPES = {
    1: { // pawn
        parts: ['M16.6 35.2 C20.2 31.6 20.9 26.8 20.3 21.6 L24.7 21.6 C24.1 26.8 24.8 31.6 28.4 35.2 Z',
            'M12.4 40.2 C11.9 36.9 13.3 35.2 16 34.9 L29 34.9 C31.7 35.2 33.1 36.9 32.6 40.2 Q22.5 42 12.4 40.2 Z',
            oval(22.5, 21.6, 5.5, 1.75), oval(22.5, 15.2, 5.3, 5.3)],
        lines: ['M14.6 37.2 Q22.5 38.5 30.4 37.2'],
    },
    2: { // knight
        parts: ['M13.2 35.3 C13 29.6 16.9 26.9 19.9 23.3 C18.2 23.8 16.6 24.3 15.4 25.8 C13.9 27.6 10.9 27.2 10.3 24.9 C9.8 22.7 11.6 20.6 13.3 18.5 C14.9 16.4 15.6 14.6 16.6 12.3 C16.5 10.6 16.3 9 16.6 7.1 C18.1 7.7 19.3 8.6 20.2 9.8 C27.6 9.4 33.6 15.6 33.8 24.2 C33.9 28.6 32.8 32.2 31.8 35.3 Z', FOOT],
        lines: ['M12.6 37.3 Q22.5 38.7 32.4 37.3', 'M12.5 24.1 L13.5 23.6', 'M22.9 12.6 C27.6 14.6 30 19.6 29.9 25.6', 'M24.6 17.2 C26.3 19.8 26.9 22.8 26.6 26.2', 'M19.9 23.3 C21.6 22.3 22.8 20.9 23.3 19.3'],
        dots: [[18.2, 15.8, 1.15]],
    },
    3: { // bishop
        parts: ['M16.4 35.2 C19.8 32.8 20.4 30.4 20.1 27.4 L24.9 27.4 C24.6 30.4 25.2 32.8 28.6 35.2 Z', FOOT,
            'M22.5 9.2 C17.2 12.6 14.4 17.4 15.3 22 C15.9 25.4 18.6 27.6 22.5 27.6 C26.4 27.6 29.1 25.4 29.7 22 C30.6 17.4 27.8 12.6 22.5 9.2 Z',
            oval(22.5, 27.8, 6.9, 1.85), oval(22.5, 7.7, 2.35, 2.35)],
        lines: ['M12.6 37.3 Q22.5 38.7 32.4 37.3', 'M26.2 13.6 L22 20.4'],
    },
    4: { // rook
        parts: ['M14.8 35.2 C16.9 30.4 17.2 24.8 16.7 18.6 L28.3 18.6 C27.8 24.8 28.1 30.4 30.2 35.2 Z', FOOT,
            'M12.5 18.6 L12 10.1 Q12 9 13.1 9 L15.7 9 Q16.6 9 16.6 9.9 L16.7 12 L20.1 12 L20.1 9.9 Q20.1 9 21 9 L24 9 Q24.9 9 24.9 9.9 L24.9 12 L28.3 12 L28.4 9.9 Q28.4 9 29.3 9 L31.9 9 Q33 9 33 10.1 L32.5 18.6 Q22.5 21.2 12.5 18.6 Z'],
        lines: ['M12.6 37.3 Q22.5 38.7 32.4 37.3', 'M13.4 15.6 Q22.5 17.6 31.6 15.6'],
    },
    5: { // queen
        parts: ['M14.4 35.2 C15.6 32 14.9 28.6 13 25 L8.9 14.6 L16.1 22.4 L15.7 11.6 L20.6 21.4 L22.5 10 L24.4 21.4 L29.3 11.6 L28.9 22.4 L36.1 14.6 L32 25 C30.1 28.6 29.4 32 30.6 35.2 Z', FOOT,
            oval(8.6, 13.4, 2.15, 2.15), oval(15.5, 10.2, 2.15, 2.15), oval(22.5, 8.4, 2.3, 2.3), oval(29.5, 10.2, 2.15, 2.15), oval(36.4, 13.4, 2.15, 2.15)],
        lines: ['M12.6 37.3 Q22.5 38.7 32.4 37.3', 'M13.9 27.2 Q22.5 24.4 31.1 27.2', 'M14.9 31.2 Q22.5 28.9 30.1 31.2'],
    },
    6: { // king
        parts: ['M21 4.2 Q22.5 3.6 24 4.2 L23.8 6.7 L26.6 6.5 Q27.2 8 26.6 9.5 L23.8 9.3 L24 13.6 L21 13.6 L21.2 9.3 L18.4 9.5 Q17.8 8 18.4 6.5 L21.2 6.7 Z',
            'M22.5 12.6 C19.6 12.6 18 15.4 18.8 19.4 L22.5 27 L26.2 19.4 C27 15.4 25.4 12.6 22.5 12.6 Z',
            'M14.4 35.2 C15.4 32.2 14.4 29.8 12.4 27 C9.6 23 10.2 18.6 13.7 17.2 C17.4 15.8 20.8 18.4 22.5 23 C24.2 18.4 27.6 15.8 31.3 17.2 C34.8 18.6 35.4 23 32.6 27 C30.6 29.8 29.6 32.2 30.6 35.2 Z', FOOT],
        lines: ['M12.6 37.3 Q22.5 38.7 32.4 37.3', 'M13.6 28.2 Q22.5 25.4 31.4 28.2', 'M14.9 31.8 Q22.5 29.5 30.1 31.8', 'M22.5 23 L22.5 26.4'],
    },
};
for (const s of Object.values(PIECE_SHAPES)) { s.parts = s.parts.map(d => new Path2D(d)); s.lines = s.lines.map(d => new Path2D(d)); }

const GLAZE = {
    b: { stops: ['#5a5047', '#2f2924', '#120e0c'], edge: '#0a0807', line: 'rgba(222, 184, 146, 0.34)', bounce: 'rgba(214, 150, 92, 0.20)', sheen: 'rgba(255, 238, 214, 0.13)' },
    w: { stops: ['#fffdf6', '#f5ebd9', '#d3bf9e'], edge: 'rgba(60, 42, 30, 0.88)', line: 'rgba(74, 44, 28, 0.42)', bounce: 'rgba(214, 150, 92, 0.22)', sheen: 'rgba(255, 255, 255, 0.55)' },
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
    g.strokeStyle = glaze.line; g.lineWidth = 1.05;
    for (const p of shape.lines) g.stroke(p);
    g.fillStyle = color > 0 ? 'rgba(42, 31, 24, 0.85)' : 'rgba(246, 226, 198, 0.8)';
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

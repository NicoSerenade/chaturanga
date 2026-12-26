// The story of the game: a page over the whole landscape. The board waits behind it, untouched.
'use strict';

const About = (() => {
    const isOpen = () => document.body.classList.contains('about-open');
    function open() { $('about').hidden = false; document.body.classList.add('about-open'); $('about').scrollTop = 0; }
    function close() { $('about').hidden = true; document.body.classList.remove('about-open'); }
    $('aboutOpen').onclick = open;
    $('aboutClose').onclick = close;
    // While it's open the board's keys rest, except the music's (M, N)
    document.addEventListener('keydown', e => {
        if (!isOpen() || e.metaKey || e.ctrlKey || e.altKey) return;
        if (e.key === 'Escape') { close(); e.preventDefault(); }
        if (!/^[mn]$/i.test(e.key)) e.stopImmediatePropagation();
    }, true);

    $('aboutMen').innerHTML = [[KING, 'King', 'under his parasol'], [QUEEN, 'Counsellor', 'now the queen'], [ROOK, 'Chariot', 'now the rook'], [BISHOP, 'Elephant', 'now the bishop'], [KNIGHT, 'Horse', 'the knight'], [PAWN, 'Foot soldier', 'the pawn']]
        .map(([t, name, now]) => `<figure><img src="${pieceImage(t, WHITE, 144)}" alt=""><figcaption>${name}<small>${now}</small></figcaption></figure>`).join('');

    return { open, close, get isOpen() { return isOpen(); } };
})();

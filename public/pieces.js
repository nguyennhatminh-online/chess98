// Classic Staunton SVG Chess Pieces (zero Unicode chess characters)
(function (global) {
  const PIECE_SVGS = {
    wK: `<svg viewBox="0 0 45 45" class="chess-piece-svg" aria-label="White King">
      <g fill="none" fill-rule="evenodd" stroke="#111827" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
        <path d="M22.5 11.63V6M20 8h5" stroke-linejoin="miter"/>
        <path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5" fill="#ffffff" stroke-linecap="butt" stroke-linejoin="miter"/>
        <path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z" fill="#ffffff"/>
        <path d="M11.5 30c5.5-3 15.5-3 21 0M11.5 33.5c5.5-3 15.5-3 21 0M11.5 37c5.5-3 15.5-3 21 0"/>
      </g>
    </svg>`,

    wQ: `<svg viewBox="0 0 45 45" class="chess-piece-svg" aria-label="White Queen">
      <g fill="#ffffff" fill-rule="evenodd" stroke="#111827" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="6" cy="12" r="2.2"/><circle cx="14" cy="9" r="2.2"/><circle cx="22.5" cy="8" r="2.2"/><circle cx="31" cy="9" r="2.2"/><circle cx="39" cy="12" r="2.2"/>
        <path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z" stroke-linecap="butt"/>
        <path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z" stroke-linecap="butt"/>
        <path d="M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0" fill="none"/>
      </g>
    </svg>`,

    wR: `<svg viewBox="0 0 45 45" class="chess-piece-svg" aria-label="White Rook">
      <g fill="#ffffff" fill-rule="evenodd" stroke="#111827" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
        <path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5" stroke-linecap="butt"/>
        <path d="M34 14l-3 3H14l-3-3"/>
        <path d="M31 17v12.5H14V17" stroke-linecap="butt" stroke-linejoin="miter"/>
        <path d="M31 29.5l1.5 2.5h-20l1.5-2.5"/>
        <path d="M11 14h23" fill="none" stroke-linejoin="miter"/>
      </g>
    </svg>`,

    wB: `<svg viewBox="0 0 45 45" class="chess-piece-svg" aria-label="White Bishop">
      <g fill="none" fill-rule="evenodd" stroke="#111827" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
        <g fill="#ffffff" stroke-linecap="butt">
          <path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.35.49-2.32.47-3-.5 1.35-1.46 3-2 3-2z"/>
          <path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z"/>
          <circle cx="22.5" cy="8" r="2.5"/>
        </g>
        <path d="M17.5 26h10M15 30h15m-7.5-14.5v5M20 18h5" stroke-linejoin="miter"/>
      </g>
    </svg>`,

    wN: `<svg viewBox="0 0 45 45" class="chess-piece-svg" aria-label="White Knight">
      <g fill="none" fill-rule="evenodd" stroke="#111827" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
        <path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21" fill="#ffffff"/>
        <path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3" fill="#ffffff"/>
        <circle cx="9.5" cy="25.5" r=".6" fill="#111827"/>
        <ellipse cx="14.93" cy="15.75" rx=".5" ry="1.5" transform="rotate(30 14.93 15.75)" fill="#111827"/>
      </g>
    </svg>`,

    wP: `<svg viewBox="0 0 45 45" class="chess-piece-svg" aria-label="White Pawn">
      <path d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z" fill="#ffffff" stroke="#111827" stroke-width="1.5" stroke-linecap="round"/>
    </svg>`,

    bK: `<svg viewBox="0 0 45 45" class="chess-piece-svg" aria-label="Black King">
      <g fill="none" fill-rule="evenodd" stroke="#0f172a" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
        <path d="M22.5 11.63V6M20 8h5" stroke="#e2e8f0" stroke-width="2" stroke-linejoin="miter"/>
        <path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5" fill="#1e293b" stroke="#f8fafc" stroke-width="1.2" stroke-linecap="butt" stroke-linejoin="miter"/>
        <path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z" fill="#0f172a" stroke="#cbd5e1" stroke-width="1.3"/>
        <path d="M11.5 30c5.5-3 15.5-3 21 0M11.5 33.5c5.5-3 15.5-3 21 0M11.5 37c5.5-3 15.5-3 21 0" stroke="#94a3b8"/>
      </g>
    </svg>`,

    bQ: `<svg viewBox="0 0 45 45" class="chess-piece-svg" aria-label="Black Queen">
      <g fill="#0f172a" fill-rule="evenodd" stroke="#cbd5e1" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="6" cy="12" r="2.2"/><circle cx="14" cy="9" r="2.2"/><circle cx="22.5" cy="8" r="2.2"/><circle cx="31" cy="9" r="2.2"/><circle cx="39" cy="12" r="2.2"/>
        <path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z" stroke-linecap="butt"/>
        <path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z" stroke-linecap="butt"/>
        <path d="M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0" fill="none" stroke="#94a3b8"/>
      </g>
    </svg>`,

    bR: `<svg viewBox="0 0 45 45" class="chess-piece-svg" aria-label="Black Rook">
      <g fill="#0f172a" fill-rule="evenodd" stroke="#cbd5e1" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">
        <path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5" stroke-linecap="butt"/>
        <path d="M34 14l-3 3H14l-3-3"/>
        <path d="M31 17v12.5H14V17" stroke-linecap="butt" stroke-linejoin="miter"/>
        <path d="M31 29.5l1.5 2.5h-20l1.5-2.5"/>
        <path d="M11 14h23M14 29.5h17M14 16.5h17" fill="none" stroke="#94a3b8" stroke-linejoin="miter"/>
      </g>
    </svg>`,

    bB: `<svg viewBox="0 0 45 45" class="chess-piece-svg" aria-label="Black Bishop">
      <g fill="none" fill-rule="evenodd" stroke="#cbd5e1" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">
        <g fill="#0f172a" stroke-linecap="butt">
          <path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.35.49-2.32.47-3-.5 1.35-1.46 3-2 3-2z"/>
          <path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z"/>
          <circle cx="22.5" cy="8" r="2.5"/>
        </g>
        <path d="M17.5 26h10M15 30h15m-7.5-14.5v5M20 18h5" stroke="#e2e8f0" stroke-linejoin="miter"/>
      </g>
    </svg>`,

    bN: `<svg viewBox="0 0 45 45" class="chess-piece-svg" aria-label="Black Knight">
      <g fill="none" fill-rule="evenodd" stroke="#cbd5e1" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">
        <path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21" fill="#0f172a"/>
        <path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3" fill="#0f172a"/>
        <circle cx="9.5" cy="25.5" r=".7" fill="#e2e8f0"/>
        <ellipse cx="14.93" cy="15.75" rx=".6" ry="1.5" transform="rotate(30 14.93 15.75)" fill="#e2e8f0"/>
      </g>
    </svg>`,

    bP: `<svg viewBox="0 0 45 45" class="chess-piece-svg" aria-label="Black Pawn">
      <path d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z" fill="#0f172a" stroke="#cbd5e1" stroke-width="1.3" stroke-linecap="round"/>
    </svg>`
  };

  function getPieceSvg(color, type) {
    if (!color || !type) return '';
    const key = color + type.toUpperCase();
    return PIECE_SVGS[key] || '';
  }

  function getAvatarSvg(avatarName) {
    const map = {
      king: PIECE_SVGS.wK,
      queen: PIECE_SVGS.wQ,
      rook: PIECE_SVGS.wR,
      bishop: PIECE_SVGS.wB,
      knight: PIECE_SVGS.wN,
      pawn: PIECE_SVGS.wP
    };
    return map[avatarName] || PIECE_SVGS.wN;
  }

  global.ChessPieces = {
    PIECE_SVGS,
    getPieceSvg,
    getAvatarSvg
  };
})(typeof window !== 'undefined' ? window : globalThis);

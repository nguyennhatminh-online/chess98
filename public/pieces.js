// Customizable SVG Chess Piece Themes (6 Complete Themes + Rubber Duck for Duck Chess)
// Zero Unicode chess characters — pure crafted vector chess pieces!
(function (global) {
  const PIECE_THEMES = {
    staunton: {
      id: 'staunton',
      name: 'Cổ điển Staunton',
      wFill: '#ffffff',
      wStroke: '#111827',
      wInner: '#111827',
      bFill: '#111827',
      bStroke: '#cbd5e1',
      bInner: '#e2e8f0',
      bCrown: '#e2e8f0',
      glow: 'none',
      mesh3d: { wColor: 0xf8fafc, wRough: 0.25, wMetal: 0.08, bColor: 0x1e293b, bRough: 0.28, bMetal: 0.16 }
    },
    royal_gold: {
      id: 'royal_gold',
      name: 'Hoàng Gia Vàng Bạc',
      wFill: '#fef08a',
      wStroke: '#78350f',
      wInner: '#92400e',
      bFill: '#1e1b4b',
      bStroke: '#fbbf24',
      bInner: '#fcd34d',
      bCrown: '#fbbf24',
      glow: 'drop-shadow(0 2px 4px rgba(251,191,36,0.4))',
      mesh3d: { wColor: 0xfde047, wRough: 0.18, wMetal: 0.72, bColor: 0x1e1b4b, bRough: 0.22, bMetal: 0.65 }
    },
    neon_glass: {
      id: 'neon_glass',
      name: 'Pha Lê Liquid Glass',
      wFill: '#e0f2fe',
      wStroke: '#0284c7',
      wInner: '#0369a1',
      bFill: '#3b0764',
      bStroke: '#c084fc',
      bInner: '#e9d5ff',
      bCrown: '#d8b4fe',
      glow: 'drop-shadow(0 0 5px rgba(56,189,248,0.55))',
      mesh3d: { wColor: 0xbae6fd, wRough: 0.08, wMetal: 0.25, bColor: 0x581c87, bRough: 0.12, bMetal: 0.35 }
    },
    retro_98: {
      id: 'retro_98',
      name: 'Windows 98 Cổ Điển',
      wFill: '#f4f4f0',
      wStroke: '#000000',
      wInner: '#000080',
      bFill: '#000080',
      bStroke: '#ffffff',
      bInner: '#ffff80',
      bCrown: '#ffff00',
      glow: 'drop-shadow(1px 1px 0 rgba(0,0,0,0.65))',
      mesh3d: { wColor: 0xe5e7eb, wRough: 0.48, wMetal: 0.04, bColor: 0x000080, bRough: 0.45, bMetal: 0.1 }
    },
    wood_carved: {
      id: 'wood_carved',
      name: 'Gỗ Thủ Công (Maple/Walnut)',
      wFill: '#f5deb3',
      wStroke: '#5c3317',
      wInner: '#6b3e1f',
      bFill: '#4a2511',
      bStroke: '#e6c29f',
      bInner: '#deb887',
      bCrown: '#f5deb3',
      glow: 'drop-shadow(0 2px 3px rgba(45,20,5,0.45))',
      mesh3d: { wColor: 0xf0cfa0, wRough: 0.55, wMetal: 0.03, bColor: 0x4a2511, bRough: 0.58, bMetal: 0.05 }
    },
    minimal_neo: {
      id: 'minimal_neo',
      name: 'Tối Giản Neo-Lichess',
      wFill: '#f1f5f9',
      wStroke: '#334155',
      wInner: '#475569',
      bFill: '#0f172a',
      bStroke: '#94a3b8',
      bInner: '#38bdf8',
      bCrown: '#38bdf8',
      glow: 'none',
      mesh3d: { wColor: 0xf1f5f9, wRough: 0.32, wMetal: 0.12, bColor: 0x0f172a, bRough: 0.3, bMetal: 0.22 }
    }
  };

  let currentPieceTheme = 'staunton';

  function getThemeConfig(themeId) {
    return PIECE_THEMES[themeId] || PIECE_THEMES[currentPieceTheme] || PIECE_THEMES.staunton;
  }

  function setPieceTheme(themeId) {
    if (PIECE_THEMES[themeId]) {
      currentPieceTheme = themeId;
    }
    return currentPieceTheme;
  }

  function getPieceTheme() {
    return currentPieceTheme;
  }

  function buildPieceSvg(color, type, themeId) {
    const t = getThemeConfig(themeId);
    const fill = color === 'w' ? t.wFill : t.bFill;
    const stroke = color === 'w' ? t.wStroke : t.bStroke;
    const inner = color === 'w' ? t.wInner : t.bInner;
    const crown = color === 'w' ? t.wInner : t.bCrown;
    const styleAttr = t.glow && t.glow !== 'none' ? ` style="filter:${t.glow}"` : '';
    const tp = String(type || '').toLowerCase();

    if (tp === 'duck') {
      return `<svg viewBox="0 0 45 45" class="chess-piece-svg duck-piece-svg" aria-label="Rubber Duck"${styleAttr}>
        <g stroke="#713f12" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round">
          <path d="M10 27c0 6.2 5.4 10.5 13 10.5 7.4 0 13.2-4.2 13.8-10.2.3-2.9-1.2-5.1-3.6-5.5-2.1-.3-3.4.9-5.2.9-2.2 0-3.2-2.2-3.2-4.6 0-4.4-3.3-7.6-7.6-7.6-4.2 0-7.2 3-7.2 6.8 0 1.4.4 2.7 1.1 3.8-1.1 1.4-1.1 3.7-1.1 5.9z" fill="#facc15"/>
          <path d="M9.6 18.8c-2.6.2-4.7 1.4-4.7 2.8 0 1.5 2.2 2.5 5.2 2.2l1.6-2.5z" fill="#f97316"/>
          <path d="M21.5 26.8c3.6-.5 7.2.4 9.5 2.5-2.6 2.8-6.4 3.4-9.8 2.2" fill="#fde047"/>
          <circle cx="15.2" cy="16.4" r="1.5" fill="#0f172a" stroke="none"/>
          <circle cx="14.8" cy="15.9" r="0.5" fill="#ffffff" stroke="none"/>
        </g>
      </svg>`;
    }

    if (tp === 'k') {
      return `<svg viewBox="0 0 45 45" class="chess-piece-svg" aria-label="${color === 'w' ? 'White' : 'Black'} King"${styleAttr}>
        <g fill="none" fill-rule="evenodd" stroke="${stroke}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
          <path d="M22.5 11.63V6M20 8h5" stroke="${crown}" stroke-width="1.9" stroke-linejoin="miter"/>
          <path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5" fill="${fill}" stroke-linecap="butt" stroke-linejoin="miter"/>
          <path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z" fill="${fill}"/>
          <path d="M11.5 30c5.5-3 15.5-3 21 0M11.5 33.5c5.5-3 15.5-3 21 0M11.5 37c5.5-3 15.5-3 21 0" stroke="${inner}"/>
        </g>
      </svg>`;
    }
    if (tp === 'q') {
      return `<svg viewBox="0 0 45 45" class="chess-piece-svg" aria-label="${color === 'w' ? 'White' : 'Black'} Queen"${styleAttr}>
        <g fill="${fill}" fill-rule="evenodd" stroke="${stroke}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="6" cy="12" r="2.2" fill="${crown}"/><circle cx="14" cy="9" r="2.2" fill="${crown}"/><circle cx="22.5" cy="8" r="2.2" fill="${crown}"/><circle cx="31" cy="9" r="2.2" fill="${crown}"/><circle cx="39" cy="12" r="2.2" fill="${crown}"/>
          <path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z" stroke-linecap="butt"/>
          <path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z" stroke-linecap="butt"/>
          <path d="M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0" fill="none" stroke="${inner}"/>
        </g>
      </svg>`;
    }
    if (tp === 'r') {
      return `<svg viewBox="0 0 45 45" class="chess-piece-svg" aria-label="${color === 'w' ? 'White' : 'Black'} Rook"${styleAttr}>
        <g fill="${fill}" fill-rule="evenodd" stroke="${stroke}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
          <path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5" stroke-linecap="butt"/>
          <path d="M34 14l-3 3H14l-3-3"/>
          <path d="M31 17v12.5H14V17" stroke-linecap="butt" stroke-linejoin="miter"/>
          <path d="M31 29.5l1.5 2.5h-20l1.5-2.5"/>
          <path d="M11 14h23M14 17h17M14 29.5h17" fill="none" stroke="${inner}" stroke-linejoin="miter"/>
        </g>
      </svg>`;
    }
    if (tp === 'b') {
      return `<svg viewBox="0 0 45 45" class="chess-piece-svg" aria-label="${color === 'w' ? 'White' : 'Black'} Bishop"${styleAttr}>
        <g fill="none" fill-rule="evenodd" stroke="${stroke}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
          <g fill="${fill}" stroke-linecap="butt">
            <path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.35.49-2.32.47-3-.5 1.35-1.46 3-2 3-2z"/>
            <path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z"/>
            <circle cx="22.5" cy="8" r="2.5" fill="${crown}"/>
          </g>
          <path d="M17.5 26h10M15 30h15m-7.5-14.5v5M20 18h5" stroke="${inner}" stroke-linejoin="miter"/>
        </g>
      </svg>`;
    }
    if (tp === 'n') {
      return `<svg viewBox="0 0 45 45" class="chess-piece-svg" aria-label="${color === 'w' ? 'White' : 'Black'} Knight"${styleAttr}>
        <g fill="none" fill-rule="evenodd" stroke="${stroke}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
          <path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21" fill="${fill}"/>
          <path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3" fill="${fill}"/>
          <circle cx="9.5" cy="25.5" r=".7" fill="${inner}" stroke="none"/>
          <circle cx="15" cy="15.5" r="1.15" fill="${inner}" stroke="none"/>
        </g>
      </svg>`;
    }
    if (tp === 'p') {
      return `<svg viewBox="0 0 45 45" class="chess-piece-svg" aria-label="${color === 'w' ? 'White' : 'Black'} Pawn"${styleAttr}>
        <path d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z" fill="${fill}" stroke="${stroke}" stroke-width="1.5" stroke-linecap="round"/>
      </svg>`;
    }
    return '';
  }

  function getPieceSvg(color, type, themeId) {
    if (String(type || '').toLowerCase() === 'duck') {
      return buildPieceSvg('w', 'duck', themeId);
    }
    if (!color || !type) return '';
    return buildPieceSvg(color, type, themeId);
  }

  function getAvatarSvg(avatarName, themeId) {
    const map = {
      king: ['w', 'k'],
      queen: ['w', 'q'],
      rook: ['w', 'r'],
      bishop: ['w', 'b'],
      knight: ['w', 'n'],
      pawn: ['w', 'p'],
      duck: ['w', 'duck']
    };
    const pair = map[avatarName] || ['w', 'n'];
    return buildPieceSvg(pair[0], pair[1], themeId);
  }

  global.ChessPieces = {
    PIECE_THEMES,
    setPieceTheme,
    getPieceTheme,
    getThemeConfig,
    getPieceSvg,
    getAvatarSvg
  };
})(typeof window !== 'undefined' ? window : globalThis);

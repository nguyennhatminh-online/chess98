/* Universal Chess Variant Engine (Node.js + Browser)
 * Full Lichess Variant Suite + Duck Chess (10 Complete Modes):
 * - standard    : Cờ Vua Cổ Điển (Standard)
 * - chess960    : Chess960 (Fischer Random, SP #0-#959)
 * - crazyhouse  : Crazyhouse (Thả quân đã ăn từ kho dự bị)
 * - antichess   : Antichess (Bắt buộc ăn quân, mất hết quân hoặc hết nước đi là thắng)
 * - atomic      : Atomic Chess (Ăn quân phát nổ 3x3, phá huỷ Vua đối thủ thắng ngay)
 * - horde       : Horde (Đội quân 36 Tốt Trắng đấu quân Đen tiêu chuẩn)
 * - koth        : Vua Lên Đồi (King of the Hill: đưa Vua vào d4/e4/d5/e5 thắng ngay)
 * - racingkings : Đua Vua (Racing Kings: không được chiếu, đưa Vua lên hàng 8 thắng)
 * - threecheck  : Chiếu Tướng 3 Lần (Three-Check: chiếu đủ 3 lần thắng ngay)
 * - duck        : Duck Chess (Cờ Con Vịt: đi quân xong đặt Vịt chặn đường, ăn Vua thắng)
 */
(function (globalScope) {
  const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const HILL_SQUARES = new Set(['d4', 'e4', 'd5', 'e5']);
  const GRID_VARIANTS = new Set(['antichess', 'atomic', 'horde', 'duck']);

  const HORDE_START_FEN = 'rnbqkbnr/pppppppp/8/1PP2PP1/PPPPPPPP/PPPPPPPP/PPPPPPPP/PPPPPPPP w kq - 0 1';
  const RACING_KINGS_START_FEN = '8/8/8/8/8/8/krbnNBRK/qrbnNBRQ w - - 0 1';
  const STANDARD_START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  const VARIANT_META = {
    standard: {
      id: 'standard',
      name: 'Cờ Vua Cổ Điển',
      label: 'Cờ Vua Cổ Điển',
      short: 'Standard',
      badge: 'Cổ điển',
      desc: 'Luật cờ vua tiêu chuẩn FIDE.'
    },
    chess960: {
      id: 'chess960',
      name: 'Chess960 (Fischer Random)',
      label: 'Chess960',
      short: 'Chess960',
      badge: '960',
      desc: '960 thế cờ khởi đầu ngẫu nhiên, phá bỏ lý thuyết khai cuộc thuộc lòng.'
    },
    crazyhouse: {
      id: 'crazyhouse',
      name: 'Crazyhouse (Thả Quân)',
      label: 'Crazyhouse',
      short: 'Crazyhouse',
      badge: 'Crazyhouse',
      desc: 'Quân ăn được chuyển vào kho dự bị của bạn và có thể thả lại xuống bàn cờ.'
    },
    antichess: {
      id: 'antichess',
      name: 'Antichess (Cờ Ăn Hết)',
      label: 'Antichess',
      short: 'Antichess',
      badge: 'Antichess',
      desc: 'Bắt buộc ăn quân nếu có thể! Mất hết quân hoặc hết nước đi là thắng.'
    },
    atomic: {
      id: 'atomic',
      name: 'Atomic Chess (Cờ Nguyên Tử)',
      label: 'Atomic Chess',
      short: 'Atomic',
      badge: 'Atomic',
      desc: 'Mỗi nước ăn quân gây vụ nổ 3x3 xoá sổ mọi quân lân cận (trừ Tốt). Nổ Vua đối thủ thắng ngay!'
    },
    horde: {
      id: 'horde',
      name: 'Horde (36 Tốt Đấu Quân)',
      label: 'Horde',
      short: 'Horde',
      badge: 'Horde',
      desc: 'Trắng có 36 quân Tốt áp đảo, Đen có đội hình tiêu chuẩn. Trắng chiếu hết Đen hoặc Đen ăn sạch Trắng!'
    },
    koth: {
      id: 'koth',
      name: 'Vua Lên Đồi (King of the Hill)',
      label: 'Vua Lên Đồi',
      short: 'Vua lên đồi',
      badge: 'KOTH',
      desc: 'Đưa Vua của bạn vào 1 trong 4 ô trung tâm (d4, e4, d5, e5) để thắng ngay!'
    },
    racingkings: {
      id: 'racingkings',
      name: 'Đua Vua (Racing Kings)',
      label: 'Racing Kings',
      short: 'Đua Vua',
      badge: 'Racing',
      desc: 'Cấm chiếu tướng! Đưa Vua lên hàng 8 trước để thắng (nếu Đen lên ngay lượt sau thì hoà).'
    },
    threecheck: {
      id: 'threecheck',
      name: 'Chiếu Tướng 3 Lần (Three-Check)',
      label: 'Three-Check',
      short: 'Chiếu 3 lần',
      badge: '3-Check',
      desc: 'Chiếu tướng đối thủ đủ 3 lần (hoặc chiếu hết) để giành chiến thắng.'
    },
    duck: {
      id: 'duck',
      name: 'Duck Chess (Cờ Con Vịt)',
      label: 'Duck Chess',
      short: 'Duck Chess',
      badge: 'Duck',
      desc: 'Sau mỗi nước đi, đặt Con Vịt chặn đường vào ô trống bất kỳ. Không có chiếu — ăn Vua đối thủ là thắng!'
    }
  };

  function getChessCtor() {
    if (typeof module !== 'undefined' && module.exports) {
      return require('chess.js').Chess;
    }
    return globalScope.Chess;
  }

  function cInCheck(c) {
    return typeof c.inCheck === 'function' ? c.inCheck() : c.in_check();
  }
  function cIsCheckmate(c) {
    return typeof c.isCheckmate === 'function' ? c.isCheckmate() : c.in_checkmate();
  }
  function cIsStalemate(c) {
    return typeof c.isStalemate === 'function' ? c.isStalemate() : c.in_stalemate();
  }
  function cIsThreefold(c) {
    return typeof c.isThreefoldRepetition === 'function' ? c.isThreefoldRepetition() : c.in_threefold_repetition();
  }
  function cIsInsufficient(c) {
    return typeof c.isInsufficientMaterial === 'function' ? c.isInsufficientMaterial() : c.insufficient_material();
  }
  function cIsDraw(c) {
    return typeof c.isDraw === 'function' ? c.isDraw() : c.in_draw();
  }

  // Authentic Scharnagl algorithm for Chess960 starting position (0..959)
  function generateChess960BackRank(spId) {
    const n = Number.isInteger(spId) ? ((spId % 960) + 960) % 960 : Math.floor(Math.random() * 960);
    const rank = new Array(8).fill(null);

    const n2 = Math.floor(n / 4);
    const b1 = n % 4;
    rank[b1 * 2 + 1] = 'b';

    const n3 = Math.floor(n2 / 4);
    const b2 = n2 % 4;
    rank[b2 * 2] = 'b';

    const n4 = Math.floor(n3 / 6);
    const qIdx = n3 % 6;
    let emptyIdx = 0;
    for (let i = 0; i < 8; i++) {
      if (!rank[i]) {
        if (emptyIdx === qIdx) {
          rank[i] = 'q';
          break;
        }
        emptyIdx++;
      }
    }

    const knightTable = [
      [0, 1], [0, 2], [0, 3], [0, 4],
      [1, 2], [1, 3], [1, 4],
      [2, 3], [2, 4], [3, 4]
    ];
    const [k1, k2] = knightTable[n4 % 10];
    const remaining = [];
    for (let i = 0; i < 8; i++) {
      if (!rank[i]) remaining.push(i);
    }
    rank[remaining[k1]] = 'n';
    rank[remaining[k2]] = 'n';

    const last3 = [];
    for (let i = 0; i < 8; i++) {
      if (!rank[i]) last3.push(i);
    }
    rank[last3[0]] = 'r';
    rank[last3[1]] = 'k';
    rank[last3[2]] = 'r';

    return { spId: n, rank };
  }

  function generateChess960Fen(spId) {
    const { spId: id, rank } = generateChess960BackRank(spId);
    const blackRank = rank.join('');
    const whiteRank = blackRank.toUpperCase();
    const castling = (rank[4] === 'k' && rank[0] === 'r' && rank[7] === 'r') ? 'KQkq' : '-';
    return {
      spId: id,
      fen: `${blackRank}/pppppppp/8/8/8/8/PPPPPPPP/${whiteRank} w ${castling} - 0 1`
    };
  }

  // ==================== SHARED GRID BOARD ENGINE ====================
  // Powers Antichess, Atomic Chess, Horde, and Duck Chess with 100% custom rule fidelity.

  function sqToRC(sq) {
    return { r: 8 - Number(sq[1]), c: FILES.indexOf(sq[0]) };
  }
  function rcToSq(r, c) {
    return FILES[c] + (8 - r);
  }
  function inBounds(r, c) {
    return r >= 0 && r < 8 && c >= 0 && c < 8;
  }

  function cloneGrid(grid) {
    return grid.map((row) => row.map((cell) => (cell ? { type: cell.type, color: cell.color } : null)));
  }

  function parseFenToGrid(fen) {
    const parts = String(fen || STANDARD_START_FEN).split(' ');
    const rows = parts[0].split('/');
    const grid = Array.from({ length: 8 }, () => Array(8).fill(null));
    for (let r = 0; r < 8; r++) {
      let c = 0;
      for (const ch of (rows[r] || '')) {
        if (ch >= '1' && ch <= '8') {
          c += Number(ch);
        } else {
          const color = ch === ch.toUpperCase() ? 'w' : 'b';
          grid[r][c] = { type: ch.toLowerCase(), color };
          c++;
        }
      }
    }
    return {
      grid,
      turn: parts[1] === 'b' ? 'b' : 'w',
      castling: parts[2] || '-',
      ep: parts[3] && parts[3] !== '-' ? parts[3] : '-',
      halfmove: Number(parts[4]) || 0,
      fullmove: Number(parts[5]) || 1
    };
  }

  function gridToFen(state) {
    const rows = [];
    for (let r = 0; r < 8; r++) {
      let empty = 0;
      let str = '';
      for (let c = 0; c < 8; c++) {
        const p = state.grid[r][c];
        if (!p) {
          empty++;
        } else {
          if (empty > 0) { str += empty; empty = 0; }
          str += p.color === 'w' ? p.type.toUpperCase() : p.type;
        }
      }
      if (empty > 0) str += empty;
      rows.push(str);
    }
    return `${rows.join('/')} ${state.turn} ${state.castling || '-'} ${state.ep || '-'} ${state.halfmove} ${state.fullmove}`;
  }

  function findKingRC(grid, color) {
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = grid[r][c];
        if (p && p.color === color && p.type === 'k') return { r, c };
      }
    }
    return null;
  }

  function areKingsAdjacent(grid) {
    const wk = findKingRC(grid, 'w');
    const bk = findKingRC(grid, 'b');
    if (!wk || !bk) return false;
    return Math.abs(wk.r - bk.r) <= 1 && Math.abs(wk.c - bk.c) <= 1;
  }

  function countPieces(grid, color) {
    let count = 0;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        if (grid[r][c] && grid[r][c].color === color) count++;
      }
    }
    return count;
  }

  function isSquareAttackedOnGrid(grid, targetR, targetC, attackerColor, blockedSq = null) {
    const blocked = blockedSq ? sqToRC(blockedSq) : null;
    const isBlocked = (r, c) => blocked && blocked.r === r && blocked.c === c;

    // Pawns
    const pawnDir = attackerColor === 'w' ? 1 : -1; // attacker sits one row behind target
    for (const dc of [-1, 1]) {
      const pr = targetR + pawnDir;
      const pc = targetC + dc;
      if (inBounds(pr, pc) && !isBlocked(pr, pc)) {
        const p = grid[pr][pc];
        if (p && p.color === attackerColor && p.type === 'p') return true;
      }
    }
    // Knights
    const jumps = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
    for (const [dr, dc] of jumps) {
      const nr = targetR + dr;
      const nc = targetC + dc;
      if (inBounds(nr, nc) && !isBlocked(nr, nc)) {
        const p = grid[nr][nc];
        if (p && p.color === attackerColor && p.type === 'n') return true;
      }
    }
    // King
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const kr = targetR + dr;
        const kc = targetC + dc;
        if (inBounds(kr, kc) && !isBlocked(kr, kc)) {
          const p = grid[kr][kc];
          if (p && p.color === attackerColor && p.type === 'k') return true;
        }
      }
    }
    // Orthogonal sliders (R, Q)
    for (const [dr, dc] of [[-1,0],[1,0],[0,-1],[0,1]]) {
      let r = targetR + dr, c = targetC + dc;
      while (inBounds(r, c)) {
        if (isBlocked(r, c)) break;
        const p = grid[r][c];
        if (p) {
          if (p.color === attackerColor && (p.type === 'r' || p.type === 'q')) return true;
          break;
        }
        r += dr;
        c += dc;
      }
    }
    // Diagonal sliders (B, Q)
    for (const [dr, dc] of [[-1,-1],[-1,1],[1,-1],[1,1]]) {
      let r = targetR + dr, c = targetC + dc;
      while (inBounds(r, c)) {
        if (isBlocked(r, c)) break;
        const p = grid[r][c];
        if (p) {
          if (p.color === attackerColor && (p.type === 'b' || p.type === 'q')) return true;
          break;
        }
        r += dr;
        c += dc;
      }
    }
    return false;
  }

  function isKingInCheckOnGrid(grid, color, variant) {
    const k = findKingRC(grid, color);
    if (!k) return false;
    if (variant === 'atomic' && areKingsAdjacent(grid)) return false;
    const opp = color === 'w' ? 'b' : 'w';
    return isSquareAttackedOnGrid(grid, k.r, k.c, opp, null);
  }

  function generatePseudoGridMoves(state, variant, duckSquare = null) {
    const { grid, turn, ep, castling } = state;
    const opp = turn === 'w' ? 'b' : 'w';
    const duckRC = duckSquare ? sqToRC(duckSquare) : null;
    const isDuck = (r, c) => duckRC && duckRC.r === r && duckRC.c === c;
    const allMoves = [];

    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = grid[r][c];
        if (!p || p.color !== turn) continue;
        const from = rcToSq(r, c);

        const pushMove = (tr, tc, captured, flags = 'n', extra = {}) => {
          const to = rcToSq(tr, tc);
          const isPromo = p.type === 'p' && (tr === 0 || tr === 7);
          if (isPromo) {
            const promos = variant === 'antichess' ? ['q', 'r', 'b', 'n', 'k'] : ['q', 'r', 'b', 'n'];
            for (const promo of promos) {
              allMoves.push({
                from, to, color: turn, piece: p.type,
                captured: captured || undefined,
                promotion: promo,
                flags: captured ? 'cp' : 'p',
                san: `${captured ? from[0] + 'x' : ''}${to}=${promo.toUpperCase()}`,
                ...extra
              });
            }
          } else {
            const pLetter = p.type === 'p' ? '' : p.type.toUpperCase();
            const capStr = captured ? (p.type === 'p' ? from[0] + 'x' : 'x') : '';
            const san = extra.castleSide === 'k'
              ? 'O-O'
              : extra.castleSide === 'q'
                ? 'O-O-O'
                : `${pLetter}${capStr}${to}`;
            allMoves.push({
              from, to, color: turn, piece: p.type,
              captured: captured || undefined,
              flags: captured ? 'c' : flags,
              san,
              ...extra
            });
          }
        };

        if (p.type === 'p') {
          const dir = turn === 'w' ? -1 : 1;
          const canDouble = variant === 'horde' && turn === 'w'
            ? (r === 6 || r === 7)
            : (r === (turn === 'w' ? 6 : 1));
          if (inBounds(r + dir, c) && !grid[r + dir][c] && !isDuck(r + dir, c)) {
            pushMove(r + dir, c, null, 'n');
            if (canDouble && inBounds(r + 2 * dir, c) && !grid[r + 2 * dir][c] && !isDuck(r + 2 * dir, c)) {
              pushMove(r + 2 * dir, c, null, 'b', { epTarget: rcToSq(r + dir, c) });
            }
          }
          for (const dc of [-1, 1]) {
            const tr = r + dir;
            const tc = c + dc;
            if (!inBounds(tr, tc) || isDuck(tr, tc)) continue;
            const target = grid[tr][tc];
            if (target && target.color === opp) {
              pushMove(tr, tc, target.type, 'c');
            } else if (ep && ep !== '-' && rcToSq(tr, tc) === ep) {
              const epVictim = grid[r][tc];
              if (epVictim && epVictim.color === opp && epVictim.type === 'p') {
                pushMove(tr, tc, 'p', 'e', { epCaptureRC: { r, c: tc } });
              }
            }
          }
        } else if (p.type === 'n') {
          const jumps = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
          for (const [dr, dc] of jumps) {
            const tr = r + dr, tc = c + dc;
            if (!inBounds(tr, tc) || isDuck(tr, tc)) continue;
            const t = grid[tr][tc];
            if (!t) pushMove(tr, tc, null);
            else if (t.color === opp) pushMove(tr, tc, t.type);
          }
        } else if (p.type === 'k') {
          for (let dr = -1; dr <= 1; dr++) {
            for (let dc = -1; dc <= 1; dc++) {
              if (dr === 0 && dc === 0) continue;
              const tr = r + dr, tc = c + dc;
              if (!inBounds(tr, tc) || isDuck(tr, tc)) continue;
              const t = grid[tr][tc];
              if (!t) {
                pushMove(tr, tc, null);
              } else if (t.color === opp) {
                // In Atomic Chess, Kings can NEVER capture (would explode themselves)
                if (variant !== 'atomic') {
                  pushMove(tr, tc, t.type);
                }
              }
            }
          }
          // Castling for atomic, horde (black), duck
          if (variant !== 'antichess' && castling && castling !== '-') {
            const homeR = turn === 'w' ? 7 : 0;
            const kChar = turn === 'w' ? 'K' : 'k';
            const qChar = turn === 'w' ? 'Q' : 'q';
            if (r === homeR && c === 4) {
              const checkCastleSafe = (col) => variant === 'duck' || !isSquareAttackedOnGrid(grid, homeR, col, opp, duckSquare);
              if (castling.includes(kChar) &&
                !grid[homeR][5] && !grid[homeR][6] && !isDuck(homeR, 5) && !isDuck(homeR, 6) &&
                grid[homeR][7]?.type === 'r' && grid[homeR][7]?.color === turn &&
                checkCastleSafe(4) && checkCastleSafe(5) && checkCastleSafe(6)) {
                pushMove(homeR, 6, null, 'k', { castleSide: 'k', rookFrom: { r: homeR, c: 7 }, rookTo: { r: homeR, c: 5 } });
              }
              if (castling.includes(qChar) &&
                !grid[homeR][3] && !grid[homeR][2] && !grid[homeR][1] &&
                !isDuck(homeR, 3) && !isDuck(homeR, 2) && !isDuck(homeR, 1) &&
                grid[homeR][0]?.type === 'r' && grid[homeR][0]?.color === turn &&
                checkCastleSafe(4) && checkCastleSafe(3) && checkCastleSafe(2)) {
                pushMove(homeR, 2, null, 'q', { castleSide: 'q', rookFrom: { r: homeR, c: 0 }, rookTo: { r: homeR, c: 3 } });
              }
            }
          }
        } else {
          const dirs = [];
          if (p.type === 'b' || p.type === 'q') dirs.push([-1,-1],[-1,1],[1,-1],[1,1]);
          if (p.type === 'r' || p.type === 'q') dirs.push([-1,0],[1,0],[0,-1],[0,1]);
          for (const [dr, dc] of dirs) {
            let tr = r + dr, tc = c + dc;
            while (inBounds(tr, tc)) {
              if (isDuck(tr, tc)) break;
              const t = grid[tr][tc];
              if (!t) {
                pushMove(tr, tc, null);
              } else {
                if (t.color === opp) pushMove(tr, tc, t.type);
                break;
              }
              tr += dr;
              tc += dc;
            }
          }
        }
      }
    }
    return allMoves;
  }

  function applyGridMove(state, move, variant) {
    const nextGrid = cloneGrid(state.grid);
    const { r: fr, c: fc } = sqToRC(move.from);
    const { r: tr, c: tc } = sqToRC(move.to);
    const movingPiece = { ...nextGrid[fr][fc] };
    nextGrid[fr][fc] = null;

    if (move.epCaptureRC) {
      nextGrid[move.epCaptureRC.r][move.epCaptureRC.c] = null;
    }
    if (move.castleSide && move.rookFrom && move.rookTo) {
      nextGrid[move.rookTo.r][move.rookTo.c] = nextGrid[move.rookFrom.r][move.rookFrom.c];
      nextGrid[move.rookFrom.r][move.rookFrom.c] = null;
    }

    const explodedSquares = [];
    if (variant === 'atomic' && move.captured) {
      // Atomic explosion: destroy capturing piece, captured piece, and all adjacent non-pawn pieces!
      nextGrid[tr][tc] = null;
      explodedSquares.push(move.to);
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const er = tr + dr;
          const ec = tc + dc;
          if (!inBounds(er, ec)) continue;
          const victim = nextGrid[er][ec];
          if (victim && victim.type !== 'p') {
            nextGrid[er][ec] = null;
            explodedSquares.push(rcToSq(er, ec));
          }
        }
      }
    } else {
      if (move.promotion) {
        movingPiece.type = move.promotion;
      }
      nextGrid[tr][tc] = movingPiece;
    }

    // Update castling rights
    let castling = state.castling || '-';
    if (castling !== '-') {
      const strip = (ch) => { castling = castling.replace(ch, ''); };
      if (movingPiece.type === 'k') {
        if (movingPiece.color === 'w') { strip('K'); strip('Q'); }
        else { strip('k'); strip('q'); }
      }
      const touched = [move.from, move.to, ...explodedSquares];
      if (touched.includes('a1')) strip('Q');
      if (touched.includes('h1')) strip('K');
      if (touched.includes('a8')) strip('q');
      if (touched.includes('h8')) strip('k');
      if (!castling) castling = '-';
    }

    const nextTurn = variant === 'duck' ? state.turn : (state.turn === 'w' ? 'b' : 'w');
    const nextFull = (variant !== 'duck' && state.turn === 'b') ? state.fullmove + 1 : state.fullmove;
    const nextHalf = (move.piece === 'p' || move.captured) ? 0 : state.halfmove + 1;

    return {
      state: {
        grid: nextGrid,
        turn: nextTurn,
        castling,
        ep: move.epTarget || '-',
        halfmove: nextHalf,
        fullmove: nextFull
      },
      explodedSquares
    };
  }

  function generateLegalGridMoves(state, variant, filterSquare = null, duckSquare = null) {
    const pseudo = generatePseudoGridMoves(state, variant, duckSquare);
    let legal = [];

    if (variant === 'antichess') {
      const captures = pseudo.filter((m) => Boolean(m.captured));
      legal = captures.length > 0 ? captures : pseudo;
    } else if (variant === 'duck') {
      // No check restrictions in Duck Chess; all pseudo-legal moves not blocked by duck are legal
      legal = pseudo;
    } else if (variant === 'atomic') {
      const mover = state.turn;
      const opp = mover === 'w' ? 'b' : 'w';
      for (const m of pseudo) {
        const res = applyGridMove(state, m, 'atomic');
        const myKing = findKingRC(res.state.grid, mover);
        if (!myKing) continue; // Cannot blow up your own King!
        const oppKing = findKingRC(res.state.grid, opp);
        if (!oppKing) {
          // Blowing up opponent's king wins immediately (even if my king was in check!)
          legal.push(m);
          continue;
        }
        if (!isKingInCheckOnGrid(res.state.grid, mover, 'atomic')) {
          legal.push(m);
        }
      }
    } else if (variant === 'horde') {
      const mover = state.turn;
      for (const m of pseudo) {
        if (mover === 'w') {
          // White has no king in Horde! All pseudo-legal moves are legal.
          legal.push(m);
        } else {
          const res = applyGridMove(state, m, 'horde');
          if (!isKingInCheckOnGrid(res.state.grid, 'b', 'horde')) {
            legal.push(m);
          }
        }
      }
    }

    if (filterSquare) {
      return legal.filter((m) => m.from === filterSquare);
    }
    return legal;
  }

  // ==================== CRAZYHOUSE DROP HELPERS ====================

  function createEmptyPockets() {
    return {
      w: { p: 0, n: 0, b: 0, r: 0, q: 0 },
      b: { p: 0, n: 0, b: 0, r: 0, q: 0 }
    };
  }

  function clonePockets(pockets) {
    return {
      w: { ...pockets.w },
      b: { ...pockets.b }
    };
  }

  function buildFenWithPiecePlaced(chess, pieceType, color, targetSq) {
    const fenParts = chess.fen().split(' ');
    const state = parseFenToGrid(chess.fen());
    const { r, c } = sqToRC(targetSq);
    if (state.grid[r][c]) return null;
    state.grid[r][c] = { type: pieceType, color };
    const nextTurn = color === 'w' ? 'b' : 'w';
    const nextFull = color === 'b' ? (Number(fenParts[5]) || 1) + 1 : (Number(fenParts[5]) || 1);
    const boardOnly = gridToFen(state).split(' ')[0];
    return `${boardOnly} ${nextTurn} ${fenParts[2] || '-'} - 0 ${nextFull}`;
  }

  function isKingInCheckInFen(fen, colorToCheck) {
    const ChessCtor = getChessCtor();
    const parts = fen.split(' ');
    const testFen = `${parts[0]} ${colorToCheck} - - 0 1`;
    try {
      const tmp = new ChessCtor(testFen);
      return cInCheck(tmp);
    } catch {
      return true;
    }
  }

  function getLegalCrazyhouseDrops(chess, pockets, color, filterPiece) {
    const drops = [];
    const pocket = pockets[color];
    if (!pocket) return drops;
    const types = filterPiece ? [filterPiece] : ['q', 'r', 'b', 'n', 'p'];
    const board = chess.board();

    for (const pieceType of types) {
      if (!pocket[pieceType] || pocket[pieceType] <= 0) continue;
      for (let r = 0; r < 8; r++) {
        if (pieceType === 'p' && (r === 0 || r === 7)) continue;
        for (let c = 0; c < 8; c++) {
          if (board[r][c]) continue;
          const sq = rcToSq(r, c);
          const candidateFen = buildFenWithPiecePlaced(chess, pieceType, color, sq);
          if (!candidateFen) continue;
          if (!isKingInCheckInFen(candidateFen, color)) {
            drops.push({
              drop: pieceType,
              to: sq,
              color,
              piece: pieceType,
              san: `${pieceType === 'p' ? '' : pieceType.toUpperCase()}@${sq}`,
              flags: 'd',
              fenAfter: candidateFen
            });
          }
        }
      }
    }
    return drops;
  }

  // ==================== UNIFIED VARIANT GAME CLASS ====================

  class VariantChess {
    constructor(variant = 'standard', initialState = null) {
      this.variant = VARIANT_META[variant] ? variant : 'standard';
      this.ChessCtor = getChessCtor();
      this.chess960Id = null;
      this.pockets = createEmptyPockets();
      this.promotedSquares = new Set();
      this.checksGiven = { w: 0, b: 0 };
      this.duckSquare = null;
      this.duckPhase = 'move'; // 'move' | 'place_duck'
      this.lastExplodedSquares = [];

      if (initialState && initialState.fen) {
        this.loadState(initialState);
      } else {
        this.reset();
      }
    }

    reset(spId) {
      this.pockets = createEmptyPockets();
      this.promotedSquares = new Set();
      this.checksGiven = { w: 0, b: 0 };
      this.chess960Id = null;
      this.duckSquare = null;
      this.duckPhase = 'move';
      this.lastExplodedSquares = [];

      if (this.variant === 'chess960') {
        const gen = generateChess960Fen(spId);
        this.chess960Id = gen.spId;
        this.chess = new this.ChessCtor(gen.fen);
        this.gridState = null;
      } else if (this.variant === 'racingkings') {
        this.chess = new this.ChessCtor(RACING_KINGS_START_FEN);
        this.gridState = null;
      } else if (this.variant === 'antichess') {
        this.gridState = parseFenToGrid('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w - - 0 1');
        this.chess = null;
      } else if (this.variant === 'atomic') {
        this.gridState = parseFenToGrid(STANDARD_START_FEN);
        this.chess = null;
      } else if (this.variant === 'horde') {
        this.gridState = parseFenToGrid(HORDE_START_FEN);
        this.chess = null;
      } else if (this.variant === 'duck') {
        this.gridState = parseFenToGrid(STANDARD_START_FEN);
        this.chess = null;
      } else {
        this.chess = new this.ChessCtor();
        this.gridState = null;
      }
    }

    loadState(state) {
      if (state.variant && VARIANT_META[state.variant]) {
        this.variant = state.variant;
      }
      this.chess960Id = state.chess960Id ?? null;
      this.pockets = state.pockets ? clonePockets(state.pockets) : createEmptyPockets();
      this.promotedSquares = new Set(Array.isArray(state.promotedSquares) ? state.promotedSquares : []);
      this.checksGiven = state.checksGiven ? { w: Number(state.checksGiven.w) || 0, b: Number(state.checksGiven.b) || 0 } : { w: 0, b: 0 };
      this.duckSquare = state.duckSquare || null;
      this.duckPhase = state.duckPhase === 'place_duck' ? 'place_duck' : 'move';
      this.lastExplodedSquares = Array.isArray(state.explodedSquares) ? state.explodedSquares : [];

      if (GRID_VARIANTS.has(this.variant)) {
        this.gridState = parseFenToGrid(state.fen);
        this.chess = null;
      } else {
        this.chess = new this.ChessCtor(state.fen);
        this.gridState = null;
      }
    }

    serializeState() {
      return {
        variant: this.variant,
        fen: this.fen(),
        turn: this.turn(),
        inCheck: this.inCheck(),
        chess960Id: this.chess960Id,
        pockets: clonePockets(this.pockets),
        promotedSquares: Array.from(this.promotedSquares),
        checksGiven: { ...this.checksGiven },
        duckSquare: this.duckSquare,
        duckPhase: this.duckPhase,
        explodedSquares: this.lastExplodedSquares,
        mustCapture: this.variant === 'antichess' && this.hasMandatoryCapture()
      };
    }

    fen() {
      if (GRID_VARIANTS.has(this.variant)) return gridToFen(this.gridState);
      return this.chess.fen();
    }

    turn() {
      if (GRID_VARIANTS.has(this.variant)) return this.gridState.turn;
      return this.chess.turn();
    }

    board() {
      if (GRID_VARIANTS.has(this.variant)) return this.gridState.grid;
      return this.chess.board();
    }

    get(sq) {
      if (GRID_VARIANTS.has(this.variant)) {
        const { r, c } = sqToRC(sq);
        return inBounds(r, c) ? this.gridState.grid[r][c] : null;
      }
      return this.chess.get(sq);
    }

    inCheck() {
      if (this.variant === 'antichess' || this.variant === 'duck' || this.variant === 'racingkings') return false;
      if (this.variant === 'atomic') {
        return isKingInCheckOnGrid(this.gridState.grid, this.gridState.turn, 'atomic');
      }
      if (this.variant === 'horde') {
        return this.gridState.turn === 'b' && isKingInCheckOnGrid(this.gridState.grid, 'b', 'horde');
      }
      return cInCheck(this.chess);
    }

    hasMandatoryCapture() {
      if (this.variant !== 'antichess') return false;
      const moves = generateLegalGridMoves(this.gridState, 'antichess');
      return moves.length > 0 && Boolean(moves[0].captured);
    }

    legalDuckSquares() {
      if (this.variant !== 'duck' || this.duckPhase !== 'place_duck') return [];
      const squares = [];
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const sq = rcToSq(r, c);
          if (!this.gridState.grid[r][c] && sq !== this.duckSquare) {
            squares.push(sq);
          }
        }
      }
      return squares;
    }

    moves(opts = {}) {
      if (this.variant === 'duck' && this.duckPhase === 'place_duck') {
        return [];
      }
      if (GRID_VARIANTS.has(this.variant)) {
        return generateLegalGridMoves(this.gridState, this.variant, opts.square || null, this.variant === 'duck' ? this.duckSquare : null);
      }
      const raw = this.chess.moves({ square: opts.square, verbose: true });
      if (this.variant === 'racingkings') {
        // Racing Kings: NO move may give check!
        return raw.filter((m) => !(m.san && (m.san.includes('+') || m.san.includes('#'))));
      }
      return raw;
    }

    legalDrops(pieceType = null) {
      if (this.variant !== 'crazyhouse') return [];
      return getLegalCrazyhouseDrops(this.chess, this.pockets, this.turn(), pieceType);
    }

    move(input) {
      const mover = this.turn();
      const fenBefore = this.fen();
      this.lastExplodedSquares = [];

      // Duck Chess Phase 2: Place Duck
      if (this.variant === 'duck' && input && input.placeDuck) {
        if (this.duckPhase !== 'place_duck') return null;
        const targetSq = String(input.placeDuck).toLowerCase();
        if (!/^[a-h][1-8]$/.test(targetSq) || targetSq === this.duckSquare) return null;
        const { r, c } = sqToRC(targetSq);
        if (this.gridState.grid[r][c]) return null;

        this.duckSquare = targetSq;
        this.duckPhase = 'move';
        if (mover === 'b') this.gridState.fullmove++;
        this.gridState.turn = mover === 'w' ? 'b' : 'w';

        return {
          placeDuck: targetSq,
          from: 'duck',
          to: targetSq,
          color: mover,
          piece: 'duck',
          san: `🦆@${targetSq}`,
          flags: 'duck',
          fenBefore,
          fenAfter: this.fen(),
          duckSquare: this.duckSquare,
          duckPhase: this.duckPhase,
          inCheck: false
        };
      }

      // Crazyhouse drop move
      if (this.variant === 'crazyhouse' && input && input.drop && input.to) {
        const dropType = String(input.drop).toLowerCase();
        const drops = this.legalDrops(dropType);
        const matched = drops.find((d) => d.to === input.to);
        if (!matched) return null;

        this.pockets[mover][dropType] = Math.max(0, (this.pockets[mover][dropType] || 0) - 1);
        this.chess = new this.ChessCtor(matched.fenAfter);
        const nowCheck = cInCheck(this.chess);
        return {
          drop: dropType,
          from: `pocket:${dropType}`,
          to: input.to,
          color: mover,
          piece: dropType,
          san: matched.san + (nowCheck ? '+' : ''),
          flags: 'd',
          fenBefore,
          fenAfter: this.fen(),
          inCheck: nowCheck
        };
      }

      // Grid-engine variants: Antichess, Atomic, Horde, Duck (move phase)
      if (GRID_VARIANTS.has(this.variant)) {
        if (this.variant === 'duck' && this.duckPhase !== 'move') return null;
        const legal = generateLegalGridMoves(this.gridState, this.variant, input.from, this.variant === 'duck' ? this.duckSquare : null);
        const matched = legal.find((m) => m.to === input.to && (!m.promotion || m.promotion === (input.promotion || 'q')));
        if (!matched) return null;

        const applied = applyGridMove(this.gridState, matched, this.variant);
        this.gridState = applied.state;
        this.lastExplodedSquares = applied.explodedSquares || [];

        if (this.variant === 'duck') {
          const opp = mover === 'w' ? 'b' : 'w';
          const oppKingAlive = Boolean(findKingRC(this.gridState.grid, opp));
          this.duckPhase = oppKingAlive ? 'place_duck' : 'move';
        }

        const nowCheck = this.inCheck();
        return {
          ...matched,
          fenBefore,
          fenAfter: this.fen(),
          inCheck: nowCheck,
          explodedSquares: this.lastExplodedSquares,
          duckSquare: this.duckSquare,
          duckPhase: this.duckPhase
        };
      }

      // Racing Kings: reject checks
      if (this.variant === 'racingkings') {
        const legal = this.moves({ square: input.from });
        const matched = legal.find((m) => m.to === input.to && (!m.promotion || m.promotion === (input.promotion || 'q')));
        if (!matched) return null;
      }

      // Standard / Chess960 / Crazyhouse board move / KOTH / Racing Kings / Three-Check
      let moveObj = null;
      try {
        moveObj = this.chess.move({
          from: input.from,
          to: input.to,
          promotion: input.promotion || 'q'
        });
      } catch {
        return null;
      }
      if (!moveObj) return null;

      if (this.variant === 'crazyhouse') {
        const wasPromotedMover = this.promotedSquares.has(moveObj.from);
        this.promotedSquares.delete(moveObj.from);
        if (moveObj.captured) {
          const capSq = moveObj.flags && moveObj.flags.includes('e')
            ? moveObj.to[0] + moveObj.from[1]
            : moveObj.to;
          const capWasPromoted = this.promotedSquares.has(capSq);
          this.promotedSquares.delete(capSq);
          const pocketType = capWasPromoted ? 'p' : moveObj.captured;
          if (this.pockets[mover][pocketType] !== undefined) {
            this.pockets[mover][pocketType]++;
          }
        }
        if (moveObj.promotion || wasPromotedMover) {
          this.promotedSquares.add(moveObj.to);
        }
      }

      const nowCheck = cInCheck(this.chess);
      if (this.variant === 'threecheck' && nowCheck) {
        this.checksGiven[mover]++;
      }

      return {
        ...moveObj,
        fenBefore,
        fenAfter: this.fen(),
        inCheck: nowCheck
      };
    }

    getGameOverStatus(lastMoverColor) {
      // 1. Duck Chess win/stalemate
      if (this.variant === 'duck') {
        const wk = findKingRC(this.gridState.grid, 'w');
        const bk = findKingRC(this.gridState.grid, 'b');
        if (!bk) return { over: true, winnerColor: 'w', reason: 'Trắng đã bắt được Vua Đen (Duck Chess)!' };
        if (!wk) return { over: true, winnerColor: 'b', reason: 'Đen đã bắt được Vua Trắng (Duck Chess)!' };
        if (this.duckPhase === 'move') {
          const nextMoves = generateLegalGridMoves(this.gridState, 'duck', null, this.duckSquare);
          if (nextMoves.length === 0) {
            const stalemated = this.turn();
            return {
              over: true,
              winnerColor: stalemated,
              reason: `${stalemated === 'w' ? 'Trắng' : 'Đen'} bị bí nước — thắng theo luật Duck Chess!`
            };
          }
        }
        if (this.gridState.halfmove >= 100) return { over: true, winnerColor: 'draw', reason: 'Hoà do luật 50 nước' };
        return { over: false };
      }

      // 2. Atomic Chess win/stalemate
      if (this.variant === 'atomic') {
        const wk = findKingRC(this.gridState.grid, 'w');
        const bk = findKingRC(this.gridState.grid, 'b');
        if (!bk) return { over: true, winnerColor: 'w', reason: 'Vua Đen bị thổi bay bởi vụ nổ nguyên tử!' };
        if (!wk) return { over: true, winnerColor: 'b', reason: 'Vua Trắng bị thổi bay bởi vụ nổ nguyên tử!' };
        const nextMoves = generateLegalGridMoves(this.gridState, 'atomic');
        if (nextMoves.length === 0) {
          if (this.inCheck()) {
            const winner = this.turn() === 'w' ? 'b' : 'w';
            return { over: true, winnerColor: winner, reason: 'Chiếu hết nguyên tử (Atomic Checkmate)!' };
          }
          return { over: true, winnerColor: 'draw', reason: 'Hết nước đi (Stalemate)' };
        }
        if (this.gridState.halfmove >= 100) return { over: true, winnerColor: 'draw', reason: 'Hoà do luật 50 nước' };
        return { over: false };
      }

      // 3. Horde Chess win/stalemate
      if (this.variant === 'horde') {
        const wCount = countPieces(this.gridState.grid, 'w');
        if (wCount === 0) return { over: true, winnerColor: 'b', reason: 'Đen đã tiêu diệt toàn bộ đội quân Trắng (Horde)!' };
        const nextMoves = generateLegalGridMoves(this.gridState, 'horde');
        if (nextMoves.length === 0) {
          if (this.turn() === 'b' && this.inCheck()) {
            return { over: true, winnerColor: 'w', reason: 'Đội quân Tốt Trắng đã chiếu hết Vua Đen (Horde)!' };
          }
          return { over: true, winnerColor: 'draw', reason: 'Hết nước đi (Stalemate)' };
        }
        if (this.gridState.halfmove >= 100) return { over: true, winnerColor: 'draw', reason: 'Hoà do luật 50 nước' };
        return { over: false };
      }

      // 4. Antichess win/draw rules
      if (this.variant === 'antichess') {
        const wCount = countPieces(this.gridState.grid, 'w');
        const bCount = countPieces(this.gridState.grid, 'b');
        if (wCount === 0) return { over: true, winnerColor: 'w', reason: 'Trắng đã mất hết quân (Antichess)!' };
        if (bCount === 0) return { over: true, winnerColor: 'b', reason: 'Đen đã mất hết quân (Antichess)!' };
        const nextMoves = generateLegalGridMoves(this.gridState, 'antichess');
        if (nextMoves.length === 0) {
          const sideToMove = this.turn();
          return {
            over: true,
            winnerColor: sideToMove,
            reason: `${sideToMove === 'w' ? 'Trắng' : 'Đen'} hết nước đi hợp lệ (Antichess thắng)!`
          };
        }
        if (this.gridState.halfmove >= 100) {
          return { over: true, winnerColor: 'draw', reason: 'Hoà do luật 50 nước' };
        }
        return { over: false };
      }

      // 5. Racing Kings win/draw check
      if (this.variant === 'racingkings') {
        const board = this.chess.board();
        let wOn8 = false;
        let bOn8 = false;
        let bCanReach8 = false;
        for (let c = 0; c < 8; c++) {
          if (board[0][c]?.type === 'k' && board[0][c]?.color === 'w') wOn8 = true;
          if (board[0][c]?.type === 'k' && board[0][c]?.color === 'b') bOn8 = true;
        }
        if (wOn8 && bOn8) {
          return { over: true, winnerColor: 'draw', reason: 'Cả hai Vua cùng chạm đích hàng 8 — Hoà (Racing Kings)!' };
        }
        if (bOn8) {
          return { over: true, winnerColor: 'b', reason: 'Vua Đen chạm đích hàng 8 trước (Racing Kings)!' };
        }
        if (wOn8) {
          if (this.turn() === 'b') {
            const bMoves = this.moves();
            bCanReach8 = bMoves.some((m) => m.piece === 'k' && m.to[1] === '8');
          }
          if (!bCanReach8) {
            return { over: true, winnerColor: 'w', reason: 'Vua Trắng chạm đích hàng 8 trước (Racing Kings)!' };
          }
        }
        const legal = this.moves();
        if (legal.length === 0) {
          return { over: true, winnerColor: 'draw', reason: 'Hết nước đi hợp lệ (Hoà Racing Kings)' };
        }
        if (cIsThreefold(this.chess)) return { over: true, winnerColor: 'draw', reason: 'Hoà do lặp lại 3 lần' };
        return { over: false };
      }

      // 6. King of the Hill win check
      if (this.variant === 'koth') {
        const board = this.chess.board();
        for (let r = 0; r < 8; r++) {
          for (let c = 0; c < 8; c++) {
            const p = board[r][c];
            if (p && p.type === 'k') {
              const sq = rcToSq(r, c);
              if (HILL_SQUARES.has(sq)) {
                return {
                  over: true,
                  winnerColor: p.color,
                  reason: `Vua ${p.color === 'w' ? 'Trắng' : 'Đen'} đã chinh phục đỉnh đồi (${sq.toUpperCase()})!`
                };
              }
            }
          }
        }
      }

      // 7. Three-Check win check
      if (this.variant === 'threecheck') {
        if (this.checksGiven.w >= 3) {
          return { over: true, winnerColor: 'w', reason: 'Trắng chiếu tướng đủ 3 lần (Three-Check)!' };
        }
        if (this.checksGiven.b >= 3) {
          return { over: true, winnerColor: 'b', reason: 'Đen chiếu tướng đủ 3 lần (Three-Check)!' };
        }
      }

      // 8. Crazyhouse checkmate/stalemate accounts for legal pocket drops
      if (this.variant === 'crazyhouse') {
        const boardMoves = this.chess.moves();
        const dropMoves = this.legalDrops();
        if (boardMoves.length === 0 && dropMoves.length === 0) {
          if (cInCheck(this.chess)) {
            const winner = this.turn() === 'w' ? 'b' : 'w';
            return { over: true, winnerColor: winner, reason: 'Chiếu hết (Crazyhouse Checkmate)' };
          }
          return { over: true, winnerColor: 'draw', reason: 'Hết nước đi (Stalemate)' };
        }
        if (cIsThreefold(this.chess)) {
          return { over: true, winnerColor: 'draw', reason: 'Hoà do lặp lại 3 lần' };
        }
        return { over: false };
      }

      // 9. Standard / Chess960 / KOTH / Three-Check standard endings
      if (cIsCheckmate(this.chess)) {
        const winner = lastMoverColor || (this.turn() === 'w' ? 'b' : 'w');
        return { over: true, winnerColor: winner, reason: 'Chiếu hết (Checkmate)' };
      }
      if (cIsStalemate(this.chess)) {
        return { over: true, winnerColor: 'draw', reason: 'Hết nước đi (Stalemate)' };
      }
      if (cIsThreefold(this.chess)) {
        return { over: true, winnerColor: 'draw', reason: 'Hoà do lặp lại 3 lần' };
      }
      if (cIsInsufficient(this.chess)) {
        return { over: true, winnerColor: 'draw', reason: 'Hoà do thiếu lực lượng chiếu hết' };
      }
      if (cIsDraw(this.chess)) {
        return { over: true, winnerColor: 'draw', reason: 'Hoà cờ (Draw)' };
      }
      return { over: false };
    }

    // Smart ELO-scaled Bot Move Selector for all 10 variants
    chooseVariantBotMove(targetElo = 1400) {
      // Duck placement phase
      if (this.variant === 'duck' && this.duckPhase === 'place_duck') {
        const sqs = this.legalDuckSquares();
        if (!sqs.length) return null;
        const opp = this.turn() === 'w' ? 'b' : 'w';
        const oppKing = findKingRC(this.gridState.grid, opp);
        let bestSq = sqs[0];
        let bestScore = -Infinity;
        for (const sq of sqs) {
          const { r, c } = sqToRC(sq);
          let sc = Math.random() * 1.5;
          if (HILL_SQUARES.has(sq)) sc += 2.2;
          if (oppKing) {
            const dist = Math.abs(r - oppKing.r) + Math.abs(c - oppKing.c);
            if (dist === 1 || dist === 2) sc += 2.5;
          }
          if (sc > bestScore) { bestScore = sc; bestSq = sq; }
        }
        return { placeDuck: bestSq };
      }

      const boardMoves = this.moves();
      const drops = this.variant === 'crazyhouse' ? this.legalDrops() : [];
      const candidates = [...boardMoves, ...drops];
      if (!candidates.length) return null;

      // Noise scales smoothly with targetElo (400 = playful randomness, 2800+ = sharp tactical)
      const clampedElo = Math.max(400, Math.min(3200, Number(targetElo) || 1400));
      const noiseScale = Math.max(0.15, (3000 - clampedElo) / 600);

      const vals = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 40 };
      let bestScore = -Infinity;
      let bestMove = candidates[0];

      for (const m of candidates) {
        let score = (Math.random() - 0.3) * noiseScale;

        if (this.variant === 'antichess') {
          score += (vals[m.piece] || 1) * 0.8;
          if (m.captured) score -= (vals[m.captured] || 1) * 0.4;
          if (m.promotion === 'r' || m.promotion === 'n') score += 1.2;
        } else if (this.variant === 'racingkings') {
          if (m.piece === 'k') {
            const rankNum = Number(m.to[1]);
            score += rankNum * 8;
            if (rankNum === 8) score += 5000;
          }
          if (m.captured) score += (vals[m.captured] || 1) * 2.4;
        } else if (this.variant === 'atomic') {
          if (m.captured) {
            const sim = applyGridMove(this.gridState, m, 'atomic');
            const opp = this.turn() === 'w' ? 'b' : 'w';
            if (!findKingRC(sim.state.grid, opp)) score += 9000;
            else score += (sim.explodedSquares.length) * 3.2;
          }
          if (HILL_SQUARES.has(m.to)) score += 0.9;
        } else if (this.variant === 'duck') {
          if (m.captured === 'k') score += 9999;
          else if (m.captured) score += (vals[m.captured] || 1) * 3.8 - (vals[m.piece] || 1) * 0.25;
          if (HILL_SQUARES.has(m.to)) score += 0.8;
        } else if (this.variant === 'horde') {
          if (this.turn() === 'w') {
            score += (8 - Number(m.to[1])) * -0.5 + Number(m.to[1]) * 0.9;
            if (m.promotion) score += 12;
            if (m.captured) score += (vals[m.captured] || 1) * 4.0;
          } else {
            if (m.captured) score += 4.8;
            if (m.piece === 'q' || m.piece === 'r') score += 0.8;
          }
        } else {
          if (m.captured) score += (vals[m.captured] || 1) * 3.5 - (vals[m.piece] || 1) * 0.3;
          if (m.drop) {
            score += (vals[m.drop] || 1) * 1.4;
            if (HILL_SQUARES.has(m.to)) score += 1.2;
          }
          if (this.variant === 'koth' && m.piece === 'k') {
            if (HILL_SQUARES.has(m.to)) score += 1000;
            else {
              const { r, c } = sqToRC(m.to);
              const dist = Math.abs(r - 3.5) + Math.abs(c - 3.5);
              score += (8 - dist) * 1.5;
            }
          }
          if (this.variant === 'threecheck' && m.san && m.san.includes('+')) {
            score += 25;
          }
          if (m.san && m.san.includes('#')) score += 2000;
          if (HILL_SQUARES.has(m.to)) score += 0.6;
        }

        if (score > bestScore) {
          bestScore = score;
          bestMove = m;
        }
      }
      return bestMove;
    }
  }

  const exported = {
    VARIANT_META,
    HILL_SQUARES: Array.from(HILL_SQUARES),
    HORDE_START_FEN,
    RACING_KINGS_START_FEN,
    generateChess960Fen,
    VariantChess
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else {
    globalScope.ChessVariants = exported;
  }
})(typeof window !== 'undefined' ? window : global);

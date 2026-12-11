/* Universal Chess Variant Engine (Node.js + Browser)
 * Supports:
 * - standard   : Cờ Vua Cổ Điển
 * - chess960   : Chess960 (Fischer Random, SP #0-#959)
 * - crazyhouse : Crazyhouse (Thả quân đã ăn)
 * - antichess  : Antichess (Bắt buộc ăn quân, mất hết quân hoặc hết nước đi là thắng)
 * - koth       : Vua Lên Đồi (King of the Hill: đưa Vua vào d4/e4/d5/e5 thắng ngay)
 * - threecheck : Chiếu Tướng 3 Lần (Chiếu đủ 3 lần thắng ngay)
 */
(function (globalScope) {
  const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const HILL_SQUARES = new Set(['d4', 'e4', 'd5', 'e5']);

  const VARIANT_META = {
    standard: {
      id: 'standard',
      name: 'Cờ Vua Cổ Điển',
      short: 'Standard',
      badge: 'Cổ điển',
      desc: 'Luật cờ vua tiêu chuẩn FIDE.'
    },
    chess960: {
      id: 'chess960',
      name: 'Chess960 (Fischer Random)',
      short: 'Chess960',
      badge: '960',
      desc: '960 thế cờ khởi đầu ngẫu nhiên, phá bỏ lý thuyết khai cuộc thuộc lòng.'
    },
    crazyhouse: {
      id: 'crazyhouse',
      name: 'Crazyhouse (Thả Quân)',
      short: 'Crazyhouse',
      badge: 'Crazyhouse',
      desc: 'Quân ăn được chuyển vào kho dự bị của bạn và có thể thả lại xuống bàn cờ.'
    },
    antichess: {
      id: 'antichess',
      name: 'Antichess (Cờ Ăn Hết)',
      short: 'Antichess',
      badge: 'Antichess',
      desc: 'Bắt buộc phải ăn quân nếu có thể! Mất hết quân hoặc hết nước đi là thắng.'
    },
    koth: {
      id: 'koth',
      name: 'Vua Lên Đồi (King of the Hill)',
      short: 'Vua lên đồi',
      badge: 'KOTH',
      desc: 'Đưa Vua của bạn vào 1 trong 4 ô trung tâm (d4, e4, d5, e5) để thắng ngay!'
    },
    threecheck: {
      id: 'threecheck',
      name: 'Chiếu Tướng 3 Lần (Three-Check)',
      short: 'Chiếu 3 lần',
      badge: '3-Check',
      desc: 'Chiếu tướng đối thủ đủ 3 lần (hoặc chiếu hết) để giành chiến thắng.'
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
    rank[b1 * 2 + 1] = 'b'; // light square bishop

    const n3 = Math.floor(n2 / 4);
    const b2 = n2 % 4;
    rank[b2 * 2] = 'b'; // dark square bishop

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
    // Standard castling flags only if K is on e-file and rooks on a/h; otherwise '-' for universal chess.js compatibility
    const castling = (rank[4] === 'k' && rank[0] === 'r' && rank[7] === 'r') ? 'KQkq' : '-';
    return {
      spId: id,
      fen: `${blackRank}/pppppppp/8/8/8/8/PPPPPPPP/${whiteRank} w ${castling} - 0 1`
    };
  }

  // ==================== ANTICHESS BOARD ENGINE ====================
  // Dedicated board & move generator so kings can be captured and captures are strictly mandatory.

  function sqToRC(sq) {
    return { r: 8 - Number(sq[1]), c: FILES.indexOf(sq[0]) };
  }
  function rcToSq(r, c) {
    return FILES[c] + (8 - r);
  }
  function inBounds(r, c) {
    return r >= 0 && r < 8 && c >= 0 && c < 8;
  }

  function parseFenToGrid(fen) {
    const parts = String(fen || 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w - - 0 1').split(' ');
    const rows = parts[0].split('/');
    const grid = Array.from({ length: 8 }, () => Array(8).fill(null));
    for (let r = 0; r < 8; r++) {
      let c = 0;
      for (const ch of rows[r]) {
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
    return `${rows.join('/')} ${state.turn} - ${state.ep || '-'} ${state.halfmove} ${state.fullmove}`;
  }

  function generateAntichessMoves(state, filterSquare) {
    const { grid, turn, ep } = state;
    const allMoves = [];
    const opp = turn === 'w' ? 'b' : 'w';

    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = grid[r][c];
        if (!p || p.color !== turn) continue;
        const from = rcToSq(r, c);

        const pushMove = (tr, tc, captured, flags = 'n', extra = {}) => {
          const to = rcToSq(tr, tc);
          const isPromo = p.type === 'p' && (tr === 0 || tr === 7);
          if (isPromo) {
            for (const promo of ['q', 'r', 'b', 'n', 'k']) {
              allMoves.push({
                from, to, color: turn, piece: p.type,
                captured: captured || undefined,
                promotion: promo,
                flags: (captured ? 'cp' : 'p'),
                san: `${captured ? from[0] + 'x' : ''}${to}=${promo.toUpperCase()}`,
                ...extra
              });
            }
          } else {
            const pLetter = p.type === 'p' ? '' : p.type.toUpperCase();
            const capStr = captured ? (p.type === 'p' ? from[0] + 'x' : 'x') : '';
            allMoves.push({
              from, to, color: turn, piece: p.type,
              captured: captured || undefined,
              flags: captured ? 'c' : flags,
              san: `${pLetter}${capStr}${to}`,
              ...extra
            });
          }
        };

        if (p.type === 'p') {
          const dir = turn === 'w' ? -1 : 1;
          const startRow = turn === 'w' ? 6 : 1;
          // Forward 1
          if (inBounds(r + dir, c) && !grid[r + dir][c]) {
            pushMove(r + dir, c, null, 'n');
            // Forward 2
            if (r === startRow && inBounds(r + 2 * dir, c) && !grid[r + 2 * dir][c]) {
              pushMove(r + 2 * dir, c, null, 'b', { epTarget: rcToSq(r + dir, c) });
            }
          }
          // Captures + En Passant
          for (const dc of [-1, 1]) {
            const tr = r + dir;
            const tc = c + dc;
            if (!inBounds(tr, tc)) continue;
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
            if (!inBounds(tr, tc)) continue;
            const t = grid[tr][tc];
            if (!t) pushMove(tr, tc, null);
            else if (t.color === opp) pushMove(tr, tc, t.type);
          }
        } else if (p.type === 'k') {
          for (let dr = -1; dr <= 1; dr++) {
            for (let dc = -1; dc <= 1; dc++) {
              if (dr === 0 && dc === 0) continue;
              const tr = r + dr, tc = c + dc;
              if (!inBounds(tr, tc)) continue;
              const t = grid[tr][tc];
              if (!t) pushMove(tr, tc, null);
              else if (t.color === opp) pushMove(tr, tc, t.type);
            }
          }
        } else {
          const dirs = [];
          if (p.type === 'b' || p.type === 'q') dirs.push([-1,-1],[-1,1],[1,-1],[1,1]);
          if (p.type === 'r' || p.type === 'q') dirs.push([-1,0],[1,0],[0,-1],[0,1]);
          for (const [dr, dc] of dirs) {
            let tr = r + dr, tc = c + dc;
            while (inBounds(tr, tc)) {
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

    // Mandatory capture rule!
    const captures = allMoves.filter((m) => Boolean(m.captured));
    const legal = captures.length > 0 ? captures : allMoves;
    if (filterSquare) {
      return legal.filter((m) => m.from === filterSquare);
    }
    return legal;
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
    // Check by setting turn to colorToCheck in a scratch Chess instance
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
        if (pieceType === 'p' && (r === 0 || r === 7)) continue; // Pawns cannot drop on rank 1 or 8
        for (let c = 0; c < 8; c++) {
          if (board[r][c]) continue;
          const sq = rcToSq(r, c);
          const candidateFen = buildFenWithPiecePlaced(chess, pieceType, color, sq);
          if (!candidateFen) continue;
          // Drop is legal only if mover's own king is NOT in check afterward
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

      if (this.variant === 'chess960') {
        const gen = generateChess960Fen(spId);
        this.chess960Id = gen.spId;
        this.chess = new this.ChessCtor(gen.fen);
        this.antiState = null;
      } else if (this.variant === 'antichess') {
        this.antiState = parseFenToGrid('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w - - 0 1');
        this.chess = null;
      } else {
        this.chess = new this.ChessCtor();
        this.antiState = null;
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

      if (this.variant === 'antichess') {
        this.antiState = parseFenToGrid(state.fen);
        this.chess = null;
      } else {
        this.chess = new this.ChessCtor(state.fen);
        this.antiState = null;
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
        mustCapture: this.variant === 'antichess' && this.hasMandatoryCapture()
      };
    }

    fen() {
      if (this.variant === 'antichess') return gridToFen(this.antiState);
      return this.chess.fen();
    }

    turn() {
      if (this.variant === 'antichess') return this.antiState.turn;
      return this.chess.turn();
    }

    board() {
      if (this.variant === 'antichess') return this.antiState.grid;
      return this.chess.board();
    }

    get(sq) {
      if (this.variant === 'antichess') {
        const { r, c } = sqToRC(sq);
        return inBounds(r, c) ? this.antiState.grid[r][c] : null;
      }
      return this.chess.get(sq);
    }

    inCheck() {
      if (this.variant === 'antichess') return false;
      return cInCheck(this.chess);
    }

    hasMandatoryCapture() {
      if (this.variant !== 'antichess') return false;
      const moves = generateAntichessMoves(this.antiState);
      return moves.length > 0 && Boolean(moves[0].captured);
    }

    moves(opts = {}) {
      if (this.variant === 'antichess') {
        return generateAntichessMoves(this.antiState, opts.square || null);
      }
      return this.chess.moves({ square: opts.square, verbose: true });
    }

    legalDrops(pieceType = null) {
      if (this.variant !== 'crazyhouse') return [];
      return getLegalCrazyhouseDrops(this.chess, this.pockets, this.turn(), pieceType);
    }

    move(input) {
      const mover = this.turn();
      const fenBefore = this.fen();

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

      // Antichess move
      if (this.variant === 'antichess') {
        const legal = generateAntichessMoves(this.antiState, input.from);
        const matched = legal.find((m) => m.to === input.to && (!m.promotion || m.promotion === (input.promotion || 'q')));
        if (!matched) return null;

        const { r: fr, c: fc } = sqToRC(matched.from);
        const { r: tr, c: tc } = sqToRC(matched.to);
        const movingPiece = { ...this.antiState.grid[fr][fc] };
        this.antiState.grid[fr][fc] = null;
        if (matched.epCaptureRC) {
          this.antiState.grid[matched.epCaptureRC.r][matched.epCaptureRC.c] = null;
        }
        if (matched.promotion) {
          movingPiece.type = matched.promotion;
        }
        this.antiState.grid[tr][tc] = movingPiece;
        this.antiState.ep = matched.epTarget || '-';
        this.antiState.halfmove = (matched.piece === 'p' || matched.captured) ? 0 : this.antiState.halfmove + 1;
        if (mover === 'b') this.antiState.fullmove++;
        this.antiState.turn = mover === 'w' ? 'b' : 'w';

        return {
          ...matched,
          fenBefore,
          fenAfter: this.fen(),
          inCheck: false
        };
      }

      // Standard / Chess960 / Crazyhouse board move / KOTH / Three-Check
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

      // Crazyhouse capture & promoted piece tracking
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
      // 1. Antichess win/draw rules
      if (this.variant === 'antichess') {
        const wCount = countPieces(this.antiState.grid, 'w');
        const bCount = countPieces(this.antiState.grid, 'b');
        if (wCount === 0) return { over: true, winnerColor: 'w', reason: 'Trắng đã mất hết quân (Antichess)!' };
        if (bCount === 0) return { over: true, winnerColor: 'b', reason: 'Đen đã mất hết quân (Antichess)!' };
        const nextMoves = generateAntichessMoves(this.antiState);
        if (nextMoves.length === 0) {
          const sideToMove = this.turn();
          return {
            over: true,
            winnerColor: sideToMove,
            reason: `${sideToMove === 'w' ? 'Trắng' : 'Đen'} hết nước đi hợp lệ (Antichess thắng)!`
          };
        }
        if (this.antiState.halfmove >= 100) {
          return { over: true, winnerColor: 'draw', reason: 'Hoà do luật 50 nước' };
        }
        return { over: false };
      }

      // 2. King of the Hill win check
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

      // 3. Three-Check win check
      if (this.variant === 'threecheck') {
        if (this.checksGiven.w >= 3) {
          return { over: true, winnerColor: 'w', reason: 'Trắng chiếu tướng đủ 3 lần (Three-Check)!' };
        }
        if (this.checksGiven.b >= 3) {
          return { over: true, winnerColor: 'b', reason: 'Đen chiếu tướng đủ 3 lần (Three-Check)!' };
        }
      }

      // 4. Crazyhouse checkmate/stalemate accounts for legal pocket drops!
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

      // 5. Standard / Chess960 / KOTH / Three-Check standard endings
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

    // Smart fast bot move selector for non-standard variants (Antichess, Crazyhouse, KOTH, Three-Check)
    chooseVariantBotMove() {
      const boardMoves = this.moves();
      const drops = this.variant === 'crazyhouse' ? this.legalDrops() : [];
      const candidates = [...boardMoves, ...drops];
      if (!candidates.length) return null;

      const vals = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 4 };
      let bestScore = -Infinity;
      let bestMove = candidates[0];

      for (const m of candidates) {
        let score = Math.random() * 0.25;
        if (this.variant === 'antichess') {
          // Prefer giving away high-value pieces or avoiding keeping big pieces
          score += (vals[m.piece] || 1) * 0.8;
          if (m.captured) score -= (vals[m.captured] || 1) * 0.4;
          if (m.promotion === 'r' || m.promotion === 'n') score += 1.2;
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
    generateChess960Fen,
    VariantChess
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else {
    globalScope.ChessVariants = exported;
  }
})(typeof window !== 'undefined' ? window : global);

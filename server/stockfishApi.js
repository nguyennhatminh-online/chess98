const { Chess } = require('chess.js');

function cpToWinChance(cp) {
  const clamped = Math.max(-2000, Math.min(2000, Number(cp) || 0));
  return +(50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1)).toFixed(1);
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 4500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { ...options, signal: controller.signal });
    return resp;
  } finally {
    clearTimeout(timer);
  }
}

// Tier 1: Stockfish.online official public REST API (Stockfish 16/17)
async function queryStockfishOnline(fen, depth) {
  const clampedDepth = Math.max(1, Math.min(15, Number(depth) || 12));
  const url = `https://stockfish.online/api/s/v2.php?fen=${encodeURIComponent(fen)}&depth=${clampedDepth}`;
  const resp = await fetchWithTimeout(
    url,
    { method: 'GET', headers: { Accept: 'application/json', 'User-Agent': 'chess98-web/3.0' } },
    6000
  );
  if (!resp.ok) return null;
  const data = await resp.json();
  if (!data || !data.success) return null;

  let bestMove = null;
  if (typeof data.bestmove === 'string') {
    const parts = data.bestmove.trim().split(/\s+/);
    bestMove = parts[0] === 'bestmove' ? parts[1] : parts[0];
  }
  if (!bestMove || bestMove === '(none)' || bestMove.length < 4) bestMove = null;

  let mate = null;
  let cp = 0;
  if (data.mate !== null && data.mate !== undefined && data.mate !== '') {
    mate = Number(data.mate);
    cp = mate > 0 ? 10000 - Math.abs(mate) * 10 : -10000 + Math.abs(mate) * 10;
  } else {
    cp = Math.round((Number(data.evaluation) || 0) * 100);
  }

  return {
    bestMove,
    centipawns: cp,
    evalPawns: (cp / 100).toFixed(2),
    mate,
    winChance: cpToWinChance(cp),
    continuation: typeof data.continuation === 'string' ? data.continuation : '',
    depth: clampedDepth,
    engine: 'Stockfish Online API',
    liveApi: true
  };
}

// Tier 2: Chess-API Stockfish REST endpoint
async function queryChessApi(fen, depth) {
  const clampedDepth = Math.max(1, Math.min(18, Number(depth) || 12));
  const resp = await fetchWithTimeout(
    'https://chess-api.com/v1',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'chess98-web/3.0' },
      body: JSON.stringify({ fen, depth: clampedDepth })
    },
    6000
  );
  if (!resp.ok) return null;
  const data = await resp.json();
  if (!data || data.error) return null;

  const bestMove = data.move && data.move.length >= 4 ? data.move : null;
  let mate = typeof data.mate === 'number' ? data.mate : null;
  let cp = typeof data.centipawns !== 'undefined'
    ? Number(data.centipawns)
    : Math.round((Number(data.eval) || 0) * 100);

  if (mate !== null) {
    cp = mate > 0 ? 10000 - Math.abs(mate) * 10 : -10000 + Math.abs(mate) * 10;
  }

  return {
    bestMove,
    centipawns: cp,
    evalPawns: (cp / 100).toFixed(2),
    mate,
    winChance: typeof data.winChance === 'number' ? +data.winChance.toFixed(1) : cpToWinChance(cp),
    continuation: Array.isArray(data.continuationArr) ? data.continuationArr.join(' ') : '',
    depth: Number(data.depth) || clampedDepth,
    engine: 'Chess-API Stockfish',
    liveApi: true
  };
}

// Tier 3: Lichess Cloud Stockfish Evaluation API (~60ms for cached positions)
async function queryLichessCloudEval(fen) {
  const url = `https://lichess.org/api/cloud-eval?fen=${encodeURIComponent(fen)}&multiPv=1`;
  const resp = await fetchWithTimeout(
    url,
    { method: 'GET', headers: { Accept: 'application/json', 'User-Agent': 'chess98-web/3.0' } },
    1500
  );
  if (!resp.ok) return null;
  const data = await resp.json();
  if (!data || !Array.isArray(data.pvs) || !data.pvs.length) return null;

  const pv = data.pvs[0];
  const moves = (pv.moves || '').trim().split(/\s+/);
  const bestMove = moves[0] && moves[0].length >= 4 ? moves[0] : null;
  const mate = typeof pv.mate === 'number' ? pv.mate : null;
  let cp = typeof pv.cp === 'number' ? pv.cp : 0;
  if (mate !== null) {
    cp = mate > 0 ? 10000 - Math.abs(mate) * 10 : -10000 + Math.abs(mate) * 10;
  }

  return {
    bestMove,
    centipawns: cp,
    evalPawns: (cp / 100).toFixed(2),
    mate,
    winChance: cpToWinChance(cp),
    continuation: pv.moves || '',
    depth: Number(data.depth) || 20,
    engine: 'Lichess Cloud Stockfish',
    liveApi: true
  };
}

// Tier 4: Fast Tactical Alpha-Beta fallback (only if all external APIs are unreachable)
const PIECE_VALUES = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };
const CENTER_BONUS = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [5, 10, 10, 10, 10, 10, 10, 5],
  [5, 10, 20, 25, 25, 20, 10, 5],
  [5, 10, 25, 35, 35, 25, 10, 5],
  [5, 10, 25, 35, 35, 25, 10, 5],
  [5, 10, 20, 25, 25, 20, 10, 5],
  [5, 10, 10, 10, 10, 10, 10, 5],
  [0, 0, 0, 0, 0, 0, 0, 0]
];

function evaluateBoardStatic(chess) {
  if (chess.isCheckmate()) {
    return chess.turn() === 'w' ? -9999 : 9999;
  }
  if (chess.isDraw()) return 0;

  let score = 0;
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const sq = board[r][c];
      if (!sq) continue;
      const base = PIECE_VALUES[sq.type] || 0;
      const posBonus = sq.type === 'k' ? 0 : CENTER_BONUS[r][c];
      score += sq.color === 'w' ? (base + posBonus) : -(base + posBonus);
    }
  }
  return score;
}

function alphaBeta(chess, depth, alpha, beta, maximizing) {
  if (depth === 0 || chess.isGameOver()) {
    return evaluateBoardStatic(chess);
  }
  const moves = chess.moves({ verbose: true });
  moves.sort((a, b) => (b.captured ? 10 : 0) - (a.captured ? 10 : 0));

  if (maximizing) {
    let value = -Infinity;
    for (const m of moves) {
      chess.move(m);
      value = Math.max(value, alphaBeta(chess, depth - 1, alpha, beta, false));
      chess.undo();
      alpha = Math.max(alpha, value);
      if (alpha >= beta) break;
    }
    return value;
  } else {
    let value = Infinity;
    for (const m of moves) {
      chess.move(m);
      value = Math.min(value, alphaBeta(chess, depth - 1, alpha, beta, true));
      chess.undo();
      beta = Math.min(beta, value);
      if (alpha >= beta) break;
    }
    return value;
  }
}

function localAlphaBetaFallback(fen) {
  const chess = new Chess(fen);
  const moves = chess.moves({ verbose: true });
  if (!moves.length) {
    const cp = evaluateBoardStatic(chess);
    return {
      bestMove: null,
      centipawns: cp,
      evalPawns: (cp / 100).toFixed(2),
      mate: null,
      winChance: cpToWinChance(cp),
      continuation: '',
      depth: 2,
      engine: 'Local Engine Fallback',
      liveApi: false
    };
  }

  moves.sort((a, b) => (b.captured ? 10 : 0) - (a.captured ? 10 : 0));
  const maximizing = chess.turn() === 'w';
  let bestMoveObj = moves[0];
  let bestVal = maximizing ? -Infinity : Infinity;

  for (const m of moves) {
    chess.move(m);
    const val = alphaBeta(chess, 1, -Infinity, Infinity, !maximizing);
    chess.undo();
    if (maximizing ? val > bestVal : val < bestVal) {
      bestVal = val;
      bestMoveObj = m;
    }
  }

  return {
    bestMove: `${bestMoveObj.from}${bestMoveObj.to}${bestMoveObj.promotion || ''}`,
    centipawns: bestVal,
    evalPawns: (bestVal / 100).toFixed(2),
    mate: null,
    winChance: cpToWinChance(bestVal),
    continuation: bestMoveObj.san,
    depth: 2,
    engine: 'Local Engine Fallback',
    liveApi: false
  };
}

function validateAndCleanResult(fen, result) {
  if (!result || (!result.bestMove && result.centipawns === undefined)) return null;
  if (result.bestMove) {
    const checkChess = new Chess(fen);
    const from = result.bestMove.slice(0, 2);
    const to = result.bestMove.slice(2, 4);
    const promotion = result.bestMove[4] || undefined;
    try {
      const legal = checkChess.move({ from, to, promotion });
      if (!legal) result.bestMove = null;
    } catch {
      result.bestMove = null;
    }
  }
  return result;
}

async function queryStockfishApi(fen, depth = 12) {
  // Validate FEN strictly before calling external APIs
  let chess;
  try {
    chess = new Chess(fen);
  } catch {
    throw new Error('FEN không hợp lệ');
  }

  if (chess.isGameOver()) {
    const cp = chess.isCheckmate() ? (chess.turn() === 'w' ? -10000 : 10000) : 0;
    return {
      bestMove: null,
      centipawns: cp,
      evalPawns: (cp / 100).toFixed(2),
      mate: chess.isCheckmate() ? 0 : null,
      winChance: cpToWinChance(cp),
      continuation: '',
      depth: 0,
      engine: 'Game Over',
      liveApi: true
    };
  }

  const reqDepth = Number(depth) || 12;

  // Step 1: Ultra-fast Lichess Cloud Stockfish (~60ms) when depth >= 10
  if (reqDepth >= 10) {
    try {
      const cloudRes = validateAndCleanResult(fen, await queryLichessCloudEval(fen));
      if (cloudRes && cloudRes.bestMove) return cloudRes;
    } catch {
      // Cache miss or timeout -> proceed to live Stockfish compute APIs
    }
  }

  // Step 2: Race live Stockfish compute APIs (Stockfish.online + Chess-API) in parallel
  const liveRunners = [
    queryStockfishOnline(fen, reqDepth).then((r) => {
      const clean = validateAndCleanResult(fen, r);
      if (!clean || !clean.bestMove) throw new Error('no result');
      return clean;
    }),
    queryChessApi(fen, reqDepth).then((r) => {
      const clean = validateAndCleanResult(fen, r);
      if (!clean || !clean.bestMove) throw new Error('no result');
      return clean;
    })
  ];

  try {
    return await Promise.any(liveRunners);
  } catch {
    // Only fall back locally if all live Stockfish APIs are unreachable
    return localAlphaBetaFallback(fen);
  }
}

module.exports = {
  queryStockfishApi,
  cpToWinChance
};

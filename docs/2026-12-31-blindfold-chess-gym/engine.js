export const FILES = 'abcdefgh';
export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const PIECE_KO = {
  k: '왕', q: '퀸', r: '룩', b: '비숍', n: '나이트', p: '폰',
};

export const PIECE_VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

const KNIGHT_DELTAS = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const KING_DELTAS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
const BISHOP_DIRS = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const ROOK_DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const PROMOTIONS = ['q', 'r', 'b', 'n'];
const ROOK_RIGHT_BY_SQUARE = { 0: 'Q', 7: 'K', 56: 'q', 63: 'k' };
const ROOK_HOME_COUNT = { p: 8, n: 2, b: 2, r: 2, q: 1 };

export function squareIndex(name) {
  if (typeof name !== 'string' || !/^[a-h][1-8]$/.test(name)) return -1;
  return (name.charCodeAt(0) - 97) + (Number(name[1]) - 1) * 8;
}

export function squareName(sq) {
  return FILES[sq & 7] + ((sq >> 3) + 1);
}

export function colorOf(piece) {
  return piece === piece.toUpperCase() ? 'w' : 'b';
}

export function typeOf(piece) {
  return piece.toLowerCase();
}

export function opponent(color) {
  return color === 'w' ? 'b' : 'w';
}

export function parseFen(fen) {
  const parts = String(fen).trim().split(/\s+/);
  const board = new Array(64).fill(null);
  const rows = parts[0].split('/');
  for (let row = 0; row < 8; row += 1) {
    let file = 0;
    for (const ch of rows[7 - row] || '') {
      if (/\d/.test(ch)) file += Number(ch);
      else if (ch !== '/') {
        board[row * 8 + file] = ch;
        file += 1;
      }
    }
  }
  const rights = parts[2] || '-';
  const ep = parts[3] && parts[3] !== '-' ? squareIndex(parts[3]) : null;
  return {
    board,
    turn: parts[1] === 'b' ? 'b' : 'w',
    castling: {
      K: rights.includes('K'), Q: rights.includes('Q'),
      k: rights.includes('k'), q: rights.includes('q'),
    },
    ep: ep >= 0 ? ep : null,
    halfmove: Number(parts[4]) || 0,
    fullmove: Number(parts[5]) || 1,
  };
}

export function createInitialState() {
  return parseFen(START_FEN);
}

export function findKing(board, color) {
  const king = color === 'w' ? 'K' : 'k';
  for (let i = 0; i < 64; i += 1) if (board[i] === king) return i;
  return -1;
}

export function isSquareAttacked(board, sq, byColor) {
  const file = sq & 7;
  const rank = sq >> 3;

  for (const [df, dr] of KNIGHT_DELTAS) {
    const nf = file + df; const nr = rank + dr;
    if (nf < 0 || nf > 7 || nr < 0 || nr > 7) continue;
    const p = board[nr * 8 + nf];
    if (p && colorOf(p) === byColor && typeOf(p) === 'n') return true;
  }
  for (const [df, dr] of KING_DELTAS) {
    const nf = file + df; const nr = rank + dr;
    if (nf < 0 || nf > 7 || nr < 0 || nr > 7) continue;
    const p = board[nr * 8 + nf];
    if (p && colorOf(p) === byColor && typeOf(p) === 'k') return true;
  }

  const pawnRank = rank + (byColor === 'w' ? -1 : 1);
  if (pawnRank >= 0 && pawnRank < 8) {
    for (const df of [-1, 1]) {
      const nf = file + df;
      if (nf < 0 || nf > 7) continue;
      const p = board[pawnRank * 8 + nf];
      if (p && colorOf(p) === byColor && typeOf(p) === 'p') return true;
    }
  }

  const slide = (dirs, types) => {
    for (const [df, dr] of dirs) {
      let nf = file + df; let nr = rank + dr;
      while (nf >= 0 && nf <= 7 && nr >= 0 && nr <= 7) {
        const p = board[nr * 8 + nf];
        if (p) {
          if (colorOf(p) === byColor && types.includes(typeOf(p))) return true;
          break;
        }
        nf += df; nr += dr;
      }
    }
    return false;
  };
  if (slide(BISHOP_DIRS, ['b', 'q'])) return true;
  if (slide(ROOK_DIRS, ['r', 'q'])) return true;
  return false;
}

export function inCheck(state, color = state.turn) {
  const kingSq = findKing(state.board, color);
  if (kingSq < 0) return false;
  return isSquareAttacked(state.board, kingSq, opponent(color));
}

function addPawnMove(moves, from, to, piece, captured, promoRank, flags = {}) {
  if ((to >> 3) === promoRank) {
    for (const promotion of PROMOTIONS) {
      moves.push({ from, to, piece, captured: captured || null, promotion, flags: { ...flags } });
    }
  } else {
    moves.push({ from, to, piece, captured: captured || null, promotion: null, flags: { ...flags } });
  }
}

function addSlidingMoves(board, moves, from, piece, color, dirs) {
  const file = from & 7; const rank = from >> 3;
  for (const [df, dr] of dirs) {
    let nf = file + df; let nr = rank + dr;
    while (nf >= 0 && nf <= 7 && nr >= 0 && nr <= 7) {
      const to = nr * 8 + nf;
      const target = board[to];
      if (!target) {
        moves.push({ from, to, piece, captured: null, promotion: null, flags: {} });
      } else {
        if (colorOf(target) !== color) {
          moves.push({ from, to, piece, captured: target, promotion: null, flags: {} });
        }
        break;
      }
      nf += df; nr += dr;
    }
  }
}

function addCastlingMoves(state, moves, color) {
  const board = state.board;
  const enemy = opponent(color);
  if (color === 'w') {
    if (state.castling.K && board[4] === 'K' && board[7] === 'R'
      && !board[5] && !board[6]
      && !isSquareAttacked(board, 4, enemy)
      && !isSquareAttacked(board, 5, enemy)
      && !isSquareAttacked(board, 6, enemy)) {
      moves.push({ from: 4, to: 6, piece: 'K', captured: null, promotion: null, flags: { castle: 'k' } });
    }
    if (state.castling.Q && board[4] === 'K' && board[0] === 'R'
      && !board[1] && !board[2] && !board[3]
      && !isSquareAttacked(board, 4, enemy)
      && !isSquareAttacked(board, 3, enemy)
      && !isSquareAttacked(board, 2, enemy)) {
      moves.push({ from: 4, to: 2, piece: 'K', captured: null, promotion: null, flags: { castle: 'q' } });
    }
  } else {
    if (state.castling.k && board[60] === 'k' && board[63] === 'r'
      && !board[61] && !board[62]
      && !isSquareAttacked(board, 60, enemy)
      && !isSquareAttacked(board, 61, enemy)
      && !isSquareAttacked(board, 62, enemy)) {
      moves.push({ from: 60, to: 62, piece: 'k', captured: null, promotion: null, flags: { castle: 'k' } });
    }
    if (state.castling.q && board[60] === 'k' && board[56] === 'r'
      && !board[57] && !board[58] && !board[59]
      && !isSquareAttacked(board, 60, enemy)
      && !isSquareAttacked(board, 59, enemy)
      && !isSquareAttacked(board, 58, enemy)) {
      moves.push({ from: 60, to: 58, piece: 'k', captured: null, promotion: null, flags: { castle: 'q' } });
    }
  }
}

export function generatePseudoMoves(state, color = state.turn) {
  const board = state.board;
  const moves = [];
  for (let from = 0; from < 64; from += 1) {
    const piece = board[from];
    if (!piece || colorOf(piece) !== color) continue;
    const type = typeOf(piece);
    const file = from & 7; const rank = from >> 3;

    if (type === 'p') {
      const dir = color === 'w' ? 8 : -8;
      const startRank = color === 'w' ? 1 : 6;
      const promoRank = color === 'w' ? 7 : 0;
      const one = from + dir;
      if (one >= 0 && one < 64 && !board[one]) {
        addPawnMove(moves, from, one, piece, null, promoRank);
        if (rank === startRank) {
          const two = from + 2 * dir;
          if (two >= 0 && two < 64 && !board[two]) {
            moves.push({ from, to: two, piece, captured: null, promotion: null, flags: { double: true } });
          }
        }
      }
      for (const df of [-1, 1]) {
        const nf = file + df; const nr = rank + (color === 'w' ? 1 : -1);
        if (nf < 0 || nf > 7 || nr < 0 || nr > 7) continue;
        const to = nr * 8 + nf;
        const target = board[to];
        if (target && colorOf(target) !== color) {
          addPawnMove(moves, from, to, piece, target, promoRank);
        } else if (!target && state.ep !== null && to === state.ep) {
          addPawnMove(moves, from, to, piece, color === 'w' ? 'p' : 'P', promoRank, { enPassant: true });
        }
      }
    } else if (type === 'n') {
      for (const [df, dr] of KNIGHT_DELTAS) {
        const nf = file + df; const nr = rank + dr;
        if (nf < 0 || nf > 7 || nr < 0 || nr > 7) continue;
        const to = nr * 8 + nf;
        const target = board[to];
        if (!target || colorOf(target) !== color) {
          moves.push({ from, to, piece, captured: target || null, promotion: null, flags: {} });
        }
      }
    } else if (type === 'b') {
      addSlidingMoves(board, moves, from, piece, color, BISHOP_DIRS);
    } else if (type === 'r') {
      addSlidingMoves(board, moves, from, piece, color, ROOK_DIRS);
    } else if (type === 'q') {
      addSlidingMoves(board, moves, from, piece, color, BISHOP_DIRS.concat(ROOK_DIRS));
    } else if (type === 'k') {
      for (const [df, dr] of KING_DELTAS) {
        const nf = file + df; const nr = rank + dr;
        if (nf < 0 || nf > 7 || nr < 0 || nr > 7) continue;
        const to = nr * 8 + nf;
        const target = board[to];
        if (!target || colorOf(target) !== color) {
          moves.push({ from, to, piece, captured: target || null, promotion: null, flags: {} });
        }
      }
      addCastlingMoves(state, moves, color);
    }
  }
  return moves;
}

export function applyMove(state, move) {
  const board = state.board.slice();
  const piece = move.piece || board[move.from];
  const color = colorOf(piece);
  const type = typeOf(piece);
  const castling = { ...state.castling };

  board[move.from] = null;
  if (move.flags && move.flags.enPassant) {
    const capturedSq = move.to + (color === 'w' ? -8 : 8);
    board[capturedSq] = null;
  }
  if (move.promotion) {
    board[move.to] = color === 'w' ? move.promotion.toUpperCase() : move.promotion.toLowerCase();
  } else {
    board[move.to] = piece;
  }

  if (move.flags && move.flags.castle) {
    const kingSide = move.flags.castle === 'k';
    const rookFrom = kingSide ? (color === 'w' ? 7 : 63) : (color === 'w' ? 0 : 56);
    const rookTo = kingSide ? (color === 'w' ? 5 : 61) : (color === 'w' ? 3 : 59);
    board[rookTo] = board[rookFrom];
    board[rookFrom] = null;
  }

  if (type === 'k') {
    if (color === 'w') { castling.K = false; castling.Q = false; }
    else { castling.k = false; castling.q = false; }
  }
  const fromRight = ROOK_RIGHT_BY_SQUARE[move.from];
  if (fromRight) castling[fromRight] = false;
  const toRight = ROOK_RIGHT_BY_SQUARE[move.to];
  if (toRight) castling[toRight] = false;

  const captured = Boolean(move.captured) || Boolean(move.flags && move.flags.enPassant);
  const next = {
    board,
    turn: opponent(color),
    castling,
    ep: move.flags && move.flags.double ? (move.from + move.to) / 2 : null,
    halfmove: type === 'p' || captured ? 0 : state.halfmove + 1,
    fullmove: state.fullmove + (color === 'b' ? 1 : 0),
  };
  return next;
}

function leavesKingInCheck(state, move) {
  const next = applyMove(state, move);
  const kingSq = findKing(next.board, state.turn);
  if (kingSq < 0) return false;
  return isSquareAttacked(next.board, kingSq, opponent(state.turn));
}

export function generateLegalMoves(state) {
  return generatePseudoMoves(state, state.turn).filter((move) => !leavesKingInCheck(state, move));
}

function disambiguation(state, move, legalMoves) {
  const type = typeOf(move.piece);
  const color = colorOf(move.piece);
  const others = legalMoves.filter((m) => m.to === move.to
    && m.from !== move.from
    && typeOf(m.piece) === type
    && colorOf(m.piece) === color);
  if (others.length === 0) return '';
  const sameFile = others.some((m) => (m.from & 7) === (move.from & 7));
  const sameRank = others.some((m) => (m.from >> 3) === (move.from >> 3));
  if (!sameFile) return FILES[move.from & 7];
  if (!sameRank) return String((move.from >> 3) + 1);
  return squareName(move.from);
}

export function sanOfMove(state, move, legalMoves = generateLegalMoves(state)) {
  const piece = move.piece || state.board[move.from];
  const type = typeOf(piece);
  let base;
  if (move.flags && move.flags.castle) {
    base = move.flags.castle === 'k' ? 'O-O' : 'O-O-O';
  } else if (type === 'p') {
    const isCapture = Boolean(move.captured) || Boolean(move.flags && move.flags.enPassant);
    base = (isCapture ? `${FILES[move.from & 7]}x` : '') + squareName(move.to);
    if (move.promotion) base += `=${move.promotion.toUpperCase()}`;
  } else {
    const isCapture = Boolean(move.captured);
    base = type.toUpperCase() + disambiguation(state, move, legalMoves)
      + (isCapture ? 'x' : '') + squareName(move.to);
  }
  const next = applyMove(state, move);
  if (inCheck(next, next.turn)) {
    const replies = generateLegalMoves(next);
    base += replies.length === 0 ? '#' : '+';
  }
  return base;
}

export function formatMoveInput(move) {
  return squareName(move.from) + squareName(move.to) + (move.promotion || '');
}

const ERROR_EMPTY = '수를 입력하세요. 예: e2e4 또는 Nf3';
const ERROR_ILLEGAL = '둘 수 없는 수입니다. 좌표(e2e4) 또는 기보(Nf3, O-O) 형식과 차례를 확인하세요.';
const ERROR_PROMOTION = '승급 기물을 지정하세요. 예: e7e8q (q 퀸, r 룩, b 비숍, n 나이트)';

function normalizeInput(input) {
  let text = String(input).trim().replace(/\s+/g, '');
  text = text.replace(/[+#!?]+$/g, '');
  text = text.replace(/0/g, 'O');
  if (/^o-o(-o)?$/i.test(text)) text = text.toUpperCase();
  return text;
}

export function parseMove(state, input) {
  const raw = typeof input === 'string' ? input.trim() : '';
  if (!raw) return { ok: false, code: 'EMPTY', error: ERROR_EMPTY };
  const norm = normalizeInput(raw);
  const legalMoves = generateLegalMoves(state);

  const coord = norm.toLowerCase().match(/^([a-h][1-8])[-x]?([a-h][1-8])(?:=?([qrbn]))?$/);
  if (coord) {
    const from = squareIndex(coord[1]);
    const to = squareIndex(coord[2]);
    const candidates = legalMoves.filter((m) => m.from === from && m.to === to);
    if (candidates.length === 0) return { ok: false, code: 'ILLEGAL', error: ERROR_ILLEGAL };
    if (candidates[0].promotion) {
      if (!coord[3]) return { ok: false, code: 'PROMOTION', error: ERROR_PROMOTION };
      const picked = candidates.find((m) => m.promotion === coord[3]);
      if (!picked) return { ok: false, code: 'ILLEGAL', error: ERROR_ILLEGAL };
      return { ok: true, move: picked };
    }
    return { ok: true, move: candidates[0] };
  }

  const promoNormalized = norm.replace(/([a-h][1-8])=?([qrbn])$/i, (m, sq, p) => sq + p.toUpperCase());
  const firstUpper = /^[nbrqk]/.test(norm) ? norm[0].toUpperCase() + norm.slice(1) : norm;
  const directInputs = new Set([norm, norm.replace(/=/g, ''), promoNormalized]);
  const fallbackInputs = new Set([firstUpper, firstUpper.replace(/=/g, '')]);

  const formsOf = (move) => {
    const base = sanOfMove(state, move, legalMoves).replace(/[+#]+$/g, '');
    return [base, base.replace(/=/g, '')];
  };
  const matchWith = (inputs) => legalMoves.filter((move) => formsOf(move).some((form) => inputs.has(form)));

  let candidates = matchWith(directInputs);
  if (candidates.length === 0) candidates = matchWith(fallbackInputs);
  if (candidates.length === 1) return { ok: true, move: candidates[0] };
  if (candidates.length > 1) {
    return { ok: false, code: 'AMBIGUOUS', error: '여러 수가 같은 표기로 읽힙니다. 출발 칸까지 적어 주세요. 예: Nb1d2' };
  }

  if (/^[a-h][1-8]$/.test(norm)) {
    const sq = squareIndex(norm);
    if (legalMoves.some((m) => m.to === sq && m.promotion)) {
      return { ok: false, code: 'PROMOTION', error: ERROR_PROMOTION };
    }
  }
  return { ok: false, code: 'ILLEGAL', error: ERROR_ILLEGAL };
}

export function getStatus(state) {
  const legalMoves = generateLegalMoves(state);
  const check = inCheck(state, state.turn);
  if (legalMoves.length === 0) {
    if (check) {
      return { over: true, result: 'checkmate', winner: opponent(state.turn), inCheck: true, legalCount: 0, turn: state.turn };
    }
    return { over: true, result: 'stalemate', winner: null, inCheck: false, legalCount: 0, turn: state.turn };
  }
  return { over: false, result: 'playing', winner: null, inCheck: check, legalCount: legalMoves.length, turn: state.turn };
}

export function capturedPieces(state) {
  const counts = { w: {}, b: {} };
  for (const color of ['w', 'b']) for (const t of Object.keys(ROOK_HOME_COUNT)) counts[color][t] = 0;
  for (const piece of state.board) {
    if (!piece) continue;
    counts[colorOf(piece)][typeOf(piece)] += 1;
  }
  const result = { w: [], b: [] };
  for (const type of ['p', 'n', 'b', 'r', 'q']) {
    for (let i = 0; i < ROOK_HOME_COUNT[type] - counts.b[type]; i += 1) result.w.push(type);
    for (let i = 0; i < ROOK_HOME_COUNT[type] - counts.w[type]; i += 1) result.b.push(type);
  }
  return result;
}

export function listPieces(state, color = null) {
  const order = ['k', 'q', 'r', 'b', 'n', 'p'];
  const colors = color ? [color] : ['w', 'b'];
  return colors.map((c) => ({
    color: c,
    groups: order.map((type) => ({
      type,
      label: PIECE_KO[type],
      squares: state.board
        .map((p, i) => (p && colorOf(p) === c && typeOf(p) === type ? squareName(i) : null))
        .filter(Boolean),
    })).filter((g) => g.squares.length > 0),
  }));
}

export function chooseOpponentMove(state, level = 'greedy', rng = Math.random) {
  const legalMoves = generateLegalMoves(state);
  if (legalMoves.length === 0) return null;
  if (level === 'random') {
    return legalMoves[Math.floor(rng() * legalMoves.length)];
  }
  let best = null;
  let bestScore = -Infinity;
  for (const move of legalMoves) {
    let score = 0;
    if (move.captured) score += 10 * (PIECE_VALUE[typeOf(move.captured)] || 0);
    if (move.promotion) score += 8 * PIECE_VALUE[move.promotion];
    const next = applyMove(state, move);
    const givesCheck = inCheck(next, next.turn);
    if (givesCheck) score += 4;
    const replies = generateLegalMoves(next);
    if (replies.length === 0) score += givesCheck ? 100000 : 50;
    score += rng() * 0.01;
    if (score > bestScore) { bestScore = score; best = move; }
  }
  return best;
}

import {
  BASE_PIECE_VALUES,
  allLegalMoves,
  buildBoardGrid,
  clonePieces,
  crossedRiver,
  effectiveType,
  findGeneral,
  getVisibleHiddenPool,
  inCheck,
  otherSide,
  pseudoMoves,
  squareAttacked,
} from './rules.js';
import type { BotLevel, GameState, MoveCandidate, Piece, PieceType, Side } from './types.js';

export interface BotSearchConfig {
  maxDepth: number;
  timeMs: number;
  jitter: number;
  blunderRate: number;
  useQuiescence: boolean;
}

export const BOT_LEVEL_CONFIGS: Record<BotLevel, BotSearchConfig> = {
  easy: { maxDepth: 1, timeMs: 260, jitter: 35, blunderRate: 0.28, useQuiescence: false },
  medium: { maxDepth: 2, timeMs: 650, jitter: 8, blunderRate: 0, useQuiescence: false },
  hard: { maxDepth: 3, timeMs: 1200, jitter: 0, blunderRate: 0, useQuiescence: true },
  master: { maxDepth: 4, timeMs: 2200, jitter: 0, blunderRate: 0, useQuiescence: true },
};

export const BOT_LEVEL_LABELS: Record<BotLevel, string> = {
  easy: 'Dễ',
  medium: 'Trung bình',
  hard: 'Khó',
  master: 'Đại sư',
};

const MATE_SCORE = 100_000;

// Piece-square bonuses (from Red's perspective: row 0 = enemy back rank, row 9 = home back rank)
const PST_PAWN: number[][] = [
  [9, 9, 9, 11, 13, 11, 9, 9, 9],
  [19, 24, 34, 42, 44, 42, 34, 24, 19],
  [19, 24, 32, 37, 37, 37, 32, 24, 19],
  [19, 23, 27, 29, 30, 29, 27, 23, 19],
  [14, 18, 20, 27, 29, 27, 20, 18, 14],
  [7, 0, 13, 0, 16, 0, 13, 0, 7],
  [7, 0, 7, 0, 15, 0, 7, 0, 7],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
];

const PST_HORSE: number[][] = [
  [0, -3, 2, 0, 2, 0, 2, -3, 0],
  [-3, 2, 4, 5, -5, 5, 4, 2, -3],
  [5, 4, 6, 7, 4, 7, 6, 4, 5],
  [4, 6, 10, 7, 10, 7, 10, 6, 4],
  [2, 10, 13, 14, 15, 14, 13, 10, 2],
  [2, 8, 11, 13, 14, 13, 11, 8, 2],
  [0, 5, 8, 9, 10, 9, 8, 5, 0],
  [-2, 2, 4, 6, 5, 6, 4, 2, -2],
  [0, 0, 2, 4, 0, 4, 2, 0, 0],
  [-4, 0, 0, 0, -4, 0, 0, 0, -4],
];

const PST_ROOK: number[][] = [
  [14, 14, 12, 18, 16, 18, 12, 14, 14],
  [16, 20, 18, 24, 26, 24, 18, 20, 16],
  [12, 12, 12, 18, 18, 18, 12, 12, 12],
  [12, 18, 16, 22, 22, 22, 16, 18, 12],
  [12, 14, 12, 18, 18, 18, 12, 14, 12],
  [12, 16, 14, 20, 20, 20, 14, 16, 12],
  [6, 10, 8, 14, 14, 14, 8, 10, 6],
  [4, 8, 6, 14, 12, 14, 6, 8, 4],
  [8, 4, 8, 16, 8, 16, 8, 4, 8],
  [-2, 10, 6, 14, 12, 14, 6, 10, -2],
];

const PST_CANNON: number[][] = [
  [6, 4, 0, -10, -12, -10, 0, 4, 6],
  [2, 2, 0, -4, -14, -4, 0, 2, 2],
  [2, 2, 0, -10, -8, -10, 0, 2, 2],
  [0, 0, -2, 4, 10, 4, -2, 0, 0],
  [0, 0, 0, 2, 8, 2, 0, 0, 0],
  [-2, 0, 4, 2, 6, 2, 4, 0, -2],
  [0, 0, 0, 2, 4, 2, 0, 0, 0],
  [4, 0, 8, 6, 10, 6, 8, 0, 4],
  [0, 2, 4, 6, 6, 6, 4, 2, 0],
  [0, 0, 2, 6, 6, 6, 2, 0, 0],
];

function pstBonus(type: PieceType, side: Side, row: number, col: number): number {
  const r = side === 'red' ? row : 9 - row;
  if (type === 'P') return PST_PAWN[r][col];
  if (type === 'H') return PST_HORSE[r][col];
  if (type === 'R') return PST_ROOK[r][col];
  if (type === 'C') return PST_CANNON[r][col];
  if (type === 'A' || type === 'E') {
    // Revealed advisors & elephants gain value when active near center / river
    return (4 - Math.abs(col - 4)) * 3 + (crossedRiver(side, row) ? 14 : 0);
  }
  return 0;
}

/**
 * Computes average expected value of an unrevealed piece given the publicly visible remaining hidden pool.
 * Strictly ignores `piece.type` on face-down pieces — 100% fair Information-Set AI.
 */
function computeBeliefFaceDownValue(
  pieces: readonly Piece[],
  side: Side,
  state: Pick<GameState, 'revealMode' | 'over'>,
  aiSide: Side,
): number {
  const pool = getVisibleHiddenPool(pieces, side, aiSide, state.revealMode, state.over);
  let totalWeight = 0;
  let totalCount = 0;
  for (const t of ['R', 'H', 'C', 'E', 'A', 'P'] as const) {
    const cnt = pool[t];
    if (cnt > 0) {
      totalCount += cnt;
      totalWeight += cnt * BASE_PIECE_VALUES[t];
    }
  }
  if (totalCount === 0) return 180;
  return totalWeight / totalCount;
}

export function evaluateForSide(
  pieces: readonly Piece[],
  perspectiveSide: Side,
  beliefValueRed: number,
  beliefValueBlack: number,
): number {
  let score = 0;
  let redG = false;
  let blackG = false;

  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (p.captured) continue;
    if (p.type === 'G' && !p.faceDown) {
      if (p.side === 'red') redG = true;
      else blackG = true;
    }

    let val: number;
    if (p.faceDown) {
      const belief = p.side === 'red' ? beliefValueRed : beliefValueBlack;
      // Blend belief value with positional movement potential of posType
      val = belief * 0.72 + BASE_PIECE_VALUES[p.posType] * 0.28;
      if (p.posType === 'R' || p.posType === 'C' || p.posType === 'H') {
        val += 14; // strong flip potential
      }
    } else {
      const t = p.type ?? p.posType;
      val = BASE_PIECE_VALUES[t] + pstBonus(t, p.side, p.row, p.col);
      if (t === 'P' && crossedRiver(p.side, p.row)) {
        val += 55;
      }
    }

    score += p.side === perspectiveSide ? val : -val;
  }

  if (!redG) return perspectiveSide === 'black' ? MATE_SCORE - 500 : -(MATE_SCORE - 500);
  if (!blackG) return perspectiveSide === 'red' ? MATE_SCORE - 500 : -(MATE_SCORE - 500);

  if (inCheck(otherSide(perspectiveSide), pieces)) score += 32;
  if (inCheck(perspectiveSide, pieces)) score -= 32;

  return Math.round(score);
}

interface SearchUndo {
  piece: Piece;
  fr: number;
  fc: number;
  cap: Piece | null;
  wasDown: boolean;
  oldType: PieceType | null;
}

interface SearchMove {
  piece: Piece;
  move: MoveCandidate;
  order: number;
}

function generateLegalSearchMoves(
  pieces: Piece[],
  side: Side,
  capturesOnly: boolean,
): SearchMove[] {
  const grid = buildBoardGrid(pieces);
  const pieceById = new Map<number, Piece>();
  for (const p of pieces) pieceById.set(p.id, p);

  const out: SearchMove[] = [];
  for (const p of pieces) {
    if (p.captured || p.side !== side) continue;
    const candidates = pseudoMoves(p, grid);
    for (const m of candidates) {
      if (capturesOnly && m.capId === null) continue;
      const cap = m.capId !== null ? pieceById.get(m.capId) ?? null : null;
      if (cap && !cap.faceDown && cap.type === 'G') {
        out.push({ piece: p, move: m, order: 1_000_000 });
        continue;
      }

      const oldR = p.row;
      const oldC = p.col;
      if (cap) cap.captured = true;
      p.row = m.r;
      p.col = m.c;

      const sgrid = buildBoardGrid(pieces);
      const g = findGeneral(pieces, side);
      const ok = !g || !squareAttacked(pieces, sgrid, g.row, g.col, otherSide(side));

      p.row = oldR;
      p.col = oldC;
      if (cap) cap.captured = false;

      if (!ok) continue;

      let order = 0;
      if (cap) {
        const capVal = cap.faceDown ? 220 : BASE_PIECE_VALUES[effectiveType(cap)];
        const attVal = BASE_PIECE_VALUES[effectiveType(p)];
        order = 10_000 + capVal * 10 - attVal;
      }
      if (p.faceDown) order += 25;
      out.push({ piece: p, move: m, order });
    }
  }

  out.sort((a, b) => b.order - a.order);
  return out;
}

function applySearchMove(piece: Piece, move: MoveCandidate, pieceById: Map<number, Piece>): SearchUndo {
  const cap = move.capId !== null ? pieceById.get(move.capId) ?? null : null;
  const undo: SearchUndo = {
    piece,
    fr: piece.row,
    fc: piece.col,
    cap,
    wasDown: piece.faceDown,
    oldType: piece.type,
  };
  if (cap) cap.captured = true;
  piece.row = move.r;
  piece.col = move.c;
  // Fair search assumption: an unrevealed piece flips to its positional expectation (posType),
  // NEVER peeking at its true hidden identity!
  if (piece.faceDown) {
    piece.type = piece.posType;
    piece.faceDown = false;
  }
  return undo;
}

function undoSearchMove(u: SearchUndo): void {
  u.piece.row = u.fr;
  u.piece.col = u.fc;
  u.piece.type = u.oldType;
  u.piece.faceDown = u.wasDown;
  if (u.cap) u.cap.captured = false;
}

function visibleBoardKey(pieces: readonly Piece[], side: Side): string {
  const parts: string[] = [side.charAt(0)];
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (p.captured) continue;
    const t = p.faceDown ? `d${p.posType}` : (p.type ?? p.posType);
    parts.push(`${p.row}${p.col}${p.side.charAt(0)}${t}`);
  }
  return parts.join('');
}

export interface BotPickResult {
  fromR: number;
  fromC: number;
  toR: number;
  toC: number;
  score: number;
  depthReached: number;
  nodes: number;
}

export function pickBestBotMove(
  state: GameState,
  level: BotLevel = 'medium',
): BotPickResult | null {
  const cfg = BOT_LEVEL_CONFIGS[level] ?? BOT_LEVEL_CONFIGS.medium;
  const aiSide = state.turn;

  // Strip hidden identities on face-down pieces immediately so search physically cannot peek!
  const searchPieces: Piece[] = clonePieces(state.pieces).map((p) => {
    if (p.faceDown) {
      return { ...p, type: null };
    }
    return p;
  });

  const beliefRed = computeBeliefFaceDownValue(state.pieces, 'red', state, aiSide);
  const beliefBlack = computeBeliefFaceDownValue(state.pieces, 'black', state, aiSide);

  const pieceById = new Map<number, Piece>();
  for (const p of searchPieces) pieceById.set(p.id, p);

  const rootMoves = generateLegalSearchMoves(searchPieces, aiSide, false);
  if (rootMoves.length === 0) return null;

  const deadline = Date.now() + cfg.timeMs;
  let nodes = 0;
  let abort = false;

  interface TTEntry {
    depth: number;
    flag: 0 | 1 | 2; // 0 exact, 1 lower, 2 upper
    score: number;
  }
  const tt = new Map<string, TTEntry>();

  const quiescence = (side: Side, alpha: number, beta: number, qPly: number): number => {
    if (abort) return 0;
    if ((++nodes & 511) === 0 && Date.now() > deadline) {
      abort = true;
      return 0;
    }

    const standPat = evaluateForSide(searchPieces, side, beliefRed, beliefBlack);
    if (qPly >= 3) return standPat;
    if (standPat >= beta) return beta;
    let a = Math.max(alpha, standPat);

    const caps = generateLegalSearchMoves(searchPieces, side, true);
    for (let i = 0; i < caps.length; i++) {
      const sm = caps[i];
      const undo = applySearchMove(sm.piece, sm.move, pieceById);
      const score = -quiescence(otherSide(side), -beta, -a, qPly + 1);
      undoSearchMove(undo);
      if (abort) return 0;
      if (score >= beta) return beta;
      if (score > a) a = score;
    }
    return a;
  };

  const negamax = (
    side: Side,
    depth: number,
    alpha: number,
    beta: number,
    ply: number,
  ): number => {
    if (abort) return 0;
    if ((++nodes & 511) === 0 && Date.now() > deadline) {
      abort = true;
      return 0;
    }

    const origAlpha = alpha;
    const key = visibleBoardKey(searchPieces, side);
    const cached = tt.get(key);
    if (cached && cached.depth >= depth) {
      if (cached.flag === 0) return cached.score;
      if (cached.flag === 1 && cached.score > alpha) alpha = cached.score;
      else if (cached.flag === 2 && cached.score < beta) beta = cached.score;
      if (alpha >= beta) return cached.score;
    }

    if (depth <= 0) {
      if (cfg.useQuiescence) return quiescence(side, alpha, beta, 0);
      return evaluateForSide(searchPieces, side, beliefRed, beliefBlack);
    }

    const moves = generateLegalSearchMoves(searchPieces, side, false);
    if (moves.length === 0) {
      return -MATE_SCORE + ply * 10;
    }

    let bestScore = -Infinity;
    for (let i = 0; i < moves.length; i++) {
      const sm = moves[i];
      const cap = sm.move.capId !== null ? pieceById.get(sm.move.capId) : null;
      let score: number;
      if (cap && !cap.faceDown && cap.type === 'G') {
        score = MATE_SCORE - ply * 10;
      } else {
        const undo = applySearchMove(sm.piece, sm.move, pieceById);
        score = -negamax(otherSide(side), depth - 1, -beta, -alpha, ply + 1);
        undoSearchMove(undo);
        if (abort) return 0;
      }

      if (score > bestScore) bestScore = score;
      if (score > alpha) alpha = score;
      if (alpha >= beta) break;
    }

    if (!abort && tt.size < 40_000) {
      const flag: 0 | 1 | 2 = bestScore <= origAlpha ? 2 : bestScore >= beta ? 1 : 0;
      tt.set(key, { depth, flag, score: bestScore });
    }
    return bestScore;
  };

  let bestMove = rootMoves[0];
  let bestScore = 0;
  let depthReached = 0;

  for (let d = 1; d <= cfg.maxDepth; d++) {
    abort = false;
    let alpha = -Infinity;
    let iterBest: SearchMove | null = null;
    let iterScore = -Infinity;

    for (let i = 0; i < rootMoves.length; i++) {
      const sm = rootMoves[i];
      const cap = sm.move.capId !== null ? pieceById.get(sm.move.capId) : null;
      let s: number;
      if (cap && !cap.faceDown && cap.type === 'G') {
        s = MATE_SCORE;
      } else {
        const undo = applySearchMove(sm.piece, sm.move, pieceById);
        s = -negamax(otherSide(aiSide), d - 1, -Infinity, -alpha, 1);
        undoSearchMove(undo);
        if (abort) break;
      }
      if (cfg.jitter > 0) {
        s += Math.random() * cfg.jitter;
      }
      if (s > iterScore) {
        iterScore = s;
        iterBest = sm;
      }
      if (s > alpha) alpha = s;
    }

    if (!abort && iterBest) {
      bestMove = iterBest;
      bestScore = iterScore;
      depthReached = d;
    }
    if (abort || Date.now() > deadline) break;
  }

  if (cfg.blunderRate > 0 && Math.random() < cfg.blunderRate) {
    const legalFallback = allLegalMoves(aiSide, state.pieces);
    if (legalFallback.length > 0) {
      const chosen = legalFallback[Math.floor(Math.random() * legalFallback.length)];
      return {
        fromR: chosen.piece.row,
        fromC: chosen.piece.col,
        toR: chosen.move.r,
        toC: chosen.move.c,
        score: bestScore,
        depthReached,
        nodes,
      };
    }
  }

  return {
    fromR: bestMove.piece.row,
    fromC: bestMove.piece.col,
    toR: bestMove.move.r,
    toC: bestMove.move.c,
    score: bestScore,
    depthReached,
    nodes,
  };
}

export function getBestHintMove(state: GameState): BotPickResult | null {
  return pickBestBotMove(state, 'hard');
}

/**
 * Fair public-information board advantage for the Eval Bar.
 * Strictly strips hidden face-down identities so it never leaks concealed pieces.
 */
export function evaluatePublicAdvantage(state: GameState): { scoreCp: number; redWinPct: number } {
  if (state.over) {
    if (state.winner === 'red') return { scoreCp: 10_000, redWinPct: 100 };
    if (state.winner === 'black') return { scoreCp: -10_000, redWinPct: 0 };
    return { scoreCp: 0, redWinPct: 50 };
  }

  const publicPieces = clonePieces(state.pieces).map((p) => (p.faceDown ? { ...p, type: null } : p));
  const beliefRed = computeBeliefFaceDownValue(publicPieces, 'red', state, 'red');
  const beliefBlack = computeBeliefFaceDownValue(publicPieces, 'black', state, 'red');
  const scoreCp = evaluateForSide(publicPieces, 'red', beliefRed, beliefBlack);

  // Smooth logistic curve mapping centipawns (~600 = 1 Rook) to 5%..95%
  const clamped = Math.max(-2400, Math.min(2400, scoreCp));
  const prob = 1 / (1 + Math.exp(-clamped / 420));
  const redWinPct = Math.round(prob * 100);
  return { scoreCp, redWinPct };
}

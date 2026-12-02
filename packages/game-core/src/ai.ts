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
import type { BotLevel, GameMode, GameState, MoveCandidate, Piece, PieceType, Side } from './types.js';

export interface BotSearchConfig {
  maxDepth: number;
  timeMs: number;
  jitter: number;
  blunderRate: number;
  useQuiescence: boolean;
  quiescenceDepth: number;
  useTacticalHeuristics: boolean;
  useNullMove: boolean;
  useLmr: boolean;
  maxExtensions: number;
}

export const BOT_LEVEL_ORDER: BotLevel[] = [
  'easy',
  'medium',
  'hard',
  'master',
  'grandmaster',
  'legend',
];

export const BOT_LEVEL_CONFIGS: Record<BotLevel, BotSearchConfig> = {
  easy: {
    maxDepth: 1,
    timeMs: 240,
    jitter: 35,
    blunderRate: 0.25,
    useQuiescence: false,
    quiescenceDepth: 0,
    useTacticalHeuristics: false,
    useNullMove: false,
    useLmr: false,
    maxExtensions: 0,
  },
  medium: {
    maxDepth: 2,
    timeMs: 550,
    jitter: 8,
    blunderRate: 0,
    useQuiescence: true,
    quiescenceDepth: 2,
    useTacticalHeuristics: false,
    useNullMove: false,
    useLmr: false,
    maxExtensions: 0,
  },
  hard: {
    maxDepth: 3,
    timeMs: 1100,
    jitter: 0,
    blunderRate: 0,
    useQuiescence: true,
    quiescenceDepth: 3,
    useTacticalHeuristics: true,
    useNullMove: false,
    useLmr: false,
    maxExtensions: 1,
  },
  master: {
    maxDepth: 4,
    timeMs: 2000,
    jitter: 0,
    blunderRate: 0,
    useQuiescence: true,
    quiescenceDepth: 4,
    useTacticalHeuristics: true,
    useNullMove: true,
    useLmr: true,
    maxExtensions: 1,
  },
  grandmaster: {
    maxDepth: 5,
    timeMs: 3000,
    jitter: 0,
    blunderRate: 0,
    useQuiescence: true,
    quiescenceDepth: 5,
    useTacticalHeuristics: true,
    useNullMove: true,
    useLmr: true,
    maxExtensions: 2,
  },
  legend: {
    maxDepth: 6,
    timeMs: 4200,
    jitter: 0,
    blunderRate: 0,
    useQuiescence: true,
    quiescenceDepth: 5,
    useTacticalHeuristics: true,
    useNullMove: true,
    useLmr: true,
    maxExtensions: 2,
  },
};

export const BOT_LEVEL_LABELS: Record<BotLevel, string> = {
  easy: 'Bot Cấp 1 · Nhập môn',
  medium: 'Bot Cấp 2 · Cơ bản',
  hard: 'Bot Cấp 3 · Trung cấp',
  master: 'Bot Cấp 4 · Nâng cao',
  grandmaster: 'Bot Cấp 5 · Chuyên sâu',
  legend: 'Bot Cấp 6 · Cực đại',
};

export const BOT_LEVEL_SHORT_LABELS: Record<BotLevel, string> = {
  easy: 'Cấp 1/6',
  medium: 'Cấp 2/6',
  hard: 'Cấp 3/6',
  master: 'Cấp 4/6',
  grandmaster: 'Cấp 5/6',
  legend: 'Cấp 6/6',
};

/**
 * Internal heuristic strength indices (kept for legacy compatibility only).
 * UI displays honest engine tier labels ("Bot Cấp 1–6") rather than uncalibrated Elo claims.
 */
export const BOT_LEVEL_ELOS: Record<BotLevel, number> = {
  easy: 1050,
  medium: 1250,
  hard: 1450,
  master: 1650,
  grandmaster: 1850,
  legend: 2050,
};

export const BOT_LEVEL_DESCRIPTIONS: Record<BotLevel, string> = {
  easy: 'Tìm sâu 1 nước, đôi lúc sơ hở — hợp người mới làm quen luật lật quân.',
  medium: 'Tìm sâu 2 nước + đọc đổi quân — đánh chắc cơ bản, tránh mất quân vô lý.',
  hard: 'Tìm sâu 3 nước + gia hạn chiếu & đánh giá Pháo đầu, lộ Xe.',
  master: 'Tìm sâu 4 nước + cắt tỉa Null-Move & LMR — phản công trung cuộc sắc.',
  grandmaster: 'Tìm sâu 5 nước + ghi nhớ đòn phối hợp — giữ thế chủ động liên tục.',
  legend: 'Tìm sâu 6 nước toàn phần + tránh lặp hòa — tính sát cục sâu nhất của engine.',
};

const MATE_SCORE = 100_000;
const REPETITION_PENALTY = -40;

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
    return (4 - Math.abs(col - 4)) * 3 + (crossedRiver(side, row) ? 14 : 0);
  }
  return 0;
}

function moveKey(fr: number, fc: number, tr: number, tc: number): number {
  return fr * 1000 + fc * 100 + tr * 10 + tc;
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

function hasMajorPiece(pieces: readonly Piece[], side: Side): boolean {
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (p.captured || p.side !== side) continue;
    const t = p.faceDown ? p.posType : (p.type ?? p.posType);
    if (t === 'R' || t === 'C' || t === 'H') return true;
  }
  return false;
}

export function evaluateForSide(
  pieces: readonly Piece[],
  perspectiveSide: Side,
  beliefValueRed: number,
  beliefValueBlack: number,
  useTacticalHeuristics = false,
  gameMode: GameMode = 'co_up',
): number {
  let score = 0;
  let redG: Piece | null = null;
  let blackG: Piece | null = null;

  let redRevealedA = 0;
  let redRevealedE = 0;
  let blackRevealedA = 0;
  let blackRevealedE = 0;
  let revealedCount = 0;

  // Lightweight occupancy counts by file for tactical Rook/Cannon checks
  let pawnOrPieceOnCol: number[] | null = null;
  let pawnOnColRed: number[] | null = null;
  let pawnOnColBlack: number[] | null = null;
  if (useTacticalHeuristics) {
    pawnOrPieceOnCol = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    pawnOnColRed = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    pawnOnColBlack = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  }

  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (p.captured) continue;
    if (p.type === 'G' && !p.faceDown) {
      if (p.side === 'red') redG = p;
      else blackG = p;
    }

    if (pawnOrPieceOnCol && pawnOnColRed && pawnOnColBlack) {
      pawnOrPieceOnCol[p.col]++;
      const tCur = p.faceDown ? p.posType : (p.type ?? p.posType);
      if (tCur === 'P') {
        if (p.side === 'red') pawnOnColRed[p.col]++;
        else pawnOnColBlack[p.col]++;
      }
    }

    let val: number;
    if (p.faceDown) {
      const belief = p.side === 'red' ? beliefValueRed : beliefValueBlack;
      val = belief * 0.72 + BASE_PIECE_VALUES[p.posType] * 0.28;
      if (p.posType === 'R' || p.posType === 'C' || p.posType === 'H') {
        val += 14;
      }
    } else {
      revealedCount++;
      const t = p.type ?? p.posType;
      val = BASE_PIECE_VALUES[t] + pstBonus(t, p.side, p.row, p.col);
      if (t === 'P' && crossedRiver(p.side, p.row)) {
        val += 55;
      }
      if (t === 'A') {
        if (p.side === 'red') redRevealedA++;
        else blackRevealedA++;
      } else if (t === 'E') {
        if (p.side === 'red') redRevealedE++;
        else blackRevealedE++;
      }
    }

    score += p.side === perspectiveSide ? val : -val;
  }

  if (!redG) return perspectiveSide === 'black' ? MATE_SCORE - 500 : -(MATE_SCORE - 500);
  if (!blackG) return perspectiveSide === 'red' ? MATE_SCORE - 500 : -(MATE_SCORE - 500);

  if (useTacticalHeuristics && pawnOrPieceOnCol && pawnOnColRed && pawnOnColBlack) {
    let redNearBlackKing = 0;
    let blackNearRedKing = 0;

    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i];
      if (p.captured) continue;
      const sign = p.side === perspectiveSide ? 1 : -1;

      if (!p.faceDown) {
        const t = p.type ?? p.posType;
        if (t === 'R') {
          const ownPawns = p.side === 'red' ? pawnOnColRed[p.col] : pawnOnColBlack[p.col];
          const enemyPawns = p.side === 'red' ? pawnOnColBlack[p.col] : pawnOnColRed[p.col];
          if (ownPawns === 0 && enemyPawns === 0) score += sign * 24;
          else if (ownPawns === 0) score += sign * 14;

          const rankFromEnemy = p.side === 'red' ? p.row : 9 - p.row;
          if (rankFromEnemy === 1 || rankFromEnemy === 2) {
            score += sign * 18;
          }
        } else if (t === 'C' && p.col === 4) {
          // Pháo đầu aligned on col 4 toward enemy General with screen potential
          const enemyG = p.side === 'red' ? blackG : redG;
          if (enemyG.col === 4) {
            let between = 0;
            const lo = Math.min(p.row, enemyG.row);
            const hi = Math.max(p.row, enemyG.row);
            for (let j = 0; j < pieces.length; j++) {
              const q = pieces[j];
              if (!q.captured && q.col === 4 && q.row > lo && q.row < hi) between++;
            }
            if (between <= 2) score += sign * (between === 1 ? 26 : 14);
          }
        }

        if (t === 'R' || t === 'C' || t === 'H') {
          const enemyG = p.side === 'red' ? blackG : redG;
          const dist = Math.abs(p.row - enemyG.row) + Math.abs(p.col - enemyG.col);
          if (dist <= 4) {
            if (p.side === 'red') redNearBlackKing++;
            else blackNearRedKing++;
          }
        }
      } else {
        // Unmoved high-value slots later in the game lose tempo if blocked
        const homeRow = p.side === 'red' ? 9 : 0;
        if (
          revealedCount >= 10 &&
          p.row === homeRow &&
          (p.posType === 'R' || p.posType === 'H')
        ) {
          score -= sign * 10;
        }
      }
    }

    // Paired revealed Advisors & Elephants control central & palace lanes strongly in Cờ Úp
    const redPairBonus = (redRevealedA >= 2 ? 16 : 0) + (redRevealedE >= 2 ? 16 : 0);
    const blackPairBonus = (blackRevealedA >= 2 ? 16 : 0) + (blackRevealedE >= 2 ? 16 : 0);
    score += perspectiveSide === 'red' ? redPairBonus - blackPairBonus : blackPairBonus - redPairBonus;

    // King safety pressure
    if (redNearBlackKing >= 2) {
      const pressure = redNearBlackKing * 18;
      score += perspectiveSide === 'red' ? pressure : -pressure;
    }
    if (blackNearRedKing >= 2) {
      const pressure = blackNearRedKing * 18;
      score += perspectiveSide === 'black' ? pressure : -pressure;
    }
  }

  if (inCheck(otherSide(perspectiveSide), pieces, gameMode)) score += 32;
  if (inCheck(perspectiveSide, pieces, gameMode)) score -= 32;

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
  key: number;
  order: number;
}

function generateLegalSearchMoves(
  pieces: Piece[],
  side: Side,
  capturesOnly: boolean,
  ttMoveKey: number,
  killersPly: [number, number] | undefined,
  history: Map<number, number> | undefined,
  gameMode: GameMode = 'co_up',
): SearchMove[] {
  const grid = buildBoardGrid(pieces);
  const pieceById = new Map<number, Piece>();
  for (let i = 0; i < pieces.length; i++) {
    pieceById.set(pieces[i].id, pieces[i]);
  }

  const out: SearchMove[] = [];
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (p.captured || p.side !== side) continue;
    const candidates = pseudoMoves(p, grid, gameMode);
    for (let j = 0; j < candidates.length; j++) {
      const m = candidates[j];
      if (capturesOnly && m.capId === null) continue;
      const key = moveKey(p.row, p.col, m.r, m.c);
      const cap = m.capId !== null ? pieceById.get(m.capId) ?? null : null;
      if (cap && !cap.faceDown && cap.type === 'G') {
        out.push({ piece: p, move: m, key, order: 1_000_000 });
        continue;
      }

      const oldR = p.row;
      const oldC = p.col;
      if (cap) cap.captured = true;
      p.row = m.r;
      p.col = m.c;

      const sgrid = buildBoardGrid(pieces);
      const g = findGeneral(pieces, side);
      const ok = !g || !squareAttacked(pieces, sgrid, g.row, g.col, otherSide(side), gameMode);

      p.row = oldR;
      p.col = oldC;
      if (cap) cap.captured = false;

      if (!ok) continue;

      let order = 0;
      if (key === ttMoveKey) {
        order = 500_000;
      } else if (cap) {
        const capVal = cap.faceDown ? 240 : BASE_PIECE_VALUES[effectiveType(cap)];
        const attVal = BASE_PIECE_VALUES[effectiveType(p)];
        order = 100_000 + capVal * 10 - attVal;
      } else {
        if (killersPly && killersPly[0] === key) order = 20_000;
        else if (killersPly && killersPly[1] === key) order = 15_000;
        else if (history) {
          order = Math.min(10_000, history.get(key) ?? 0);
        }
      }
      if (p.faceDown) {
        order += p.posType === 'R' || p.posType === 'C' || p.posType === 'H' ? 40 : 15;
      }
      out.push({ piece: p, move: m, key, order });
    }
  }

  out.sort((a, b) => b.order - a.order);
  return out;
}

function applySearchMove(
  piece: Piece,
  move: MoveCandidate,
  pieceById: Map<number, Piece>,
): SearchUndo {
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
  const gameMode: GameMode = state.gameMode ?? 'co_up';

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

  const rootMoves = generateLegalSearchMoves(
    searchPieces,
    aiSide,
    false,
    -1,
    undefined,
    undefined,
    gameMode,
  );
  if (rootMoves.length === 0) return null;

  const deadline = Date.now() + cfg.timeMs;
  let nodes = 0;
  let abort = false;
  let allowTimeAbort = false;

  interface TTEntry {
    depth: number;
    flag: 0 | 1 | 2; // 0 exact, 1 lower, 2 upper
    score: number;
    bestMoveKey: number;
  }
  const tt = new Map<string, TTEntry>();
  const killers: Array<[number, number]> = [];
  const history = new Map<number, number>();
  const pathCounts = new Map<string, number>();

  const rootVisKey = visibleBoardKey(searchPieces, aiSide);
  pathCounts.set(rootVisKey, 1);

  const recordKiller = (ply: number, k: number) => {
    const slot = killers[ply] ?? [-1, -1];
    if (slot[0] !== k) {
      killers[ply] = [k, slot[0]];
    }
  };

  const quiescence = (side: Side, alpha: number, beta: number, qPly: number): number => {
    if (abort) return 0;
    if (allowTimeAbort && (++nodes & 511) === 0 && Date.now() > deadline) {
      abort = true;
      return 0;
    }

    const standPat = evaluateForSide(
      searchPieces,
      side,
      beliefRed,
      beliefBlack,
      cfg.useTacticalHeuristics,
      gameMode,
    );
    if (qPly >= cfg.quiescenceDepth) return standPat;
    if (standPat >= beta) return beta;
    let a = Math.max(alpha, standPat);

    const caps = generateLegalSearchMoves(
      searchPieces,
      side,
      true,
      -1,
      undefined,
      undefined,
      gameMode,
    );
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
    extLeft: number,
    allowNull: boolean,
  ): number => {
    if (abort) return 0;
    if (allowTimeAbort && (++nodes & 511) === 0 && Date.now() > deadline) {
      abort = true;
      return 0;
    }

    const key = visibleBoardKey(searchPieces, side);
    const seen = pathCounts.get(key) ?? 0;
    if (ply > 0 && seen >= 2) {
      return REPETITION_PENALTY;
    }

    const origAlpha = alpha;
    const cached = tt.get(key);
    let ttMoveKey = -1;
    if (cached) {
      ttMoveKey = cached.bestMoveKey;
      if (cached.depth >= depth) {
        if (cached.flag === 0) return cached.score;
        if (cached.flag === 1 && cached.score > alpha) alpha = cached.score;
        else if (cached.flag === 2 && cached.score < beta) beta = cached.score;
        if (alpha >= beta) return cached.score;
      }
    }

    if (depth <= 0) {
      if (cfg.useQuiescence) return quiescence(side, alpha, beta, 0);
      return evaluateForSide(
        searchPieces,
        side,
        beliefRed,
        beliefBlack,
        cfg.useTacticalHeuristics,
        gameMode,
      );
    }

    const inCheckNow = inCheck(side, searchPieces, gameMode);

    // Null-Move Pruning (safe guard: never when in check or without major pieces)
    if (
      cfg.useNullMove &&
      allowNull &&
      depth >= 3 &&
      !inCheckNow &&
      hasMajorPiece(searchPieces, side)
    ) {
      const nullScore = -negamax(
        otherSide(side),
        depth - 3,
        -beta,
        -beta + 1,
        ply + 1,
        extLeft,
        false,
      );
      if (abort) return 0;
      if (nullScore >= beta && Math.abs(nullScore) < MATE_SCORE - 1000) {
        return beta;
      }
    }

    const moves = generateLegalSearchMoves(
      searchPieces,
      side,
      false,
      ttMoveKey,
      killers[ply],
      history,
      gameMode,
    );
    if (moves.length === 0) {
      return -MATE_SCORE + ply * 10;
    }

    pathCounts.set(key, seen + 1);

    let bestScore = -Infinity;
    let bestMoveKey = moves[0].key;
    const nextExt = inCheckNow && extLeft > 0 ? extLeft - 1 : extLeft;
    const extDelta = inCheckNow && extLeft > 0 ? 1 : 0;

    for (let i = 0; i < moves.length; i++) {
      const sm = moves[i];
      const cap = sm.move.capId !== null ? pieceById.get(sm.move.capId) : null;
      const wasFaceDown = sm.piece.faceDown;
      let score: number;

      if (cap && !cap.faceDown && cap.type === 'G') {
        score = MATE_SCORE - ply * 10;
      } else {
        const undo = applySearchMove(sm.piece, sm.move, pieceById);
        const childDepth = depth - 1 + extDelta;

        if (
          cfg.useLmr &&
          depth >= 3 &&
          i >= 4 &&
          !cap &&
          !inCheckNow &&
          !wasFaceDown &&
          childDepth >= 2
        ) {
          score = -negamax(
            otherSide(side),
            childDepth - 1,
            -alpha - 1,
            -alpha,
            ply + 1,
            nextExt,
            true,
          );
          if (!abort && score > alpha) {
            score = -negamax(
              otherSide(side),
              childDepth,
              -beta,
              -alpha,
              ply + 1,
              nextExt,
              true,
            );
          }
        } else {
          score = -negamax(
            otherSide(side),
            childDepth,
            -beta,
            -alpha,
            ply + 1,
            nextExt,
            true,
          );
        }

        undoSearchMove(undo);
        if (abort) {
          pathCounts.set(key, seen);
          return 0;
        }
      }

      if (score > bestScore) {
        bestScore = score;
        bestMoveKey = sm.key;
      }
      if (score > alpha) alpha = score;
      if (alpha >= beta) {
        if (!cap) {
          recordKiller(ply, sm.key);
          const prevHist = history.get(sm.key) ?? 0;
          history.set(sm.key, Math.min(10_000, prevHist + depth * depth));
        }
        break;
      }
    }

    pathCounts.set(key, seen);

    if (!abort && tt.size < 80_000) {
      const flag: 0 | 1 | 2 = bestScore <= origAlpha ? 2 : bestScore >= beta ? 1 : 0;
      tt.set(key, { depth, flag, score: bestScore, bestMoveKey });
    }
    return bestScore;
  };

  let bestMove = rootMoves[0];
  let bestScore = 0;
  let depthReached = 0;

  for (let d = 1; d <= cfg.maxDepth; d++) {
    allowTimeAbort = d > 1;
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
        s = -negamax(otherSide(aiSide), d - 1, -Infinity, -alpha, 1, cfg.maxExtensions, true);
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
      // Put iteration PV first for stronger alpha-beta pruning on next depth
      const pvIdx = rootMoves.indexOf(iterBest);
      if (pvIdx > 0) {
        rootMoves.splice(pvIdx, 1);
        rootMoves.unshift(iterBest);
      }
    }
    if (abort || Date.now() > deadline) break;
  }

  if (cfg.blunderRate > 0 && Math.random() < cfg.blunderRate) {
    const legalFallback = allLegalMoves(aiSide, state.pieces, gameMode);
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

  const gameMode: GameMode = state.gameMode ?? 'co_up';
  const publicPieces = clonePieces(state.pieces).map((p) => (p.faceDown ? { ...p, type: null } : p));
  const beliefRed = computeBeliefFaceDownValue(publicPieces, 'red', state, 'red');
  const beliefBlack = computeBeliefFaceDownValue(publicPieces, 'black', state, 'red');
  const scoreCp = evaluateForSide(publicPieces, 'red', beliefRed, beliefBlack, false, gameMode);

  // Smooth logistic curve mapping centipawns (~600 = 1 Rook) to 5%..95%
  const clamped = Math.max(-2400, Math.min(2400, scoreCp));
  const prob = 1 / (1 + Math.exp(-clamped / 420));
  const redWinPct = Math.round(prob * 100);
  return { scoreCp, redWinPct };
}

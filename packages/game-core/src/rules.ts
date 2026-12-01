import type {
  GameMode,
  GameState,
  MoveCandidate,
  MoveRecord,
  Piece,
  PieceType,
  RevealMode,
  SanitizedGameState,
  Side,
  TimeControlId,
  TimeControlSpec,
  ViewerRole,
} from './types.js';

export const GAME_MODE_LABELS: Record<GameMode, string> = {
  co_up: 'Cờ Úp',
  co_tuong: 'Cờ Tướng',
};

export const NO_CAP_LIMIT = 120; // 60 moves per side

export const TIME_CONTROLS: Record<TimeControlId, TimeControlSpec> = {
  blitz5: { id: 'blitz5', label: 'Cờ chớp 5+3', initialMs: 5 * 60_000, incrementMs: 3_000 },
  rapid10: { id: 'rapid10', label: 'Cờ nhanh 10+5', initialMs: 10 * 60_000, incrementMs: 5_000 },
  classic15: { id: 'classic15', label: 'Cờ tiêu chuẩn 15+10', initialMs: 15 * 60_000, incrementMs: 10_000 },
  unlimited: { id: 'unlimited', label: 'Không giới hạn', initialMs: 0, incrementMs: 0 },
};

export const PIECE_META: Record<PieceType, { name: string; red: string; black: string }> = {
  G: { name: 'Tướng', red: '帥', black: '將' },
  A: { name: 'Sĩ', red: '仕', black: '士' },
  E: { name: 'Tượng', red: '相', black: '象' },
  H: { name: 'Mã', red: '傌', black: '馬' },
  R: { name: 'Xe', red: '俥', black: '車' },
  C: { name: 'Pháo', red: '炮', black: '炮' },
  P: { name: 'Tốt', red: '兵', black: '卒' },
};

export const BASE_PIECE_VALUES: Record<PieceType, number> = {
  G: 100_000,
  R: 600,
  C: 320,
  H: 300,
  E: 130,
  A: 130,
  P: 70,
};

export const BACK_RANK: PieceType[] = ['R', 'H', 'E', 'A', 'G', 'A', 'E', 'H', 'R'];
export const PAWN_COLS = [0, 2, 4, 6, 8];
export const FULL_POOL_COUNTS: Record<Exclude<PieceType, 'G'>, number> = {
  R: 2,
  H: 2,
  E: 2,
  A: 2,
  C: 2,
  P: 5,
};

export function pieceTypeName(t: PieceType, side: Side): string {
  if (t === 'P') return side === 'red' ? 'Tốt' : 'Chốt';
  return PIECE_META[t].name;
}

export function pieceChar(t: PieceType, side: Side): string {
  return PIECE_META[t][side];
}

export function sideName(s: Side): string {
  return s === 'red' ? 'Đỏ' : 'Đen';
}

export function otherSide(s: Side): Side {
  return s === 'red' ? 'black' : 'red';
}

export function inBoard(r: number, c: number): boolean {
  return r >= 0 && r < 10 && c >= 0 && c < 9;
}

export function inPalace(side: Side, r: number, c: number): boolean {
  if (c < 3 || c > 5) return false;
  return side === 'red' ? r >= 7 && r <= 9 : r >= 0 && r <= 2;
}

export function crossedRiver(side: Side, r: number): boolean {
  return side === 'red' ? r <= 4 : r >= 5;
}

export function coordText(r: number, c: number): string {
  return `cột ${c + 1}, hàng ${r + 1}`;
}

export function sqKey(r: number, c: number): number {
  return r * 9 + c;
}

export function clonePieces(pieces: readonly Piece[]): Piece[] {
  return pieces.map((p) => ({ ...p }));
}

export function cryptoRandomInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  const g = globalThis.crypto;
  if (g && typeof g.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    const limit = Math.floor(0x1_0000_0000 / maxExclusive) * maxExclusive;
    while (true) {
      g.getRandomValues(buf);
      if (buf[0] < limit) return buf[0] % maxExclusive;
    }
  }
  return Math.floor(Math.random() * maxExclusive);
}

export function createInitialPieces(rng: (maxExclusive: number) => number = cryptoRandomInt): Piece[] {
  const pieces: Piece[] = [];
  let nextId = 1;

  for (const side of ['black', 'red'] as const) {
    const backRow = side === 'black' ? 0 : 9;
    const cannonRow = side === 'black' ? 2 : 7;
    const pawnRow = side === 'black' ? 3 : 6;

    const pool: PieceType[] = ['R', 'R', 'H', 'H', 'E', 'E', 'A', 'A', 'C', 'C', 'P', 'P', 'P', 'P', 'P'];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = rng(i + 1);
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }

    let k = 0;
    const add = (r: number, c: number, posType: PieceType, faceDown: boolean) => {
      pieces.push({
        id: nextId++,
        side,
        type: faceDown ? pool[k++] : 'G',
        posType,
        faceDown,
        row: r,
        col: c,
        captured: false,
        capturedBy: null,
        capSeq: 0,
      });
    };

    for (let c = 0; c < 9; c++) {
      if (BACK_RANK[c] === 'G') add(backRow, c, 'G', false);
      else add(backRow, c, BACK_RANK[c], true);
    }
    add(cannonRow, 1, 'C', true);
    add(cannonRow, 7, 'C', true);
    for (const pc of PAWN_COLS) {
      add(pawnRow, pc, 'P', true);
    }
  }

  return pieces;
}

/**
 * Standard open Xiangqi (Cờ Tướng truyền thống) starting setup:
 * all 32 pieces are face-up at their canonical positions from move 1.
 */
export function createInitialXiangqiPieces(): Piece[] {
  const pieces: Piece[] = [];
  let nextId = 1;

  for (const side of ['black', 'red'] as const) {
    const backRow = side === 'black' ? 0 : 9;
    const cannonRow = side === 'black' ? 2 : 7;
    const pawnRow = side === 'black' ? 3 : 6;

    const add = (r: number, c: number, posType: PieceType) => {
      pieces.push({
        id: nextId++,
        side,
        type: posType,
        posType,
        faceDown: false,
        row: r,
        col: c,
        captured: false,
        capturedBy: null,
        capSeq: 0,
      });
    };

    for (let c = 0; c < 9; c++) {
      add(backRow, c, BACK_RANK[c]);
    }
    add(cannonRow, 1, 'C');
    add(cannonRow, 7, 'C');
    for (const pc of PAWN_COLS) {
      add(pawnRow, pc, 'P');
    }
  }

  return pieces;
}

export function buildBoardGrid(pieces: readonly Piece[]): (Piece | null)[] {
  const grid: (Piece | null)[] = new Array(90).fill(null);
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (!p.captured) {
      grid[p.row * 9 + p.col] = p;
    }
  }
  return grid;
}

export function effectiveType(p: Pick<Piece, 'faceDown' | 'posType' | 'type'>): PieceType {
  if (p.faceDown) return p.posType;
  return p.type ?? p.posType;
}

export function pseudoMoves(
  p: Piece,
  grid: readonly (Piece | null)[],
  gameMode: GameMode = 'co_up',
): MoveCandidate[] {
  const moves: MoveCandidate[] = [];
  const eff = effectiveType(p);
  const free = gameMode !== 'co_tuong' && !p.faceDown; // In Cờ Úp, revealed Sĩ / Tượng roam the board; Cờ Tướng restricts them
  const r = p.row;
  const c = p.col;

  const at = (rr: number, cc: number): Piece | null => grid[rr * 9 + cc];
  const push = (rr: number, cc: number) => {
    if (!inBoard(rr, cc)) return;
    const t = at(rr, cc);
    if (!t) moves.push({ r: rr, c: cc, capId: null });
    else if (t.side !== p.side) moves.push({ r: rr, c: cc, capId: t.id });
  };

  if (eff === 'R' || eff === 'C') {
    const dirs = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ];
    for (const [dr, dc] of dirs) {
      let screens = 0;
      for (let i = 1; i < 10; i++) {
        const rr = r + dr * i;
        const cc = c + dc * i;
        if (!inBoard(rr, cc)) break;
        const t = at(rr, cc);
        if (eff === 'R') {
          if (!t) moves.push({ r: rr, c: cc, capId: null });
          else {
            if (t.side !== p.side) moves.push({ r: rr, c: cc, capId: t.id });
            break;
          }
        } else {
          if (screens === 0) {
            if (!t) moves.push({ r: rr, c: cc, capId: null });
            else screens = 1;
          } else {
            if (t) {
              if (t.side !== p.side) moves.push({ r: rr, c: cc, capId: t.id });
              break;
            }
          }
        }
      }
    }
  } else if (eff === 'H') {
    const jumps = [
      [-2, -1],
      [-2, 1],
      [2, -1],
      [2, 1],
      [-1, -2],
      [1, -2],
      [-1, 2],
      [1, 2],
    ];
    for (const [dr, dc] of jumps) {
      const nr = r + dr;
      const nc = c + dc;
      if (!inBoard(nr, nc)) continue;
      const br = Math.abs(dr) === 2 ? r + dr / 2 : r;
      const bc = Math.abs(dc) === 2 ? c + dc / 2 : c;
      if (at(br, bc)) continue;
      push(nr, nc);
    }
  } else if (eff === 'E') {
    const jumps = [
      [-2, -2],
      [-2, 2],
      [2, -2],
      [2, 2],
    ];
    for (const [dr, dc] of jumps) {
      const rr = r + dr;
      const cc = c + dc;
      if (!inBoard(rr, cc)) continue;
      if (at(r + dr / 2, c + dc / 2)) continue;
      if (!free) {
        if (p.side === 'red' && rr < 5) continue;
        if (p.side === 'black' && rr > 4) continue;
      }
      push(rr, cc);
    }
  } else if (eff === 'A') {
    const jumps = [
      [-1, -1],
      [-1, 1],
      [1, -1],
      [1, 1],
    ];
    for (const [dr, dc] of jumps) {
      const rr = r + dr;
      const cc = c + dc;
      if (!inBoard(rr, cc)) continue;
      if (!free && !inPalace(p.side, rr, cc)) continue;
      push(rr, cc);
    }
  } else if (eff === 'G') {
    const steps = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ];
    for (const [dr, dc] of steps) {
      const rr = r + dr;
      const cc = c + dc;
      if (inPalace(p.side, rr, cc)) push(rr, cc);
    }
    const gStep = p.side === 'red' ? -1 : 1;
    for (let i = 1; i < 10; i++) {
      const rr = r + gStep * i;
      if (!inBoard(rr, c)) break;
      const gt = at(rr, c);
      if (gt) {
        if (gt.side !== p.side && gt.type === 'G' && !gt.faceDown) {
          moves.push({ r: rr, c, capId: gt.id });
        }
        break;
      }
    }
  } else if (eff === 'P') {
    const fwd = p.side === 'red' ? -1 : 1;
    push(r + fwd, c);
    if (crossedRiver(p.side, r)) {
      push(r, c - 1);
      push(r, c + 1);
    }
  }

  return moves;
}

export function attacksSquare(
  p: Piece,
  grid: readonly (Piece | null)[],
  tr: number,
  tc: number,
  gameMode: GameMode = 'co_up',
): boolean {
  const eff = effectiveType(p);
  const r = p.row;
  const c = p.col;
  const dr = tr - r;
  const dc = tc - c;
  const at = (rr: number, cc: number): Piece | null => grid[rr * 9 + cc];

  const countBetween = (): number => {
    let n = 0;
    const stepR = dr === 0 ? 0 : dr > 0 ? 1 : -1;
    const stepC = dc === 0 ? 0 : dc > 0 ? 1 : -1;
    let rr = r + stepR;
    let cc = c + stepC;
    while (rr !== tr || cc !== tc) {
      if (at(rr, cc)) n++;
      rr += stepR;
      cc += stepC;
    }
    return n;
  };

  if (eff === 'R') {
    if (dr !== 0 && dc !== 0) return false;
    return countBetween() === 0;
  }
  if (eff === 'C') {
    if (dr !== 0 && dc !== 0) return false;
    return countBetween() === 1;
  }
  if (eff === 'H') {
    if (!((Math.abs(dr) === 2 && Math.abs(dc) === 1) || (Math.abs(dr) === 1 && Math.abs(dc) === 2))) {
      return false;
    }
    const lr = Math.abs(dr) === 2 ? r + dr / 2 : r;
    const lc = Math.abs(dc) === 2 ? c + dc / 2 : c;
    return !at(lr, lc);
  }
  if (eff === 'E') {
    if (Math.abs(dr) !== 2 || Math.abs(dc) !== 2) return false;
    if (at(r + dr / 2, c + dc / 2)) return false;
    if (p.faceDown || gameMode === 'co_tuong') {
      if (p.side === 'red' && tr < 5) return false;
      if (p.side === 'black' && tr > 4) return false;
    }
    return true;
  }
  if (eff === 'A') {
    if (Math.abs(dr) !== 1 || Math.abs(dc) !== 1) return false;
    if ((p.faceDown || gameMode === 'co_tuong') && !inPalace(p.side, tr, tc)) return false;
    return true;
  }
  if (eff === 'G') {
    if (Math.abs(dr) + Math.abs(dc) === 1 && inPalace(p.side, tr, tc)) return true;
    if (dc === 0 && dr !== 0) {
      const target = at(tr, tc);
      if (target && target.type === 'G' && !target.faceDown && target.side !== p.side) {
        return countBetween() === 0;
      }
    }
    return false;
  }
  if (eff === 'P') {
    const fwd = p.side === 'red' ? -1 : 1;
    if (dr === fwd && dc === 0) return true;
    if (dr === 0 && Math.abs(dc) === 1 && crossedRiver(p.side, r)) return true;
    return false;
  }

  return false;
}

export function findGeneral(pieces: readonly Piece[], side: Side): Piece | null {
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (!p.captured && p.side === side && p.type === 'G' && !p.faceDown) return p;
  }
  return null;
}

export function squareAttacked(
  pieces: readonly Piece[],
  grid: readonly (Piece | null)[],
  tr: number,
  tc: number,
  bySide: Side,
  gameMode: GameMode = 'co_up',
): boolean {
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (!p.captured && p.side === bySide && attacksSquare(p, grid, tr, tc, gameMode)) {
      return true;
    }
  }
  return false;
}

export function inCheck(side: Side, pieces: readonly Piece[], gameMode: GameMode = 'co_up'): boolean {
  const g = findGeneral(pieces, side);
  if (!g) return false;
  const grid = buildBoardGrid(pieces);
  return squareAttacked(pieces, grid, g.row, g.col, otherSide(side), gameMode);
}

export function legalMovesForPiece(
  piece: Piece,
  pieces: readonly Piece[],
  gameMode: GameMode = 'co_up',
): MoveCandidate[] {
  if (piece.captured) return [];
  const grid = buildBoardGrid(pieces);
  const res: MoveCandidate[] = [];
  const candidates = pseudoMoves(piece, grid, gameMode);

  const pieceById = new Map<number, Piece>();
  for (const q of pieces) pieceById.set(q.id, q);

  for (const m of candidates) {
    const capPiece = m.capId !== null ? pieceById.get(m.capId) ?? null : null;
    if (capPiece && capPiece.type === 'G') {
      res.push(m);
      continue;
    }
    const sim = clonePieces(pieces);
    for (const q of sim) {
      if (q.id === piece.id) {
        q.row = m.r;
        q.col = m.c;
      } else if (m.capId !== null && q.id === m.capId) {
        q.captured = true;
      }
    }
    const g = findGeneral(sim, piece.side);
    if (!g) {
      res.push(m);
      continue;
    }
    const sgrid = buildBoardGrid(sim);
    if (!squareAttacked(sim, sgrid, g.row, g.col, otherSide(piece.side), gameMode)) {
      res.push(m);
    }
  }

  return res;
}

export interface PieceMovePair {
  piece: Piece;
  move: MoveCandidate;
}

export function allLegalMoves(
  side: Side,
  pieces: readonly Piece[],
  gameMode: GameMode = 'co_up',
): PieceMovePair[] {
  const out: PieceMovePair[] = [];
  for (const p of pieces) {
    if (p.captured || p.side !== side) continue;
    for (const move of legalMovesForPiece(p, pieces, gameMode)) {
      out.push({ piece: p, move });
    }
  }
  return out;
}

/**
 * Visible position hash for repetition / perpetual-check adjudication.
 * Face-down pieces are hashed using their public position type (`d${posType}`)
 * so identical hidden configurations are treated identically regardless of hidden face.
 */
export function visiblePositionHash(pieces: readonly Piece[], turn: Side): string {
  const cells: string[] = [];
  for (const p of pieces) {
    if (p.captured) continue;
    const code = p.faceDown ? `d${p.posType}` : (p.type ?? p.posType);
    cells.push(`${p.row * 9 + p.col}:${p.side.charAt(0)}${code}`);
  }
  cells.sort();
  return `${turn}|${cells.join(',')}`;
}

export function materialDead(pieces: readonly Piece[], gameMode: GameMode = 'co_up'): boolean {
  for (const p of pieces) {
    if (p.captured) continue;
    if (p.faceDown) return false;
    const t = p.type;
    if (t === 'R' || t === 'C' || t === 'H' || t === 'P') return false;
    // Revealed Advisors and Elephants may attack across the board in Cờ Úp.
    if (gameMode === 'co_up' && (t === 'A' || t === 'E')) return false;
  }
  return true;
}

export function computeUnprotectedChasedKeys(
  pieces: readonly Piece[],
  attackerSide: Side,
  gameMode: GameMode = 'co_up',
): string[] {
  const defenderSide = otherSide(attackerSide);
  const grid = buildBoardGrid(pieces);
  const keys: string[] = [];
  for (let i = 0; i < pieces.length; i++) {
    const target = pieces[i];
    if (target.captured || target.side !== defenderSide) continue;
    const eff = effectiveType(target);
    if (eff === 'G' || eff === 'P') continue;
    if (
      squareAttacked(pieces, grid, target.row, target.col, attackerSide, gameMode) &&
      !squareAttacked(pieces, grid, target.row, target.col, defenderSide, gameMode)
    ) {
      keys.push(String(target.id));
    }
  }
  keys.sort();
  return keys;
}

export function formatMoveForPerspective(rec: MoveRecord, flipped: boolean): string {
  if (!flipped) return rec.text;
  const moveIdx = rec.text.indexOf(' đi từ ');
  if (moveIdx === -1) return rec.text;
  const prefix = rec.text.slice(0, moveIdx);
  const dashIdx = rec.text.indexOf(' — ');
  const suffix = dashIdx !== -1 ? rec.text.slice(dashIdx) : '';
  const fc = 8 - rec.fromC + 1;
  const fr = 9 - rec.fromR + 1;
  const tc = 8 - rec.toC + 1;
  const tr = 9 - rec.toR + 1;
  return `${prefix} đi từ cột ${fc}, hàng ${fr} đến cột ${tc}, hàng ${tr}${suffix}`;
}

export function evaluateRepetitionOutcome(
  hashes: readonly string[],
  checks: readonly boolean[],
  movers: readonly Side[],
  chasedTargets?: readonly (readonly string[])[],
): { winner: Side | null; reason: string } | null {
  if (hashes.length === 0) return null;
  const lastHash = hashes[hashes.length - 1];
  const idx: number[] = [];
  for (let i = 0; i < hashes.length; i++) {
    if (hashes[i] === lastHash) idx.push(i);
  }
  if (idx.length < 3) return null;

  const first = idx[0];
  const last = idx[idx.length - 1];
  const seen: Record<Side, number> = { red: 0, black: 0 };
  const allCheck: Record<Side, boolean> = { red: true, black: true };
  let redChase: string[] | null = null;
  let blackChase: string[] | null = null;

  for (let j = first + 1; j <= last; j++) {
    const mv = movers[j - 1];
    if (!mv) continue;
    seen[mv]++;
    if (!checks[j - 1]) allCheck[mv] = false;

    if (chasedTargets && chasedTargets[j - 1]) {
      const current = chasedTargets[j - 1];
      if (mv === 'red') {
        redChase =
          redChase === null
            ? [...current]
            : redChase.filter((k) => current.includes(k));
      } else {
        blackChase =
          blackChase === null
            ? [...current]
            : blackChase.filter((k) => current.includes(k));
      }
    }
  }

  const redDai = seen.red > 0 && allCheck.red;
  const blackDai = seen.black > 0 && allCheck.black;

  if (redDai && !blackDai) {
    return {
      winner: 'black',
      reason: 'Đỏ bị xử thua vì chiếu dai: thế cờ lặp lại lần thứ ba mà Đỏ chiếu liên tục không đổi nước.',
    };
  }
  if (blackDai && !redDai) {
    return {
      winner: 'red',
      reason: 'Đen bị xử thua vì chiếu dai: thế cờ lặp lại lần thứ ba mà Đen chiếu liên tục không đổi nước.',
    };
  }

  const redDuoiDai = seen.red >= 2 && (redChase?.length ?? 0) > 0;
  const blackDuoiDai = seen.black >= 2 && (blackChase?.length ?? 0) > 0;
  if (redDuoiDai && !blackDuoiDai) {
    return {
      winner: 'black',
      reason: 'Đỏ bị xử thua vì đuổi dai: thế cờ lặp lại lần thứ ba trong khi Đỏ liên tục truy đuổi quân không có bảo vệ.',
    };
  }
  if (blackDuoiDai && !redDuoiDai) {
    return {
      winner: 'red',
      reason: 'Đen bị xử thua vì đuổi dai: thế cờ lặp lại lần thứ ba trong khi Đen liên tục truy đuổi quân không có bảo vệ.',
    };
  }

  return {
    winner: null,
    reason: 'Hòa: cùng một thế cờ lặp lại lần thứ ba.',
  };
}

export function createInitialGameState(
  revealMode: RevealMode = 'flip',
  piecesOverride?: Piece[],
  turn: Side = 'red',
  gameMode: GameMode = 'co_up',
): GameState {
  const pieces = piecesOverride
    ? clonePieces(piecesOverride)
    : gameMode === 'co_tuong'
      ? createInitialXiangqiPieces()
      : createInitialPieces();
  return {
    pieces,
    turn,
    revealMode,
    gameMode,
    over: false,
    winner: null,
    winReason: '',
    log: [],
    capCounter: 0,
    lastMove: null,
    lastFlipId: null,
    noCapPlies: 0,
    posHistory: [visiblePositionHash(pieces, turn)],
    plyChecks: [],
    plyMovers: [],
    plyChasedTargets: [],
  };
}

export function previewMoveOutcomeWarning(
  state: GameState,
  pieceId: number,
  move: MoveCandidate,
): string | null {
  const piece = state.pieces.find((p) => p.id === pieceId);
  if (!piece) return null;
  const gameMode: GameMode = state.gameMode ?? 'co_up';

  if (move.capId === null && state.noCapPlies + 1 >= NO_CAP_LIMIT) {
    return `Đi nước này sẽ đủ ${NO_CAP_LIMIT} lượt liên tiếp không ăn quân — theo luật 60 nước (60 nước mỗi bên), ván cờ sẽ HÒA ngay. Bạn có thể chọn nước khác, ví dụ một nước ăn quân, để chơi tiếp.`;
  }

  const sim = clonePieces(state.pieces);
  for (const q of sim) {
    if (q.id === piece.id) {
      q.row = move.r;
      q.col = move.c;
      q.faceDown = false;
    } else if (move.capId !== null && q.id === move.capId) {
      q.captured = true;
    }
  }

  if (materialDead(sim, gameMode)) {
    return 'Đi nước này xong, cả hai bên chỉ còn Tướng, Sĩ, Tượng — không bên nào còn đủ sức chiếu bí nên ván sẽ HÒA. Bạn có thể chọn nước khác để chơi tiếp.';
  }

  const nextHash = visiblePositionHash(sim, otherSide(piece.side));
  let cnt = 0;
  for (const h of state.posHistory) {
    if (h === nextHash) cnt++;
  }
  if (cnt + 1 >= 3) {
    const baseChased = state.plyChasedTargets ?? [];
    const simChased = computeUnprotectedChasedKeys(sim, piece.side, gameMode);
    const out = evaluateRepetitionOutcome(
      [...state.posHistory, nextHash],
      [...state.plyChecks, inCheck(otherSide(piece.side), sim, gameMode)],
      [...state.plyMovers, piece.side],
      [...baseChased, simChased],
    );
    if (out) {
      if (out.winner === null) {
        return 'Đi nước này sẽ làm cùng một thế cờ lặp lại lần thứ ba — ván cờ sẽ HÒA. Bạn có thể chọn nước khác để chơi tiếp.';
      }
      if (out.winner !== piece.side) {
        return out.reason.includes('đuổi dai')
          ? 'Đi nước này sẽ làm thế cờ lặp lại lần thứ ba và bạn là bên đuổi dai quân không có bảo vệ — theo luật Việt Nam bạn sẽ bị XỬ THUA. Hãy chọn nước khác.'
          : 'Đi nước này sẽ làm thế cờ lặp lại lần thứ ba, và bạn là bên chiếu liên tục trong vòng lặp — theo luật chiếu dai, bạn sẽ bị XỬ THUA. Hãy chọn nước khác.';
      }
    }
  }

  return null;
}

export interface ApplyMoveResult {
  ok: true;
  state: GameState;
  record: MoveRecord;
}

export interface ApplyMoveError {
  ok: false;
  error: string;
}

export function applyMove(
  state: GameState,
  fromR: number,
  fromC: number,
  toR: number,
  toC: number,
): ApplyMoveResult | ApplyMoveError {
  if (state.over) {
    return { ok: false, error: 'Ván cờ đã kết thúc.' };
  }
  const gameMode: GameMode = state.gameMode ?? 'co_up';
  const mover = state.pieces.find(
    (p) => !p.captured && p.side === state.turn && p.row === fromR && p.col === fromC,
  );
  if (!mover) {
    return { ok: false, error: 'Không tìm thấy quân hợp lệ tại ô xuất phát.' };
  }

  const legal = legalMovesForPiece(mover, state.pieces, gameMode);
  const chosen = legal.find((m) => m.r === toR && m.c === toC);
  if (!chosen) {
    return {
      ok: false,
      error: `Nước đi không hợp lệ theo luật ${GAME_MODE_LABELS[gameMode]}.`,
    };
  }

  const nextPieces = clonePieces(state.pieces);
  const nextMover = nextPieces.find((p) => p.id === mover.id)!;
  const capturedPiece =
    chosen.capId !== null ? nextPieces.find((p) => p.id === chosen.capId) ?? null : null;

  const moverWasFaceDown = nextMover.faceDown;
  const moverPosType = nextMover.posType;
  const moverLabel = moverWasFaceDown
    ? `${pieceTypeName(moverPosType, nextMover.side)} úp`
    : pieceTypeName(nextMover.type ?? moverPosType, nextMover.side);

  let nextCapCounter = state.capCounter;
  const noteParts: string[] = [];
  let capturedWasFaceDown = false;
  let capturedTrueType: PieceType | null = null;

  if (capturedPiece) {
    capturedWasFaceDown = capturedPiece.faceDown;
    capturedTrueType = capturedPiece.type;
    capturedPiece.captured = true;
    capturedPiece.capturedBy = nextMover.side;
    capturedPiece.capSeq = ++nextCapCounter;

    if (capturedWasFaceDown) {
      if (state.revealMode === 'flip' && capturedTrueType) {
        noteParts.push(`ăn ${pieceTypeName(capturedTrueType, capturedPiece.side)} úp`);
      } else {
        noteParts.push('ăn quân úp');
      }
    } else if (capturedTrueType) {
      noteParts.push(`ăn ${pieceTypeName(capturedTrueType, capturedPiece.side)}`);
    }
  }

  nextMover.row = toR;
  nextMover.col = toC;
  let lastFlipId: number | null = null;
  let revealedType: PieceType | null = null;

  if (nextMover.faceDown) {
    nextMover.faceDown = false;
    lastFlipId = nextMover.id;
    revealedType = nextMover.type;
    if (revealedType) {
      noteParts.push(`lật ra ${pieceTypeName(revealedType, nextMover.side)}`);
    }
  }

  let moveText = `${moverLabel} đi từ ${coordText(fromR, fromC)} đến ${coordText(toR, toC)}`;
  if (noteParts.length > 0) moveText += ` — ${noteParts.join(', ')}`;

  const nextTurn = otherSide(nextMover.side);
  const gaveCheck = inCheck(nextTurn, nextPieces, gameMode);
  const nextPlyChecks = [...state.plyChecks, gaveCheck];
  const nextPlyMovers = [...state.plyMovers, nextMover.side];
  const nextPlyChasedTargets = [
    ...(state.plyChasedTargets ?? []),
    computeUnprotectedChasedKeys(nextPieces, nextMover.side, gameMode),
  ];
  const nextPosHistory = [...state.posHistory, visiblePositionHash(nextPieces, nextTurn)];
  const nextNoCapPlies = capturedPiece ? 0 : state.noCapPlies + 1;

  let over = false;
  let winner: Side | null = null;
  let winReason = '';

  if (capturedPiece && capturedPiece.type === 'G') {
    over = true;
    winner = nextMover.side;
    winReason = `${sideName(nextMover.side)} đã ăn được Tướng của ${sideName(nextTurn)}.`;
  } else {
    const rep = evaluateRepetitionOutcome(
      nextPosHistory,
      nextPlyChecks,
      nextPlyMovers,
      nextPlyChasedTargets,
    );
    if (rep) {
      over = true;
      winner = rep.winner;
      winReason = rep.reason;
    } else if (nextNoCapPlies >= NO_CAP_LIMIT) {
      over = true;
      winner = null;
      winReason = `Hòa theo luật 60 nước: ${NO_CAP_LIMIT} lượt đi liên tiếp không có quân nào bị ăn.`;
    } else if (materialDead(nextPieces, gameMode)) {
      over = true;
      winner = null;
      winReason = 'Hòa: hai bên không còn quân đủ sức chiếu bí — chỉ còn Tướng, Sĩ, Tượng.';
    } else if (allLegalMoves(nextTurn, nextPieces, gameMode).length === 0) {
      over = true;
      winner = nextMover.side;
      winReason = gaveCheck
        ? `${sideName(nextTurn)} bị chiếu bí — không còn nước nào cứu được Tướng.`
        : `${sideName(nextTurn)} không còn nước đi hợp lệ.`;
    }
  }

  const record: MoveRecord = {
    ply: state.log.length + 1,
    side: nextMover.side,
    fromR,
    fromC,
    toR,
    toC,
    moverPosType,
    moverWasFaceDown,
    revealedType,
    capturedPieceId: capturedPiece ? capturedPiece.id : null,
    capturedType:
      capturedPiece && (!capturedWasFaceDown || state.revealMode === 'flip' || over)
        ? capturedTrueType
        : null,
    capturedWasFaceDown,
    isCheck: gaveCheck,
    text: moveText,
  };

  const nextState: GameState = {
    pieces: nextPieces,
    turn: nextTurn,
    revealMode: state.revealMode,
    gameMode,
    over,
    winner,
    winReason,
    log: [...state.log, record],
    capCounter: nextCapCounter,
    lastMove: { fr: fromR, fc: fromC, tr: toR, tc: toC },
    lastFlipId,
    noCapPlies: nextNoCapPlies,
    posHistory: nextPosHistory,
    plyChecks: nextPlyChecks,
    plyMovers: nextPlyMovers,
    plyChasedTargets: nextPlyChasedTargets,
  };

  return { ok: true, state: nextState, record };
}

/**
 * Anti-cheat sanitizer for online multiplayer:
 * Strips hidden piece identities (`type: null`) unless permitted for this viewer.
 */
export function sanitizeStateForViewer(state: GameState, viewer: ViewerRole): SanitizedGameState {
  const pieces = state.pieces.map((p): Piece => {
    if (state.over) {
      return { ...p };
    }
    if (!p.faceDown) {
      return { ...p };
    }
    if (!p.captured) {
      return { ...p, type: null };
    }
    if (state.revealMode === 'flip') {
      return { ...p };
    }
    if (state.revealMode === 'capturer' && viewer !== 'spectator' && p.capturedBy === viewer) {
      return { ...p };
    }
    return { ...p, type: null };
  });

  // Also ensure log doesn't leak hidden captured piece types in capturer/hide modes
  const log = state.log.map((entry) => {
    if (state.over || !entry.capturedWasFaceDown) return { ...entry };
    if (state.revealMode === 'flip') return { ...entry };
    if (state.revealMode === 'capturer' && viewer === entry.side) {
      // Capturer knows what they captured from the piece object; keep entry neutral or exact
      return { ...entry };
    }
    return {
      ...entry,
      capturedType: null,
    };
  });

  return {
    ...state,
    pieces,
    log,
    viewer,
  };
}

/**
 * Computes the remaining unknown face-down pool per side based ONLY on publicly visible information
 * (used by fair Belief AI and UI pool tracker).
 */
export function getVisibleHiddenPool(
  pieces: readonly Piece[],
  side: Side,
  viewer: ViewerRole,
  revealMode: RevealMode,
  gameOver: boolean,
): Record<Exclude<PieceType, 'G'>, number> {
  const pool: Record<Exclude<PieceType, 'G'>, number> = { ...FULL_POOL_COUNTS };

  for (const p of pieces) {
    if (p.side !== side) continue;
    if (p.type === 'G' || p.posType === 'G') {
      if (!p.faceDown) continue;
    }
    if (!p.faceDown && p.type && p.type !== 'G') {
      pool[p.type] = Math.max(0, pool[p.type] - 1);
      continue;
    }
    if (p.captured && p.faceDown && p.type && p.type !== 'G') {
      const visibleToViewer =
        gameOver ||
        revealMode === 'flip' ||
        (revealMode === 'capturer' && viewer !== 'spectator' && p.capturedBy === viewer);
      if (visibleToViewer) {
        pool[p.type] = Math.max(0, pool[p.type] - 1);
      }
    }
  }

  return pool;
}

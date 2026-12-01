import { buildBoardGrid, pieceTypeName } from './rules.js';
import type { GameState, Piece, PieceType, Side } from './types.js';

const JIEQI_CHAR_TO_INTERNAL: Record<string, PieceType> = {
  R: 'R',
  N: 'H',
  H: 'H',
  B: 'E',
  E: 'E',
  A: 'A',
  K: 'G',
  G: 'G',
  C: 'C',
  P: 'P',
};

const INTERNAL_TO_JIEQI: Record<PieceType, string> = {
  R: 'R',
  H: 'N',
  E: 'B',
  A: 'A',
  G: 'K',
  C: 'C',
  P: 'P',
};

const POOL_ORDER: Exclude<PieceType, 'G'>[] = ['R', 'A', 'C', 'P', 'H', 'E'];

/**
 * Exports current state to Jieqi FEN compatible with PikaJieQi / JieqiBox:
 * `[board] [w|b] [pool] [noCapPlies] [fullMove]`
 */
export function toJieqiFen(state: Pick<GameState, 'pieces' | 'turn' | 'noCapPlies' | 'log'>): string {
  const grid = buildBoardGrid(state.pieces);
  const rows: string[] = [];

  for (let r = 0; r < 10; r++) {
    let rowStr = '';
    let empty = 0;
    for (let c = 0; c < 9; c++) {
      const p = grid[r * 9 + c];
      if (!p) {
        empty++;
      } else {
        if (empty > 0) {
          rowStr += String(empty);
          empty = 0;
        }
        if (p.faceDown) {
          rowStr += p.side === 'red' ? 'X' : 'x';
        } else {
          const ch = INTERNAL_TO_JIEQI[p.type ?? p.posType];
          rowStr += p.side === 'red' ? ch : ch.toLowerCase();
        }
      }
    }
    if (empty > 0) rowStr += String(empty);
    rows.push(rowStr);
  }

  const sideCounts: Record<Side, Record<Exclude<PieceType, 'G'>, number>> = {
    red: { R: 0, A: 0, C: 0, P: 0, H: 0, E: 0 },
    black: { R: 0, A: 0, C: 0, P: 0, H: 0, E: 0 },
  };
  for (const p of state.pieces) {
    if (!p.captured && p.faceDown && p.type && p.type !== 'G') {
      sideCounts[p.side][p.type]++;
    }
  }

  let poolStr = '';
  for (const t of POOL_ORDER) {
    const cnt = sideCounts.red[t];
    if (cnt > 0) poolStr += `${INTERNAL_TO_JIEQI[t]}${cnt}`;
  }
  for (const t of POOL_ORDER) {
    const cnt = sideCounts.black[t];
    if (cnt > 0) poolStr += `${INTERNAL_TO_JIEQI[t].toLowerCase()}${cnt}`;
  }
  if (!poolStr) poolStr = '-';

  const fullMove = Math.floor(state.log.length / 2) + 1;
  const stm = state.turn === 'red' ? 'w' : 'b';
  return `${rows.join('/')} ${stm} ${poolStr} ${state.noCapPlies} ${fullMove}`;
}

function posTypeForSquare(side: Side, r: number, c: number): PieceType {
  const backRow = side === 'black' ? 0 : 9;
  const cannonRow = side === 'black' ? 2 : 7;
  const pawnRow = side === 'black' ? 3 : 6;
  const backRank: PieceType[] = ['R', 'H', 'E', 'A', 'G', 'A', 'E', 'H', 'R'];

  if (r === backRow) return backRank[c];
  if (r === cannonRow && (c === 1 || c === 7)) return 'C';
  if (r === pawnRow && c % 2 === 0) return 'P';
  return 'P';
}

export interface ParsedJieqiFen {
  pieces: Piece[];
  turn: Side;
  noCapPlies: number;
}

export function parseJieqiFen(fen: string): ParsedJieqiFen {
  const parts = fen.trim().split(/\s+/);
  if (parts.length < 2) {
    throw new Error('FEN không hợp lệ: thiếu trường dữ liệu.');
  }
  const boardPart = parts[0];
  const turn: Side = parts[1] === 'b' ? 'black' : 'red';
  const poolPart = parts[2] ?? '';
  const noCapPlies = Number.parseInt(parts[3] ?? '0', 10) || 0;

  const expandPool = (isRed: boolean): PieceType[] => {
    const list: PieceType[] = [];
    const regex = /([RANBCPKHranbcpkh])(\d+)/g;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(poolPart)) !== null) {
      const raw = match[1];
      const chIsRed = raw === raw.toUpperCase();
      if (chIsRed !== isRed) continue;
      const mapped = JIEQI_CHAR_TO_INTERNAL[raw.toUpperCase()];
      const count = Number.parseInt(match[2], 10);
      if (mapped && count > 0) {
        for (let i = 0; i < count; i++) list.push(mapped);
      }
    }
    return list;
  };

  const redPool = expandPool(true);
  const blackPool = expandPool(false);
  let rIdx = 0;
  let bIdx = 0;

  const rowStrs = boardPart.split('/');
  if (rowStrs.length !== 10) {
    throw new Error(`FEN phải có đúng 10 hàng (nhận được ${rowStrs.length}).`);
  }

  const pieces: Piece[] = [];
  let nextId = 1;

  for (let r = 0; r < 10; r++) {
    let c = 0;
    for (const ch of rowStrs[r]) {
      if (ch >= '1' && ch <= '9') {
        c += Number.parseInt(ch, 10);
      } else {
        if (c >= 9) throw new Error(`Hàng ${r} vượt quá 9 cột.`);
        const isRed = ch === ch.toUpperCase();
        const side: Side = isRed ? 'red' : 'black';
        if (ch === 'X' || ch === 'x') {
          const pType = posTypeForSquare(side, r, c);
          const realType = isRed
            ? redPool[rIdx++] ?? pType
            : blackPool[bIdx++] ?? pType;
          pieces.push({
            id: nextId++,
            side,
            type: realType,
            posType: pType,
            faceDown: true,
            row: r,
            col: c,
            captured: false,
            capturedBy: null,
            capSeq: 0,
          });
        } else {
          const mapped = JIEQI_CHAR_TO_INTERNAL[ch.toUpperCase()];
          if (!mapped) throw new Error(`Ký tự quân cờ không hợp lệ trong FEN: ${ch}`);
          pieces.push({
            id: nextId++,
            side,
            type: mapped,
            posType: mapped,
            faceDown: false,
            row: r,
            col: c,
            captured: false,
            capturedBy: null,
            capSeq: 0,
          });
        }
        c++;
      }
    }
    if (c !== 9) throw new Error(`Hàng ${r} không đủ 9 cột (${c}).`);
  }

  return { pieces, turn, noCapPlies };
}

export function exportMatchJson(state: GameState): string {
  return JSON.stringify(
    {
      format: 'co-up-viet-match-v1',
      exportedAt: new Date().toISOString(),
      revealMode: state.revealMode,
      turn: state.turn,
      over: state.over,
      winner: state.winner,
      winReason: state.winReason,
      fen: toJieqiFen(state),
      moves: state.log.map((m) => ({
        ply: m.ply,
        side: m.side,
        uci: `${String.fromCharCode(97 + m.fromC)}${9 - m.fromR}${String.fromCharCode(97 + m.toC)}${9 - m.toR}`,
        from: [m.fromR, m.fromC],
        to: [m.toR, m.toC],
        text: m.text,
        revealed: m.revealedType ? pieceTypeName(m.revealedType, m.side) : null,
        isCheck: m.isCheck,
      })),
    },
    null,
    2,
  );
}

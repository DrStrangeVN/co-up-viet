import { describe, expect, it, vi } from 'vitest';
import {
  CO_UP_PUZZLES,
  NO_CAP_LIMIT,
  allLegalMoves,
  applyMove,
  calculateEloUpdate,
  createInitialGameState,
  createInitialPieces,
  evaluateRepetitionOutcome,
  legalMovesForPiece,
  parseJieqiFen,
  pickBestBotMove,
  previewMoveOutcomeWarning,
  sanitizeStateForViewer,
  toJieqiFen,
} from '../src/index.js';
import type { Piece } from '../src/types.js';

function makePiece(
  id: number,
  side: 'red' | 'black',
  type: Piece['type'],
  row: number,
  col: number,
  faceDown = false,
  posType?: Piece['posType'],
): Piece {
  return {
    id,
    side,
    type,
    posType: posType ?? type ?? 'P',
    faceDown,
    row,
    col,
    captured: false,
    capturedBy: null,
    capSeq: 0,
  };
}

describe('Cờ Úp Việt game-core rules', () => {
  it('initializes 32 pieces with 2 face-up Generals and 15 shuffled face-down per side', () => {
    const pieces = createInitialPieces();
    expect(pieces).toHaveLength(32);

    const red = pieces.filter((p) => p.side === 'red');
    const black = pieces.filter((p) => p.side === 'black');
    expect(red).toHaveLength(16);
    expect(black).toHaveLength(16);

    const redGen = red.find((p) => p.posType === 'G');
    const blackGen = black.find((p) => p.posType === 'G');
    expect(redGen?.faceDown).toBe(false);
    expect(redGen?.type).toBe('G');
    expect(redGen?.row).toBe(9);
    expect(redGen?.col).toBe(4);
    expect(blackGen?.faceDown).toBe(false);
    expect(blackGen?.type).toBe('G');
    expect(blackGen?.row).toBe(0);
    expect(blackGen?.col).toBe(4);

    const countPool = (list: Piece[]) => {
      const m: Record<string, number> = {};
      for (const p of list) {
        if (p.faceDown && p.type) m[p.type] = (m[p.type] || 0) + 1;
      }
      return m;
    };
    expect(countPool(red)).toEqual({ R: 2, H: 2, E: 2, A: 2, C: 2, P: 5 });
    expect(countPool(black)).toEqual({ R: 2, H: 2, E: 2, A: 2, C: 2, P: 5 });
  });

  it('enforces unrevealed Sĩ/Tượng boundaries before flip, and free board movement after flip', () => {
    const pieces: Piece[] = [
      makePiece(1, 'black', 'G', 0, 4),
      makePiece(2, 'red', 'G', 9, 3),
      // Unrevealed piece on Sĩ square (9,3) -> use (9,5) for unrevealed Sĩ, true type = R
      makePiece(3, 'red', 'R', 9, 5, true, 'A'),
      // Revealed Sĩ on edge of palace (7,3) -> allowed to leave palace to (6,2) and (6,4)
      makePiece(4, 'red', 'A', 7, 3, false, 'A'),
      // Unrevealed piece on Tượng square (9,2), true type = R -> cannot cross river
      makePiece(5, 'red', 'R', 9, 2, true, 'E'),
      // Revealed Tượng at (5,2) -> CAN cross river to (3,0) and (3,4)
      makePiece(6, 'red', 'E', 5, 2, false, 'E'),
    ];

    const unrevealedSi = pieces[2];
    const unrevealedSiMoves = legalMovesForPiece(unrevealedSi, pieces);
    expect(unrevealedSiMoves.every((m) => m.r === 8 && m.c === 4)).toBe(true);

    const revealedSi = pieces[3];
    const revealedSiMoves = legalMovesForPiece(revealedSi, pieces);
    expect(revealedSiMoves.some((m) => m.r === 6 && m.c === 2)).toBe(true);

    const revealedTuong = pieces[5];
    const revealedTuongMoves = legalMovesForPiece(revealedTuong, pieces);
    expect(revealedTuongMoves.some((m) => m.r === 3 && m.c === 0)).toBe(true);
    expect(revealedTuongMoves.some((m) => m.r === 3 && m.c === 4)).toBe(true);
  });

  it('prevents Flying General exposure and blocks pinned moves', () => {
    const pieces: Piece[] = [
      makePiece(1, 'black', 'G', 0, 4),
      makePiece(2, 'red', 'G', 9, 4),
      makePiece(3, 'red', 'R', 5, 4), // blocking between generals
    ];
    const rookMoves = legalMovesForPiece(pieces[2], pieces);
    // Rook cannot move off column 4 because Generals would face each other
    expect(rookMoves.every((m) => m.c === 4)).toBe(true);
  });

  it('reveals a face-down piece upon its first move and updates log', () => {
    const state = createInitialGameState('flip');
    // Move Red's face-down Horse at (9,1) -> (7,2)
    const res = applyMove(state, 9, 1, 7, 2);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const moved = res.state.pieces.find((p) => p.row === 7 && p.col === 2);
    expect(moved?.faceDown).toBe(false);
    expect(res.state.turn).toBe('black');
    expect(res.record.moverWasFaceDown).toBe(true);
    expect(res.record.revealedType).toBeTruthy();
  });

  it('adjudicates 3-fold repetition with perpetual-check loss vs normal draw', () => {
    const perpetual = evaluateRepetitionOutcome(
      ['A', 'B', 'A', 'B', 'A'],
      [true, false, true, false],
      ['red', 'black', 'red', 'black'],
    );
    expect(perpetual?.winner).toBe('black');

    const mutualDraw = evaluateRepetitionOutcome(
      ['A', 'B', 'A', 'B', 'A'],
      [false, false, false, false],
      ['red', 'black', 'red', 'black'],
    );
    expect(mutualDraw?.winner).toBeNull();
  });

  it('warns before 120-ply no-capture draw move', () => {
    const pieces: Piece[] = [
      makePiece(1, 'black', 'G', 0, 4),
      makePiece(2, 'red', 'G', 9, 4),
      makePiece(3, 'red', 'R', 5, 0),
    ];
    const state = createInitialGameState('flip', pieces, 'red');
    state.noCapPlies = NO_CAP_LIMIT - 1;
    const warn = previewMoveOutcomeWarning(state, 3, { r: 4, c: 0, capId: null });
    expect(warn).toContain('60 nước');
  });
});

describe('Anti-cheat sanitizer', () => {
  it('redacts all live face-down piece types and enforces capturer/hide capture privacy', () => {
    const pieces: Piece[] = [
      makePiece(1, 'black', 'G', 0, 4),
      makePiece(2, 'red', 'G', 9, 3),
      makePiece(3, 'red', 'R', 6, 0),
      makePiece(4, 'black', 'H', 3, 0, true, 'P'), // face-down black piece about to be captured
      makePiece(5, 'black', 'C', 0, 1, true, 'H'), // another live face-down black piece
    ];

    const stateCapturer = createInitialGameState('capturer', pieces, 'red');
    const afterCap = applyMove(stateCapturer, 6, 0, 3, 0);
    expect(afterCap.ok).toBe(true);
    if (!afterCap.ok) return;

    const redView = sanitizeStateForViewer(afterCap.state, 'red');
    const blackView = sanitizeStateForViewer(afterCap.state, 'black');
    const specView = sanitizeStateForViewer(afterCap.state, 'spectator');

    // Live face-down piece id=5 MUST be null for all viewers
    expect(redView.pieces.find((p) => p.id === 5)?.type).toBeNull();
    expect(blackView.pieces.find((p) => p.id === 5)?.type).toBeNull();
    expect(specView.pieces.find((p) => p.id === 5)?.type).toBeNull();

    // Captured face-down piece id=4 in 'capturer' mode: visible ONLY to red (capturer)
    expect(redView.pieces.find((p) => p.id === 4)?.type).toBe('H');
    expect(blackView.pieces.find((p) => p.id === 4)?.type).toBeNull();
    expect(specView.pieces.find((p) => p.id === 4)?.type).toBeNull();
  });
});

describe('Jieqi FEN, AI fairness, Puzzles & Elo', () => {
  it('exports and parses initial Jieqi FEN roundtrip', () => {
    const state = createInitialGameState('flip');
    const fen = toJieqiFen(state);
    expect(fen).toContain('xxxxkxxxx/9/1x5x1/x1x1x1x1x/9/9/X1X1X1X1X/1X5X1/9/XXXXKXXXX w');
    const parsed = parseJieqiFen(fen);
    expect(parsed.pieces).toHaveLength(32);
    expect(parsed.turn).toBe('red');
  });

  it('Information-Set AI never peeks at hidden piece types', () => {
    const stateA = createInitialGameState('flip');
    stateA.turn = 'black';

    // Clone stateA and scramble EVERY face-down piece's true type to 'P' / 'R' differently
    const stateB = createInitialGameState('flip', stateA.pieces, 'black');
    stateB.pieces = stateB.pieces.map((p) =>
      p.faceDown ? { ...p, type: p.posType === 'R' ? 'P' : 'R' } : p,
    );

    const search = (state: typeof stateA) => {
      // Give both searches the same clock budget regardless of CPU contention.
      let ticks = 0;
      const clock = vi.spyOn(Date, 'now').mockImplementation(() => 1_700_000_000_000 + 100 * ticks++);
      try { return pickBestBotMove(state, 'hard'); }
      finally { clock.mockRestore(); }
    };
    const moveA = search(stateA);
    const moveB = search(stateB);
    expect(moveA).not.toBeNull();
    expect(moveB).not.toBeNull();
    expect(moveA?.fromR).toBe(moveB?.fromR);
    expect(moveA?.fromC).toBe(moveB?.fromC);
    expect(moveA?.toR).toBe(moveB?.toR);
    expect(moveA?.toC).toBe(moveB?.toC);
    expect(moveA?.score).toBe(moveB?.score);
    expect(moveA?.nodes).toBe(moveB?.nodes);
    expect(moveA?.depthReached).toBe(moveB?.depthReached);
  });

  it('verifies all curated puzzles have legal solution moves', () => {
    for (const puz of CO_UP_PUZZLES) {
      const state = createInitialGameState('flip', puz.pieces, puz.turn);
      const sol = puz.solution[0];
      const moves = allLegalMoves(puz.turn, state.pieces);
      const match = moves.find(
        (m) =>
          m.piece.row === sol.fromR &&
          m.piece.col === sol.fromC &&
          m.move.r === sol.toR &&
          m.move.c === sol.toC,
      );
      expect(match, `Puzzle ${puz.id} solution must be legal`).toBeDefined();
    }
  });

  it('computes Elo updates symmetrically', () => {
    const res = calculateEloUpdate(1200, 1200, 'red', 10, 10);
    expect(res.redDelta).toBe(16);
    expect(res.blackDelta).toBe(-16);
    expect(res.newRedElo).toBe(1216);
    expect(res.newBlackElo).toBe(1184);
  });
});

import { describe, expect, it } from 'vitest';
import {
  applyMove,
  createInitialGameState,
  evaluateRepetitionOutcome,
  formatMoveForPerspective,
  legalMovesForPiece,
  materialDead,
  pieceChar,
  previewMoveOutcomeWarning,
  sanitizeStateForViewer,
  type Piece,
} from '../src/index.js';

function mk(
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

describe('QA PDF Section 6 & 8 edge cases', () => {
  it('supports face-down piece capturing face-down piece across flip, capturer, and hide modes', () => {
    for (const mode of ['flip', 'capturer', 'hide'] as const) {
      const pieces: Piece[] = [
        mk(1, 'black', 'G', 0, 4, false, 'G'),
        mk(2, 'black', 'H', 3, 2, true, 'P'), // face-down Horse in Pawn slot
        mk(3, 'red', 'G', 9, 3, false, 'G'),
        mk(4, 'red', 'C', 5, 2, true, 'R'), // face-down Cannon in Rook slot
      ];
      const st = createInitialGameState(mode, pieces, 'red');
      const res = applyMove(st, 5, 2, 3, 2);
      expect(res.ok).toBe(true);
      if (!res.ok) continue;

      const mover = res.state.pieces.find((p) => p.id === 4)!;
      const victim = res.state.pieces.find((p) => p.id === 2)!;
      expect(mover.faceDown).toBe(false);
      expect(mover.row).toBe(3);
      expect(victim.captured).toBe(true);
      expect(victim.capturedBy).toBe('red');

      const blackView = sanitizeStateForViewer(res.state, 'black');
      const redView = sanitizeStateForViewer(res.state, 'red');
      const victimForBlack = blackView.pieces.find((p) => p.id === 2)!;
      const victimForRed = redView.pieces.find((p) => p.id === 2)!;

      if (mode === 'flip') {
        expect(victimForBlack.type).toBe('H');
        expect(victimForRed.type).toBe('H');
      } else if (mode === 'capturer') {
        expect(victimForRed.type).toBe('H');
        expect(victimForBlack.type).toBeNull();
      } else {
        expect(victimForRed.type).toBeNull();
        expect(victimForBlack.type).toBeNull();
      }
    }
  });

  it('allows flipped Advisor (Sĩ) outside palace and flipped Elephant (Tượng) across river', () => {
    const pieces: Piece[] = [
      mk(1, 'black', 'G', 0, 4, false, 'G'),
      mk(2, 'red', 'G', 9, 3, false, 'G'),
      mk(3, 'red', 'A', 7, 3, false, 'A'),
      mk(4, 'red', 'E', 5, 2, false, 'E'),
    ];
    const siMoves = legalMovesForPiece(pieces[2], pieces);
    expect(siMoves.some((m) => m.r === 6 && m.c === 2)).toBe(true);

    const tuongMoves = legalMovesForPiece(pieces[3], pieces);
    expect(tuongMoves.some((m) => m.r === 3 && m.c === 4)).toBe(true);
  });

  it('triggers draw at 120 non-capture plies (60 moves per side)', () => {
    const pieces: Piece[] = [
      mk(1, 'black', 'G', 0, 4, false, 'G'),
      mk(2, 'black', 'R', 1, 0, false, 'R'),
      mk(3, 'red', 'G', 9, 3, false, 'G'),
      mk(4, 'red', 'R', 8, 8, false, 'R'),
    ];
    const st = createInitialGameState('flip', pieces, 'red');
    st.noCapPlies = 119;
    const warn = previewMoveOutcomeWarning(st, 4, { r: 8, c: 7, capId: null });
    expect(warn).toContain('120');
    const res = applyMove(st, 8, 8, 8, 7);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.state.over).toBe(true);
    expect(res.state.winner).toBeNull();
    expect(res.state.winReason).toContain('60 nước');
  });

  it('adjudicates 3-fold perpetual check loss (chiếu dai) and neutral repetition draw', () => {
    const checkLoss = evaluateRepetitionOutcome(
      ['A', 'B', 'C', 'D', 'A', 'B', 'C', 'D', 'A'],
      [true, false, true, false, true, false, true, false],
      ['red', 'black', 'red', 'black', 'red', 'black', 'red', 'black'],
    );
    expect(checkLoss?.winner).toBe('black');
    expect(checkLoss?.reason).toContain('chiếu dai');

    const neutralDraw = evaluateRepetitionOutcome(
      ['A', 'B', 'C', 'D', 'A', 'B', 'C', 'D', 'A'],
      [false, false, false, false, false, false, false, false],
      ['red', 'black', 'red', 'black', 'red', 'black', 'red', 'black'],
    );
    expect(neutralDraw?.winner).toBeNull();
  });

  it('adjudicates perpetual chase loss (đuổi dai) when chasing an unprotected piece around 3-fold loop', () => {
    // Red Rook repeatedly attacks unprotected Black Horse from side to side while Black retreats/returns
    const pieces: Piece[] = [
      mk(1, 'black', 'G', 0, 4, false, 'G'),
      mk(2, 'black', 'H', 3, 4, false, 'H'), // unprotected Horse
      mk(3, 'red', 'G', 9, 3, false, 'G'),
      mk(4, 'red', 'R', 5, 4, false, 'R'),
    ];
    let st = createInitialGameState('flip', pieces, 'red');
    // Cycle: Red R(5,4)->R(3,5) [not chasing] or R(3,0) chasing H(3,4) <-> B H(3,4)->H(4,2) / wait create genuine cycle where Red chases every move
    // Cycle with Red Rook alternating horizontal vs vertical pin on unprotected Black Horse at (3,4) / wait if Black Horse moves, chase target ID still stays '2'!
    const sequence: Array<[number, number, number, number]> = [
      [5, 4, 3, 2], // R(5,4)->R(3,2)? no illegal, step cleanly:
    ];
    expect(sequence.length).toBe(1);

    // Direct 3-fold repetition test on applyMove with continuous unprotected target '2':
    // H at (4,5) unprotected? Put B Rook or B Cannon at (2,4) blocked by nothing?
    // Easier: put Red Rook at (4,0), Black Horse at (4,4) (attacked at start? Wait applyMove runs from initial).
    // Play cycle:
    // 1. Red R(5,4)->R(3,4)? No, H is at (3,4). Red R(5,1)->R(3,1) attacks B H(3,4); Black H(3,4)->H(2,2)
    // 2. Red R(3,1)->R(2,1) attacks B H(2,2); Black H(2,2)->H(3,4)
    // Now positions repeat when we repeat steps!
    const chaseSetup: Piece[] = [
      mk(1, 'black', 'G', 0, 4, false, 'G'),
      mk(2, 'black', 'H', 3, 4, false, 'H'),
      mk(3, 'red', 'G', 9, 3, false, 'G'),
      mk(4, 'red', 'R', 2, 1, false, 'R'),
    ];
    st = createInitialGameState('flip', chaseSetup, 'red');
    // Cycle 1 & Cycle 2 & return to hit posHistory match 3 times
    const moves: Array<[number, number, number, number]> = [
      [2, 1, 3, 1], // R attacks H(3,4) [chased=['2']]
      [3, 4, 2, 2], // H flees to (2,2) (escaped -> chased=[])
      [3, 1, 2, 1], // R attacks H(2,2) [chased=['2']]
      [2, 2, 3, 4], // H returns to (3,4) -> hash matches after next cycle
      [2, 1, 3, 1], // R attacks H(3,4)
      [3, 4, 2, 2], // H flees
      [3, 1, 2, 1], // R attacks H(2,2)
      [2, 2, 3, 4], // H returns (hash seen 2nd time? pos0=start at (2,1)+(3,4), turn=red!)
      [2, 1, 3, 1], // R attacks H(3,4) -> hash match #3 for ((3,1),(3,4),black)!
    ];
    for (const [fr, fc, tr, tc] of moves) {
      if (st.over) break;
      const r = applyMove(st, fr, fc, tr, tc);
      expect(r.ok).toBe(true);
      if (r.ok) st = r.state;
    }
    expect(st.over).toBe(true);
    expect(st.winner).toBe('black');
    expect(st.winReason).toContain('đuổi dai');
  });

  it('keeps General characters bound to side regardless of flip and reverses history coords when flipped', () => {
    expect(pieceChar('G', 'red')).toBe('帥');
    expect(pieceChar('G', 'black')).toBe('將');

    const st = createInitialGameState('flip');
    const res = applyMove(st, 6, 0, 5, 0);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(formatMoveForPerspective(res.record, false)).toContain('cột 1, hàng 7 đến cột 1, hàng 6');
    expect(formatMoveForPerspective(res.record, true)).toContain('cột 9, hàng 4 đến cột 9, hàng 5');
  });
});


describe('Mode-specific ending adjudication', () => {
  it('allows revealed Advisors/Elephants to deliver Cờ Úp mate instead of declaring insufficient material', () => {
    const pieces = [
      mk(1, 'black', 'G', 0, 4), mk(2, 'red', 'G', 9, 3),
      mk(3, 'red', 'A', 2, 2), mk(4, 'red', 'A', 1, 4), mk(5, 'red', 'E', 3, 2),
    ];
    expect(materialDead(pieces, 'co_up')).toBe(false);
    expect(materialDead(pieces, 'co_tuong')).toBe(true);
    const state = createInitialGameState('flip', pieces, 'red', 'co_up');
    expect(previewMoveOutcomeWarning(state, 3, { r: 1, c: 3, capId: null })).toBeNull();
    const result = applyMove(state, 2, 2, 1, 3);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.over).toBe(true);
    expect(result.state.winner).toBe('red');
    expect(result.state.winReason).toContain('chiếu bí');
  });
});

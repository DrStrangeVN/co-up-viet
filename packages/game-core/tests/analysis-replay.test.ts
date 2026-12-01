import { describe, expect, it } from 'vitest';
import {
  analyzeGamePublic,
  applyMove,
  buildPublicReplaySnapshots,
  createInitialGameState,
  type GameState,
  type MatchReplayPayload,
} from '../src/index.js';

describe('game-core public replay and post-game analysis', () => {
  it('buildPublicReplaySnapshots hides unflipped piece types until exact flip ply and over state', () => {
    const initial = createInitialGameState('capturer', undefined, 'red', 'co_up');
    const hiddenPiece = initial.pieces.find((p) => p.side === 'red' && p.row === 9 && p.col === 1)!;
    const unflippedBlack = initial.pieces.find((p) => p.side === 'black' && p.row === 0 && p.col === 1)!;

    const afterRed = applyMove(initial, 9, 1, 7, 2);
    expect(afterRed.ok).toBe(true);
    if (!afterRed.ok) return;

    const afterBlack = applyMove(afterRed.state, 3, 0, 4, 0);
    expect(afterBlack.ok).toBe(true);
    if (!afterBlack.ok) return;

    const replay: MatchReplayPayload = {
      version: 1,
      matchId: 'match-replay-anti-cheat',
      gameMode: 'co_up',
      revealMode: 'capturer',
      initialTurn: 'red',
      initialPieces: initial.pieces.map((p) => ({
        id: p.id,
        side: p.side,
        row: p.row,
        col: p.col,
        posType: p.posType,
        faceDown: p.faceDown,
        type: p.faceDown ? null : p.type,
      })),
      moves: [
        {
          ply: 1,
          side: 'red',
          fromR: 9,
          fromC: 1,
          toR: 7,
          toC: 2,
          wasDown: true,
          revealedType: afterRed.state.log[0].revealedType,
          capturedId: null,
          capturedWasDown: false,
          capturedType: null,
          notation: afterRed.state.log[0].text,
        },
        {
          ply: 2,
          side: 'black',
          fromR: 3,
          fromC: 0,
          toR: 4,
          toC: 0,
          wasDown: true,
          revealedType: afterBlack.state.log[1].revealedType,
          capturedId: null,
          capturedWasDown: false,
          capturedType: null,
          notation: afterBlack.state.log[1].text,
        },
      ],
      finalPieces: afterBlack.state.pieces.map((p) => ({ id: p.id, type: p.type! })),
      winner: 'red',
      winReason: 'Đen xin thua — Đỏ thắng.',
    };

    const snapshots = buildPublicReplaySnapshots(replay);
    expect(snapshots).toHaveLength(3);

    // Ply 0: red piece at (9,1) and black piece at (0,1) remain strictly redacted
    expect(snapshots[0].pieces.find((p) => p.id === hiddenPiece.id)?.type).toBeNull();
    expect(snapshots[0].pieces.find((p) => p.id === unflippedBlack.id)?.type).toBeNull();
    expect(snapshots[0].over).toBe(false);

    // Ply 1: red moved piece flips and reveals; black unflipped piece still redacted
    const flippedRedAtPly1 = snapshots[1].pieces.find((p) => p.id === hiddenPiece.id)!;
    expect(flippedRedAtPly1.faceDown).toBe(false);
    expect(flippedRedAtPly1.type).toBe(afterRed.state.log[0].revealedType);
    expect(snapshots[1].pieces.find((p) => p.id === unflippedBlack.id)?.type).toBeNull();
    expect(snapshots[1].over).toBe(false);

    // Ply 2 (final): game over reveals all pieces
    expect(snapshots[2].over).toBe(true);
    expect(snapshots[2].pieces.find((p) => p.id === unflippedBlack.id)?.type).toBe(unflippedBlack.type);
  });

  it('analyzeGamePublic never leaks unflipped types and separates flip luck from tactical delta', () => {
    const initial = createInitialGameState('flip', undefined, 'red', 'co_up');
    // Force two opposite flips from the exact same opening square (9,0 -> 8,0)
    const makeOneMoveTimeline = (revealed: 'R' | 'P'): [GameState, GameState] => {
      const s0: GameState = {
        ...initial,
        pieces: initial.pieces.map((p) => ({ ...p })),
      };
      const mover = s0.pieces.find((p) => p.side === 'red' && p.row === 6 && p.col === 0)!;
      mover.type = revealed;
      const res = applyMove(s0, 6, 0, 5, 0);
      if (!res.ok) throw new Error(res.error);
      return [s0, res.state];
    };

    const timelineRook = makeOneMoveTimeline('R');
    const timelinePawn = makeOneMoveTimeline('P');

    const redactedRook = timelineRook.map((st) => ({
      ...st,
      pieces: st.pieces.map((p) => (p.faceDown ? { ...p, type: null } : p)),
    }));

    const reportFull = analyzeGamePublic(timelineRook, 'red');
    const reportRedacted = analyzeGamePublic(redactedRook, 'red');
    const reportPawn = analyzeGamePublic(timelinePawn, 'red');

    // Full vs redacted states yield identical public-info evalSeries (no peeking at unflipped faces)
    expect(reportFull.evalSeries).toEqual(reportRedacted.evalSeries);

    // Same pre-reveal move -> identical tacticalDelta; Rook vs Pawn reveal drives flipDelta
    expect(reportFull.plies[0].tacticalDelta).toBe(reportPawn.plies[0].tacticalDelta);
    expect(reportFull.plies[0].flipDelta).toBeGreaterThan(reportPawn.plies[0].flipDelta);
    expect(reportFull.plies[0].classification).toBe('flip_luck');
  });
});

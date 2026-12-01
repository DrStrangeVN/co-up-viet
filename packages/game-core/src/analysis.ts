import { evaluatePublicAdvantage } from './ai.js';
import { inCheck, otherSide, pieceTypeName } from './rules.js';
import type {
  GameAnalysisReport,
  GameMode,
  GameState,
  MatchReplayPayload,
  MoveRecord,
  Piece,
  PlyAnalysisItem,
  PlyClassification,
  SanitizedGameState,
  Side,
} from './types.js';

function cloneSanitizedPieces(pieces: readonly Piece[]): Piece[] {
  return pieces.map((p) => ({
    ...p,
    type: p.faceDown ? null : p.type,
  }));
}

function redactStateForPublicEval(state: GameState | SanitizedGameState): GameState {
  return {
    ...state,
    over: false,
    pieces: cloneSanitizedPieces(state.pieces),
  };
}

/**
 * Reconstructs strictly time-accurate public snapshots `[ply0..plyN]` from a server replay.
 * Face-down pieces NEVER expose their hidden type before the ply they flip (and unflipped pieces
 * reveal `finalPieces` ONLY on the final `over: true` snapshot).
 */
export function buildPublicReplaySnapshots(replay: MatchReplayPayload): SanitizedGameState[] {
  const gameMode: GameMode = replay.gameMode === 'co_tuong' ? 'co_tuong' : 'co_up';
  let currentPieces: Piece[] = replay.initialPieces.map((p) => ({
    id: p.id,
    side: p.side,
    type: p.faceDown ? null : (p.type ?? p.posType),
    posType: p.posType,
    faceDown: p.faceDown,
    row: p.row,
    col: p.col,
    captured: false,
    capturedBy: null,
    capSeq: 0,
  }));

  const snapshots: SanitizedGameState[] = [];
  const log: MoveRecord[] = [];
  const plyChecks: boolean[] = [];
  const plyMovers: Side[] = [];
  let capCounter = 0;
  let noCapPlies = 0;

  const makeInitialTerminal = replay.moves.length === 0 && (replay.winner !== null || Boolean(replay.winReason));
  if (makeInitialTerminal && replay.finalPieces?.length) {
    const finalMap = new Map(replay.finalPieces.map((f) => [f.id, f.type]));
    currentPieces = currentPieces.map((p) => ({
      ...p,
      type: finalMap.get(p.id) ?? p.type,
    }));
  }

  snapshots.push({
    viewer: 'spectator',
    pieces: cloneSanitizedPieces(currentPieces),
    turn: replay.initialTurn,
    revealMode: replay.revealMode,
    gameMode,
    over: makeInitialTerminal,
    winner: makeInitialTerminal ? replay.winner : null,
    winReason: makeInitialTerminal ? replay.winReason : '',
    log: [],
    capCounter: 0,
    lastMove: null,
    lastFlipId: null,
    noCapPlies: 0,
    posHistory: [],
    plyChecks: [],
    plyMovers: [],
  });

  const finalMap = new Map((replay.finalPieces ?? []).map((f) => [f.id, f.type]));

  replay.moves.forEach((m, index) => {
    const isLast = index === replay.moves.length - 1;
    let nextPieces = currentPieces.map((p) => ({ ...p }));
    const mover = nextPieces.find((p) => !p.captured && p.row === m.fromR && p.col === m.fromC);
    const captured =
      m.capturedId !== null
        ? nextPieces.find((p) => p.id === m.capturedId)
        : nextPieces.find((p) => !p.captured && p.row === m.toR && p.col === m.toC && p.id !== mover?.id);

    if (captured) {
      capCounter += 1;
      captured.captured = true;
      captured.capturedBy = m.side;
      captured.capSeq = capCounter;
      if (m.capturedWasDown) {
        captured.type = replay.revealMode === 'flip' && m.capturedType ? m.capturedType : null;
      } else if (m.capturedType) {
        captured.type = m.capturedType;
      }
      noCapPlies = 0;
    } else {
      noCapPlies += 1;
    }

    let lastFlipId: number | null = null;
    if (mover) {
      mover.row = m.toR;
      mover.col = m.toC;
      if (m.wasDown) {
        mover.faceDown = false;
        mover.type = m.revealedType ?? mover.type;
        lastFlipId = mover.id;
      }
    }

    const opp = otherSide(m.side);
    const checkAfter = inCheck(opp, nextPieces, gameMode);
    plyChecks.push(checkAfter);
    plyMovers.push(m.side);

    const record: MoveRecord = {
      ply: m.ply,
      side: m.side,
      fromR: m.fromR,
      fromC: m.fromC,
      toR: m.toR,
      toC: m.toC,
      moverPosType: mover?.posType ?? 'P',
      moverWasFaceDown: m.wasDown,
      revealedType: m.revealedType,
      capturedPieceId: captured?.id ?? m.capturedId,
      capturedType:
        m.capturedWasDown && replay.revealMode !== 'flip' && !isLast ? null : m.capturedType,
      capturedWasFaceDown: m.capturedWasDown,
      isCheck: checkAfter,
      text: m.notation,
    };
    log.push(record);

    let snapshotPieces = cloneSanitizedPieces(nextPieces);
    if (isLast && finalMap.size > 0) {
      snapshotPieces = nextPieces.map((p) => ({
        ...p,
        type: p.type ?? finalMap.get(p.id) ?? null,
      }));
    }

    snapshots.push({
      viewer: 'spectator',
      pieces: snapshotPieces,
      turn: opp,
      revealMode: replay.revealMode,
      gameMode,
      over: isLast,
      winner: isLast ? replay.winner : null,
      winReason: isLast ? replay.winReason : '',
      log: log.map((entry) => ({ ...entry })),
      capCounter,
      lastMove: { fr: m.fromR, fc: m.fromC, tr: m.toR, tc: m.toC },
      lastFlipId,
      noCapPlies,
      posHistory: [],
      plyChecks: [...plyChecks],
      plyMovers: [...plyMovers],
    });

    currentPieces = nextPieces;
  });

  return snapshots;
}

function classifyPlyDelta(
  tacticalDelta: number,
  flipDelta: number,
  wasFlip: boolean,
  revealedType: MoveRecord['revealedType'],
  moverSide: Side,
): { classification: PlyClassification; note: string } {
  const revealedLabel = revealedType ? pieceTypeName(revealedType, moverSide) : null;
  if (wasFlip && Math.abs(flipDelta) >= 80 && tacticalDelta > -70) {
    return {
      classification: 'flip_luck',
      note:
        flipDelta > 0
          ? `Lật ${revealedLabel ?? 'quân mạnh'} (+${Math.round(flipDelta)} cp biến động).`
          : `Lật ${revealedLabel ?? 'quân nhẹ'} (${Math.round(flipDelta)} cp biến động).`,
    };
  }
  if (tacticalDelta <= -240) {
    return {
      classification: 'blunder',
      note: `Sai lầm lớn (${Math.round(tacticalDelta)} cp theo thế cờ công khai).`,
    };
  }
  if (tacticalDelta <= -110) {
    return {
      classification: 'mistake',
      note: `Sai lầm chiến thuật (${Math.round(tacticalDelta)} cp).`,
    };
  }
  if (tacticalDelta <= -45) {
    return {
      classification: 'inaccuracy',
      note: `Chưa tối ưu (${Math.round(tacticalDelta)} cp).`,
    };
  }
  if (tacticalDelta >= 60) {
    return {
      classification: 'best',
      note: revealedLabel
        ? `Lật ${revealedLabel} đúng nhịp (+${Math.round(tacticalDelta)} cp).`
        : `Tạo ưu thế rõ (+${Math.round(tacticalDelta)} cp).`,
    };
  }
  return {
    classification: 'good',
    note: revealedLabel ? `Lật ${revealedLabel}, thế cân bằng.` : 'Nước đi chắc chắn.',
  };
}

function computeSideAccuracy(plies: PlyAnalysisItem[], side: Side): number {
  const own = plies.filter((p) => p.side === side);
  if (own.length === 0) return 100;
  const avgLoss = own.reduce((acc, p) => acc + Math.max(0, -p.tacticalDelta), 0) / own.length;
  return Math.max(12, Math.min(99, Math.round(100 - avgLoss * 0.18)));
}

/**
 * Evaluates a completed (or ongoing) game snapshot timeline strictly from public board state,
 * separating tactical play quality (`tacticalDelta`) from face-down flip variance (`flipDelta`).
 */
export function analyzeGamePublic(
  states: ReadonlyArray<GameState | SanitizedGameState>,
  perspective: Side = 'red',
): GameAnalysisReport {
  const first = states[0];
  const gameMode: GameMode = first?.gameMode === 'co_tuong' ? 'co_tuong' : 'co_up';
  const counts: GameAnalysisReport['counts'] = {
    red: { good: 0, inaccuracy: 0, mistake: 0, blunder: 0, flipLuck: 0 },
    black: { good: 0, inaccuracy: 0, mistake: 0, blunder: 0, flipLuck: 0 },
  };

  if (states.length === 0) {
    return {
      gameMode,
      perspective,
      totalPlies: 0,
      redAccuracy: 100,
      blackAccuracy: 100,
      counts,
      plies: [],
      evalSeries: [0],
    };
  }

  const evalSeries: number[] = [evaluatePublicAdvantage(redactStateForPublicEval(states[0])).scoreCp];
  const plies: PlyAnalysisItem[] = [];

  for (let i = 0; i < states.length - 1; i++) {
    const prevPublic = redactStateForPublicEval(states[i]);
    const nextRaw = states[i + 1];
    const nextPublic = redactStateForPublicEval(nextRaw);
    const moveRec = nextRaw.log[nextRaw.log.length - 1];
    const moverSide: Side = moveRec?.side ?? prevPublic.turn;
    const sign = moverSide === 'red' ? 1 : -1;

    const evalBefore = evalSeries[i];
    const evalAfter = evaluatePublicAdvantage(nextPublic).scoreCp;
    evalSeries.push(evalAfter);

    const wasFlip = Boolean(moveRec?.moverWasFaceDown) && gameMode === 'co_up';
    let tacticalDelta = (evalAfter - evalBefore) * sign;
    let flipDelta = 0;

    if (wasFlip && nextRaw.lastMove) {
      const { tr, tc } = nextRaw.lastMove;
      const preRevealPieces = nextPublic.pieces.map((p) =>
        !p.captured && p.row === tr && p.col === tc
          ? { ...p, faceDown: true, type: null }
          : p,
      );
      const preRevealState: GameState = {
        ...nextPublic,
        pieces: preRevealPieces,
        lastFlipId: null,
      };
      const evalPreReveal = evaluatePublicAdvantage(preRevealState).scoreCp;
      tacticalDelta = (evalPreReveal - evalBefore) * sign;
      flipDelta = (evalAfter - evalPreReveal) * sign;
    }

    const { classification, note } = classifyPlyDelta(
      tacticalDelta,
      flipDelta,
      wasFlip,
      moveRec?.revealedType ?? null,
      moverSide,
    );

    if (classification === 'flip_luck') counts[moverSide].flipLuck += 1;
    else if (classification === 'blunder') counts[moverSide].blunder += 1;
    else if (classification === 'mistake') counts[moverSide].mistake += 1;
    else if (classification === 'inaccuracy') counts[moverSide].inaccuracy += 1;
    else counts[moverSide].good += 1;

    plies.push({
      ply: moveRec?.ply ?? i + 1,
      side: moverSide,
      notation: moveRec?.text ?? `Nước ${i + 1}`,
      evalBefore,
      evalAfter,
      delta: Math.round((evalAfter - evalBefore) * sign),
      tacticalDelta: Math.round(tacticalDelta),
      flipDelta: Math.round(flipDelta),
      classification,
      wasFlip,
      revealedType: moveRec?.revealedType ?? null,
      note,
    });
  }

  return {
    gameMode,
    perspective,
    totalPlies: plies.length,
    redAccuracy: computeSideAccuracy(plies, 'red'),
    blackAccuracy: computeSideAccuracy(plies, 'black'),
    counts,
    plies,
    evalSeries,
  };
}

import {
  allLegalMoves,
  analyzeGamePublic,
  pickBestBotMove,
  type BotLevel,
  type BotPickResult,
  type GameAnalysisReport,
  type GameState,
  type SanitizedGameState,
  type Side,
} from '@co-up/game-core';

type WorkerRequest =
  | {
      kind?: 'pick';
      id: number;
      state: GameState;
      level: BotLevel;
    }
  | {
      kind: 'analyze';
      id: number;
      states: ReadonlyArray<GameState | SanitizedGameState>;
      perspective: Side;
    };

type WorkerResponse =
  | {
      kind: 'pick';
      id: number;
      result: BotPickResult | null;
    }
  | {
      kind: 'analyze';
      id: number;
      analysis: GameAnalysisReport;
    };

function safePick(state: GameState, level: BotLevel): BotPickResult | null {
  try {
    const pick = pickBestBotMove(state, level);
    if (pick) return pick;
  } catch {
    // Fall through to first legal move below
  }
  const legal = allLegalMoves(state.turn, state.pieces, state.gameMode ?? 'co_up');
  if (legal.length === 0) return null;
  const first = legal[0];
  return {
    fromR: first.piece.row,
    fromC: first.piece.col,
    toR: first.move.r,
    toC: first.move.c,
    score: 0,
    depthReached: 1,
    nodes: 1,
  };
}

self.onmessage = (ev: MessageEvent<WorkerRequest>) => {
  const data = ev.data;
  if (data.kind === 'analyze') {
    const analysis = analyzeGamePublic(data.states, data.perspective);
    const resp: WorkerResponse = { kind: 'analyze', id: data.id, analysis };
    self.postMessage(resp);
    return;
  }
  const result = safePick(data.state, data.level);
  const resp: WorkerResponse = { kind: 'pick', id: data.id, result };
  self.postMessage(resp);
};

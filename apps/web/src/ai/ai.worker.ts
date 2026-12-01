import { allLegalMoves, pickBestBotMove, type BotLevel, type BotPickResult, type GameState } from '@co-up/game-core';

interface AiRequest {
  id: number;
  state: GameState;
  level: BotLevel;
}

interface AiResponse {
  id: number;
  result: BotPickResult | null;
}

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

self.onmessage = (ev: MessageEvent<AiRequest>) => {
  const { id, state, level } = ev.data;
  const result = safePick(state, level);
  const resp: AiResponse = { id, result };
  self.postMessage(resp);
};

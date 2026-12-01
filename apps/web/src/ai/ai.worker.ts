import { pickBestBotMove, type BotLevel, type BotPickResult, type GameState } from '@co-up/game-core';

interface AiRequest {
  id: number;
  state: GameState;
  level: BotLevel;
}

interface AiResponse {
  id: number;
  result: BotPickResult | null;
}

self.onmessage = (ev: MessageEvent<AiRequest>) => {
  const { id, state, level } = ev.data;
  const result = pickBestBotMove(state, level);
  const resp: AiResponse = { id, result };
  self.postMessage(resp);
};

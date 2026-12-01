import { pickBestBotMove } from '@co-up/game-core';
self.onmessage = (ev) => {
    const { id, state, level } = ev.data;
    const result = pickBestBotMove(state, level);
    const resp = { id, result };
    self.postMessage(resp);
};

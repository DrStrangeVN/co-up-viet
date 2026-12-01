import { pickBestBotMove, type BotLevel, type BotPickResult, type GameState } from '@co-up/game-core';

let worker: Worker | null = null;
let reqId = 1;
const pending = new Map<number, (res: BotPickResult | null) => void>();

function ensureWorker(): Worker | null {
  if (worker) return worker;
  if (typeof Worker === 'undefined') return null;
  try {
    worker = new Worker(new URL('./ai.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (ev: MessageEvent<{ id: number; result: BotPickResult | null }>) => {
      const cb = pending.get(ev.data.id);
      if (cb) {
        pending.delete(ev.data.id);
        cb(ev.data.result);
      }
    };
    worker.onerror = () => {
      for (const cb of pending.values()) cb(null);
      pending.clear();
      worker = null;
    };
    return worker;
  } catch {
    return null;
  }
}

export function computeBotMoveAsync(
  state: GameState,
  level: BotLevel,
): Promise<BotPickResult | null> {
  const w = ensureWorker();
  if (!w) {
    return new Promise((resolve) => {
      setTimeout(() => resolve(pickBestBotMove(state, level)), 40);
    });
  }

  return new Promise((resolve) => {
    const id = reqId++;
    pending.set(id, resolve);
    w.postMessage({ id, state, level });
  });
}

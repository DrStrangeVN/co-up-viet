import { pickBestBotMove } from '@co-up/game-core';
let worker = null;
let reqId = 1;
const pending = new Map();
function ensureWorker() {
    if (worker)
        return worker;
    if (typeof Worker === 'undefined')
        return null;
    try {
        worker = new Worker(new URL('./ai.worker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = (ev) => {
            const cb = pending.get(ev.data.id);
            if (cb) {
                pending.delete(ev.data.id);
                cb(ev.data.result);
            }
        };
        worker.onerror = () => {
            for (const cb of pending.values())
                cb(null);
            pending.clear();
            worker = null;
        };
        return worker;
    }
    catch {
        return null;
    }
}
export function computeBotMoveAsync(state, level) {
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

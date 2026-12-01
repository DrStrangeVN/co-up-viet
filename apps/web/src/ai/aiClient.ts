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
import AiWorker from './ai.worker?worker&inline';

type PendingPick = {
  kind: 'pick';
  resolve: (res: BotPickResult | null) => void;
  state: GameState;
  level: BotLevel;
  timer: ReturnType<typeof setTimeout>;
};

type PendingAnalyze = {
  kind: 'analyze';
  resolve: (res: GameAnalysisReport) => void;
  states: ReadonlyArray<GameState | SanitizedGameState>;
  perspective: Side;
  timer: ReturnType<typeof setTimeout>;
};

type PendingRequest = PendingPick | PendingAnalyze;

const AI_TIMEOUT_MS = 6000;
const ANALYSIS_TIMEOUT_MS = 8000;

let worker: Worker | null = null;
let workerBroken = false;
let reqId = 1;
const pending = new Map<number, PendingRequest>();

export function safePickBestBotMove(state: GameState, level: BotLevel): BotPickResult | null {
  try {
    const pick = pickBestBotMove(state, level);
    if (pick) return pick;
  } catch {
    // Fall back to deterministic legal move so Bot never stalls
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

function failOverPendingToMainThread(): void {
  if (worker) {
    try {
      worker.terminate();
    } catch {
      // ignore
    }
    worker = null;
  }
  workerBroken = true;
  const entries = Array.from(pending.entries());
  pending.clear();
  for (const [, req] of entries) {
    clearTimeout(req.timer);
    if (req.kind === 'analyze') {
      setTimeout(() => req.resolve(analyzeGamePublic(req.states, req.perspective)), 16);
    } else {
      setTimeout(() => req.resolve(safePickBestBotMove(req.state, req.level)), 16);
    }
  }
}

function ensureWorker(): Worker | null {
  if (workerBroken || typeof Worker === 'undefined') return null;
  if (worker) return worker;
  try {
    worker = new AiWorker();
    worker.onmessage = (
      ev: MessageEvent<{
        kind?: 'pick' | 'analyze';
        id: number;
        result?: BotPickResult | null;
        analysis?: GameAnalysisReport;
      }>,
    ) => {
      const req = pending.get(ev.data.id);
      if (!req) return;
      pending.delete(ev.data.id);
      clearTimeout(req.timer);
      if (req.kind === 'analyze') {
        req.resolve(ev.data.analysis ?? analyzeGamePublic(req.states, req.perspective));
      } else {
        req.resolve(ev.data.result ?? safePickBestBotMove(req.state, req.level));
      }
    };
    worker.onerror = () => {
      failOverPendingToMainThread();
    };
    worker.onmessageerror = () => {
      failOverPendingToMainThread();
    };
    return worker;
  } catch {
    workerBroken = true;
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
      setTimeout(() => resolve(safePickBestBotMove(state, level)), 40);
    });
  }

  return new Promise((resolve) => {
    const id = reqId++;
    const timer = setTimeout(() => {
      const stale = pending.get(id);
      if (!stale || stale.kind !== 'pick') return;
      pending.delete(id);
      resolve(safePickBestBotMove(stale.state, stale.level));
    }, AI_TIMEOUT_MS);

    pending.set(id, { kind: 'pick', resolve, state, level, timer });
    try {
      w.postMessage({ kind: 'pick', id, state, level });
    } catch {
      pending.delete(id);
      clearTimeout(timer);
      failOverPendingToMainThread();
      setTimeout(() => resolve(safePickBestBotMove(state, level)), 16);
    }
  });
}

export function analyzeGameAsync(
  states: ReadonlyArray<GameState | SanitizedGameState>,
  perspective: Side = 'red',
): Promise<GameAnalysisReport> {
  const w = ensureWorker();
  if (!w) {
    return new Promise((resolve) => {
      setTimeout(() => resolve(analyzeGamePublic(states, perspective)), 16);
    });
  }

  return new Promise((resolve) => {
    const id = reqId++;
    const timer = setTimeout(() => {
      const stale = pending.get(id);
      if (!stale || stale.kind !== 'analyze') return;
      pending.delete(id);
      resolve(analyzeGamePublic(stale.states, stale.perspective));
    }, ANALYSIS_TIMEOUT_MS);

    pending.set(id, { kind: 'analyze', resolve, states, perspective, timer });
    try {
      w.postMessage({ kind: 'analyze', id, states, perspective });
    } catch {
      pending.delete(id);
      clearTimeout(timer);
      failOverPendingToMainThread();
      setTimeout(() => resolve(analyzeGamePublic(states, perspective)), 16);
    }
  });
}

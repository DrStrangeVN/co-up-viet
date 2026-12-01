import { detectRankChange, type RankChangeResult } from './ranks.js';
import type { GameMode, Side } from './types.js';

export const INITIAL_ELO = 1200;
export const ELO_FLOOR = 100;
export const PLACEMENT_GAMES_REQUIRED = 10;
export const NORMAL_GAMES_FOR_RANKED = 3;

export const MATCHMAKE_BASE_RANGE = 100;
export const MATCHMAKE_PLACEMENT_RANGE = 200;
export const MATCHMAKE_STEP_RANGE = 50;
export const MATCHMAKE_STEP_INTERVAL_MS = 30_000;
export const MATCHMAKE_MAX_WINDOW = 300;
export const MATCHMAKE_HARD_CAP = 400;
export const MATCHMAKE_BOT_SUGGEST_MS = 180_000;

export interface EloSideCalculation {
  oldElo: number;
  newElo: number;
  delta: number;
  kFactor: 40 | 32 | 24 | 16;
  expected: number;
  rankChange: RankChangeResult;
}

export interface EloResult {
  oldRedElo: number;
  oldBlackElo: number;
  newRedElo: number;
  newBlackElo: number;
  redDelta: number;
  blackDelta: number;
  redK: 40 | 32 | 24 | 16;
  blackK: 40 | 32 | 24 | 16;
  redRankChange: RankChangeResult;
  blackRankChange: RankChangeResult;
}

/**
 * Dynamic K-factor per Cờ Úp Việt Elo specification:
 * - Placement (first 10 ranked games of that mode): K = 40
 * - Elo < 1600: K = 32
 * - Elo 1600–1999: K = 24
 * - Elo >= 2000: K = 16
 */
export function getEloKFactor(elo: number, rankedGamesPlayed: number): 40 | 32 | 24 | 16 {
  if (rankedGamesPlayed < PLACEMENT_GAMES_REQUIRED) return 40;
  if (elo < 1600) return 32;
  if (elo < 2000) return 24;
  return 16;
}

export function calculateExpectedScore(myElo: number, oppElo: number): number {
  return 1 / (1 + Math.pow(10, (oppElo - myElo) / 400));
}

export function calculateEloDelta(
  myElo: number,
  oppElo: number,
  actualScore: 0 | 0.5 | 1,
  rankedGamesPlayed = PLACEMENT_GAMES_REQUIRED,
): EloSideCalculation {
  const kFactor = getEloKFactor(myElo, rankedGamesPlayed);
  const expected = calculateExpectedScore(myElo, oppElo);
  const rawDelta = Math.round(kFactor * (actualScore - expected));
  const newElo = Math.max(ELO_FLOOR, Math.round(myElo + rawDelta));
  const delta = newElo - myElo === 0 ? 0 : newElo - myElo;
  return {
    oldElo: myElo,
    newElo,
    delta,
    kFactor,
    expected,
    rankChange: detectRankChange(myElo, newElo),
  };
}

export function calculateEloUpdate(
  redElo: number,
  blackElo: number,
  winner: Side | null,
  redRankedGames = PLACEMENT_GAMES_REQUIRED,
  blackRankedGames = PLACEMENT_GAMES_REQUIRED,
): EloResult {
  const redScore: 0 | 0.5 | 1 = winner === 'red' ? 1 : winner === null ? 0.5 : 0;
  const blackScore: 0 | 0.5 | 1 = winner === 'black' ? 1 : winner === null ? 0.5 : 0;

  const red = calculateEloDelta(redElo, blackElo, redScore, redRankedGames);
  const black = calculateEloDelta(blackElo, redElo, blackScore, blackRankedGames);

  return {
    oldRedElo: redElo,
    oldBlackElo: blackElo,
    newRedElo: red.newElo,
    newBlackElo: black.newElo,
    redDelta: red.delta,
    blackDelta: black.delta,
    redK: red.kFactor,
    blackK: black.kFactor,
    redRankChange: red.rankChange,
    blackRankChange: black.rankChange,
  };
}

/**
 * Allowed Elo search radius:
 * - Starts at +-100 (or +-200 during 10 placement games)
 * - Expands +50 every 30s waited, capped at +-300 (never exceeds hard cap +-400)
 */
export function computeMatchmakeRange(waitedMs: number, isPlacement = false): number {
  const safeWait = Number.isFinite(waitedMs) ? Math.max(0, waitedMs) : 0;
  const base = isPlacement ? MATCHMAKE_PLACEMENT_RANGE : MATCHMAKE_BASE_RANGE;
  const steps = Math.floor(safeWait / MATCHMAKE_STEP_INTERVAL_MS);
  return Math.min(MATCHMAKE_MAX_WINDOW, base + steps * MATCHMAKE_STEP_RANGE);
}

export interface MatchmakeCandidate {
  elo: number;
  waitedMs: number;
  rankedGames: number;
  gameMode: GameMode;
}

/**
 * Checks whether two queued players can be paired:
 * - Strictly same gameMode
 * - Absolute Elo diff never exceeds +-400 hard cap
 * - Within both players' current tolerated radius (max +-300)
 */
export function canMatchPlayers(a: MatchmakeCandidate, b: MatchmakeCandidate): boolean {
  if (a.gameMode !== b.gameMode) return false;
  const diff = Math.abs(a.elo - b.elo);
  if (diff > MATCHMAKE_HARD_CAP) return false;
  const rangeA = computeMatchmakeRange(a.waitedMs, a.rankedGames < PLACEMENT_GAMES_REQUIRED);
  const rangeB = computeMatchmakeRange(b.waitedMs, b.rankedGames < PLACEMENT_GAMES_REQUIRED);
  return diff <= rangeA && diff <= rangeB;
}

export function isRankedUnlocked(normalGamesPlayed: number): boolean {
  return normalGamesPlayed >= NORMAL_GAMES_FOR_RANKED;
}

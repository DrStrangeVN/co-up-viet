import { describe, expect, it } from 'vitest';
import {
  MATCHMAKE_HARD_CAP,
  PLACEMENT_GAMES_REQUIRED,
  RANK_TIERS,
  allLegalMoves,
  calculateEloUpdate,
  canMatchPlayers,
  computeMatchmakeRange,
  createInitialGameState,
  detectRankChange,
  getEloKFactor,
  getRankTier,
  isRankedUnlocked,
  applyMove,
} from '../src/index.js';

describe('Unified 9-Tier Rank Scale', () => {
  it('defines 9 distinct tiers from Tân Binh (<1000) to Kỳ Thánh (>=2400) with zero Kỳ Vương', () => {
    expect(RANK_TIERS).toHaveLength(9);
    const forbidden = RANK_TIERS.filter(
      (t) => t.id.includes('vuong') || t.name.toLowerCase().includes('kỳ vương'),
    );
    expect(forbidden).toHaveLength(0);

    expect(getRankTier(850).tier.name).toBe('Tân Binh');
    expect(getRankTier(1000).tier.name).toBe('Kỳ Đồng');
    expect(getRankTier(1200).tier.name).toBe('Kỳ Sĩ');
    expect(getRankTier(1400).tier.name).toBe('Kỳ Thủ');
    expect(getRankTier(1600).tier.name).toBe('Kiện Tướng');
    expect(getRankTier(1800).tier.name).toBe('Đại Kiện Tướng');
    expect(getRankTier(2000).tier.name).toBe('Cao Thủ');
    expect(getRankTier(2200).tier.name).toBe('Đại Sư');
    expect(getRankTier(2400).tier.name).toBe('Kỳ Thánh');
    expect(getRankTier(2600).progressPct).toBe(100);
  });

  it('detects promotions and demotions accurately', () => {
    const up = detectRankChange(1390, 1412);
    expect(up.direction).toBe('promoted');
    expect(up.oldTier.name).toBe('Kỳ Sĩ');
    expect(up.newTier.name).toBe('Kỳ Thủ');

    const down = detectRankChange(1605, 1585);
    expect(down.direction).toBe('demoted');
    expect(down.oldTier.name).toBe('Kiện Tướng');
    expect(down.newTier.name).toBe('Kỳ Thủ');
  });
});

describe('Dynamic K-Factor & Spec Elo Formula', () => {
  it('selects dynamic K-factor (40 placement, 32 <1600, 24 <2000, 16 >=2000)', () => {
    expect(getEloKFactor(1200, 0)).toBe(40);
    expect(getEloKFactor(1850, 9)).toBe(40);
    expect(getEloKFactor(1200, PLACEMENT_GAMES_REQUIRED)).toBe(32);
    expect(getEloKFactor(1599, 25)).toBe(32);
    expect(getEloKFactor(1600, 25)).toBe(24);
    expect(getEloKFactor(1999, 40)).toBe(24);
    expect(getEloKFactor(2000, 50)).toBe(16);
    expect(getEloKFactor(2450, 100)).toBe(16);
  });

  it('matches all 6 reference table rows at K=32 (1200 vs 1200/1300/1400/1100/1000/800)', () => {
    // 1. Diff 0: Win +16 / Draw 0 / Loss -16
    expect(calculateEloUpdate(1200, 1200, 'red', 10, 10).redDelta).toBe(16);
    expect(calculateEloUpdate(1200, 1200, null, 10, 10).redDelta).toBe(0);
    expect(calculateEloUpdate(1200, 1200, 'black', 10, 10).redDelta).toBe(-16);

    // 2. Opp +100 (1200 vs 1300): Win +20 / Draw +4 / Loss -12
    expect(calculateEloUpdate(1200, 1300, 'red', 10, 10).redDelta).toBe(20);
    expect(calculateEloUpdate(1200, 1300, null, 10, 10).redDelta).toBe(4);
    expect(calculateEloUpdate(1200, 1300, 'black', 10, 10).redDelta).toBe(-12);

    // 3. Opp +200 (1200 vs 1400): Win +24 / Draw +8 / Loss -8
    expect(calculateEloUpdate(1200, 1400, 'red', 10, 10).redDelta).toBe(24);
    expect(calculateEloUpdate(1200, 1400, null, 10, 10).redDelta).toBe(8);
    expect(calculateEloUpdate(1200, 1400, 'black', 10, 10).redDelta).toBe(-8);

    // 4. Opp -100 (1200 vs 1100): Win +12 / Draw -4 / Loss -20
    expect(calculateEloUpdate(1200, 1100, 'red', 10, 10).redDelta).toBe(12);
    expect(calculateEloUpdate(1200, 1100, null, 10, 10).redDelta).toBe(-4);
    expect(calculateEloUpdate(1200, 1100, 'black', 10, 10).redDelta).toBe(-20);

    // 5. Opp -200 (1200 vs 1000): Win +8 / Draw -8 / Loss -24
    expect(calculateEloUpdate(1200, 1000, 'red', 10, 10).redDelta).toBe(8);
    expect(calculateEloUpdate(1200, 1000, null, 10, 10).redDelta).toBe(-8);
    expect(calculateEloUpdate(1200, 1000, 'black', 10, 10).redDelta).toBe(-24);

    // 6. Opp -400 (1200 vs 800): Win +3 / Draw -13 / Loss -29 (and reversed perspective 800 vs 1200 -> +29 / +13 / -3)
    expect(calculateEloUpdate(800, 1200, 'red', 10, 10).redDelta).toBe(29);
    expect(calculateEloUpdate(800, 1200, null, 10, 10).redDelta).toBe(13);
    expect(calculateEloUpdate(800, 1200, 'black', 10, 10).redDelta).toBe(-3);
  });

  it('gives K=40 asymmetric updates during placement games vs veteran player', () => {
    const res = calculateEloUpdate(1200, 1200, 'red', 2, 25);
    expect(res.redK).toBe(40);
    expect(res.blackK).toBe(32);
    expect(res.redDelta).toBe(20);
    expect(res.blackDelta).toBe(-16);
  });
});

describe('Fair Matchmaking Windows & Gate', () => {
  it('widens from +-100 (or +-200 placement) by +50 per 30s up to +-300 and enforces +-400 hard cap', () => {
    expect(computeMatchmakeRange(0, false)).toBe(100);
    expect(computeMatchmakeRange(30_000, false)).toBe(150);
    expect(computeMatchmakeRange(60_000, false)).toBe(200);
    expect(computeMatchmakeRange(120_000, false)).toBe(300);
    expect(computeMatchmakeRange(240_000, false)).toBe(300);
    expect(computeMatchmakeRange(0, true)).toBe(200);
    expect(computeMatchmakeRange(60_000, true)).toBe(300);

    expect(
      canMatchPlayers(
        { elo: 1200, waitedMs: 180_000, rankedGames: 20, gameMode: 'co_up' },
        { elo: 1650, waitedMs: 180_000, rankedGames: 20, gameMode: 'co_up' },
      ),
    ).toBe(false);
    expect(MATCHMAKE_HARD_CAP).toBe(400);

    // Strictly isolates co_up from co_tuong
    expect(
      canMatchPlayers(
        { elo: 1200, waitedMs: 0, rankedGames: 15, gameMode: 'co_up' },
        { elo: 1200, waitedMs: 0, rankedGames: 15, gameMode: 'co_tuong' },
      ),
    ).toBe(false);
  });

  it('requires 3 normal games before unlocking Ranked', () => {
    expect(isRankedUnlocked(0)).toBe(false);
    expect(isRankedUnlocked(2)).toBe(false);
    expect(isRankedUnlocked(3)).toBe(true);
  });
});

describe('Standard Cờ Tướng (Open Xiangqi) Mode', () => {
  it('starts all 32 pieces face-up and restricts Advisor to palace and Elephant behind river', () => {
    const state = createInitialGameState('flip', undefined, 'red', 'co_tuong');
    expect(state.gameMode).toBe('co_tuong');
    expect(state.pieces.every((p) => !p.faceDown && p.type === p.posType)).toBe(true);

    // Red Advisor at (9,3) -> only (8,4) in palace
    const redAdvisor = state.pieces.find((p) => p.side === 'red' && p.type === 'A' && p.col === 3)!;
    // Clear center & palace exits first, move Advisor to (7,3) -> in co_tuong cannot step to (6,2) outside palace
    redAdvisor.row = 7;
    redAdvisor.col = 3;
    const redPawn3 = state.pieces.find((p) => p.side === 'red' && p.row === 6 && p.col === 2)!;
    redPawn3.captured = true;

    const moves = allLegalMoves('red', state.pieces, 'co_tuong')
      .filter((m) => m.piece.id === redAdvisor.id)
      .map((m) => `${m.move.r},${m.move.c}`);
    expect(moves).not.toContain('6,2');
    expect(moves).not.toContain('6,4');
    expect(moves).toContain('8,4');

    // Red Elephant at row 5 cannot cross river to row 3
    const redElephant = state.pieces.find((p) => p.side === 'red' && p.type === 'E' && p.col === 2)!;
    redElephant.row = 5;
    redElephant.col = 4;
    const elephantMoves = allLegalMoves('red', state.pieces, 'co_tuong')
      .filter((m) => m.piece.id === redElephant.id)
      .map((m) => m.move.r);
    expect(elephantMoves.every((r) => r >= 5)).toBe(true);

    // applyMove preserves co_tuong mode
    const after = applyMove(state, 9, 1, 7, 2);
    expect(after.ok).toBe(true);
    if (after.ok) expect(after.state.gameMode).toBe('co_tuong');
  });
});

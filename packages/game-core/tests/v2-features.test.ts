import { describe, expect, it } from 'vitest';
import {
  CHEST_COST_COINS,
  DAILY_STREAK_REWARDS,
  DEFAULT_EQUIPPED,
  DEFAULT_OWNED,
  RANK_TIERS,
  SHOP_CATALOG,
  createInitialGameState,
  evaluatePublicAdvantage,
  getRankTier,
  rollMysteryChestReward,
} from '../src/index.js';

describe('Vietnamese Rank Tiers', () => {
  it('maps Elo ratings across all 7 Vietnamese tiers with bounded progress', () => {
    expect(RANK_TIERS).toHaveLength(7);
    expect(getRankTier(950).id).toBe('tap-su');
    expect(getRankTier(1200).id).toBe('ky-si');
    expect(getRankTier(1200).progressPct).toBe(50);
    expect(getRankTier(1400).id).toBe('ky-thu');
    expect(getRankTier(1650).id).toBe('ky-su');
    expect(getRankTier(1850).id).toBe('dai-su');
    expect(getRankTier(2000).id).toBe('ky-vuong');
    expect(getRankTier(2300).id).toBe('ky-thanh');
    expect(getRankTier(2300).progressPct).toBe(100);
  });
});

describe('Economy & Rewards Vault', () => {
  it('provides valid catalog items and defaults', () => {
    for (const id of DEFAULT_OWNED) {
      expect(SHOP_CATALOG.some((item) => item.id === id)).toBe(true);
    }
    expect(SHOP_CATALOG.some((item) => item.id === DEFAULT_EQUIPPED.boardSkin)).toBe(true);
    expect(SHOP_CATALOG.some((item) => item.id === DEFAULT_EQUIPPED.pieceSkin)).toBe(true);
    expect(DAILY_STREAK_REWARDS).toHaveLength(7);
    expect(CHEST_COST_COINS).toBe(200);
  });

  it('rolls mystery chest rewards across cosmetic, gems, and coins branches', () => {
    const cosmeticDrop = rollMysteryChestReward(DEFAULT_OWNED, () => 0.1);
    expect(cosmeticDrop.kind).toBe('cosmetic');
    expect(cosmeticDrop.item).not.toBeNull();
    expect(DEFAULT_OWNED.includes(cosmeticDrop.item!.id)).toBe(false);

    const gemDrop = rollMysteryChestReward(DEFAULT_OWNED, () => 0.5);
    expect(gemDrop.kind).toBe('gems');
    expect(gemDrop.gemsDelta).toBeGreaterThanOrEqual(6);

    const coinDrop = rollMysteryChestReward(DEFAULT_OWNED, () => 0.9);
    expect(coinDrop.kind).toBe('coins');
    expect(coinDrop.coinsDelta).toBeGreaterThanOrEqual(160);
  });
});

describe('Public Advantage Eval Bar', () => {
  it('never leaks concealed face-down piece identities', () => {
    const stateA = createInitialGameState('flip');
    const stateB = createInitialGameState('flip', stateA.pieces, 'red');
    stateB.pieces = stateB.pieces.map((p) =>
      p.faceDown ? { ...p, type: p.side === 'red' ? 'R' : 'P' } : p,
    );

    const evalA = evaluatePublicAdvantage(stateA);
    const evalB = evaluatePublicAdvantage(stateB);
    expect(evalA.scoreCp).toBe(evalB.scoreCp);
    expect(evalA.redWinPct).toBe(evalB.redWinPct);
    expect(evalA.redWinPct).toBeGreaterThanOrEqual(45);
    expect(evalA.redWinPct).toBeLessThanOrEqual(55);
  });
});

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
  it('maps Elo ratings across all 9 Vietnamese tiers with bounded progress', () => {
    expect(RANK_TIERS).toHaveLength(9);
    expect(getRankTier(950).tier.id).toBe('tan-binh');
    expect(getRankTier(1050).tier.id).toBe('ky-dong');
    expect(getRankTier(1200).tier.id).toBe('ky-si');
    expect(getRankTier(1300).progressPct).toBe(50);
    expect(getRankTier(1400).tier.id).toBe('ky-thu');
    expect(getRankTier(1650).tier.id).toBe('kien-tuong');
    expect(getRankTier(1850).tier.id).toBe('dai-kien-tuong');
    expect(getRankTier(2050).tier.id).toBe('cao-thu');
    expect(getRankTier(2250).tier.id).toBe('dai-su');
    expect(getRankTier(2450).tier.id).toBe('ky-thanh');
    expect(getRankTier(2450).progressPct).toBe(100);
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

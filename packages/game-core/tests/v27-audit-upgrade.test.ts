import { describe, expect, it } from 'vitest';
import {
  BOT_LEVEL_LABELS,
  BOT_LEVEL_ORDER,
  CHEST_COST_COINS,
  CHEST_DROP_RATES,
  CO_UP_PUZZLES,
  DAILY_QUEST_TEMPLATES,
  DAILY_STREAK_REWARDS,
  DEFAULT_OWNED,
  MATCH_REWARD_COINS,
  PRO_COMPARISON_ROWS,
  PRO_PLANS,
  RANK_TIERS,
  SHOP_CATALOG,
  WEEKLY_GOAL_TEMPLATES,
  calculatePuzzleReward,
  applyMove,
  createInitialGameState,
  normalizeSolvedPuzzles,
  rollMysteryChestReward,
} from '../src/index.js';

describe('v2.7.0 Audit Upgrade — Positioning, Puzzles, Economy, Monetization & Naming', () => {
  it('separates Bot difficulty labels from the 9 unified Player Rank tiers with zero forbidden strings', () => {
    const rankNames = new Set(RANK_TIERS.map((t) => t.name.toLowerCase()));
    expect(RANK_TIERS[0].name).toBe('Tân Binh');
    expect(RANK_TIERS[0].nextElo).toBe(1000);
    expect(RANK_TIERS[RANK_TIERS.length - 1].name).toBe('Kỳ Thánh');
    expect(RANK_TIERS[RANK_TIERS.length - 1].minElo).toBe(2400);

    for (const lvl of BOT_LEVEL_ORDER) {
      const label = BOT_LEVEL_LABELS[lvl];
      expect(label).toMatch(/^Bot Cấp [1-6]/);
      for (const rName of rankNames) {
        expect(label.toLowerCase()).not.toContain(rName);
      }
    }

    const allStrings = JSON.stringify({
      RANK_TIERS,
      BOT_LEVEL_LABELS,
      SHOP_CATALOG,
      PRO_PLANS,
      PRO_COMPARISON_ROWS,
      DAILY_QUEST_TEMPLATES,
      WEEKLY_GOAL_TEMPLATES,
      CO_UP_PUZZLES,
    });
    expect(allStrings.toLowerCase()).not.toContain('kỳ vương');
    expect(allStrings.toLowerCase()).not.toContain('ky-vuong');
    expect(allStrings).not.toContain('PRD');
    expect(allStrings).not.toContain('đàu tiên');
    expect(DAILY_QUEST_TEMPLATES.some((q) => q.title === 'Chiến thắng đầu tiên')).toBe(true);
  });

  it('uses strictly 1-based Vietnamese coordinates in all 24 puzzles with tiered hints and normalized counters', () => {
    const zeroBasedPair = /\(\s*[0-9]\s*,\s*[0-9]\s*\)/;
    for (const puz of CO_UP_PUZZLES) {
      expect(puz.strategicHint.trim().length).toBeGreaterThan(15);
      expect(puz.hint.trim().length).toBeGreaterThan(15);
      expect(puz.description).not.toMatch(zeroBasedPair);
      expect(puz.strategicHint).not.toMatch(zeroBasedPair);
      expect(puz.hint).not.toMatch(zeroBasedPair);
      expect(puz.hint).not.toContain('?');

      // Every player move in solution must be legal and its exact 1-based coords must match hint text
      let st = createInitialGameState('flip', puz.pieces, puz.turn, 'co_up');
      puz.solution.forEach((step, idx) => {
        const res = applyMove(st, step.fromR, step.fromC, step.toR, step.toC);
        expect(res.ok, `${puz.id} step ${idx} must be legal`).toBe(true);
        if (res.ok) st = res.state;
        if (idx % 2 === 0) {
          expect(puz.hint, `${puz.id} hint from`).toContain(`cột ${step.fromC + 1}, hàng ${step.fromR + 1}`);
          expect(puz.hint, `${puz.id} hint to`).toContain(`cột ${step.toC + 1}, hàng ${step.toR + 1}`);
        }
      });
      if (puz.goalType === 'mate') {
        expect(st.over, `${puz.id} must end in mate`).toBe(true);
      }
    }

    // Reproduces the 11/24 vs 6 solved counter mismatch from stale/duplicate IDs
    const dirtyIds = [
      CO_UP_PUZZLES[0].id,
      CO_UP_PUZZLES[1].id,
      CO_UP_PUZZLES[2].id,
      CO_UP_PUZZLES[3].id,
      CO_UP_PUZZLES[4].id,
      CO_UP_PUZZLES[5].id,
      CO_UP_PUZZLES[0].id, // duplicate
      'legacy-deleted-puzzle-1',
      'legacy-deleted-puzzle-2',
      'legacy-deleted-puzzle-3',
      'legacy-deleted-puzzle-4',
    ];
    expect(dirtyIds).toHaveLength(11);
    const cleaned = normalizeSolvedPuzzles(dirtyIds);
    expect(cleaned).toHaveLength(6);

    // Tiered hint penalties: 100% -> 80% -> 50%
    expect(calculatePuzzleReward(40, 0)).toBe(40);
    expect(calculatePuzzleReward(40, 1)).toBe(32);
    expect(calculatePuzzleReward(40, 2)).toBe(20);
    expect(calculatePuzzleReward(100, 1)).toBe(80);
    expect(calculatePuzzleReward(100, 2)).toBe(50);
  });

  it('fixes Pro self-cannibalization, enforces single-currency Shop pricing, and publishes 100% transparent chest odds', () => {
    const monthly = PRO_PLANS.find((p) => p.id === 'pro-monthly')!;
    const yearly = PRO_PLANS.find((p) => p.id === 'pro-yearly')!;
    const adFree = PRO_PLANS.find((p) => p.id === 'ad-free')!;

    expect(adFree.priceVnd).toBeGreaterThanOrEqual(monthly.priceVnd * 3);
    expect(yearly.priceVnd).toBeLessThan(monthly.priceVnd * 12);
    for (const plan of PRO_PLANS) {
      expect(plan.perks.join(' ')).not.toContain('12:00');
      expect(plan.badge.toLowerCase()).toContain('xem trước 0đ');
    }

    for (const item of SHOP_CATALOG) {
      expect(item.tierLabel ?? '').not.toMatch(/\d\s*đ|VND|PRD/i);
      expect(item.description).not.toMatch(/\d\s*đ|VND|PRD/i);
      expect('priceVnd' in item).toBe(false);
    }

    const totalPct = CHEST_DROP_RATES.reduce((sum, r) => sum + r.chancePct, 0);
    expect(totalPct).toBe(100);
    expect(CHEST_COST_COINS).toBe(200);

    // Boundary tests matching published 30% / 35% / 35% thresholds
    expect(rollMysteryChestReward(DEFAULT_OWNED, () => 0.29).kind).toBe('cosmetic');
    expect(rollMysteryChestReward(DEFAULT_OWNED, () => 0.31).kind).toBe('gems');
    expect(rollMysteryChestReward(DEFAULT_OWNED, () => 0.64).kind).toBe('gems');
    expect(rollMysteryChestReward(DEFAULT_OWNED, () => 0.66).kind).toBe('coins');

    // When all shop items are owned, rolls cleanly fall back to gems/coins without crashing
    const allIds = SHOP_CATALOG.map((i) => i.id);
    expect(rollMysteryChestReward(allIds, () => 0.1).kind).toBe('gems');
    expect(rollMysteryChestReward(allIds, () => 0.9).kind).toBe('coins');

    // Economy sanity: daily quests cannot instantly buy a mid-tier Epic skin in 1 day
    const dailyQuestCoins = DAILY_QUEST_TEMPLATES.reduce((s, q) => s + q.rewardCoins, 0);
    const weeklyStreakCoins = DAILY_STREAK_REWARDS.reduce((s, d) => s + d.coins, 0);
    expect(dailyQuestCoins).toBeLessThanOrEqual(200);
    expect(weeklyStreakCoins).toBeLessThanOrEqual(800);
    expect(MATCH_REWARD_COINS.win).toBeLessThanOrEqual(60);
    expect(WEEKLY_GOAL_TEMPLATES).toHaveLength(3);

    // Truthful Pro comparison: does not falsely claim free analysis is restricted or that web ads are live
    const analysisRow = PRO_COMPARISON_ROWS.find((r) => r.feature.includes('Phân tích'));
    expect(analysisRow).toBeDefined();
    expect(analysisRow?.free).toBe('Đầy đủ');
    expect(analysisRow?.pro).toBe('Đầy đủ');

    const adRow = PRO_COMPARISON_ROWS.find((r) => r.feature.includes('Quảng cáo'));
    expect(adRow).toBeDefined();
    expect(adRow?.free.toLowerCase()).not.toContain('có hiển thị');
    expect(adRow?.free.toLowerCase()).toContain('chưa bật');
  });
});

export interface RankTier {
  id: 'tap-su' | 'ky-si' | 'ky-thu' | 'ky-su' | 'dai-su' | 'ky-vuong' | 'ky-thanh';
  name: string;
  badge: string;
  color: string;
  accent: string;
  minElo: number;
  nextElo: number | null;
}

export interface PlayerRankProgress extends RankTier {
  elo: number;
  progressPct: number;
  pointsToNext: number;
}

export const RANK_TIERS: RankTier[] = [
  { id: 'tap-su', name: 'Tập Sự', badge: '卒', color: '#7b6c58', accent: '#b8a890', minElo: 0, nextElo: 1100 },
  { id: 'ky-si', name: 'Kỳ Sĩ', badge: '仕', color: '#3b7a57', accent: '#7bc49a', minElo: 1100, nextElo: 1300 },
  { id: 'ky-thu', name: 'Kỳ Thủ', badge: '馬', color: '#2b6cb0', accent: '#7bb5f0', minElo: 1300, nextElo: 1500 },
  { id: 'ky-su', name: 'Kỳ Sư', badge: '炮', color: '#7b3fa0', accent: '#c08ae6', minElo: 1500, nextElo: 1700 },
  { id: 'dai-su', name: 'Đại Sư', badge: '車', color: '#b84b24', accent: '#f08a65', minElo: 1700, nextElo: 1900 },
  { id: 'ky-vuong', name: 'Kỳ Vương', badge: '將', color: '#b8860b', accent: '#f7cf54', minElo: 1900, nextElo: 2100 },
  { id: 'ky-thanh', name: 'Kỳ Thánh', badge: '帥', color: '#9e1c1c', accent: '#ffd700', minElo: 2100, nextElo: null },
];

export function getRankTier(elo: number): PlayerRankProgress {
  const safeElo = Number.isFinite(elo) ? Math.max(400, Math.round(elo)) : 1200;
  let tier = RANK_TIERS[0];
  for (let i = RANK_TIERS.length - 1; i >= 0; i--) {
    if (safeElo >= RANK_TIERS[i].minElo) {
      tier = RANK_TIERS[i];
      break;
    }
  }
  if (tier.nextElo === null) {
    return { ...tier, elo: safeElo, progressPct: 100, pointsToNext: 0 };
  }
  const span = Math.max(1, tier.nextElo - tier.minElo);
  const progressPct = Math.min(100, Math.max(0, Math.round(((safeElo - tier.minElo) / span) * 100)));
  const pointsToNext = Math.max(0, tier.nextElo - safeElo);
  return { ...tier, elo: safeElo, progressPct, pointsToNext };
}

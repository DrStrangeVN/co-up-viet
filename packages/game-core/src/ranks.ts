import type { RankEmblemMaterial, RankTierId } from './types.js';

export interface RankTier {
  id: RankTierId;
  index: number;
  name: string;
  badge: string;
  emblemLabel: string;
  material: RankEmblemMaterial;
  meaning: string;
  color: string;
  accent: string;
  minElo: number;
  nextElo: number | null;
}

export const RANK_TIERS: RankTier[] = [
  {
    id: 'tan-binh',
    index: 0,
    name: 'Tân Binh',
    badge: '卒',
    emblemLabel: 'Khắc gỗ / Đồng thô',
    material: 'wood-bronze',
    meaning: 'Mới tập chơi, đang làm quen luật',
    color: '#7a624b',
    accent: '#b09172',
    minElo: 0,
    nextElo: 1000,
  },
  {
    id: 'ky-dong',
    index: 1,
    name: 'Kỳ Đồng',
    badge: '兵',
    emblemLabel: 'Đồng',
    material: 'bronze',
    meaning: 'Nắm cơ bản, chơi được ván hoàn chỉnh',
    color: '#9c5a2d',
    accent: '#d48b55',
    minElo: 1000,
    nextElo: 1200,
  },
  {
    id: 'ky-si',
    index: 2,
    name: 'Kỳ Sĩ',
    badge: '士',
    emblemLabel: 'Bạc',
    material: 'silver',
    meaning: 'Mức trung bình (điểm khởi đầu 1200)',
    color: '#5f6f82',
    accent: '#9fb0c4',
    minElo: 1200,
    nextElo: 1400,
  },
  {
    id: 'ky-thu',
    index: 3,
    name: 'Kỳ Thủ',
    badge: '馬',
    emblemLabel: 'Vàng',
    material: 'gold',
    meaning: 'Hiểu chiến thuật, đánh có tính toán',
    color: '#b78114',
    accent: '#ecc347',
    minElo: 1400,
    nextElo: 1600,
  },
  {
    id: 'kien-tuong',
    index: 4,
    name: 'Kiện Tướng',
    badge: '車',
    emblemLabel: 'Bạch kim',
    material: 'platinum',
    meaning: 'Chơi bài bản, ít sai lầm sơ đẳng',
    color: '#2d7d7d',
    accent: '#63c6c6',
    minElo: 1600,
    nextElo: 1800,
  },
  {
    id: 'dai-kien-tuong',
    index: 5,
    name: 'Đại Kiện Tướng',
    badge: '砲',
    emblemLabel: 'Kim cương',
    material: 'diamond',
    meaning: 'Đọc cờ sâu, khai cuộc – trung cuộc chắc',
    color: '#2563eb',
    accent: '#6ea8ff',
    minElo: 1800,
    nextElo: 2000,
  },
  {
    id: 'cao-thu',
    index: 6,
    name: 'Cao Thủ',
    badge: '象',
    emblemLabel: 'Kim cương đỏ',
    material: 'crimson-diamond',
    meaning: 'Top cao thủ thường trực server',
    color: '#c2273c',
    accent: '#f06277',
    minElo: 2000,
    nextElo: 2200,
  },
  {
    id: 'dai-su',
    index: 7,
    name: 'Đại Sư',
    badge: '帥',
    emblemLabel: 'Vương miện vàng',
    material: 'gold-crown',
    meaning: 'Đẳng cấp bán chuyên / chuyên nghiệp',
    color: '#b87409',
    accent: '#ffd15c',
    minElo: 2200,
    nextElo: 2400,
  },
  {
    id: 'ky-thanh',
    index: 8,
    name: 'Kỳ Thánh',
    badge: '龍',
    emblemLabel: 'Vương miện rồng',
    material: 'dragon-crown',
    meaning: 'Đỉnh cao tuyệt đối, chỉ 1–3% đứng đầu',
    color: '#8f1622',
    accent: '#ff707d',
    minElo: 2400,
    nextElo: null,
  },
];

export interface PlayerRankProgress {
  tier: RankTier;
  progressPct: number;
  eloToNext: number | null;
}

export interface RankChangeResult {
  oldTier: RankTier;
  newTier: RankTier;
  direction: 'promoted' | 'demoted' | 'same';
}

export function getRankTier(elo: number): PlayerRankProgress {
  const safeElo = Number.isFinite(elo) ? Math.max(0, Math.round(elo)) : 1200;
  let tier = RANK_TIERS[0];
  for (let i = RANK_TIERS.length - 1; i >= 0; i--) {
    if (safeElo >= RANK_TIERS[i].minElo) {
      tier = RANK_TIERS[i];
      break;
    }
  }
  if (tier.nextElo === null) {
    return { tier, progressPct: 100, eloToNext: null };
  }
  const span = Math.max(1, tier.nextElo - tier.minElo);
  const progressPct = Math.max(0, Math.min(100, Math.round(((safeElo - tier.minElo) / span) * 100)));
  const eloToNext = Math.max(0, tier.nextElo - safeElo);
  return { tier, progressPct, eloToNext };
}

export function detectRankChange(oldElo: number, newElo: number): RankChangeResult {
  const oldTier = getRankTier(oldElo).tier;
  const newTier = getRankTier(newElo).tier;
  let direction: RankChangeResult['direction'] = 'same';
  if (newTier.index > oldTier.index) direction = 'promoted';
  else if (newTier.index < oldTier.index) direction = 'demoted';
  return { oldTier, newTier, direction };
}

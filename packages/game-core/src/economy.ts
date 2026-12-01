export type BoardSkinId = 'classic-wood' | 'zen-bamboo' | 'jade-marble' | 'royal-lacquer';
export type PieceSkinId = 'ivory-classic' | 'jade-carved' | 'rosewood-gold' | 'obsidian-gold';
export type AvatarFrameId = 'none' | 'bronze-ring' | 'gold-dragon' | 'jade-lotus' | 'ky-thanh-aura';
export type CaptureEffectId = 'classic-ring' | 'gold-sparks' | 'crimson-wave' | 'plum-blossom';

export type CosmeticSlot = 'boardSkin' | 'pieceSkin' | 'avatarFrame' | 'captureEffect';
export type Rarity = 'Phổ thông' | 'Hiếm' | 'Sử thi' | 'Truyền thuyết';

export interface ShopItem {
  id: string;
  slot: CosmeticSlot;
  name: string;
  description: string;
  currency: 'coins' | 'gems';
  price: number;
  rarity: Rarity;
  swatches: [string, string, string];
}

export interface EquippedCosmetics {
  boardSkin: BoardSkinId;
  pieceSkin: PieceSkinId;
  avatarFrame: AvatarFrameId;
  captureEffect: CaptureEffectId;
}

export interface QuestProgressItem {
  id: string;
  title: string;
  description: string;
  target: number;
  progress: number;
  rewardCoins: number;
  rewardGems: number;
  claimed: boolean;
}

export interface WalletState {
  playerId: string;
  coins: number;
  gems: number;
  checkinStreak: number;
  lastCheckinDay: string | null;
  checkedInToday: boolean;
  owned: string[];
  equipped: EquippedCosmetics;
  quests: QuestProgressItem[];
}

export interface ChestReward {
  kind: 'coins' | 'gems' | 'cosmetic';
  coinsDelta: number;
  gemsDelta: number;
  item: ShopItem | null;
  label: string;
}

export const CHEST_COST_COINS = 200;

export const DEFAULT_EQUIPPED: EquippedCosmetics = {
  boardSkin: 'classic-wood',
  pieceSkin: 'ivory-classic',
  avatarFrame: 'none',
  captureEffect: 'classic-ring',
};

export const DEFAULT_OWNED: string[] = [
  'classic-wood',
  'ivory-classic',
  'none',
  'classic-ring',
];

export const SHOP_CATALOG: ShopItem[] = [
  // Board Skins
  {
    id: 'classic-wood',
    slot: 'boardSkin',
    name: 'Gỗ Hương Cổ Điển',
    description: 'Mặt bàn gỗ hương ấm áp chuẩn bản mẫu sơn mài Việt Nam.',
    currency: 'coins',
    price: 0,
    rarity: 'Phổ thông',
    swatches: ['#eccf95', '#7c4a1e', '#5f3a0e'],
  },
  {
    id: 'zen-bamboo',
    slot: 'boardSkin',
    name: 'Trúc Lâm Thiền Đạo',
    description: 'Mặt bàn tre sáng thanh tịnh phong cách Ziga tối giản.',
    currency: 'coins',
    price: 350,
    rarity: 'Hiếm',
    swatches: ['#e8dec0', '#5b6b4c', '#3c4932'],
  },
  {
    id: 'jade-marble',
    slot: 'boardSkin',
    name: 'Ngọc Bích Vân Mây',
    description: 'Đá ngọc bích xanh ngọc dịu mắt khi đấu dài lâu.',
    currency: 'coins',
    price: 650,
    rarity: 'Sử thi',
    swatches: ['#cce0d5', '#275948', '#1b4034'],
  },
  {
    id: 'royal-lacquer',
    slot: 'boardSkin',
    name: 'Sơn Mài Hoàng Kim',
    description: 'Mặt gỗ mun khảm viền vàng ròng sang trọng bậc Kỳ Vương.',
    currency: 'gems',
    price: 25,
    rarity: 'Truyền thuyết',
    swatches: ['#38281d', '#c9962e', '#eccf95'],
  },

  // Piece Skins
  {
    id: 'ivory-classic',
    slot: 'pieceSkin',
    name: 'Ngà Chạm Khắc',
    description: 'Quân cờ ngà truyền thống khắc chữ Hán sâu sắc nét.',
    currency: 'coins',
    price: 0,
    rarity: 'Phổ thông',
    swatches: ['#fffef8', '#ecd9ae', '#8c2716'],
  },
  {
    id: 'jade-carved',
    slot: 'pieceSkin',
    name: 'Bạch Ngọc Khắc Vàng',
    description: 'Quân cờ ngọc trắng ánh lục bảo mát tay, viền chạm nổi.',
    currency: 'coins',
    price: 450,
    rarity: 'Hiếm',
    swatches: ['#f1fbf6', '#bfe2cf', '#1b5e43'],
  },
  {
    id: 'rosewood-gold',
    slot: 'pieceSkin',
    name: 'Trắc Đỏ Khảm Kim',
    description: 'Gỗ trắc đỏ thẫm khắc nhũ vàng rực rỡ trên bàn 3D.',
    currency: 'coins',
    price: 800,
    rarity: 'Sử thi',
    swatches: ['#632016', '#3c110b', '#f5ce70'],
  },
  {
    id: 'obsidian-gold',
    slot: 'pieceSkin',
    name: 'Hắc Diện Thạch Hoàng Gia',
    description: 'Đá đen bóng kết hợp chữ khắc vàng kim chuẩn Kỳ Thánh.',
    currency: 'gems',
    price: 30,
    rarity: 'Truyền thuyết',
    swatches: ['#2b2623', '#151210', '#ffd269'],
  },

  // Avatar Frames
  {
    id: 'none',
    slot: 'avatarFrame',
    name: 'Khung Cơ Bản',
    description: 'Viền ảnh đại diện tối giản.',
    currency: 'coins',
    price: 0,
    rarity: 'Phổ thông',
    swatches: ['#b33724', '#e2d3b6', '#75644e'],
  },
  {
    id: 'bronze-ring',
    slot: 'avatarFrame',
    name: 'Trống Đồng Cổ',
    description: 'Viền đồng hun cổ điển mang họa tiết văn hóa Việt.',
    currency: 'coins',
    price: 250,
    rarity: 'Hiếm',
    swatches: ['#b87333', '#7a491c', '#f2cd72'],
  },
  {
    id: 'jade-lotus',
    slot: 'avatarFrame',
    name: 'Liên Hoa Ngọc',
    description: 'Hào quang xanh ngọc thanh khiết.',
    currency: 'coins',
    price: 550,
    rarity: 'Sử thi',
    swatches: ['#2e8b57', '#8ce0b3', '#184d30'],
  },
  {
    id: 'gold-dragon',
    slot: 'avatarFrame',
    name: 'Hoàng Long Triều Đình',
    description: 'Viền vàng ròng lấp lánh dành cho cao thủ đấu trường.',
    currency: 'gems',
    price: 20,
    rarity: 'Sử thi',
    swatches: ['#ffd700', '#c9962e', '#8c2716'],
  },
  {
    id: 'ky-thanh-aura',
    slot: 'avatarFrame',
    name: 'Hào Quang Kỳ Thánh',
    description: 'Vầng sáng đỏ-vàng chuyển sắc đẳng cấp đỉnh cao.',
    currency: 'gems',
    price: 45,
    rarity: 'Truyền thuyết',
    swatches: ['#ff4e33', '#ffd700', '#8c2716'],
  },

  // Capture Effects
  {
    id: 'classic-ring',
    slot: 'captureEffect',
    name: 'Vòng Đỏ Chuẩn',
    description: 'Hiệu ứng ăn quân vòng sáng đỏ truyền thống.',
    currency: 'coins',
    price: 0,
    rarity: 'Phổ thông',
    swatches: ['#b33724', '#fffaf0', '#d9b25f'],
  },
  {
    id: 'gold-sparks',
    slot: 'captureEffect',
    name: 'Kim Tinh Tỏa Sáng',
    description: 'Tia sáng vàng kim bung tỏa khi ăn hoặc lật quân.',
    currency: 'coins',
    price: 380,
    rarity: 'Hiếm',
    swatches: ['#ffd700', '#ffaa00', '#fff7cc'],
  },
  {
    id: 'crimson-wave',
    slot: 'captureEffect',
    name: 'Sóng Xung Kích Đỏ',
    description: 'Vòng sóng xung kích uy lực khi bắt quân đối phương.',
    currency: 'coins',
    price: 600,
    rarity: 'Sử thi',
    swatches: ['#e0442d', '#8c2716', '#ffd269'],
  },
  {
    id: 'plum-blossom',
    slot: 'captureEffect',
    name: 'Mai Vàng Rơi',
    description: 'Hào quang cánh mai vàng rực rỡ mỗi lần ăn quân.',
    currency: 'gems',
    price: 22,
    rarity: 'Truyền thuyết',
    swatches: ['#ffd84d', '#f59e0b', '#fef08a'],
  },
];

export const DAILY_STREAK_REWARDS: Array<{ day: number; coins: number; gems: number; label: string }> = [
  { day: 1, coins: 100, gems: 2, label: 'Ngày 1' },
  { day: 2, coins: 150, gems: 3, label: 'Ngày 2' },
  { day: 3, coins: 200, gems: 5, label: 'Ngày 3' },
  { day: 4, coins: 250, gems: 5, label: 'Ngày 4' },
  { day: 5, coins: 300, gems: 8, label: 'Ngày 5' },
  { day: 6, coins: 400, gems: 10, label: 'Ngày 6' },
  { day: 7, coins: 500, gems: 20, label: 'Ngày 7 ★' },
];

export const DAILY_QUEST_TEMPLATES: Omit<QuestProgressItem, 'progress' | 'claimed'>[] = [
  {
    id: 'play-1',
    title: 'Khai cuộc ngày mới',
    description: 'Hoàn thành 1 ván đấu (Bot hoặc Online)',
    target: 1,
    rewardCoins: 80,
    rewardGems: 2,
  },
  {
    id: 'flip-10',
    title: 'Lật mở ẩn số',
    description: 'Lật mở 10 quân úp trong các ván đấu',
    target: 10,
    rewardCoins: 100,
    rewardGems: 2,
  },
  {
    id: 'win-1',
    title: 'Chiến thắng đầu tiên',
    description: 'Giành chiến thắng 1 ván đấu bất kỳ',
    target: 1,
    rewardCoins: 150,
    rewardGems: 4,
  },
  {
    id: 'puzzle-1',
    title: 'Phá giải thế cờ',
    description: 'Giải đúng 1 bài Cờ Thế Cờ Úp',
    target: 1,
    rewardCoins: 120,
    rewardGems: 3,
  },
];

export function findShopItem(id: string): ShopItem | undefined {
  return SHOP_CATALOG.find((item) => item.id === id);
}

export function rollMysteryChestReward(
  ownedIds: readonly string[],
  rng: () => number = Math.random,
): ChestReward {
  const unowned = SHOP_CATALOG.filter((item) => item.price > 0 && !ownedIds.includes(item.id));
  const roll = rng();

  if (unowned.length > 0 && roll < 0.38) {
    const idx = Math.min(unowned.length - 1, Math.floor(rng() * unowned.length));
    const item = unowned[idx];
    return {
      kind: 'cosmetic',
      coinsDelta: 0,
      gemsDelta: 0,
      item,
      label: `Mở trúng vật phẩm ${item.rarity}: ${item.name}!`,
    };
  }

  if (roll < 0.68) {
    const gems = 6 + Math.floor(rng() * 10);
    return {
      kind: 'gems',
      coinsDelta: 0,
      gemsDelta: gems,
      item: null,
      label: `Nhận +${gems} Ngọc Bích!`,
    };
  }

  const coins = 160 + Math.floor(rng() * 200);
  return {
    kind: 'coins',
    coinsDelta: coins,
    gemsDelta: 0,
    item: null,
    label: `Nhận +${coins} Xu Vàng!`,
  };
}

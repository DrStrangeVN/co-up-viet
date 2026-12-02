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
  tierLabel?: string;
  rarity: Rarity;
  swatches: [string, string, string];
}

export interface ProPlanSpec {
  id: 'pro-monthly' | 'pro-yearly' | 'ad-free';
  name: string;
  priceLabel: string;
  priceVnd: number;
  badge: string;
  perks: string[];
}

export interface ProComparisonRow {
  feature: string;
  free: string;
  adFree: string;
  pro: string;
}

export const PRO_PLANS: ProPlanSpec[] = [
  {
    id: 'pro-monthly',
    name: 'Gói Pro Tháng',
    priceLabel: '29.000đ / tháng',
    priceVnd: 29000,
    badge: 'Linh hoạt · Xem trước 0đ',
    perks: [
      'Huy hiệu Hội viên Pro Tháng hiển thị ngay trên Hồ sơ và trên Bàn đấu',
      'Miễn quảng cáo suốt kỳ hội viên khi hệ thống quảng cáo ra mắt (bản web hiện chưa chạy quảng cáo)',
      'Đồng bộ trạng thái hội viên qua tài khoản đã sao lưu đám mây',
    ],
  },
  {
    id: 'pro-yearly',
    name: 'Gói Pro Năm',
    priceLabel: '290.000đ / năm',
    priceVnd: 290000,
    badge: 'Tiết kiệm 58.000đ · Xem trước 0đ',
    perks: [
      'Huy hiệu Hội viên Pro Năm hiển thị ngay trên Hồ sơ & Bàn đấu suốt 12 tháng (tương đương 24.167đ/tháng)',
      'Tặng ngay Huy hiệu Linh Vật Hoàng Long (trị giá 35 Ngọc) vào Kho vật phẩm',
      'Miễn quảng cáo suốt 12 tháng khi hệ thống quảng cáo ra mắt (bản web hiện chưa chạy quảng cáo)',
    ],
  },
  {
    id: 'ad-free',
    name: 'Gỡ Quảng Cáo Vĩnh Viễn',
    priceLabel: '99.000đ / trả 1 lần',
    priceVnd: 99000,
    badge: 'Chỉ gỡ QC · Xem trước 0đ',
    perks: [
      'Ghi nhận quyền miễn quảng cáo trọn đời khi hệ thống quảng cáo ra mắt (bản web hiện chưa chạy quảng cáo)',
      'Lưu vĩnh viễn theo tài khoản đã sao lưu đám mây trên mọi thiết bị',
      'Không bao gồm Huy hiệu Pro và quà tặng Linh Vật Hoàng Long',
    ],
  },
];

export const PRO_COMPARISON_ROWS: ProComparisonRow[] = [
  {
    feature: 'Chơi Cờ Úp & Cờ Tướng (Bot, 2 Người, Online, 24 Cờ Thế)',
    free: 'Đầy đủ',
    adFree: 'Đầy đủ',
    pro: 'Đầy đủ',
  },
  {
    feature: 'Phân tích ván đấu công khai & Xem lại biên bản',
    free: 'Đầy đủ',
    adFree: 'Đầy đủ',
    pro: 'Đầy đủ',
  },
  {
    feature: 'Sao lưu đám mây & khôi phục tài khoản (Email/Mã)',
    free: 'Có (khi tạo TK)',
    adFree: 'Có (khi tạo TK)',
    pro: 'Có (khi tạo TK)',
  },
  {
    feature: 'Quảng cáo giữa ván đấu (trạng thái hiện tại)',
    free: 'Chưa bật trên bản web',
    adFree: 'Miễn vĩnh viễn (khi bật QC)',
    pro: 'Miễn suốt kỳ Pro (khi bật QC)',
  },
  {
    feature: 'Huy hiệu Hội viên Pro trên Hồ sơ & Bàn đấu',
    free: 'Không',
    adFree: 'Không',
    pro: 'Có (hiển thị ngay)',
  },
  {
    feature: 'Quà tặng Linh Vật Hoàng Long (trị giá 35 Ngọc)',
    free: 'Mua bằng 35 Ngọc',
    adFree: 'Mua bằng 35 Ngọc',
    pro: 'Tặng ngay (Pro Năm)',
  },
];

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
  accountName?: string | null;
  recoveryEmail?: string | null;
  hasRecoveryCode?: boolean;
  cloudBackupAt?: number | null;
  proPlan?: 'none' | 'monthly' | 'yearly';
  adFree?: boolean;
  coins: number;
  gems: number;
  checkinStreak: number;
  lastCheckinDay: string | null;
  checkedInToday: boolean;
  owned: string[];
  equipped: EquippedCosmetics;
  quests: QuestProgressItem[];
  weeklyQuests?: QuestProgressItem[];
  solvedPuzzles?: string[];
}

export interface ChestReward {
  kind: 'coins' | 'gems' | 'cosmetic';
  coinsDelta: number;
  gemsDelta: number;
  item: ShopItem | null;
  label: string;
}

export interface ChestDropRateRow {
  kind: 'cosmetic' | 'gems' | 'coins';
  label: string;
  chancePct: number;
  detail: string;
}

export const CHEST_COST_COINS = 200;

export const CHEST_COSMETIC_RATE = 0.3;
export const CHEST_GEMS_RATE = 0.35;
export const CHEST_COINS_RATE = 0.35;

export const CHEST_DROP_RATES: ChestDropRateRow[] = [
  {
    kind: 'cosmetic',
    label: 'Vật phẩm trang trí chưa sở hữu',
    chancePct: 30,
    detail: 'Ngẫu nhiên 1 vật phẩm trong Cửa hàng (Bàn cờ, Quân cờ, Linh vật hoặc Hiệu ứng)',
  },
  {
    kind: 'gems',
    label: 'Ngọc Bích (6 – 12 Ngọc)',
    chancePct: 35,
    detail: 'Dùng mở các vật phẩm Sử thi & Truyền thuyết trong Cửa hàng',
  },
  {
    kind: 'coins',
    label: 'Xu Vàng (160 – 280 Xu)',
    chancePct: 35,
    detail: 'Hoàn lại một phần hoặc có lời Xu để tích lũy mua vật phẩm',
  },
];

export const MATCH_REWARD_COINS: Record<'win' | 'draw' | 'loss', number> = {
  win: 45,
  draw: 25,
  loss: 15,
};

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
  // Board Skins (1 item = 1 currency price)
  {
    id: 'classic-wood',
    slot: 'boardSkin',
    name: 'Gỗ Hương Cổ Điển',
    description: 'Mặt bàn gỗ hương ấm áp chuẩn sơn mài truyền thống Việt Nam.',
    currency: 'coins',
    price: 0,
    tierLabel: 'Mặc định',
    rarity: 'Phổ thông',
    swatches: ['#eccf95', '#7c4a1e', '#5f3a0e'],
  },
  {
    id: 'zen-bamboo',
    slot: 'boardSkin',
    name: 'Trúc Lâm Thiền Đạo',
    description: 'Mặt bàn tre sáng thanh tịnh tinh giản kiểu thiền.',
    currency: 'coins',
    price: 850,
    tierLabel: 'Hiếm',
    rarity: 'Hiếm',
    swatches: ['#e8dec0', '#5b6b4c', '#3c4932'],
  },
  {
    id: 'jade-marble',
    slot: 'boardSkin',
    name: 'Ngọc Bích Vân Mây',
    description: 'Đá ngọc bích xanh dịu mắt thiết kế riêng cho trận đấu dài.',
    currency: 'coins',
    price: 1400,
    tierLabel: 'Sử thi',
    rarity: 'Sử thi',
    swatches: ['#cce0d5', '#275948', '#1b4034'],
  },
  {
    id: 'royal-lacquer',
    slot: 'boardSkin',
    name: 'Sơn Mài Hoàng Kim',
    description: 'Mặt gỗ mun khảm viền vàng ròng đẳng cấp cao cấp nhất.',
    currency: 'gems',
    price: 55,
    tierLabel: 'Truyền thuyết',
    rarity: 'Truyền thuyết',
    swatches: ['#38281d', '#c9962e', '#eccf95'],
  },

  // Piece Skins
  {
    id: 'ivory-classic',
    slot: 'pieceSkin',
    name: 'Ngà Chạm Khắc',
    description: 'Bộ quân cờ ngà truyền thống chữ Hán khắc sâu sắc nét.',
    currency: 'coins',
    price: 0,
    tierLabel: 'Mặc định',
    rarity: 'Phổ thông',
    swatches: ['#fffef8', '#ecd9ae', '#8c2716'],
  },
  {
    id: 'jade-carved',
    slot: 'pieceSkin',
    name: 'Bạch Ngọc Luxury',
    description: 'Bộ quân ngọc trắng ánh lục bảo chế tác tinh xảo.',
    currency: 'coins',
    price: 950,
    tierLabel: 'Hiếm',
    rarity: 'Hiếm',
    swatches: ['#f1fbf6', '#bfe2cf', '#1b5e43'],
  },
  {
    id: 'rosewood-gold',
    slot: 'pieceSkin',
    name: 'Trắc Đỏ Khảm Kim Luxury',
    description: 'Gỗ trắc đỏ thẫm khảm chữ nhũ vàng nổi khối 3D.',
    currency: 'coins',
    price: 1650,
    tierLabel: 'Sử thi',
    rarity: 'Sử thi',
    swatches: ['#632016', '#3c110b', '#f5ce70'],
  },
  {
    id: 'obsidian-gold',
    slot: 'pieceSkin',
    name: 'Hắc Diện Thạch Luxury',
    description: 'Đá obsidian đen bóng viền khắc vàng kim chuẩn giải đấu.',
    currency: 'gems',
    price: 45,
    tierLabel: 'Truyền thuyết',
    rarity: 'Truyền thuyết',
    swatches: ['#2b2623', '#151210', '#ffd269'],
  },

  // Mascot Avatar Badges
  {
    id: 'none',
    slot: 'avatarFrame',
    name: 'Huy Hiệu Tối Giản',
    description: 'Khung đại diện tối giản chuẩn Liquid Glass.',
    currency: 'coins',
    price: 0,
    tierLabel: 'Mặc định',
    rarity: 'Phổ thông',
    swatches: ['#2f66c2', '#e2e6ec', '#475060'],
  },
  {
    id: 'bronze-ring',
    slot: 'avatarFrame',
    name: 'Linh Vật Lân Ngọc',
    description: 'Huy hiệu Kỳ Lân đồng cổ trang trí bên ảnh đại diện.',
    currency: 'coins',
    price: 800,
    tierLabel: 'Hiếm',
    rarity: 'Hiếm',
    swatches: ['#b87333', '#7a491c', '#f2cd72'],
  },
  {
    id: 'jade-lotus',
    slot: 'avatarFrame',
    name: 'Linh Vật Phượng Ngọc',
    description: 'Huy hiệu Phượng Hoàng ngọc bích thanh cao.',
    currency: 'coins',
    price: 1450,
    tierLabel: 'Sử thi',
    rarity: 'Sử thi',
    swatches: ['#2e8b57', '#8ce0b3', '#184d30'],
  },
  {
    id: 'gold-dragon',
    slot: 'avatarFrame',
    name: 'Linh Vật Hoàng Long',
    description: 'Huy hiệu Rồng Vàng biểu trưng đẳng cấp đấu trường.',
    currency: 'gems',
    price: 35,
    tierLabel: 'Sử thi',
    rarity: 'Sử thi',
    swatches: ['#ffd700', '#c9962e', '#8c2716'],
  },
  {
    id: 'ky-thanh-aura',
    slot: 'avatarFrame',
    name: 'Linh Vật Hổ Bạch Kim',
    description: 'Huy hiệu Bạch Hổ vương giả dành riêng cho Kỳ Thánh.',
    currency: 'gems',
    price: 50,
    tierLabel: 'Truyền thuyết',
    rarity: 'Truyền thuyết',
    swatches: ['#e5e7eb', '#d49617', '#1d2430'],
  },

  // Capture Effects
  {
    id: 'classic-ring',
    slot: 'captureEffect',
    name: 'Vòng Đỏ Chuẩn',
    description: 'Hiệu ứng ăn quân vòng sáng đỏ truyền thống.',
    currency: 'coins',
    price: 0,
    tierLabel: 'Mặc định',
    rarity: 'Phổ thông',
    swatches: ['#b33724', '#fffaf0', '#d9b25f'],
  },
  {
    id: 'gold-sparks',
    slot: 'captureEffect',
    name: 'Kim Tinh Tỏa Sáng',
    description: 'Tia sáng vàng kim bung tỏa khi ăn hoặc lật quân.',
    currency: 'coins',
    price: 900,
    tierLabel: 'Hiếm',
    rarity: 'Hiếm',
    swatches: ['#ffd700', '#ffaa00', '#fff7cc'],
  },
  {
    id: 'crimson-wave',
    slot: 'captureEffect',
    name: 'Sóng Xung Kích Đỏ',
    description: 'Vòng sóng xung kích uy lực khi bắt quân đối phương.',
    currency: 'coins',
    price: 1500,
    tierLabel: 'Sử thi',
    rarity: 'Sử thi',
    swatches: ['#e0442d', '#8c2716', '#ffd269'],
  },
  {
    id: 'plum-blossom',
    slot: 'captureEffect',
    name: 'Mai Vàng Rơi',
    description: 'Hào quang cánh mai vàng rực rỡ mỗi lần ăn quân.',
    currency: 'gems',
    price: 45,
    tierLabel: 'Truyền thuyết',
    rarity: 'Truyền thuyết',
    swatches: ['#ffd84d', '#f59e0b', '#fef08a'],
  },
];

// Balanced 7-day cycle: 750 Xu + 18 Ngọc per full week
export const DAILY_STREAK_REWARDS: Array<{ day: number; coins: number; gems: number; label: string }> = [
  { day: 1, coins: 50, gems: 1, label: 'Ngày 1' },
  { day: 2, coins: 75, gems: 1, label: 'Ngày 2' },
  { day: 3, coins: 100, gems: 2, label: 'Ngày 3' },
  { day: 4, coins: 100, gems: 2, label: 'Ngày 4' },
  { day: 5, coins: 125, gems: 3, label: 'Ngày 5' },
  { day: 6, coins: 150, gems: 4, label: 'Ngày 6' },
  { day: 7, coins: 150, gems: 5, label: 'Ngày 7 ★' },
];

// Balanced daily total: 180 Xu + 4 Ngọc per day
export const DAILY_QUEST_TEMPLATES: Omit<QuestProgressItem, 'progress' | 'claimed'>[] = [
  {
    id: 'play-1',
    title: 'Khai cuộc ngày mới',
    description: 'Hoàn thành 1 ván đấu (Bot hoặc Online)',
    target: 1,
    rewardCoins: 35,
    rewardGems: 1,
  },
  {
    id: 'flip-10',
    title: 'Lật mở ẩn số',
    description: 'Lật mở 10 quân úp trong các ván đấu',
    target: 10,
    rewardCoins: 40,
    rewardGems: 1,
  },
  {
    id: 'win-1',
    title: 'Chiến thắng đầu tiên',
    description: 'Giành chiến thắng 1 ván đấu bất kỳ',
    target: 1,
    rewardCoins: 60,
    rewardGems: 1,
  },
  {
    id: 'puzzle-1',
    title: 'Phá giải thế cờ',
    description: 'Giải đúng 1 thế cờ mới chưa từng giải',
    target: 1,
    rewardCoins: 45,
    rewardGems: 1,
  },
];

// Connected 3-stage weekly progression journey (total 370 Xu + 13 Ngọc / week)
export const WEEKLY_GOAL_TEMPLATES: Omit<QuestProgressItem, 'progress' | 'claimed'>[] = [
  {
    id: 'weekly-puzzle-3',
    title: 'Chặng 1 · Luyện Cờ Thế',
    description: 'Phá giải 3 thế cờ mới chưa giải trong tuần',
    target: 3,
    rewardCoins: 100,
    rewardGems: 3,
  },
  {
    id: 'weekly-bot-win-2',
    title: 'Chặng 2 · Vượt Cấp Bot',
    description: 'Thắng 2 ván đấu với Bot (ưu tiên thử cấp độ cao hơn)',
    target: 2,
    rewardCoins: 120,
    rewardGems: 4,
  },
  {
    id: 'weekly-ranked-1',
    title: 'Chặng 3 · Đấu Xếp Hạng',
    description: 'Hoàn thành 1 ván Online Ranked hoặc Giải Swiss',
    target: 1,
    rewardCoins: 150,
    rewardGems: 6,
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

  if (unowned.length > 0 && roll < CHEST_COSMETIC_RATE) {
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

  if (roll < CHEST_COSMETIC_RATE + CHEST_GEMS_RATE) {
    const gems = 6 + Math.floor(rng() * 7); // 6..12 Ngọc
    return {
      kind: 'gems',
      coinsDelta: 0,
      gemsDelta: gems,
      item: null,
      label: `Nhận +${gems} Ngọc Bích!`,
    };
  }

  const coins = 160 + Math.floor(rng() * 121); // 160..280 Xu
  return {
    kind: 'coins',
    coinsDelta: coins,
    gemsDelta: 0,
    item: null,
    label: `Nhận +${coins} Xu Vàng!`,
  };
}

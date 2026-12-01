import React, { useState } from 'react';
import {
  CHEST_COST_COINS,
  DAILY_STREAK_REWARDS,
  SHOP_CATALOG,
  type ChestReward,
  type CosmeticSlot,
  type ShopItem,
  type WalletState,
} from '@co-up/game-core';

interface VaultViewProps {
  wallet: WalletState;
  lastChestReward: ChestReward | null;
  onDismissChestReward: () => void;
  onCheckin: () => void;
  onClaimQuest: (questId: string) => void;
  onOpenChest: () => void;
  onBuyItem: (itemId: string) => void;
  onEquipItem: (slot: CosmeticSlot, itemId: string) => void;
}

const SLOT_TABS: Array<{ id: CosmeticSlot; label: string }> = [
  { id: 'boardSkin', label: 'Mặt Bàn' },
  { id: 'pieceSkin', label: 'Bộ Quân 3D' },
  { id: 'avatarFrame', label: 'Khung Avatar' },
  { id: 'captureEffect', label: 'Hiệu Ứng' },
];

export const VaultView: React.FC<VaultViewProps> = ({
  wallet,
  lastChestReward,
  onDismissChestReward,
  onCheckin,
  onClaimQuest,
  onOpenChest,
  onBuyItem,
  onEquipItem,
}) => {
  const [slotTab, setSlotTab] = useState<CosmeticSlot>('boardSkin');

  const itemsInSlot = SHOP_CATALOG.filter((i) => i.slot === slotTab);

  return (
    <div className="page-section stack-gap">
      {/* Wallet Hero */}
      <section className="card vault-hero">
        <div>
          <h2 style={{ margin: 0 }}>Kho Quà Tặng & Trang Bị</h2>
          <p className="hint-note" style={{ marginTop: 4 }}>
            Đấu thắng, giải Cờ Thế và điểm danh hằng ngày để mở khóa bàn cờ, quân ngà 3D và hiệu ứng.
          </p>
        </div>
        <div className="wallet-pills">
          <span className="currency-chip coin big">🪙 {wallet.coins.toLocaleString('vi-VN')} Xu</span>
          <span className="currency-chip gem big">💎 {wallet.gems.toLocaleString('vi-VN')} Ngọc</span>
        </div>
      </section>

      {/* 7-Day Check-in + Mystery Chest */}
      <div className="grid-2">
        <section className="card">
          <div className="section-head">
            <h3>Điểm Danh 7 Ngày (Chuỗi: {wallet.checkinStreak}/7)</h3>
            <button
              type="button"
              className="btn primary slim"
              disabled={wallet.checkedInToday}
              onClick={onCheckin}
            >
              {wallet.checkedInToday ? 'Đã nhận hôm nay' : 'Điểm danh nhận quà'}
            </button>
          </div>
          <div className="streak-grid">
            {DAILY_STREAK_REWARDS.map((d) => {
              const collected = d.day <= wallet.checkinStreak;
              const isNext = !wallet.checkedInToday && d.day === (wallet.checkinStreak % 7) + 1;
              return (
                <div
                  key={d.day}
                  className={`streak-cell${collected ? ' done' : ''}${isNext ? ' next' : ''}`}
                >
                  <span className="st-day">{d.label}</span>
                  <span className="st-val">🪙{d.coins}</span>
                  <span className="st-gem">💎{d.gems}</span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="card chest-card">
          <div className="chest-visual">🎁</div>
          <div style={{ flex: 1 }}>
            <h3 style={{ margin: '0 0 4px' }}>Rương Kỳ Thủ Huyền Bí</h3>
            <p className="hint-note" style={{ margin: '0 0 10px' }}>
              Cơ hội 38% mở trúng trang bị Hiếm/Truyền thuyết chưa sở hữu, hoặc 160–360 Xu / 6–15 Ngọc!
            </p>
            <button
              type="button"
              className="btn primary"
              disabled={wallet.coins < CHEST_COST_COINS}
              onClick={onOpenChest}
            >
              Mở Rương ({CHEST_COST_COINS} Xu)
            </button>
          </div>
        </section>
      </div>

      {/* Daily Quests */}
      <section className="card">
        <h3>Nhiệm Vụ Hằng Ngày</h3>
        <div className="quest-list">
          {wallet.quests.map((q) => {
            const pct = Math.min(100, Math.round((q.progress / q.target) * 100));
            const ready = q.progress >= q.target && !q.claimed;
            return (
              <div key={q.id} className="quest-row">
                <div style={{ flex: 1 }}>
                  <div className="quest-title">
                    <strong>{q.title}</strong>
                    <span className="hint-note">
                      {q.progress}/{q.target}
                    </span>
                  </div>
                  <p className="hint-note" style={{ margin: '2px 0 6px' }}>
                    {q.description}
                  </p>
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${pct}%` }} />
                  </div>
                </div>
                <div className="quest-action">
                  <span className="hint-note">
                    🪙{q.rewardCoins} · 💎{q.rewardGems}
                  </span>
                  <button
                    type="button"
                    className={`btn slim${ready ? ' primary' : ''}`}
                    disabled={!ready}
                    onClick={() => onClaimQuest(q.id)}
                  >
                    {q.claimed ? 'Đã nhận' : ready ? 'Nhận thưởng' : 'Đang làm'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Cosmetics Shop */}
      <section className="card">
        <div className="section-head">
          <h3>Cửa Hàng & Tủ Đồ Trang Bị</h3>
          <div className="seg-bar compact">
            {SLOT_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`seg-btn${slotTab === t.id ? ' active' : ''}`}
                onClick={() => setSlotTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="shop-grid">
          {itemsInSlot.map((item: ShopItem) => {
            const owned = wallet.owned.includes(item.id);
            const equipped = wallet.equipped[item.slot] === item.id;
            const canAfford =
              item.currency === 'coins' ? wallet.coins >= item.price : wallet.gems >= item.price;

            return (
              <div key={item.id} className={`shop-card${equipped ? ' equipped' : ''}`}>
                <div className="swatch-row">
                  <div
                    className="swatch-preview"
                    style={{
                      background: `linear-gradient(135deg, ${item.swatches[0]}, ${item.swatches[1]})`,
                      borderColor: item.swatches[2],
                    }}
                  >
                    <span style={{ color: item.swatches[2] }}>帥</span>
                  </div>
                  <div>
                    <span className={`rarity-tag r-${item.rarity}`}>{item.rarity}</span>
                    <strong style={{ display: 'block', marginTop: 2 }}>{item.name}</strong>
                  </div>
                </div>
                <p className="hint-note" style={{ margin: '6px 0 10px' }}>
                  {item.description}
                </p>

                {equipped ? (
                  <button type="button" className="btn" disabled>
                    ✓ Đang trang bị
                  </button>
                ) : owned ? (
                  <button
                    type="button"
                    className="btn primary"
                    onClick={() => onEquipItem(item.slot, item.id)}
                  >
                    Trang bị ngay
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn"
                    disabled={!canAfford}
                    onClick={() => onBuyItem(item.id)}
                  >
                    Mua ({item.price} {item.currency === 'coins' ? 'Xu 🪙' : 'Ngọc 💎'})
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {lastChestReward && (
        <div className="modal-backdrop" onClick={onDismissChestReward}>
          <div className="modal-card" style={{ textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ fontSize: '3rem' }}>✨🎁✨</div>
            <h2 style={{ margin: '8px 0' }}>Mở Rương Thành Công!</h2>
            <p style={{ fontWeight: 700, color: 'var(--red)' }}>{lastChestReward.label}</p>
            <button type="button" className="btn primary" onClick={onDismissChestReward}>
              Tuyệt vời!
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

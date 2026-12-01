import React, { useState } from 'react';
import {
  CHEST_COST_COINS,
  DAILY_STREAK_REWARDS,
  PRO_PLANS,
  SHOP_CATALOG,
  type ChestReward,
  type CosmeticSlot,
  type WalletState,
} from '@co-up/game-core';
import { IconCrown, IconVault, MascotEmblem } from './Icons.js';

interface VaultViewProps {
  wallet: WalletState;
  lastChestReward: ChestReward | null;
  onDismissChestReward: () => void;
  onCheckin: () => void;
  onClaimQuest: (questId: string) => void;
  onOpenChest: () => void;
  onBuyItem: (itemId: string) => void;
  onEquipItem: (slot: CosmeticSlot, itemId: string) => void;
  onActivatePlan: (planId: 'pro-monthly' | 'pro-yearly' | 'ad-free') => void;
}

const SLOT_TABS: Array<{ id: CosmeticSlot; label: string }> = [
  { id: 'boardSkin', label: 'Bàn cờ' },
  { id: 'pieceSkin', label: 'Quân cờ' },
  { id: 'avatarFrame', label: 'Huy hiệu linh vật' },
  { id: 'captureEffect', label: 'Hiệu ứng' },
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
  onActivatePlan,
}) => {
  const [slotTab, setSlotTab] = useState<CosmeticSlot>('boardSkin');
  const slotItems = SHOP_CATALOG.filter((i) => i.slot === slotTab);

  return (
    <div className="page-section stack-gap">
      {/* 3-Col Bento KPI Summary (Apple Liquid Glass standard) */}
      <div className="bento-kpis">
        <div className="glass-bento kpi-card">
          <div className="kpi-head">
            <span>Xu Vàng</span>
            <span className="dot" style={{ background: 'var(--amber)' }} />
          </div>
          <strong className="kpi-val">{wallet.coins.toLocaleString('vi-VN')}</strong>
          <div className="kpi-foot">
            <span>Thưởng thắng trận, nhiệm vụ & điểm danh</span>
          </div>
        </div>

        <div className="glass-bento kpi-card">
          <div className="kpi-head">
            <span>Ngọc Bích</span>
            <span className="dot" style={{ background: 'var(--primary)' }} />
          </div>
          <strong className="kpi-val">{wallet.gems.toLocaleString('vi-VN')}</strong>
          <div className="kpi-foot">
            <span>Mở vật phẩm Luxury & Cao cấp nhất</span>
          </div>
        </div>

        <div className="glass-bento kpi-card">
          <div className="kpi-head">
            <span>Hội viên & Quảng cáo</span>
            <span
              className="dot"
              style={{ background: wallet.adFree ? 'var(--green)' : 'var(--muted)' }}
            />
          </div>
          <strong className="kpi-val">
            {wallet.proPlan === 'yearly'
              ? 'Pro Năm'
              : wallet.proPlan === 'monthly'
                ? 'Pro Tháng'
                : wallet.adFree
                  ? 'Đã gỡ QC'
                  : 'Miễn phí'}
          </strong>
          <div className="kpi-foot">
            <span>
              {wallet.accountName
                ? `Đồng bộ tài khoản @${wallet.accountName}`
                : 'Đăng nhập trong Hồ sơ để lưu vĩnh viễn'}
            </span>
          </div>
        </div>
      </div>

      {/* Gói Pro & Gỡ Quảng Cáo theo đúng bảng giá PRD */}
      <section className="glass-bento card-pad">
        <div className="section-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <IconCrown size={18} />
            <h3>Gói Hội Viên Pro & Gỡ Quảng Cáo</h3>
          </div>
          <span className="glass-dot-tag">
            <span
              className="dot"
              style={{ background: wallet.adFree ? 'var(--green)' : 'var(--amber)' }}
            />
            {wallet.proPlan && wallet.proPlan !== 'none'
              ? `Đang dùng ${wallet.proPlan === 'yearly' ? 'Pro Năm' : 'Pro Tháng'}`
              : wallet.adFree
                ? 'Đã gỡ quảng cáo trọn đời'
                : 'Chọn gói nâng cấp'}
          </span>
        </div>

        <div className="shop-grid">
          {PRO_PLANS.map((plan) => {
            const isActive =
              (plan.id === 'pro-monthly' && wallet.proPlan === 'monthly') ||
              (plan.id === 'pro-yearly' && wallet.proPlan === 'yearly') ||
              (plan.id === 'ad-free' && wallet.adFree && wallet.proPlan === 'none');
            return (
              <div key={plan.id} className={`shop-card${isActive ? ' equipped' : ''}`}>
                <div className="section-head" style={{ marginBottom: 4 }}>
                  <strong>{plan.name}</strong>
                  <span className="glass-dot-tag">
                    <span
                      className="dot"
                      style={{ background: isActive ? 'var(--green)' : 'var(--primary)' }}
                    />
                    {plan.badge}
                  </span>
                </div>
                <strong style={{ fontSize: 16 }}>{plan.priceLabel}</strong>
                <ul className="perk-list">
                  {plan.perks.map((pk) => (
                    <li key={pk}>{pk}</li>
                  ))}
                </ul>
                <button
                  type="button"
                  className={isActive ? 'glass-btn' : 'glass-cta'}
                  disabled={Boolean(isActive)}
                  onClick={() => onActivatePlan(plan.id)}
                >
                  {isActive ? 'Đang kích hoạt' : `Kích hoạt (${plan.priceLabel})`}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Check-in + Mystery Chest */}
      <div className="grid-2">
        <section className="glass-bento card-pad">
          <div className="section-head">
            <h3>Điểm Danh 7 Ngày (Chuỗi {wallet.checkinStreak} ngày)</h3>
            <button
              type="button"
              className={wallet.checkedInToday ? 'glass-btn slim' : 'glass-cta slim'}
              disabled={wallet.checkedInToday}
              onClick={onCheckin}
            >
              {wallet.checkedInToday ? 'Đã nhận hôm nay' : 'Nhận hôm nay'}
            </button>
          </div>
          <div className="streak-grid">
            {DAILY_STREAK_REWARDS.map((d) => {
              const collected = d.day <= (wallet.checkinStreak % 7 || (wallet.checkinStreak > 0 ? 7 : 0));
              const isNext = !wallet.checkedInToday && d.day === (wallet.checkinStreak % 7) + 1;
              return (
                <div
                  key={d.day}
                  className={`streak-cell${collected ? ' done' : ''}${isNext ? ' next' : ''}`}
                >
                  <span className="st-day">N{d.day}</span>
                  <span className="st-val">{d.coins} Xu</span>
                  <span className="st-gem">{d.gems} Ngọc</span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="glass-bento card-pad chest-card">
          <div className="chest-icon-wrap">
            <IconVault size={30} />
          </div>
          <h3 style={{ margin: '4px 0 4px' }}>Rương Kỳ Thủ Bí Ẩn</h3>
          <p className="hint-note" style={{ margin: '0 0 12px' }}>
            Tỉ lệ mở trúng Bàn cờ, Quân cờ Luxury, Linh vật, Ngọc hoặc Xu.
          </p>
          <button
            type="button"
            className="glass-cta"
            disabled={wallet.coins < CHEST_COST_COINS}
            onClick={onOpenChest}
          >
            Mở rương ({CHEST_COST_COINS} Xu)
          </button>
        </section>
      </div>

      {/* Quests + Shop */}
      <div className="bento-main">
        <section className="glass-bento card-pad">
          <div className="section-head">
            <h3>Cửa Hàng Cờ Úp (Chuẩn giá PRD & Quy đổi Xu)</h3>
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
            {slotItems.map((item) => {
              const owned = wallet.owned.includes(item.id);
              const equipped = wallet.equipped[item.slot] === item.id;
              return (
                <div key={item.id} className={`shop-card${equipped ? ' equipped' : ''}`}>
                  <div className="swatch-row">
                    {item.slot === 'avatarFrame' && item.id !== 'none' ? (
                      <span className="mascot-preview">
                        <MascotEmblem frame={item.id as WalletState['equipped']['avatarFrame']} size={18} />
                      </span>
                    ) : (
                      item.swatches.map((hex) => (
                        <span
                          key={hex}
                          className="swatch-preview"
                          style={{ background: hex }}
                        />
                      ))
                    )}
                    <span className="glass-dot-tag" style={{ marginLeft: 'auto' }}>
                      {item.tierLabel ?? item.rarity}
                    </span>
                  </div>
                  <strong>{item.name}</strong>
                  <p className="hint-note" style={{ margin: '2px 0 8px' }}>
                    {item.description}
                  </p>
                  {equipped ? (
                    <button type="button" className="glass-btn" disabled>
                      Đang trang bị
                    </button>
                  ) : owned ? (
                    <button
                      type="button"
                      className="glass-cta"
                      onClick={() => onEquipItem(item.slot, item.id)}
                    >
                      Trang bị
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="glass-btn"
                      onClick={() => onBuyItem(item.id)}
                    >
                      Mở khóa · {item.price} {item.currency === 'coins' ? 'Xu' : 'Ngọc'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        <section className="glass-bento card-pad">
          <div className="section-head">
            <h3>Nhiệm Vụ Hằng Ngày</h3>
          </div>
          <div className="quest-list">
            {wallet.quests.map((q) => {
              const pct = Math.min(100, Math.round((q.progress / q.target) * 100));
              const ready = !q.claimed && q.progress >= q.target;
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
                      +{q.rewardCoins} Xu · +{q.rewardGems} Ngọc
                    </span>
                    <button
                      type="button"
                      className={ready ? 'glass-cta slim' : 'glass-btn slim'}
                      disabled={!ready}
                      onClick={() => onClaimQuest(q.id)}
                    >
                      {q.claimed ? 'Đã nhận' : ready ? 'Nhận' : 'Đang làm'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {lastChestReward && (
        <div className="modal-backdrop" onClick={onDismissChestReward}>
          <div className="glass-modal modal-card" style={{ textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 8px' }}>Mở Rương Thành Công</h3>
            <p className="hint-note" style={{ fontSize: 14, marginBottom: 14 }}>
              {lastChestReward.label}
            </p>
            <button type="button" className="glass-cta" onClick={onDismissChestReward}>
              Nhận quà
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

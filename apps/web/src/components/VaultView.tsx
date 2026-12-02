import React, { useState } from 'react';
import {
  CHEST_COST_COINS,
  CHEST_DROP_RATES,
  DAILY_STREAK_REWARDS,
  PRO_COMPARISON_ROWS,
  PRO_PLANS,
  SHOP_CATALOG,
  WEEKLY_GOAL_TEMPLATES,
  type ChestReward,
  type CosmeticSlot,
  type WalletState,
} from '@co-up/game-core';
import { IconCrown, IconVault, MascotEmblem } from './Icons.js';

interface VaultViewProps {
  wallet: WalletState;
  serverStatus: 'unknown' | 'online' | 'offline';
  lastChestReward: ChestReward | null;
  onDismissChestReward: () => void;
  onCheckin: () => void;
  onClaimQuest: (questId: string) => void;
  onClaimWeeklyQuest: (questId: string) => void;
  onOpenChest: () => void;
  onBuyItem: (itemId: string) => void;
  onEquipItem: (slot: CosmeticSlot, itemId: string) => void;
  onActivatePlan: (planId: 'pro-monthly' | 'pro-yearly' | 'ad-free') => void;
  onOpenProfile: () => void;
}

const SLOT_TABS: Array<{ id: CosmeticSlot; label: string }> = [
  { id: 'boardSkin', label: 'Bàn cờ' },
  { id: 'pieceSkin', label: 'Quân cờ' },
  { id: 'avatarFrame', label: 'Huy hiệu linh vật' },
  { id: 'captureEffect', label: 'Hiệu ứng' },
];

export const VaultView: React.FC<VaultViewProps> = ({
  wallet,
  serverStatus,
  lastChestReward,
  onDismissChestReward,
  onCheckin,
  onClaimQuest,
  onClaimWeeklyQuest,
  onOpenChest,
  onBuyItem,
  onEquipItem,
  onActivatePlan,
  onOpenProfile,
}) => {
  const [slotTab, setSlotTab] = useState<CosmeticSlot>('boardSkin');
  const [pendingPlanId, setPendingPlanId] = useState<'pro-monthly' | 'pro-yearly' | 'ad-free' | null>(null);
  const hasCloudAccount = Boolean(wallet.accountName);
  const isOnline = serverStatus === 'online';
  const pendingPlan = pendingPlanId ? PRO_PLANS.find((p) => p.id === pendingPlanId) ?? null : null;
  const slotItems = SHOP_CATALOG.filter((i) => i.slot === slotTab);
  const weeklyQuests =
    wallet.weeklyQuests && wallet.weeklyQuests.length > 0
      ? wallet.weeklyQuests
      : WEEKLY_GOAL_TEMPLATES.map((q) => ({ ...q, progress: 0, claimed: false }));
  const unownedShopCount = SHOP_CATALOG.filter(
    (item) => item.price > 0 && !wallet.owned.includes(item.id),
  ).length;

  return (
    <div className="page-section stack-gap">
      {/* 3-Col Bento KPI Summary */}
      <div className="bento-kpis">
        <div className="glass-bento kpi-card">
          <div className="kpi-head">
            <span>Xu Vàng</span>
            <span className="dot" style={{ background: 'var(--amber)' }} />
          </div>
          <strong className="kpi-val">{wallet.coins.toLocaleString('vi-VN')}</strong>
          <div className="kpi-foot">
            <span>Kiếm từ ván đấu, giải thế cờ mới, điểm danh & nhiệm vụ</span>
          </div>
        </div>

        <div className="glass-bento kpi-card">
          <div className="kpi-head">
            <span>Ngọc Bích</span>
            <span className="dot" style={{ background: 'var(--primary)' }} />
          </div>
          <strong className="kpi-val">{wallet.gems.toLocaleString('vi-VN')}</strong>
          <div className="kpi-foot">
            <span>Kiếm từ điểm danh 7 ngày, nhiệm vụ ngày/tuần & Rương</span>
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
                ? `Đã gắn tài khoản đám mây @${wallet.accountName}`
                : 'Tài khoản khách — cần sao lưu đám mây trong Hồ sơ'}
            </span>
          </div>
        </div>
      </div>

      {/* Gói Pro & Gỡ Quảng Cáo */}
      <section className="glass-bento card-pad stack-gap">
        <div className="section-head" style={{ marginBottom: 0 }}>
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
                : 'Chọn gói phù hợp'}
          </span>
        </div>

        <div className="glass-bento ranked-gate-box">
          <div className="mode-elo-head">
            <strong>Trạng thái hiện tại: Bản web chưa bật quảng cáo & chưa thu phí thật</strong>
            <span className="glass-dot-tag compact">Xem trước · 0đ</span>
          </div>
          <span className="hint-note">
            Mức giá VND là bảng giá niêm yết dự kiến khi mở cổng thanh toán. Hiện tại bạn có thể bật chế độ Xem trước (0đ) để kiểm thử Huy hiệu Pro trên Hồ sơ/Bàn đấu và quà Linh Vật Hoàng Long; quyền miễn quảng cáo sẽ tự áp dụng khi hệ thống quảng cáo ra mắt.
          </span>
        </div>

        {!hasCloudAccount && (
          <div className="glass-bento ranked-gate-box">
            <div className="mode-elo-head">
              <strong>Yêu cầu sao lưu đám mây trước khi kích hoạt gói</strong>
              <button type="button" className="glass-btn slim" onClick={onOpenProfile}>
                Tạo tài khoản & Mã khôi phục
              </button>
            </div>
            <span className="hint-note">
              Bạn đang dùng tài khoản khách lưu cục bộ. Cần tạo tài khoản có Email/Mã khôi phục trong mục Hồ sơ để gắn gói Pro/Gỡ QC, Xu/Ngọc và vật phẩm an toàn khi đổi máy.
            </span>
          </div>
        )}

        <div className="shop-grid">
          {PRO_PLANS.map((plan) => {
            const hasPro = wallet.proPlan === 'monthly' || wallet.proPlan === 'yearly';
            const isActive =
              (plan.id === 'pro-monthly' && wallet.proPlan === 'monthly') ||
              (plan.id === 'pro-yearly' && wallet.proPlan === 'yearly') ||
              (plan.id === 'ad-free' && wallet.adFree && !hasPro);
            const includedByPro = plan.id === 'ad-free' && hasPro;
            const disabled = Boolean(isActive || includedByPro);
            return (
              <div key={plan.id} className={`shop-card${isActive ? ' equipped' : ''}`}>
                <div className="section-head" style={{ marginBottom: 4 }}>
                  <strong>{plan.name}</strong>
                  <span className="glass-dot-tag">
                    <span
                      className="dot"
                      style={{ background: disabled ? 'var(--green)' : 'var(--primary)' }}
                    />
                    {plan.badge}
                  </span>
                </div>
                <strong style={{ fontSize: 16 }}>Niêm yết: {plan.priceLabel}</strong>
                <span className="hint-note" style={{ fontSize: 11.5 }}>
                  Hiện tại: Chế độ xem trước 0đ (chưa gắn cổng thanh toán)
                </span>
                <ul className="perk-list">
                  {plan.perks.map((pk) => (
                    <li key={pk}>{pk}</li>
                  ))}
                </ul>
                <button
                  type="button"
                  className={disabled || !hasCloudAccount || !isOnline ? 'glass-btn' : 'glass-cta'}
                  disabled={disabled || (hasCloudAccount && !isOnline)}
                  onClick={() => {
                    if (!hasCloudAccount) {
                      onOpenProfile();
                      return;
                    }
                    if (!isOnline) return;
                    setPendingPlanId(plan.id);
                  }}
                >
                  {isActive
                    ? 'Đang kích hoạt (Xem trước)'
                    : includedByPro
                      ? 'Đã bao gồm trong gói Pro'
                      : !hasCloudAccount
                        ? 'Sao lưu TK đám mây để kích hoạt'
                        : !isOnline
                          ? 'Cần trực tuyến để đồng bộ gói'
                          : 'Dùng thử xem trước (0đ)'}
                </button>
              </div>
            );
          })}
        </div>

        <div>
          <h4 style={{ margin: '4px 0 8px', fontSize: 13.5 }}>So Sánh Quyền Lợi Thực Tế Hiện Tại</h4>
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th>Quyền lợi</th>
                  <th>Miễn phí</th>
                  <th>Gỡ QC (niêm yết 99.000đ)</th>
                  <th>Pro (niêm yết từ 29.000đ/tháng)</th>
                </tr>
              </thead>
              <tbody>
                {PRO_COMPARISON_ROWS.map((row) => (
                  <tr key={row.feature}>
                    <td>{row.feature}</td>
                    <td>{row.free}</td>
                    <td>{row.adFree}</td>
                    <td>
                      <strong>{row.pro}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Check-in + Mystery Chest (with full published odds) */}
      <div className="grid-2">
        <section className="glass-bento card-pad">
          <div className="section-head">
            <h3>
              Điểm Danh 7 Ngày · Chuỗi {wallet.checkinStreak} ngày
            </h3>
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
              const collected =
                d.day <= (wallet.checkinStreak % 7 || (wallet.checkinStreak > 0 ? 7 : 0));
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
            <IconVault size={28} />
          </div>
          <h3 style={{ margin: '4px 0 4px' }}>Rương Kỳ Thủ May Mắn</h3>
          <p className="hint-note" style={{ margin: '0 0 8px' }}>
            Tỉ lệ công khai trước khi mở (tổng 100%):
          </p>
          <div className="drop-rate-list">
            {CHEST_DROP_RATES.map((rate) => (
              <div key={rate.kind} className="drop-rate-row">
                <span>
                  <strong>{rate.chancePct}%</strong> · {rate.label}
                </span>
              </div>
            ))}
          </div>
          {unownedShopCount === 0 && (
            <p className="hint-note" style={{ marginTop: 6 }}>
              Bạn đã sở hữu đủ vật phẩm Cửa hàng — phần 30% vật phẩm chuyển sang Ngọc (tổng 65% Ngọc / 35% Xu).
            </p>
          )}
          <button
            type="button"
            className="glass-cta"
            style={{ marginTop: 10 }}
            disabled={wallet.coins < CHEST_COST_COINS}
            onClick={onOpenChest}
          >
            Mở rương ({CHEST_COST_COINS} Xu)
          </button>
        </section>
      </div>

      {/* Connected 3-Stage Weekly Journey */}
      <section className="glass-bento card-pad">
        <div className="section-head">
          <div>
            <h3>Hành Trình Mục Tiêu Tuần (3 Chặng)</h3>
            <p className="hint-note" style={{ marginTop: 2 }}>
              Kết nối 3 hoạt động trong tuần: Luyện Cờ Thế mới → Thắng Bot nâng cấp → Ra trận Xếp hạng.
            </p>
          </div>
          <span className="glass-dot-tag compact">
            {weeklyQuests.filter((q) => q.progress >= q.target).length}/{weeklyQuests.length} chặng đạt
          </span>
        </div>
        <div className="weekly-journey-grid">
          {weeklyQuests.map((q) => {
            const pct = Math.min(100, Math.round((q.progress / q.target) * 100));
            const ready = !q.claimed && q.progress >= q.target;
            return (
              <div key={q.id} className={`weekly-stage-card${q.claimed ? ' claimed' : ''}`}>
                <div className="quest-title">
                  <strong>{q.title}</strong>
                  <span className="hint-note">
                    {q.progress}/{q.target}
                  </span>
                </div>
                <p className="hint-note" style={{ margin: '4px 0 8px' }}>
                  {q.description}
                </p>
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${pct}%` }} />
                </div>
                <div className="section-head" style={{ marginTop: 10, marginBottom: 0 }}>
                  <span className="hint-note">
                    +{q.rewardCoins} Xu · +{q.rewardGems} Ngọc
                  </span>
                  <button
                    type="button"
                    className={ready ? 'glass-cta slim' : 'glass-btn slim'}
                    disabled={!ready}
                    onClick={() => onClaimWeeklyQuest(q.id)}
                  >
                    {q.claimed ? 'Đã nhận' : ready ? 'Nhận thưởng' : 'Đang làm'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Shop + Daily Quests */}
      <div className="bento-main">
        <section className="glass-bento card-pad">
          <div className="section-head">
            <div>
              <h3>Cửa Hàng Trang Trí</h3>
              <p className="hint-note" style={{ marginTop: 2 }}>
                Mỗi vật phẩm dùng đúng 1 đơn vị giá (Xu Vàng hoặc Ngọc Bích kiếm trong game, không thu phí VND riêng lẻ và không quy đổi Xu ↔ Ngọc). Ngọc kiếm từ Điểm danh 7 ngày, Nhiệm vụ ngày/tuần, Rương Kỳ Thủ và Giải Swiss.
              </p>
            </div>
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
                        <MascotEmblem
                          frame={item.id as WalletState['equipped']['avatarFrame']}
                          size={18}
                        />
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
                      {equipped ? 'Đang dùng' : owned ? 'Đã sở hữu' : item.rarity}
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
                      Mở khóa · {item.price.toLocaleString('vi-VN')}{' '}
                      {item.currency === 'coins' ? 'Xu' : 'Ngọc'}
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

      {pendingPlan && (
        <div className="modal-backdrop" onClick={() => setPendingPlanId(null)}>
          <div className="glass-modal modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 8px' }}>Xác nhận kích hoạt bản xem trước (0đ)</h3>
            <p className="hint-note" style={{ fontSize: 13.5, margin: '0 0 10px' }}>
              Gói chọn: <strong>{pendingPlan.name}</strong> (giá niêm yết dự kiến: {pendingPlan.priceLabel}).
              Tài khoản nhận quyền lợi: <strong>@{wallet.accountName}</strong>.
            </p>
            <p className="hint-note" style={{ fontSize: 12.5, margin: '0 0 14px' }}>
              Bản web hiện <strong>chưa kết nối cổng thanh toán thu phí thật (0đ)</strong> và{' '}
              <strong>chưa bật quảng cáo</strong>.{' '}
              {pendingPlan.id === 'ad-free'
                ? 'Gói Gỡ Quảng Cáo Vĩnh Viễn hiện chưa có hiệu ứng hiển thị ngay trên bản web và không gồm Huy hiệu Pro hay Linh Vật Hoàng Long — hệ thống chỉ ghi nhận quyền miễn quảng cáo trọn đời cho tài khoản này khi hệ thống quảng cáo ra mắt.'
                : pendingPlan.id === 'pro-monthly'
                  ? 'Quyền lợi hiệu lực ngay: Huy hiệu Hội viên Pro Tháng trên Hồ sơ & Bàn đấu (không gồm quà Linh Vật Hoàng Long). Quyền miễn quảng cáo sẽ tự áp dụng khi hệ thống quảng cáo ra mắt.'
                  : 'Quyền lợi hiệu lực ngay: Huy hiệu Hội viên Pro Năm trên Hồ sơ & Bàn đấu và tặng ngay Huy hiệu Linh Vật Hoàng Long (trị giá 35 Ngọc) vào Kho vật phẩm. Quyền miễn quảng cáo sẽ tự áp dụng khi hệ thống quảng cáo ra mắt.'}
            </p>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="glass-btn"
                onClick={() => setPendingPlanId(null)}
              >
                Để sau
              </button>
              <button
                type="button"
                className="glass-cta"
                onClick={() => {
                  const chosen = pendingPlan.id;
                  setPendingPlanId(null);
                  onActivatePlan(chosen);
                }}
              >
                Kích hoạt xem trước (0đ)
              </button>
            </div>
          </div>
        </div>
      )}

      {lastChestReward && (
        <div className="modal-backdrop" onClick={onDismissChestReward}>
          <div
            className="glass-modal modal-card"
            style={{ textAlign: 'center' }}
            onClick={(e) => e.stopPropagation()}
          >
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

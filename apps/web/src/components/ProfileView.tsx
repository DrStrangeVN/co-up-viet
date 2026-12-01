import React, { useState } from 'react';
import { SHOP_CATALOG, getRankTier, type PlayerProfile, type WalletState } from '@co-up/game-core';
import { AvatarWithFrame, RankBadge } from './RankBadge.js';

interface ProfileViewProps {
  profile: PlayerProfile;
  wallet: WalletState;
  serverUrl: string;
  serverStatus: 'unknown' | 'online' | 'offline';
  serverLatencyMs: number | null;
  boardView: '2d' | '3d';
  colorMode: 'auto' | 'light' | 'dark';
  glassTr: number;
  showViSub: boolean;
  showEvalBar: boolean;
  muted: boolean;
  onChangeName: (name: string) => void;
  onLoginAccount: (username: string, pin: string) => Promise<void>;
  onSaveServerUrl: (url: string) => Promise<void>;
  onChangeBoardView: (v: '2d' | '3d') => void;
  onChangeColorMode: (m: 'auto' | 'light' | 'dark') => void;
  onChangeGlassTr: (v: number) => void;
  onToggleViSub: (v: boolean) => void;
  onToggleEvalBar: (v: boolean) => void;
  onToggleMuted: (v: boolean) => void;
  onEquipBoardSkin: (itemId: string) => void;
  onOpenVault: () => void;
}

const GLASS_PRESETS = [
  { label: 'Crystal 86%', val: 0.86 },
  { label: 'Clear 74%', val: 0.74 },
  { label: 'Loon 56%', val: 0.56 },
  { label: 'Solid 0%', val: 0.0 },
];

export const ProfileView: React.FC<ProfileViewProps> = ({
  profile,
  wallet,
  serverUrl,
  serverStatus,
  serverLatencyMs,
  boardView,
  colorMode,
  glassTr,
  showViSub,
  showEvalBar,
  muted,
  onChangeName,
  onLoginAccount,
  onSaveServerUrl,
  onChangeBoardView,
  onChangeColorMode,
  onChangeGlassTr,
  onToggleViSub,
  onToggleEvalBar,
  onToggleMuted,
  onEquipBoardSkin,
  onOpenVault,
}) => {
  const [nameDraft, setNameDraft] = useState(profile.name);
  const [urlDraft, setUrlDraft] = useState(serverUrl);
  const [usernameDraft, setUsernameDraft] = useState(wallet.accountName ?? '');
  const [pinDraft, setPinDraft] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [serverChecking, setServerChecking] = useState(false);
  const [serverMsg, setServerMsg] = useState<string | null>(null);

  const rank = getRankTier(profile.elo);
  const totalGames = profile.wins + profile.draws + profile.losses;
  const winRate = totalGames > 0 ? Math.round((profile.wins / totalGames) * 100) : 0;

  const boardSkins = SHOP_CATALOG.filter((i) => i.slot === 'boardSkin');

  return (
    <div className="page-section grid-2">
      <section className="glass-bento card-pad controls">
        <div className="profile-hero">
          <AvatarWithFrame
            name={profile.name}
            color={profile.avatarColor}
            frame={wallet.equipped.avatarFrame}
            size={60}
          />
          <div style={{ flex: 1 }}>
            <h2 style={{ margin: '0 0 4px' }}>{profile.name}</h2>
            <div className="btn-row">
              <RankBadge elo={profile.elo} />
              <span className="glass-dot-tag">
                <span
                  className="dot"
                  style={{
                    background: wallet.accountName ? 'var(--green)' : 'var(--amber)',
                  }}
                />
                {wallet.accountName ? `@${wallet.accountName}` : 'Tài khoản khách'}
              </span>
            </div>
            <div className="progress-track" style={{ marginTop: 8 }}>
              <div className="progress-fill" style={{ width: `${rank.progressPct}%` }} />
            </div>
            <span className="hint-note">
              {rank.nextElo
                ? `Còn ${rank.pointsToNext} Elo để lên hạng tiếp theo`
                : 'Đã đạt đỉnh cao Kỳ Thánh'}
            </span>
          </div>
        </div>

        <div className="stat-grid">
          <div className="stat-box">
            <strong>{totalGames}</strong>
            <span>Tổng ván</span>
          </div>
          <div className="stat-box">
            <strong>{profile.wins}</strong>
            <span>Thắng</span>
          </div>
          <div className="stat-box">
            <strong>{winRate}%</strong>
            <span>Tỷ lệ thắng</span>
          </div>
        </div>

        <label className="field-label">
          Đổi tên hiển thị
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              className="glass-input input-box"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
            />
            <button
              type="button"
              className="glass-cta"
              style={{ flex: 'none' }}
              onClick={() => onChangeName(nameDraft)}
            >
              Lưu tên
            </button>
          </div>
        </label>

        <div style={{ borderTop: '0.5px solid var(--line)', paddingTop: 12, marginTop: 4 }}>
          <h3 style={{ margin: '0 0 6px' }}>Đăng Nhập & Đồng Bộ Tài Khoản</h3>
          <p className="hint-note" style={{ marginBottom: 8 }}>
            Gắn Elo, Gói Pro, Xu/Ngọc và vật phẩm đã mua vào tài khoản cố định để đồng bộ giữa macOS, iOS, Android và Web.
          </p>
          <div className="stack-gap" style={{ gap: 8 }}>
            <input
              className="glass-input input-box"
              value={usernameDraft}
              placeholder="Tên tài khoản (từ 3 ký tự)…"
              onChange={(e) => setUsernameDraft(e.target.value)}
            />
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                className="glass-input input-box"
                type="password"
                value={pinDraft}
                placeholder="Mã PIN (4–16 ký tự)…"
                onChange={(e) => setPinDraft(e.target.value)}
              />
              <button
                type="button"
                className="glass-cta"
                disabled={authBusy}
                onClick={async () => {
                  setAuthBusy(true);
                  try {
                    await onLoginAccount(usernameDraft, pinDraft);
                    setPinDraft('');
                  } finally {
                    setAuthBusy(false);
                  }
                }}
              >
                {authBusy ? 'Đang xử lý…' : 'Đăng nhập / Tạo'}
              </button>
            </div>
          </div>
        </div>
      </section>

      <section className="glass-bento card-pad controls">
        <h2 style={{ margin: 0 }}>Liquid Glass & Cài Đặt</h2>

        <div>
          <div className="section-head" style={{ marginBottom: 6 }}>
            <span className="hint-note">Độ trong suốt kính ({Math.round(glassTr * 100)}%)</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(glassTr * 100)}
            onChange={(e) => onChangeGlassTr(Number(e.target.value) / 100)}
            style={{ width: '100%' }}
            aria-label="Độ trong suốt Apple Liquid Glass"
          />
          <div className="btn-row" style={{ marginTop: 6 }}>
            {GLASS_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                className={Math.abs(glassTr - p.val) < 0.03 ? 'glass-cta slim' : 'glass-btn slim'}
                onClick={() => onChangeGlassTr(p.val)}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <label className="field-label">
          Mặt bàn cờ
          <select
            className="glass-input input-box"
            value={wallet.equipped.boardSkin}
            onChange={(e) => {
              const id = e.target.value;
              if (wallet.owned.includes(id)) {
                onEquipBoardSkin(id);
              } else {
                onOpenVault();
              }
            }}
          >
            {boardSkins.map((s) => {
              const owned = wallet.owned.includes(s.id);
              const priceLabel = s.priceVnd
                ? `${s.priceVnd.toLocaleString('vi-VN')}đ`
                : `${s.price} ${s.currency === 'gems' ? 'Ngọc' : 'Xu'}`;
              return (
                <option key={s.id} value={s.id}>
                  {s.name} {owned ? '(Đã sở hữu)' : `(${priceLabel} · Mở Kho quà)`}
                </option>
              );
            })}
          </select>
        </label>

        <label className="field-label">
          Góc nhìn bàn cờ
          <select
            className="glass-input input-box"
            value={boardView}
            onChange={(e) => onChangeBoardView(e.target.value as '2d' | '3d')}
          >
            <option value="2d">2D Phẳng (Chuẩn thi đấu nhanh)</option>
            <option value="3d">3D Nổi (Phối cảnh bàn gỗ nổi khối)</option>
          </select>
        </label>

        <label className="field-label">
          Chế độ sáng / tối
          <select
            className="glass-input input-box"
            value={colorMode}
            onChange={(e) => onChangeColorMode(e.target.value as 'auto' | 'light' | 'dark')}
          >
            <option value="auto">Tự động theo thiết bị</option>
            <option value="light">Nền sáng Nordic Frost</option>
            <option value="dark">Nền tối Midnight Glass</option>
          </select>
        </label>

        <label className="check-row">
          <input
            type="checkbox"
            checked={showEvalBar}
            onChange={(e) => onToggleEvalBar(e.target.checked)}
          />
          Hiện thanh đánh giá thế trận (chỉ Bot / Phân tích)
        </label>

        <label className="check-row">
          <input
            type="checkbox"
            checked={showViSub}
            onChange={(e) => onToggleViSub(e.target.checked)}
          />
          Hiện chữ chú thích tiếng Việt nhỏ dưới chữ Hán
        </label>

        <label className="check-row">
          <input
            type="checkbox"
            checked={!muted}
            onChange={(e) => onToggleMuted(!e.target.checked)}
          />
          Âm thanh trống trận & gõ quân cờ
        </label>

        <div style={{ borderTop: '0.5px solid var(--line)', paddingTop: 12, marginTop: 4 }}>
          <label className="field-label">
            Máy chủ Cloudflare Workers
            <input
              className="glass-input input-box"
              value={urlDraft}
              onChange={(e) => setUrlDraft(e.target.value)}
            />
          </label>
          <div className="btn-row" style={{ marginTop: 8 }}>
            <button
              type="button"
              className="glass-cta"
              disabled={serverChecking}
              onClick={async () => {
                setServerChecking(true);
                setServerMsg('Đang kiểm tra kết nối tới máy chủ…');
                try {
                  await onSaveServerUrl(urlDraft);
                  setServerMsg('Đã lưu & xác nhận máy chủ trực tuyến.');
                } catch {
                  setServerMsg('Đã lưu địa chỉ nhưng máy chủ hiện không phản hồi.');
                } finally {
                  setServerChecking(false);
                }
              }}
            >
              {serverChecking ? 'Đang kiểm tra…' : 'Lưu & Kiểm tra kết nối'}
            </button>
            <span className="glass-dot-tag">
              <span
                className="dot"
                style={{
                  background:
                    serverStatus === 'online'
                      ? 'var(--green)'
                      : serverStatus === 'offline'
                        ? 'var(--rose)'
                        : 'var(--muted)',
                }}
              />
              {serverStatus === 'online'
                ? `Trực tuyến${serverLatencyMs !== null ? ` · ${serverLatencyMs}ms` : ''}`
                : serverStatus === 'offline'
                  ? 'Ngoại tuyến'
                  : 'Đang kiểm tra'}
            </span>
          </div>
          {serverMsg && (
            <p className="hint-note" style={{ marginTop: 6 }}>
              {serverMsg}
            </p>
          )}
        </div>
      </section>
    </div>
  );
};

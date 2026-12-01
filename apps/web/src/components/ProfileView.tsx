import React, { useState } from 'react';
import {
  NORMAL_GAMES_FOR_RANKED,
  RANK_TIERS,
  SHOP_CATALOG,
  getEloKFactor,
  getRankTier,
  isRankedUnlocked,
  type PlayerProfile,
  type WalletState,
} from '@co-up/game-core';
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

  const coUp = profile.ratings?.co_up ?? {
    elo: profile.elo,
    wins: profile.wins,
    losses: profile.losses,
    draws: profile.draws,
    rankedGames: profile.wins + profile.losses + profile.draws,
    placementRemaining: Math.max(0, 10 - (profile.wins + profile.losses + profile.draws)),
  };
  const coTuong = profile.ratings?.co_tuong ?? {
    elo: 1200,
    wins: 0,
    losses: 0,
    draws: 0,
    rankedGames: 0,
    placementRemaining: 10,
  };

  const coUpRank = getRankTier(coUp.elo);
  const coTuongRank = getRankTier(coTuong.elo);
  const coUpK = getEloKFactor(coUp.elo, coUp.rankedGames);
  const coTuongK = getEloKFactor(coTuong.elo, coTuong.rankedGames);
  const coUpChamp = profile.championTitles?.find((c) => c.gameMode === 'co_up')?.label ?? null;
  const coTuongChamp = profile.championTitles?.find((c) => c.gameMode === 'co_tuong')?.label ?? null;

  const totalGames = coUp.wins + coUp.draws + coUp.losses + coTuong.wins + coTuong.draws + coTuong.losses;
  const totalWins = coUp.wins + coTuong.wins;
  const winRate = totalGames > 0 ? Math.round((totalWins / totalGames) * 100) : 0;
  const normalGames = profile.normalGamesPlayed ?? 0;
  const unlockedRanked = profile.rankedUnlocked ?? isRankedUnlocked(normalGames);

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
              <RankBadge elo={coUp.elo} championLabel={coUpChamp} />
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
              <div className="progress-fill" style={{ width: `${coUpRank.progressPct}%` }} />
            </div>
            <span className="hint-note">
              {coUpRank.eloToNext !== null
                ? `Cờ Úp: còn ${coUpRank.eloToNext} Elo lên ${RANK_TIERS[coUpRank.tier.index + 1]?.name ?? 'hạng kế'}`
                : 'Cờ Úp: Đã đạt đỉnh cao Kỳ Thánh'}
            </span>
          </div>
        </div>

        <div className="dual-mode-elo-grid">
          <div className="mode-elo-card">
            <div className="mode-elo-head">
              <strong>Elo Cờ Úp</strong>
              <span className="glass-dot-tag compact">K={coUpK}</span>
            </div>
            <RankBadge elo={coUp.elo} championLabel={coUpChamp} />
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${coUpRank.progressPct}%` }} />
            </div>
            <span className="hint-note">
              {coUp.wins}T / {coUp.draws}H / {coUp.losses}B ·{' '}
              {coUp.placementRemaining > 0
                ? `Định rank còn ${coUp.placementRemaining}/10 trận (K=40)`
                : coUpRank.eloToNext !== null
                  ? `Còn ${coUpRank.eloToNext} Elo thăng hạng`
                  : 'Đỉnh cao Kỳ Thánh'}
            </span>
          </div>

          <div className="mode-elo-card">
            <div className="mode-elo-head">
              <strong>Elo Cờ Tướng</strong>
              <span className="glass-dot-tag compact">K={coTuongK}</span>
            </div>
            <RankBadge elo={coTuong.elo} championLabel={coTuongChamp} />
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${coTuongRank.progressPct}%` }} />
            </div>
            <span className="hint-note">
              {coTuong.wins}T / {coTuong.draws}H / {coTuong.losses}B ·{' '}
              {coTuong.placementRemaining > 0
                ? `Định rank còn ${coTuong.placementRemaining}/10 trận (K=40)`
                : coTuongRank.eloToNext !== null
                  ? `Còn ${coTuongRank.eloToNext} Elo thăng hạng`
                  : 'Đỉnh cao Kỳ Thánh'}
            </span>
          </div>
        </div>

        <div className="glass-bento ranked-gate-box">
          <div className="mode-elo-head">
            <strong>Điều kiện đấu Ranked</strong>
            <span className="glass-dot-tag compact">
              <span
                className="dot"
                style={{ background: unlockedRanked ? 'var(--green)' : 'var(--amber)' }}
              />
              {unlockedRanked
                ? `Đã mở khóa (${normalGames}/${NORMAL_GAMES_FOR_RANKED}+)`
                : `${normalGames}/${NORMAL_GAMES_FOR_RANKED} ván thường`}
            </span>
          </div>
          <span className="hint-note">
            {unlockedRanked
              ? 'Tài khoản đủ điều kiện vào hàng chờ Ranked tính Elo cho cả Cờ Úp & Cờ Tướng.'
              : `Hoàn thành thêm ${Math.max(0, NORMAL_GAMES_FOR_RANKED - normalGames)} ván thường (Đấu Bot hoặc Phòng Tùy chọn) để mở khóa ghép cặp Ranked.`}
          </span>
        </div>

        <div className="stat-grid">
          <div className="stat-box">
            <strong>{totalGames}</strong>
            <span>Ván Ranked</span>
          </div>
          <div className="stat-box">
            <strong>{totalWins}</strong>
            <span>Tổng thắng</span>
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

      <section className="glass-bento card-pad" style={{ gridColumn: '1 / -1' }}>
        <div className="section-head" style={{ marginBottom: 10 }}>
          <div>
            <h2 style={{ margin: 0 }}>Hệ Thống 9 Bậc Xưng Danh & Hệ Số K</h2>
            <p className="hint-note" style={{ marginTop: 4 }}>
              Điểm khởi đầu 1200 · 10 ván đầu (Định rank): K=40 · Elo &lt;1600: K=32 · 1600–1999: K=24 · ≥2000: K=16
            </p>
          </div>
          {profile.championTitles && profile.championTitles.length > 0 && (
            <div className="btn-row">
              {profile.championTitles.map((c) => (
                <span
                  key={`${c.seasonNumber}-${c.gameMode}`}
                  className="glass-dot-tag champion-crown-tag"
                >
                  ♛ {c.label} ({c.gameMode === 'co_tuong' ? 'Cờ Tướng' : 'Cờ Úp'})
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="rank-ladder-grid">
          {RANK_TIERS.map((tier) => (
            <div key={tier.id} className="rank-tier-row">
              <div className="rank-tier-head">
                <span className={`glass-dot-tag compact rank-mat-${tier.material}`}>
                  <span className="rank-emblem-char" style={{ color: tier.color }}>
                    {tier.badge}
                  </span>
                  <strong>{tier.name}</strong>
                </span>
                <span className="hint-note">
                  {tier.nextElo === null
                    ? `≥ ${tier.minElo}`
                    : tier.minElo === 0
                      ? `< ${tier.nextElo}`
                      : `${tier.minElo}–${tier.nextElo - 1}`}
                </span>
              </div>
              <div className="hint-note" style={{ marginTop: 4 }}>
                {tier.emblemLabel} · {tier.meaning}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};

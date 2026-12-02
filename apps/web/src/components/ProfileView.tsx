import React, { useEffect, useState } from 'react';
import {
  BOT_LEVEL_LABELS,
  CO_UP_PUZZLES,
  GAME_MODE_LABELS,
  NORMAL_GAMES_FOR_RANKED,
  RANK_TIERS,
  SHOP_CATALOG,
  getEloKFactor,
  getRankTier,
  isRankedUnlocked,
  normalizeSolvedPuzzles,
  type PersonalMatchRecord,
  type PlayerProfile,
  type PlayerRetentionStats,
  type WalletState,
} from '@co-up/game-core';
import { AvatarWithFrame, RankBadge } from './RankBadge.js';

interface ProfileViewProps {
  profile: PlayerProfile;
  wallet: WalletState;
  retentionStats: PlayerRetentionStats;
  solvedPuzzles: string[];
  localMatches: PersonalMatchRecord[];
  avatarColors: readonly string[];
  serverUrl: string;
  serverStatus: 'unknown' | 'online' | 'offline';
  serverLatencyMs: number | null;
  boardView: '2d' | '3d';
  colorMode: 'auto' | 'light' | 'dark';
  glassTr: number;
  showViSub: boolean;
  showEvalBar: boolean;
  muted: boolean;
  recoveryCodeNotice: string | null;
  onDismissRecoveryCode: () => void;
  onCopyText: (label: string, text: string) => void;
  onChangeName: (name: string) => void;
  onChangeAvatarColor: (color: string) => void;
  onLoginAccount: (username: string, pin: string, email?: string) => Promise<void>;
  onChangePin: (username: string, oldPin: string, newPin: string) => Promise<boolean>;
  onSetupRecovery: (input: {
    username: string;
    pin: string;
    email?: string;
    regenerateCode?: boolean;
  }) => Promise<boolean>;
  onRecoverAccount: (input: {
    username: string;
    email?: string;
    recoveryCode: string;
    newPin: string;
  }) => Promise<boolean>;
  onBackupNow: () => Promise<void>;
  onLogoutAccount: () => void;
  onOpenLocalReplay: (record: PersonalMatchRecord) => void;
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

function formatBackupTime(ts?: number | null): string {
  if (!ts) return 'Chưa sao lưu';
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60_000));
  if (diffMin < 1) return 'Vừa xong';
  if (diffMin < 60) return `${diffMin} phút trước`;
  const hrs = Math.floor(diffMin / 60);
  if (hrs < 24) return `${hrs} giờ trước`;
  return `${Math.floor(hrs / 24)} ngày trước`;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  profile,
  wallet,
  retentionStats,
  solvedPuzzles,
  localMatches,
  avatarColors,
  serverUrl,
  serverStatus,
  serverLatencyMs,
  boardView,
  colorMode,
  glassTr,
  showViSub,
  showEvalBar,
  muted,
  recoveryCodeNotice,
  onDismissRecoveryCode,
  onCopyText,
  onChangeName,
  onChangeAvatarColor,
  onLoginAccount,
  onChangePin,
  onSetupRecovery,
  onRecoverAccount,
  onBackupNow,
  onLogoutAccount,
  onOpenLocalReplay,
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
  const [emailDraft, setEmailDraft] = useState(wallet.recoveryEmail ?? '');
  const [oldPinDraft, setOldPinDraft] = useState('');
  const [newPinDraft, setNewPinDraft] = useState('');
  const [pinBusy, setPinBusy] = useState(false);
  const [showChangePin, setShowChangePin] = useState(false);
  const [showRecoverySetup, setShowRecoverySetup] = useState(false);
  const [recoverySetupPin, setRecoverySetupPin] = useState('');
  const [recoverySetupEmail, setRecoverySetupEmail] = useState(wallet.recoveryEmail ?? '');
  const [recoverySetupBusy, setRecoverySetupBusy] = useState(false);

  // Forgot PIN recovery state
  const [showRecoverForm, setShowRecoverForm] = useState(false);
  const [recUsername, setRecUsername] = useState('');
  const [recEmail, setRecEmail] = useState('');
  const [recCode, setRecCode] = useState('');
  const [recNewPin, setRecNewPin] = useState('');
  const [recBusy, setRecBusy] = useState(false);

  const [authBusy, setAuthBusy] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const [serverChecking, setServerChecking] = useState(false);
  const [serverMsg, setServerMsg] = useState<string | null>(null);

  useEffect(() => {
    setNameDraft(profile.name);
  }, [profile.name]);

  useEffect(() => {
    setUsernameDraft(wallet.accountName ?? '');
    setRecoverySetupEmail(wallet.recoveryEmail ?? '');
    if (!wallet.accountName) {
      setShowChangePin(false);
      setShowRecoverySetup(false);
    }
  }, [wallet.accountName, wallet.recoveryEmail]);

  useEffect(() => {
    setUrlDraft(serverUrl);
  }, [serverUrl]);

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
  const coTuongChamp =
    profile.championTitles?.find((c) => c.gameMode === 'co_tuong')?.label ?? null;

  const totalRankedGames =
    coUp.wins + coUp.draws + coUp.losses + coTuong.wins + coTuong.draws + coTuong.losses;
  const serverNormalGames = profile.normalGamesPlayed ?? 0;
  const unlockedRanked = profile.rankedUnlocked ?? isRankedUnlocked(serverNormalGames);
  const solvedCount = normalizeSolvedPuzzles(solvedPuzzles).length;
  const botWinRate =
    retentionStats.botGames > 0
      ? Math.round((retentionStats.botWins / retentionStats.botGames) * 100)
      : 0;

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
              {wallet.proPlan && wallet.proPlan !== 'none' && (
                <span className="glass-dot-tag compact">
                  <span className="dot" style={{ background: 'var(--amber)' }} />
                  Hội viên {wallet.proPlan === 'yearly' ? 'Pro Năm' : 'Pro Tháng'}
                </span>
              )}
              <span className="glass-dot-tag">
                <span
                  className="dot"
                  style={{
                    background: wallet.accountName ? 'var(--green)' : 'var(--amber)',
                  }}
                />
                {wallet.accountName ? `@${wallet.accountName}` : 'Tài khoản khách (chưa sao lưu)'}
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

        {/* Tiến bộ Đấu Bot & Mở khóa Xếp hạng */}
        <div className="glass-bento ranked-gate-box">
          <div className="mode-elo-head">
            <strong>Tiến Bộ Luyện Tập & Mở Khóa Xếp Hạng</strong>
            <span className="glass-dot-tag compact">
              <span
                className="dot"
                style={{ background: unlockedRanked ? 'var(--green)' : 'var(--amber)' }}
              />
              {unlockedRanked
                ? `Đã mở khóa Ranked (${serverNormalGames}/${NORMAL_GAMES_FOR_RANKED}+)`
                : `${serverNormalGames}/${NORMAL_GAMES_FOR_RANKED} ván mở khóa Ranked`}
            </span>
          </div>
          <div className="progress-track" style={{ margin: '6px 0' }}>
            <div
              className="progress-fill"
              style={{
                width: `${Math.min(100, Math.round((serverNormalGames / NORMAL_GAMES_FOR_RANKED) * 100))}%`,
              }}
            />
          </div>
          <span className="hint-note">
            Đấu Bot hoàn thành: <strong>{retentionStats.botGames}</strong> ván ({retentionStats.botWins} thắng · {botWinRate}%)
            {retentionStats.highestBotBeaten
              ? ` · Đã vượt qua ${BOT_LEVEL_LABELS[retentionStats.highestBotBeaten]}`
              : ' · Chưa thắng Bot'}
            .{' '}
            {unlockedRanked
              ? 'Tài khoản đã đủ điều kiện ghép trận Ranked tính Elo.'
              : `Hoàn thành thêm ${Math.max(0, NORMAL_GAMES_FOR_RANKED - serverNormalGames)} ván Bot (khi trực tuyến) hoặc Phòng Tùy chọn để mở khóa Ranked.`}
          </span>
        </div>

        <div className="stat-grid stat-grid-4">
          <div className="stat-box">
            <strong>{retentionStats.currentWinStreak}</strong>
            <span>Chuỗi thắng</span>
          </div>
          <div className="stat-box">
            <strong>{retentionStats.bestWinStreak}</strong>
            <span>Kỷ lục chuỗi</span>
          </div>
          <div className="stat-box">
            <strong>
              {solvedCount}/{CO_UP_PUZZLES.length}
            </strong>
            <span>Cờ Thế</span>
          </div>
          <div className="stat-box">
            <strong>{totalRankedGames}</strong>
            <span>Ván Ranked</span>
          </div>
        </div>

        <label className="field-label" htmlFor="profile-display-name">
          Đổi tên hiển thị
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              id="profile-display-name"
              name="displayName"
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

        <div className="field-label">
          <span>Màu đại diện kỳ thủ</span>
          <div className="avatar-color-row">
            {avatarColors.map((col) => {
              const active = profile.avatarColor.toLowerCase() === col.toLowerCase();
              return (
                <button
                  key={col}
                  type="button"
                  className={`avatar-swatch ${active ? 'active' : ''}`}
                  style={{ background: col }}
                  aria-label={`Chọn màu đại diện ${col}`}
                  aria-pressed={active}
                  onClick={() => onChangeAvatarColor(col)}
                />
              );
            })}
          </div>
        </div>

        {/* Cloud Backup & Account Recovery */}
        <div style={{ borderTop: '0.5px solid var(--line)', paddingTop: 12, marginTop: 4 }}>
          <div className="section-head" style={{ marginBottom: 6 }}>
            <h3 style={{ margin: 0 }}>Sao Lưu Đám Mây & Khôi Phục Tài Khoản</h3>
            {wallet.accountName && (
              <div className="btn-row">
                <button
                  type="button"
                  className="glass-btn slim"
                  disabled={backupBusy || serverStatus !== 'online'}
                  onClick={async () => {
                    setBackupBusy(true);
                    try {
                      await onBackupNow();
                    } finally {
                      setBackupBusy(false);
                    }
                  }}
                >
                  {backupBusy ? 'Đang sao lưu…' : 'Sao lưu ngay'}
                </button>
                <button
                  type="button"
                  className="glass-btn slim"
                  onClick={() => setShowRecoverySetup((v) => !v)}
                >
                  {showRecoverySetup ? 'Ẩn khôi phục' : 'Email & Mã khôi phục'}
                </button>
                <button
                  type="button"
                  className="glass-btn slim"
                  onClick={() => setShowChangePin((v) => !v)}
                >
                  {showChangePin ? 'Ẩn đổi PIN' : 'Đổi mã PIN'}
                </button>
                <button type="button" className="glass-btn slim" onClick={onLogoutAccount}>
                  Đăng xuất
                </button>
              </div>
            )}
          </div>

          <div className="glass-bento cloud-status-box" style={{ marginBottom: 10 }}>
            <div className="mode-elo-head">
              <span className="glass-dot-tag compact">
                <span
                  className="dot"
                  style={{
                    background: wallet.accountName ? 'var(--green)' : 'var(--rose)',
                  }}
                />
                {wallet.accountName
                  ? `Đám mây @${wallet.accountName} · ${formatBackupTime(wallet.cloudBackupAt)}`
                  : 'Chưa sao lưu đám mây (dữ liệu chỉ lưu cục bộ)'}
              </span>
              {wallet.accountName && (
                <span className="hint-note">
                  {wallet.recoveryEmail ? `Email: ${wallet.recoveryEmail}` : 'Chưa gắn email'} ·{' '}
                  {wallet.hasRecoveryCode ? 'Đã có mã khôi phục' : 'Chưa có mã khôi phục'}
                </span>
              )}
            </div>
            <p className="hint-note" style={{ marginTop: 4 }}>
              Đồng bộ Elo, Xu/Ngọc, Gói Pro/Gỡ QC, vật phẩm, Cờ Thế đã giải, chuỗi thắng và lịch sử ván cá nhân lên máy chủ. Khi tạo tài khoản sẽ cấp kèm <strong>Mã khôi phục</strong> phòng trường hợp quên PIN hoặc đổi máy.
            </p>
          </div>

          {recoveryCodeNotice && (
            <div className="recovery-code-banner">
              <div className="mode-elo-head">
                <strong>Lưu lại Mã Khôi Phục của bạn (chỉ hiện 1 lần)</strong>
                <button
                  type="button"
                  className="glass-btn slim"
                  onClick={onDismissRecoveryCode}
                >
                  Đã lưu
                </button>
              </div>
              <div className="recovery-code-value">
                <code>{recoveryCodeNotice}</code>
                <button
                  type="button"
                  className="glass-cta slim"
                  onClick={() => onCopyText('Mã khôi phục tài khoản', recoveryCodeNotice)}
                >
                  Sao chép mã
                </button>
              </div>
              <span className="hint-note">
                Dùng mã này (cùng Email nếu đã gắn) tại mục "Quên mã PIN" để đặt lại PIN và khôi phục toàn bộ vật phẩm/tiến trình.
              </span>
            </div>
          )}

          <form
            className="stack-gap"
            style={{ gap: 8 }}
            onSubmit={async (e) => {
              e.preventDefault();
              setAuthBusy(true);
              try {
                await onLoginAccount(usernameDraft, pinDraft, emailDraft || undefined);
                setPinDraft('');
              } finally {
                setAuthBusy(false);
              }
            }}
          >
            <input
              id="auth-username"
              name="username"
              autoComplete="username"
              className="glass-input input-box"
              value={usernameDraft}
              placeholder="Tên tài khoản (từ 3 ký tự)…"
              onChange={(e) => setUsernameDraft(e.target.value)}
            />
            {!wallet.accountName && (
              <input
                id="auth-email"
                name="email"
                type="email"
                autoComplete="email"
                className="glass-input input-box"
                value={emailDraft}
                placeholder="Email khôi phục (khuyến nghị khi tạo tài khoản)…"
                onChange={(e) => setEmailDraft(e.target.value)}
              />
            )}
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                id="auth-pin"
                name="pin"
                autoComplete="current-password"
                className="glass-input input-box"
                type="password"
                value={pinDraft}
                placeholder="Mã PIN (4–16 ký tự)…"
                onChange={(e) => setPinDraft(e.target.value)}
              />
              <button type="submit" className="glass-cta" disabled={authBusy}>
                {authBusy
                  ? 'Đang xử lý…'
                  : wallet.accountName
                    ? 'Chuyển / Tạo mới'
                    : 'Đăng nhập / Tạo'}
              </button>
            </div>
          </form>

          <div style={{ marginTop: 8 }}>
            <button
              type="button"
              className="glass-btn slim"
              onClick={() => setShowRecoverForm((v) => !v)}
            >
              {showRecoverForm ? 'Đóng khôi phục tài khoản' : 'Quên mã PIN? Khôi phục tài khoản'}
            </button>
          </div>

          {showRecoverForm && (
            <form
              className="stack-gap"
              style={{
                gap: 8,
                marginTop: 10,
                paddingTop: 10,
                borderTop: '0.5px dashed var(--line)',
              }}
              onSubmit={async (e) => {
                e.preventDefault();
                setRecBusy(true);
                try {
                  const ok = await onRecoverAccount({
                    username: recUsername,
                    email: recEmail || undefined,
                    recoveryCode: recCode,
                    newPin: recNewPin,
                  });
                  if (ok) {
                    setRecCode('');
                    setRecNewPin('');
                    setShowRecoverForm(false);
                  }
                } finally {
                  setRecBusy(false);
                }
              }}
            >
              <strong style={{ fontSize: 13 }}>Khôi phục tài khoản & Đặt lại mã PIN</strong>
              <input
                id="rec-username"
                className="glass-input input-box"
                value={recUsername}
                placeholder="Tên tài khoản cần khôi phục…"
                onChange={(e) => setRecUsername(e.target.value)}
              />
              <input
                id="rec-email"
                type="email"
                className="glass-input input-box"
                value={recEmail}
                placeholder="Email khôi phục (bắt buộc nếu tài khoản đã gắn email)…"
                onChange={(e) => setRecEmail(e.target.value)}
              />
              <input
                id="rec-code"
                className="glass-input input-box"
                value={recCode}
                placeholder="Mã khôi phục (VD: COUP-XXXX-XXXX-XXXX)…"
                onChange={(e) => setRecCode(e.target.value.toUpperCase())}
              />
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  id="rec-new-pin"
                  type="password"
                  className="glass-input input-box"
                  value={recNewPin}
                  placeholder="Mã PIN mới (4–16 ký tự)…"
                  onChange={(e) => setRecNewPin(e.target.value)}
                />
                <button type="submit" className="glass-cta" disabled={recBusy}>
                  {recBusy ? 'Đang khôi phục…' : 'Khôi phục & Đặt PIN'}
                </button>
              </div>
            </form>
          )}

          {wallet.accountName && showRecoverySetup && (
            <form
              className="stack-gap"
              style={{
                gap: 8,
                marginTop: 10,
                paddingTop: 10,
                borderTop: '0.5px dashed var(--line)',
              }}
              onSubmit={async (e) => {
                e.preventDefault();
                setRecoverySetupBusy(true);
                try {
                  const ok = await onSetupRecovery({
                    username: wallet.accountName!,
                    pin: recoverySetupPin,
                    email: recoverySetupEmail,
                    regenerateCode: true,
                  });
                  if (ok) {
                    setRecoverySetupPin('');
                    setShowRecoverySetup(false);
                  }
                } finally {
                  setRecoverySetupBusy(false);
                }
              }}
            >
              <strong style={{ fontSize: 13 }}>Cập nhật Email & Tạo Mã Khôi Phục Mới</strong>
              <input
                id="setup-rec-email"
                type="email"
                className="glass-input input-box"
                value={recoverySetupEmail}
                placeholder="Email khôi phục (để trống nếu bỏ gắn)…"
                onChange={(e) => setRecoverySetupEmail(e.target.value)}
              />
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  id="setup-rec-pin"
                  type="password"
                  className="glass-input input-box"
                  value={recoverySetupPin}
                  placeholder="Nhập mã PIN hiện tại để xác nhận…"
                  onChange={(e) => setRecoverySetupPin(e.target.value)}
                />
                <button type="submit" className="glass-cta" disabled={recoverySetupBusy}>
                  {recoverySetupBusy ? 'Đang tạo…' : 'Lưu & Cấp mã mới'}
                </button>
              </div>
            </form>
          )}

          {wallet.accountName && showChangePin && (
            <form
              className="stack-gap"
              style={{
                gap: 8,
                marginTop: 10,
                paddingTop: 10,
                borderTop: '0.5px dashed var(--line)',
              }}
              onSubmit={async (e) => {
                e.preventDefault();
                setPinBusy(true);
                try {
                  const ok = await onChangePin(wallet.accountName!, oldPinDraft, newPinDraft);
                  if (ok) {
                    setOldPinDraft('');
                    setNewPinDraft('');
                    setShowChangePin(false);
                  }
                } finally {
                  setPinBusy(false);
                }
              }}
            >
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <input
                  id="pin-old"
                  name="oldPin"
                  type="password"
                  autoComplete="current-password"
                  className="glass-input input-box"
                  style={{ flex: 1, minWidth: 130 }}
                  value={oldPinDraft}
                  placeholder="PIN hiện tại…"
                  onChange={(e) => setOldPinDraft(e.target.value)}
                />
                <input
                  id="pin-new"
                  name="newPin"
                  type="password"
                  autoComplete="new-password"
                  className="glass-input input-box"
                  style={{ flex: 1, minWidth: 130 }}
                  value={newPinDraft}
                  placeholder="PIN mới (4–16 ký tự)…"
                  onChange={(e) => setNewPinDraft(e.target.value)}
                />
                <button type="submit" className="glass-cta" disabled={pinBusy}>
                  {pinBusy ? 'Đang lưu…' : 'Cập nhật PIN'}
                </button>
              </div>
            </form>
          )}
        </div>
      </section>

      <section className="glass-bento card-pad controls">
        <h2 style={{ margin: 0 }}>Liquid Glass & Cài Đặt</h2>

        <div>
          <div className="section-head" style={{ marginBottom: 6 }}>
            <span className="hint-note">Độ trong suốt kính ({Math.round(glassTr * 100)}%)</span>
          </div>
          <input
            id="pref-glass-tr"
            name="glassTransparency"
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

        <label className="field-label" htmlFor="pref-board-skin">
          Mặt bàn cờ
          <select
            id="pref-board-skin"
            name="boardSkin"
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
              const priceLabel = `${s.price.toLocaleString('vi-VN')} ${s.currency === 'gems' ? 'Ngọc' : 'Xu'}`;
              return (
                <option key={s.id} value={s.id}>
                  {s.name} {owned ? '(Đã sở hữu)' : `(${priceLabel} · Mở Kho quà)`}
                </option>
              );
            })}
          </select>
        </label>

        <label className="field-label" htmlFor="pref-board-view">
          Góc nhìn bàn cờ
          <select
            id="pref-board-view"
            name="boardView"
            className="glass-input input-box"
            value={boardView}
            onChange={(e) => onChangeBoardView(e.target.value as '2d' | '3d')}
          >
            <option value="2d">2D Phẳng (Chuẩn thi đấu nhanh)</option>
            <option value="3d">3D Nổi (Phối cảnh bàn gỗ nổi khối)</option>
          </select>
        </label>

        <label className="field-label" htmlFor="pref-color-mode">
          Chế độ sáng / tối
          <select
            id="pref-color-mode"
            name="colorMode"
            className="glass-input input-box"
            value={colorMode}
            onChange={(e) => onChangeColorMode(e.target.value as 'auto' | 'light' | 'dark')}
          >
            <option value="auto">Tự động theo thiết bị</option>
            <option value="light">Nền sáng Nordic Frost</option>
            <option value="dark">Nền tối Midnight Glass</option>
          </select>
        </label>

        <label className="check-row" htmlFor="pref-show-eval">
          <input
            id="pref-show-eval"
            name="showEvalBar"
            type="checkbox"
            checked={showEvalBar}
            onChange={(e) => onToggleEvalBar(e.target.checked)}
          />
          Hiện thanh đánh giá thế trận (chỉ Bot / Phân tích)
        </label>

        <label className="check-row" htmlFor="pref-show-vi-sub">
          <input
            id="pref-show-vi-sub"
            name="showViSub"
            type="checkbox"
            checked={showViSub}
            onChange={(e) => onToggleViSub(e.target.checked)}
          />
          Hiện chữ chú thích tiếng Việt nhỏ dưới chữ Hán
        </label>

        <label className="check-row" htmlFor="pref-sound-enabled">
          <input
            id="pref-sound-enabled"
            name="soundEnabled"
            type="checkbox"
            checked={!muted}
            onChange={(e) => onToggleMuted(!e.target.checked)}
          />
          Âm thanh trống trận & gõ quân cờ
        </label>

        {/* Personal Match History with Replay */}
        <div style={{ borderTop: '0.5px solid var(--line)', paddingTop: 12, marginTop: 4 }}>
          <h3 style={{ margin: '0 0 8px' }}>Lịch Sử Ván Cá Nhân ({localMatches.length})</h3>
          {localMatches.length === 0 ? (
            <p className="hint-note">
              Chưa có ván hoàn thành nào. Hoàn thành ván đấu với Bot hoặc 2 Người để xem lại biên bản & phân tích tại đây.
            </p>
          ) : (
            <div className="room-list">
              {localMatches.slice(0, 6).map((lm) => {
                const won = lm.winner === lm.playerSide;
                const draw = lm.winner === null;
                return (
                  <div key={lm.id} className="room-item">
                    <div>
                      <strong>{lm.opponentLabel}</strong>
                      <div className="hint-note">
                        {GAME_MODE_LABELS[lm.gameMode]} · {lm.movesCount} nước · {lm.reason}
                      </div>
                    </div>
                    <div className="btn-row" style={{ gap: 6 }}>
                      {lm.replay && (
                        <button
                          type="button"
                          className="glass-btn slim"
                          onClick={() => onOpenLocalReplay(lm)}
                        >
                          Xem lại
                        </button>
                      )}
                      <span className="glass-dot-tag compact">
                        <span
                          className="dot"
                          style={{
                            background: draw
                              ? 'var(--muted)'
                              : won
                                ? 'var(--green)'
                                : 'var(--rose)',
                          }}
                        />
                        {draw ? 'Hòa' : won ? 'Thắng' : 'Thua'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div style={{ borderTop: '0.5px solid var(--line)', paddingTop: 12, marginTop: 4 }}>
          <label className="field-label" htmlFor="pref-server-url">
            Máy chủ Cloudflare Workers
            <input
              id="pref-server-url"
              name="serverUrl"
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
            <h2 style={{ margin: 0 }}>Hệ Thống 9 Bậc Xưng Danh Kỳ Thủ (Thang Elo Duy Nhất)</h2>
            <p className="hint-note" style={{ marginTop: 4 }}>
              Áp dụng thống nhất toàn ứng dụng cho cả Cờ Úp & Cờ Tướng (tách biệt với thang Bot Cấp 1–6). Khởi điểm 1200 · 10 ván đầu: K=40 · Elo &lt;1600: K=32 · 1600–1999: K=24 · ≥2000: K=16.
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

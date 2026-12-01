import React, { useState } from 'react';
import { getRankTier, type PlayerProfile, type WalletState } from '@co-up/game-core';
import { AvatarWithFrame, RankBadge } from './RankBadge.js';

interface ProfileViewProps {
  profile: PlayerProfile;
  wallet: WalletState;
  serverUrl: string;
  serverStatus: 'unknown' | 'online' | 'offline';
  boardView: '2d' | '3d';
  colorMode: 'auto' | 'light' | 'dark';
  showViSub: boolean;
  showEvalBar: boolean;
  muted: boolean;
  onChangeName: (name: string) => void;
  onSaveServerUrl: (url: string) => void;
  onChangeBoardView: (v: '2d' | '3d') => void;
  onChangeColorMode: (m: 'auto' | 'light' | 'dark') => void;
  onToggleViSub: (v: boolean) => void;
  onToggleEvalBar: (v: boolean) => void;
  onToggleMuted: (v: boolean) => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  profile,
  wallet,
  serverUrl,
  serverStatus,
  boardView,
  colorMode,
  showViSub,
  showEvalBar,
  muted,
  onChangeName,
  onSaveServerUrl,
  onChangeBoardView,
  onChangeColorMode,
  onToggleViSub,
  onToggleEvalBar,
  onToggleMuted,
}) => {
  const [nameDraft, setNameDraft] = useState(profile.name);
  const [urlDraft, setUrlDraft] = useState(serverUrl);

  const rank = getRankTier(profile.elo);
  const totalGames = profile.wins + profile.draws + profile.losses;
  const winRate = totalGames > 0 ? Math.round((profile.wins / totalGames) * 100) : 0;

  return (
    <div className="page-section grid-2">
      <section className="card controls">
        <div className="profile-hero">
          <AvatarWithFrame
            name={profile.name}
            color={profile.avatarColor}
            frame={wallet.equipped.avatarFrame}
            size={60}
          />
          <div style={{ flex: 1 }}>
            <h2 style={{ margin: '0 0 4px' }}>{profile.name}</h2>
            <RankBadge elo={profile.elo} />
            <div className="progress-track" style={{ marginTop: 8 }}>
              <div className="progress-fill" style={{ width: `${rank.progressPct}%` }} />
            </div>
            <span className="hint-note">
              {rank.nextElo
                ? `Còn ${rank.pointsToNext} Elo để lên hạng tiếp theo`
                : 'Đã đạt đỉnh cao Kỳ Thánh!'}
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

        <label>
          Đổi tên hiển thị
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              className="input-box"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
            />
            <button
              type="button"
              className="btn primary"
              style={{ flex: 'none' }}
              onClick={() => onChangeName(nameDraft)}
            >
              Lưu tên
            </button>
          </div>
        </label>
      </section>

      <section className="card controls">
        <h2 style={{ margin: 0 }}>Cài Đặt Giao Diện & Máy Chủ</h2>

        <label>
          Góc nhìn bàn cờ
          <select
            value={boardView}
            onChange={(e) => onChangeBoardView(e.target.value as '2d' | '3d')}
          >
            <option value="2d">2D Phẳng (Chuẩn thi đấu nhanh)</option>
            <option value="3d">3D Nổi (Phối cảnh bàn gỗ nổi khối)</option>
          </select>
        </label>

        <label>
          Chế độ sáng / tối
          <select
            value={colorMode}
            onChange={(e) => onChangeColorMode(e.target.value as 'auto' | 'light' | 'dark')}
          >
            <option value="auto">Tự động theo thiết bị</option>
            <option value="light">Nền sáng giấy dó</option>
            <option value="dark">Nền tối dịu mắt</option>
          </select>
        </label>

        <label className="check-row">
          <input
            type="checkbox"
            checked={showEvalBar}
            onChange={(e) => onToggleEvalBar(e.target.checked)}
          />
          Hiện thanh đánh giá thế trận (chế độ Bot / Phân tích)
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
          Âm thanh bàn cờ gỗ & hiệu ứng
        </label>

        <label>
          Máy chủ Cloudflare Workers ({serverStatus === 'online' ? '🟢 Đang kết nối' : '⚪ Offline'})
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              className="input-box"
              value={urlDraft}
              onChange={(e) => setUrlDraft(e.target.value)}
              placeholder="https://co-up-viet.steventri01.workers.dev"
            />
            <button
              type="button"
              className="btn"
              style={{ flex: 'none' }}
              onClick={() => onSaveServerUrl(urlDraft)}
            >
              Kết nối
            </button>
          </div>
        </label>
      </section>
    </div>
  );
};

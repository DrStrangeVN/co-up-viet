import React, { useState } from 'react';
import type { GameMode } from '@co-up/game-core';
import { BrandLogo } from './Icons.js';

interface OnboardingModalProps {
  open: boolean;
  onStart: (choice: { gameMode: GameMode; playMode: 'bot' | 'hotseat'; openGuide?: boolean }) => void;
  onDismiss: () => void;
}

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  open,
  onStart,
  onDismiss,
}) => {
  const [selectedGameMode, setSelectedGameMode] = useState<GameMode>('co_up');
  const [selectedPlayMode, setSelectedPlayMode] = useState<'bot' | 'hotseat'>('bot');

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Chọn thể thức bắt đầu Cờ Úp Việt"
      onClick={onDismiss}
    >
      <div
        className="glass-modal modal-card onboarding-card controls"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="onboarding-head">
          <div className="rail-crest">
            <BrandLogo size={36} />
          </div>
          <div>
            <h2 style={{ margin: 0 }}>Chào mừng đến Cờ Úp Việt</h2>
            <p className="hint-note" style={{ marginTop: 2 }}>
              Chọn nhanh thể thức và vào bàn ngay trong 1 thao tác.
            </p>
          </div>
        </div>

        <div className="stack-gap" style={{ gap: 8 }}>
          <span className="field-label">1. Thể thức cờ</span>
          <div className="onboarding-choice-grid">
            <button
              type="button"
              className={`onboarding-choice${selectedGameMode === 'co_up' ? ' active' : ''}`}
              onClick={() => setSelectedGameMode('co_up')}
            >
              <div className="mode-elo-head">
                <strong>Cờ Úp</strong>
                <span className="glass-dot-tag compact">Mặc định</span>
              </div>
              <span className="hint-note">
                30 quân úp xáo ngẫu nhiên, đi nước đầu tự lật ngửa. Sĩ xuất cung, Tượng vượt hà.
              </span>
            </button>

            <button
              type="button"
              className={`onboarding-choice${selectedGameMode === 'co_tuong' ? ' active' : ''}`}
              onClick={() => setSelectedGameMode('co_tuong')}
            >
              <div className="mode-elo-head">
                <strong>Cờ Tướng</strong>
                <span className="glass-dot-tag compact">Truyền thống</span>
              </div>
              <span className="hint-note">
                32 quân lật ngửa đầy đủ từ đầu theo luật Cờ Tướng cổ điển.
              </span>
            </button>
          </div>
        </div>

        <div className="stack-gap" style={{ gap: 8 }}>
          <span className="field-label">2. Chế độ chơi</span>
          <div className="seg-bar">
            <button
              type="button"
              className={`seg-btn${selectedPlayMode === 'bot' ? ' active' : ''}`}
              onClick={() => setSelectedPlayMode('bot')}
            >
              Đấu Bot (Cấp 1–6)
            </button>
            <button
              type="button"
              className={`seg-btn${selectedPlayMode === 'hotseat' ? ' active' : ''}`}
              onClick={() => setSelectedPlayMode('hotseat')}
            >
              2 Người trên cùng máy
            </button>
          </div>
        </div>

        <div className="stack-gap" style={{ gap: 8, marginTop: 4 }}>
          <button
            type="button"
            className="glass-cta"
            onClick={() =>
              onStart({
                gameMode: selectedGameMode,
                playMode: selectedPlayMode,
              })
            }
          >
            Vào bàn {selectedGameMode === 'co_up' ? 'Cờ Úp' : 'Cờ Tướng'} ngay
          </button>

          {selectedGameMode === 'co_up' && (
            <button
              type="button"
              className="glass-btn"
              onClick={() =>
                onStart({
                  gameMode: 'co_up',
                  playMode: selectedPlayMode,
                  openGuide: true,
                })
              }
            >
              Xem hướng dẫn lật quân 30 giây
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

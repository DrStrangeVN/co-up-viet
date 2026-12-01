import React from 'react';
import {
  GAME_MODE_LABELS,
  sideName,
  type GameAnalysisReport,
  type PlyClassification,
} from '@co-up/game-core';
import { IconClose } from './Icons.js';

interface AnalysisModalProps {
  open: boolean;
  loading: boolean;
  report: GameAnalysisReport | null;
  title?: string;
  onSelectPly: (ply: number) => void;
  onClose: () => void;
}

const CLASS_LABELS: Record<PlyClassification, string> = {
  best: 'Nước hay',
  good: 'Chuẩn xác',
  inaccuracy: 'Chưa tối ưu',
  mistake: 'Sai lầm',
  blunder: 'Sai lầm lớn',
  flip_luck: 'Biến động lật',
};

export const AnalysisModal: React.FC<AnalysisModalProps> = ({
  open,
  loading,
  report,
  title = 'Phân tích sau ván',
  onSelectPly,
  onClose,
}) => {
  if (!open) return null;

  const points = (() => {
    if (!report || report.evalSeries.length === 0) return '';
    const n = report.evalSeries.length;
    const width = 320;
    const height = 74;
    return report.evalSeries
      .map((cp, idx) => {
        const x = n === 1 ? width / 2 : (idx / (n - 1)) * (width - 12) + 6;
        const clamped = Math.max(-1200, Math.min(1200, cp));
        const y = height / 2 - (clamped / 1200) * (height / 2 - 8);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  })();

  const highlightedPlies =
    report?.plies.filter((p) => p.classification !== 'good') ?? [];
  const displayedPlies = highlightedPlies.length > 0 ? highlightedPlies : (report?.plies ?? []);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="glass-bento analysis-modal">
        <div className="section-head" style={{ marginBottom: 8 }}>
          <div>
            <h2 style={{ margin: 0 }}>{title}</h2>
            <p className="hint-note" style={{ margin: '2px 0 0' }}>
              {report ? `${GAME_MODE_LABELS[report.gameMode]} · ` : ''}
              Đánh giá thuần thông tin công khai — tách sai lầm chiến thuật khỏi may rủi lật quân.
            </p>
          </div>
          <button type="button" className="glass-icon-btn" aria-label="Đóng phân tích" onClick={onClose}>
            <IconClose size={16} />
          </button>
        </div>

        {loading ? (
          <p className="hint-note" style={{ padding: '24px 0', textAlign: 'center' }}>
            Đang chạy phân tích thế cờ công khai trong Web Worker...
          </p>
        ) : !report ? (
          <p className="hint-note" style={{ padding: '16px 0' }}>
            Chưa có đủ dữ liệu nước đi để phân tích.
          </p>
        ) : (
          <div className="stack-gap">
            <div className="analysis-summary-grid">
              <div className="analysis-side-card">
                <div className="analysis-side-head">
                  <span className="turn-dot red" />
                  <strong>Đỏ</strong>
                  <span className="analysis-acc">{report.redAccuracy}%</span>
                </div>
                <div className="analysis-counts">
                  <span>Sai lớn: {report.counts.red.blunder}</span>
                  <span>Sai: {report.counts.red.mistake}</span>
                  <span>Lật biến: {report.counts.red.flipLuck}</span>
                </div>
              </div>
              <div className="analysis-side-card">
                <div className="analysis-side-head">
                  <span className="turn-dot black" />
                  <strong>Đen</strong>
                  <span className="analysis-acc">{report.blackAccuracy}%</span>
                </div>
                <div className="analysis-counts">
                  <span>Sai lớn: {report.counts.black.blunder}</span>
                  <span>Sai: {report.counts.black.mistake}</span>
                  <span>Lật biến: {report.counts.black.flipLuck}</span>
                </div>
              </div>
            </div>

            <div className="analysis-chart" aria-label="Biểu đồ ưu thế công khai theo nước đi">
              <svg viewBox="0 0 320 74" width="100%" height="74" preserveAspectRatio="none">
                <line x1="0" y1="37" x2="320" y2="37" stroke="currentColor" strokeOpacity="0.22" strokeDasharray="3 3" />
                {points && (
                  <polyline
                    fill="none"
                    stroke="var(--primary)"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={points}
                  />
                )}
              </svg>
            </div>

            <div>
              <div className="section-head" style={{ marginBottom: 6 }}>
                <strong>
                  {highlightedPlies.length > 0
                    ? `Điểm ngoặt chính (${highlightedPlies.length}/${report.totalPlies} nước)`
                    : `Toàn bộ nước đi (${report.totalPlies} nước)`}
                </strong>
                <span className="hint-note">Nhấn để nhảy tới nước cờ</span>
              </div>
              {displayedPlies.length === 0 ? (
                <p className="hint-note">Chưa có nước đi nào.</p>
              ) : (
                <div className="analysis-ply-list">
                  {displayedPlies.map((item) => (
                    <button
                      key={item.ply}
                      type="button"
                      className="analysis-ply-row"
                      onClick={() => onSelectPly(item.ply)}
                    >
                      <div className="analysis-ply-left">
                        <span className={`turn-dot ${item.side}`} />
                        <div>
                          <div className="analysis-ply-title">
                            #{item.ply} · {sideName(item.side)} · <strong>{item.notation}</strong>
                          </div>
                          <div className="hint-note">{item.note}</div>
                        </div>
                      </div>
                      <span className={`analysis-badge analysis-badge-${item.classification}`}>
                        {CLASS_LABELS[item.classification]}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

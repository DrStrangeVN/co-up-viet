import React from 'react';

interface ReplayBarProps {
  totalPlies: number;
  viewPly: number | null; // null means live (latest)
  onChangePly: (ply: number | null) => void;
}

export const ReplayBar: React.FC<ReplayBarProps> = ({ totalPlies, viewPly, onChangePly }) => {
  if (totalPlies === 0) return null;
  const activePly = viewPly === null ? totalPlies : viewPly;
  const isLive = viewPly === null || viewPly >= totalPlies;

  return (
    <div className="replay-bar" role="group" aria-label="Xem lại nước đi">
      <button
        type="button"
        className="replay-btn"
        disabled={activePly <= 0}
        onClick={() => onChangePly(0)}
        title="Về đầu ván"
      >
        ⏮
      </button>
      <button
        type="button"
        className="replay-btn"
        disabled={activePly <= 0}
        onClick={() => onChangePly(Math.max(0, activePly - 1))}
        title="Nước trước"
      >
        ◀
      </button>
      <span className="replay-status">
        {isLive ? `Hiện tại (${totalPlies})` : `Xem lại: ${activePly}/${totalPlies}`}
      </span>
      <button
        type="button"
        className="replay-btn"
        disabled={isLive}
        onClick={() => {
          const next = activePly + 1;
          onChangePly(next >= totalPlies ? null : next);
        }}
        title="Nước sau"
      >
        ▶
      </button>
      <button
        type="button"
        className="replay-btn"
        disabled={isLive}
        onClick={() => onChangePly(null)}
        title="Về nước mới nhất"
      >
        ⏭
      </button>
    </div>
  );
};

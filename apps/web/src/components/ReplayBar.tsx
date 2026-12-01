import React from 'react';

interface ReplayBarProps {
  totalPlies: number;
  viewPly: number | null;
  onChangePly: (ply: number | null) => void;
  availablePlies?: number[];
}

export function replayPlies(total: number, available?: number[]): number[] {
  return available
    ? [...new Set([...available, total])].filter((ply) => Number.isInteger(ply) && ply >= 0 && ply <= total).sort((a, b) => a - b)
    : Array.from({ length: total + 1 }, (_, ply) => ply);
}

export const ReplayBar: React.FC<ReplayBarProps> = ({ totalPlies, viewPly, onChangePly, availablePlies }) => {
  if (totalPlies === 0) return null;
  const plies = replayPlies(totalPlies, availablePlies);
  const activePly = viewPly ?? totalPlies;
  const previous = plies.filter((ply) => ply < activePly).at(-1);
  const next = plies.find((ply) => ply > activePly);
  const isLive = activePly >= totalPlies;
  return (
    <div className="replay-bar" role="group" aria-label="Xem lại nước đi">
      <button type="button" className="replay-btn" disabled={previous === undefined} onClick={() => onChangePly(plies[0])} aria-label="Về đầu bản ghi" title="Về đầu bản ghi">⏮</button>
      <button type="button" className="replay-btn" disabled={previous === undefined} onClick={() => previous !== undefined && onChangePly(previous)} aria-label="Nước trước" title="Nước trước">◀</button>
      <span className="replay-status" role="status">
        {isLive ? `Hiện tại (${totalPlies})` : `Xem lại: ${activePly}/${totalPlies}`}
        {plies[0] > 0 && <small> · Bản ghi từ lượt {plies[0]}</small>}
      </span>
      <button type="button" className="replay-btn" disabled={next === undefined} onClick={() => next !== undefined && onChangePly(next >= totalPlies ? null : next)} aria-label="Nước sau" title="Nước sau">▶</button>
      <button type="button" className="replay-btn" disabled={isLive} onClick={() => onChangePly(null)} aria-label="Về nước mới nhất" title="Về nước mới nhất">⏭</button>
    </div>
  );
};

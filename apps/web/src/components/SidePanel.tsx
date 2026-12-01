import React from 'react';
import {
  getVisibleHiddenPool,
  pieceChar,
  pieceTypeName,
  sideName,
  type GameState,
  type Piece,
  type Side,
  type ViewerRole,
} from '@co-up/game-core';

interface SidePanelProps {
  side: Side;
  whoLabel: string;
  game: GameState;
  viewer: ViewerRole;
}

export const SidePanel: React.FC<SidePanelProps> = ({ side, whoLabel, game, viewer }) => {
  const isXiangqi = game.gameMode === 'co_tuong';
  const flipped = game.pieces.filter(
    (p) => p.side === side && !p.captured && !p.faceDown && p.type !== 'G',
  );
  const captured = game.pieces
    .filter((p) => p.captured && p.capturedBy === side)
    .sort((a, b) => a.capSeq - b.capSeq);
  const remain = game.pieces.filter((p) => p.side === side && !p.captured).length;
  const hiddenCount = game.pieces.filter(
    (p) => p.side === side && !p.captured && p.faceDown,
  ).length;
  const pool = getVisibleHiddenPool(game.pieces, side, viewer, game.revealMode, game.over);

  const renderChip = (p: Piece) => {
    const mystery =
      p.faceDown &&
      !game.over &&
      (game.revealMode === 'hide' ||
        (game.revealMode === 'capturer' && (viewer === 'spectator' || p.capturedBy !== viewer)) ||
        p.type === null);

    if (mystery || !p.type) {
      return (
        <span key={p.id} className="chip">
          <span className="disc mystery">?</span>
          Quân úp
        </span>
      );
    }

    return (
      <span key={p.id} className="chip">
        <span className={`disc ${p.side}`}>{pieceChar(p.type, p.side)}</span>
        {pieceTypeName(p.type, p.side)}
      </span>
    );
  };

  const poolSummary = (['R', 'H', 'C', 'E', 'A', 'P'] as const)
    .filter((t) => pool[t] > 0)
    .map((t) => `${pieceTypeName(t, side)}×${pool[t]}`)
    .join(' · ');

  return (
    <section className="card side-card">
      <h3>
        <span className={`side-dot ${side}`} />
        {sideName(side)} <span className="who">{whoLabel}</span>
        <span className="remain">
          {isXiangqi ? `Còn ${remain} quân` : `Còn ${remain} quân (${hiddenCount} úp)`}
        </span>
      </h3>

      {!isXiangqi && (
        <div className="prow">
          <span className="lbl">Đã lật</span>
          <div className="chips">
            {flipped.length ? (
              flipped.map((p) => renderChip(p))
            ) : (
              <span className="empty">Chưa lật quân nào</span>
            )}
          </div>
        </div>
      )}

      <div className="prow">
        <span className="lbl">Đã ăn</span>
        <div className="chips">
          {captured.length ? (
            captured.map((p) => renderChip(p))
          ) : (
            <span className="empty">Chưa ăn quân nào</span>
          )}
        </div>
      </div>

      {!isXiangqi && hiddenCount > 0 && (
        <p className="hint-note" style={{ marginTop: 6 }}>
          Quân úp còn ẩn khả dĩ: {poolSummary || '—'}
        </p>
      )}
    </section>
  );
};

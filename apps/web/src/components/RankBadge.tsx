import React from 'react';
import { getRankTier, type AvatarFrameId } from '@co-up/game-core';
import { MascotEmblem } from './Icons.js';

interface RankBadgeProps {
  elo: number;
  compact?: boolean;
}

export const RankBadge: React.FC<RankBadgeProps> = ({ elo, compact = false }) => {
  const rank = getRankTier(elo);
  return (
    <span
      className={`glass-dot-tag${compact ? ' compact' : ''}`}
      title={`${rank.name} (${elo} Elo)`}
    >
      <span className="dot" style={{ background: rank.color }} />
      <span>{rank.name}</span>
      {!compact && <span className="tag-elo">{elo}</span>}
    </span>
  );
};

interface AvatarWithFrameProps {
  name: string;
  color: string;
  frame?: AvatarFrameId;
  size?: number;
}

export const AvatarWithFrame: React.FC<AvatarWithFrameProps> = ({
  name,
  color,
  frame = 'none',
  size = 34,
}) => {
  const letter = (name || '?').trim().slice(0, 1).toUpperCase();
  const hasMascot = frame !== 'none';
  return (
    <div
      className={`avatar-frame frame-${frame}`}
      style={{ width: size, height: size }}
    >
      <div
        className="avatar-core"
        style={{
          background: color,
          fontSize: Math.round(size * 0.42),
        }}
      >
        {letter}
      </div>
      {hasMascot && (
        <span className="avatar-mascot" aria-hidden="true">
          <MascotEmblem frame={frame} size={Math.max(11, Math.round(size * 0.36))} />
        </span>
      )}
    </div>
  );
};

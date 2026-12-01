import React from 'react';
import { getRankTier, type AvatarFrameId } from '@co-up/game-core';

interface RankBadgeProps {
  elo: number;
  compact?: boolean;
}

export const RankBadge: React.FC<RankBadgeProps> = ({ elo, compact = false }) => {
  const rank = getRankTier(elo);
  return (
    <span
      className={`rank-pill${compact ? ' compact' : ''}`}
      style={{
        borderColor: rank.accent,
        background: `linear-gradient(135deg, ${rank.color}22, ${rank.accent}24)`,
        color: 'var(--ink)',
      }}
      title={`${rank.name} (${elo} Elo)`}
    >
      <span
        className="rank-crest"
        style={{ background: rank.color, borderColor: rank.accent }}
      >
        {rank.badge}
      </span>
      <span className="rank-label">{rank.name}</span>
      {!compact && <span className="rank-elo">{elo}</span>}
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
  return (
    <div
      className={`avatar-frame frame-${frame}`}
      style={{ width: size, height: size }}
    >
      <div
        className="avatar-core"
        style={{
          background: color,
          fontSize: Math.round(size * 0.44),
        }}
      >
        {letter}
      </div>
    </div>
  );
};

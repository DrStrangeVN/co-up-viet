import React from 'react';
import type { AvatarFrameId } from '@co-up/game-core';

interface IconProps {
  size?: number;
  className?: string;
}

const baseProps = (size: number, className?: string): React.SVGProps<SVGSVGElement> => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.7,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  className,
  'aria-hidden': true,
});

export const IconBoard: React.FC<IconProps> = ({ size = 17, className }) => (
  <svg {...baseProps(size, className)}>
    <rect x="3" y="3" width="18" height="18" rx="3" />
    <line x1="9" y1="3" x2="9" y2="21" />
    <line x1="15" y1="3" x2="15" y2="21" />
    <line x1="3" y1="9" x2="21" y2="9" />
    <line x1="3" y1="15" x2="21" y2="15" />
  </svg>
);

export const IconTrophy: React.FC<IconProps> = ({ size = 17, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
    <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
    <path d="M4 22h16" />
    <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
    <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
    <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
  </svg>
);

export const IconGlobe: React.FC<IconProps> = ({ size = 17, className }) => (
  <svg {...baseProps(size, className)}>
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18" />
    <path d="M12 3a14.5 14.5 0 0 1 0 18 14.5 14.5 0 0 1 0-18Z" />
  </svg>
);

export const IconVault: React.FC<IconProps> = ({ size = 17, className }) => (
  <svg {...baseProps(size, className)}>
    <rect x="3" y="8" width="18" height="4" rx="1" />
    <path d="M12 8v13" />
    <path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7" />
    <path d="M7.5 8a2.5 2.5 0 0 1 0-5A4.8 4.8 0 0 1 12 8a4.8 4.8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5" />
  </svg>
);

export const IconUser: React.FC<IconProps> = ({ size = 17, className }) => (
  <svg {...baseProps(size, className)}>
    <circle cx="12" cy="8" r="4" />
    <path d="M20 21a8 8 0 0 0-16 0" />
  </svg>
);

export const IconDrop: React.FC<IconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M12 2.5 6.3 10a7 7 0 1 0 11.4 0L12 2.5Z" />
    <path d="M12 2.5v18" strokeOpacity="0.45" />
  </svg>
);

export const IconSun: React.FC<IconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
  </svg>
);

export const IconMoon: React.FC<IconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
  </svg>
);

export const IconVolumeOn: React.FC<IconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
    <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
    <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
  </svg>
);

export const IconVolumeOff: React.FC<IconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
    <line x1="22" y1="9" x2="16" y2="15" />
    <line x1="16" y1="9" x2="22" y2="15" />
  </svg>
);

export const IconFlip: React.FC<IconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M7 16V4m0 0-3 3m3-3 3 3" />
    <path d="M17 8v12m0 0 3-3m-3 3-3-3" />
  </svg>
);

export const IconSliders: React.FC<IconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <line x1="4" y1="7" x2="20" y2="7" />
    <circle cx="9" cy="7" r="2" fill="currentColor" />
    <line x1="4" y1="17" x2="20" y2="17" />
    <circle cx="15" cy="17" r="2" fill="currentColor" />
  </svg>
);

export const IconBook: React.FC<IconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
  </svg>
);

export const IconClose: React.FC<IconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <line x1="18" y1="6" x2="6" y2="18" />
    <line x1="6" y1="6" x2="18" y2="18" />
  </svg>
);

export const IconCrown: React.FC<IconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="m2 7 5 5 5-7 5 7 5-5-2 12H4L2 7Z" />
  </svg>
);

export const BrandLogo: React.FC<IconProps> = ({ size = 38, className }) => {
  const uid = React.useId().replace(/:/g, '');
  const bgId = `coup-bg-${uid}`;
  const woodId = `coup-wood-${uid}`;
  const ivoryId = `coup-ivory-${uid}`;
  const rimId = `coup-rim-${uid}`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 44 44"
      fill="none"
      className={className ? `brand-logo ${className}` : 'brand-logo'}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={bgId} x1="4" y1="2" x2="40" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#352112" />
          <stop offset="55%" stopColor="#1f120a" />
          <stop offset="100%" stopColor="#120905" />
        </linearGradient>
        <radialGradient id={woodId} cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#9c6632" />
          <stop offset="65%" stopColor="#5e3615" />
          <stop offset="100%" stopColor="#361d09" />
        </radialGradient>
        <radialGradient id={ivoryId} cx="36%" cy="30%" r="72%">
          <stop offset="0%" stopColor="#fffdf6" />
          <stop offset="68%" stopColor="#f5e6c8" />
          <stop offset="100%" stopColor="#d9b77c" />
        </radialGradient>
        <linearGradient id={rimId} x1="8" y1="6" x2="38" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#f6d68a" />
          <stop offset="100%" stopColor="#b97b2d" />
        </linearGradient>
      </defs>

      {/* Squircle emblem backing */}
      <rect x="2" y="2" width="40" height="40" rx="11" fill={`url(#${bgId})`} />
      <rect
        x="2.5"
        y="2.5"
        width="39"
        height="39"
        rx="10.5"
        stroke={`url(#${rimId})`}
        strokeOpacity="0.45"
        strokeWidth="1"
      />

      {/* Back face-down Cờ Úp disc */}
      <circle cx="16.5" cy="17" r="10.2" fill={`url(#${woodId})`} stroke="#d8a85c" strokeWidth="1.2" />
      <circle cx="16.5" cy="17" r="7.5" stroke="#c89348" strokeOpacity="0.6" strokeWidth="0.9" strokeDasharray="2.5 2" />
      <circle cx="16.5" cy="17" r="3" stroke="#e4ba73" strokeOpacity="0.55" strokeWidth="0.9" />

      {/* Front face-up carved General disc */}
      <circle cx="27.2" cy="26.8" r="11.4" fill="#000000" fillOpacity="0.34" />
      <circle cx="26.5" cy="26" r="11.2" fill={`url(#${ivoryId})`} stroke={`url(#${rimId})`} strokeWidth="1.4" />
      <circle cx="26.5" cy="26" r="8.6" stroke="#b32d20" strokeOpacity="0.78" strokeWidth="1" />
      <text
        x="26.5"
        y="30.2"
        textAnchor="middle"
        fill="#a82317"
        fontSize="12.5"
        fontWeight="900"
        fontFamily="'Noto Serif SC', 'Songti SC', serif"
      >
        帥
      </text>

      {/* Subtle Liquid Glass top sheen */}
      <path
        d="M5 10.5C5 6.91 7.91 4 11.5 4h21C35.8 4 38.5 6.4 39 9.5c-8.5-2.6-20-1.2-34 3.5V10.5Z"
        fill="#ffffff"
        fillOpacity="0.11"
      />
    </svg>
  );
};

/**
 * Heraldic Mascot SVG Emblems (NO chess piece symbols — PRD compliant)
 */
export const MascotEmblem: React.FC<{ frame: AvatarFrameId; size?: number }> = ({
  frame,
  size = 16,
}) => {
  if (frame === 'bronze-ring') {
    // Ky Lan crest
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="M12 3 5 7v5c0 4.5 3 7.8 7 9 4-1.2 7-4.5 7-9V7l-7-4Z" />
        <path d="M9 12.5c1-2.5 5-2.5 6 0-1.5 1.5-4.5 1.5-6 0Z" />
      </svg>
    );
  }
  if (frame === 'jade-lotus') {
    // Phoenix wing / Lotus crest
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="M12 4c2.5 3 4 5.5 4 8a4 4 0 0 1-8 0c0-2.5 1.5-5 4-8Z" />
        <path d="M4 13c3.5 0 6 1.8 8 4 2-2.2 4.5-4 8-4" />
      </svg>
    );
  }
  if (frame === 'gold-dragon') {
    // Golden Dragon crown emblem
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="m4 17 2-9 6 4 6-4 2 9H4Z" />
        <circle cx="12" cy="5.5" r="1.5" />
      </svg>
    );
  }
  if (frame === 'ky-thanh-aura') {
    // Platinum Tiger diamond crest
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <polygon points="12 2 20 9 12 22 4 9 12 2" />
        <path d="M8 10h8M10 14h4" />
      </svg>
    );
  }
  return null;
};

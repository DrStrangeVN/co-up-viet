import type {
  LeaderboardEntry,
  PlayerProfile,
  PublicRoomSummary,
  RevealMode,
  TimeControlId,
} from '@co-up/game-core';

const STORAGE_SERVER_KEY = 'coup_server_url_v1';

export const DEFAULT_CLOUDFLARE_URL = 'https://co-up-viet.diligent-salmonberry.workers.dev';

export function getDefaultServerUrl(): string {
  if (typeof window === 'undefined') return DEFAULT_CLOUDFLARE_URL;
  const saved = localStorage.getItem(STORAGE_SERVER_KEY);
  if (saved && /^https?:\/\//i.test(saved)) return saved.replace(/\/+$/, '');

  const { protocol, hostname, origin } = window.location;
  // Native WebView schemes default to the live Cloudflare Workers backend
  if (
    protocol === 'coup:' ||
    hostname === 'appassets.androidplatform.net' ||
    protocol === 'file:'
  ) {
    return DEFAULT_CLOUDFLARE_URL;
  }
  return origin;
}

export function setSavedServerUrl(url: string): string {
  const clean = url.trim().replace(/\/+$/, '');
  if (typeof localStorage !== 'undefined') {
    if (clean) localStorage.setItem(STORAGE_SERVER_KEY, clean);
    else localStorage.removeItem(STORAGE_SERVER_KEY);
  }
  return getDefaultServerUrl();
}

export function toWsUrl(httpBase: string, wsPath: string): string {
  const clean = httpBase.replace(/\/+$/, '');
  const wsBase = clean.replace(/^http/i, 'ws');
  return `${wsBase}${wsPath}`;
}

async function req<T>(baseUrl: string, path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Lỗi máy chủ (${res.status})`);
  }
  return data;
}

export const apiClient = {
  health(baseUrl: string) {
    return req<{ ok: boolean; service: string; timestamp: number }>(baseUrl, '/api/health');
  },
  upsertProfile(baseUrl: string, input: { id: string; name: string; avatarColor?: string }) {
    return req<{ profile: PlayerProfile }>(baseUrl, '/api/profile', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  getLeaderboard(baseUrl: string) {
    return req<{ entries: LeaderboardEntry[] }>(baseUrl, '/api/leaderboard');
  },
  getMatches(baseUrl: string) {
    return req<{
      matches: Array<{
        id: string;
        roomCode: string;
        redName: string;
        blackName: string;
        winner: 'red' | 'black' | null;
        reason: string;
        movesCount: number;
        timeControl: string;
        revealMode: string;
        playedAt: number;
      }>;
    }>(baseUrl, '/api/matches');
  },
  listRooms(baseUrl: string) {
    return req<{ rooms: PublicRoomSummary[] }>(baseUrl, '/api/rooms');
  },
  createRoom(
    baseUrl: string,
    input: {
      hostName: string;
      hostElo: number;
      timeControl: TimeControlId;
      revealMode: RevealMode;
      isPublic: boolean;
    },
  ) {
    return req<{ code: string; timeControl: TimeControlId; revealMode: RevealMode }>(
      baseUrl,
      '/api/rooms',
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
    );
  },
  matchmake(
    baseUrl: string,
    input: {
      playerId: string;
      name: string;
      elo: number;
      avatarColor: string;
      timeControl: TimeControlId;
      revealMode: RevealMode;
    },
  ) {
    return req<{ status: 'matched'; roomCode: string } | { status: 'queued'; queuePosition: number }>(
      baseUrl,
      '/api/matchmake',
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
    );
  },
};

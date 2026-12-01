import type {
  ChestReward,
  CosmeticSlot,
  GameMode,
  LeaderboardEntry,
  MatchType,
  PlayerProfile,
  PublicRoomSummary,
  RevealMode,
  SeasonChampionInfo,
  TimeControlId,
  TournamentInfo,
  WalletState,
} from '@co-up/game-core';

export class ApiError extends Error {
  status: number;
  code?: string;
  data?: Record<string, unknown>;
  constructor(message: string, status: number, code?: string, data?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

const STORAGE_SERVER_KEY = 'coup_server_url_v1';

export const DEFAULT_CLOUDFLARE_URL = 'https://co-up-viet.steventri01.workers.dev';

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
  const data = (await res.json()) as T & { error?: string; code?: string };
  if (!res.ok) {
    throw new ApiError(
      data.error || `Lỗi máy chủ (${res.status})`,
      res.status,
      data.code,
      data as Record<string, unknown>,
    );
  }
  return data;
}

export const apiClient = {
  health(baseUrl: string) {
    return req<{ ok: boolean; service: string; timestamp: number }>(baseUrl, '/api/health');
  },
  getProfile(baseUrl: string, playerId: string) {
    return req<{ profile: PlayerProfile }>(
      baseUrl,
      `/api/profile/${encodeURIComponent(playerId)}`,
    );
  },
  upsertProfile(baseUrl: string, input: { id: string; name: string; avatarColor?: string }) {
    return req<{ profile: PlayerProfile }>(baseUrl, '/api/profile', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  recordNormalGame(
    baseUrl: string,
    input: { playerId: string; name?: string; avatarColor?: string },
  ) {
    return req<{ profile: PlayerProfile }>(baseUrl, '/api/profile/normal-game', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  getLeaderboard(baseUrl: string, gameMode: GameMode = 'co_up') {
    return req<{ entries: LeaderboardEntry[]; gameMode: GameMode }>(
      baseUrl,
      `/api/leaderboard?mode=${encodeURIComponent(gameMode)}`,
    );
  },
  getSeasonChampions(baseUrl: string, gameMode?: GameMode) {
    const q = gameMode ? `?mode=${encodeURIComponent(gameMode)}` : '';
    return req<{
      champions: Array<SeasonChampionInfo & { playerId: string; playerName: string }>;
    }>(baseUrl, `/api/seasons/champions${q}`);
  },
  getMatches(baseUrl: string, gameMode?: GameMode) {
    const q = gameMode ? `?mode=${encodeURIComponent(gameMode)}` : '';
    return req<{
      matches: Array<{
        id: string;
        roomCode: string;
        gameMode?: GameMode;
        matchType?: MatchType;
        redName: string;
        blackName: string;
        winner: 'red' | 'black' | null;
        reason: string;
        movesCount: number;
        timeControl: string;
        revealMode: string;
        playedAt: number;
      }>;
    }>(baseUrl, `/api/matches${q}`);
  },
  listRooms(baseUrl: string) {
    return req<{ rooms: PublicRoomSummary[] }>(baseUrl, '/api/rooms');
  },
  getRoom(baseUrl: string, code: string) {
    return req<{ room: { code: string; status: 'waiting' | 'playing' | 'finished'; gameMode: GameMode; matchType: MatchType; timeControl: TimeControlId; revealMode: RevealMode; playersCount: number } }>(baseUrl, `/api/rooms/${encodeURIComponent(code)}`);
  },
  createRoom(
    baseUrl: string,
    input: {
      hostName: string;
      hostElo: number;
      gameMode?: GameMode;
      matchType?: MatchType;
      timeControl: TimeControlId;
      revealMode: RevealMode;
      isPublic: boolean;
    },
  ) {
    return req<{
      code: string;
      gameMode: GameMode;
      matchType: MatchType;
      timeControl: TimeControlId;
      revealMode: RevealMode;
    }>(baseUrl, '/api/rooms', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  matchmake(
    baseUrl: string,
    input: {
      playerId: string;
      name: string;
      elo: number;
      avatarColor: string;
      gameMode?: GameMode;
      timeControl: TimeControlId;
      revealMode: RevealMode;
    },
  ) {
    return req<
      | { status: 'matched'; roomCode: string; gameMode: GameMode }
      | {
          status: 'queued';
          queuePosition: number;
          waitedMs: number;
          searchRange: number;
          botSuggestAfterMs: number;
        }
    >(baseUrl, '/api/matchmake', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  cancelMatchmake(baseUrl: string, playerId: string) {
    return req<{ ok: boolean }>(baseUrl, '/api/matchmake/cancel', {
      method: 'POST',
      body: JSON.stringify({ playerId }),
    });
  },

  getWallet(baseUrl: string, playerId: string) {
    return req<{ wallet: WalletState }>(baseUrl, `/api/wallet/${encodeURIComponent(playerId)}`);
  },

  claimCheckin(baseUrl: string, playerId: string) {
    return req<{ wallet: WalletState; coinsAdded: number; gemsAdded: number }>(
      baseUrl,
      '/api/wallet/checkin',
      {
        method: 'POST',
        body: JSON.stringify({ playerId }),
      },
    );
  },

  claimQuest(baseUrl: string, playerId: string, questId: string) {
    return req<{ wallet: WalletState }>(baseUrl, '/api/wallet/quest-claim', {
      method: 'POST',
      body: JSON.stringify({ playerId, questId }),
    });
  },

  buyShopItem(baseUrl: string, playerId: string, itemId: string) {
    return req<{ wallet: WalletState }>(baseUrl, '/api/wallet/buy', {
      method: 'POST',
      body: JSON.stringify({ playerId, itemId }),
    });
  },

  equipItem(baseUrl: string, playerId: string, slot: CosmeticSlot, itemId: string) {
    return req<{ wallet: WalletState }>(baseUrl, '/api/wallet/equip', {
      method: 'POST',
      body: JSON.stringify({ playerId, slot, itemId }),
    });
  },

  openChest(baseUrl: string, playerId: string) {
    return req<{ reward: ChestReward; wallet: WalletState }>(baseUrl, '/api/wallet/chest', {
      method: 'POST',
      body: JSON.stringify({ playerId }),
    });
  },

  rewardGame(
    baseUrl: string,
    playerId: string,
    outcome: 'win' | 'draw' | 'loss' | 'puzzle',
    flips = 0,
  ) {
    return req<{ wallet: WalletState }>(baseUrl, '/api/wallet/reward-game', {
      method: 'POST',
      body: JSON.stringify({ playerId, outcome, flips }),
    });
  },

  activatePlan(
    baseUrl: string,
    playerId: string,
    plan: 'pro-monthly' | 'pro-yearly' | 'ad-free',
  ) {
    return req<{ wallet: WalletState }>(baseUrl, '/api/wallet/activate-plan', {
      method: 'POST',
      body: JSON.stringify({ playerId, plan }),
    });
  },

  authLogin(
    baseUrl: string,
    input: {
      username: string;
      pin: string;
      currentPlayerId?: string;
      name?: string;
      avatarColor?: string;
    },
  ) {
    return req<{
      profile: PlayerProfile;
      wallet: WalletState;
      accountName: string;
      created: boolean;
    }>(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  authChangePin(
    baseUrl: string,
    input: {
      username: string;
      oldPin: string;
      newPin: string;
    },
  ) {
    return req<{ ok: boolean; accountName: string }>(baseUrl, '/api/auth/change-pin', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  listTournaments(baseUrl: string, playerId?: string) {
    const q = playerId ? `?playerId=${encodeURIComponent(playerId)}` : '';
    return req<{ tournaments: TournamentInfo[] }>(baseUrl, `/api/tournaments${q}`);
  },

  joinTournament(baseUrl: string, tournamentId: string, player: { playerId: string; name: string; elo: number }) {
    return req<{ tournaments: TournamentInfo[] }>(
      baseUrl,
      `/api/tournaments/${encodeURIComponent(tournamentId)}/join`,
      {
        method: 'POST',
        body: JSON.stringify(player),
      },
    );
  },

  playTournament(
    baseUrl: string,
    tournamentId: string,
    player: { playerId: string; name: string; elo: number; avatarColor: string },
  ) {
    return req<{ roomCode: string; paired: boolean }>(
      baseUrl,
      `/api/tournaments/${encodeURIComponent(tournamentId)}/play`,
      {
        method: 'POST',
        body: JSON.stringify(player),
      },
    );
  },
};

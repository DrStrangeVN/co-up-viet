import type {
  ChestReward,
  CloudBackupPayload,
  CosmeticSlot,
  GameMode,
  LeaderboardEntry,
  MatchReplayPayload,
  MatchType,
  PlayerProfile,
  PublicRoomSummary,
  PuzzleHintTier,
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
const STORAGE_SESSION_TOKENS_KEY = 'coup_session_tokens_v1';

function readTokenMap(): Record<string, string> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(STORAGE_SESSION_TOKENS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function writeTokenMap(map: Record<string, string>): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_SESSION_TOKENS_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

export function getSessionToken(playerId: string): string | null {
  const token = readTokenMap()[playerId];
  return typeof token === 'string' && token.length > 0 ? token : null;
}

export function setSessionToken(playerId: string, token: string): void {
  if (!playerId || !token) return;
  const map = readTokenMap();
  map[playerId] = token;
  writeTokenMap(map);
}

export function clearSessionToken(playerId: string): void {
  if (!playerId) return;
  const map = readTokenMap();
  if (playerId in map) {
    delete map[playerId];
    writeTokenMap(map);
  }
}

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

async function req<T>(
  baseUrl: string,
  path: string,
  init?: RequestInit & { authPlayerId?: string },
): Promise<T> {
  const token = init?.authPlayerId ? getSessionToken(init.authPlayerId) : null;
  const res = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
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
    return req<{ ok: boolean; service: string; version?: string; timestamp: number }>(
      baseUrl,
      '/api/health',
    );
  },
  getProfile(baseUrl: string, playerId: string) {
    return req<{ profile: PlayerProfile }>(
      baseUrl,
      `/api/profile/${encodeURIComponent(playerId)}`,
    );
  },
  async upsertProfile(baseUrl: string, input: { id: string; name: string; avatarColor?: string }) {
    const res = await req<{ profile: PlayerProfile; sessionToken?: string }>(baseUrl, '/api/profile', {
      method: 'POST',
      authPlayerId: input.id,
      body: JSON.stringify(input),
    });
    if (res.sessionToken) setSessionToken(res.profile.id, res.sessionToken);
    return res;
  },
  recordNormalGame(
    baseUrl: string,
    input: { playerId: string; name?: string; avatarColor?: string },
  ) {
    return req<{ profile: PlayerProfile }>(baseUrl, '/api/profile/normal-game', {
      method: 'POST',
      authPlayerId: input.playerId,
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
  getMatches(
    baseUrl: string,
    options?: GameMode | { gameMode?: GameMode; playerId?: string; limit?: number; offset?: number },
  ) {
    const opts = typeof options === 'string' ? { gameMode: options } : (options ?? {});
    const params = new URLSearchParams();
    if (opts.gameMode) params.set('mode', opts.gameMode);
    if (opts.playerId) params.set('playerId', opts.playerId);
    if (opts.limit !== undefined) params.set('limit', String(opts.limit));
    if (opts.offset !== undefined) params.set('offset', String(opts.offset));
    const q = params.toString() ? `?${params.toString()}` : '';
    return req<{
      matches: Array<{
        id: string;
        roomCode: string;
        gameMode?: GameMode;
        matchType?: MatchType;
        redId?: string | null;
        blackId?: string | null;
        redName: string;
        blackName: string;
        winner: 'red' | 'black' | null;
        reason: string;
        movesCount: number;
        timeControl: string;
        revealMode: string;
        playedAt: number;
        hasReplay?: boolean;
      }>;
      total: number;
      hasMore: boolean;
    }>(baseUrl, `/api/matches${q}`);
  },
  getMatchReplay(baseUrl: string, matchId: string) {
    return req<{
      match: {
        id: string;
        roomCode: string;
        gameMode: GameMode;
        matchType: MatchType;
        redId: string | null;
        blackId: string | null;
        redName: string;
        blackName: string;
        winner: 'red' | 'black' | null;
        reason: string;
        movesCount: number;
        timeControl: string;
        revealMode: string;
        playedAt: number;
      };
      replay: MatchReplayPayload | null;
    }>(baseUrl, `/api/matches/${encodeURIComponent(matchId)}/replay`);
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
      authPlayerId: input.playerId,
      body: JSON.stringify(input),
    });
  },
  cancelMatchmake(baseUrl: string, playerId: string) {
    return req<{ ok: boolean }>(baseUrl, '/api/matchmake/cancel', {
      method: 'POST',
      authPlayerId: playerId,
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
        authPlayerId: playerId,
        body: JSON.stringify({ playerId }),
      },
    );
  },

  claimQuest(baseUrl: string, playerId: string, questId: string) {
    return req<{ wallet: WalletState; coinsAdded?: number; gemsAdded?: number }>(
      baseUrl,
      '/api/wallet/quest-claim',
      {
        method: 'POST',
        authPlayerId: playerId,
        body: JSON.stringify({ playerId, questId }),
      },
    );
  },

  claimWeeklyQuest(baseUrl: string, playerId: string, questId: string) {
    return req<{ wallet: WalletState; coinsAdded: number; gemsAdded: number }>(
      baseUrl,
      '/api/wallet/weekly-claim',
      {
        method: 'POST',
        authPlayerId: playerId,
        body: JSON.stringify({ playerId, questId }),
      },
    );
  },

  buyShopItem(baseUrl: string, playerId: string, itemId: string) {
    return req<{ wallet: WalletState }>(baseUrl, '/api/wallet/buy', {
      method: 'POST',
      authPlayerId: playerId,
      body: JSON.stringify({ playerId, itemId }),
    });
  },

  equipItem(baseUrl: string, playerId: string, slot: CosmeticSlot, itemId: string) {
    return req<{ wallet: WalletState }>(baseUrl, '/api/wallet/equip', {
      method: 'POST',
      authPlayerId: playerId,
      body: JSON.stringify({ playerId, slot, itemId }),
    });
  },

  openChest(baseUrl: string, playerId: string) {
    return req<{ reward: ChestReward; wallet: WalletState }>(baseUrl, '/api/wallet/chest', {
      method: 'POST',
      authPlayerId: playerId,
      body: JSON.stringify({ playerId }),
    });
  },

  rewardGame(
    baseUrl: string,
    playerId: string,
    outcome: 'win' | 'draw' | 'loss' | 'puzzle',
    flips = 0,
    opts?: { puzzleId?: string; hintLevel?: PuzzleHintTier; isBot?: boolean },
  ) {
    return req<{
      wallet: WalletState;
      coinsAdded: number;
      gemsAdded: number;
      alreadySolved?: boolean;
      note?: string;
    }>(baseUrl, '/api/wallet/reward-game', {
      method: 'POST',
      authPlayerId: playerId,
      body: JSON.stringify({
        playerId,
        outcome,
        flips,
        puzzleId: opts?.puzzleId,
        hintLevel: opts?.hintLevel,
        isBot: opts?.isBot,
      }),
    });
  },

  activatePlan(
    baseUrl: string,
    playerId: string,
    plan: 'pro-monthly' | 'pro-yearly' | 'ad-free',
  ) {
    return req<{ wallet: WalletState }>(baseUrl, '/api/wallet/activate-plan', {
      method: 'POST',
      authPlayerId: playerId,
      body: JSON.stringify({ playerId, plan }),
    });
  },

  async authLogin(
    baseUrl: string,
    input: {
      username: string;
      pin: string;
      email?: string;
      currentPlayerId?: string;
      name?: string;
      avatarColor?: string;
    },
  ) {
    const res = await req<{
      profile: PlayerProfile;
      wallet: WalletState;
      accountName: string;
      created: boolean;
      sessionToken?: string;
      recoveryCode?: string;
      cloudBackup?: CloudBackupPayload | null;
    }>(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    if (res.sessionToken) setSessionToken(res.profile.id, res.sessionToken);
    return res;
  },

  authSetupRecovery(
    baseUrl: string,
    input: {
      playerId: string;
      username: string;
      pin: string;
      email?: string;
      regenerateCode?: boolean;
    },
  ) {
    return req<{
      ok: true;
      recoveryEmail: string | null;
      recoveryCode?: string;
      wallet: WalletState;
    }>(baseUrl, '/api/auth/recovery-setup', {
      method: 'POST',
      authPlayerId: input.playerId,
      body: JSON.stringify(input),
    });
  },

  async authRecover(
    baseUrl: string,
    input: {
      username: string;
      email?: string;
      recoveryCode: string;
      newPin: string;
    },
  ) {
    const res = await req<{
      profile: PlayerProfile;
      wallet: WalletState;
      accountName: string;
      sessionToken: string;
      nextRecoveryCode: string;
      cloudBackup: CloudBackupPayload | null;
    }>(baseUrl, '/api/auth/recover', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    if (res.sessionToken) setSessionToken(res.profile.id, res.sessionToken);
    return res;
  },

  getCloudBackup(baseUrl: string, playerId: string) {
    return req<{
      cloudBackup: CloudBackupPayload | null;
      cloudBackupAt: number | null;
      solvedPuzzles: string[];
    }>(baseUrl, `/api/cloud/backup/${encodeURIComponent(playerId)}`, {
      authPlayerId: playerId,
    });
  },

  saveCloudBackup(baseUrl: string, playerId: string, backup: Partial<CloudBackupPayload>) {
    return req<{
      wallet: WalletState;
      cloudBackup: CloudBackupPayload;
      cloudBackupAt: number;
    }>(baseUrl, '/api/cloud/backup', {
      method: 'POST',
      authPlayerId: playerId,
      body: JSON.stringify({ playerId, backup }),
    });
  },

  async authChangePin(
    baseUrl: string,
    input: {
      username: string;
      oldPin: string;
      newPin: string;
      playerId?: string;
    },
  ) {
    const res = await req<{ ok: boolean; accountName: string; playerId?: string; sessionToken?: string }>(
      baseUrl,
      '/api/auth/change-pin',
      {
        method: 'POST',
        authPlayerId: input.playerId,
        body: JSON.stringify({
          username: input.username,
          oldPin: input.oldPin,
          newPin: input.newPin,
        }),
      },
    );
    if (res.sessionToken) {
      const targetId = res.playerId ?? input.playerId;
      if (targetId) setSessionToken(targetId, res.sessionToken);
    }
    return res;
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
        authPlayerId: player.playerId,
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
        authPlayerId: player.playerId,
        body: JSON.stringify(player),
      },
    );
  },
};

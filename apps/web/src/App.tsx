import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BOT_LEVEL_DESCRIPTIONS,
  BOT_LEVEL_ELOS,
  BOT_LEVEL_LABELS,
  BOT_LEVEL_ORDER,
  CHEST_COST_COINS,
  CO_UP_PUZZLES,
  DAILY_QUEST_TEMPLATES,
  DAILY_STREAK_REWARDS,
  DEFAULT_EQUIPPED,
  DEFAULT_OWNED,
  GAME_MODE_LABELS,
  MATCHMAKE_BOT_SUGGEST_MS,
  NORMAL_GAMES_FOR_RANKED,
  NO_CAP_LIMIT,
  PUZZLE_DIFFICULTIES,
  TIME_CONTROLS,
  allLegalMoves,
  applyMove,
  buildPublicReplaySnapshots,
  createInitialGameState,
  evaluatePublicAdvantage,
  exportMatchJson,
  findShopItem,
  formatMoveForPerspective,
  inCheck,
  isRankedUnlocked,
  legalMovesForPiece,
  previewMoveOutcomeWarning,
  rollMysteryChestReward,
  sideName,
  toJieqiFen,
  type BotLevel,
  type ChestReward,
  type CosmeticSlot,
  type GameAnalysisReport,
  type GameMode,
  type GameState,
  type LeaderboardEntry,
  type MoveCandidate,
  type PlayerProfile,
  type PuzzleDef,
  type RevealMode,
  type RoomSnapshotPayload,
  type SanitizedGameState,
  type ServerMessage,
  type Side,
  type TimeControlId,
  type TournamentInfo,
  type WalletState,
} from '@co-up/game-core';
import { AnalysisModal } from './components/AnalysisModal.js';
import { Board } from './components/Board.js';
import {
  BrandLogo,
  IconBoard,
  IconBook,
  IconDrop,
  IconFlip,
  IconGlobe,
  IconMoon,
  IconSliders,
  IconSun,
  IconTrophy,
  IconUser,
  IconVault,
  IconVolumeOff,
  IconVolumeOn,
} from './components/Icons.js';
import { ProfileView } from './components/ProfileView.js';
import { AvatarWithFrame, RankBadge } from './components/RankBadge.js';
import { RoomInviteButton, RoomInviteCard } from './components/RoomInvite.js';
import { useLobbyRooms } from './hooks/useLobbyRooms.js';
import { getOrCreateSeatToken, saveSeatToken } from './net/seatSession.js';
import { inviteServerUrl, readRoomInvite } from './net/roomInvite.js';
import { ReplayBar } from './components/ReplayBar.js';
import { SidePanel } from './components/SidePanel.js';
import { TournamentView, type LocalMatchRecord } from './components/TournamentView.js';
import { VaultView } from './components/VaultView.js';
import { analyzeGameAsync, computeBotMoveAsync } from './ai/aiClient.js';
import { sfx } from './audio/sfx.js';
import { nativeShare, triggerHaptic } from './native/bridge.js';
import {
  ApiError,
  apiClient,
  clearSessionToken,
  getDefaultServerUrl,
  setSavedServerUrl,
  toWsUrl,
} from './net/apiClient.js';

type NavTab = 'play' | 'compete' | 'lobby' | 'vault' | 'profile';
type PlayMode = 'bot' | 'hotseat' | 'online' | 'puzzle';
type ColorMode = 'auto' | 'light' | 'dark';
type BoardViewMode = '2d' | '3d';
type InspectorTab = 'pieces' | 'log' | 'rules';

const PROFILE_KEY = 'coup_profile_v1';
const PREFS_KEY = 'coup_prefs_v2';
const PUZZLE_DONE_KEY = 'coup_puzzles_done_v1';
const WALLET_KEY = 'coup_wallet_v2';
const LOCAL_GAME_KEY = 'coup_saved_local_game_v1';
const LOCAL_MATCHES_KEY = 'coup_local_matches_v1';

const AVATAR_COLORS = ['#2f66c2', '#248a5e', '#b36d2b', '#bf4b60', '#5e56b0'];
const QUICK_CHATS = [
  'Chào kỳ thủ!',
  'Nước hay quá!',
  'Suy nghĩ chút nhé…',
  'Ván nữa không?',
  'Cảm ơn đã chỉ giáo!',
];
const GLASS_PRESETS = [
  { label: 'Crystal 86%', val: 0.86 },
  { label: 'Clear 74%', val: 0.74 },
  { label: 'Loon 56%', val: 0.56 },
  { label: 'Solid 0%', val: 0 },
];

interface StoredPrefs {
  boardView: BoardViewMode;
  colorMode: ColorMode;
  glassTr: number;
  showViSub: boolean;
  showEvalBar: boolean;
  muted: boolean;
  botLevel: BotLevel;
  gameMode: GameMode;
  revealMode: RevealMode;
  timeControl: TimeControlId;
}

const DEFAULT_PREFS: StoredPrefs = {
  boardView: '2d',
  colorMode: 'auto',
  glassTr: 0.56,
  showViSub: true,
  showEvalBar: true,
  muted: false,
  botLevel: 'medium',
  gameMode: 'co_up',
  revealMode: 'flip',
  timeControl: 'rapid10',
};

function computeGlassAlphas(tr: number, dark: boolean) {
  const clamped = Math.min(1, Math.max(0, tr));
  const lerp = (a: number, b: number, t: number) => a + (b - a) * Math.min(1, Math.max(0, t));
  const piece = (solid: number, bal: number, crys: number) =>
    clamped <= 0.56 ? lerp(solid, bal, clamped / 0.56) : lerp(bal, crys, (clamped - 0.56) / 0.44);

  if (dark) {
    return {
      outer: piece(0.96, 0.2, 0.04),
      side: piece(0.94, 0.26, 0.08),
      card: piece(0.95, 0.46, 0.2),
      field: piece(0.18, 0.07, 0.04),
    };
  }
  return {
    outer: clamped >= 0.45 ? 0 : lerp(0.96, 0, clamped / 0.45),
    side: piece(0.88, 0.08, 0.01),
    card: piece(0.95, 0.44, 0.18),
    field: piece(0.9, 0.42, 0.18),
  };
}

function loadPrefs(): StoredPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) return { ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<StoredPrefs>) };
  } catch {
    // ignore
  }
  return DEFAULT_PREFS;
}

function createGuestProfile(): PlayerProfile {
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  return {
    id: `p-${Date.now().toString(36)}-${suffix}`,
    name: `Kỳ Thủ ${suffix}`,
    avatarColor: AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)],
    elo: 1200,
    wins: 0,
    losses: 0,
    draws: 0,
  };
}

function loadOrCreateProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) return JSON.parse(raw) as PlayerProfile;
  } catch {
    // ignore
  }
  const profile = createGuestProfile();
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // ignore
  }
  return profile;
}

interface SavedLocalSession {
  playMode: 'bot' | 'hotseat';
  gameMode: GameMode;
  botLevel: BotLevel;
  revealMode: RevealMode;
  humanSide: Side;
  game: GameState;
}

function loadSavedLocalGame(): SavedLocalSession | null {
  try {
    const raw = localStorage.getItem(LOCAL_GAME_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedLocalSession;
    if (
      parsed &&
      (parsed.playMode === 'bot' || parsed.playMode === 'hotseat') &&
      parsed.game &&
      !parsed.game.over &&
      Array.isArray(parsed.game.pieces) &&
      parsed.game.pieces.length === 32 &&
      Array.isArray(parsed.game.log) &&
      parsed.game.log.length > 0
    ) {
      return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

function loadLocalMatches(): LocalMatchRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_MATCHES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.slice(0, 15) as LocalMatchRecord[];
    }
  } catch {
    // ignore
  }
  return [];
}

function defaultWallet(playerId: string): WalletState {
  return {
    playerId,
    accountName: null,
    proPlan: 'none',
    adFree: false,
    coins: 500,
    gems: 15,
    checkinStreak: 0,
    lastCheckinDay: null,
    checkedInToday: false,
    owned: [...DEFAULT_OWNED],
    equipped: { ...DEFAULT_EQUIPPED },
    quests: DAILY_QUEST_TEMPLATES.map((q) => ({ ...q, progress: 0, claimed: false })),
  };
}

function loadWallet(playerId: string): WalletState {
  try {
    const raw = localStorage.getItem(WALLET_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as WalletState;
      const today = new Date().toISOString().slice(0, 10);
      return {
        ...defaultWallet(playerId),
        ...parsed,
        playerId,
        checkedInToday: parsed.lastCheckinDay === today,
        equipped: { ...DEFAULT_EQUIPPED, ...(parsed.equipped || {}) },
        owned: Array.from(new Set([...DEFAULT_OWNED, ...(parsed.owned || [])])),
        quests:
          parsed.quests && parsed.quests.length === DAILY_QUEST_TEMPLATES.length
            ? parsed.quests
            : defaultWallet(playerId).quests,
      };
    }
  } catch {
    // ignore
  }
  return defaultWallet(playerId);
}

function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const App: React.FC = () => {
  const initialPrefs = useMemo(() => loadPrefs(), []);
  const savedLocal = useMemo(() => loadSavedLocalGame(), []);
  const [inviteCode] = useState(() => readRoomInvite(window.location.href));
  const [navTab, setNavTab] = useState<NavTab>(inviteCode ? 'lobby' : 'play');
  const [playMode, setPlayMode] = useState<PlayMode>(savedLocal?.playMode ?? 'bot');
  const [gameMode, setGameMode] = useState<GameMode>(savedLocal?.gameMode ?? initialPrefs.gameMode ?? 'co_up');
  const [botLevel, setBotLevel] = useState<BotLevel>(savedLocal?.botLevel ?? initialPrefs.botLevel);
  const [revealMode, setRevealMode] = useState<RevealMode>(savedLocal?.revealMode ?? initialPrefs.revealMode);
  const [humanSide, setHumanSide] = useState<Side>(savedLocal?.humanSide ?? 'red');
  const [flipped, setFlipped] = useState(() =>
    savedLocal ? savedLocal.playMode === 'bot' && savedLocal.humanSide === 'black' : false,
  );

  // Liquid Glass Studio UI state
  const [boardView, setBoardView] = useState<BoardViewMode>(initialPrefs.boardView);
  const [colorMode, setColorMode] = useState<ColorMode>(initialPrefs.colorMode);
  const [glassTr, setGlassTr] = useState<number>(initialPrefs.glassTr);
  const [glassPopoverOpen, setGlassPopoverOpen] = useState(false);
  const [showViSub, setShowViSub] = useState<boolean>(initialPrefs.showViSub);
  const [showEvalBar, setShowEvalBar] = useState<boolean>(initialPrefs.showEvalBar);
  const [muted, setMuted] = useState<boolean>(initialPrefs.muted);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('pieces');

  // Modals & Setup draft state (protects live game until confirmed)
  const [setupOpen, setSetupOpen] = useState(false);
  const [draftMode, setDraftMode] = useState<'bot' | 'hotseat' | 'puzzle'>('bot');
  const [draftGameMode, setDraftGameMode] = useState<GameMode>(initialPrefs.gameMode ?? 'co_up');
  const [draftBotLevel, setDraftBotLevel] = useState<BotLevel>(initialPrefs.botLevel);
  const [draftRevealMode, setDraftRevealMode] = useState<RevealMode>(initialPrefs.revealMode);
  const [draftSide, setDraftSide] = useState<Side>('red');
  const [confirmNewGameModal, setConfirmNewGameModal] = useState(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);

  // Local Game + Snapshots for Replay Scrubber
  const [localGame, setLocalGame] = useState<GameState>(() =>
    savedLocal?.game ??
    createInitialGameState(
      initialPrefs.gameMode === 'co_tuong' ? 'flip' : initialPrefs.revealMode,
      undefined,
      'red',
      initialPrefs.gameMode ?? 'co_up',
    ),
  );
  const [localMatches, setLocalMatches] = useState<LocalMatchRecord[]>(() => loadLocalMatches());
  const [undoStack, setUndoStack] = useState<GameState[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [legalMoves, setLegalMoves] = useState<MoveCandidate[]>([]);
  const [botThinking, setBotThinking] = useState(false);
  const [hintMove, setHintMove] = useState<{
    fromR: number;
    fromC: number;
    toR: number;
    toC: number;
  } | null>(null);
  const [hintMessage, setHintMessage] = useState<string | null>(null);
  const [pendingDrawMove, setPendingDrawMove] = useState<{
    fromR: number;
    fromC: number;
    toR: number;
    toC: number;
    reasonText: string;
  } | null>(null);
  const [viewPly, setViewPly] = useState<number | null>(null);

  // Profile, Wallet & Server Sync
  const [profile, setProfile] = useState<PlayerProfile>(() => loadOrCreateProfile());
  const [wallet, setWallet] = useState<WalletState>(() => loadWallet(profile.id));
  const [lastChestReward, setLastChestReward] = useState<ChestReward | null>(null);
  const [serverUrl, setServerUrl] = useState<string>(() => inviteServerUrl(window.location.href, getDefaultServerUrl()));
  const [serverStatus, setServerStatus] = useState<'unknown' | 'online' | 'offline'>('unknown');
  const [serverLatencyMs, setServerLatencyMs] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Online Lobby & Room
  const [timeControl, setTimeControl] = useState<TimeControlId>(initialPrefs.timeControl);
  const [roomPublic, setRoomPublic] = useState(true);
  const [joinCode, setJoinCode] = useState(inviteCode ?? '');
  const [joinError, setJoinError] = useState<string | null>(null);
  const { rooms: publicRooms, refresh: refreshLobbyRooms } = useLobbyRooms(serverUrl, navTab === 'lobby');
  const [matchmakeState, setMatchmakeState] = useState<'idle' | 'searching' | 'bot_prompt'>('idle');
  const [matchmakeInfo, setMatchmakeInfo] = useState<{
    waitedMs: number;
    searchRange: number;
    gameMode: GameMode;
  } | null>(null);
  const [rankedLockError, setRankedLockError] = useState<string | null>(null);
  const matchmakeTimerRef = useRef<number | null>(null);
  const [onlineRoom, setOnlineRoom] = useState<RoomSnapshotPayload | null>(null);
  const onlineSnapshotsRef = useRef<Record<number, GameState>>({});
  const roomWsRef = useRef<WebSocket | null>(null);
  const onlineRoomRef = useRef<RoomSnapshotPayload | null>(null);
  const roomRetryRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [onlineConnection, setOnlineConnection] = useState<'connected' | 'reconnecting'>('connected');
  const connectionEpochRef = useRef(0);
  const joinRequestRef = useRef(0);
  const sessionRef = useRef({ playerId: profile.id, serverUrl });
  const disconnectRoom = useCallback(() => {
    connectionEpochRef.current++;
    joinRequestRef.current++;
    clearTimeout(roomRetryRef.current);
    const socket = roomWsRef.current;
    roomWsRef.current = null;
    socket?.close();
    onlineRoomRef.current = null;
    onlineSnapshotsRef.current = {};
    setOnlineRoom(null);
    setPlayMode((mode) => mode === 'online' ? 'bot' : mode);
  }, []);
  useEffect(() => {
    if (sessionRef.current.playerId !== profile.id || sessionRef.current.serverUrl !== serverUrl) disconnectRoom();
    sessionRef.current = { playerId: profile.id, serverUrl };
  }, [profile.id, serverUrl, disconnectRoom]);
  useEffect(() => () => disconnectRoom(), [disconnectRoom]);
  const [chatInput, setChatInput] = useState('');
  const [clockNow, setClockNow] = useState(() => Date.now());
  const rewardedGameKeysRef = useRef<Set<string>>(new Set());

  // Compete & Puzzles
  const [leaderboardMode, setLeaderboardMode] = useState<GameMode>('co_up');
  const [tournaments, setTournaments] = useState<TournamentInfo[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [matchesScope, setMatchesScope] = useState<'all' | 'mine'>('all');
  const [matchesHasMore, setMatchesHasMore] = useState(false);
  const [loadingMoreMatches, setLoadingMoreMatches] = useState(false);
  const [recentMatches, setRecentMatches] = useState<
    Array<{
      id: string;
      roomCode: string;
      gameMode?: GameMode;
      matchType?: string;
      redName: string;
      blackName: string;
      winner: Side | null;
      reason: string;
      movesCount: number;
      playedAt: number;
      hasReplay?: boolean;
    }>
  >([]);
  const [loadedReplay, setLoadedReplay] = useState<{
    matchId: string;
    roomCode: string;
    redName: string;
    blackName: string;
    gameMode: GameMode;
    snapshots: SanitizedGameState[];
  } | null>(null);
  const [analysisState, setAnalysisState] = useState<{
    open: boolean;
    loading: boolean;
    report: GameAnalysisReport | null;
  }>({ open: false, loading: false, report: null });
  const [activePuzzle, setActivePuzzle] = useState<PuzzleDef>(CO_UP_PUZZLES[0]);
  const [puzzleStep, setPuzzleStep] = useState(0);
  const [puzzleSolvedThisRun, setPuzzleSolvedThisRun] = useState(false);
  const [solvedPuzzles, setSolvedPuzzles] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(PUZZLE_DONE_KEY);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const [puzzleBanner, setPuzzleBanner] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3400);
  }, []);

  // Resolve effective light/dark & apply Liquid Glass transparency tokens live
  const applyGlassTokens = useCallback((mode: ColorMode, tr: number) => {
    const prefersDark =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-color-scheme: dark)').matches;
    const isDark = mode === 'dark' || (mode === 'auto' && prefersDark);
    const root = document.documentElement;
    root.dataset.colorMode = mode;
    const a = computeGlassAlphas(tr, isDark);
    root.style.setProperty('--glass-tr', tr.toFixed(2));
    root.style.setProperty('--outer-alpha', a.outer.toFixed(3));
    root.style.setProperty('--side-alpha', a.side.toFixed(3));
    root.style.setProperty('--card-alpha', a.card.toFixed(3));
    root.style.setProperty('--field-alpha', a.field.toFixed(3));
  }, []);

  useEffect(() => {
    applyGlassTokens(colorMode, glassTr);
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    const onSysChange = () => applyGlassTokens(colorMode, glassTr);
    mq?.addEventListener?.('change', onSysChange);
    try {
      const prefs: StoredPrefs = {
        boardView,
        colorMode,
        glassTr,
        showViSub,
        showEvalBar,
        muted,
        botLevel,
        gameMode,
        revealMode,
        timeControl,
      };
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // ignore
    }
    return () => mq?.removeEventListener?.('change', onSysChange);
  }, [
    colorMode,
    glassTr,
    boardView,
    showViSub,
    showEvalBar,
    muted,
    botLevel,
    gameMode,
    revealMode,
    timeControl,
    applyGlassTokens,
  ]);

  useEffect(() => {
    sfx.muted = muted;
  }, [muted]);

  const saveWalletLocal = useCallback((next: WalletState) => {
    setWallet(next);
    try {
      localStorage.setItem(WALLET_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }, []);

  // Health + Profile + Wallet + Tournament sync
  const syncWithBackend = useCallback(
    async (baseUrl: string, prof: PlayerProfile) => {
      const t0 = performance.now();
      const isCurrent = () => sessionRef.current.playerId === prof.id && sessionRef.current.serverUrl === baseUrl;
      try {
        await apiClient.health(baseUrl);
        if (!isCurrent()) return;
        setServerLatencyMs(Math.max(1, Math.round(performance.now() - t0)));
        setServerStatus('online');
        let profRes: { profile: PlayerProfile };
        try {
          profRes = await apiClient.upsertProfile(baseUrl, {
            id: prof.id,
            name: prof.name,
            avatarColor: prof.avatarColor,
          });
        } catch (upsertErr) {
          if (upsertErr instanceof ApiError && upsertErr.status === 401) {
            profRes = await apiClient.getProfile(baseUrl, prof.id);
          } else {
            throw upsertErr;
          }
        }
        const [walRes, tourRes] = await Promise.all([
          apiClient.getWallet(baseUrl, prof.id),
          apiClient.listTournaments(baseUrl, prof.id),
        ]);
        if (!isCurrent()) return;
        setProfile(profRes.profile);
        localStorage.setItem(PROFILE_KEY, JSON.stringify(profRes.profile));
        saveWalletLocal(walRes.wallet);
        setTournaments(tourRes.tournaments);
      } catch (err) {
        if (!isCurrent()) return;
        setServerStatus('offline');
        setServerLatencyMs(null);
        throw err;
      }
    },
    [saveWalletLocal],
  );

  useEffect(() => {
    void syncWithBackend(serverUrl, profile).catch(() => {
      // offline mode handled silently on boot
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverUrl]);

  const refreshCompeteData = useCallback(
    async (modeOverride?: GameMode, scopeOverride?: 'all' | 'mine') => {
      const targetMode = modeOverride ?? leaderboardMode;
      const targetScope = scopeOverride ?? matchesScope;
      try {
        const [tourRes, lbRes, mtRes] = await Promise.all([
          apiClient.listTournaments(serverUrl, profile.id),
          apiClient.getLeaderboard(serverUrl, targetMode),
          apiClient.getMatches(serverUrl, {
            gameMode: targetMode,
            playerId: targetScope === 'mine' ? profile.id : undefined,
            limit: 15,
            offset: 0,
          }),
        ]);
        setTournaments(tourRes.tournaments);
        setLeaderboard(lbRes.entries);
        setRecentMatches(mtRes.matches);
        setMatchesHasMore(Boolean(mtRes.hasMore));
      } catch {
        showToast('Chưa kết nối được Cloudflare để tải dữ liệu thi đấu.');
      }
    },
    [serverUrl, profile.id, leaderboardMode, matchesScope, showToast],
  );

  const handleChangeMatchesScope = useCallback(
    (nextScope: 'all' | 'mine') => {
      setMatchesScope(nextScope);
      void refreshCompeteData(leaderboardMode, nextScope);
    },
    [leaderboardMode, refreshCompeteData],
  );

  const handleLoadMoreMatches = useCallback(async () => {
    if (loadingMoreMatches || !matchesHasMore) return;
    setLoadingMoreMatches(true);
    try {
      const nextPage = await apiClient.getMatches(serverUrl, {
        gameMode: leaderboardMode,
        playerId: matchesScope === 'mine' ? profile.id : undefined,
        limit: 15,
        offset: recentMatches.length,
      });
      setRecentMatches((prev) => {
        const seen = new Set(prev.map((m) => m.id));
        const merged = [...prev];
        for (const item of nextPage.matches) {
          if (!seen.has(item.id)) merged.push(item);
        }
        return merged;
      });
      setMatchesHasMore(Boolean(nextPage.hasMore));
    } catch {
      showToast('Không tải thêm được lịch sử trận đấu.');
    } finally {
      setLoadingMoreMatches(false);
    }
  }, [loadingMoreMatches, matchesHasMore, serverUrl, leaderboardMode, matchesScope, profile.id, recentMatches.length, showToast]);

  useEffect(() => {
    if (navTab === 'compete') void refreshCompeteData();
  }, [navTab, leaderboardMode, refreshCompeteData]);

  // Persist unfinished local Bot/Hotseat game across reload
  useEffect(() => {
    try {
      if ((playMode === 'bot' || playMode === 'hotseat') && !localGame.over && localGame.log.length > 0) {
        const snapshot: SavedLocalSession = {
          playMode,
          gameMode,
          botLevel,
          revealMode,
          humanSide,
          game: localGame,
        };
        localStorage.setItem(LOCAL_GAME_KEY, JSON.stringify(snapshot));
      } else {
        localStorage.removeItem(LOCAL_GAME_KEY);
      }
    } catch {
      // ignore storage quota errors
    }
  }, [playMode, gameMode, botLevel, revealMode, humanSide, localGame]);

  // Close topmost overlay/popover on Escape key
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (confirmNewGameModal) setConfirmNewGameModal(false);
      else if (setupOpen) setSetupOpen(false);
      else if (mobileSheetOpen) setMobileSheetOpen(false);
      else if (glassPopoverOpen) setGlassPopoverOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmNewGameModal, setupOpen, mobileSheetOpen, glassPopoverOpen]);

  useEffect(() => {
    if (!onlineRoom || onlineRoom.status !== 'playing' || onlineRoom.game.over) return;
    const iv = setInterval(() => setClockNow(Date.now()), 250);
    return () => clearInterval(iv);
  }, [onlineRoom]);

  const isServerReplay = loadedReplay !== null;
  const liveGame: GameState = isServerReplay
    ? loadedReplay.snapshots[loadedReplay.snapshots.length - 1]
    : playMode === 'online' && onlineRoom
      ? onlineRoom.game
      : localGame;
  const activeViewer = isServerReplay
    ? 'spectator'
    : playMode === 'online' && onlineRoom
      ? onlineRoom.yourSeat
      : 'red';

  const displayedGame: GameState = useMemo(() => {
    if (isServerReplay) {
      const idx =
        viewPly === null
          ? loadedReplay.snapshots.length - 1
          : Math.max(0, Math.min(viewPly, loadedReplay.snapshots.length - 1));
      return loadedReplay.snapshots[idx] ?? liveGame;
    }
    if (viewPly === null || viewPly >= liveGame.log.length) return liveGame;
    if (playMode === 'online') {
      return onlineSnapshotsRef.current[viewPly] ?? liveGame;
    }
    return undoStack[viewPly] ?? liveGame;
  }, [isServerReplay, loadedReplay, viewPly, liveGame, playMode, undoStack]);

  const isReplaying =
    isServerReplay || (viewPly !== null && viewPly < liveGame.log.length);

  const handleOpenMatchReplay = useCallback(
    async (matchId: string) => {
      try {
        const res = await apiClient.getMatchReplay(serverUrl, matchId);
        if (!res.replay) {
          showToast('Trận này chưa có dữ liệu biên bản chi tiết.');
          return;
        }
        const snapshots = buildPublicReplaySnapshots(res.replay);
        setLoadedReplay({
          matchId: res.match.id,
          roomCode: res.match.roomCode,
          redName: res.match.redName,
          blackName: res.match.blackName,
          gameMode: res.match.gameMode,
          snapshots,
        });
        setViewPly(snapshots.length - 1);
        setSelectedId(null);
        setLegalMoves([]);
        setHintMove(null);
        setHintMessage(null);
        setAnalysisState({ open: false, loading: false, report: null });
        setNavTab('play');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Không tải được biên bản trận đấu.');
      }
    },
    [serverUrl, showToast],
  );

  const handleAnalyzeCurrentGame = useCallback(async () => {
    const timeline: GameState[] = isServerReplay
      ? loadedReplay.snapshots
      : playMode === 'online'
        ? Object.keys(onlineSnapshotsRef.current)
            .map(Number)
            .sort((a, b) => a - b)
            .map((k) => onlineSnapshotsRef.current[k])
            .filter(Boolean)
        : [...undoStack, localGame];

    if (timeline.length < 2) {
      showToast('Cần tối thiểu 1 nước đi hoàn chỉnh để phân tích.');
      return;
    }
    setAnalysisState({ open: true, loading: true, report: null });
    try {
      const perspective: Side =
        playMode === 'online' && onlineRoom?.yourSeat === 'black'
          ? 'black'
          : playMode === 'bot'
            ? humanSide
            : 'red';
      const report = await analyzeGameAsync(timeline, perspective);
      setAnalysisState({ open: true, loading: false, report });
    } catch {
      setAnalysisState({ open: false, loading: false, report: null });
      showToast('Không chạy được phân tích ván đấu.');
    }
  }, [isServerReplay, loadedReplay, playMode, onlineRoom, undoStack, localGame, humanSide, showToast]);

  const evalData = useMemo(() => {
    if (!showEvalBar || playMode === 'online') return { scoreCp: 0, redWinPct: 50 };
    return evaluatePublicAdvantage(displayedGame);
  }, [showEvalBar, playMode, displayedGame]);

  const grantGameReward = useCallback(
    async (outcome: 'win' | 'draw' | 'loss' | 'puzzle', flips: number, key: string) => {
      if (rewardedGameKeysRef.current.has(key)) return;
      rewardedGameKeysRef.current.add(key);

      if (serverStatus === 'online') {
        try {
          const res = await apiClient.rewardGame(serverUrl, profile.id, outcome, flips);
          saveWalletLocal(res.wallet);
          if (outcome !== 'puzzle') {
            const profRes = await apiClient.recordNormalGame(serverUrl, {
              playerId: profile.id,
              name: profile.name,
              avatarColor: profile.avatarColor,
            });
            setProfile(profRes.profile);
            localStorage.setItem(PROFILE_KEY, JSON.stringify(profRes.profile));
          }
          return;
        } catch {
          // fallback local
        }
      }

      const deltaCoins =
        outcome === 'win' ? 60 : outcome === 'puzzle' ? 80 : outcome === 'draw' ? 35 : 20;
      const next: WalletState = {
        ...wallet,
        coins: wallet.coins + deltaCoins,
        quests: wallet.quests.map((q) => {
          if (q.id === 'play-1' && outcome !== 'puzzle') {
            return { ...q, progress: Math.min(q.target, q.progress + 1) };
          }
          if (q.id === 'win-1' && outcome === 'win') {
            return { ...q, progress: Math.min(q.target, q.progress + 1) };
          }
          if (q.id === 'flip-10' && flips > 0) {
            return { ...q, progress: Math.min(q.target, q.progress + flips) };
          }
          if (q.id === 'puzzle-1' && outcome === 'puzzle') {
            return { ...q, progress: Math.min(q.target, q.progress + 1) };
          }
          return q;
        }),
      };
      saveWalletLocal(next);
    },
    [serverStatus, serverUrl, profile.id, profile.name, profile.avatarColor, wallet, saveWalletLocal],
  );

  const startNewLocalGame = useCallback(
    (
      nextMode: PlayMode = playMode === 'online' || playMode === 'puzzle' ? 'bot' : playMode,
      nextReveal: RevealMode = revealMode,
      nextSide: Side = humanSide,
      nextBotLevel: BotLevel = botLevel,
      nextGameMode: GameMode = gameMode,
    ) => {
      const normalizedReveal: RevealMode = nextGameMode === 'co_tuong' ? 'flip' : nextReveal;
      setPlayMode(nextMode);
      setGameMode(nextGameMode);
      setBotLevel(nextBotLevel);
      setRevealMode(normalizedReveal);
      setHumanSide(nextSide);
      setLocalGame(createInitialGameState(normalizedReveal, undefined, 'red', nextGameMode));
      setUndoStack([]);
      setSelectedId(null);
      setLegalMoves([]);
      setHintMove(null);
      setHintMessage(null);
      setPendingDrawMove(null);
      setViewPly(null);
      setLoadedReplay(null);
      setAnalysisState({ open: false, loading: false, report: null });
      setBotThinking(false);
      setPuzzleBanner(null);
      setPuzzleStep(0);
      setPuzzleSolvedThisRun(false);
      setFlipped(nextMode === 'bot' && nextSide === 'black');
      try {
        localStorage.removeItem(LOCAL_GAME_KEY);
      } catch {
        // ignore
      }
      sfx.start();
    },
    [playMode, revealMode, humanSide, botLevel, gameMode],
  );

  const startPuzzle = useCallback((puz: PuzzleDef) => {
    setActivePuzzle(puz);
    setPlayMode('puzzle');
    setNavTab('play');
    setLocalGame(createInitialGameState('flip', puz.pieces, puz.turn));
    setUndoStack([]);
    setSelectedId(null);
    setLegalMoves([]);
    setHintMove(null);
    setHintMessage(null);
    setPendingDrawMove(null);
    setViewPly(null);
    setBotThinking(false);
    setPuzzleStep(0);
    setPuzzleSolvedThisRun(false);
    setPuzzleBanner(
      `${puz.difficulty} · ${puz.category} (${puz.solution.length > 1 ? '2 nước' : '1 nước'}): ${puz.description}`,
    );
    setFlipped(puz.turn === 'black');
    sfx.start();
  }, []);

  const handleNextPuzzle = useCallback(() => {
    const curIdx = CO_UP_PUZZLES.findIndex((p) => p.id === activePuzzle.id);
    const ordered =
      curIdx >= 0
        ? [...CO_UP_PUZZLES.slice(curIdx + 1), ...CO_UP_PUZZLES.slice(0, curIdx + 1)]
        : CO_UP_PUZZLES;
    const nextUnsolved = ordered.find((p) => !solvedPuzzles.includes(p.id) && p.id !== activePuzzle.id);
    const fallbackNext = ordered[0] ?? CO_UP_PUZZLES[0];
    startPuzzle(nextUnsolved ?? fallbackNext);
  }, [activePuzzle.id, solvedPuzzles, startPuzzle]);

  useEffect(() => {
    window.__coUpCommand = (cmd: string) => {
      if (cmd === 'newGame') {
        setNavTab('play');
        startNewLocalGame('bot');
      } else if (cmd === 'undo') {
        if (playMode !== 'online' && undoStack.length > 0 && !botThinking) {
          const steps = playMode === 'bot' || playMode === 'puzzle' ? Math.min(2, undoStack.length) : 1;
          const prev = undoStack[undoStack.length - steps];
          setUndoStack((s) => s.slice(0, s.length - steps));
          setLocalGame(prev);
          setSelectedId(null);
          setLegalMoves([]);
          setHintMove(null);
          setHintMessage(null);
          setViewPly(null);
          if (playMode === 'puzzle') {
            setPuzzleSolvedThisRun(false);
            setPuzzleStep((st) => Math.max(0, st - steps));
            setPuzzleBanner(
              `${activePuzzle.difficulty} · ${activePuzzle.category}: ${activePuzzle.description}`,
            );
          }
        }
      } else if (cmd === 'flipBoard') {
        setFlipped((f) => !f);
      } else if (cmd === 'openLobby') {
        setNavTab('lobby');
      }
    };
    window.__coUpBack = () => {
      if (setupOpen) {
        setSetupOpen(false);
        return true;
      }
      if (confirmNewGameModal) {
        setConfirmNewGameModal(false);
        return true;
      }
      if (mobileSheetOpen) {
        setMobileSheetOpen(false);
        return true;
      }
      if (navTab !== 'play') {
        setNavTab('play');
        return true;
      }
      return false;
    };
  }, [setupOpen, confirmNewGameModal, mobileSheetOpen, navTab, playMode, undoStack, botThinking, startNewLocalGame]);

  // WebSocket connect with strict server-side room check first
  const connectToRoom = useCallback(
    async (code: string, preferSide: 'auto' | 'spectator' = 'auto') => {
      const cleanCode = code.trim().toUpperCase();
      if (!/^[A-Z0-9]{4,10}$/.test(cleanCode)) {
        const msg = 'Mã phòng phải gồm 4-10 ký tự chữ/số.';
        setJoinError(msg);
        showToast(msg);
        return;
      }
      setJoinError(null);
      const requestId = ++joinRequestRef.current;
      const previousEpoch = connectionEpochRef.current;
      const isCurrentRequest = () => requestId === joinRequestRef.current && previousEpoch === connectionEpochRef.current;

      try {
        await apiClient.getRoom(serverUrl, cleanCode);
        if (!isCurrentRequest()) return;
      } catch (err) {
        if (!isCurrentRequest()) return;
        const msg =
          err instanceof Error ? err.message : `Không tìm thấy phòng #${cleanCode}.`;
        setJoinError(msg);
        showToast(msg);
        return;
      }

      const epoch = ++connectionEpochRef.current;
      clearTimeout(roomRetryRef.current);
      roomWsRef.current?.close();
      onlineRoomRef.current = null;
      onlineSnapshotsRef.current = {};
      setSelectedId(null);
      setLegalMoves([]);
      setHintMove(null);
      setHintMessage(null);
      setPendingDrawMove(null);
      setViewPly(null);
      setLoadedReplay(null);

      let retryAttempt = 0;
      const openSocket = () => {
        if (epoch !== connectionEpochRef.current) return;
        setOnlineConnection('reconnecting');
        const ws = new WebSocket(toWsUrl(serverUrl, `/ws/room/${cleanCode}`));
        roomWsRef.current = ws;

        ws.onopen = () => {
          if (roomWsRef.current !== ws || epoch !== connectionEpochRef.current) { ws.close(); return; }
          ws.send(
            JSON.stringify({
              type: 'join',
              playerId: profile.id,
              seatToken: getOrCreateSeatToken(serverUrl, cleanCode, profile.id),
              name: profile.name,
              elo: profile.elo,
              avatarColor: profile.avatarColor,
              preferSide: preferSide === 'spectator' ? 'spectator' : undefined,
            }),
          );
        };

        ws.onmessage = (ev) => {
          if (roomWsRef.current !== ws || epoch !== connectionEpochRef.current) return;
          try {
            const msg = JSON.parse(String(ev.data)) as ServerMessage;
            if (msg.type === 'room_state') {
              if (msg.payload.seatToken) saveSeatToken(serverUrl, cleanCode, profile.id, msg.payload.seatToken);
              retryAttempt = 0;
              setOnlineConnection('connected');
              const previous = onlineRoomRef.current;
              const prevLen = previous?.game.log.length ?? 0;
              const nextLen = msg.payload.game.log.length;
              if (msg.payload.matchId !== previous?.matchId || nextLen < prevLen) {
                onlineSnapshotsRef.current = {};
                setViewPly(null);
              }
              onlineSnapshotsRef.current[nextLen] = msg.payload.game;
              onlineRoomRef.current = msg.payload;
              if (nextLen > prevLen || (msg.payload.game.over && !previous?.game.over)) {
                setViewPly(null);
                const lastRec = msg.payload.game.log[nextLen - 1];
                if (msg.payload.game.over) {
                  if (msg.payload.game.winner === null) sfx.draw();
                  else if (msg.payload.yourSeat === 'spectator') sfx.move();
                  else if (msg.payload.game.winner === msg.payload.yourSeat) sfx.win();
                  else sfx.loss();
                  triggerHaptic('success');
                  void syncWithBackend(serverUrl, profile).catch(() => {});
                } else if (lastRec?.isCheck) {
                  sfx.check();
                  triggerHaptic('warning');
                } else if (lastRec && lastRec.capturedPieceId !== null) {
                  sfx.capture();
                  triggerHaptic('medium');
                } else if (lastRec?.moverWasFaceDown) {
                  sfx.flip();
                  triggerHaptic('light');
                } else {
                  sfx.move();
                }
              }
              if (!previous?.eloSummary && msg.payload.eloSummary && previous?.game.over) {
                void syncWithBackend(serverUrl, profile).catch(() => {});
              }
              setOnlineRoom(msg.payload);
              setFlipped(msg.payload.yourSeat === 'black');
              setPlayMode('online');
              setNavTab('play');
            } else if (msg.type === 'chat_message') {
              setOnlineRoom((prev) =>
                prev ? { ...prev, chat: [...prev.chat.slice(-40), msg.payload] } : prev,
              );
            } else if (msg.type === 'error') {
              showToast(msg.message);
              if (msg.code === 'SEAT_TOKEN_REQUIRED' || msg.code === 'RANKED_LOCKED') {
                disconnectRoom();
                setJoinError(msg.message);
                setNavTab('lobby');
              }
            }
          } catch {
            // ignore
          }
        };

        ws.onerror = () => { ws.close(); };
        ws.onclose = () => {
          if (roomWsRef.current !== ws || epoch !== connectionEpochRef.current) return;
          setOnlineConnection('reconnecting');
          roomRetryRef.current = setTimeout(() => {
            if (roomWsRef.current === ws) openSocket();
          }, Math.min(5000, 500 * 2 ** Math.min(retryAttempt++, 4)));
        };
      };
      openSocket();
    },
    [serverUrl, profile, showToast, syncWithBackend, disconnectRoom],
  );

  const leaveOnlineRoom = () => {
    const activeMatch =
      onlineRoom &&
      onlineRoom.status === 'playing' &&
      !onlineRoom.game.over &&
      (onlineRoom.yourSeat === 'red' || onlineRoom.yourSeat === 'black');
    if (activeMatch) {
      const rated = onlineRoom.matchType !== 'casual';
      const ok = window.confirm(
        rated
          ? 'Ván Ranked/Swiss đang diễn ra. Rời bàn lúc này sẽ bị xử thua và trừ Elo. Bạn chắc chắn muốn rời?'
          : 'Ván đấu đang diễn ra. Rời bàn lúc này sẽ bị xử thua ván này. Bạn chắc chắn muốn rời?',
      );
      if (!ok) return;
      try {
        roomWsRef.current?.send(JSON.stringify({ type: 'leave_forfeit' }));
      } catch {
        // ignore
      }
      const leavingSocket = roomWsRef.current;
      window.setTimeout(() => {
        if (roomWsRef.current !== leavingSocket) return;
        disconnectRoom();
        void syncWithBackend(serverUrl, profile).catch(() => {});
        startNewLocalGame('bot');
      }, 180);
      return;
    }
    disconnectRoom();
    startNewLocalGame('bot');
  };

  // Move Execution + Puzzle Adjudication Fixes
  const executeMove = useCallback(
    (fromR: number, fromC: number, toR: number, toC: number) => {
      setHintMove(null);
      setHintMessage(null);
      setViewPly(null);

      if (playMode === 'online') {
        if (roomWsRef.current?.readyState !== WebSocket.OPEN) {
          showToast('Đang kết nối lại phòng đấu…');
          return;
        }
        roomWsRef.current.send(JSON.stringify({ type: 'move', fromR, fromC, toR, toC }));
        setSelectedId(null);
        setLegalMoves([]);
        return;
      }

      const res = applyMove(localGame, fromR, fromC, toR, toC);
      if (!res.ok) {
        showToast(res.error);
        return;
      }

      setUndoStack((prev) => [...prev, localGame]);
      setLocalGame(res.state);
      setSelectedId(null);
      setLegalMoves([]);

      if (res.state.over) {
        if (res.state.winner === null) sfx.draw();
        else if (playMode === 'bot' && res.state.winner !== humanSide) sfx.loss();
        else sfx.win();
        triggerHaptic('success');

        const flips = res.state.log.filter((m) => m.moverWasFaceDown).length;
        const outcome: 'win' | 'draw' | 'loss' =
          res.state.winner === null
            ? 'draw'
            : playMode === 'bot'
              ? res.state.winner === humanSide
                ? 'win'
                : 'loss'
              : 'win';
        if (playMode !== 'puzzle') {
          void grantGameReward(
            outcome,
            flips,
            `local-${res.state.log.length}-${res.state.winReason}`,
          );
          const rec: LocalMatchRecord = {
            id: `lm-${Date.now().toString(36)}`,
            gameMode: res.state.gameMode ?? gameMode,
            opponentLabel:
              playMode === 'bot' ? `AI ${BOT_LEVEL_LABELS[botLevel]}` : '2 Người tại chỗ',
            playerSide: playMode === 'bot' ? humanSide : 'red',
            winner: res.state.winner,
            reason: res.state.winReason || 'Kết thúc ván',
            movesCount: res.state.log.length,
            playedAt: Date.now(),
          };
          setLocalMatches((prev) => {
            const next = [rec, ...prev].slice(0, 15);
            try {
              localStorage.setItem(LOCAL_MATCHES_KEY, JSON.stringify(next));
            } catch {
              // ignore
            }
            return next;
          });
        }
      } else if (res.record.isCheck) {
        sfx.check();
        triggerHaptic('warning');
      } else if (res.record.capturedPieceId !== null) {
        sfx.capture();
        triggerHaptic('medium');
      } else if (res.record.moverWasFaceDown) {
        sfx.flip();
        triggerHaptic('light');
      } else {
        sfx.move();
        triggerHaptic('light');
      }

      if (playMode === 'puzzle') {
        const moverSide = localGame.turn;
        if (moverSide === activePuzzle.turn) {
          const expected = activePuzzle.solution[puzzleStep];
          const isExpected =
            !!expected &&
            expected.fromR === fromR &&
            expected.fromC === fromC &&
            expected.toR === toR &&
            expected.toC === toC;
          const isFinalStep = puzzleStep >= activePuzzle.solution.length - 1;
          const wonPuzzle = res.state.over && res.state.winner === activePuzzle.turn;
          const solvedNow =
            wonPuzzle || (activePuzzle.goalType === 'tactic' && isExpected && isFinalStep);

          if (solvedNow) {
            setPuzzleSolvedThisRun(true);
            setPuzzleBanner(
              isExpected
                ? `Nước giải tối ưu! Đã phá giải "${activePuzzle.title}" (+${activePuzzle.rewardCoins} Xu). Bấm "Thế tiếp theo" để chơi tiếp.`
                : `Đã giải thành công "${activePuzzle.title}"! (+${activePuzzle.rewardCoins} Xu · biến thắng hợp lệ, bấm Gợi ý để xem đường tối ưu).`,
            );
            if (!solvedPuzzles.includes(activePuzzle.id)) {
              const next = [...solvedPuzzles, activePuzzle.id];
              setSolvedPuzzles(next);
              try {
                localStorage.setItem(PUZZLE_DONE_KEY, JSON.stringify(next));
              } catch {
                // ignore
              }
            }
            void grantGameReward('puzzle', 0, `puzzle-${activePuzzle.id}`);
          } else if (isExpected && !isFinalStep && !res.state.over) {
            setPuzzleStep((s) => s + 1);
            setPuzzleBanner('Nước mở chuẩn xác! Đối phương đang đỡ — chuẩn bị tung đòn kết liễu.');
          } else if (!res.state.over) {
            setPuzzleStep((s) => s + 1);
            setPuzzleBanner(
              `Nước này chưa dứt điểm — bấm "Đi lại" để thử hướng khác hoặc xem Gợi ý.`,
            );
          } else {
            setPuzzleSolvedThisRun(false);
            setPuzzleBanner('Chưa giải được thế cờ — bấm "Đi lại" hoặc "Giải lại" để thử lại.');
          }
        } else {
          // Opponent reply inside multi-move puzzle
          setPuzzleStep((s) => s + 1);
          if (!res.state.over && puzzleStep + 1 >= activePuzzle.solution.length - 1) {
            setPuzzleBanner('Đến lượt bạn tung đòn kết liễu cuối cùng!');
          }
        }
      }
    },
    [
      playMode,
      gameMode,
      botLevel,
      localGame,
      humanSide,
      activePuzzle,
      puzzleStep,
      solvedPuzzles,
      showToast,
      grantGameReward,
    ],
  );

  const executeMoveRef = useRef(executeMove);
  executeMoveRef.current = executeMove;

  // Bot reply in Bot mode AND opponent reply in Puzzle mode when unsolved
  useEffect(() => {
    if (localGame.over) return;
    const isBotTurn = playMode === 'bot' && localGame.turn !== humanSide;
    const isPuzzleReplyTurn =
      playMode === 'puzzle' && !puzzleSolvedThisRun && localGame.turn !== activePuzzle.turn;
    if (!isBotTurn && !isPuzzleReplyTurn) return;

    let cancelled = false;
    setBotThinking(true);

    const dispatchBotPick = (
      pick: { fromR: number; fromC: number; toR: number; toC: number } | null,
    ) => {
      if (cancelled) return;
      setBotThinking(false);
      if (pick) {
        executeMoveRef.current(pick.fromR, pick.fromC, pick.toR, pick.toC);
        return;
      }
      const legal = allLegalMoves(
        localGame.turn,
        localGame.pieces,
        localGame.gameMode ?? 'co_up',
      );
      if (legal.length > 0) {
        const fb = legal[0];
        executeMoveRef.current(fb.piece.row, fb.piece.col, fb.move.r, fb.move.c);
      }
    };

    if (isPuzzleReplyTurn) {
      const scriptedReply = activePuzzle.solution[puzzleStep];
      const timer = window.setTimeout(() => {
        if (cancelled) return;
        if (scriptedReply) {
          const check = applyMove(
            localGame,
            scriptedReply.fromR,
            scriptedReply.fromC,
            scriptedReply.toR,
            scriptedReply.toC,
          );
          if (check.ok) {
            setBotThinking(false);
            executeMoveRef.current(
              scriptedReply.fromR,
              scriptedReply.fromC,
              scriptedReply.toR,
              scriptedReply.toC,
            );
            return;
          }
        }
        void computeBotMoveAsync(localGame, 'hard')
          .then(dispatchBotPick)
          .catch(() => dispatchBotPick(null));
      }, 320);
      return () => {
        cancelled = true;
        window.clearTimeout(timer);
        setBotThinking(false);
      };
    }

    void computeBotMoveAsync(localGame, botLevel)
      .then(dispatchBotPick)
      .catch(() => dispatchBotPick(null));
    return () => {
      cancelled = true;
      setBotThinking(false);
    };
  }, [
    playMode,
    localGame,
    humanSide,
    botLevel,
    activePuzzle.turn,
    activePuzzle.solution,
    puzzleStep,
    puzzleSolvedThisRun,
  ]);

  const handleSquareTap = useCallback(
    (r: number, c: number) => {
      if (isReplaying) {
        setViewPly(null);
        return;
      }
      if (liveGame.over) return;
      if (playMode === 'bot' && (botThinking || liveGame.turn !== humanSide)) return;
      if (playMode === 'puzzle' && (botThinking || liveGame.turn !== activePuzzle.turn)) return;
      if (playMode === 'online') {
        if (!onlineRoom || onlineRoom.status !== 'playing') return;
        if (onlineRoom.yourSeat !== liveGame.turn) return;
      }

      const tapped = liveGame.pieces.find((p) => !p.captured && p.row === r && p.col === c) ?? null;

      if (hintMove && hintMove.toR === r && hintMove.toC === c) {
        const hintPiece = liveGame.pieces.find(
          (p) =>
            !p.captured &&
            p.row === hintMove.fromR &&
            p.col === hintMove.fromC &&
            p.side === liveGame.turn,
        );
        if (hintPiece) {
          const hintLegal = legalMovesForPiece(hintPiece, liveGame.pieces).find(
            (m) => m.r === r && m.c === c,
          );
          if (hintLegal) {
            const warnText = previewMoveOutcomeWarning(liveGame, hintPiece.id, hintLegal);
            if (warnText) {
              setPendingDrawMove({
                fromR: hintPiece.row,
                fromC: hintPiece.col,
                toR: r,
                toC: c,
                reasonText: warnText,
              });
              return;
            }
            executeMove(hintPiece.row, hintPiece.col, r, c);
            return;
          }
        }
      }

      if (selectedId !== null) {
        const targetMove = legalMoves.find((m) => m.r === r && m.c === c);
        if (targetMove) {
          const selPiece = liveGame.pieces.find((p) => p.id === selectedId);
          if (selPiece) {
            const warnText = previewMoveOutcomeWarning(liveGame, selPiece.id, targetMove);
            if (warnText) {
              setPendingDrawMove({
                fromR: selPiece.row,
                fromC: selPiece.col,
                toR: r,
                toC: c,
                reasonText: warnText,
              });
              return;
            }
            executeMove(selPiece.row, selPiece.col, r, c);
            return;
          }
        }
      }

      if (tapped && tapped.side === liveGame.turn) {
        if (tapped.id === selectedId) {
          setSelectedId(null);
          setLegalMoves([]);
        } else {
          setSelectedId(tapped.id);
          setLegalMoves(legalMovesForPiece(tapped, liveGame.pieces, liveGame.gameMode ?? 'co_up'));
          triggerHaptic('light');
        }
      } else {
        setSelectedId(null);
        setLegalMoves([]);
      }
    },
    [
      isReplaying,
      liveGame,
      playMode,
      botThinking,
      humanSide,
      activePuzzle.turn,
      onlineRoom,
      hintMove,
      selectedId,
      legalMoves,
      executeMove,
    ],
  );

  const handleConfirmDrawWarn = useCallback(() => {
    if (!pendingDrawMove) return;
    const mv = pendingDrawMove;
    setPendingDrawMove(null);
    executeMove(mv.fromR, mv.fromC, mv.toR, mv.toC);
  }, [pendingDrawMove, executeMove]);

  const handleCancelDrawWarn = useCallback(() => setPendingDrawMove(null), []);
  const handleExitReplay = useCallback(() => setViewPly(null), []);
  const handleBoardNewOrRematch = useCallback(() => {
    if (playMode === 'online') {
      roomWsRef.current?.send(JSON.stringify({ type: 'rematch' }));
    } else if (playMode === 'puzzle') {
      startPuzzle(activePuzzle);
    } else {
      startNewLocalGame(playMode);
    }
  }, [playMode, activePuzzle, startPuzzle, startNewLocalGame]);

  const handleHint = async () => {
    if (playMode === 'online' || liveGame.over) return;
    const applyHintVisual = (pick: { fromR: number; fromC: number; toR: number; toC: number }, extraNote?: string) => {
      setHintMove(pick);
      const piece = liveGame.pieces.find(
        (p) => !p.captured && p.row === pick.fromR && p.col === pick.fromC,
      );
      if (piece) {
        setSelectedId(piece.id);
        setLegalMoves(legalMovesForPiece(piece, liveGame.pieces, liveGame.gameMode ?? 'co_up'));
      }
      const fc = (flipped ? 8 - pick.fromC : pick.fromC) + 1;
      const fr = (flipped ? 9 - pick.fromR : pick.fromR) + 1;
      const tc = (flipped ? 8 - pick.toC : pick.toC) + 1;
      const tr = (flipped ? 9 - pick.toR : pick.toR) + 1;
      const msg = `Gợi ý: cột ${fc}, hàng ${fr} -> cột ${tc}, hàng ${tr}${extraNote ? ` (${extraNote})` : ''}`;
      setHintMessage(msg);
      showToast(msg);
    };

    if (playMode === 'puzzle') {
      const hintStep = activePuzzle.solution[puzzleStep] ?? activePuzzle.solution[0];
      if (hintStep && localGame.log.length === puzzleStep) {
        applyHintVisual(hintStep, activePuzzle.hint);
        return;
      }
      setBotThinking(true);
      const pick = await computeBotMoveAsync(localGame, 'hard');
      setBotThinking(false);
      if (pick) applyHintVisual(pick, activePuzzle.hint);
      return;
    }
    setBotThinking(true);
    const pick = await computeBotMoveAsync(localGame, 'hard');
    setBotThinking(false);
    if (pick) applyHintVisual(pick);
  };

  const stopMatchmakePolling = useCallback(() => {
    if (matchmakeTimerRef.current) {
      window.clearTimeout(matchmakeTimerRef.current);
      matchmakeTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => stopMatchmakePolling(), [stopMatchmakePolling, profile.id, serverUrl]);

  const handleCancelMatchmake = useCallback(async () => {
    stopMatchmakePolling();
    setMatchmakeState('idle');
    setMatchmakeInfo(null);
    try {
      await apiClient.cancelMatchmake(serverUrl, profile.id);
    } catch {
      // ignore
    }
  }, [stopMatchmakePolling, serverUrl, profile.id]);

  // Lobby & Tournament handlers
  const handleQuickMatchmake = useCallback(
    async (continueWaiting = false) => {
      stopMatchmakePolling();
      setRankedLockError(null);
      setMatchmakeState('searching');
      const modeElo = profile.ratings?.[gameMode]?.elo ?? profile.elo;
      const effectiveReveal: RevealMode = gameMode === 'co_tuong' ? 'flip' : revealMode;

      const isCurrent = () => sessionRef.current.playerId === profile.id && sessionRef.current.serverUrl === serverUrl;
      const pollOnce = async (suppressPrompt: boolean) => {
        if (!isCurrent()) return;
        try {
          const res = await apiClient.matchmake(serverUrl, {
            playerId: profile.id,
            name: profile.name,
            elo: modeElo,
            avatarColor: profile.avatarColor,
            gameMode,
            timeControl,
            revealMode: effectiveReveal,
          });
          if (!isCurrent()) return;
          if (res.status === 'matched') {
            stopMatchmakePolling();
            setMatchmakeState('idle');
            setMatchmakeInfo(null);
            void connectToRoom(res.roomCode);
            return;
          }
          setMatchmakeInfo({
            waitedMs: res.waitedMs,
            searchRange: res.searchRange,
            gameMode,
          });
          if (!suppressPrompt && res.waitedMs >= (res.botSuggestAfterMs || MATCHMAKE_BOT_SUGGEST_MS)) {
            setMatchmakeState('bot_prompt');
            return;
          }
          setMatchmakeState('searching');
          matchmakeTimerRef.current = window.setTimeout(() => {
            void pollOnce(suppressPrompt);
          }, 2500);
        } catch (err) {
          stopMatchmakePolling();
          setMatchmakeState('idle');
          setMatchmakeInfo(null);
          if (err instanceof ApiError && err.code === 'RANKED_LOCKED') {
            setRankedLockError(err.message);
            showToast(err.message);
            void apiClient
              .getProfile(serverUrl, profile.id)
              .then((pRes) => {
                setProfile(pRes.profile);
                localStorage.setItem(PROFILE_KEY, JSON.stringify(pRes.profile));
              })
              .catch(() => {});
          } else {
            showToast('Không kết nối được máy chủ ghép cặp.');
          }
        }
      };

      await pollOnce(continueWaiting);
    },
    [
      stopMatchmakePolling,
      serverUrl,
      profile,
      gameMode,
      timeControl,
      revealMode,
      connectToRoom,
      showToast,
    ],
  );

  const handleCreateRoom = async () => {
    try {
      const modeElo = profile.ratings?.[gameMode]?.elo ?? profile.elo;
      const effectiveReveal: RevealMode = gameMode === 'co_tuong' ? 'flip' : revealMode;
      const res = await apiClient.createRoom(serverUrl, {
        hostName: profile.name,
        hostElo: modeElo,
        gameMode,
        matchType: 'casual',
        timeControl,
        revealMode: effectiveReveal,
        isPublic: roomPublic,
      });
      void connectToRoom(res.code);
    } catch {
      showToast('Không tạo được phòng đấu trên Cloudflare.');
    }
  };

  const handleJoinTournament = async (id: string) => {
    try {
      const res = await apiClient.joinTournament(serverUrl, id, {
        playerId: profile.id,
        name: profile.name,
        elo: profile.elo,
      });
      setTournaments(res.tournaments);
      showToast('Đã ghi danh vào giải Swiss!');
    } catch {
      showToast('Cần kết nối Cloudflare để ghi danh giải đấu.');
    }
  };

  const handlePlayTournament = async (id: string) => {
    try {
      const res = await apiClient.playTournament(serverUrl, id, {
        playerId: profile.id,
        name: profile.name,
        elo: profile.elo,
        avatarColor: profile.avatarColor,
      });
      void connectToRoom(res.roomCode);
    } catch {
      showToast('Không tìm được trận giải đấu lúc này.');
    }
  };

  // Vault & Account handlers
  const handleCheckin = async () => {
    if (wallet.checkedInToday) return;
    if (serverStatus === 'online') {
      try {
        const res = await apiClient.claimCheckin(serverUrl, profile.id);
        saveWalletLocal(res.wallet);
        sfx.win();
        triggerHaptic('success');
        showToast(`Điểm danh +${res.coinsAdded} Xu, +${res.gemsAdded} Ngọc`);
        return;
      } catch {
        // fallback below
      }
    }
    const dayIndex = wallet.checkinStreak % 7;
    const reward = DAILY_STREAK_REWARDS[dayIndex];
    const today = new Date().toISOString().slice(0, 10);
    saveWalletLocal({
      ...wallet,
      coins: wallet.coins + reward.coins,
      gems: wallet.gems + reward.gems,
      checkinStreak: wallet.checkinStreak + 1,
      lastCheckinDay: today,
      checkedInToday: true,
    });
    sfx.win();
    triggerHaptic('success');
    showToast(`Điểm danh +${reward.coins} Xu, +${reward.gems} Ngọc`);
  };

  const handleClaimQuest = async (questId: string) => {
    if (serverStatus === 'online') {
      try {
        const res = await apiClient.claimQuest(serverUrl, profile.id, questId);
        saveWalletLocal(res.wallet);
        sfx.flip();
        showToast('Đã nhận thưởng nhiệm vụ.');
        return;
      } catch {
        // fallback
      }
    }
    const target = wallet.quests.find((q) => q.id === questId);
    if (!target || target.claimed || target.progress < target.target) return;
    saveWalletLocal({
      ...wallet,
      coins: wallet.coins + target.rewardCoins,
      gems: wallet.gems + target.rewardGems,
      quests: wallet.quests.map((q) => (q.id === questId ? { ...q, claimed: true } : q)),
    });
    sfx.flip();
    showToast(`+${target.rewardCoins} Xu, +${target.rewardGems} Ngọc`);
  };

  const handleOpenChest = async () => {
    if (wallet.coins < CHEST_COST_COINS) {
      showToast(`Cần ${CHEST_COST_COINS} Xu để mở Rương Bí Ẩn.`);
      return;
    }
    if (serverStatus === 'online') {
      try {
        const res = await apiClient.openChest(serverUrl, profile.id);
        saveWalletLocal(res.wallet);
        setLastChestReward(res.reward);
        sfx.win();
        triggerHaptic('success');
        return;
      } catch {
        // fallback
      }
    }
    const reward = rollMysteryChestReward(wallet.owned);
    const nextOwned = reward.item ? [...wallet.owned, reward.item.id] : wallet.owned;
    saveWalletLocal({
      ...wallet,
      coins: wallet.coins - CHEST_COST_COINS + reward.coinsDelta,
      gems: wallet.gems + reward.gemsDelta,
      owned: Array.from(new Set(nextOwned)),
    });
    setLastChestReward(reward);
    sfx.win();
    triggerHaptic('success');
  };

  const handleBuyItem = async (itemId: string) => {
    const item = findShopItem(itemId);
    if (!item || wallet.owned.includes(itemId)) return;
    if (serverStatus === 'online') {
      try {
        const res = await apiClient.buyShopItem(serverUrl, profile.id, itemId);
        saveWalletLocal(res.wallet);
        sfx.flip();
        showToast(`Đã mở khóa & trang bị ${item.name}.`);
        return;
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Không đủ số dư.');
        return;
      }
    }
    if (item.currency === 'coins' && wallet.coins < item.price) {
      showToast(`Cần ${item.price} Xu.`);
      return;
    }
    if (item.currency === 'gems' && wallet.gems < item.price) {
      showToast(`Cần ${item.price} Ngọc.`);
      return;
    }
    saveWalletLocal({
      ...wallet,
      coins: item.currency === 'coins' ? wallet.coins - item.price : wallet.coins,
      gems: item.currency === 'gems' ? wallet.gems - item.price : wallet.gems,
      owned: [...wallet.owned, item.id],
      equipped: { ...wallet.equipped, [item.slot]: item.id },
    });
    sfx.flip();
    showToast(`Đã mở khóa & trang bị ${item.name}.`);
  };

  const handleEquipItem = async (slot: CosmeticSlot, itemId: string) => {
    if (!wallet.owned.includes(itemId)) return;
    if (serverStatus === 'online') {
      try {
        const res = await apiClient.equipItem(serverUrl, profile.id, slot, itemId);
        saveWalletLocal(res.wallet);
        showToast('Đã thay trang bị mới.');
        return;
      } catch {
        // fallback
      }
    }
    saveWalletLocal({
      ...wallet,
      equipped: { ...wallet.equipped, [slot]: itemId },
    });
    showToast('Đã thay trang bị mới.');
  };

  const handleActivatePlan = async (planId: 'pro-monthly' | 'pro-yearly' | 'ad-free') => {
    if (serverStatus === 'online') {
      try {
        const res = await apiClient.activatePlan(serverUrl, profile.id, planId);
        saveWalletLocal(res.wallet);
        sfx.win();
        showToast('Đã kích hoạt quyền lợi thành công!');
        return;
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Không kích hoạt được gói.');
        return;
      }
    }
    const nextOwned =
      planId === 'pro-yearly'
        ? Array.from(new Set([...wallet.owned, 'gold-dragon']))
        : wallet.owned;
    saveWalletLocal({
      ...wallet,
      proPlan: planId === 'pro-monthly' ? 'monthly' : planId === 'pro-yearly' ? 'yearly' : wallet.proPlan,
      adFree: true,
      owned: nextOwned,
    });
    sfx.win();
    showToast('Đã kích hoạt gói (lưu cục bộ khi ngoại tuyến).');
  };

  const handleLoginAccount = async (username: string, pin: string) => {
    try {
      const res = await apiClient.authLogin(serverUrl, {
        username,
        pin,
        currentPlayerId: profile.id,
        name: profile.name,
        avatarColor: profile.avatarColor,
      });
      disconnectRoom();
      sessionRef.current = { playerId: res.profile.id, serverUrl };
      setProfile(res.profile);
      localStorage.setItem(PROFILE_KEY, JSON.stringify(res.profile));
      saveWalletLocal(res.wallet);
      showToast(
        res.created
          ? `Đã tạo và liên kết tài khoản @${res.accountName}.`
          : `Đã đăng nhập & đồng bộ tài khoản @${res.accountName}.`,
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Đăng nhập thất bại.');
    }
  };

  const handleChangePin = async (
    username: string,
    oldPin: string,
    newPin: string,
  ): Promise<boolean> => {
    try {
      await apiClient.authChangePin(serverUrl, {
        username,
        oldPin,
        newPin,
        playerId: profile.id,
      });
      showToast(`Đã cập nhật mã PIN mới cho @${username}.`);
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không đổi được mã PIN.');
      return false;
    }
  };

  const handleLogoutAccount = () => {
    clearSessionToken(profile.id);
    const guest = createGuestProfile();
    const guestWallet = defaultWallet(guest.id);
    disconnectRoom();
    sessionRef.current = { playerId: guest.id, serverUrl };
    setProfile(guest);
    localStorage.setItem(PROFILE_KEY, JSON.stringify(guest));
    saveWalletLocal(guestWallet);
    void syncWithBackend(serverUrl, guest).catch(() => {});
    showToast('Đã đăng xuất tài khoản. Chuyển sang hồ sơ khách mới.');
  };

  // Clocks for online strips
  const { redClockMs, blackClockMs } = useMemo(() => {
    if (!onlineRoom) return { redClockMs: 0, blackClockMs: 0 };
    if (onlineRoom.status !== 'playing' || onlineRoom.game.over || onlineRoom.timeControl === 'unlimited') {
      return { redClockMs: onlineRoom.redTimeMs, blackClockMs: onlineRoom.blackTimeMs };
    }
    const elapsed = Math.max(0, clockNow - onlineRoom.lastTickAt);
    return {
      redClockMs:
        onlineRoom.game.turn === 'red'
          ? Math.max(0, onlineRoom.redTimeMs - elapsed)
          : onlineRoom.redTimeMs,
      blackClockMs:
        onlineRoom.game.turn === 'black'
          ? Math.max(0, onlineRoom.blackTimeMs - elapsed)
          : onlineRoom.blackTimeMs,
    };
  }, [onlineRoom, clockNow]);

  const topSide: Side = flipped ? 'red' : 'black';
  const bottomSide: Side = flipped ? 'black' : 'red';

  const activeGameMode: GameMode = isServerReplay
    ? loadedReplay.gameMode
    : playMode === 'online' && onlineRoom
      ? (onlineRoom.gameMode ?? 'co_up')
      : liveGame.gameMode ?? gameMode;

  const sideSeat = (s: Side) => {
    if (isServerReplay) {
      return {
        name: s === 'red' ? loadedReplay.redName : loadedReplay.blackName,
        elo: 1200,
        color: s === 'red' ? '#b43222' : '#2e3440',
        clock: null,
        frame: 'none' as const,
      };
    }
    if (playMode === 'online' && onlineRoom) {
      const seat = s === 'red' ? onlineRoom.red : onlineRoom.black;
      return {
        name: seat?.name ?? 'Đang chờ kỳ thủ…',
        elo: seat?.elo ?? 1200,
        color: seat?.avatarColor ?? (s === 'red' ? '#b43222' : '#2f66c2'),
        clock: onlineRoom.timeControl === 'unlimited' ? null : s === 'red' ? redClockMs : blackClockMs,
        frame: seat?.playerId === profile.id ? wallet.equipped.avatarFrame : ('none' as const),
      };
    }
    const modeElo = profile.ratings?.[activeGameMode]?.elo ?? profile.elo;
    if (playMode === 'bot') {
      const isHuman = s === humanSide;
      return {
        name: isHuman ? profile.name : `AI ${BOT_LEVEL_LABELS[botLevel]} (Không tính Elo)`,
        elo: isHuman ? modeElo : BOT_LEVEL_ELOS[botLevel],
        color: isHuman ? profile.avatarColor : '#475060',
        clock: null,
        frame: isHuman ? wallet.equipped.avatarFrame : ('none' as const),
      };
    }
    return {
      name: s === 'red' ? 'Bên Đỏ' : 'Bên Đen',
      elo: 1200,
      color: s === 'red' ? '#b43222' : '#2e3440',
      clock: null,
      frame: 'none' as const,
    };
  };

  const topInfo = sideSeat(topSide);
  const bottomInfo = sideSeat(bottomSide);

  const onlineTag =
    onlineRoom?.matchType === 'swiss'
      ? 'Swiss · Tính Elo'
      : onlineRoom?.matchType === 'ranked'
        ? 'Ranked · Tính Elo'
        : 'Tùy chọn · Không tính Elo';

  const modeLabel =
    playMode === 'online'
      ? `${GAME_MODE_LABELS[activeGameMode]} · ${onlineTag} · #${onlineRoom?.code ?? '---'}`
      : playMode === 'puzzle'
        ? `Cờ thế · ${activePuzzle.title}`
        : playMode === 'hotseat'
          ? `${GAME_MODE_LABELS[activeGameMode]} · 2 Người (Không tính Elo)`
          : `${GAME_MODE_LABELS[activeGameMode]} · Đấu Bot · ${BOT_LEVEL_LABELS[botLevel]} (Không tính Elo)`;

  const navItems: Array<{ id: NavTab; label: string; icon: React.ReactNode }> = [
    { id: 'play', label: 'Đấu', icon: <IconBoard size={17} /> },
    { id: 'compete', label: 'Thi đấu', icon: <IconTrophy size={17} /> },
    { id: 'lobby', label: 'Sảnh', icon: <IconGlobe size={17} /> },
    { id: 'vault', label: 'Kho quà', icon: <IconVault size={17} /> },
    { id: 'profile', label: 'Hồ sơ', icon: <IconUser size={17} /> },
  ];

  const handleDownloadJson = () => {
    const json = exportMatchJson(liveGame);
    try {
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `co-up-viet-${Date.now()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('Đã tải file biên bản JSON xuống máy.');
    } catch {
      void nativeShare('Biên bản Cờ Úp Việt', json);
      showToast('Đã sao chép biên bản JSON.');
    }
  };

  const handleCopyFen = async () => {
    const fen = toJieqiFen(liveGame);
    await nativeShare('Jieqi FEN', fen);
    showToast(`Đã sao chép Jieqi FEN: ${fen.slice(0, 36)}…`);
  };

  const handleToggleDarkQuick = () => {
    const next: ColorMode = colorMode === 'dark' ? 'light' : 'dark';
    setColorMode(next);
  };

  const openSetupModal = () => {
    setDraftMode(playMode === 'hotseat' ? 'hotseat' : playMode === 'puzzle' ? 'puzzle' : 'bot');
    setDraftGameMode(gameMode);
    setDraftBotLevel(botLevel);
    setDraftRevealMode(revealMode);
    setDraftSide(humanSide);
    setSetupOpen(true);
  };

  const applySetupChoice = () => {
    if (draftMode === 'puzzle') {
      setSetupOpen(false);
      handleNextPuzzle();
      return;
    }
    if (liveGame.log.length > 0 && !liveGame.over && playMode !== 'online') {
      setSetupOpen(false);
      setConfirmNewGameModal(true);
      return;
    }
    setSetupOpen(false);
    startNewLocalGame(draftMode, draftRevealMode, draftSide, draftBotLevel, draftGameMode);
  };

  const rulesSection = (
    <section className="glass-bento card-pad stack-gap" style={{ gap: 8 }}>
      <h3 style={{ margin: 0 }}>{activeGameMode === 'co_tuong' ? 'Luật Cờ Tướng' : 'Luật Cờ Úp Chuẩn Việt Nam'}</h3>
      {activeGameMode === 'co_tuong' ? <>
        <p className="hint-note"><strong>1. Bàn cờ mở:</strong> Cả 32 quân ngửa từ đầu; không xáo mặt quân và không có luật lật quân.</p>
        <p className="hint-note"><strong>2. Cung & sông:</strong> Tướng, Sĩ ở trong cung; Tượng không qua sông. Mã bị cản chân, Tượng bị cản mắt; Pháo cần đúng một quân làm ngòi khi ăn.</p>
        <p className="hint-note"><strong>3. Kết thúc:</strong> Chiếu bí hoặc hết nước hợp lệ đều thua. Hòa khi chỉ còn quân phòng thủ, đủ {NO_CAP_LIMIT} lượt không ăn quân hoặc lặp thế hợp lệ ba lần. Chiếu dai/đuổi dai bị xử thua.</p>
      </> : <>
      <p className="hint-note">
        <strong>1. Khởi tạo & Đi quân úp:</strong> 2 Tướng đặt ngửa; 30 quân còn lại úp và xáo ngẫu nhiên. Nước đầu của quân úp đi theo vị trí đứng, tới ô đích tự lật ngửa.
      </p>
      <p className="hint-note">
        <strong>2. Sĩ & Tượng sau khi lật:</strong> Quân Sĩ đã lật được phép ra khỏi cung; quân Tượng đã lật được phép qua sông khắp bàn.
      </p>
      <p className="hint-note">
        <strong>3. Quân úp ăn quân úp:</strong> Mọi quân đều có thể ăn quân úp đối phương; quân thực hiện nước ăn nếu đang úp sẽ tự lật lên ngay.
      </p>
      <p className="hint-note">
        <strong>4. Chế độ ăn quân úp:</strong> Chuẩn gồm 2 chế độ <em>Lật quân ăn</em> (mặc định) và <em>Không lật quân ăn</em> (giấu đến hết ván), kèm chế độ Giải đấu <em>Chỉ người ăn thấy</em>.
      </p>
      <p className="hint-note">
        <strong>5. Hòa, Chiếu dai & Đuổi dai:</strong> Sĩ/Tượng đã lật vẫn có thể tấn công. Hòa khi chỉ còn hai Tướng, đủ {NO_CAP_LIMIT} lượt (60 nước mỗi bên) không ăn quân, hoặc lặp thế cờ 3 lần. Bên nào chiếu dai hoặc đuổi dai quân không có bảo vệ qua vòng lặp 3 lần sẽ bị xử thua.
      </p>
      </>}
    </section>
  );

  const pageTitle =
    navTab === 'play'
      ? 'Bàn Đấu'
      : navTab === 'compete'
        ? 'Thi Đấu & Cờ Thế'
        : navTab === 'lobby'
          ? 'Sảnh Online'
          : navTab === 'vault'
            ? 'Kho Quà & Cửa Hàng'
            : 'Hồ Sơ & Hệ Thống';

  return (
    <div className={`studio-shell${navTab === 'play' ? ' in-play-mobile' : ''}`}>
      {/* Desktop Left Sidebar */}
      <aside className="studio-rail">
        <div className="rail-brand">
          <div className="rail-crest">
            <BrandLogo size={38} />
          </div>
          <div>
            <div className="rail-title">Cờ Úp Việt</div>
            <div className="rail-sub">
              <span
                className="dot"
                style={{
                  background:
                    serverStatus === 'online'
                      ? 'var(--green)'
                      : serverStatus === 'offline'
                        ? 'var(--rose)'
                        : 'var(--muted)',
                }}
              />
              <span>{serverStatus === 'online' ? 'Cloudflare Online' : 'Ngoại tuyến'}</span>
            </div>
          </div>
        </div>

        <nav className="rail-nav" aria-label="Điều hướng chính">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`rail-btn${navTab === item.id ? ' active' : ''}`}
              onClick={() => {
                if (item.id === 'play' && playMode === 'puzzle') {
                  startNewLocalGame('bot');
                  return;
                }
                setNavTab(item.id);
              }}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="rail-foot">
          <div className="rail-wallet">
            <span className="glass-dot-tag">
              <span className="dot" style={{ background: 'var(--amber)' }} />
              {wallet.coins} Xu
            </span>
            <span className="glass-dot-tag">
              <span className="dot" style={{ background: 'var(--primary)' }} />
              {wallet.gems} Ngọc
            </span>
          </div>

          <div
            className="rail-profile-card"
            onClick={() => setNavTab('profile')}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => e.key === 'Enter' && setNavTab('profile')}
          >
            <AvatarWithFrame
              name={profile.name}
              color={profile.avatarColor}
              frame={wallet.equipped.avatarFrame}
              size={34}
            />
            <div className="rail-profile-meta">
              <span className="rail-profile-name">{profile.name}</span>
              <RankBadge elo={profile.ratings?.[activeGameMode]?.elo ?? profile.elo} compact />
            </div>
          </div>

          <span className="hint-note" style={{ fontSize: 11, paddingLeft: 4 }}>
            v2.6.0 · Liquid Glass
          </span>
        </div>
      </aside>

      {/* Mobile Compact Topbar */}
      <header className="mobile-topbar">
        <div className="mobile-brand">
          <span className="rail-crest">
            <BrandLogo size={28} />
          </span>
          <span>Cờ Úp Việt</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span className="glass-dot-tag compact">
            <span className="dot" style={{ background: 'var(--amber)' }} />
            {wallet.coins}
          </span>
          <span className="glass-dot-tag compact">
            <span className="dot" style={{ background: 'var(--primary)' }} />
            {wallet.gems}
          </span>
          <button
            type="button"
            className={`glass-icon-btn${muted ? ' active' : ''}`}
            aria-label={muted ? 'Bật âm thanh' : 'Tắt âm thanh'}
            aria-pressed={muted}
            onClick={() => setMuted((m) => !m)}
          >
            {muted ? <IconVolumeOff size={15} /> : <IconVolumeOn size={15} />}
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="studio-main">
        {/* Breathing Desktop Topbar (Zero clutter, circular frosted icon buttons) */}
        <header className="desktop-topbar">
          <div className="topbar-left">
            <h1 className="topbar-title">{pageTitle}</h1>
            <span className="glass-dot-tag">
              <span className="dot" style={{ background: 'var(--primary)' }} />
              {modeLabel}
            </span>
          </div>

          <div className="topbar-right">
            <button
              type="button"
              className="glass-icon-btn"
              title={muted ? 'Đang tắt âm thanh — bấm để bật' : 'Đang bật âm thanh — bấm để tắt'}
              aria-label={muted ? 'Bật âm thanh' : 'Tắt âm thanh'}
              aria-pressed={muted}
              onClick={() => setMuted((m) => !m)}
            >
              {muted ? <IconVolumeOff size={15} /> : <IconVolumeOn size={15} />}
            </button>
            <button
              type="button"
              className="glass-icon-btn"
              title="Độ trong suốt Liquid Glass"
              aria-label="Điều chỉnh độ trong suốt kính"
              onClick={() => setGlassPopoverOpen((o) => !o)}
            >
              <IconDrop size={15} />
            </button>
            <button
              type="button"
              className="glass-icon-btn"
              title={colorMode === 'dark' ? 'Chuyển nền sáng' : 'Chuyển nền tối'}
              aria-label="Đổi chế độ sáng tối"
              onClick={handleToggleDarkQuick}
            >
              {colorMode === 'dark' ? <IconSun size={15} /> : <IconMoon size={15} />}
            </button>
            {playMode === 'puzzle' ? (
              <button
                type="button"
                className="glass-cta"
                onClick={() => startNewLocalGame('bot')}
              >
                Thoát Cờ Thế
              </button>
            ) : (
              <button type="button" className="glass-cta" onClick={openSetupModal}>
                Thiết lập ván
              </button>
            )}

            {glassPopoverOpen && (
              <div className="glass-modal glass-popover">
                <div className="section-head" style={{ marginBottom: 2 }}>
                  <strong style={{ fontSize: 12.5 }}>
                    Liquid Glass ({Math.round(glassTr * 100)}%)
                  </strong>
                  <button
                    type="button"
                    className="glass-btn slim"
                    onClick={() => setGlassPopoverOpen(false)}
                  >
                    Xong
                  </button>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(glassTr * 100)}
                  onChange={(e) => setGlassTr(Number(e.target.value) / 100)}
                  aria-label="Thanh trượt độ trong suốt"
                />
                <div className="btn-row">
                  {GLASS_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      className={Math.abs(glassTr - p.val) < 0.03 ? 'glass-cta slim' : 'glass-btn slim'}
                      onClick={() => setGlassTr(p.val)}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </header>

        {navTab === 'play' && (
          <div className="play-workspace">
            <section className="board-column">
              {/* Compact Head Controls */}
              <div className="glass-bento play-head-bar">
                <button type="button" className="glass-btn slim" onClick={openSetupModal}>
                  <IconSliders size={14} />
                  <span>{modeLabel}</span>
                </button>
                <div className="head-toggles">
                  <button
                    type="button"
                    className={boardView === '3d' ? 'glass-cta slim' : 'glass-btn slim'}
                    onClick={() => setBoardView((v) => (v === '2d' ? '3d' : '2d'))}
                  >
                    {boardView === '3d' ? '3D' : '2D'}
                  </button>
                  <button
                    type="button"
                    className="glass-icon-btn"
                    onClick={() => setFlipped((f) => !f)}
                    title="Xoay bàn cờ"
                    aria-label="Xoay bàn cờ"
                  >
                    <IconFlip size={14} />
                  </button>
                  <button
                    type="button"
                    className="glass-icon-btn"
                    onClick={() => setMobileSheetOpen(true)}
                    title="Biên bản & Luật"
                    aria-label="Mở biên bản và luật cờ"
                  >
                    <IconBook size={14} />
                  </button>
                </div>
              </div>

              {/* Opponent Strip */}
              <div
                className={`glass-bento player-strip${
                  !displayedGame.over && displayedGame.turn === topSide ? ' active-turn' : ''
                }`}
              >
                <div className="ps-left">
                  <AvatarWithFrame
                    name={topInfo.name}
                    color={topInfo.color}
                    frame={topInfo.frame}
                    size={30}
                  />
                  <div className="ps-meta">
                    <div className="ps-name-row">
                      <span>{topInfo.name}</span>
                      <RankBadge elo={topInfo.elo} compact />
                    </div>
                    <span className="ps-sub">
                      {sideName(topSide)} ·{' '}
                      {inCheck(topSide, displayedGame.pieces, displayedGame.gameMode ?? 'co_up')
                        ? 'Đang bị chiếu!'
                        : botThinking &&
                            ((playMode === 'bot' && topSide !== humanSide) ||
                              (playMode === 'puzzle' && topSide !== activePuzzle.turn))
                          ? 'Đang tính nước…'
                          : displayedGame.turn === topSide && !displayedGame.over
                            ? 'Đến lượt'
                            : 'Chờ lượt'}
                    </span>
                  </div>
                </div>
                <div className="ps-right">
                  <span
                    className={`clock-box${
                      topInfo.clock !== null && topInfo.clock < 30000 ? ' low' : ''
                    }`}
                  >
                    {topInfo.clock !== null ? formatClock(topInfo.clock) : 'Không giới hạn'}
                  </span>
                  <span className={`turn-dot ${topSide}`} />
                </div>
              </div>

              {isServerReplay && (
                <div className="glass-bento replay-banner">
                  <div className="strip-item">
                    <span className="dot" style={{ background: 'var(--primary)' }} />
                    <span>
                      Biên bản #{loadedReplay.roomCode} · {loadedReplay.redName} vs{' '}
                      {loadedReplay.blackName}
                    </span>
                  </div>
                  <div className="btn-row" style={{ gap: 6 }}>
                    <button
                      type="button"
                      className="glass-btn slim"
                      disabled={analysisState.loading}
                      onClick={() => void handleAnalyzeCurrentGame()}
                    >
                      {analysisState.loading ? 'Đang phân tích...' : 'Phân tích ván'}
                    </button>
                    <button
                      type="button"
                      className="glass-btn slim"
                      onClick={() => {
                        setLoadedReplay(null);
                        setViewPly(null);
                        setAnalysisState({ open: false, loading: false, report: null });
                      }}
                    >
                      Thoát xem lại
                    </button>
                  </div>
                </div>
              )}

              {/* Center Board + Eval Bar */}
              <Board
                game={displayedGame}
                flipped={flipped}
                boardView={boardView}
                boardSkin={wallet.equipped.boardSkin}
                pieceSkin={wallet.equipped.pieceSkin}
                captureEffect={wallet.equipped.captureEffect}
                selectedId={isReplaying ? null : selectedId}
                legalMoves={isReplaying ? [] : legalMoves}
                hintMove={isReplaying ? null : hintMove}
                showViSub={showViSub}
                showEvalBar={showEvalBar && playMode !== 'online'}
                evalData={evalData}
                drawWarnText={pendingDrawMove?.reasonText ?? null}
                eloSummary={!isServerReplay && playMode === 'online' ? (onlineRoom?.eloSummary ?? null) : null}
                yourSeat={activeViewer}
                nonRatedNotice={
                  isServerReplay
                    ? null
                    : playMode === 'bot'
                      ? 'Trận đấu với Bot — Không tính điểm Elo.'
                      : playMode === 'hotseat'
                        ? '2 Người tại chỗ — Không tính điểm Elo.'
                        : null
                }
                onConfirmDrawWarn={handleConfirmDrawWarn}
                onCancelDrawWarn={handleCancelDrawWarn}
                onSquareTap={handleSquareTap}
                onAnalyzeGame={liveGame.log.length > 0 ? () => void handleAnalyzeCurrentGame() : undefined}
                analyzingGame={analysisState.loading}
                onNewOrRematch={
                  isServerReplay
                    ? () => {
                        setLoadedReplay(null);
                        setViewPly(null);
                      }
                    : handleBoardNewOrRematch
                }
                isReplaying={isReplaying}
                onExitReplay={handleExitReplay}
                winActionLabel={
                  isServerReplay
                    ? 'Thoát biên bản'
                    : playMode === 'online'
                      ? 'Đấu lại'
                      : playMode === 'puzzle'
                        ? 'Giải lại'
                        : 'Ván mới'
                }
              />

              {/* Player Strip */}
              <div
                className={`glass-bento player-strip${
                  !displayedGame.over && displayedGame.turn === bottomSide ? ' active-turn' : ''
                }`}
              >
                <div className="ps-left">
                  <AvatarWithFrame
                    name={bottomInfo.name}
                    color={bottomInfo.color}
                    frame={bottomInfo.frame}
                    size={30}
                  />
                  <div className="ps-meta">
                    <div className="ps-name-row">
                      <span>{bottomInfo.name}</span>
                      <RankBadge elo={bottomInfo.elo} compact />
                    </div>
                    <span className="ps-sub">
                      {sideName(bottomSide)} · Đã đi {displayedGame.log.length} nước · Chưa ăn:{' '}
                      {displayedGame.noCapPlies}/{NO_CAP_LIMIT}
                    </span>
                  </div>
                </div>
                <div className="ps-right">
                  <span
                    className={`clock-box${
                      bottomInfo.clock !== null && bottomInfo.clock < 30000 ? ' low' : ''
                    }`}
                  >
                    {bottomInfo.clock !== null ? formatClock(bottomInfo.clock) : 'Không giới hạn'}
                  </span>
                  <span className={`turn-dot ${bottomSide}`} />
                </div>
              </div>

              {/* Active Hint or Puzzle Guidance Line */}
              {(hintMessage || puzzleBanner) && (
                <div className="glass-bento strip-row" style={{ width: '100%', maxWidth: 550 }}>
                  <div className="strip-item">
                    <span className="dot" style={{ background: 'var(--green)' }} />
                    <span>{hintMessage ?? puzzleBanner}</span>
                  </div>
                </div>
              )}

              {/* Replay Scrubber */}
              <ReplayBar
                totalPlies={liveGame.log.length}
                viewPly={viewPly}
                onChangePly={setViewPly}
                availablePlies={
                  isServerReplay
                    ? loadedReplay.snapshots.map((_, i) => i)
                    : playMode === 'online'
                      ? Object.keys(onlineSnapshotsRef.current).map(Number)
                      : undefined
                }
              />

              {/* Action Toolbar */}
              <div className="play-actions-row">
                <div className="play-actions-left">
                  {playMode !== 'online' ? (
                    <>
                      <button
                        type="button"
                        className="glass-cta"
                        onClick={() =>
                          playMode === 'puzzle'
                            ? startPuzzle(activePuzzle)
                            : startNewLocalGame(playMode)
                        }
                      >
                        {playMode === 'puzzle' ? 'Giải lại' : 'Ván mới'}
                      </button>
                      {playMode === 'puzzle' && (
                        <>
                          <button type="button" className="glass-btn" onClick={handleNextPuzzle}>
                            Thế tiếp theo
                          </button>
                          <button
                            type="button"
                            className="glass-btn"
                            onClick={() => startNewLocalGame('bot')}
                          >
                            Thoát Cờ Thế
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        className="glass-btn"
                        disabled={undoStack.length === 0 || botThinking}
                        onClick={() => {
                          const steps =
                            playMode === 'bot' || playMode === 'puzzle'
                              ? Math.min(2, undoStack.length)
                              : 1;
                          const prev = undoStack[undoStack.length - steps];
                          setUndoStack((s) => s.slice(0, s.length - steps));
                          setLocalGame(prev);
                          setSelectedId(null);
                          if (playMode === 'puzzle') {
                            setPuzzleSolvedThisRun(false);
                            setPuzzleStep((st) => Math.max(0, st - steps));
                            setPuzzleBanner(
                              `${activePuzzle.difficulty} · ${activePuzzle.category}: ${activePuzzle.description}`,
                            );
                          }
                          setLegalMoves([]);
                          setHintMove(null);
                          setHintMessage(null);
                          setViewPly(null);
                        }}
                      >
                        Đi lại
                      </button>
                      <button type="button" className="glass-btn" onClick={() => void handleHint()}>
                        Gợi ý
                      </button>
                    </>
                  ) : (
                    <>
                      {onlineRoom && <RoomInviteButton serverUrl={serverUrl} code={onlineRoom.code} />}
                      {onlineConnection === 'reconnecting' && <span role="status" className="hint-note">Đang kết nối lại…</span>}
                      <button
                        type="button"
                        className="glass-btn"
                        disabled={!onlineRoom || onlineRoom.status !== 'playing' || onlineConnection !== 'connected'}
                        onClick={() =>
                          roomWsRef.current?.send(JSON.stringify({ type: 'offer_draw' }))
                        }
                      >
                        Cầu hòa
                      </button>
                      <button
                        type="button"
                        className="glass-btn"
                        disabled={!onlineRoom || onlineRoom.status !== 'playing' || onlineConnection !== 'connected'}
                        onClick={() =>
                          roomWsRef.current?.send(JSON.stringify({ type: 'resign' }))
                        }
                      >
                        Nhận thua
                      </button>
                      <button type="button" className="glass-btn" onClick={leaveOnlineRoom}>
                        Rời phòng
                      </button>
                    </>
                  )}
                </div>

                <div className="play-actions-right">
                  {onlineRoom?.drawOfferBy && onlineRoom.drawOfferBy !== onlineRoom.yourSeat && (
                    <button
                      type="button"
                      className="glass-cta"
                      onClick={() =>
                        roomWsRef.current?.send(
                          JSON.stringify({ type: 'respond_draw', accept: true }),
                        )
                      }
                    >
                      Chấp nhận hòa
                    </button>
                  )}
                  <button type="button" className="glass-btn" onClick={() => void handleCopyFen()}>
                    Sao chép FEN
                  </button>
                  <button type="button" className="glass-btn" onClick={handleDownloadJson}>
                    Tải JSON
                  </button>
                </div>
              </div>
            </section>

            {/* Desktop Right Inspector */}
            <aside className="desktop-inspector">
              <div className="seg-bar">
                <button
                  type="button"
                  className={`seg-btn${inspectorTab === 'pieces' ? ' active' : ''}`}
                  onClick={() => setInspectorTab('pieces')}
                >
                  Quân lật
                </button>
                <button
                  type="button"
                  className={`seg-btn${inspectorTab === 'log' ? ' active' : ''}`}
                  onClick={() => setInspectorTab('log')}
                >
                  Biên bản ({liveGame.log.length})
                </button>
                <button
                  type="button"
                  className={`seg-btn${inspectorTab === 'rules' ? ' active' : ''}`}
                  onClick={() => setInspectorTab('rules')}
                >
                  Luật
                </button>
              </div>

              {inspectorTab === 'pieces' && (
                <>
                  <SidePanel
                    side={topSide}
                    whoLabel={topInfo.name}
                    game={displayedGame}
                    viewer={activeViewer}
                  />
                  <SidePanel
                    side={bottomSide}
                    whoLabel={bottomInfo.name}
                    game={displayedGame}
                    viewer={activeViewer}
                  />
                </>
              )}

              {inspectorTab === 'log' && (
                <section className="glass-bento card-pad">
                  <div className="section-head">
                    <h3>Biên bản (thứ tự thời gian)</h3>
                    {isReplaying && (
                      <button
                        type="button"
                        className="glass-btn slim"
                        onClick={() => setViewPly(null)}
                      >
                        Về hiện tại
                      </button>
                    )}
                  </div>
                  <div className="log-list">
                    {liveGame.log.length === 0 ? (
                      <p className="hint-note">Chưa có nước đi nào.</p>
                    ) : (
                      liveGame.log.map((m) => (
                        <div
                          key={m.ply}
                          className={`log-row${viewPly === m.ply ? ' active' : ''}`}
                          onClick={() => setViewPly(m.ply)}
                        >
                          <span style={{ color: 'var(--muted)', fontSize: 11 }}>
                            Nước #{m.ply} · {sideName(m.side)}
                          </span>
                          <strong>{formatMoveForPerspective(m, flipped)}</strong>
                        </div>
                      ))
                    )}
                  </div>

                  {playMode === 'online' && onlineRoom && (
                    <div
                      style={{
                        marginTop: 12,
                        paddingTop: 10,
                        borderTop: '0.5px solid var(--line)',
                      }}
                    >
                      <p className="hint-note" style={{ marginBottom: 6 }}>
                        Trò chuyện phòng #{onlineRoom.code}
                      </p>
                      <div className="chips" style={{ marginBottom: 8 }}>
                        {QUICK_CHATS.map((qc) => (
                          <button
                            key={qc}
                            type="button"
                            className="chip"
                            onClick={() =>
                              roomWsRef.current?.send(JSON.stringify({ type: 'chat', text: qc }))
                            }
                          >
                            {qc}
                          </button>
                        ))}
                      </div>
                      <input
                        id="room-chat-input"
                        name="roomChat"
                        aria-label="Nhắn với đối thủ"
                        className="glass-input input-box"
                        value={chatInput}
                        placeholder="Nhắn với đối thủ…"
                        onChange={(e) => setChatInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && chatInput.trim()) {
                            roomWsRef.current?.send(
                              JSON.stringify({ type: 'chat', text: chatInput.trim() }),
                            );
                            setChatInput('');
                          }
                        }}
                      />
                    </div>
                  )}
                </section>
              )}

              {inspectorTab === 'rules' && rulesSection}
            </aside>
          </div>
        )}

        {navTab === 'compete' && (
          <TournamentView
            profile={profile}
            tournaments={tournaments}
            leaderboard={leaderboard}
            leaderboardMode={leaderboardMode}
            recentMatches={recentMatches}
            matchesScope={matchesScope}
            matchesHasMore={matchesHasMore}
            loadingMoreMatches={loadingMoreMatches}
            localMatches={localMatches}
            solvedPuzzles={solvedPuzzles}
            serverStatus={serverStatus}
            onChangeLeaderboardMode={setLeaderboardMode}
            onChangeMatchesScope={handleChangeMatchesScope}
            onLoadMoreMatches={() => void handleLoadMoreMatches()}
            onOpenMatchReplay={(matchId) => void handleOpenMatchReplay(matchId)}
            onRefresh={() => void refreshCompeteData()}
            onJoinTournament={(id) => void handleJoinTournament(id)}
            onPlayTournament={(id) => void handlePlayTournament(id)}
            onStartPuzzle={startPuzzle}
          />
        )}

        {navTab === 'lobby' && (
          <div className="page-section stack-gap">
            <div className="bento-main">
              {inviteCode && <RoomInviteCard serverUrl={serverUrl} code={inviteCode} onJoin={(code, side) => void connectToRoom(code, side)} />}
              <section className="glass-bento card-pad controls">
                <h2>Ghép Trận & Tạo Phòng Online</h2>
                <p className="hint-note">
                  Tự ghép nhanh tính điểm Elo Ranked riêng cho từng thể thức (tối đa ±300, chặn chênh lệch &gt;400). Phòng Tùy chọn không tính Elo.
                </p>

                <div className="seg-bar">
                  <button
                    type="button"
                    className={`seg-btn${gameMode === 'co_up' ? ' active' : ''}`}
                    onClick={() => setGameMode('co_up')}
                  >
                    Cờ Úp (Elo {profile.ratings?.co_up.elo ?? profile.elo})
                  </button>
                  <button
                    type="button"
                    className={`seg-btn${gameMode === 'co_tuong' ? ' active' : ''}`}
                    onClick={() => setGameMode('co_tuong')}
                  >
                    Cờ Tướng (Elo {profile.ratings?.co_tuong.elo ?? 1200})
                  </button>
                </div>

                <label className="field-label" htmlFor="lobby-time-control">
                  Đồng hồ:
                  <select
                    id="lobby-time-control"
                    name="timeControl"
                    className="glass-input input-box"
                    value={timeControl}
                    onChange={(e) => setTimeControl(e.target.value as TimeControlId)}
                  >
                    {Object.values(TIME_CONTROLS).map((tc) => (
                      <option key={tc.id} value={tc.id}>
                        {tc.label}
                      </option>
                    ))}
                  </select>
                </label>

                {gameMode === 'co_up' ? (
                  <label className="field-label" htmlFor="lobby-reveal-mode">
                    Luật ăn quân úp:
                    <select
                      id="lobby-reveal-mode"
                      name="revealMode"
                      className="glass-input input-box"
                      value={revealMode}
                      onChange={(e) => setRevealMode(e.target.value as RevealMode)}
                    >
                      <option value="flip">Lật quân ăn (Mặc định)</option>
                      <option value="hide">Không lật quân ăn (Giấu đến hết ván)</option>
                      <option value="capturer">Chỉ người ăn thấy (Giải đấu)</option>
                    </select>
                  </label>
                ) : (
                  <p className="hint-note">
                    Cờ Tướng truyền thống: toàn bộ 32 quân lật ngửa từ đầu, Sĩ giữ cung, Tượng không qua sông.
                  </p>
                )}

                <label className="check-row" htmlFor="lobby-room-public">
                  <input
                    id="lobby-room-public"
                    name="roomPublic"
                    type="checkbox"
                    checked={roomPublic}
                    onChange={(e) => setRoomPublic(e.target.checked)}
                  />
                  Hiện phòng công khai ngoài sảnh
                </label>

                {!isRankedUnlocked(profile.normalGamesPlayed ?? 0) && (
                  <div className="glass-bento ranked-gate-box">
                    <span className="hint-note" style={{ color: 'var(--amber)' }}>
                      Ghép Ranked đang khóa: cần hoàn thành {profile.normalGamesPlayed ?? 0}/{NORMAL_GAMES_FOR_RANKED} ván thường (Đánh Bot hoặc Phòng Tùy chọn).
                    </span>
                  </div>
                )}

                {rankedLockError && (
                  <p className="hint-note" style={{ color: 'var(--rose)' }}>
                    {rankedLockError}
                  </p>
                )}

                {matchmakeState === 'searching' && matchmakeInfo && (
                  <div className="queue-status-box">
                    <div className="mode-elo-head">
                      <strong>
                        Đang tìm đối thủ {GAME_MODE_LABELS[matchmakeInfo.gameMode]}…
                      </strong>
                      <span className="glass-dot-tag compact">
                        ±{matchmakeInfo.searchRange} Elo
                      </span>
                    </div>
                    <span className="hint-note">
                      Đã chờ {Math.floor(matchmakeInfo.waitedMs / 1000)}s · Tự mở rộng +50 mỗi 30s (tối đa ±300 Elo).
                    </span>
                    <button
                      type="button"
                      className="glass-btn slim"
                      onClick={() => void handleCancelMatchmake()}
                    >
                      Hủy tìm trận
                    </button>
                  </div>
                )}

                {matchmakeState === 'bot_prompt' && (
                  <div className="queue-status-box">
                    <strong>Đã chờ 3 phút chưa có đối thủ phù hợp</strong>
                    <span className="hint-note">
                      Bạn có thể chờ thêm hoặc chuyển sang đấu với Bot (Bot không tính Elo).
                    </span>
                    <div className="btn-row">
                      <button
                        type="button"
                        className="glass-btn slim"
                        onClick={() => void handleQuickMatchmake(true)}
                      >
                        Chờ tiếp
                      </button>
                      <button
                        type="button"
                        className="glass-cta slim"
                        onClick={() => {
                          void handleCancelMatchmake();
                          setNavTab('play');
                          startNewLocalGame('bot', revealMode, humanSide, botLevel, gameMode);
                        }}
                      >
                        Đánh với Bot (Không tính Elo)
                      </button>
                    </div>
                  </div>
                )}

                <div className="btn-row" style={{ marginTop: 4 }}>
                  <button
                    type="button"
                    className="glass-cta"
                    disabled={matchmakeState !== 'idle'}
                    onClick={() => void handleQuickMatchmake(false)}
                  >
                    {matchmakeState === 'searching'
                      ? 'Đang tìm đối thủ…'
                      : 'Tự ghép nhanh (Ranked)'}
                  </button>
                  <button
                    type="button"
                    className="glass-btn"
                    onClick={() => void handleCreateRoom()}
                  >
                    Tạo phòng Tùy chọn (Không tính Elo)
                  </button>
                </div>

                <div className="btn-row" style={{ marginTop: 4 }}>
                  <input
                    id="lobby-join-code"
                    name="joinCode"
                    aria-label="Nhập mã phòng"
                    className="glass-input input-box"
                    style={{ flex: 1 }}
                    value={joinCode}
                    placeholder="Nhập mã phòng (VD: CUP888)…"
                    onChange={(e) => {
                      setJoinError(null);
                      setJoinCode(e.target.value.toUpperCase());
                    }}
                  />
                  <button
                    type="button"
                    className="glass-cta"
                    onClick={() => void connectToRoom(joinCode)}
                  >
                    Vào phòng
                  </button>
                </div>
                {joinError && (
                  <p className="hint-note" style={{ color: 'var(--rose)' }}>
                    {joinError}
                  </p>
                )}
              </section>

              <section className="glass-bento card-pad">
                <div className="section-head">
                  <h3>Phòng Đang Mở ({publicRooms.length})</h3>
                  <button
                    type="button"
                    className="glass-btn slim"
                    onClick={() => void refreshLobbyRooms()}
                  >
                    Làm mới
                  </button>
                </div>
                {publicRooms.length === 0 ? (
                  <div className="empty-state">
                    <p className="hint-note">
                      Hiện chưa có phòng công khai đang chờ — bấm "Tạo phòng Tùy chọn" hoặc "Tự ghép nhanh" để bắt đầu.
                    </p>
                  </div>
                ) : (
                  <div className="room-list">
                    {publicRooms.map((r) => (
                      <div key={r.code} className="room-item">
                        <div>
                          <strong>#{r.code}</strong> · {r.hostName} ({r.hostElo})
                          <div className="hint-note">
                            {GAME_MODE_LABELS[r.gameMode ?? 'co_up']} ·{' '}
                            {r.matchType === 'swiss'
                              ? 'Giải Swiss'
                              : r.matchType === 'ranked'
                                ? 'Ranked'
                                : 'Tùy chọn (Không Elo)'}{' '}
                            · {TIME_CONTROLS[r.timeControl]?.label ?? r.timeControl} ·{' '}
                            {r.status === 'waiting' ? 'Đang chờ' : 'Đang đấu'} · {r.playersCount}/2
                          </div>
                        </div>
                        <button
                          type="button"
                          className="glass-cta slim"
                          onClick={() =>
                            void connectToRoom(r.code, r.playersCount >= 2 ? 'spectator' : 'auto')
                          }
                        >
                          {r.playersCount >= 2 ? 'Xem' : 'Vào đấu'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>
        )}

        {navTab === 'vault' && (
          <VaultView
            wallet={wallet}
            lastChestReward={lastChestReward}
            onDismissChestReward={() => setLastChestReward(null)}
            onCheckin={() => void handleCheckin()}
            onClaimQuest={(id) => void handleClaimQuest(id)}
            onOpenChest={() => void handleOpenChest()}
            onBuyItem={(id) => void handleBuyItem(id)}
            onEquipItem={(slot, id) => void handleEquipItem(slot, id)}
            onActivatePlan={(id) => void handleActivatePlan(id)}
          />
        )}

        {navTab === 'profile' && (
          <ProfileView
            profile={profile}
            wallet={wallet}
            avatarColors={AVATAR_COLORS}
            serverUrl={serverUrl}
            serverStatus={serverStatus}
            serverLatencyMs={serverLatencyMs}
            boardView={boardView}
            colorMode={colorMode}
            glassTr={glassTr}
            showViSub={showViSub}
            showEvalBar={showEvalBar}
            muted={muted}
            onChangeName={(name) => {
              const next = { ...profile, name };
              setProfile(next);
              localStorage.setItem(PROFILE_KEY, JSON.stringify(next));
              void syncWithBackend(serverUrl, next).catch(() => {});
              showToast('Đã cập nhật tên kỳ thủ.');
            }}
            onChangeAvatarColor={(avatarColor) => {
              const next = { ...profile, avatarColor };
              setProfile(next);
              localStorage.setItem(PROFILE_KEY, JSON.stringify(next));
              void syncWithBackend(serverUrl, next).catch(() => {});
              showToast('Đã đổi màu đại diện.');
            }}
            onLoginAccount={handleLoginAccount}
            onChangePin={handleChangePin}
            onLogoutAccount={handleLogoutAccount}
            onSaveServerUrl={async (url) => {
              const nextUrl = setSavedServerUrl(url);
              disconnectRoom();
              sessionRef.current = { playerId: profile.id, serverUrl: nextUrl };
              setServerUrl(nextUrl);
              await syncWithBackend(nextUrl, profile);
              showToast(`Đã kết nối tới ${nextUrl}`);
            }}
            onChangeBoardView={setBoardView}
            onChangeColorMode={setColorMode}
            onChangeGlassTr={setGlassTr}
            onToggleViSub={setShowViSub}
            onToggleEvalBar={setShowEvalBar}
            onToggleMuted={setMuted}
            onEquipBoardSkin={(id) => void handleEquipItem('boardSkin', id)}
            onOpenVault={() => setNavTab('vault')}
          />
        )}
      </main>

      {/* Mobile Bottom 5-Tab Navigation */}
      <nav className="mobile-bottom-nav" aria-label="Menu di động">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`mb-btn${navTab === item.id ? ' active' : ''}`}
            onClick={() => {
              if (item.id === 'play' && playMode === 'puzzle') {
                startNewLocalGame('bot');
                return;
              }
              setNavTab(item.id);
            }}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </nav>

      {/* Setup / Mode Switch Modal */}
      {setupOpen && (
        <div className="modal-backdrop" onClick={() => setSetupOpen(false)}>
          <div className="glass-modal modal-card controls" onClick={(e) => e.stopPropagation()}>
            <div className="section-head">
              <h3>Thiết lập bàn đấu</h3>
              <button type="button" className="glass-btn slim" onClick={() => setSetupOpen(false)}>
                Đóng
              </button>
            </div>

            <div className="seg-bar">
              <button
                type="button"
                className={`seg-btn${draftMode === 'bot' ? ' active' : ''}`}
                onClick={() => setDraftMode('bot')}
              >
                Đấu Bot
              </button>
              <button
                type="button"
                className={`seg-btn${draftMode === 'hotseat' ? ' active' : ''}`}
                onClick={() => setDraftMode('hotseat')}
              >
                2 Người
              </button>
              <button
                type="button"
                className={`seg-btn${draftMode === 'puzzle' ? ' active' : ''}`}
                onClick={() => setDraftMode('puzzle')}
              >
                Cờ Thế ({CO_UP_PUZZLES.length})
              </button>
            </div>

            {draftMode !== 'puzzle' && (
              <div className="seg-bar">
                <button
                  type="button"
                  className={`seg-btn${draftGameMode === 'co_up' ? ' active' : ''}`}
                  onClick={() => setDraftGameMode('co_up')}
                >
                  Cờ Úp
                </button>
                <button
                  type="button"
                  className={`seg-btn${draftGameMode === 'co_tuong' ? ' active' : ''}`}
                  onClick={() => setDraftGameMode('co_tuong')}
                >
                  Cờ Tướng
                </button>
              </div>
            )}

            {draftMode === 'bot' && (
              <>
                <label className="field-label" htmlFor="setup-bot-level">
                  Độ khó AI (6 cấp · Không tính Elo):
                  <select
                    id="setup-bot-level"
                    name="botLevel"
                    className="glass-input input-box"
                    value={draftBotLevel}
                    onChange={(e) => setDraftBotLevel(e.target.value as BotLevel)}
                  >
                    {BOT_LEVEL_ORDER.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {BOT_LEVEL_LABELS[lvl]} (~{BOT_LEVEL_ELOS[lvl]} Elo)
                      </option>
                    ))}
                  </select>
                </label>

                <div className="setup-level-note">
                  <strong>{BOT_LEVEL_LABELS[draftBotLevel]}:</strong> {BOT_LEVEL_DESCRIPTIONS[draftBotLevel]} · <em>Đánh với Bot không cộng/trừ điểm Elo (chỉ tính tiến độ mở khóa Ranked).</em>
                </div>

                <label className="field-label" htmlFor="setup-side">
                  Cầm quân:
                  <select
                    id="setup-side"
                    name="humanSide"
                    className="glass-input input-box"
                    value={draftSide}
                    onChange={(e) => setDraftSide(e.target.value as Side)}
                  >
                    <option value="red">Đỏ (Đi trước)</option>
                    <option value="black">Đen (Đi sau)</option>
                  </select>
                </label>
              </>
            )}

            {draftMode === 'puzzle' && (
              <div className="stack-gap" style={{ gap: 8 }}>
                <p className="hint-note">
                  Chọn nhanh độ khó để giải ngay thế cờ tiếp theo ({solvedPuzzles.length}/{CO_UP_PUZZLES.length} đã giải):
                </p>
                <div className="setup-puzzle-grid">
                  {PUZZLE_DIFFICULTIES.map((diff) => {
                    const list = CO_UP_PUZZLES.filter((p) => p.difficulty === diff);
                    const nextOne = list.find((p) => !solvedPuzzles.includes(p.id)) ?? list[0];
                    const doneCnt = list.filter((p) => solvedPuzzles.includes(p.id)).length;
                    return (
                      <button
                        key={diff}
                        type="button"
                        className="glass-btn"
                        onClick={() => {
                          setSetupOpen(false);
                          if (nextOne) startPuzzle(nextOne);
                        }}
                      >
                        {diff} ({doneCnt}/{list.length})
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  className="glass-btn"
                  onClick={() => {
                    setSetupOpen(false);
                    setNavTab('compete');
                  }}
                >
                  Mở kho {CO_UP_PUZZLES.length} bài Cờ Thế
                </button>
              </div>
            )}

            {draftMode !== 'puzzle' && draftGameMode === 'co_up' && (
              <label className="field-label" htmlFor="setup-reveal-mode">
                Chế độ ăn quân úp:
                <select
                  id="setup-reveal-mode"
                  name="setupRevealMode"
                  className="glass-input input-box"
                  value={draftRevealMode}
                  onChange={(e) => setDraftRevealMode(e.target.value as RevealMode)}
                >
                  <option value="flip">Lật quân ăn (Mặc định)</option>
                  <option value="hide">Không lật quân ăn (Giấu đến hết ván)</option>
                  <option value="capturer">Chỉ người ăn thấy (Giải đấu)</option>
                </select>
              </label>
            )}

            {draftMode !== 'puzzle' && draftGameMode === 'co_tuong' && (
              <p className="hint-note">
                Cờ Tướng truyền thống mở ngửa toàn bộ 32 quân từ đầu; Sĩ đi trong cung, Tượng không qua sông.
              </p>
            )}

            <button type="button" className="glass-cta" onClick={applySetupChoice}>
              {draftMode === 'puzzle' ? 'Vào thế cờ chưa giải tiếp theo' : 'Áp dụng & Bắt đầu ván mới'}
            </button>
          </div>
        </div>
      )}

      {/* Confirmation Guard Against Mid-Game Mode/Rule Wipe */}
      {confirmNewGameModal && (
        <div className="modal-backdrop" onClick={() => setConfirmNewGameModal(false)}>
          <div className="glass-modal modal-card controls" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: 0 }}>Bắt đầu ván mới?</h3>
            <p className="hint-note">
              Ván hiện tại đang có {liveGame.log.length} nước đi. Xác nhận đổi chế độ hoặc luật ăn quân úp sẽ tạo ván cờ mới.
            </p>
            <div className="btn-row">
              <button
                type="button"
                className="glass-cta"
                onClick={() => {
                  setConfirmNewGameModal(false);
                  if (draftMode !== 'puzzle') {
                    startNewLocalGame(
                      draftMode,
                      draftRevealMode,
                      draftSide,
                      draftBotLevel,
                      draftGameMode,
                    );
                  } else {
                    handleNextPuzzle();
                  }
                }}
              >
                Xác nhận ván mới
              </button>
              <button
                type="button"
                className="glass-btn"
                onClick={() => setConfirmNewGameModal(false)}
              >
                Giữ nguyên ván hiện tại
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Inspector Modal (Biên bản / Quân / Luật) */}
      {mobileSheetOpen && (
        <div className="modal-backdrop" onClick={() => setMobileSheetOpen(false)}>
          <div
            className="glass-modal modal-card stack-gap"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="section-head">
              <h3>Chi tiết ván cờ & Luật</h3>
              <button
                type="button"
                className="glass-btn slim"
                onClick={() => setMobileSheetOpen(false)}
              >
                Đóng
              </button>
            </div>
            <SidePanel
              side={topSide}
              whoLabel={topInfo.name}
              game={displayedGame}
              viewer={activeViewer}
            />
            <SidePanel
              side={bottomSide}
              whoLabel={bottomInfo.name}
              game={displayedGame}
              viewer={activeViewer}
            />
            <section className="glass-bento card-pad">
              <h3>Biên bản ({liveGame.log.length} nước)</h3>
              <div className="log-list" style={{ marginTop: 8 }}>
                {liveGame.log.length === 0 ? (
                  <p className="hint-note">Chưa có nước đi nào.</p>
                ) : (
                  liveGame.log.map((m) => (
                    <div
                      key={m.ply}
                      className={`log-row${viewPly === m.ply ? ' active' : ''}`}
                      onClick={() => {
                        setViewPly(m.ply);
                        setMobileSheetOpen(false);
                      }}
                    >
                      <span style={{ color: 'var(--muted)', fontSize: 11 }}>
                        Nước #{m.ply} · {sideName(m.side)}
                      </span>
                      <strong>{formatMoveForPerspective(m, flipped)}</strong>
                    </div>
                  ))
                )}
              </div>
            </section>
            {rulesSection}
          </div>
        </div>
      )}

      <AnalysisModal
        open={analysisState.open}
        loading={analysisState.loading}
        report={analysisState.report}
        title={isServerReplay ? `Phân tích ván #${loadedReplay.roomCode}` : 'Phân tích sau ván'}
        onSelectPly={(ply) => {
          setViewPly(ply);
          setAnalysisState((prev) => ({ ...prev, open: false }));
        }}
        onClose={() => setAnalysisState((prev) => ({ ...prev, open: false }))}
      />

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
};

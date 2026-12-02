import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BOT_LEVEL_DESCRIPTIONS,
  BOT_LEVEL_LABELS,
  BOT_LEVEL_ORDER,
  BOT_LEVEL_SHORT_LABELS,
  CHEST_COST_COINS,
  CO_UP_PUZZLES,
  DAILY_QUEST_TEMPLATES,
  DAILY_STREAK_REWARDS,
  DEFAULT_EQUIPPED,
  DEFAULT_OWNED,
  GAME_MODE_LABELS,
  MATCHMAKE_BOT_SUGGEST_MS,
  MATCH_REWARD_COINS,
  NORMAL_GAMES_FOR_RANKED,
  NO_CAP_LIMIT,
  PUZZLE_DIFFICULTIES,
  TIME_CONTROLS,
  WEEKLY_GOAL_TEMPLATES,
  allLegalMoves,
  applyMove,
  buildPublicReplaySnapshots,
  calculatePuzzleReward,
  createInitialGameState,
  evaluatePublicAdvantage,
  exportMatchJson,
  findShopItem,
  formatMoveForPerspective,
  inCheck,
  isRankedUnlocked,
  legalMovesForPiece,
  normalizeSolvedPuzzles,
  previewMoveOutcomeWarning,
  rollMysteryChestReward,
  sideName,
  toJieqiFen,
  type BotLevel,
  type ChestReward,
  type CloudBackupPayload,
  type CosmeticSlot,
  type GameAnalysisReport,
  type GameMode,
  type GameState,
  type LeaderboardEntry,
  type MatchReplayPayload,
  type MoveCandidate,
  type PersonalMatchRecord,
  type PlayerProfile,
  type PlayerRetentionStats,
  type PuzzleDef,
  type PuzzleHintTier,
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
import { FlipGuideModal } from './components/FlipGuideModal.js';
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
import { OnboardingModal } from './components/OnboardingModal.js';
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
const RETENTION_STATS_KEY = 'coup_retention_stats_v1';
const ONBOARDING_DONE_KEY = 'coup_onboarding_v1';
const PUZZLE_HINTS_KEY = 'coup_puzzle_hints_v1';

const DEFAULT_RETENTION_STATS: PlayerRetentionStats = {
  currentWinStreak: 0,
  bestWinStreak: 0,
  botGames: 0,
  botWins: 0,
  highestBotBeaten: null,
};

function loadPuzzleHintUsage(): Record<string, PuzzleHintTier> {
  try {
    const raw = localStorage.getItem(PUZZLE_HINTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const out: Record<string, PuzzleHintTier> = {};
      for (const [k, v] of Object.entries(parsed)) {
        if (v === 1 || v === 2) out[k] = v;
      }
      return out;
    }
  } catch {
    // ignore
  }
  return {};
}

function loadRetentionStats(): PlayerRetentionStats {
  try {
    const raw = localStorage.getItem(RETENTION_STATS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PlayerRetentionStats>;
      return {
        ...DEFAULT_RETENTION_STATS,
        currentWinStreak: Math.max(0, Number(parsed.currentWinStreak) || 0),
        bestWinStreak: Math.max(0, Number(parsed.bestWinStreak) || 0),
        botGames: Math.max(0, Number(parsed.botGames) || 0),
        botWins: Math.max(0, Number(parsed.botWins) || 0),
        highestBotBeaten:
          parsed.highestBotBeaten && BOT_LEVEL_ORDER.includes(parsed.highestBotBeaten)
            ? parsed.highestBotBeaten
            : null,
      };
    }
  } catch {
    // ignore
  }
  return DEFAULT_RETENTION_STATS;
}

function buildLocalReplayPayload(
  matchId: string,
  initial: GameState,
  finalState: GameState,
): MatchReplayPayload {
  const gameMode: GameMode = finalState.gameMode === 'co_tuong' ? 'co_tuong' : 'co_up';
  return {
    version: 1,
    matchId,
    gameMode,
    revealMode: finalState.revealMode,
    initialTurn: initial.turn,
    initialPieces: initial.pieces.map((p) => ({
      id: p.id,
      side: p.side,
      row: p.row,
      col: p.col,
      posType: p.posType,
      faceDown: p.faceDown,
      type: p.faceDown ? null : (p.type ?? p.posType),
    })),
    moves: finalState.log.map((m) => ({
      ply: m.ply,
      side: m.side,
      fromR: m.fromR,
      fromC: m.fromC,
      toR: m.toR,
      toC: m.toC,
      wasDown: m.moverWasFaceDown,
      revealedType: m.revealedType,
      capturedId: m.capturedPieceId,
      capturedWasDown: m.capturedWasFaceDown,
      capturedType: m.capturedType,
      notation: m.text,
    })),
    finalPieces: finalState.pieces
      .filter((p) => p.type !== null)
      .map((p) => ({ id: p.id, type: p.type! })),
    winner: finalState.winner,
    winReason: finalState.winReason,
  };
}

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
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredPrefs>;
      const validGameMode: GameMode = parsed.gameMode === 'co_tuong' ? 'co_tuong' : 'co_up';
      return { ...DEFAULT_PREFS, ...parsed, gameMode: validGameMode };
    }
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
  initialGame?: GameState;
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
      if (Array.isArray(parsed)) return parsed.slice(0, 20) as LocalMatchRecord[];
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
    recoveryEmail: null,
    hasRecoveryCode: false,
    cloudBackupAt: null,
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
    weeklyQuests: WEEKLY_GOAL_TEMPLATES.map((q) => ({ ...q, progress: 0, claimed: false })),
    solvedPuzzles: [],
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
            ? parsed.quests.map((q, idx) => ({ ...DAILY_QUEST_TEMPLATES[idx], ...q, title: DAILY_QUEST_TEMPLATES[idx].title, description: DAILY_QUEST_TEMPLATES[idx].description, rewardCoins: DAILY_QUEST_TEMPLATES[idx].rewardCoins, rewardGems: DAILY_QUEST_TEMPLATES[idx].rewardGems }))
            : defaultWallet(playerId).quests,
        weeklyQuests:
          parsed.weeklyQuests && parsed.weeklyQuests.length === WEEKLY_GOAL_TEMPLATES.length
            ? parsed.weeklyQuests.map((q, idx) => ({
                ...WEEKLY_GOAL_TEMPLATES[idx],
                ...q,
                title: WEEKLY_GOAL_TEMPLATES[idx].title,
                description: WEEKLY_GOAL_TEMPLATES[idx].description,
                rewardCoins: WEEKLY_GOAL_TEMPLATES[idx].rewardCoins,
                rewardGems: WEEKLY_GOAL_TEMPLATES[idx].rewardGems,
              }))
            : defaultWallet(playerId).weeklyQuests,
        solvedPuzzles: normalizeSolvedPuzzles(parsed.solvedPuzzles),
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
  const [onboardingOpen, setOnboardingOpen] = useState<boolean>(() => {
    if (inviteCode || savedLocal) return false;
    try {
      return localStorage.getItem(ONBOARDING_DONE_KEY) !== '1';
    } catch {
      return false;
    }
  });
  const [flipGuideOpen, setFlipGuideOpen] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [draftMode, setDraftMode] = useState<'bot' | 'hotseat' | 'puzzle'>('bot');
  const [draftGameMode, setDraftGameMode] = useState<GameMode>(initialPrefs.gameMode ?? 'co_up');
  const [draftBotLevel, setDraftBotLevel] = useState<BotLevel>(initialPrefs.botLevel);
  const [draftRevealMode, setDraftRevealMode] = useState<RevealMode>(initialPrefs.revealMode);
  const [draftSide, setDraftSide] = useState<Side>('red');
  const [pendingOverwrite, setPendingOverwrite] = useState<{
    title: string;
    body: string;
    confirmLabel: string;
    run: () => void;
  } | null>(null);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const suspendedLocalRef = useRef<(SavedLocalSession & { undoStack?: GameState[] }) | null>(null);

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
  const localInitialGameRef = useRef<GameState>(savedLocal?.initialGame ?? localGame);
  const [localMatches, setLocalMatches] = useState<LocalMatchRecord[]>(() => loadLocalMatches());
  const [retentionStats, setRetentionStats] = useState<PlayerRetentionStats>(() =>
    loadRetentionStats(),
  );
  const [recoveryCodeNotice, setRecoveryCodeNotice] = useState<string | null>(null);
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
  const [puzzleHintTier, setPuzzleHintTier] = useState<PuzzleHintTier>(0);
  const [puzzleHintUsage, setPuzzleHintUsage] = useState<Record<string, PuzzleHintTier>>(() =>
    loadPuzzleHintUsage(),
  );
  const [puzzleSolvedThisRun, setPuzzleSolvedThisRun] = useState(false);
  const [solvedPuzzles, setSolvedPuzzles] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(PUZZLE_DONE_KEY);
      return raw ? normalizeSolvedPuzzles(JSON.parse(raw) as string[]) : [];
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

  const saveSolvedPuzzlesLocal = useCallback((nextRaw: readonly string[]) => {
    const normalized = normalizeSolvedPuzzles(nextRaw);
    setSolvedPuzzles(normalized);
    try {
      localStorage.setItem(PUZZLE_DONE_KEY, JSON.stringify(normalized));
    } catch {
      // ignore
    }
    return normalized;
  }, []);

  const saveRetentionStatsLocal = useCallback((next: PlayerRetentionStats) => {
    setRetentionStats(next);
    try {
      localStorage.setItem(RETENTION_STATS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }, []);

  const saveLocalMatchesLocal = useCallback((next: PersonalMatchRecord[]) => {
    const trimmed = next.slice(0, 20);
    setLocalMatches(trimmed);
    try {
      localStorage.setItem(LOCAL_MATCHES_KEY, JSON.stringify(trimmed));
    } catch {
      // ignore
    }
    return trimmed;
  }, []);

  const savePuzzleHintUsageLocal = useCallback((next: Record<string, PuzzleHintTier>) => {
    setPuzzleHintUsage(next);
    try {
      localStorage.setItem(PUZZLE_HINTS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }, []);

  const applyCloudBackupSnapshot = useCallback(
    (
      backup: CloudBackupPayload | null | undefined,
      walletSolved?: readonly string[],
      mode: 'merge' | 'replace' = 'merge',
    ) => {
      const incomingSolved = normalizeSolvedPuzzles([
        ...(walletSolved ?? []),
        ...(Array.isArray(backup?.solvedPuzzles) ? backup.solvedPuzzles : []),
      ]);
      if (mode === 'replace') {
        saveSolvedPuzzlesLocal(incomingSolved);
        saveRetentionStatsLocal(
          backup?.stats
            ? {
                ...DEFAULT_RETENTION_STATS,
                currentWinStreak: Math.max(0, Number(backup.stats.currentWinStreak) || 0),
                bestWinStreak: Math.max(0, Number(backup.stats.bestWinStreak) || 0),
                botGames: Math.max(0, Number(backup.stats.botGames) || 0),
                botWins: Math.max(0, Number(backup.stats.botWins) || 0),
                highestBotBeaten:
                  backup.stats.highestBotBeaten &&
                  BOT_LEVEL_ORDER.includes(backup.stats.highestBotBeaten)
                    ? backup.stats.highestBotBeaten
                    : null,
              }
            : DEFAULT_RETENTION_STATS,
        );
        saveLocalMatchesLocal(
          Array.isArray(backup?.localMatches) ? backup.localMatches.slice(0, 20) : [],
        );
        return;
      }

      if (incomingSolved.length > 0) {
        setSolvedPuzzles((prev) => {
          const merged = normalizeSolvedPuzzles([...prev, ...incomingSolved]);
          try {
            localStorage.setItem(PUZZLE_DONE_KEY, JSON.stringify(merged));
          } catch {
            // ignore
          }
          return merged;
        });
      }
      if (!backup) return;
      if (backup.stats) {
        setRetentionStats((prev) => {
          const rankBot = (lvl: BotLevel | null | undefined) =>
            lvl ? BOT_LEVEL_ORDER.indexOf(lvl) : -1;
          const highestBotBeaten =
            rankBot(backup.stats.highestBotBeaten) >= rankBot(prev.highestBotBeaten)
              ? (backup.stats.highestBotBeaten ?? prev.highestBotBeaten ?? null)
              : prev.highestBotBeaten;
          const merged: PlayerRetentionStats = {
            currentWinStreak: Math.max(prev.currentWinStreak, backup.stats.currentWinStreak || 0),
            bestWinStreak: Math.max(prev.bestWinStreak, backup.stats.bestWinStreak || 0),
            botGames: Math.max(prev.botGames, backup.stats.botGames || 0),
            botWins: Math.max(prev.botWins, backup.stats.botWins || 0),
            highestBotBeaten,
          };
          try {
            localStorage.setItem(RETENTION_STATS_KEY, JSON.stringify(merged));
          } catch {
            // ignore
          }
          return merged;
        });
      }
      if (Array.isArray(backup.localMatches) && backup.localMatches.length > 0) {
        setLocalMatches((prev) => {
          const map = new Map<string, PersonalMatchRecord>();
          for (const item of prev) map.set(item.id, item);
          for (const item of backup.localMatches) map.set(item.id, item);
          const merged = Array.from(map.values())
            .sort((a, b) => (b.playedAt || 0) - (a.playedAt || 0))
            .slice(0, 20);
          try {
            localStorage.setItem(LOCAL_MATCHES_KEY, JSON.stringify(merged));
          } catch {
            // ignore
          }
          return merged;
        });
      }
    },
    [saveSolvedPuzzlesLocal, saveRetentionStatsLocal, saveLocalMatchesLocal],
  );

  // Health + Profile + Wallet + Tournament + Cloud Backup sync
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
        if (walRes.wallet.solvedPuzzles && walRes.wallet.solvedPuzzles.length > 0) {
          applyCloudBackupSnapshot(null, walRes.wallet.solvedPuzzles);
        }
        if (walRes.wallet.accountName) {
          void apiClient
            .getCloudBackup(baseUrl, prof.id)
            .then((cb) => {
              if (!isCurrent()) return;
              applyCloudBackupSnapshot(cb.cloudBackup, cb.solvedPuzzles);
            })
            .catch(() => {});
        }
      } catch (err) {
        if (!isCurrent()) return;
        setServerStatus('offline');
        setServerLatencyMs(null);
        throw err;
      }
    },
    [saveWalletLocal, applyCloudBackupSnapshot],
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

  // Persist unfinished local Bot/Hotseat game across reload (preserve suspended game during puzzles!)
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
          initialGame: localInitialGameRef.current,
        };
        localStorage.setItem(LOCAL_GAME_KEY, JSON.stringify(snapshot));
      } else if (playMode !== 'puzzle' && playMode !== 'online' && !suspendedLocalRef.current) {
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
      if (pendingOverwrite) setPendingOverwrite(null);
      else if (flipGuideOpen) setFlipGuideOpen(false);
      else if (onboardingOpen) {
        setOnboardingOpen(false);
        try {
          localStorage.setItem(ONBOARDING_DONE_KEY, '1');
        } catch {
          // ignore
        }
      } else if (setupOpen) setSetupOpen(false);
      else if (mobileSheetOpen) setMobileSheetOpen(false);
      else if (glassPopoverOpen) setGlassPopoverOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingOverwrite, flipGuideOpen, onboardingOpen, setupOpen, mobileSheetOpen, glassPopoverOpen]);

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

  const handleOpenLocalReplay = useCallback(
    (record: PersonalMatchRecord) => {
      if (!record.replay) {
        showToast('Ván đấu này chưa có biên bản chi tiết để xem lại.');
        return;
      }
      const snapshots = buildPublicReplaySnapshots(record.replay);
      setLoadedReplay({
        matchId: record.id,
        roomCode: record.gameMode === 'co_tuong' ? 'Cờ Tướng' : 'Cờ Úp',
        redName: record.playerSide === 'red' ? profile.name : record.opponentLabel,
        blackName: record.playerSide === 'black' ? profile.name : record.opponentLabel,
        gameMode: record.gameMode,
        snapshots,
      });
      setViewPly(snapshots.length - 1);
      setSelectedId(null);
      setLegalMoves([]);
      setHintMove(null);
      setHintMessage(null);
      setAnalysisState({ open: false, loading: false, report: null });
      setNavTab('play');
    },
    [profile.name, showToast],
  );

  const pushCloudBackup = useCallback(
    async (overrides?: {
      solvedPuzzles?: string[];
      stats?: PlayerRetentionStats;
      localMatches?: PersonalMatchRecord[];
    }) => {
      if (serverStatus !== 'online') return null;
      const payload: CloudBackupPayload = {
        version: 1,
        updatedAt: Date.now(),
        solvedPuzzles: normalizeSolvedPuzzles(overrides?.solvedPuzzles ?? solvedPuzzles),
        stats: overrides?.stats ?? retentionStats,
        localMatches: (overrides?.localMatches ?? localMatches).slice(0, 20),
      };
      try {
        const res = await apiClient.saveCloudBackup(serverUrl, profile.id, payload);
        saveWalletLocal(res.wallet);
        applyCloudBackupSnapshot(res.cloudBackup, res.wallet.solvedPuzzles);
        return res;
      } catch {
        return null;
      }
    },
    [
      serverStatus,
      serverUrl,
      profile.id,
      solvedPuzzles,
      retentionStats,
      localMatches,
      saveWalletLocal,
      applyCloudBackupSnapshot,
    ],
  );

  const grantGameReward = useCallback(
    async (
      outcome: 'win' | 'draw' | 'loss' | 'puzzle',
      flips: number,
      key: string,
      opts?: { puzzleId?: string; hintLevel?: PuzzleHintTier; isBot?: boolean },
    ): Promise<{ coinsAdded: number; gemsAdded: number; alreadySolved?: boolean; note?: string }> => {
      const scopedKey = `${profile.id}:${key}`;
      if (rewardedGameKeysRef.current.has(scopedKey)) {
        return { coinsAdded: 0, gemsAdded: 0, alreadySolved: outcome === 'puzzle' };
      }
      rewardedGameKeysRef.current.add(scopedKey);

      if (serverStatus === 'online') {
        try {
          const res = await apiClient.rewardGame(serverUrl, profile.id, outcome, flips, opts);
          saveWalletLocal(res.wallet);
          if (res.wallet.solvedPuzzles) {
            saveSolvedPuzzlesLocal(res.wallet.solvedPuzzles);
          }
          if (outcome !== 'puzzle') {
            const profRes = await apiClient.recordNormalGame(serverUrl, {
              playerId: profile.id,
              name: profile.name,
              avatarColor: profile.avatarColor,
            });
            setProfile(profRes.profile);
            localStorage.setItem(PROFILE_KEY, JSON.stringify(profRes.profile));
          }
          return {
            coinsAdded: res.coinsAdded ?? 0,
            gemsAdded: res.gemsAdded ?? 0,
            alreadySolved: res.alreadySolved,
            note: res.note,
          };
        } catch (err) {
          if (err instanceof ApiError) {
            rewardedGameKeysRef.current.delete(scopedKey);
            showToast(err.message);
            return { coinsAdded: 0, gemsAdded: 0, note: err.message };
          }
          // network unreachable -> fall back to local calculation using identical math
        }
      }

      if (outcome === 'puzzle') {
        const puz = opts?.puzzleId
          ? CO_UP_PUZZLES.find((item) => item.id === opts.puzzleId)
          : undefined;
        if (!puz) return { coinsAdded: 0, gemsAdded: 0 };
        const already =
          solvedPuzzles.includes(puz.id) || (wallet.solvedPuzzles ?? []).includes(puz.id);
        if (already) {
          return {
            coinsAdded: 0,
            gemsAdded: 0,
            alreadySolved: true,
            note: 'Thế cờ này đã giải trước đó — ghi nhận luyện tập (+0 Xu, không tính nhiệm vụ).',
          };
        }
        const coinsAdded = calculatePuzzleReward(puz.rewardCoins, opts?.hintLevel ?? 0);
        const nextSolved = normalizeSolvedPuzzles([...solvedPuzzles, puz.id]);
        saveSolvedPuzzlesLocal(nextSolved);
        const next: WalletState = {
          ...wallet,
          coins: wallet.coins + coinsAdded,
          solvedPuzzles: nextSolved,
          quests: wallet.quests.map((q) =>
            q.id === 'puzzle-1' ? { ...q, progress: Math.min(q.target, q.progress + 1) } : q,
          ),
          weeklyQuests: (wallet.weeklyQuests ?? WEEKLY_GOAL_TEMPLATES.map((q) => ({ ...q, progress: 0, claimed: false }))).map((q) =>
            q.id === 'weekly-puzzle-3'
              ? { ...q, progress: Math.min(q.target, q.progress + 1) }
              : q,
          ),
        };
        saveWalletLocal(next);
        return { coinsAdded, gemsAdded: 0, alreadySolved: false };
      }

      const coinsAdded = MATCH_REWARD_COINS[outcome];
      const next: WalletState = {
        ...wallet,
        coins: wallet.coins + coinsAdded,
        quests: wallet.quests.map((q) => {
          if (q.id === 'play-1') return { ...q, progress: Math.min(q.target, q.progress + 1) };
          if (q.id === 'win-1' && outcome === 'win') {
            return { ...q, progress: Math.min(q.target, q.progress + 1) };
          }
          if (q.id === 'flip-10' && flips > 0) {
            return { ...q, progress: Math.min(q.target, q.progress + flips) };
          }
          return q;
        }),
        weeklyQuests: (wallet.weeklyQuests ?? WEEKLY_GOAL_TEMPLATES.map((q) => ({ ...q, progress: 0, claimed: false }))).map((q) => {
          if (q.id === 'weekly-bot-win-2' && opts?.isBot && outcome === 'win') {
            return { ...q, progress: Math.min(q.target, q.progress + 1) };
          }
          return q;
        }),
      };
      saveWalletLocal(next);
      return { coinsAdded, gemsAdded: 0 };
    },
    [
      serverStatus,
      serverUrl,
      profile.id,
      profile.name,
      profile.avatarColor,
      wallet,
      solvedPuzzles,
      saveWalletLocal,
      saveSolvedPuzzlesLocal,
      showToast,
    ],
  );

  const hasUnfinishedLocalGame =
    (playMode === 'bot' || playMode === 'hotseat') && !localGame.over && localGame.log.length > 0;

  const guardActiveLocalGame = useCallback(
    (opts: {
      title: string;
      body: string;
      confirmLabel: string;
      suspendCurrent?: boolean;
      run: () => void;
    }) => {
      if (!hasUnfinishedLocalGame) {
        opts.run();
        return;
      }
      const snapshot: SavedLocalSession = {
        playMode: playMode === 'hotseat' ? 'hotseat' : 'bot',
        gameMode,
        botLevel,
        revealMode,
        humanSide,
        game: localGame,
        initialGame: localInitialGameRef.current,
      };
      const undoCopy = [...undoStack];
      setPendingOverwrite({
        title: opts.title,
        body: opts.body,
        confirmLabel: opts.confirmLabel,
        run: () => {
          if (opts.suspendCurrent) {
            suspendedLocalRef.current = { ...snapshot, undoStack: undoCopy };
            try {
              localStorage.setItem(LOCAL_GAME_KEY, JSON.stringify(snapshot));
            } catch {
              // ignore
            }
          } else {
            suspendedLocalRef.current = null;
          }
          opts.run();
        },
      });
    },
    [hasUnfinishedLocalGame, playMode, gameMode, botLevel, revealMode, humanSide, localGame, undoStack],
  );

  const startNewLocalGame = useCallback(
    (
      nextMode: PlayMode = playMode === 'online' || playMode === 'puzzle' ? 'bot' : playMode,
      nextReveal: RevealMode = revealMode,
      nextSide: Side = humanSide,
      nextBotLevel: BotLevel = botLevel,
      nextGameMode: GameMode = gameMode,
    ) => {
      suspendedLocalRef.current = null;
      const normalizedReveal: RevealMode = nextGameMode === 'co_tuong' ? 'flip' : nextReveal;
      const freshGame = createInitialGameState(normalizedReveal, undefined, 'red', nextGameMode);
      localInitialGameRef.current = freshGame;
      setPlayMode(nextMode);
      setGameMode(nextGameMode);
      setBotLevel(nextBotLevel);
      setRevealMode(normalizedReveal);
      setHumanSide(nextSide);
      setLocalGame(freshGame);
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
      setPuzzleHintTier(0);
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

  const startPuzzleDirect = useCallback((puz: PuzzleDef) => {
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
    setLoadedReplay(null);
    setBotThinking(false);
    setPuzzleStep(0);
    const alreadyDone =
      solvedPuzzles.includes(puz.id) || (wallet.solvedPuzzles ?? []).includes(puz.id);
    const rememberedHintTier: PuzzleHintTier = alreadyDone ? 0 : (puzzleHintUsage[puz.id] ?? 0);
    setPuzzleHintTier(rememberedHintTier);
    setPuzzleSolvedThisRun(false);
    const effectiveCoins = calculatePuzzleReward(puz.rewardCoins, rememberedHintTier);
    const rewardCopy = alreadyDone
      ? 'Luyện tập +0 Xu'
      : rememberedHintTier > 0
        ? `Thưởng còn +${effectiveCoins} Xu (đã dùng gợi ý tầng ${rememberedHintTier})`
        : `Thưởng lần đầu +${puz.rewardCoins} Xu`;
    setPuzzleBanner(
      `${puz.difficulty} · ${puz.category} (${puz.solution.length > 1 ? '2 nước' : '1 nước'} · ${rewardCopy}): ${puz.description}`,
    );
    setFlipped(puz.turn === 'black');
    sfx.start();
  }, [solvedPuzzles, wallet.solvedPuzzles, puzzleHintUsage]);

  const requestStartPuzzle = useCallback(
    (puz: PuzzleDef) => {
      guardActiveLocalGame({
        title: 'Chuyển sang giải Cờ Thế?',
        body: `Ván ${GAME_MODE_LABELS[gameMode]} hiện tại đang đi ${localGame.log.length} nước chưa kết thúc. Ván đấu sẽ được tạm lưu để bạn quay lại tiếp tục sau khi thoát Cờ Thế.`,
        confirmLabel: 'Tạm lưu ván & Vào Cờ Thế',
        suspendCurrent: true,
        run: () => startPuzzleDirect(puz),
      });
    },
    [guardActiveLocalGame, gameMode, localGame.log.length, startPuzzleDirect],
  );

  const exitPuzzleToBoard = useCallback(() => {
    const saved = suspendedLocalRef.current ?? loadSavedLocalGame();
    if (saved) {
      const savedUndo = suspendedLocalRef.current?.undoStack ?? [];
      suspendedLocalRef.current = null;
      localInitialGameRef.current = saved.initialGame ?? savedUndo[0] ?? saved.game;
      setPlayMode(saved.playMode);
      setGameMode(saved.gameMode);
      setBotLevel(saved.botLevel);
      setRevealMode(saved.revealMode);
      setHumanSide(saved.humanSide);
      setLocalGame(saved.game);
      setUndoStack(savedUndo);
      setSelectedId(null);
      setLegalMoves([]);
      setHintMove(null);
      setHintMessage(null);
      setPendingDrawMove(null);
      setViewPly(null);
      setBotThinking(false);
      setPuzzleBanner(null);
      setPuzzleStep(0);
      setPuzzleHintTier(0);
      setPuzzleSolvedThisRun(false);
      setFlipped(saved.playMode === 'bot' && saved.humanSide === 'black');
      setNavTab('play');
      showToast(`Đã quay lại ván ${GAME_MODE_LABELS[saved.gameMode]} đang chơi dở (${saved.game.log.length} nước).`);
      return;
    }
    setNavTab('play');
    startNewLocalGame('bot');
  }, [showToast, startNewLocalGame]);

  const handleNextPuzzle = useCallback(() => {
    const curIdx = CO_UP_PUZZLES.findIndex((p) => p.id === activePuzzle.id);
    const ordered =
      curIdx >= 0
        ? [...CO_UP_PUZZLES.slice(curIdx + 1), ...CO_UP_PUZZLES.slice(0, curIdx + 1)]
        : CO_UP_PUZZLES;
    const nextUnsolved = ordered.find((p) => !solvedPuzzles.includes(p.id) && p.id !== activePuzzle.id);
    const fallbackNext = ordered[0] ?? CO_UP_PUZZLES[0];
    startPuzzleDirect(nextUnsolved ?? fallbackNext);
  }, [activePuzzle.id, solvedPuzzles, startPuzzleDirect]);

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
      if (pendingOverwrite) {
        setPendingOverwrite(null);
        return true;
      }
      if (flipGuideOpen) {
        setFlipGuideOpen(false);
        return true;
      }
      if (onboardingOpen) {
        setOnboardingOpen(false);
        return true;
      }
      if (setupOpen) {
        setSetupOpen(false);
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
  }, [
    pendingOverwrite,
    flipGuideOpen,
    onboardingOpen,
    setupOpen,
    mobileSheetOpen,
    navTab,
    playMode,
    undoStack,
    botThinking,
    startNewLocalGame,
    activePuzzle.category,
    activePuzzle.description,
    activePuzzle.difficulty,
  ]);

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
                  if (msg.payload.yourSeat === 'red' || msg.payload.yourSeat === 'black') {
                    const wonOnline = msg.payload.game.winner === msg.payload.yourSeat;
                    setRetentionStats((prev) => {
                      const nextStreak = wonOnline ? prev.currentWinStreak + 1 : 0;
                      const nextStats: PlayerRetentionStats = {
                        ...prev,
                        currentWinStreak: nextStreak,
                        bestWinStreak: Math.max(prev.bestWinStreak, nextStreak),
                      };
                      try {
                        localStorage.setItem(RETENTION_STATS_KEY, JSON.stringify(nextStats));
                      } catch {
                        // ignore
                      }
                      return nextStats;
                    });
                  }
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
        exitPuzzleToBoard();
      }, 180);
      return;
    }
    disconnectRoom();
    exitPuzzleToBoard();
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
          const matchId = `lm-${Date.now().toString(36)}`;
          const initialSnap = localInitialGameRef.current ?? undoStack[0] ?? localGame;
          const replayPayload = buildLocalReplayPayload(matchId, initialSnap, res.state);
          const rec: LocalMatchRecord = {
            id: matchId,
            gameMode: res.state.gameMode ?? gameMode,
            opponentLabel:
              playMode === 'bot' ? BOT_LEVEL_LABELS[botLevel] : '2 Người tại chỗ',
            botLevel: playMode === 'bot' ? botLevel : null,
            playerSide: playMode === 'bot' ? humanSide : 'red',
            winner: res.state.winner,
            reason: res.state.winReason || 'Kết thúc ván',
            movesCount: res.state.log.length,
            playedAt: Date.now(),
            replay: replayPayload,
          };
          const nextMatches = saveLocalMatchesLocal([rec, ...localMatches]);

          const nextStreak = outcome === 'win' ? retentionStats.currentWinStreak + 1 : 0;
          const nextBest = Math.max(retentionStats.bestWinStreak, nextStreak);
          const rankBot = (lvl: BotLevel | null) => (lvl ? BOT_LEVEL_ORDER.indexOf(lvl) : -1);
          const nextHighestBot =
            playMode === 'bot' &&
            outcome === 'win' &&
            rankBot(botLevel) > rankBot(retentionStats.highestBotBeaten)
              ? botLevel
              : retentionStats.highestBotBeaten;
          const nextStats: PlayerRetentionStats = {
            currentWinStreak: nextStreak,
            bestWinStreak: nextBest,
            botGames: retentionStats.botGames + (playMode === 'bot' ? 1 : 0),
            botWins: retentionStats.botWins + (playMode === 'bot' && outcome === 'win' ? 1 : 0),
            highestBotBeaten: nextHighestBot,
          };
          saveRetentionStatsLocal(nextStats);

          void grantGameReward(
            outcome,
            flips,
            `local-${matchId}`,
            { isBot: playMode === 'bot' },
          ).then((rewardRes) => {
            if (rewardRes.coinsAdded > 0) {
              showToast(
                outcome === 'win' && nextStreak >= 2
                  ? `Thắng trận! +${rewardRes.coinsAdded} Xu · Chuỗi ${nextStreak} thắng liên tiếp!`
                  : `Hoàn thành ván đấu · +${rewardRes.coinsAdded} Xu`,
              );
            }
            if (wallet.accountName) {
              void pushCloudBackup({ stats: nextStats, localMatches: nextMatches });
            }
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
            const alreadySolvedBefore =
              solvedPuzzles.includes(activePuzzle.id) ||
              (wallet.solvedPuzzles ?? []).includes(activePuzzle.id);

            if (alreadySolvedBefore) {
              setPuzzleBanner(
                `Luyện tập hoàn thành "${activePuzzle.title}"! Thế cờ đã giải trước đó (+0 Xu · không tính lại nhiệm vụ). Bấm "Thế tiếp theo" để tiếp tục.`,
              );
            } else {
              const puzId = activePuzzle.id;
              const puzTitle = activePuzzle.title;
              const usedHintTier: PuzzleHintTier = Math.max(
                puzzleHintTier,
                puzzleHintUsage[puzId] ?? 0,
              ) as PuzzleHintTier;
              const expectedPreview = calculatePuzzleReward(
                activePuzzle.rewardCoins,
                usedHintTier,
              );
              setPuzzleBanner(
                `Đang xác nhận thưởng phá giải "${puzTitle}" (+${expectedPreview} Xu)…`,
              );
              void grantGameReward('puzzle', 0, `puzzle-first-${puzId}`, {
                puzzleId: puzId,
                hintLevel: usedHintTier,
              }).then((rewardRes) => {
                if (rewardRes.alreadySolved) {
                  saveSolvedPuzzlesLocal([...solvedPuzzles, puzId]);
                  if (puzzleHintUsage[puzId]) {
                    const nextHints = { ...puzzleHintUsage };
                    delete nextHints[puzId];
                    savePuzzleHintUsageLocal(nextHints);
                  }
                  setPuzzleBanner(
                    `Hoàn thành "${puzTitle}"! Thế cờ đã nhận thưởng trước đó (+0 Xu · chế độ luyện tập).`,
                  );
                } else if (rewardRes.coinsAdded === 0) {
                  setPuzzleSolvedThisRun(false);
                  setPuzzleBanner(
                    `Đã giải "${puzTitle}" nhưng chưa xác nhận được thưởng (${rewardRes.note || 'kiểm tra trạng thái đăng nhập'}). Bạn có thể thử giải lại sau.`,
                  );
                } else {
                  const nextSolved = saveSolvedPuzzlesLocal([...solvedPuzzles, puzId]);
                  if (puzzleHintUsage[puzId]) {
                    const nextHints = { ...puzzleHintUsage };
                    delete nextHints[puzId];
                    savePuzzleHintUsageLocal(nextHints);
                  }
                  const hintNote =
                    usedHintTier === 2
                      ? ' · đã trừ 50% dùng gợi ý nước đi'
                      : usedHintTier === 1
                        ? ' · đã trừ 20% dùng gợi ý chiến thuật'
                        : '';
                  setPuzzleBanner(
                    isExpected
                      ? `Nước giải tối ưu! Đã phá giải "${puzTitle}" (+${rewardRes.coinsAdded} Xu${hintNote}). Bấm "Thế tiếp theo" để chơi tiếp.`
                      : `Đã giải thành công "${puzTitle}"! (+${rewardRes.coinsAdded} Xu${hintNote} · biến thắng hợp lệ).`,
                  );
                  showToast(`Phá giải "${puzTitle}" · +${rewardRes.coinsAdded} Xu`);
                  if (wallet.accountName) {
                    void pushCloudBackup({ solvedPuzzles: nextSolved });
                  }
                }
              });
            }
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
      undoStack,
      localMatches,
      retentionStats,
      wallet.accountName,
      wallet.solvedPuzzles,
      humanSide,
      activePuzzle,
      puzzleStep,
      puzzleHintTier,
      puzzleHintUsage,
      solvedPuzzles,
      showToast,
      grantGameReward,
      saveLocalMatchesLocal,
      saveRetentionStatsLocal,
      saveSolvedPuzzlesLocal,
      savePuzzleHintUsageLocal,
      pushCloudBackup,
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
      startPuzzleDirect(activePuzzle);
    } else {
      startNewLocalGame(playMode);
    }
  }, [playMode, activePuzzle, startPuzzleDirect, startNewLocalGame]);

  const handleHint = async () => {
    if (playMode === 'online' || liveGame.over) return;
    const applyHintVisual = (
      pick: { fromR: number; fromC: number; toR: number; toC: number },
      extraNote?: string,
      prefix = 'Gợi ý',
    ) => {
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
      const msg = `${prefix}: cột ${fc}, hàng ${fr} -> cột ${tc}, hàng ${tr}${extraNote ? ` — ${extraNote}` : ''}`;
      setHintMessage(msg);
      showToast(msg);
    };

    if (playMode === 'puzzle') {
      const alreadyDone =
        solvedPuzzles.includes(activePuzzle.id) ||
        (wallet.solvedPuzzles ?? []).includes(activePuzzle.id);
      if (puzzleHintTier === 0) {
        setPuzzleHintTier(1);
        if (!alreadyDone) {
          savePuzzleHintUsageLocal({ ...puzzleHintUsage, [activePuzzle.id]: 1 });
        }
        const reducedCoins = calculatePuzzleReward(activePuzzle.rewardCoins, 1);
        const msg = alreadyDone
          ? `Gợi ý tầng 1 (Chiến thuật): ${activePuzzle.strategicHint} · Bấm "Gợi ý nước đi" để xem tọa độ.`
          : `Gợi ý tầng 1 (-20% · còn +${reducedCoins} Xu): ${activePuzzle.strategicHint} · Bấm thêm lần nữa để hiện nước đi (-50%).`;
        setHintMessage(msg);
        showToast(msg);
        return;
      }

      setPuzzleHintTier(2);
      if (!alreadyDone) {
        savePuzzleHintUsageLocal({ ...puzzleHintUsage, [activePuzzle.id]: 2 });
      }
      const reducedCoins = calculatePuzzleReward(activePuzzle.rewardCoins, 2);
      const prefix = alreadyDone
        ? 'Gợi ý nước đi'
        : `Gợi ý nước đi (-50% · còn +${reducedCoins} Xu)`;
      const hintStep = activePuzzle.solution[puzzleStep] ?? activePuzzle.solution[0];
      if (hintStep && localGame.log.length === puzzleStep) {
        applyHintVisual(hintStep, activePuzzle.hint, prefix);
        return;
      }
      setBotThinking(true);
      const pick = await computeBotMoveAsync(localGame, 'hard');
      setBotThinking(false);
      if (pick) applyHintVisual(pick, activePuzzle.hint, prefix);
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

  const requestOnlineEntry = useCallback(
    (run: () => void) => {
      guardActiveLocalGame({
        title: 'Chuyển sang phòng đấu Online?',
        body: `Ván ${GAME_MODE_LABELS[gameMode]} hiện tại đang đi ${localGame.log.length} nước chưa kết thúc. Ván đấu sẽ được tạm lưu để bạn quay lại tiếp tục sau khi rời phòng Online.`,
        confirmLabel: 'Tạm lưu ván & Vào Online',
        suspendCurrent: true,
        run,
      });
    },
    [guardActiveLocalGame, gameMode, localGame.log.length],
  );

  const handleCreateRoom = async () => {
    requestOnlineEntry(() => {
      void (async () => {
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
      })();
    });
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
    requestOnlineEntry(() => {
      void (async () => {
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
      })();
    });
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
      } catch (err) {
        if (err instanceof ApiError) {
          showToast(err.message);
          return;
        }
        // network unreachable -> offline fallback below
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
    const target = wallet.quests.find((q) => q.id === questId);
    if (serverStatus === 'online') {
      try {
        const res = await apiClient.claimQuest(serverUrl, profile.id, questId);
        saveWalletLocal(res.wallet);
        sfx.flip();
        const cAdd = res.coinsAdded ?? target?.rewardCoins ?? 0;
        const gAdd = res.gemsAdded ?? target?.rewardGems ?? 0;
        showToast(`Nhận thưởng nhiệm vụ: +${cAdd} Xu, +${gAdd} Ngọc`);
        return;
      } catch (err) {
        if (err instanceof ApiError) {
          showToast(err.message);
          return;
        }
        // network unreachable -> offline fallback below
      }
    }
    if (!target || target.claimed || target.progress < target.target) return;
    saveWalletLocal({
      ...wallet,
      coins: wallet.coins + target.rewardCoins,
      gems: wallet.gems + target.rewardGems,
      quests: wallet.quests.map((q) => (q.id === questId ? { ...q, claimed: true } : q)),
    });
    sfx.flip();
    showToast(`Nhận thưởng nhiệm vụ: +${target.rewardCoins} Xu, +${target.rewardGems} Ngọc`);
  };

  const handleClaimWeeklyQuest = async (questId: string) => {
    const currentWeekly =
      wallet.weeklyQuests && wallet.weeklyQuests.length > 0
        ? wallet.weeklyQuests
        : WEEKLY_GOAL_TEMPLATES.map((q) => ({ ...q, progress: 0, claimed: false }));
    const target = currentWeekly.find((q) => q.id === questId);
    if (serverStatus === 'online') {
      try {
        const res = await apiClient.claimWeeklyQuest(serverUrl, profile.id, questId);
        saveWalletLocal(res.wallet);
        sfx.win();
        showToast(`Hoàn thành mục tiêu tuần: +${res.coinsAdded} Xu, +${res.gemsAdded} Ngọc`);
        return;
      } catch (err) {
        if (err instanceof ApiError) {
          showToast(err.message);
          return;
        }
        // network unreachable -> offline fallback below
      }
    }
    if (!target || target.claimed || target.progress < target.target) return;
    saveWalletLocal({
      ...wallet,
      coins: wallet.coins + target.rewardCoins,
      gems: wallet.gems + target.rewardGems,
      weeklyQuests: currentWeekly.map((q) => (q.id === questId ? { ...q, claimed: true } : q)),
    });
    sfx.win();
    showToast(`Hoàn thành mục tiêu tuần: +${target.rewardCoins} Xu, +${target.rewardGems} Ngọc`);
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
      } catch (err) {
        if (err instanceof ApiError) {
          showToast(err.message);
          return;
        }
        // network unreachable -> offline fallback below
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
    if (!wallet.accountName) {
      showToast('Cần tạo tài khoản sao lưu đám mây trong mục Hồ sơ trước khi kích hoạt gói.');
      setNavTab('profile');
      return;
    }
    if (serverStatus !== 'online') {
      showToast(`Cần kết nối máy chủ để kích hoạt và đồng bộ gói với tài khoản @${wallet.accountName}.`);
      return;
    }
    try {
      const res = await apiClient.activatePlan(serverUrl, profile.id, planId);
      saveWalletLocal(res.wallet);
      sfx.win();
      showToast(
        planId === 'ad-free'
          ? 'Đã ghi nhận bản xem trước Gỡ Quảng Cáo (0đ — áp dụng khi bật quảng cáo)!'
          : 'Đã kích hoạt bản xem trước quyền lợi Pro (0đ — chưa thu phí thật)!',
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không kích hoạt được gói.');
    }
  };

  const handleLoginAccount = async (username: string, pin: string, email?: string) => {
    try {
      const res = await apiClient.authLogin(serverUrl, {
        username,
        pin,
        email,
        currentPlayerId: profile.id,
        name: profile.name,
        avatarColor: profile.avatarColor,
      });
      disconnectRoom();
      rewardedGameKeysRef.current.clear();
      sessionRef.current = { playerId: res.profile.id, serverUrl };
      setProfile(res.profile);
      localStorage.setItem(PROFILE_KEY, JSON.stringify(res.profile));
      saveWalletLocal(res.wallet);
      savePuzzleHintUsageLocal({});
      if (res.recoveryCode) {
        setRecoveryCodeNotice(res.recoveryCode);
      } else {
        setRecoveryCodeNotice(null);
      }
      if (res.created) {
        // Guest upgrading to a new cloud account: preserve & push guest progress to cloud
        applyCloudBackupSnapshot(res.cloudBackup, res.wallet.solvedPuzzles, 'merge');
        try {
          const cbRes = await apiClient.saveCloudBackup(serverUrl, res.profile.id, {
            version: 1,
            updatedAt: Date.now(),
            solvedPuzzles: normalizeSolvedPuzzles([
              ...solvedPuzzles,
              ...(res.wallet.solvedPuzzles ?? []),
              ...(res.cloudBackup?.solvedPuzzles ?? []),
            ]),
            stats: retentionStats,
            localMatches: localMatches.slice(0, 20),
          });
          saveWalletLocal(cbRes.wallet);
          applyCloudBackupSnapshot(cbRes.cloudBackup, cbRes.wallet.solvedPuzzles, 'replace');
        } catch {
          // Non-fatal: account is created; manual/subsequent backup will retry
        }
      } else {
        // Logging into an existing cloud account: replace local state cleanly (no cross-account leak)
        setPendingOverwrite(null);
        startNewLocalGame('bot');
        applyCloudBackupSnapshot(res.cloudBackup, res.wallet.solvedPuzzles, 'replace');
      }

      showToast(
        res.created
          ? `Đã tạo tài khoản @${res.accountName} & cấp mã khôi phục — hãy lưu mã lại!`
          : `Đã đăng nhập & khôi phục dữ liệu đám mây @${res.accountName}.`,
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Đăng nhập thất bại.');
    }
  };

  const handleSetupRecovery = async (input: {
    username: string;
    pin: string;
    email?: string;
    regenerateCode?: boolean;
  }): Promise<boolean> => {
    try {
      const res = await apiClient.authSetupRecovery(serverUrl, {
        playerId: profile.id,
        ...input,
      });
      saveWalletLocal(res.wallet);
      if (res.recoveryCode) setRecoveryCodeNotice(res.recoveryCode);
      showToast('Đã cập nhật Email & Mã khôi phục mới cho tài khoản.');
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không cập nhật được khôi phục tài khoản.');
      return false;
    }
  };

  const handleRecoverAccount = async (input: {
    username: string;
    email?: string;
    recoveryCode: string;
    newPin: string;
  }): Promise<boolean> => {
    try {
      const res = await apiClient.authRecover(serverUrl, input);
      disconnectRoom();
      rewardedGameKeysRef.current.clear();
      sessionRef.current = { playerId: res.profile.id, serverUrl };
      setProfile(res.profile);
      localStorage.setItem(PROFILE_KEY, JSON.stringify(res.profile));
      saveWalletLocal(res.wallet);
      savePuzzleHintUsageLocal({});
      setPendingOverwrite(null);
      startNewLocalGame('bot');
      applyCloudBackupSnapshot(res.cloudBackup, res.wallet.solvedPuzzles, 'replace');
      setRecoveryCodeNotice(res.nextRecoveryCode);
      showToast(`Đã khôi phục tài khoản @${res.accountName} và cấp mã khôi phục mới!`);
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Khôi phục tài khoản thất bại.');
      return false;
    }
  };

  const handleBackupNow = async () => {
    const res = await pushCloudBackup();
    if (res) {
      showToast('Đã sao lưu toàn bộ tiến trình, Cờ Thế & lịch sử lên đám mây.');
    } else {
      showToast('Chưa sao lưu được — kiểm tra kết nối máy chủ.');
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
    rewardedGameKeysRef.current.clear();
    suspendedLocalRef.current = null;
    setPendingOverwrite(null);
    sessionRef.current = { playerId: guest.id, serverUrl };
    setProfile(guest);
    localStorage.setItem(PROFILE_KEY, JSON.stringify(guest));
    saveWalletLocal(guestWallet);
    saveSolvedPuzzlesLocal([]);
    saveRetentionStatsLocal(DEFAULT_RETENTION_STATS);
    saveLocalMatchesLocal([]);
    savePuzzleHintUsageLocal({});
    setRecoveryCodeNotice(null);
    startNewLocalGame('bot');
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

  const myProLabel =
    wallet.proPlan === 'yearly'
      ? 'Pro Năm'
      : wallet.proPlan === 'monthly'
        ? 'Pro'
        : null;

  const sideSeat = (s: Side) => {
    if (isServerReplay) {
      return {
        name: s === 'red' ? loadedReplay.redName : loadedReplay.blackName,
        elo: 1200,
        isBot: false,
        botShortLabel: '',
        proLabel: null as string | null,
        color: s === 'red' ? '#b43222' : '#2e3440',
        clock: null,
        frame: 'none' as const,
      };
    }
    if (playMode === 'online' && onlineRoom) {
      const seat = s === 'red' ? onlineRoom.red : onlineRoom.black;
      const isMe = seat?.playerId === profile.id;
      return {
        name: seat?.name ?? 'Đang chờ kỳ thủ…',
        elo: seat?.elo ?? 1200,
        isBot: false,
        botShortLabel: '',
        proLabel: isMe ? myProLabel : null,
        color: seat?.avatarColor ?? (s === 'red' ? '#b43222' : '#2f66c2'),
        clock: onlineRoom.timeControl === 'unlimited' ? null : s === 'red' ? redClockMs : blackClockMs,
        frame: isMe ? wallet.equipped.avatarFrame : ('none' as const),
      };
    }
    const modeElo = profile.ratings?.[activeGameMode]?.elo ?? profile.elo;
    if (playMode === 'bot') {
      const isHuman = s === humanSide;
      return {
        name: isHuman ? profile.name : `${BOT_LEVEL_LABELS[botLevel]} (Không tính Elo)`,
        elo: modeElo,
        isBot: !isHuman,
        botShortLabel: BOT_LEVEL_SHORT_LABELS[botLevel],
        proLabel: isHuman ? myProLabel : null,
        color: isHuman ? profile.avatarColor : '#475060',
        clock: null,
        frame: isHuman ? wallet.equipped.avatarFrame : ('none' as const),
      };
    }
    return {
      name: s === 'red' ? 'Bên Đỏ' : 'Bên Đen',
      elo: 1200,
      isBot: false,
      botShortLabel: '',
      proLabel: null as string | null,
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

  const modeLabel = isServerReplay
    ? `Xem lại biên bản · ${GAME_MODE_LABELS[activeGameMode]} · #${loadedReplay.roomCode}`
    : playMode === 'online'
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
    setSetupOpen(false);
    if (draftMode === 'puzzle') {
      const curIdx = CO_UP_PUZZLES.findIndex((p) => p.id === activePuzzle.id);
      const ordered =
        curIdx >= 0
          ? [...CO_UP_PUZZLES.slice(curIdx + 1), ...CO_UP_PUZZLES.slice(0, curIdx + 1)]
          : CO_UP_PUZZLES;
      const nextUnsolved = ordered.find((p) => !solvedPuzzles.includes(p.id)) ?? CO_UP_PUZZLES[0];
      requestStartPuzzle(nextUnsolved);
      return;
    }
    guardActiveLocalGame({
      title: 'Bắt đầu ván đấu mới?',
      body: `Ván ${GAME_MODE_LABELS[gameMode]} hiện tại đang có ${localGame.log.length} nước đi chưa kết thúc. Xác nhận đổi thiết lập sẽ bắt đầu ván mới từ đầu.`,
      confirmLabel: 'Xác nhận ván mới',
      suspendCurrent: false,
      run: () =>
        startNewLocalGame(draftMode, draftRevealMode, draftSide, draftBotLevel, draftGameMode),
    });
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
                  exitPuzzleToBoard();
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
            v2.7.0 · Liquid Glass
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
                onClick={exitPuzzleToBoard}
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
                  {activeGameMode === 'co_up' && (
                    <button
                      type="button"
                      className="glass-btn slim"
                      onClick={() => setFlipGuideOpen(true)}
                      title="Hướng dẫn lật quân Cờ Úp trong 30 giây"
                    >
                      Luật 30s
                    </button>
                  )}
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
                      {topInfo.isBot ? (
                        <span className="glass-dot-tag compact">{topInfo.botShortLabel}</span>
                      ) : (
                        <RankBadge elo={topInfo.elo} compact />
                      )}
                      {topInfo.proLabel && (
                        <span className="glass-dot-tag compact pro-board-tag">
                          ★ {topInfo.proLabel}
                        </span>
                      )}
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
                      {bottomInfo.isBot ? (
                        <span className="glass-dot-tag compact">{bottomInfo.botShortLabel}</span>
                      ) : (
                        <RankBadge elo={bottomInfo.elo} compact />
                      )}
                      {bottomInfo.proLabel && (
                        <span className="glass-dot-tag compact pro-board-tag">
                          ★ {bottomInfo.proLabel}
                        </span>
                      )}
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
                        onClick={() => {
                          if (playMode === 'puzzle') {
                            startPuzzleDirect(activePuzzle);
                          } else {
                            guardActiveLocalGame({
                              title: 'Bắt đầu ván mới?',
                              body: `Ván ${GAME_MODE_LABELS[gameMode]} hiện tại đang đi ${localGame.log.length} nước chưa kết thúc. Bạn muốn hủy ván này để chơi ván mới?`,
                              confirmLabel: 'Xác nhận ván mới',
                              suspendCurrent: false,
                              run: () => startNewLocalGame(playMode),
                            });
                          }
                        }}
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
                            onClick={exitPuzzleToBoard}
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
                            const donePuz = solvedPuzzles.includes(activePuzzle.id);
                            const effCoins = calculatePuzzleReward(
                              activePuzzle.rewardCoins,
                              puzzleHintTier,
                            );
                            setPuzzleBanner(
                              `${activePuzzle.difficulty} · ${activePuzzle.category} (${activePuzzle.solution.length > 1 ? '2 nước' : '1 nước'} · ${donePuz ? 'Luyện tập +0 Xu' : `Thưởng +${effCoins} Xu`}): ${activePuzzle.description}`,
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
                        {playMode === 'puzzle'
                          ? solvedPuzzles.includes(activePuzzle.id) ||
                            (wallet.solvedPuzzles ?? []).includes(activePuzzle.id)
                            ? puzzleHintTier === 0
                              ? 'Gợi ý chiến thuật'
                              : 'Gợi ý nước đi'
                            : puzzleHintTier === 0
                              ? 'Gợi ý (-20%)'
                              : 'Gợi ý nước đi (-50%)'
                          : 'Gợi ý'}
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
            onOpenLocalReplay={handleOpenLocalReplay}
            onRefresh={() => void refreshCompeteData()}
            onJoinTournament={(id) => void handleJoinTournament(id)}
            onPlayTournament={(id) => void handlePlayTournament(id)}
            onPracticeTournamentBot={(gm, rm) => {
              guardActiveLocalGame({
                title: 'Đấu tập theo thể thức giải với Bot?',
                body: `Ván ${GAME_MODE_LABELS[gameMode]} hiện tại đang có ${localGame.log.length} nước đi chưa kết thúc. Xác nhận sẽ tạo ván đấu tập mới với Bot.`,
                confirmLabel: 'Bắt đầu đấu tập Bot',
                suspendCurrent: false,
                run: () => {
                  setNavTab('play');
                  startNewLocalGame('bot', rm, 'red', botLevel, gm);
                },
              });
            }}
            onStartPuzzle={requestStartPuzzle}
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
                          guardActiveLocalGame({
                            title: 'Bắt đầu đấu với Bot?',
                            body: `Ván ${GAME_MODE_LABELS[gameMode]} hiện tại đang có ${localGame.log.length} nước đi chưa kết thúc. Xác nhận sẽ tạo ván đấu mới với Bot.`,
                            confirmLabel: 'Chơi ván mới với Bot',
                            suspendCurrent: false,
                            run: () => {
                              setNavTab('play');
                              startNewLocalGame('bot', revealMode, humanSide, botLevel, gameMode);
                            },
                          });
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
                    onClick={() => requestOnlineEntry(() => void connectToRoom(joinCode))}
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
                            requestOnlineEntry(() =>
                              void connectToRoom(r.code, r.playersCount >= 2 ? 'spectator' : 'auto'),
                            )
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
            serverStatus={serverStatus}
            lastChestReward={lastChestReward}
            onDismissChestReward={() => setLastChestReward(null)}
            onCheckin={() => void handleCheckin()}
            onClaimQuest={(id) => void handleClaimQuest(id)}
            onClaimWeeklyQuest={(id) => void handleClaimWeeklyQuest(id)}
            onOpenChest={() => void handleOpenChest()}
            onBuyItem={(id) => void handleBuyItem(id)}
            onEquipItem={(slot, id) => void handleEquipItem(slot, id)}
            onActivatePlan={(id) => void handleActivatePlan(id)}
            onOpenProfile={() => setNavTab('profile')}
          />
        )}

        {navTab === 'profile' && (
          <ProfileView
            profile={profile}
            wallet={wallet}
            retentionStats={retentionStats}
            solvedPuzzles={solvedPuzzles}
            localMatches={localMatches}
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
            recoveryCodeNotice={recoveryCodeNotice}
            onDismissRecoveryCode={() => setRecoveryCodeNotice(null)}
            onCopyText={(label, text) => {
              void nativeShare(label, text);
              showToast(`Đã sao chép ${label}.`);
            }}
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
            onSetupRecovery={handleSetupRecovery}
            onRecoverAccount={handleRecoverAccount}
            onBackupNow={handleBackupNow}
            onLogoutAccount={handleLogoutAccount}
            onOpenLocalReplay={handleOpenLocalReplay}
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
                exitPuzzleToBoard();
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
                  Cấp độ Bot (6 cấp · Thang Bot riêng, không tính Elo):
                  <select
                    id="setup-bot-level"
                    name="botLevel"
                    className="glass-input input-box"
                    value={draftBotLevel}
                    onChange={(e) => setDraftBotLevel(e.target.value as BotLevel)}
                  >
                    {BOT_LEVEL_ORDER.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {BOT_LEVEL_LABELS[lvl]}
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
                          if (nextOne) requestStartPuzzle(nextOne);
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
      {pendingOverwrite && (
        <div className="modal-backdrop" onClick={() => setPendingOverwrite(null)}>
          <div className="glass-modal modal-card controls" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: 0 }}>{pendingOverwrite.title}</h3>
            <p className="hint-note">{pendingOverwrite.body}</p>
            <div className="btn-row">
              <button
                type="button"
                className="glass-cta"
                onClick={() => {
                  const action = pendingOverwrite.run;
                  setPendingOverwrite(null);
                  action();
                }}
              >
                {pendingOverwrite.confirmLabel}
              </button>
              <button
                type="button"
                className="glass-btn"
                onClick={() => setPendingOverwrite(null)}
              >
                Ở lại ván hiện tại
              </button>
            </div>
          </div>
        </div>
      )}

      <OnboardingModal
        open={onboardingOpen}
        onStart={({ gameMode: pickedGameMode, playMode: pickedPlayMode, openGuide }) => {
          setOnboardingOpen(false);
          try {
            localStorage.setItem(ONBOARDING_DONE_KEY, '1');
          } catch {
            // ignore
          }
          startNewLocalGame(
            pickedPlayMode,
            pickedGameMode === 'co_tuong' ? 'flip' : revealMode,
            'red',
            botLevel,
            pickedGameMode,
          );
          if (openGuide) setFlipGuideOpen(true);
        }}
        onDismiss={() => {
          setOnboardingOpen(false);
          try {
            localStorage.setItem(ONBOARDING_DONE_KEY, '1');
          } catch {
            // ignore
          }
        }}
      />

      <FlipGuideModal open={flipGuideOpen} onClose={() => setFlipGuideOpen(false)} />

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

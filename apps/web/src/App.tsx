import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BOT_LEVEL_LABELS,
  CHEST_COST_COINS,
  CO_UP_PUZZLES,
  DAILY_QUEST_TEMPLATES,
  DAILY_STREAK_REWARDS,
  DEFAULT_EQUIPPED,
  DEFAULT_OWNED,
  TIME_CONTROLS,
  allLegalMoves,
  applyMove,
  createInitialGameState,
  evaluatePublicAdvantage,
  exportMatchJson,
  findShopItem,
  inCheck,
  legalMovesForPiece,
  otherSide,
  previewMoveOutcomeWarning,
  rollMysteryChestReward,
  sideName,
  type BotLevel,
  type ChestReward,
  type CosmeticSlot,
  type GameState,
  type LeaderboardEntry,
  type MoveCandidate,
  type PlayerProfile,
  type PublicRoomSummary,
  type PuzzleDef,
  type RevealMode,
  type RoomSnapshotPayload,
  type ServerMessage,
  type Side,
  type TimeControlId,
  type TournamentInfo,
  type WalletState,
} from '@co-up/game-core';
import { Board } from './components/Board.js';
import { ProfileView } from './components/ProfileView.js';
import { AvatarWithFrame, RankBadge } from './components/RankBadge.js';
import { ReplayBar } from './components/ReplayBar.js';
import { SidePanel } from './components/SidePanel.js';
import { TournamentView } from './components/TournamentView.js';
import { VaultView } from './components/VaultView.js';
import { computeBotMoveAsync } from './ai/aiClient.js';
import { sfx } from './audio/sfx.js';
import { nativeShare, triggerHaptic } from './native/bridge.js';
import { apiClient, getDefaultServerUrl, setSavedServerUrl, toWsUrl } from './net/apiClient.js';

type NavTab = 'play' | 'compete' | 'lobby' | 'vault' | 'profile';
type PlayMode = 'bot' | 'hotseat' | 'online' | 'puzzle';
type ColorMode = 'auto' | 'light' | 'dark';
type BoardViewMode = '2d' | '3d';
type InspectorTab = 'pieces' | 'log';

const PROFILE_KEY = 'coup_profile_v1';
const PREFS_KEY = 'coup_prefs_v2';
const PUZZLE_DONE_KEY = 'coup_puzzles_done_v1';
const WALLET_KEY = 'coup_wallet_v2';

const AVATAR_COLORS = ['#b33724', '#2e6b4e', '#37332e', '#9a681c', '#3c4f76', '#7b3e68'];
const QUICK_CHATS = [
  'Chào kỳ thủ!',
  'Nước hay quá!',
  'Suy nghĩ chút nhé…',
  'Ván nữa không?',
  'Cảm ơn đã chỉ giáo!',
];

interface StoredPrefs {
  boardView: BoardViewMode;
  colorMode: ColorMode;
  showViSub: boolean;
  showEvalBar: boolean;
  muted: boolean;
  botLevel: BotLevel;
  revealMode: RevealMode;
  timeControl: TimeControlId;
}

const DEFAULT_PREFS: StoredPrefs = {
  boardView: '2d',
  colorMode: 'auto',
  showViSub: true,
  showEvalBar: true,
  muted: false,
  botLevel: 'medium',
  revealMode: 'flip',
  timeControl: 'rapid10',
};

function loadPrefs(): StoredPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) return { ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<StoredPrefs>) };
  } catch {
    // ignore
  }
  return DEFAULT_PREFS;
}

function loadOrCreateProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) return JSON.parse(raw) as PlayerProfile;
  } catch {
    // ignore
  }
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  const profile: PlayerProfile = {
    id: `p-${Date.now().toString(36)}-${suffix}`,
    name: `Kỳ Thủ ${suffix}`,
    avatarColor: AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)],
    elo: 1200,
    wins: 0,
    losses: 0,
    draws: 0,
  };
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // ignore
  }
  return profile;
}

function defaultWallet(playerId: string): WalletState {
  return {
    playerId,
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
  const [navTab, setNavTab] = useState<NavTab>('play');
  const [playMode, setPlayMode] = useState<PlayMode>('bot');
  const [botLevel, setBotLevel] = useState<BotLevel>(initialPrefs.botLevel);
  const [revealMode, setRevealMode] = useState<RevealMode>(initialPrefs.revealMode);
  const [humanSide, setHumanSide] = useState<Side>('red');
  const [flipped, setFlipped] = useState(false);

  // Studio UI preferences
  const [boardView, setBoardView] = useState<BoardViewMode>(initialPrefs.boardView);
  const [colorMode, setColorMode] = useState<ColorMode>(initialPrefs.colorMode);
  const [showViSub, setShowViSub] = useState<boolean>(initialPrefs.showViSub);
  const [showEvalBar, setShowEvalBar] = useState<boolean>(initialPrefs.showEvalBar);
  const [muted, setMuted] = useState<boolean>(initialPrefs.muted);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('pieces');

  // Modals / Drawers
  const [setupOpen, setSetupOpen] = useState(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);

  // Local Game + Snapshots for Replay Scrubber
  const [localGame, setLocalGame] = useState<GameState>(() =>
    createInitialGameState(initialPrefs.revealMode),
  );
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
  const [serverUrl, setServerUrl] = useState<string>(() => getDefaultServerUrl());
  const [serverStatus, setServerStatus] = useState<'unknown' | 'online' | 'offline'>('unknown');
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Online Lobby & Room
  const [timeControl, setTimeControl] = useState<TimeControlId>(initialPrefs.timeControl);
  const [roomPublic, setRoomPublic] = useState(true);
  const [joinCode, setJoinCode] = useState('');
  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [matchmakeState, setMatchmakeState] = useState<'idle' | 'searching'>('idle');
  const [onlineRoom, setOnlineRoom] = useState<RoomSnapshotPayload | null>(null);
  const onlineSnapshotsRef = useRef<Record<number, GameState>>({});
  const roomWsRef = useRef<WebSocket | null>(null);
  const [chatInput, setChatInput] = useState('');
  const [clockNow, setClockNow] = useState(() => Date.now());
  const rewardedGameKeysRef = useRef<Set<string>>(new Set());

  // Compete & Puzzles
  const [tournaments, setTournaments] = useState<TournamentInfo[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [recentMatches, setRecentMatches] = useState<
    Array<{
      id: string;
      roomCode: string;
      redName: string;
      blackName: string;
      winner: Side | null;
      reason: string;
      movesCount: number;
      playedAt: number;
    }>
  >([]);
  const [activePuzzle, setActivePuzzle] = useState<PuzzleDef>(CO_UP_PUZZLES[0]);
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
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  // Persist prefs & theme attributes
  useEffect(() => {
    document.documentElement.dataset.colorMode = colorMode;
    document.documentElement.dataset.theme =
      wallet.equipped.boardSkin === 'zen-bamboo'
        ? 'zen'
        : wallet.equipped.boardSkin === 'royal-lacquer'
          ? 'lacquer'
          : 'classic';
    try {
      const prefs: StoredPrefs = {
        boardView,
        colorMode,
        showViSub,
        showEvalBar,
        muted,
        botLevel,
        revealMode,
        timeControl,
      };
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // ignore
    }
  }, [boardView, colorMode, showViSub, showEvalBar, muted, botLevel, revealMode, timeControl, wallet.equipped.boardSkin]);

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

  // Health + Profile + Wallet sync
  const syncWithBackend = useCallback(
    async (baseUrl: string, prof: PlayerProfile) => {
      try {
        await apiClient.health(baseUrl);
        setServerStatus('online');
        const [profRes, walRes, tourRes] = await Promise.all([
          apiClient.upsertProfile(baseUrl, {
            id: prof.id,
            name: prof.name,
            avatarColor: prof.avatarColor,
          }),
          apiClient.getWallet(baseUrl, prof.id),
          apiClient.listTournaments(baseUrl, prof.id),
        ]);
        setProfile(profRes.profile);
        localStorage.setItem(PROFILE_KEY, JSON.stringify(profRes.profile));
        saveWalletLocal(walRes.wallet);
        setTournaments(tourRes.tournaments);
      } catch {
        setServerStatus('offline');
      }
    },
    [saveWalletLocal],
  );

  useEffect(() => {
    void syncWithBackend(serverUrl, profile);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverUrl]);

  const refreshCompeteData = useCallback(async () => {
    try {
      const [tourRes, lbRes, mtRes] = await Promise.all([
        apiClient.listTournaments(serverUrl, profile.id),
        apiClient.getLeaderboard(serverUrl),
        apiClient.getMatches(serverUrl),
      ]);
      setTournaments(tourRes.tournaments);
      setLeaderboard(lbRes.entries);
      setRecentMatches(mtRes.matches);
    } catch {
      showToast('Chưa kết nối được Cloudflare để tải bảng giải đấu.');
    }
  }, [serverUrl, profile.id, showToast]);

  const refreshLobbyRooms = useCallback(async () => {
    try {
      const res = await apiClient.listRooms(serverUrl);
      setPublicRooms(res.rooms);
    } catch {
      // offline
    }
  }, [serverUrl]);

  useEffect(() => {
    if (navTab === 'compete') void refreshCompeteData();
    if (navTab === 'lobby') void refreshLobbyRooms();
  }, [navTab, refreshCompeteData, refreshLobbyRooms]);

  // Live clock tick
  useEffect(() => {
    if (!onlineRoom || onlineRoom.status !== 'playing' || onlineRoom.game.over) return;
    const iv = setInterval(() => setClockNow(Date.now()), 250);
    return () => clearInterval(iv);
  }, [onlineRoom]);

  // Live game vs Replay Snapshot
  const liveGame: GameState =
    playMode === 'online' && onlineRoom ? onlineRoom.game : localGame;
  const activeViewer =
    playMode === 'online' && onlineRoom ? onlineRoom.yourSeat : 'red';

  const displayedGame: GameState = useMemo(() => {
    if (viewPly === null || viewPly >= liveGame.log.length) return liveGame;
    if (playMode === 'online') {
      return onlineSnapshotsRef.current[viewPly] ?? liveGame;
    }
    return undoStack[viewPly] ?? liveGame;
  }, [viewPly, liveGame, playMode, undoStack]);

  const isReplaying = viewPly !== null && viewPly < liveGame.log.length;

  // Fair public eval bar (never peeks hidden faceDown pieces; hidden in online play)
  const evalData = useMemo(() => {
    if (!showEvalBar || playMode === 'online') return { scoreCp: 0, redWinPct: 50 };
    return evaluatePublicAdvantage(displayedGame);
  }, [showEvalBar, playMode, displayedGame]);

  // Reward local/bot/puzzle game completion to wallet
  const grantGameReward = useCallback(
    async (outcome: 'win' | 'draw' | 'loss' | 'puzzle', flips: number, key: string) => {
      if (rewardedGameKeysRef.current.has(key)) return;
      rewardedGameKeysRef.current.add(key);

      if (serverStatus === 'online') {
        try {
          const res = await apiClient.rewardGame(serverUrl, profile.id, outcome, flips);
          saveWalletLocal(res.wallet);
          return;
        } catch {
          // fallback local
        }
      }

      const deltaCoins = outcome === 'win' ? 60 : outcome === 'puzzle' ? 80 : outcome === 'draw' ? 35 : 20;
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
    [serverStatus, serverUrl, profile.id, wallet, saveWalletLocal],
  );

  // Start local / puzzle
  const startNewLocalGame = useCallback(
    (
      nextMode: PlayMode = playMode === 'online' ? 'bot' : playMode,
      nextReveal: RevealMode = revealMode,
      nextSide: Side = humanSide,
    ) => {
      setPlayMode(nextMode);
      setLocalGame(createInitialGameState(nextReveal));
      setUndoStack([]);
      setSelectedId(null);
      setLegalMoves([]);
      setHintMove(null);
      setPendingDrawMove(null);
      setViewPly(null);
      setBotThinking(false);
      setPuzzleBanner(null);
      setFlipped(nextMode === 'bot' && nextSide === 'black');
    },
    [playMode, revealMode, humanSide],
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
    setPendingDrawMove(null);
    setViewPly(null);
    setPuzzleBanner(null);
    setFlipped(puz.turn === 'black');
  }, []);

  // Native menu / Android back handlers
  useEffect(() => {
    window.__coUpCommand = (cmd: string) => {
      if (cmd === 'newGame') {
        setNavTab('play');
        startNewLocalGame('bot');
      } else if (cmd === 'undo') {
        if (playMode !== 'online' && undoStack.length > 0 && !botThinking) {
          const steps = playMode === 'bot' ? Math.min(2, undoStack.length) : 1;
          const prev = undoStack[undoStack.length - steps];
          setUndoStack((s) => s.slice(0, s.length - steps));
          setLocalGame(prev);
          setSelectedId(null);
          setLegalMoves([]);
          setViewPly(null);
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
  }, [setupOpen, mobileSheetOpen, navTab, playMode, undoStack, botThinking, startNewLocalGame]);

  // WebSocket connect
  const connectToRoom = useCallback(
    (code: string, preferSide: 'auto' | 'spectator' = 'auto') => {
      const cleanCode = code.trim().toUpperCase();
      if (!/^[A-Z0-9]{4,10}$/.test(cleanCode)) {
        showToast('Mã phòng phải gồm 4-10 ký tự.');
        return;
      }

      roomWsRef.current?.close();
      onlineSnapshotsRef.current = {};
      setSelectedId(null);
      setLegalMoves([]);
      setHintMove(null);
      setPendingDrawMove(null);
      setViewPly(null);

      const ws = new WebSocket(toWsUrl(serverUrl, `/ws/room/${cleanCode}`));
      roomWsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'join',
            playerId: profile.id,
            name: profile.name,
            elo: profile.elo,
            avatarColor: profile.avatarColor,
            preferSide: preferSide === 'spectator' ? 'spectator' : undefined,
          }),
        );
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as ServerMessage;
          if (msg.type === 'room_state') {
            onlineSnapshotsRef.current[msg.payload.game.log.length] = msg.payload.game;
            setOnlineRoom((prev) => {
              const prevLen = prev?.game.log.length ?? 0;
              const nextLen = msg.payload.game.log.length;
              if (nextLen > prevLen) {
                setViewPly(null);
                const lastRec = msg.payload.game.log[nextLen - 1];
                if (msg.payload.game.over) {
                  sfx.win();
                  triggerHaptic('success');
                  void syncWithBackend(serverUrl, profile);
                } else if (lastRec.isCheck) {
                  sfx.check();
                  triggerHaptic('warning');
                } else if (lastRec.capturedPieceId !== null) {
                  sfx.capture();
                  triggerHaptic('medium');
                } else if (lastRec.moverWasFaceDown) {
                  sfx.flip();
                  triggerHaptic('light');
                } else {
                  sfx.move();
                }
              }
              return msg.payload;
            });
            setFlipped(msg.payload.yourSeat === 'black');
            setPlayMode('online');
            setNavTab('play');
          } else if (msg.type === 'chat_message') {
            setOnlineRoom((prev) =>
              prev ? { ...prev, chat: [...prev.chat.slice(-40), msg.payload] } : prev,
            );
          } else if (msg.type === 'error') {
            showToast(msg.message);
          }
        } catch {
          // ignore
        }
      };

      ws.onerror = () => {
        showToast('Lỗi kết nối WebSocket tới phòng đấu.');
      };
    },
    [serverUrl, profile, showToast, syncWithBackend],
  );

  const leaveOnlineRoom = () => {
    roomWsRef.current?.close();
    roomWsRef.current = null;
    setOnlineRoom(null);
    startNewLocalGame('bot');
  };

  // Move Execution
  const executeMove = useCallback(
    (fromR: number, fromC: number, toR: number, toC: number) => {
      setHintMove(null);
      setViewPly(null);

      if (playMode === 'online') {
        roomWsRef.current?.send(JSON.stringify({ type: 'move', fromR, fromC, toR, toC }));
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
        sfx.win();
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
        void grantGameReward(
          outcome,
          flips,
          `local-${res.state.log.length}-${res.state.winReason}`,
        );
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
        const expected = activePuzzle.solution[0];
        if (
          expected.fromR === fromR &&
          expected.fromC === fromC &&
          expected.toR === toR &&
          expected.toC === toC
        ) {
          setPuzzleBanner('Chính xác! Bạn đã phá giải thành công thế cờ (+80 Xu).');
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
        } else {
          setPuzzleBanner('Chưa đúng nước giải chuẩn — bấm "Đi lại" để thử lại nhé.');
        }
      }
    },
    [
      playMode,
      localGame,
      humanSide,
      activePuzzle,
      solvedPuzzles,
      showToast,
      grantGameReward,
    ],
  );

  const handleSquareTap = (r: number, c: number) => {
    if (isReplaying) {
      setViewPly(null);
      return;
    }
    if (liveGame.over) return;
    if (playMode === 'bot' && (botThinking || liveGame.turn !== humanSide)) return;
    if (playMode === 'online') {
      if (!onlineRoom || onlineRoom.status !== 'playing') return;
      if (onlineRoom.yourSeat !== liveGame.turn) return;
    }

    const tapped = liveGame.pieces.find((p) => !p.captured && p.row === r && p.col === c) ?? null;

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
        setLegalMoves(legalMovesForPiece(tapped, liveGame.pieces));
        triggerHaptic('light');
      }
    } else {
      setSelectedId(null);
      setLegalMoves([]);
    }
  };

  // Bot turn
  useEffect(() => {
    if (playMode !== 'bot' || localGame.over || localGame.turn === humanSide) return;
    let cancelled = false;
    setBotThinking(true);
    void computeBotMoveAsync(localGame, botLevel).then((pick) => {
      if (cancelled) return;
      setBotThinking(false);
      if (pick) executeMove(pick.fromR, pick.fromC, pick.toR, pick.toC);
    });
    return () => {
      cancelled = true;
    };
  }, [playMode, localGame, humanSide, botLevel, executeMove]);

  const handleHint = async () => {
    if (playMode === 'online' || liveGame.over) return;
    if (playMode === 'puzzle') {
      const s = activePuzzle.solution[0];
      setHintMove(s);
      showToast(activePuzzle.hint);
      return;
    }
    setBotThinking(true);
    const pick = await computeBotMoveAsync(localGame, 'hard');
    setBotThinking(false);
    if (pick) setHintMove(pick);
  };

  // Matchmake / Lobby Actions
  const handleQuickMatchmake = async () => {
    setMatchmakeState('searching');
    try {
      const res = await apiClient.matchmake(serverUrl, {
        playerId: profile.id,
        name: profile.name,
        elo: profile.elo,
        avatarColor: profile.avatarColor,
        timeControl,
        revealMode,
      });
      if (res.status === 'matched') {
        setMatchmakeState('idle');
        connectToRoom(res.roomCode);
      } else {
        showToast('Đang tìm đối thủ trên Cloudflare…');
        window.setTimeout(async () => {
          try {
            const retry = await apiClient.matchmake(serverUrl, {
              playerId: profile.id,
              name: profile.name,
              elo: profile.elo,
              avatarColor: profile.avatarColor,
              timeControl,
              revealMode,
            });
            setMatchmakeState('idle');
            if (retry.status === 'matched') connectToRoom(retry.roomCode);
          } catch {
            setMatchmakeState('idle');
          }
        }, 2500);
      }
    } catch {
      setMatchmakeState('idle');
      showToast('Không kết nối được máy chủ ghép cặp.');
    }
  };

  const handleCreateRoom = async () => {
    try {
      const res = await apiClient.createRoom(serverUrl, {
        hostName: profile.name,
        hostElo: profile.elo,
        timeControl,
        revealMode,
        isPublic: roomPublic,
      });
      connectToRoom(res.code);
    } catch {
      showToast('Không tạo được phòng đấu trên Cloudflare.');
    }
  };

  // Tournament Actions
  const handleJoinTournament = async (id: string) => {
    try {
      const res = await apiClient.joinTournament(serverUrl, id, {
        playerId: profile.id,
        name: profile.name,
        elo: profile.elo,
      });
      setTournaments(res.tournaments);
      showToast('Đã ghi danh tham gia giải đấu!');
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
      connectToRoom(res.roomCode);
    } catch {
      showToast('Không tìm được trận giải đấu lúc này.');
    }
  };

  // Vault Actions (Online + Local Fallback)
  const handleCheckin = async () => {
    if (wallet.checkedInToday) return;
    if (serverStatus === 'online') {
      try {
        const res = await apiClient.claimCheckin(serverUrl, profile.id);
        saveWalletLocal(res.wallet);
        sfx.win();
        triggerHaptic('success');
        showToast(`Điểm danh +${res.coinsAdded} Xu, +${res.gemsAdded} Ngọc!`);
        return;
      } catch {
        // fallback below
      }
    }
    const dayIndex = wallet.checkinStreak % 7;
    const reward = DAILY_STREAK_REWARDS[dayIndex];
    const today = new Date().toISOString().slice(0, 10);
    const next: WalletState = {
      ...wallet,
      coins: wallet.coins + reward.coins,
      gems: wallet.gems + reward.gems,
      checkinStreak: wallet.checkinStreak + 1,
      lastCheckinDay: today,
      checkedInToday: true,
    };
    saveWalletLocal(next);
    sfx.win();
    triggerHaptic('success');
    showToast(`Điểm danh +${reward.coins} Xu, +${reward.gems} Ngọc!`);
  };

  const handleClaimQuest = async (questId: string) => {
    if (serverStatus === 'online') {
      try {
        const res = await apiClient.claimQuest(serverUrl, profile.id, questId);
        saveWalletLocal(res.wallet);
        sfx.flip();
        showToast('Đã nhận thưởng nhiệm vụ!');
        return;
      } catch {
        // fallback
      }
    }
    const target = wallet.quests.find((q) => q.id === questId);
    if (!target || target.claimed || target.progress < target.target) return;
    const next: WalletState = {
      ...wallet,
      coins: wallet.coins + target.rewardCoins,
      gems: wallet.gems + target.rewardGems,
      quests: wallet.quests.map((q) => (q.id === questId ? { ...q, claimed: true } : q)),
    };
    saveWalletLocal(next);
    sfx.flip();
    showToast(`+${target.rewardCoins} Xu, +${target.rewardGems} Ngọc!`);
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
    const next: WalletState = {
      ...wallet,
      coins: wallet.coins - CHEST_COST_COINS + reward.coinsDelta,
      gems: wallet.gems + reward.gemsDelta,
      owned: Array.from(new Set(nextOwned)),
    };
    saveWalletLocal(next);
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
        showToast(`Đã sở hữu & trang bị ${item.name}!`);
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
    const next: WalletState = {
      ...wallet,
      coins: item.currency === 'coins' ? wallet.coins - item.price : wallet.coins,
      gems: item.currency === 'gems' ? wallet.gems - item.price : wallet.gems,
      owned: [...wallet.owned, item.id],
      equipped: { ...wallet.equipped, [item.slot]: item.id },
    };
    saveWalletLocal(next);
    sfx.flip();
    showToast(`Đã mua & trang bị ${item.name}!`);
  };

  const handleEquipItem = async (slot: CosmeticSlot, itemId: string) => {
    if (!wallet.owned.includes(itemId)) return;
    if (serverStatus === 'online') {
      try {
        const res = await apiClient.equipItem(serverUrl, profile.id, slot, itemId);
        saveWalletLocal(res.wallet);
        showToast('Đã thay trang bị mới!');
        return;
      } catch {
        // fallback
      }
    }
    saveWalletLocal({
      ...wallet,
      equipped: { ...wallet.equipped, [slot]: itemId },
    });
    showToast('Đã thay trang bị mới!');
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

  const sideSeat = (s: Side) => {
    if (playMode === 'online' && onlineRoom) {
      const seat = s === 'red' ? onlineRoom.red : onlineRoom.black;
      return {
        name: seat?.name ?? 'Đang chờ kỳ thủ…',
        elo: seat?.elo ?? 1200,
        color: seat?.avatarColor ?? (s === 'red' ? '#b33724' : '#37332e'),
        clock: onlineRoom.timeControl === 'unlimited' ? null : s === 'red' ? redClockMs : blackClockMs,
        frame: seat?.playerId === profile.id ? wallet.equipped.avatarFrame : ('none' as const),
      };
    }
    if (playMode === 'bot') {
      const isHuman = s === humanSide;
      return {
        name: isHuman ? profile.name : `AI ${BOT_LEVEL_LABELS[botLevel]}`,
        elo: isHuman ? profile.elo : botLevel === 'master' ? 1850 : botLevel === 'hard' ? 1600 : 1320,
        color: isHuman ? profile.avatarColor : '#37332e',
        clock: null,
        frame: isHuman ? wallet.equipped.avatarFrame : ('none' as const),
      };
    }
    return {
      name: s === 'red' ? 'Bên Đỏ' : 'Bên Đen',
      elo: 1200,
      color: s === 'red' ? '#b33724' : '#37332e',
      clock: null,
      frame: 'none' as const,
    };
  };

  const topInfo = sideSeat(topSide);
  const bottomInfo = sideSeat(bottomSide);

  const modeLabel =
    playMode === 'online'
      ? `Online · #${onlineRoom?.code ?? '---'}`
      : playMode === 'puzzle'
        ? `Cờ thế: ${activePuzzle.title}`
        : playMode === 'hotseat'
          ? '2 Người cùng máy'
          : `Đấu Bot (${BOT_LEVEL_LABELS[botLevel]})`;

  const navItems: Array<{ id: NavTab; icon: string; label: string }> = [
    { id: 'play', icon: '♟️', label: 'Đấu' },
    { id: 'compete', icon: '🏆', label: 'Thi đấu' },
    { id: 'lobby', icon: '🌐', label: 'Sảnh' },
    { id: 'vault', icon: '🎁', label: 'Kho quà' },
    { id: 'profile', icon: '👤', label: 'Hồ sơ' },
  ];

  const handleShare = async () => {
    const text =
      playMode === 'online' && onlineRoom
        ? `Mời vào bàn Cờ Úp Việt phòng #${onlineRoom.code} trên ${serverUrl}`
        : `Ván Cờ Úp Việt (${liveGame.log.length} nước) — ${exportMatchJson(liveGame).slice(0, 120)}`;
    await nativeShare('Cờ Úp Việt Studio', text);
    showToast('Đã sao chép / chia sẻ liên kết ván cờ!');
  };

  return (
    <div className={`studio-shell${navTab === 'play' ? ' in-play-mobile' : ''}`}>
      {/* Desktop Left Sidebar */}
      <aside className="studio-rail">
        <div className="rail-brand">
          <div className="rail-crest">將</div>
          <div>
            <div className="rail-title">Cờ Úp Việt</div>
            <div className="rail-sub">Studio v2.0 · Chuẩn Việt Nam</div>
          </div>
        </div>

        <nav className="rail-nav" aria-label="Điều hướng chính">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`rail-btn${navTab === item.id ? ' active' : ''}`}
              onClick={() => setNavTab(item.id)}
            >
              <span>{item.icon}</span>
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="rail-foot">
          <div className="rail-wallet">
            <span className="currency-chip">🪙 {wallet.coins}</span>
            <span className="currency-chip">💎 {wallet.gems}</span>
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
              size={36}
            />
            <div className="rail-profile-meta">
              <span className="rail-profile-name">{profile.name}</span>
              <RankBadge elo={profile.elo} compact />
            </div>
          </div>

          <div className={`server-pill ${serverStatus}`}>
            <span className="dot" />
            <span>
              {serverStatus === 'online'
                ? 'Cloudflare Online'
                : serverStatus === 'offline'
                  ? 'Chế độ Offline'
                  : 'Đang kết nối…'}
            </span>
          </div>
        </div>
      </aside>

      {/* Mobile Compact Topbar */}
      <header className="mobile-topbar">
        <div className="mobile-brand">
          <span className="rail-crest">將</span>
          <span>Cờ Úp Việt</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span className="currency-chip">🪙 {wallet.coins}</span>
          <span className="currency-chip">💎 {wallet.gems}</span>
          <span className={`server-pill ${serverStatus}`} title="Trạng thái máy chủ Cloudflare">
            <span className="dot" />
          </span>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="studio-main">
        {navTab === 'play' && (
          <div className="play-workspace">
            <section className="board-column">
              {/* Top Mode & 2D/3D Bar */}
              <div className="play-head-bar">
                <button
                  type="button"
                  className="mode-chip-btn"
                  onClick={() => setSetupOpen(true)}
                >
                  <span>⚙️</span>
                  <span>{modeLabel}</span>
                </button>
                <div className="head-toggles">
                  <button
                    type="button"
                    className={`pill-toggle${boardView === '3d' ? ' active' : ''}`}
                    onClick={() => setBoardView((v) => (v === '2d' ? '3d' : '2d'))}
                  >
                    {boardView === '3d' ? '3D' : '2D'}
                  </button>
                  <button
                    type="button"
                    className="pill-toggle"
                    onClick={() => setFlipped((f) => !f)}
                    title="Xoay bàn cờ"
                  >
                    ⇅
                  </button>
                  <button
                    type="button"
                    className="pill-toggle"
                    onClick={() => setMobileSheetOpen(true)}
                  >
                    📜
                  </button>
                </div>
              </div>

              {/* Opponent Strip */}
              <div
                className={`player-strip${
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
                      {inCheck(topSide, displayedGame.pieces)
                        ? 'Đang bị chiếu!'
                        : botThinking && topSide !== humanSide && playMode === 'bot'
                          ? 'Đang tính nước…'
                          : displayedGame.turn === topSide && !displayedGame.over
                            ? 'Đến lượt'
                            : 'Chờ lượt'}
                    </span>
                  </div>
                </div>
                <div className="ps-right">
                  {topInfo.clock !== null && (
                    <span className={`clock-box${topInfo.clock < 30000 ? ' low' : ''}`}>
                      {formatClock(topInfo.clock)}
                    </span>
                  )}
                  <span className={`turn-dot ${topSide}`} />
                </div>
              </div>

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
                onConfirmDrawWarn={() => {
                  if (!pendingDrawMove) return;
                  const mv = pendingDrawMove;
                  setPendingDrawMove(null);
                  executeMove(mv.fromR, mv.fromC, mv.toR, mv.toC);
                }}
                onCancelDrawWarn={() => setPendingDrawMove(null)}
                onSquareTap={handleSquareTap}
                onNewOrRematch={() => {
                  if (playMode === 'online') {
                    roomWsRef.current?.send(JSON.stringify({ type: 'rematch' }));
                  } else if (playMode === 'puzzle') {
                    startPuzzle(activePuzzle);
                  } else {
                    startNewLocalGame(playMode);
                  }
                }}
                winActionLabel={
                  playMode === 'online'
                    ? 'Đấu lại'
                    : playMode === 'puzzle'
                      ? 'Giải lại'
                      : 'Ván mới'
                }
              />

              {/* Player Strip */}
              <div
                className={`player-strip${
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
                      {sideName(bottomSide)} · Đã đi {displayedGame.log.length} nước
                      {puzzleBanner ? ` · ${puzzleBanner}` : ''}
                    </span>
                  </div>
                </div>
                <div className="ps-right">
                  {bottomInfo.clock !== null && (
                    <span className={`clock-box${bottomInfo.clock < 30000 ? ' low' : ''}`}>
                      {formatClock(bottomInfo.clock)}
                    </span>
                  )}
                  <span className={`turn-dot ${bottomSide}`} />
                </div>
              </div>

              {/* Replay Scrubber */}
              <ReplayBar
                totalPlies={liveGame.log.length}
                viewPly={viewPly}
                onChangePly={setViewPly}
              />

              {/* Action Toolbar */}
              <div className="play-actions-row">
                <div className="play-actions-left">
                  {playMode !== 'online' ? (
                    <>
                      <button
                        type="button"
                        className="btn primary"
                        onClick={() => startNewLocalGame(playMode === 'puzzle' ? 'bot' : playMode)}
                      >
                        Ván mới
                      </button>
                      <button
                        type="button"
                        className="btn"
                        disabled={undoStack.length === 0 || botThinking}
                        onClick={() => {
                          const steps =
                            playMode === 'bot' ? Math.min(2, undoStack.length) : 1;
                          const prev = undoStack[undoStack.length - steps];
                          setUndoStack((s) => s.slice(0, s.length - steps));
                          setLocalGame(prev);
                          setSelectedId(null);
                          setLegalMoves([]);
                          setViewPly(null);
                        }}
                      >
                        Đi lại
                      </button>
                      <button type="button" className="btn" onClick={() => void handleHint()}>
                        Gợi ý
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="btn"
                        disabled={!onlineRoom || onlineRoom.status !== 'playing'}
                        onClick={() =>
                          roomWsRef.current?.send(JSON.stringify({ type: 'offer_draw' }))
                        }
                      >
                        Cầu hòa
                      </button>
                      <button
                        type="button"
                        className="btn"
                        disabled={!onlineRoom || onlineRoom.status !== 'playing'}
                        onClick={() =>
                          roomWsRef.current?.send(JSON.stringify({ type: 'resign' }))
                        }
                      >
                        Nhận thua
                      </button>
                      <button type="button" className="btn" onClick={leaveOnlineRoom}>
                        Rời phòng
                      </button>
                    </>
                  )}
                </div>

                <div className="play-actions-right">
                  {onlineRoom?.drawOfferBy && onlineRoom.drawOfferBy !== onlineRoom.yourSeat && (
                    <button
                      type="button"
                      className="btn primary"
                      onClick={() =>
                        roomWsRef.current?.send(
                          JSON.stringify({ type: 'respond_draw', accept: true }),
                        )
                      }
                    >
                      Chấp nhận hòa
                    </button>
                  )}
                  <button type="button" className="btn" onClick={() => void handleShare()}>
                    Chia sẻ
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
                  Quân lật & Đã ăn
                </button>
                <button
                  type="button"
                  className={`seg-btn${inspectorTab === 'log' ? ' active' : ''}`}
                  onClick={() => setInspectorTab('log')}
                >
                  Biên bản ({liveGame.log.length})
                </button>
              </div>

              {inspectorTab === 'pieces' ? (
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
              ) : (
                <section className="card">
                  <div className="section-head">
                    <h3>Biên bản nước đi</h3>
                    {isReplaying && (
                      <button
                        type="button"
                        className="btn slim"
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
                          <span>
                            #{m.ply} · {m.side === 'red' ? 'Đỏ' : 'Đen'}
                          </span>
                          <strong>{m.text}</strong>
                        </div>
                      ))
                    )}
                  </div>

                  {playMode === 'online' && onlineRoom && (
                    <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--line)' }}>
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
                      <div className="btn-row">
                        <input
                          className="input-box"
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
                    </div>
                  )}
                </section>
              )}
            </aside>
          </div>
        )}

        {navTab === 'compete' && (
          <TournamentView
            profile={profile}
            tournaments={tournaments}
            leaderboard={leaderboard}
            recentMatches={recentMatches}
            solvedPuzzles={solvedPuzzles}
            onRefresh={() => void refreshCompeteData()}
            onJoinTournament={(id) => void handleJoinTournament(id)}
            onPlayTournament={(id) => void handlePlayTournament(id)}
            onStartPuzzle={startPuzzle}
          />
        )}

        {navTab === 'lobby' && (
          <div className="page-section stack-gap">
            <div className="grid-2">
              <section className="card controls">
                <h2>Ghép trận & Tạo phòng</h2>
                <p className="hint-note">
                  Chơi cờ úp thời gian thực qua WebSocket Durable Objects trên Cloudflare.
                </p>

                <label className="hint-note">
                  Đồng hồ:
                  <select
                    className="input-box"
                    style={{ marginTop: 4 }}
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

                <label className="hint-note">
                  Luật lật quân:
                  <select
                    className="input-box"
                    style={{ marginTop: 4 }}
                    value={revealMode}
                    onChange={(e) => setRevealMode(e.target.value as RevealMode)}
                  >
                    <option value="flip">Lật ngay khi đi</option>
                    <option value="capturer">Chỉ người ăn biết quân úp</option>
                    <option value="hide">Úp kín suốt ván</option>
                  </select>
                </label>

                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={roomPublic}
                    onChange={(e) => setRoomPublic(e.target.checked)}
                  />
                  Hiện phòng công khai ngoài sảnh
                </label>

                <div className="btn-row" style={{ marginTop: 6 }}>
                  <button
                    type="button"
                    className="btn primary"
                    disabled={matchmakeState === 'searching'}
                    onClick={() => void handleQuickMatchmake()}
                  >
                    {matchmakeState === 'searching' ? 'Đang tìm đối thủ…' : '⚡ Tự ghép nhanh'}
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => void handleCreateRoom()}
                  >
                    + Tạo phòng mới
                  </button>
                </div>

                <div className="btn-row" style={{ marginTop: 6 }}>
                  <input
                    className="input-box"
                    style={{ flex: 1 }}
                    value={joinCode}
                    placeholder="Nhập mã phòng (VD: CUP888)…"
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  />
                  <button
                    type="button"
                    className="btn primary"
                    onClick={() => connectToRoom(joinCode)}
                  >
                    Vào
                  </button>
                </div>
              </section>

              <section className="card">
                <div className="section-head">
                  <h2>Phòng đang mở ({publicRooms.length})</h2>
                  <button
                    type="button"
                    className="btn slim"
                    onClick={() => void refreshLobbyRooms()}
                  >
                    Làm mới
                  </button>
                </div>
                {publicRooms.length === 0 ? (
                  <p className="hint-note">
                    Chưa có phòng chờ — hãy bấm "Tạo phòng mới" hoặc "Tự ghép nhanh".
                  </p>
                ) : (
                  <div className="room-list">
                    {publicRooms.map((r) => (
                      <div key={r.code} className="room-item">
                        <div>
                          <strong>#{r.code}</strong> · {r.hostName} ({r.hostElo})
                          <div className="hint-note">
                            {TIME_CONTROLS[r.timeControl]?.label ?? r.timeControl} ·{' '}
                            {r.status === 'waiting' ? 'Đang chờ' : 'Đang đấu'} · {r.playersCount}/2
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn primary slim"
                          onClick={() =>
                            connectToRoom(r.code, r.playersCount >= 2 ? 'spectator' : 'auto')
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
          />
        )}

        {navTab === 'profile' && (
          <ProfileView
            profile={profile}
            wallet={wallet}
            serverUrl={serverUrl}
            serverStatus={serverStatus}
            boardView={boardView}
            colorMode={colorMode}
            showViSub={showViSub}
            showEvalBar={showEvalBar}
            muted={muted}
            onChangeName={(name) => {
              const next = { ...profile, name };
              setProfile(next);
              localStorage.setItem(PROFILE_KEY, JSON.stringify(next));
              void syncWithBackend(serverUrl, next);
              showToast('Đã cập nhật tên kỳ thủ!');
            }}
            onSaveServerUrl={(url) => {
              const nextUrl = setSavedServerUrl(url);
              setServerUrl(nextUrl);
              showToast(`Đã chuyển máy chủ tới ${nextUrl}`);
            }}
            onChangeBoardView={setBoardView}
            onChangeColorMode={setColorMode}
            onToggleViSub={setShowViSub}
            onToggleEvalBar={setShowEvalBar}
            onToggleMuted={setMuted}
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
            onClick={() => setNavTab(item.id)}
          >
            <span className="mb-ico">{item.icon}</span>
            <span>{item.label}</span>
          </button>
        ))}
      </nav>

      {/* Setup / Mode Switch Modal */}
      {setupOpen && (
        <div className="modal-backdrop" onClick={() => setSetupOpen(false)}>
          <div className="modal-card controls" onClick={(e) => e.stopPropagation()}>
            <div className="section-head">
              <h3>Thiết lập bàn đấu</h3>
              <button type="button" className="btn slim" onClick={() => setSetupOpen(false)}>
                Đóng
              </button>
            </div>

            <div className="seg-bar">
              <button
                type="button"
                className={`seg-btn${playMode === 'bot' ? ' active' : ''}`}
                onClick={() => setPlayMode('bot')}
              >
                🤖 Đấu Bot
              </button>
              <button
                type="button"
                className={`seg-btn${playMode === 'hotseat' ? ' active' : ''}`}
                onClick={() => setPlayMode('hotseat')}
              >
                🤝 2 Người
              </button>
            </div>

            {playMode === 'bot' && (
              <>
                <label className="hint-note">
                  Độ khó AI:
                  <select
                    className="input-box"
                    style={{ marginTop: 4 }}
                    value={botLevel}
                    onChange={(e) => setBotLevel(e.target.value as BotLevel)}
                  >
                    <option value="easy">Dễ (Tập sự)</option>
                    <option value="medium">Vừa (Chuẩn)</option>
                    <option value="hard">Khó (Cao thủ)</option>
                    <option value="master">Đại sư</option>
                  </select>
                </label>

                <label className="hint-note">
                  Cầm quân:
                  <select
                    className="input-box"
                    style={{ marginTop: 4 }}
                    value={humanSide}
                    onChange={(e) => setHumanSide(e.target.value as Side)}
                  >
                    <option value="red">Đỏ (Đi trước)</option>
                    <option value="black">Đen (Đi sau)</option>
                  </select>
                </label>
              </>
            )}

            <label className="hint-note">
              Chế độ lật quân:
              <select
                className="input-box"
                style={{ marginTop: 4 }}
                value={revealMode}
                onChange={(e) => setRevealMode(e.target.value as RevealMode)}
              >
                <option value="flip">Lật ngay khi rời vị trí úp</option>
                <option value="capturer">Chỉ người ăn biết quân úp đã bắt</option>
                <option value="hide">Ẩn kín quân úp bị ăn</option>
              </select>
            </label>

            <button
              type="button"
              className="btn primary"
              onClick={() => {
                startNewLocalGame(playMode === 'hotseat' ? 'hotseat' : 'bot', revealMode, humanSide);
                setSetupOpen(false);
              }}
            >
              Áp dụng & Bắt đầu ván mới
            </button>
          </div>
        </div>
      )}

      {/* Mobile Inspector Modal (Biên bản / Quân / Luật) */}
      {mobileSheetOpen && (
        <div className="modal-backdrop" onClick={() => setMobileSheetOpen(false)}>
          <div className="modal-card stack-gap" onClick={(e) => e.stopPropagation()}>
            <div className="section-head">
              <h3>Chi tiết ván cờ</h3>
              <button
                type="button"
                className="btn slim"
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
            <section className="card">
              <h3>Biên bản ({liveGame.log.length} nước)</h3>
              <div className="log-list" style={{ marginTop: 8 }}>
                {liveGame.log.map((m) => (
                  <div
                    key={m.ply}
                    className={`log-row${viewPly === m.ply ? ' active' : ''}`}
                    onClick={() => {
                      setViewPly(m.ply);
                      setMobileSheetOpen(false);
                    }}
                  >
                    <span>#{m.ply}</span>
                    <strong>{m.text}</strong>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
};

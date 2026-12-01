import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BOT_LEVEL_LABELS,
  CO_UP_PUZZLES,
  NO_CAP_LIMIT,
  TIME_CONTROLS,
  allLegalMoves,
  applyMove,
  createInitialGameState,
  exportMatchJson,
  inCheck,
  legalMovesForPiece,
  otherSide,
  previewMoveOutcomeWarning,
  sideName,
  toJieqiFen,
  type BotLevel,
  type ChatMessage,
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
} from '@co-up/game-core';
import { Board } from './components/Board.js';
import { SidePanel } from './components/SidePanel.js';
import { computeBotMoveAsync } from './ai/aiClient.js';
import { sfx } from './audio/sfx.js';
import { detectNativePlatform, nativeShare, triggerHaptic } from './native/bridge.js';
import { apiClient, getDefaultServerUrl, setSavedServerUrl, toWsUrl } from './net/apiClient.js';

type NavTab = 'play' | 'lobby' | 'leaderboard' | 'puzzles';
type PlayMode = 'bot' | 'hotseat' | 'online' | 'puzzle';
type ThemeId = 'classic' | 'zen' | 'lacquer';
type ColorMode = 'auto' | 'light' | 'dark';

const PROFILE_KEY = 'coup_profile_v1';
const PREFS_KEY = 'coup_prefs_v1';
const PUZZLE_DONE_KEY = 'coup_puzzles_done_v1';

const AVATAR_COLORS = ['#b33724', '#2e6b4e', '#37332e', '#9a681c', '#3c4f76', '#7b3e68'];
const QUICK_CHATS = ['Chào kỳ thủ!', 'Nước hay quá!', 'Suy nghĩ chút nhé…', 'Ván nữa không?', 'Cảm ơn đã chỉ giáo!'];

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

function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const App: React.FC = () => {
  const [navTab, setNavTab] = useState<NavTab>('play');
  const [playMode, setPlayMode] = useState<PlayMode>('bot');
  const [botLevel, setBotLevel] = useState<BotLevel>('medium');
  const [revealMode, setRevealMode] = useState<RevealMode>('flip');
  const [humanSide, setHumanSide] = useState<Side>('red');
  const [flipped, setFlipped] = useState(false);

  // Local game state + undo history
  const [localGame, setLocalGame] = useState<GameState>(() => createInitialGameState('flip'));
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
    warnText: string;
  } | null>(null);

  // Puzzles
  const [activePuzzle, setActivePuzzle] = useState<PuzzleDef>(CO_UP_PUZZLES[0]);
  const [solvedPuzzles, setSolvedPuzzles] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(PUZZLE_DONE_KEY) || '[]') as string[];
    } catch {
      return [];
    }
  });
  const [puzzleBanner, setPuzzleBanner] = useState<string | null>(null);

  // Preferences & UI
  const [theme, setTheme] = useState<ThemeId>(() => {
    try {
      const p = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') as { theme?: ThemeId };
      return p.theme || 'classic';
    } catch {
      return 'classic';
    }
  });
  const [colorMode, setColorMode] = useState<ColorMode>(() => {
    try {
      const p = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') as { colorMode?: ColorMode };
      return p.colorMode || 'auto';
    } catch {
      return 'auto';
    }
  });
  const [showViSub, setShowViSub] = useState(false);
  const [muted, setMuted] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Profile & Server
  const [profile, setProfile] = useState<PlayerProfile>(loadOrCreateProfile);
  const [serverUrl, setServerUrl] = useState<string>(getDefaultServerUrl);
  const [serverDraft, setServerDraft] = useState<string>(getDefaultServerUrl);
  const [serverStatus, setServerStatus] = useState<'unknown' | 'online' | 'offline'>('unknown');

  // Lobby & Online room state
  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [lobbyTimeControl, setLobbyTimeControl] = useState<TimeControlId>('rapid10');
  const [lobbyRevealMode, setLobbyRevealMode] = useState<RevealMode>('flip');
  const [lobbyPublic, setLobbyPublic] = useState(true);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [matchmaking, setMatchmaking] = useState(false);

  const [onlineRoom, setOnlineRoom] = useState<RoomSnapshotPayload | null>(null);
  const [chatInput, setChatInput] = useState('');
  const [clockNow, setClockNow] = useState(() => Date.now());
  const roomWsRef = useRef<WebSocket | null>(null);
  const lobbyWsRef = useRef<WebSocket | null>(null);

  // Leaderboard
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

  const platform = useMemo(() => detectNativePlatform(), []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  // Apply theme & color mode on <html>
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    if (colorMode === 'auto') {
      document.documentElement.removeAttribute('data-color-mode');
    } else {
      document.documentElement.setAttribute('data-color-mode', colorMode);
    }
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({ theme, colorMode }));
    } catch {
      // ignore
    }
  }, [theme, colorMode]);

  useEffect(() => {
    sfx.muted = muted;
  }, [muted]);

  // Check backend health & sync profile
  const syncProfileWithBackend = useCallback(
    async (baseUrl: string, prof: PlayerProfile) => {
      try {
        await apiClient.health(baseUrl);
        setServerStatus('online');
        const res = await apiClient.upsertProfile(baseUrl, {
          id: prof.id,
          name: prof.name,
          avatarColor: prof.avatarColor,
        });
        setProfile(res.profile);
        localStorage.setItem(PROFILE_KEY, JSON.stringify(res.profile));
      } catch {
        setServerStatus('offline');
      }
    },
    [],
  );

  useEffect(() => {
    void syncProfileWithBackend(serverUrl, profile);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverUrl]);

  // Live clock tick when in playing online game
  useEffect(() => {
    if (!onlineRoom || onlineRoom.status !== 'playing' || onlineRoom.game.over) return;
    const iv = setInterval(() => setClockNow(Date.now()), 250);
    return () => clearInterval(iv);
  }, [onlineRoom]);

  // Active game for Board rendering
  const activeGame: GameState =
    playMode === 'online' && onlineRoom ? onlineRoom.game : localGame;
  const activeViewer =
    playMode === 'online' && onlineRoom ? onlineRoom.yourSeat : 'red';

  const startNewLocalGame = useCallback(
    (nextMode: PlayMode = playMode, nextReveal: RevealMode = revealMode, nextSide: Side = humanSide) => {
      setPlayMode(nextMode);
      setLocalGame(createInitialGameState(nextReveal));
      setUndoStack([]);
      setSelectedId(null);
      setLegalMoves([]);
      setHintMove(null);
      setPendingDrawMove(null);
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
        }
      } else if (cmd === 'flipBoard') {
        setFlipped((f) => !f);
      } else if (cmd === 'openLobby') {
        setNavTab('lobby');
      }
    };
    window.__coUpBack = () => {
      if (settingsOpen) {
        setSettingsOpen(false);
        return true;
      }
      if (navTab !== 'play') {
        setNavTab('play');
        return true;
      }
      return false;
    };
  }, [navTab, playMode, undoStack, botThinking, settingsOpen, startNewLocalGame]);

  // Bot turn runner
  useEffect(() => {
    if (playMode !== 'bot' || localGame.over || localGame.turn === humanSide) return;
    let cancelled = false;
    setBotThinking(true);
    const timer = setTimeout(async () => {
      try {
        let pick = await computeBotMoveAsync(localGame, botLevel);
        if (cancelled) return;
        if (!pick) {
          const fallback = allLegalMoves(localGame.turn, localGame.pieces);
          if (fallback.length > 0) {
            pick = {
              fromR: fallback[0].piece.row,
              fromC: fallback[0].piece.col,
              toR: fallback[0].move.r,
              toC: fallback[0].move.c,
              score: 0,
              depthReached: 0,
              nodes: 0,
            };
          }
        }
        setBotThinking(false);
        if (!pick || cancelled) return;
        const res = applyMove(localGame, pick.fromR, pick.fromC, pick.toR, pick.toC);
        if (res.ok) {
          setUndoStack((prev) => [...prev, localGame]);
          setLocalGame(res.state);
          if (res.state.over) {
            sfx.win();
            triggerHaptic('success');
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
          }
        }
      } catch {
        setBotThinking(false);
      }
    }, 320);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [playMode, localGame, humanSide, botLevel]);

  // Connect to Lobby WebSocket when in Lobby tab
  useEffect(() => {
    if (navTab !== 'lobby') {
      lobbyWsRef.current?.close();
      lobbyWsRef.current = null;
      return;
    }

    let closed = false;
    const load = async () => {
      try {
        const res = await apiClient.listRooms(serverUrl);
        if (!closed) setPublicRooms(res.rooms);
      } catch {
        // ignore
      }
    };
    void load();

    try {
      const ws = new WebSocket(toWsUrl(serverUrl, '/ws/lobby'));
      lobbyWsRef.current = ws;
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as {
            type: string;
            rooms?: PublicRoomSummary[];
            roomCode?: string;
            targetPlayerIds?: string[];
          };
          if (msg.type === 'lobby_rooms' && msg.rooms) {
            setPublicRooms(msg.rooms);
          } else if (
            msg.type === 'match_found' &&
            msg.roomCode &&
            msg.targetPlayerIds?.includes(profile.id)
          ) {
            setMatchmaking(false);
            connectToRoom(msg.roomCode, 'auto');
          }
        } catch {
          // ignore
        }
      };
    } catch {
      // ignore
    }

    return () => {
      closed = true;
      lobbyWsRef.current?.close();
      lobbyWsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navTab, serverUrl, profile.id]);

  // Fetch leaderboard when opening leaderboard tab
  useEffect(() => {
    if (navTab !== 'leaderboard') return;
    void (async () => {
      try {
        const [lb, mt] = await Promise.all([
          apiClient.getLeaderboard(serverUrl),
          apiClient.getMatches(serverUrl),
        ]);
        setLeaderboard(lb.entries);
        setRecentMatches(mt.matches);
      } catch {
        showToast('Không kết nối được máy chủ Cloudflare để tải bảng xếp hạng.');
      }
    })();
  }, [navTab, serverUrl, showToast]);

  const connectToRoom = useCallback(
    (code: string, preferSide: 'auto' | 'spectator' = 'auto') => {
      const cleanCode = code.trim().toUpperCase();
      if (!/^[A-Z0-9]{4,10}$/.test(cleanCode)) {
        showToast('Mã phòng phải gồm 4-10 ký tự chữ/số.');
        return;
      }

      roomWsRef.current?.close();
      setSelectedId(null);
      setLegalMoves([]);
      setHintMove(null);
      setPendingDrawMove(null);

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
            setOnlineRoom((prev) => {
              const prevLen = prev?.game.log.length ?? 0;
              const nextLen = msg.payload.game.log.length;
              if (nextLen > prevLen) {
                const lastRec = msg.payload.game.log[nextLen - 1];
                if (msg.payload.game.over) {
                  sfx.win();
                  triggerHaptic('success');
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
    [serverUrl, profile, showToast],
  );

  const leaveOnlineRoom = () => {
    roomWsRef.current?.close();
    roomWsRef.current = null;
    setOnlineRoom(null);
    startNewLocalGame('bot');
  };

  const executeMove = useCallback(
    (fromR: number, fromC: number, toR: number, toC: number) => {
      setHintMove(null);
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
          setPuzzleBanner('Chính xác! Bạn đã giải thành công thế cờ này.');
          if (!solvedPuzzles.includes(activePuzzle.id)) {
            const next = [...solvedPuzzles, activePuzzle.id];
            setSolvedPuzzles(next);
            try {
              localStorage.setItem(PUZZLE_DONE_KEY, JSON.stringify(next));
            } catch {
              // ignore
            }
          }
        } else {
          setPuzzleBanner('Chưa đúng nước giải tốt nhất — hãy thử Bấm "Đi lại" để tìm đòn chuẩn.');
        }
      }
    },
    [playMode, localGame, activePuzzle, solvedPuzzles, showToast],
  );

  const handleSquareTap = (r: number, c: number) => {
    if (activeGame.over) return;
    if (playMode === 'bot' && (botThinking || activeGame.turn !== humanSide)) return;
    if (playMode === 'online') {
      if (!onlineRoom || onlineRoom.status !== 'playing') return;
      if (onlineRoom.yourSeat !== activeGame.turn) return;
    }

    const tapped = activeGame.pieces.find((p) => !p.captured && p.row === r && p.col === c) ?? null;

    if (selectedId !== null) {
      const sel = activeGame.pieces.find((p) => p.id === selectedId);
      const chosen = legalMoves.find((m) => m.r === r && m.c === c);
      if (sel && chosen) {
        const warn = previewMoveOutcomeWarning(activeGame, sel.id, chosen);
        if (warn) {
          setPendingDrawMove({
            fromR: sel.row,
            fromC: sel.col,
            toR: r,
            toC: c,
            warnText: warn,
          });
          return;
        }
        executeMove(sel.row, sel.col, r, c);
        return;
      }
      if (tapped && tapped.side === activeGame.turn) {
        setSelectedId(tapped.id);
        setLegalMoves(legalMovesForPiece(tapped, activeGame.pieces));
        return;
      }
      setSelectedId(null);
      setLegalMoves([]);
      return;
    }

    if (tapped && tapped.side === activeGame.turn) {
      setSelectedId(tapped.id);
      setLegalMoves(legalMovesForPiece(tapped, activeGame.pieces));
    }
  };

  const handleHint = async () => {
    if (activeGame.over || botThinking || playMode === 'online') return;
    if (playMode === 'puzzle') {
      showToast(`Gợi ý: ${activePuzzle.hint}`);
      return;
    }
    setBotThinking(true);
    const best = await computeBotMoveAsync(localGame, 'hard');
    setBotThinking(false);
    if (best) {
      setHintMove({ fromR: best.fromR, fromC: best.fromC, toR: best.toR, toC: best.toC });
      showToast('Đã đánh dấu nước gợi ý màu xanh trên bàn cờ.');
    }
  };

  const handleCreateRoom = async () => {
    try {
      const res = await apiClient.createRoom(serverUrl, {
        hostName: profile.name,
        hostElo: profile.elo,
        timeControl: lobbyTimeControl,
        revealMode: lobbyRevealMode,
        isPublic: lobbyPublic,
      });
      connectToRoom(res.code, 'auto');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không tạo được phòng online.');
    }
  };

  const handleQuickMatch = async () => {
    try {
      setMatchmaking(true);
      const res = await apiClient.matchmake(serverUrl, {
        playerId: profile.id,
        name: profile.name,
        elo: profile.elo,
        avatarColor: profile.avatarColor,
        timeControl: lobbyTimeControl,
        revealMode: lobbyRevealMode,
      });
      if (res.status === 'matched') {
        setMatchmaking(false);
        connectToRoom(res.roomCode, 'auto');
      } else {
        showToast('Đang tìm đối thủ ngang sức trên Cloudflare…');
      }
    } catch (err) {
      setMatchmaking(false);
      showToast(err instanceof Error ? err.message : 'Không kết nối được ghép nhanh.');
    }
  };

  const handleSendChat = (text: string) => {
    const clean = text.trim();
    if (!clean || !roomWsRef.current) return;
    roomWsRef.current.send(JSON.stringify({ type: 'chat', text: clean }));
    setChatInput('');
  };

  // Live online clocks
  const { redLiveMs, blackLiveMs } = useMemo(() => {
    if (!onlineRoom) return { redLiveMs: 0, blackLiveMs: 0 };
    if (
      onlineRoom.status !== 'playing' ||
      onlineRoom.game.over ||
      onlineRoom.timeControl === 'unlimited'
    ) {
      return { redLiveMs: onlineRoom.redTimeMs, blackLiveMs: onlineRoom.blackTimeMs };
    }
    const elapsed = Math.max(0, clockNow - onlineRoom.lastTickAt);
    return {
      redLiveMs:
        onlineRoom.game.turn === 'red'
          ? Math.max(0, onlineRoom.redTimeMs - elapsed)
          : onlineRoom.redTimeMs,
      blackLiveMs:
        onlineRoom.game.turn === 'black'
          ? Math.max(0, onlineRoom.blackTimeMs - elapsed)
          : onlineRoom.blackTimeMs,
    };
  }, [onlineRoom, clockNow]);

  const topSeatSide: Side = flipped ? 'red' : 'black';
  const bottomSeatSide: Side = flipped ? 'black' : 'red';
  const topSeat = onlineRoom ? onlineRoom[topSeatSide] : null;
  const bottomSeat = onlineRoom ? onlineRoom[bottomSeatSide] : null;
  const topClockMs = topSeatSide === 'red' ? redLiveMs : blackLiveMs;
  const bottomClockMs = bottomSeatSide === 'red' ? redLiveMs : blackLiveMs;

  const isChecked = !activeGame.over && inCheck(activeGame.turn, activeGame.pieces);
  const lastLog = activeGame.log.length ? activeGame.log[activeGame.log.length - 1] : null;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-seal">帥</div>
          <div className="brand-text">
            <h1>Cờ Úp Việt</h1>
            <span>
              {platform === 'apple'
                ? 'Phiên bản Apple Native'
                : platform === 'android'
                  ? 'Phiên bản Android Native'
                  : 'Web & Đa Nền Tảng'}{' '}
              · {serverStatus === 'online' ? 'Cloudflare Online' : 'Chế độ Offline'}
            </span>
          </div>
        </div>

        <nav className="nav-tabs" aria-label="Điều hướng chính">
          <button
            type="button"
            className={`nav-tab${navTab === 'play' ? ' active' : ''}`}
            onClick={() => setNavTab('play')}
          >
            Bàn Cờ
          </button>
          <button
            type="button"
            className={`nav-tab${navTab === 'lobby' ? ' active' : ''}`}
            onClick={() => setNavTab('lobby')}
          >
            Sảnh Online
          </button>
          <button
            type="button"
            className={`nav-tab${navTab === 'leaderboard' ? ' active' : ''}`}
            onClick={() => setNavTab('leaderboard')}
          >
            Xếp Hạng
          </button>
          <button
            type="button"
            className={`nav-tab${navTab === 'puzzles' ? ' active' : ''}`}
            onClick={() => setNavTab('puzzles')}
          >
            Cờ Thế ({solvedPuzzles.length}/{CO_UP_PUZZLES.length})
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setMuted((m) => !m)}
            title={muted ? 'Bật âm thanh' : 'Tắt âm thanh'}
          >
            {muted ? '🔇' : '🔊'}
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => {
              setServerDraft(serverUrl);
              setSettingsOpen(true);
            }}
          >
            ⚙ Cài đặt
          </button>
        </nav>
      </header>

      {toast && (
        <div
          className="card"
          style={{
            marginBottom: 10,
            padding: '9px 14px',
            borderColor: 'var(--red)',
            fontWeight: 700,
          }}
        >
          {toast}
        </div>
      )}

      {navTab === 'play' && (
        <>
          <div className="status-bar">
            <span className={`turn-pill${activeGame.over ? ' over' : ''}`}>
              <span
                className={`turn-dot ${
                  activeGame.over ? activeGame.winner || 'draw' : activeGame.turn
                }`}
              />
              {activeGame.over
                ? activeGame.winner
                  ? `${sideName(activeGame.winner)} thắng!`
                  : 'Hòa!'
                : botThinking
                  ? 'Bot đang suy nghĩ...'
                  : `Lượt ${sideName(activeGame.turn)} đi${isChecked ? ' — đang bị chiếu!' : ''}`}
            </span>

            <div className="badges">
              <span className="badge">
                Chế độ:{' '}
                <b>
                  {playMode === 'online'
                    ? `Online (${onlineRoom?.code})`
                    : playMode === 'bot'
                      ? 'Chơi với Bot'
                      : playMode === 'puzzle'
                        ? activePuzzle.title
                        : '2 người tại chỗ'}
                </b>
              </span>
              {playMode === 'bot' && (
                <span className="badge">
                  Cấp độ: <b>{BOT_LEVEL_LABELS[botLevel]}</b>
                </span>
              )}
              <span className="badge">
                Ăn quân úp:{' '}
                <b>
                  {activeGame.revealMode === 'flip'
                    ? 'Lật quân ăn'
                    : activeGame.revealMode === 'capturer'
                      ? 'Chỉ người ăn thấy'
                      : 'Giấu đến hết ván'}
                </b>
              </span>
              <span className="badge">
                Chưa ăn quân: <b>{activeGame.noCapPlies}</b>/{NO_CAP_LIMIT} lượt
              </span>
            </div>
          </div>

          {playMode === 'bot' && (
            <section className="level-bar" aria-label="Chọn cấp độ bot">
              <div className="level-bar-head">
                <span className="level-bar-title">Cấp độ bot — chọn trực tiếp</span>
                <span className="level-bar-now">
                  Đang chọn: <b>{BOT_LEVEL_LABELS[botLevel]}</b>
                </span>
              </div>
              <div className="level-btns">
                {(
                  [
                    ['easy', 'Dễ', 'Tính nông, dễ thắng'],
                    ['medium', 'Trung bình', 'Tính 2 lớp nước'],
                    ['hard', 'Khó', 'Quiescence + Bảng thế'],
                    ['master', 'Đại sư', 'Tìm sâu + Suy luận úp'],
                  ] as const
                ).map(([lv, label, sub]) => (
                  <button
                    key={lv}
                    type="button"
                    className={`level-btn${botLevel === lv ? ' active' : ''}`}
                    onClick={() => setBotLevel(lv)}
                  >
                    <span>{label}</span>
                    <span className="lb-sub">{sub}</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {playMode === 'puzzle' && (
            <section className="card" style={{ marginTop: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                <div>
                  <strong>
                    {activePuzzle.title} ({activePuzzle.difficulty})
                  </strong>
                  <p className="hint-note" style={{ marginTop: 4 }}>
                    {activePuzzle.description}
                  </p>
                  {puzzleBanner && (
                    <p style={{ margin: '6px 0 0', fontWeight: 700, color: 'var(--red)' }}>
                      {puzzleBanner}
                    </p>
                  )}
                </div>
                <div className="btn-row" style={{ flex: 'none' }}>
                  <button type="button" className="btn" onClick={() => startPuzzle(activePuzzle)}>
                    Làm lại thế này
                  </button>
                  <button type="button" className="btn" onClick={() => setNavTab('puzzles')}>
                    Chọn thế khác
                  </button>
                </div>
              </div>
            </section>
          )}

          <div className="layout">
            <div className="board-col">
              {playMode === 'online' && onlineRoom && (
                <div
                  className={`seat-strip${
                    onlineRoom.status === 'playing' &&
                    !onlineRoom.game.over &&
                    onlineRoom.game.turn === topSeatSide
                      ? ' active-turn'
                      : ''
                  }`}
                >
                  <div className="seat-info">
                    <div
                      className="seat-avatar"
                      style={{ background: topSeat?.avatarColor || '#666' }}
                    >
                      {(topSeat?.name || '?').slice(0, 1).toUpperCase()}
                    </div>
                    <div>
                      <div className="seat-name">
                        {topSeat ? topSeat.name : 'Đang chờ đối thủ…'}{' '}
                        {topSeat && !topSeat.connected ? '(Mất kết nối)' : ''}
                      </div>
                      <div className="seat-meta">
                        Phe {sideName(topSeatSide)} · Elo {topSeat?.elo ?? '—'}
                      </div>
                    </div>
                  </div>
                  {onlineRoom.timeControl !== 'unlimited' && (
                    <div className={`clock-box${topClockMs < 30_000 ? ' low' : ''}`}>
                      {formatClock(topClockMs)}
                    </div>
                  )}
                </div>
              )}

              <Board
                game={activeGame}
                flipped={flipped}
                selectedId={selectedId}
                legalMoves={legalMoves}
                hintMove={hintMove}
                showViSub={showViSub}
                drawWarnText={pendingDrawMove?.warnText ?? null}
                onConfirmDrawWarn={() => {
                  if (pendingDrawMove) {
                    const { fromR, fromC, toR, toC } = pendingDrawMove;
                    setPendingDrawMove(null);
                    executeMove(fromR, fromC, toR, toC);
                  }
                }}
                onCancelDrawWarn={() => setPendingDrawMove(null)}
                onSquareTap={handleSquareTap}
                onNewOrRematch={() => {
                  if (playMode === 'online') {
                    roomWsRef.current?.send(JSON.stringify({ type: 'rematch' }));
                    showToast('Đã gửi yêu cầu tái đấu.');
                  } else if (playMode === 'puzzle') {
                    startPuzzle(activePuzzle);
                  } else {
                    startNewLocalGame();
                  }
                }}
                winActionLabel={
                  playMode === 'online'
                    ? onlineRoom?.rematchVotes[
                        onlineRoom.yourSeat === 'red' || onlineRoom.yourSeat === 'black'
                          ? onlineRoom.yourSeat
                          : 'red'
                      ]
                      ? 'Đang chờ đối thủ tái đấu…'
                      : 'Tái đấu (Đổi bên)'
                    : 'Chơi ván mới'
                }
              />

              {playMode === 'online' && onlineRoom && (
                <div
                  className={`seat-strip bottom${
                    onlineRoom.status === 'playing' &&
                    !onlineRoom.game.over &&
                    onlineRoom.game.turn === bottomSeatSide
                      ? ' active-turn'
                      : ''
                  }`}
                >
                  <div className="seat-info">
                    <div
                      className="seat-avatar"
                      style={{ background: bottomSeat?.avatarColor || '#b33724' }}
                    >
                      {(bottomSeat?.name || '?').slice(0, 1).toUpperCase()}
                    </div>
                    <div>
                      <div className="seat-name">
                        {bottomSeat ? bottomSeat.name : 'Ghế trống'}{' '}
                        {onlineRoom.yourSeat === bottomSeatSide ? '(Bạn)' : ''}
                      </div>
                      <div className="seat-meta">
                        Phe {sideName(bottomSeatSide)} · Elo {bottomSeat?.elo ?? '—'}
                      </div>
                    </div>
                  </div>
                  {onlineRoom.timeControl !== 'unlimited' && (
                    <div className={`clock-box${bottomClockMs < 30_000 ? ' low' : ''}`}>
                      {formatClock(bottomClockMs)}
                    </div>
                  )}
                </div>
              )}

              {lastLog && (
                <p className="last-move-note">
                  Nước gần nhất ({sideName(lastLog.side)}): {lastLog.text}
                </p>
              )}
              <p className="tap-tip">
                Chạm vào quân để chọn — ô xanh là ô đi được, viền đỏ là ô ăn quân.
              </p>
            </div>

            <div className="side-col">
              {playMode !== 'online' ? (
                <section className="card controls">
                  <label>
                    Chế độ chơi
                    <select
                      value={playMode}
                      onChange={(e) => {
                        const m = e.target.value as PlayMode;
                        if (m === 'online') {
                          setNavTab('lobby');
                        } else if (m === 'puzzle') {
                          startPuzzle(activePuzzle);
                        } else {
                          startNewLocalGame(m, revealMode, humanSide);
                        }
                      }}
                    >
                      <option value="bot">Chơi với Bot (AI suy luận ẩn)</option>
                      <option value="hotseat">2 người tại chỗ — Đỏ và Đen</option>
                      <option value="online">Đấu Online (Cloudflare)</option>
                      <option value="puzzle">Giải Cờ Thế Cờ Úp</option>
                    </select>
                  </label>

                  {playMode === 'bot' && (
                    <label>
                      Phe của bạn
                      <select
                        value={humanSide}
                        onChange={(e) => {
                          const s = e.target.value as Side;
                          setHumanSide(s);
                          startNewLocalGame('bot', revealMode, s);
                        }}
                      >
                        <option value="red">Cầm Đỏ (Đi trước)</option>
                        <option value="black">Cầm Đen (Bot đi trước)</option>
                      </select>
                    </label>
                  )}

                  <label>
                    Khi ăn quân úp
                    <select
                      value={revealMode}
                      onChange={(e) => {
                        const rm = e.target.value as RevealMode;
                        setRevealMode(rm);
                        startNewLocalGame(playMode, rm, humanSide);
                      }}
                    >
                      <option value="flip">Lật quân ăn — công khai cho cả hai bên</option>
                      <option value="capturer">Chỉ người ăn thấy — chuẩn giải đấu</option>
                      <option value="hide">Không lật quân ăn — giấu đến hết ván</option>
                    </select>
                  </label>

                  <div className="btn-row">
                    <button
                      type="button"
                      className="btn primary"
                      onClick={() => startNewLocalGame()}
                    >
                      Ván mới
                    </button>
                    <button
                      type="button"
                      className="btn"
                      disabled={undoStack.length === 0 || botThinking}
                      onClick={() => {
                        const steps = playMode === 'bot' ? Math.min(2, undoStack.length) : 1;
                        const prev = undoStack[undoStack.length - steps];
                        setUndoStack((s) => s.slice(0, s.length - steps));
                        setLocalGame(prev);
                        setSelectedId(null);
                        setLegalMoves([]);
                        setPuzzleBanner(null);
                      }}
                    >
                      Đi lại
                    </button>
                  </div>

                  <div className="btn-row">
                    <button
                      type="button"
                      className="btn"
                      disabled={botThinking || activeGame.over}
                      onClick={() => void handleHint()}
                    >
                      Gợi ý nước
                    </button>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => setFlipped((f) => !f)}
                    >
                      Xoay bàn cờ
                    </button>
                    <button
                      type="button"
                      className="btn"
                      onClick={async () => {
                        const fen = toJieqiFen(activeGame);
                        await nativeShare('Jieqi FEN — Cờ Úp Việt', fen);
                        showToast('Đã sao chép Jieqi FEN (chuẩn PikaJieQi/JieqiBox).');
                      }}
                    >
                      Chép FEN
                    </button>
                    <button
                      type="button"
                      className="btn"
                      onClick={async () => {
                        await nativeShare('Biên bản ván đấu Cờ Úp Việt', exportMatchJson(activeGame));
                        showToast('Đã sao chép biên bản JSON.');
                      }}
                    >
                      Xuất JSON
                    </button>
                  </div>
                </section>
              ) : (
                onlineRoom && (
                  <section className="card controls">
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                        flexWrap: 'wrap',
                      }}
                    >
                      <div>
                        <strong>Phòng {onlineRoom.code}</strong>
                        <span className="hint-note" style={{ display: 'block' }}>
                          {TIME_CONTROLS[onlineRoom.timeControl]?.label} · Khán giả:{' '}
                          {onlineRoom.spectatorsCount}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="btn"
                        style={{ flex: 'none' }}
                        onClick={async () => {
                          await nativeShare(
                            'Mời đấu Cờ Úp Việt',
                            `Vào phòng Cờ Úp Việt mã: ${onlineRoom.code}`,
                          );
                          showToast(`Đã sao chép mã phòng ${onlineRoom.code}`);
                        }}
                      >
                        Mời bạn ({onlineRoom.code})
                      </button>
                    </div>

                    {onlineRoom.drawOfferBy &&
                      onlineRoom.drawOfferBy !== onlineRoom.yourSeat &&
                      (onlineRoom.yourSeat === 'red' || onlineRoom.yourSeat === 'black') && (
                        <div className="card" style={{ borderColor: 'var(--gold)', padding: 10 }}>
                          <p style={{ margin: '0 0 8px', fontWeight: 700 }}>
                            Đối thủ đề nghị HÒA ván này:
                          </p>
                          <div className="btn-row">
                            <button
                              type="button"
                              className="btn primary"
                              onClick={() =>
                                roomWsRef.current?.send(
                                  JSON.stringify({ type: 'respond_draw', accept: true }),
                                )
                              }
                            >
                              Đồng ý hòa
                            </button>
                            <button
                              type="button"
                              className="btn"
                              onClick={() =>
                                roomWsRef.current?.send(
                                  JSON.stringify({ type: 'respond_draw', accept: false }),
                                )
                              }
                            >
                              Từ chối
                            </button>
                          </div>
                        </div>
                      )}

                    <div className="btn-row">
                      <button
                        type="button"
                        className="btn"
                        onClick={() => setFlipped((f) => !f)}
                      >
                        Xoay bàn
                      </button>
                      {(onlineRoom.yourSeat === 'red' || onlineRoom.yourSeat === 'black') &&
                        !onlineRoom.game.over &&
                        onlineRoom.status === 'playing' && (
                          <>
                            <button
                              type="button"
                              className="btn"
                              onClick={() => {
                                roomWsRef.current?.send(JSON.stringify({ type: 'offer_draw' }));
                                showToast('Đã gửi lời đề nghị hòa.');
                              }}
                            >
                              Xin hòa
                            </button>
                            <button
                              type="button"
                              className="btn danger"
                              onClick={() => {
                                roomWsRef.current?.send(JSON.stringify({ type: 'resign' }));
                              }}
                            >
                              Đầu hàng
                            </button>
                          </>
                        )}
                      <button type="button" className="btn" onClick={leaveOnlineRoom}>
                        Rời phòng
                      </button>
                    </div>

                    <div style={{ borderTop: '1px solid var(--line)', paddingTop: 8 }}>
                      <strong style={{ fontSize: '0.88rem' }}>Trò chuyện trong bàn</strong>
                      <div className="chat-list" style={{ marginTop: 6 }}>
                        {onlineRoom.chat.length === 0 ? (
                          <span className="hint-note">Chưa có tin nhắn.</span>
                        ) : (
                          onlineRoom.chat.map((c: ChatMessage) => (
                            <div key={c.id}>
                              <strong
                                style={{
                                  color: c.senderSide === 'red' ? 'var(--red)' : 'var(--ink)',
                                }}
                              >
                                {c.senderName}:
                              </strong>{' '}
                              {c.text}
                            </div>
                          ))
                        )}
                      </div>
                      <div className="chat-quick">
                        {QUICK_CHATS.map((q) => (
                          <button
                            key={q}
                            type="button"
                            className="chat-chip"
                            onClick={() => handleSendChat(q)}
                          >
                            {q}
                          </button>
                        ))}
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <input
                          className="input-box"
                          value={chatInput}
                          onChange={(e) => setChatInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleSendChat(chatInput);
                          }}
                          placeholder="Nhắn với đối thủ..."
                        />
                        <button
                          type="button"
                          className="btn"
                          style={{ flex: 'none' }}
                          onClick={() => handleSendChat(chatInput)}
                        >
                          Gửi
                        </button>
                      </div>
                    </div>
                  </section>
                )
              )}

              <SidePanel
                side="black"
                whoLabel={
                  playMode === 'online'
                    ? onlineRoom?.black?.name || 'Đang chờ'
                    : playMode === 'bot' && humanSide === 'red'
                      ? 'Bot'
                      : playMode === 'bot'
                        ? 'Bạn'
                        : 'Người chơi 2'
                }
                game={activeGame}
                viewer={activeViewer}
              />

              <SidePanel
                side="red"
                whoLabel={
                  playMode === 'online'
                    ? onlineRoom?.red?.name || 'Đang chờ'
                    : playMode === 'bot' && humanSide === 'red'
                      ? 'Bạn'
                      : playMode === 'bot'
                        ? 'Bot'
                        : 'Người chơi 1'
                }
                game={activeGame}
                viewer={activeViewer}
              />

              <section className="card">
                <h3>Lịch sử nước đi ({activeGame.log.length})</h3>
                {activeGame.log.length === 0 ? (
                  <p className="hint-note">Chưa có nước đi nào.</p>
                ) : (
                  <ol className="history">
                    {[...activeGame.log].reverse().map((m) => (
                      <li key={m.ply}>
                        <span className={`mv-${m.side}`}>
                          #{m.ply} {sideName(m.side)}:
                        </span>{' '}
                        {m.text}
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            </div>
          </div>

          <section className="card rules-summary">
            <h2>Luật Cờ Úp Việt — Tóm tắt chuẩn</h2>
            <ul>
              <li>
                <b>Xếp quân & Nước đầu:</b> Trừ 2 Tướng ngửa mặt, 30 quân còn lại úp và xáo ngẫu
                nhiên. Nước đầu tiên quân úp đi theo vị trí đang đứng rồi tự lật ngửa.
              </li>
              <li>
                <b>Sĩ & Tượng sau khi lật:</b> Sĩ được ra khỏi cung đi chéo khắp bàn; Tượng được qua
                sông (vẫn bị cản mắt Tượng).
              </li>
              <li>
                <b>Luật Hòa & Chiếu dai:</b> Hòa khi 120 lượt (60 nước mỗi bên) không ăn quân, hết
                quân chiếu bí, hoặc lặp thế cờ 3 lần. Bên chiếu liên tục không đổi nước trong vòng
                lặp bị <b>xử thua chiếu dai</b>.
              </li>
              <li>
                <b>Công bằng tuyệt đối:</b> Khi đấu Online, Cloudflare Durable Objects giữ kín mặt
                quân úp ở server; Bot offline dùng AI Information-Set không bao giờ nhìn trộm quân úp.
              </li>
            </ul>
          </section>
        </>
      )}

      {navTab === 'lobby' && (
        <div className="grid-2">
          <section className="card controls">
            <h2>Hồ sơ kỳ thủ & Ghép bàn Online</h2>
            <label>
              Tên hiển thị
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="input-box"
                  value={profile.name}
                  onChange={(e) => setProfile({ ...profile, name: e.target.value })}
                />
                <button
                  type="button"
                  className="btn"
                  style={{ flex: 'none' }}
                  onClick={() => void syncProfileWithBackend(serverUrl, profile)}
                >
                  Lưu
                </button>
              </div>
            </label>
            <p className="hint-note">
              Elo hiện tại: <b>{profile.elo}</b> · Thắng {profile.wins} / Hòa {profile.draws} / Thua{' '}
              {profile.losses}
            </p>

            <label>
              Thời gian ván đấu
              <select
                value={lobbyTimeControl}
                onChange={(e) => setLobbyTimeControl(e.target.value as TimeControlId)}
              >
                {Object.values(TIME_CONTROLS).map((tc) => (
                  <option key={tc.id} value={tc.id}>
                    {tc.label}
                  </option>
                ))}
              </select>
            </label>

            <label>
              Luật ăn quân úp
              <select
                value={lobbyRevealMode}
                onChange={(e) => setLobbyRevealMode(e.target.value as RevealMode)}
              >
                <option value="flip">Lật quân ăn (Phổ biến)</option>
                <option value="capturer">Chỉ người ăn thấy (Giải đấu)</option>
                <option value="hide">Không lật quân ăn (Giấu tới hết ván)</option>
              </select>
            </label>

            <label style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <input
                type="checkbox"
                checked={lobbyPublic}
                onChange={(e) => setLobbyPublic(e.target.checked)}
              />
              Hiển thị phòng trong sảnh công khai
            </label>

            <div className="btn-row">
              <button
                type="button"
                className="btn primary"
                disabled={matchmaking}
                onClick={() => void handleQuickMatch()}
              >
                {matchmaking ? 'Đang tìm đối thủ…' : 'Ghép nhanh ngẫu nhiên'}
              </button>
              <button type="button" className="btn" onClick={() => void handleCreateRoom()}>
                Tạo phòng mới
              </button>
            </div>

            <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
              <input
                className="input-box"
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                placeholder="Nhập mã phòng (vd: A7K9P2)"
              />
              <button
                type="button"
                className="btn"
                style={{ flex: 'none' }}
                onClick={() => connectToRoom(joinCodeInput, 'auto')}
              >
                Vào phòng
              </button>
            </div>
          </section>

          <section className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <h2 style={{ margin: 0 }}>Danh sách phòng đang mở</h2>
              <button
                type="button"
                className="btn"
                style={{ flex: 'none', padding: '6px 12px' }}
                onClick={async () => {
                  try {
                    const res = await apiClient.listRooms(serverUrl);
                    setPublicRooms(res.rooms);
                  } catch {
                    showToast('Không tải được danh sách phòng.');
                  }
                }}
              >
                Làm mới
              </button>
            </div>

            {publicRooms.length === 0 ? (
              <p className="hint-note">
                Chưa có phòng công khai nào. Bạn có thể bấm “Tạo phòng mới” hoặc “Ghép nhanh”.
              </p>
            ) : (
              <div className="room-list">
                {publicRooms.map((rm) => (
                  <div key={rm.code} className="room-item">
                    <div>
                      <strong>
                        Phòng {rm.code} · {rm.hostName} ({rm.hostElo})
                      </strong>
                      <div className="hint-note">
                        {TIME_CONTROLS[rm.timeControl]?.label} ·{' '}
                        {rm.status === 'waiting' ? 'Đang chờ đối thủ' : 'Đang thi đấu'} (
                        {rm.playersCount}/2 người, {rm.spectatorsCount} xem)
                      </div>
                    </div>
                    <button
                      type="button"
                      className={`btn${rm.status === 'waiting' ? ' primary' : ''}`}
                      style={{ flex: 'none' }}
                      onClick={() =>
                        connectToRoom(rm.code, rm.status === 'waiting' ? 'auto' : 'spectator')
                      }
                    >
                      {rm.status === 'waiting' ? 'Vào đấu' : 'Xem (Khán giả)'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {navTab === 'leaderboard' && (
        <div className="grid-2">
          <section className="card">
            <h2>Bảng Xếp Hạng Elo</h2>
            {leaderboard.length === 0 ? (
              <p className="hint-note">Chưa có dữ liệu xếp hạng trên máy chủ.</p>
            ) : (
              <table className="table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Kỳ thủ</th>
                    <th>Elo</th>
                    <th>T / H / B</th>
                  </tr>
                </thead>
                <tbody>
                  {leaderboard.map((e, idx) => (
                    <tr key={e.id}>
                      <td>{idx + 1}</td>
                      <td>
                        <strong>{e.name}</strong>
                      </td>
                      <td>
                        <b>{e.elo}</b>
                      </td>
                      <td>
                        {e.wins} / {e.draws} / {e.losses}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section className="card">
            <h2>Ván đấu Online gần đây</h2>
            {recentMatches.length === 0 ? (
              <p className="hint-note">Chưa có ván đấu online hoàn thành.</p>
            ) : (
              <div className="room-list">
                {recentMatches.map((m) => (
                  <div key={m.id} className="room-item">
                    <div>
                      <strong>
                        {m.redName} (Đỏ) vs {m.blackName} (Đen)
                      </strong>
                      <div className="hint-note">
                        {m.winner ? `${sideName(m.winner)} thắng` : 'Hòa'} · {m.movesCount} lượt ·{' '}
                        {m.reason}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {navTab === 'puzzles' && (
        <div className="grid-2">
          {CO_UP_PUZZLES.map((puz) => {
            const done = solvedPuzzles.includes(puz.id);
            return (
              <section key={puz.id} className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <h3 style={{ margin: 0 }}>{puz.title}</h3>
                  <span className="badge">
                    {done ? '✅ Đã giải' : puz.difficulty}
                  </span>
                </div>
                <p className="hint-note" style={{ margin: '8px 0 12px' }}>
                  {puz.description}
                </p>
                <button
                  type="button"
                  className="btn primary"
                  onClick={() => startPuzzle(puz)}
                >
                  {done ? 'Giải lại thế này' : 'Vào giải thế cờ'}
                </button>
              </section>
            );
          })}
        </div>
      )}

      {settingsOpen && (
        <div className="modal-backdrop" onClick={() => setSettingsOpen(false)}>
          <div className="modal-card controls" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ margin: 0 }}>Cài đặt Giao diện & Máy chủ</h2>

            <label>
              Chủ đề bàn cờ
              <select value={theme} onChange={(e) => setTheme(e.target.value as ThemeId)}>
                <option value="classic">Cổ điển Sơn mài (Mặc định Muse v7)</option>
                <option value="zen">Thiền Tối giản (Phong cách Ziga)</option>
                <option value="lacquer">Hắc Kim Hoàng gia (Phong cách Kỳ Vương)</option>
              </select>
            </label>

            <label>
              Chế độ sáng / tối
              <select value={colorMode} onChange={(e) => setColorMode(e.target.value as ColorMode)}>
                <option value="auto">Theo hệ thống</option>
                <option value="light">Nền sáng</option>
                <option value="dark">Nền tối</option>
              </select>
            </label>

            <label style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <input
                type="checkbox"
                checked={showViSub}
                onChange={(e) => setShowViSub(e.target.checked)}
              />
              Hiện chú thích tên quân tiếng Việt nhỏ dưới chữ Hán
            </label>

            <label>
              URL Máy chủ Cloudflare Workers (Online)
              <input
                className="input-box"
                value={serverDraft}
                onChange={(e) => setServerDraft(e.target.value)}
                placeholder="https://co-up-viet.<your-subdomain>.workers.dev"
              />
            </label>

            <div className="btn-row">
              <button
                type="button"
                className="btn primary"
                onClick={async () => {
                  const next = setSavedServerUrl(serverDraft);
                  setServerUrl(next);
                  await syncProfileWithBackend(next, profile);
                  setSettingsOpen(false);
                }}
              >
                Lưu & Kiểm tra kết nối
              </button>
              <button type="button" className="btn" onClick={() => setSettingsOpen(false)}>
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

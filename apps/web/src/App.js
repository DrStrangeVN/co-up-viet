import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BOT_LEVEL_LABELS, CO_UP_PUZZLES, NO_CAP_LIMIT, TIME_CONTROLS, allLegalMoves, applyMove, createInitialGameState, exportMatchJson, inCheck, legalMovesForPiece, previewMoveOutcomeWarning, sideName, toJieqiFen, } from '@co-up/game-core';
import { Board } from './components/Board.js';
import { SidePanel } from './components/SidePanel.js';
import { computeBotMoveAsync } from './ai/aiClient.js';
import { sfx } from './audio/sfx.js';
import { detectNativePlatform, nativeShare, triggerHaptic } from './native/bridge.js';
import { apiClient, getDefaultServerUrl, setSavedServerUrl, toWsUrl } from './net/apiClient.js';
const PROFILE_KEY = 'coup_profile_v1';
const PREFS_KEY = 'coup_prefs_v1';
const PUZZLE_DONE_KEY = 'coup_puzzles_done_v1';
const AVATAR_COLORS = ['#b33724', '#2e6b4e', '#37332e', '#9a681c', '#3c4f76', '#7b3e68'];
const QUICK_CHATS = ['Chào kỳ thủ!', 'Nước hay quá!', 'Suy nghĩ chút nhé…', 'Ván nữa không?', 'Cảm ơn đã chỉ giáo!'];
function loadOrCreateProfile() {
    try {
        const raw = localStorage.getItem(PROFILE_KEY);
        if (raw)
            return JSON.parse(raw);
    }
    catch {
        // ignore
    }
    const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
    const profile = {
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
    }
    catch {
        // ignore
    }
    return profile;
}
function formatClock(ms) {
    const totalSec = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
export const App = () => {
    const [navTab, setNavTab] = useState('play');
    const [playMode, setPlayMode] = useState('bot');
    const [botLevel, setBotLevel] = useState('medium');
    const [revealMode, setRevealMode] = useState('flip');
    const [humanSide, setHumanSide] = useState('red');
    const [flipped, setFlipped] = useState(false);
    // Local game state + undo history
    const [localGame, setLocalGame] = useState(() => createInitialGameState('flip'));
    const [undoStack, setUndoStack] = useState([]);
    const [selectedId, setSelectedId] = useState(null);
    const [legalMoves, setLegalMoves] = useState([]);
    const [botThinking, setBotThinking] = useState(false);
    const [hintMove, setHintMove] = useState(null);
    const [pendingDrawMove, setPendingDrawMove] = useState(null);
    // Puzzles
    const [activePuzzle, setActivePuzzle] = useState(CO_UP_PUZZLES[0]);
    const [solvedPuzzles, setSolvedPuzzles] = useState(() => {
        try {
            return JSON.parse(localStorage.getItem(PUZZLE_DONE_KEY) || '[]');
        }
        catch {
            return [];
        }
    });
    const [puzzleBanner, setPuzzleBanner] = useState(null);
    // Preferences & UI
    const [theme, setTheme] = useState(() => {
        try {
            const p = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
            return p.theme || 'classic';
        }
        catch {
            return 'classic';
        }
    });
    const [colorMode, setColorMode] = useState(() => {
        try {
            const p = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
            return p.colorMode || 'auto';
        }
        catch {
            return 'auto';
        }
    });
    const [showViSub, setShowViSub] = useState(false);
    const [muted, setMuted] = useState(false);
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [toast, setToast] = useState(null);
    // Profile & Server
    const [profile, setProfile] = useState(loadOrCreateProfile);
    const [serverUrl, setServerUrl] = useState(getDefaultServerUrl);
    const [serverDraft, setServerDraft] = useState(getDefaultServerUrl);
    const [serverStatus, setServerStatus] = useState('unknown');
    // Lobby & Online room state
    const [publicRooms, setPublicRooms] = useState([]);
    const [lobbyTimeControl, setLobbyTimeControl] = useState('rapid10');
    const [lobbyRevealMode, setLobbyRevealMode] = useState('flip');
    const [lobbyPublic, setLobbyPublic] = useState(true);
    const [joinCodeInput, setJoinCodeInput] = useState('');
    const [matchmaking, setMatchmaking] = useState(false);
    const [onlineRoom, setOnlineRoom] = useState(null);
    const [chatInput, setChatInput] = useState('');
    const [clockNow, setClockNow] = useState(() => Date.now());
    const roomWsRef = useRef(null);
    const lobbyWsRef = useRef(null);
    // Leaderboard
    const [leaderboard, setLeaderboard] = useState([]);
    const [recentMatches, setRecentMatches] = useState([]);
    const platform = useMemo(() => detectNativePlatform(), []);
    const showToast = useCallback((msg) => {
        setToast(msg);
    }, []);
    useEffect(() => {
        if (!toast)
            return;
        const t = setTimeout(() => setToast(null), 3200);
        return () => clearTimeout(t);
    }, [toast]);
    // Apply theme & color mode on <html>
    useEffect(() => {
        document.documentElement.setAttribute('data-theme', theme);
        if (colorMode === 'auto') {
            document.documentElement.removeAttribute('data-color-mode');
        }
        else {
            document.documentElement.setAttribute('data-color-mode', colorMode);
        }
        try {
            localStorage.setItem(PREFS_KEY, JSON.stringify({ theme, colorMode }));
        }
        catch {
            // ignore
        }
    }, [theme, colorMode]);
    useEffect(() => {
        sfx.muted = muted;
    }, [muted]);
    // Check backend health & sync profile
    const syncProfileWithBackend = useCallback(async (baseUrl, prof) => {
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
        }
        catch {
            setServerStatus('offline');
        }
    }, []);
    useEffect(() => {
        void syncProfileWithBackend(serverUrl, profile);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [serverUrl]);
    // Live clock tick when in playing online game
    useEffect(() => {
        if (!onlineRoom || onlineRoom.status !== 'playing' || onlineRoom.game.over)
            return;
        const iv = setInterval(() => setClockNow(Date.now()), 250);
        return () => clearInterval(iv);
    }, [onlineRoom]);
    // Active game for Board rendering
    const activeGame = playMode === 'online' && onlineRoom ? onlineRoom.game : localGame;
    const activeViewer = playMode === 'online' && onlineRoom ? onlineRoom.yourSeat : 'red';
    const startNewLocalGame = useCallback((nextMode = playMode, nextReveal = revealMode, nextSide = humanSide) => {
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
    }, [playMode, revealMode, humanSide]);
    const startPuzzle = useCallback((puz) => {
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
        window.__coUpCommand = (cmd) => {
            if (cmd === 'newGame') {
                setNavTab('play');
                startNewLocalGame('bot');
            }
            else if (cmd === 'undo') {
                if (playMode !== 'online' && undoStack.length > 0 && !botThinking) {
                    const steps = playMode === 'bot' ? Math.min(2, undoStack.length) : 1;
                    const prev = undoStack[undoStack.length - steps];
                    setUndoStack((s) => s.slice(0, s.length - steps));
                    setLocalGame(prev);
                    setSelectedId(null);
                    setLegalMoves([]);
                }
            }
            else if (cmd === 'flipBoard') {
                setFlipped((f) => !f);
            }
            else if (cmd === 'openLobby') {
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
        if (playMode !== 'bot' || localGame.over || localGame.turn === humanSide)
            return;
        let cancelled = false;
        setBotThinking(true);
        const timer = setTimeout(async () => {
            try {
                let pick = await computeBotMoveAsync(localGame, botLevel);
                if (cancelled)
                    return;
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
                if (!pick || cancelled)
                    return;
                const res = applyMove(localGame, pick.fromR, pick.fromC, pick.toR, pick.toC);
                if (res.ok) {
                    setUndoStack((prev) => [...prev, localGame]);
                    setLocalGame(res.state);
                    if (res.state.over) {
                        sfx.win();
                        triggerHaptic('success');
                    }
                    else if (res.record.isCheck) {
                        sfx.check();
                        triggerHaptic('warning');
                    }
                    else if (res.record.capturedPieceId !== null) {
                        sfx.capture();
                        triggerHaptic('medium');
                    }
                    else if (res.record.moverWasFaceDown) {
                        sfx.flip();
                        triggerHaptic('light');
                    }
                    else {
                        sfx.move();
                    }
                }
            }
            catch {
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
                if (!closed)
                    setPublicRooms(res.rooms);
            }
            catch {
                // ignore
            }
        };
        void load();
        try {
            const ws = new WebSocket(toWsUrl(serverUrl, '/ws/lobby'));
            lobbyWsRef.current = ws;
            ws.onmessage = (ev) => {
                try {
                    const msg = JSON.parse(String(ev.data));
                    if (msg.type === 'lobby_rooms' && msg.rooms) {
                        setPublicRooms(msg.rooms);
                    }
                    else if (msg.type === 'match_found' &&
                        msg.roomCode &&
                        msg.targetPlayerIds?.includes(profile.id)) {
                        setMatchmaking(false);
                        connectToRoom(msg.roomCode, 'auto');
                    }
                }
                catch {
                    // ignore
                }
            };
        }
        catch {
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
        if (navTab !== 'leaderboard')
            return;
        void (async () => {
            try {
                const [lb, mt] = await Promise.all([
                    apiClient.getLeaderboard(serverUrl),
                    apiClient.getMatches(serverUrl),
                ]);
                setLeaderboard(lb.entries);
                setRecentMatches(mt.matches);
            }
            catch {
                showToast('Không kết nối được máy chủ Cloudflare để tải bảng xếp hạng.');
            }
        })();
    }, [navTab, serverUrl, showToast]);
    const connectToRoom = useCallback((code, preferSide = 'auto') => {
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
            ws.send(JSON.stringify({
                type: 'join',
                playerId: profile.id,
                name: profile.name,
                elo: profile.elo,
                avatarColor: profile.avatarColor,
                preferSide: preferSide === 'spectator' ? 'spectator' : undefined,
            }));
        };
        ws.onmessage = (ev) => {
            try {
                const msg = JSON.parse(String(ev.data));
                if (msg.type === 'room_state') {
                    setOnlineRoom((prev) => {
                        const prevLen = prev?.game.log.length ?? 0;
                        const nextLen = msg.payload.game.log.length;
                        if (nextLen > prevLen) {
                            const lastRec = msg.payload.game.log[nextLen - 1];
                            if (msg.payload.game.over) {
                                sfx.win();
                                triggerHaptic('success');
                            }
                            else if (lastRec.isCheck) {
                                sfx.check();
                                triggerHaptic('warning');
                            }
                            else if (lastRec.capturedPieceId !== null) {
                                sfx.capture();
                                triggerHaptic('medium');
                            }
                            else if (lastRec.moverWasFaceDown) {
                                sfx.flip();
                                triggerHaptic('light');
                            }
                            else {
                                sfx.move();
                            }
                        }
                        return msg.payload;
                    });
                    setFlipped(msg.payload.yourSeat === 'black');
                    setPlayMode('online');
                    setNavTab('play');
                }
                else if (msg.type === 'chat_message') {
                    setOnlineRoom((prev) => prev ? { ...prev, chat: [...prev.chat.slice(-40), msg.payload] } : prev);
                }
                else if (msg.type === 'error') {
                    showToast(msg.message);
                }
            }
            catch {
                // ignore
            }
        };
        ws.onerror = () => {
            showToast('Lỗi kết nối WebSocket tới phòng đấu.');
        };
    }, [serverUrl, profile, showToast]);
    const leaveOnlineRoom = () => {
        roomWsRef.current?.close();
        roomWsRef.current = null;
        setOnlineRoom(null);
        startNewLocalGame('bot');
    };
    const executeMove = useCallback((fromR, fromC, toR, toC) => {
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
        }
        else if (res.record.isCheck) {
            sfx.check();
            triggerHaptic('warning');
        }
        else if (res.record.capturedPieceId !== null) {
            sfx.capture();
            triggerHaptic('medium');
        }
        else if (res.record.moverWasFaceDown) {
            sfx.flip();
            triggerHaptic('light');
        }
        else {
            sfx.move();
            triggerHaptic('light');
        }
        if (playMode === 'puzzle') {
            const expected = activePuzzle.solution[0];
            if (expected.fromR === fromR &&
                expected.fromC === fromC &&
                expected.toR === toR &&
                expected.toC === toC) {
                setPuzzleBanner('Chính xác! Bạn đã giải thành công thế cờ này.');
                if (!solvedPuzzles.includes(activePuzzle.id)) {
                    const next = [...solvedPuzzles, activePuzzle.id];
                    setSolvedPuzzles(next);
                    try {
                        localStorage.setItem(PUZZLE_DONE_KEY, JSON.stringify(next));
                    }
                    catch {
                        // ignore
                    }
                }
            }
            else {
                setPuzzleBanner('Chưa đúng nước giải tốt nhất — hãy thử Bấm "Đi lại" để tìm đòn chuẩn.');
            }
        }
    }, [playMode, localGame, activePuzzle, solvedPuzzles, showToast]);
    const handleSquareTap = (r, c) => {
        if (activeGame.over)
            return;
        if (playMode === 'bot' && (botThinking || activeGame.turn !== humanSide))
            return;
        if (playMode === 'online') {
            if (!onlineRoom || onlineRoom.status !== 'playing')
                return;
            if (onlineRoom.yourSeat !== activeGame.turn)
                return;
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
        if (activeGame.over || botThinking || playMode === 'online')
            return;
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
        }
        catch (err) {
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
            }
            else {
                showToast('Đang tìm đối thủ ngang sức trên Cloudflare…');
            }
        }
        catch (err) {
            setMatchmaking(false);
            showToast(err instanceof Error ? err.message : 'Không kết nối được ghép nhanh.');
        }
    };
    const handleSendChat = (text) => {
        const clean = text.trim();
        if (!clean || !roomWsRef.current)
            return;
        roomWsRef.current.send(JSON.stringify({ type: 'chat', text: clean }));
        setChatInput('');
    };
    // Live online clocks
    const { redLiveMs, blackLiveMs } = useMemo(() => {
        if (!onlineRoom)
            return { redLiveMs: 0, blackLiveMs: 0 };
        if (onlineRoom.status !== 'playing' ||
            onlineRoom.game.over ||
            onlineRoom.timeControl === 'unlimited') {
            return { redLiveMs: onlineRoom.redTimeMs, blackLiveMs: onlineRoom.blackTimeMs };
        }
        const elapsed = Math.max(0, clockNow - onlineRoom.lastTickAt);
        return {
            redLiveMs: onlineRoom.game.turn === 'red'
                ? Math.max(0, onlineRoom.redTimeMs - elapsed)
                : onlineRoom.redTimeMs,
            blackLiveMs: onlineRoom.game.turn === 'black'
                ? Math.max(0, onlineRoom.blackTimeMs - elapsed)
                : onlineRoom.blackTimeMs,
        };
    }, [onlineRoom, clockNow]);
    const topSeatSide = flipped ? 'red' : 'black';
    const bottomSeatSide = flipped ? 'black' : 'red';
    const topSeat = onlineRoom ? onlineRoom[topSeatSide] : null;
    const bottomSeat = onlineRoom ? onlineRoom[bottomSeatSide] : null;
    const topClockMs = topSeatSide === 'red' ? redLiveMs : blackLiveMs;
    const bottomClockMs = bottomSeatSide === 'red' ? redLiveMs : blackLiveMs;
    const isChecked = !activeGame.over && inCheck(activeGame.turn, activeGame.pieces);
    const lastLog = activeGame.log.length ? activeGame.log[activeGame.log.length - 1] : null;
    return (_jsxs("div", { className: "app-shell", children: [_jsxs("header", { className: "topbar", children: [_jsxs("div", { className: "brand", children: [_jsx("div", { className: "brand-seal", children: "\u5E25" }), _jsxs("div", { className: "brand-text", children: [_jsx("h1", { children: "C\u1EDD \u00DAp Vi\u1EC7t" }), _jsxs("span", { children: [platform === 'apple'
                                                ? 'Phiên bản Apple Native'
                                                : platform === 'android'
                                                    ? 'Phiên bản Android Native'
                                                    : 'Web & Đa Nền Tảng', ' ', "\u00B7 ", serverStatus === 'online' ? 'Cloudflare Online' : 'Chế độ Offline'] })] })] }), _jsxs("nav", { className: "nav-tabs", "aria-label": "\u0110i\u1EC1u h\u01B0\u1EDBng ch\u00EDnh", children: [_jsx("button", { type: "button", className: `nav-tab${navTab === 'play' ? ' active' : ''}`, onClick: () => setNavTab('play'), children: "B\u00E0n C\u1EDD" }), _jsx("button", { type: "button", className: `nav-tab${navTab === 'lobby' ? ' active' : ''}`, onClick: () => setNavTab('lobby'), children: "S\u1EA3nh Online" }), _jsx("button", { type: "button", className: `nav-tab${navTab === 'leaderboard' ? ' active' : ''}`, onClick: () => setNavTab('leaderboard'), children: "X\u1EBFp H\u1EA1ng" }), _jsxs("button", { type: "button", className: `nav-tab${navTab === 'puzzles' ? ' active' : ''}`, onClick: () => setNavTab('puzzles'), children: ["C\u1EDD Th\u1EBF (", solvedPuzzles.length, "/", CO_UP_PUZZLES.length, ")"] }), _jsx("button", { type: "button", className: "icon-btn", onClick: () => setMuted((m) => !m), title: muted ? 'Bật âm thanh' : 'Tắt âm thanh', children: muted ? '🔇' : '🔊' }), _jsx("button", { type: "button", className: "icon-btn", onClick: () => {
                                    setServerDraft(serverUrl);
                                    setSettingsOpen(true);
                                }, children: "\u2699 C\u00E0i \u0111\u1EB7t" })] })] }), toast && (_jsx("div", { className: "card", style: {
                    marginBottom: 10,
                    padding: '9px 14px',
                    borderColor: 'var(--red)',
                    fontWeight: 700,
                }, children: toast })), navTab === 'play' && (_jsxs(_Fragment, { children: [_jsxs("div", { className: "status-bar", children: [_jsxs("span", { className: `turn-pill${activeGame.over ? ' over' : ''}`, children: [_jsx("span", { className: `turn-dot ${activeGame.over ? activeGame.winner || 'draw' : activeGame.turn}` }), activeGame.over
                                        ? activeGame.winner
                                            ? `${sideName(activeGame.winner)} thắng!`
                                            : 'Hòa!'
                                        : botThinking
                                            ? 'Bot đang suy nghĩ...'
                                            : `Lượt ${sideName(activeGame.turn)} đi${isChecked ? ' — đang bị chiếu!' : ''}`] }), _jsxs("div", { className: "badges", children: [_jsxs("span", { className: "badge", children: ["Ch\u1EBF \u0111\u1ED9:", ' ', _jsx("b", { children: playMode === 'online'
                                                    ? `Online (${onlineRoom?.code})`
                                                    : playMode === 'bot'
                                                        ? 'Chơi với Bot'
                                                        : playMode === 'puzzle'
                                                            ? activePuzzle.title
                                                            : '2 người tại chỗ' })] }), playMode === 'bot' && (_jsxs("span", { className: "badge", children: ["C\u1EA5p \u0111\u1ED9: ", _jsx("b", { children: BOT_LEVEL_LABELS[botLevel] })] })), _jsxs("span", { className: "badge", children: ["\u0102n qu\u00E2n \u00FAp:", ' ', _jsx("b", { children: activeGame.revealMode === 'flip'
                                                    ? 'Lật quân ăn'
                                                    : activeGame.revealMode === 'capturer'
                                                        ? 'Chỉ người ăn thấy'
                                                        : 'Giấu đến hết ván' })] }), _jsxs("span", { className: "badge", children: ["Ch\u01B0a \u0103n qu\u00E2n: ", _jsx("b", { children: activeGame.noCapPlies }), "/", NO_CAP_LIMIT, " l\u01B0\u1EE3t"] })] })] }), playMode === 'bot' && (_jsxs("section", { className: "level-bar", "aria-label": "Ch\u1ECDn c\u1EA5p \u0111\u1ED9 bot", children: [_jsxs("div", { className: "level-bar-head", children: [_jsx("span", { className: "level-bar-title", children: "C\u1EA5p \u0111\u1ED9 bot \u2014 ch\u1ECDn tr\u1EF1c ti\u1EBFp" }), _jsxs("span", { className: "level-bar-now", children: ["\u0110ang ch\u1ECDn: ", _jsx("b", { children: BOT_LEVEL_LABELS[botLevel] })] })] }), _jsx("div", { className: "level-btns", children: [
                                    ['easy', 'Dễ', 'Tính nông, dễ thắng'],
                                    ['medium', 'Trung bình', 'Tính 2 lớp nước'],
                                    ['hard', 'Khó', 'Quiescence + Bảng thế'],
                                    ['master', 'Đại sư', 'Tìm sâu + Suy luận úp'],
                                ].map(([lv, label, sub]) => (_jsxs("button", { type: "button", className: `level-btn${botLevel === lv ? ' active' : ''}`, onClick: () => setBotLevel(lv), children: [_jsx("span", { children: label }), _jsx("span", { className: "lb-sub", children: sub })] }, lv))) })] })), playMode === 'puzzle' && (_jsx("section", { className: "card", style: { marginTop: 12 }, children: _jsxs("div", { style: { display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }, children: [_jsxs("div", { children: [_jsxs("strong", { children: [activePuzzle.title, " (", activePuzzle.difficulty, ")"] }), _jsx("p", { className: "hint-note", style: { marginTop: 4 }, children: activePuzzle.description }), puzzleBanner && (_jsx("p", { style: { margin: '6px 0 0', fontWeight: 700, color: 'var(--red)' }, children: puzzleBanner }))] }), _jsxs("div", { className: "btn-row", style: { flex: 'none' }, children: [_jsx("button", { type: "button", className: "btn", onClick: () => startPuzzle(activePuzzle), children: "L\u00E0m l\u1EA1i th\u1EBF n\u00E0y" }), _jsx("button", { type: "button", className: "btn", onClick: () => setNavTab('puzzles'), children: "Ch\u1ECDn th\u1EBF kh\u00E1c" })] })] }) })), _jsxs("div", { className: "layout", children: [_jsxs("div", { className: "board-col", children: [playMode === 'online' && onlineRoom && (_jsxs("div", { className: `seat-strip${onlineRoom.status === 'playing' &&
                                            !onlineRoom.game.over &&
                                            onlineRoom.game.turn === topSeatSide
                                            ? ' active-turn'
                                            : ''}`, children: [_jsxs("div", { className: "seat-info", children: [_jsx("div", { className: "seat-avatar", style: { background: topSeat?.avatarColor || '#666' }, children: (topSeat?.name || '?').slice(0, 1).toUpperCase() }), _jsxs("div", { children: [_jsxs("div", { className: "seat-name", children: [topSeat ? topSeat.name : 'Đang chờ đối thủ…', ' ', topSeat && !topSeat.connected ? '(Mất kết nối)' : ''] }), _jsxs("div", { className: "seat-meta", children: ["Phe ", sideName(topSeatSide), " \u00B7 Elo ", topSeat?.elo ?? '—'] })] })] }), onlineRoom.timeControl !== 'unlimited' && (_jsx("div", { className: `clock-box${topClockMs < 30_000 ? ' low' : ''}`, children: formatClock(topClockMs) }))] })), _jsx(Board, { game: activeGame, flipped: flipped, selectedId: selectedId, legalMoves: legalMoves, hintMove: hintMove, showViSub: showViSub, drawWarnText: pendingDrawMove?.warnText ?? null, onConfirmDrawWarn: () => {
                                            if (pendingDrawMove) {
                                                const { fromR, fromC, toR, toC } = pendingDrawMove;
                                                setPendingDrawMove(null);
                                                executeMove(fromR, fromC, toR, toC);
                                            }
                                        }, onCancelDrawWarn: () => setPendingDrawMove(null), onSquareTap: handleSquareTap, onNewOrRematch: () => {
                                            if (playMode === 'online') {
                                                roomWsRef.current?.send(JSON.stringify({ type: 'rematch' }));
                                                showToast('Đã gửi yêu cầu tái đấu.');
                                            }
                                            else if (playMode === 'puzzle') {
                                                startPuzzle(activePuzzle);
                                            }
                                            else {
                                                startNewLocalGame();
                                            }
                                        }, winActionLabel: playMode === 'online'
                                            ? onlineRoom?.rematchVotes[onlineRoom.yourSeat === 'red' || onlineRoom.yourSeat === 'black'
                                                ? onlineRoom.yourSeat
                                                : 'red']
                                                ? 'Đang chờ đối thủ tái đấu…'
                                                : 'Tái đấu (Đổi bên)'
                                            : 'Chơi ván mới' }), playMode === 'online' && onlineRoom && (_jsxs("div", { className: `seat-strip bottom${onlineRoom.status === 'playing' &&
                                            !onlineRoom.game.over &&
                                            onlineRoom.game.turn === bottomSeatSide
                                            ? ' active-turn'
                                            : ''}`, children: [_jsxs("div", { className: "seat-info", children: [_jsx("div", { className: "seat-avatar", style: { background: bottomSeat?.avatarColor || '#b33724' }, children: (bottomSeat?.name || '?').slice(0, 1).toUpperCase() }), _jsxs("div", { children: [_jsxs("div", { className: "seat-name", children: [bottomSeat ? bottomSeat.name : 'Ghế trống', ' ', onlineRoom.yourSeat === bottomSeatSide ? '(Bạn)' : ''] }), _jsxs("div", { className: "seat-meta", children: ["Phe ", sideName(bottomSeatSide), " \u00B7 Elo ", bottomSeat?.elo ?? '—'] })] })] }), onlineRoom.timeControl !== 'unlimited' && (_jsx("div", { className: `clock-box${bottomClockMs < 30_000 ? ' low' : ''}`, children: formatClock(bottomClockMs) }))] })), lastLog && (_jsxs("p", { className: "last-move-note", children: ["N\u01B0\u1EDBc g\u1EA7n nh\u1EA5t (", sideName(lastLog.side), "): ", lastLog.text] })), _jsx("p", { className: "tap-tip", children: "Ch\u1EA1m v\u00E0o qu\u00E2n \u0111\u1EC3 ch\u1ECDn \u2014 \u00F4 xanh l\u00E0 \u00F4 \u0111i \u0111\u01B0\u1EE3c, vi\u1EC1n \u0111\u1ECF l\u00E0 \u00F4 \u0103n qu\u00E2n." })] }), _jsxs("div", { className: "side-col", children: [playMode !== 'online' ? (_jsxs("section", { className: "card controls", children: [_jsxs("label", { children: ["Ch\u1EBF \u0111\u1ED9 ch\u01A1i", _jsxs("select", { value: playMode, onChange: (e) => {
                                                            const m = e.target.value;
                                                            if (m === 'online') {
                                                                setNavTab('lobby');
                                                            }
                                                            else if (m === 'puzzle') {
                                                                startPuzzle(activePuzzle);
                                                            }
                                                            else {
                                                                startNewLocalGame(m, revealMode, humanSide);
                                                            }
                                                        }, children: [_jsx("option", { value: "bot", children: "Ch\u01A1i v\u1EDBi Bot (AI suy lu\u1EADn \u1EA9n)" }), _jsx("option", { value: "hotseat", children: "2 ng\u01B0\u1EDDi t\u1EA1i ch\u1ED7 \u2014 \u0110\u1ECF v\u00E0 \u0110en" }), _jsx("option", { value: "online", children: "\u0110\u1EA5u Online (Cloudflare)" }), _jsx("option", { value: "puzzle", children: "Gi\u1EA3i C\u1EDD Th\u1EBF C\u1EDD \u00DAp" })] })] }), playMode === 'bot' && (_jsxs("label", { children: ["Phe c\u1EE7a b\u1EA1n", _jsxs("select", { value: humanSide, onChange: (e) => {
                                                            const s = e.target.value;
                                                            setHumanSide(s);
                                                            startNewLocalGame('bot', revealMode, s);
                                                        }, children: [_jsx("option", { value: "red", children: "C\u1EA7m \u0110\u1ECF (\u0110i tr\u01B0\u1EDBc)" }), _jsx("option", { value: "black", children: "C\u1EA7m \u0110en (Bot \u0111i tr\u01B0\u1EDBc)" })] })] })), _jsxs("label", { children: ["Khi \u0103n qu\u00E2n \u00FAp", _jsxs("select", { value: revealMode, onChange: (e) => {
                                                            const rm = e.target.value;
                                                            setRevealMode(rm);
                                                            startNewLocalGame(playMode, rm, humanSide);
                                                        }, children: [_jsx("option", { value: "flip", children: "L\u1EADt qu\u00E2n \u0103n \u2014 c\u00F4ng khai cho c\u1EA3 hai b\u00EAn" }), _jsx("option", { value: "capturer", children: "Ch\u1EC9 ng\u01B0\u1EDDi \u0103n th\u1EA5y \u2014 chu\u1EA9n gi\u1EA3i \u0111\u1EA5u" }), _jsx("option", { value: "hide", children: "Kh\u00F4ng l\u1EADt qu\u00E2n \u0103n \u2014 gi\u1EA5u \u0111\u1EBFn h\u1EBFt v\u00E1n" })] })] }), _jsxs("div", { className: "btn-row", children: [_jsx("button", { type: "button", className: "btn primary", onClick: () => startNewLocalGame(), children: "V\u00E1n m\u1EDBi" }), _jsx("button", { type: "button", className: "btn", disabled: undoStack.length === 0 || botThinking, onClick: () => {
                                                            const steps = playMode === 'bot' ? Math.min(2, undoStack.length) : 1;
                                                            const prev = undoStack[undoStack.length - steps];
                                                            setUndoStack((s) => s.slice(0, s.length - steps));
                                                            setLocalGame(prev);
                                                            setSelectedId(null);
                                                            setLegalMoves([]);
                                                            setPuzzleBanner(null);
                                                        }, children: "\u0110i l\u1EA1i" })] }), _jsxs("div", { className: "btn-row", children: [_jsx("button", { type: "button", className: "btn", disabled: botThinking || activeGame.over, onClick: () => void handleHint(), children: "G\u1EE3i \u00FD n\u01B0\u1EDBc" }), _jsx("button", { type: "button", className: "btn", onClick: () => setFlipped((f) => !f), children: "Xoay b\u00E0n c\u1EDD" }), _jsx("button", { type: "button", className: "btn", onClick: async () => {
                                                            const fen = toJieqiFen(activeGame);
                                                            await nativeShare('Jieqi FEN — Cờ Úp Việt', fen);
                                                            showToast('Đã sao chép Jieqi FEN (chuẩn PikaJieQi/JieqiBox).');
                                                        }, children: "Ch\u00E9p FEN" }), _jsx("button", { type: "button", className: "btn", onClick: async () => {
                                                            await nativeShare('Biên bản ván đấu Cờ Úp Việt', exportMatchJson(activeGame));
                                                            showToast('Đã sao chép biên bản JSON.');
                                                        }, children: "Xu\u1EA5t JSON" })] })] })) : (onlineRoom && (_jsxs("section", { className: "card controls", children: [_jsxs("div", { style: {
                                                    display: 'flex',
                                                    justifyContent: 'space-between',
                                                    alignItems: 'center',
                                                    gap: 8,
                                                    flexWrap: 'wrap',
                                                }, children: [_jsxs("div", { children: [_jsxs("strong", { children: ["Ph\u00F2ng ", onlineRoom.code] }), _jsxs("span", { className: "hint-note", style: { display: 'block' }, children: [TIME_CONTROLS[onlineRoom.timeControl]?.label, " \u00B7 Kh\u00E1n gi\u1EA3:", ' ', onlineRoom.spectatorsCount] })] }), _jsxs("button", { type: "button", className: "btn", style: { flex: 'none' }, onClick: async () => {
                                                            await nativeShare('Mời đấu Cờ Úp Việt', `Vào phòng Cờ Úp Việt mã: ${onlineRoom.code}`);
                                                            showToast(`Đã sao chép mã phòng ${onlineRoom.code}`);
                                                        }, children: ["M\u1EDDi b\u1EA1n (", onlineRoom.code, ")"] })] }), onlineRoom.drawOfferBy &&
                                                onlineRoom.drawOfferBy !== onlineRoom.yourSeat &&
                                                (onlineRoom.yourSeat === 'red' || onlineRoom.yourSeat === 'black') && (_jsxs("div", { className: "card", style: { borderColor: 'var(--gold)', padding: 10 }, children: [_jsx("p", { style: { margin: '0 0 8px', fontWeight: 700 }, children: "\u0110\u1ED1i th\u1EE7 \u0111\u1EC1 ngh\u1ECB H\u00D2A v\u00E1n n\u00E0y:" }), _jsxs("div", { className: "btn-row", children: [_jsx("button", { type: "button", className: "btn primary", onClick: () => roomWsRef.current?.send(JSON.stringify({ type: 'respond_draw', accept: true })), children: "\u0110\u1ED3ng \u00FD h\u00F2a" }), _jsx("button", { type: "button", className: "btn", onClick: () => roomWsRef.current?.send(JSON.stringify({ type: 'respond_draw', accept: false })), children: "T\u1EEB ch\u1ED1i" })] })] })), _jsxs("div", { className: "btn-row", children: [_jsx("button", { type: "button", className: "btn", onClick: () => setFlipped((f) => !f), children: "Xoay b\u00E0n" }), (onlineRoom.yourSeat === 'red' || onlineRoom.yourSeat === 'black') &&
                                                        !onlineRoom.game.over &&
                                                        onlineRoom.status === 'playing' && (_jsxs(_Fragment, { children: [_jsx("button", { type: "button", className: "btn", onClick: () => {
                                                                    roomWsRef.current?.send(JSON.stringify({ type: 'offer_draw' }));
                                                                    showToast('Đã gửi lời đề nghị hòa.');
                                                                }, children: "Xin h\u00F2a" }), _jsx("button", { type: "button", className: "btn danger", onClick: () => {
                                                                    roomWsRef.current?.send(JSON.stringify({ type: 'resign' }));
                                                                }, children: "\u0110\u1EA7u h\u00E0ng" })] })), _jsx("button", { type: "button", className: "btn", onClick: leaveOnlineRoom, children: "R\u1EDDi ph\u00F2ng" })] }), _jsxs("div", { style: { borderTop: '1px solid var(--line)', paddingTop: 8 }, children: [_jsx("strong", { style: { fontSize: '0.88rem' }, children: "Tr\u00F2 chuy\u1EC7n trong b\u00E0n" }), _jsx("div", { className: "chat-list", style: { marginTop: 6 }, children: onlineRoom.chat.length === 0 ? (_jsx("span", { className: "hint-note", children: "Ch\u01B0a c\u00F3 tin nh\u1EAFn." })) : (onlineRoom.chat.map((c) => (_jsxs("div", { children: [_jsxs("strong", { style: {
                                                                        color: c.senderSide === 'red' ? 'var(--red)' : 'var(--ink)',
                                                                    }, children: [c.senderName, ":"] }), ' ', c.text] }, c.id)))) }), _jsx("div", { className: "chat-quick", children: QUICK_CHATS.map((q) => (_jsx("button", { type: "button", className: "chat-chip", onClick: () => handleSendChat(q), children: q }, q))) }), _jsxs("div", { style: { display: 'flex', gap: 6 }, children: [_jsx("input", { className: "input-box", value: chatInput, onChange: (e) => setChatInput(e.target.value), onKeyDown: (e) => {
                                                                    if (e.key === 'Enter')
                                                                        handleSendChat(chatInput);
                                                                }, placeholder: "Nh\u1EAFn v\u1EDBi \u0111\u1ED1i th\u1EE7..." }), _jsx("button", { type: "button", className: "btn", style: { flex: 'none' }, onClick: () => handleSendChat(chatInput), children: "G\u1EEDi" })] })] })] }))), _jsx(SidePanel, { side: "black", whoLabel: playMode === 'online'
                                            ? onlineRoom?.black?.name || 'Đang chờ'
                                            : playMode === 'bot' && humanSide === 'red'
                                                ? 'Bot'
                                                : playMode === 'bot'
                                                    ? 'Bạn'
                                                    : 'Người chơi 2', game: activeGame, viewer: activeViewer }), _jsx(SidePanel, { side: "red", whoLabel: playMode === 'online'
                                            ? onlineRoom?.red?.name || 'Đang chờ'
                                            : playMode === 'bot' && humanSide === 'red'
                                                ? 'Bạn'
                                                : playMode === 'bot'
                                                    ? 'Bot'
                                                    : 'Người chơi 1', game: activeGame, viewer: activeViewer }), _jsxs("section", { className: "card", children: [_jsxs("h3", { children: ["L\u1ECBch s\u1EED n\u01B0\u1EDBc \u0111i (", activeGame.log.length, ")"] }), activeGame.log.length === 0 ? (_jsx("p", { className: "hint-note", children: "Ch\u01B0a c\u00F3 n\u01B0\u1EDBc \u0111i n\u00E0o." })) : (_jsx("ol", { className: "history", children: [...activeGame.log].reverse().map((m) => (_jsxs("li", { children: [_jsxs("span", { className: `mv-${m.side}`, children: ["#", m.ply, " ", sideName(m.side), ":"] }), ' ', m.text] }, m.ply))) }))] })] })] }), _jsxs("section", { className: "card rules-summary", children: [_jsx("h2", { children: "Lu\u1EADt C\u1EDD \u00DAp Vi\u1EC7t \u2014 T\u00F3m t\u1EAFt chu\u1EA9n" }), _jsxs("ul", { children: [_jsxs("li", { children: [_jsx("b", { children: "X\u1EBFp qu\u00E2n & N\u01B0\u1EDBc \u0111\u1EA7u:" }), " Tr\u1EEB 2 T\u01B0\u1EDBng ng\u1EEDa m\u1EB7t, 30 qu\u00E2n c\u00F2n l\u1EA1i \u00FAp v\u00E0 x\u00E1o ng\u1EABu nhi\u00EAn. N\u01B0\u1EDBc \u0111\u1EA7u ti\u00EAn qu\u00E2n \u00FAp \u0111i theo v\u1ECB tr\u00ED \u0111ang \u0111\u1EE9ng r\u1ED3i t\u1EF1 l\u1EADt ng\u1EEDa."] }), _jsxs("li", { children: [_jsx("b", { children: "S\u0129 & T\u01B0\u1EE3ng sau khi l\u1EADt:" }), " S\u0129 \u0111\u01B0\u1EE3c ra kh\u1ECFi cung \u0111i ch\u00E9o kh\u1EAFp b\u00E0n; T\u01B0\u1EE3ng \u0111\u01B0\u1EE3c qua s\u00F4ng (v\u1EABn b\u1ECB c\u1EA3n m\u1EAFt T\u01B0\u1EE3ng)."] }), _jsxs("li", { children: [_jsx("b", { children: "Lu\u1EADt H\u00F2a & Chi\u1EBFu dai:" }), " H\u00F2a khi 120 l\u01B0\u1EE3t (60 n\u01B0\u1EDBc m\u1ED7i b\u00EAn) kh\u00F4ng \u0103n qu\u00E2n, h\u1EBFt qu\u00E2n chi\u1EBFu b\u00ED, ho\u1EB7c l\u1EB7p th\u1EBF c\u1EDD 3 l\u1EA7n. B\u00EAn chi\u1EBFu li\u00EAn t\u1EE5c kh\u00F4ng \u0111\u1ED5i n\u01B0\u1EDBc trong v\u00F2ng l\u1EB7p b\u1ECB ", _jsx("b", { children: "x\u1EED thua chi\u1EBFu dai" }), "."] }), _jsxs("li", { children: [_jsx("b", { children: "C\u00F4ng b\u1EB1ng tuy\u1EC7t \u0111\u1ED1i:" }), " Khi \u0111\u1EA5u Online, Cloudflare Durable Objects gi\u1EEF k\u00EDn m\u1EB7t qu\u00E2n \u00FAp \u1EDF server; Bot offline d\u00F9ng AI Information-Set kh\u00F4ng bao gi\u1EDD nh\u00ECn tr\u1ED9m qu\u00E2n \u00FAp."] })] })] })] })), navTab === 'lobby' && (_jsxs("div", { className: "grid-2", children: [_jsxs("section", { className: "card controls", children: [_jsx("h2", { children: "H\u1ED3 s\u01A1 k\u1EF3 th\u1EE7 & Gh\u00E9p b\u00E0n Online" }), _jsxs("label", { children: ["T\u00EAn hi\u1EC3n th\u1ECB", _jsxs("div", { style: { display: 'flex', gap: 8 }, children: [_jsx("input", { className: "input-box", value: profile.name, onChange: (e) => setProfile({ ...profile, name: e.target.value }) }), _jsx("button", { type: "button", className: "btn", style: { flex: 'none' }, onClick: () => void syncProfileWithBackend(serverUrl, profile), children: "L\u01B0u" })] })] }), _jsxs("p", { className: "hint-note", children: ["Elo hi\u1EC7n t\u1EA1i: ", _jsx("b", { children: profile.elo }), " \u00B7 Th\u1EAFng ", profile.wins, " / H\u00F2a ", profile.draws, " / Thua", ' ', profile.losses] }), _jsxs("label", { children: ["Th\u1EDDi gian v\u00E1n \u0111\u1EA5u", _jsx("select", { value: lobbyTimeControl, onChange: (e) => setLobbyTimeControl(e.target.value), children: Object.values(TIME_CONTROLS).map((tc) => (_jsx("option", { value: tc.id, children: tc.label }, tc.id))) })] }), _jsxs("label", { children: ["Lu\u1EADt \u0103n qu\u00E2n \u00FAp", _jsxs("select", { value: lobbyRevealMode, onChange: (e) => setLobbyRevealMode(e.target.value), children: [_jsx("option", { value: "flip", children: "L\u1EADt qu\u00E2n \u0103n (Ph\u1ED5 bi\u1EBFn)" }), _jsx("option", { value: "capturer", children: "Ch\u1EC9 ng\u01B0\u1EDDi \u0103n th\u1EA5y (Gi\u1EA3i \u0111\u1EA5u)" }), _jsx("option", { value: "hide", children: "Kh\u00F4ng l\u1EADt qu\u00E2n \u0103n (Gi\u1EA5u t\u1EDBi h\u1EBFt v\u00E1n)" })] })] }), _jsxs("label", { style: { flexDirection: 'row', alignItems: 'center', gap: 8 }, children: [_jsx("input", { type: "checkbox", checked: lobbyPublic, onChange: (e) => setLobbyPublic(e.target.checked) }), "Hi\u1EC3n th\u1ECB ph\u00F2ng trong s\u1EA3nh c\u00F4ng khai"] }), _jsxs("div", { className: "btn-row", children: [_jsx("button", { type: "button", className: "btn primary", disabled: matchmaking, onClick: () => void handleQuickMatch(), children: matchmaking ? 'Đang tìm đối thủ…' : 'Ghép nhanh ngẫu nhiên' }), _jsx("button", { type: "button", className: "btn", onClick: () => void handleCreateRoom(), children: "T\u1EA1o ph\u00F2ng m\u1EDBi" })] }), _jsxs("div", { style: { display: 'flex', gap: 8, marginTop: 6 }, children: [_jsx("input", { className: "input-box", value: joinCodeInput, onChange: (e) => setJoinCodeInput(e.target.value.toUpperCase()), placeholder: "Nh\u1EADp m\u00E3 ph\u00F2ng (vd: A7K9P2)" }), _jsx("button", { type: "button", className: "btn", style: { flex: 'none' }, onClick: () => connectToRoom(joinCodeInput, 'auto'), children: "V\u00E0o ph\u00F2ng" })] })] }), _jsxs("section", { className: "card", children: [_jsxs("div", { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }, children: [_jsx("h2", { style: { margin: 0 }, children: "Danh s\u00E1ch ph\u00F2ng \u0111ang m\u1EDF" }), _jsx("button", { type: "button", className: "btn", style: { flex: 'none', padding: '6px 12px' }, onClick: async () => {
                                            try {
                                                const res = await apiClient.listRooms(serverUrl);
                                                setPublicRooms(res.rooms);
                                            }
                                            catch {
                                                showToast('Không tải được danh sách phòng.');
                                            }
                                        }, children: "L\u00E0m m\u1EDBi" })] }), publicRooms.length === 0 ? (_jsx("p", { className: "hint-note", children: "Ch\u01B0a c\u00F3 ph\u00F2ng c\u00F4ng khai n\u00E0o. B\u1EA1n c\u00F3 th\u1EC3 b\u1EA5m \u201CT\u1EA1o ph\u00F2ng m\u1EDBi\u201D ho\u1EB7c \u201CGh\u00E9p nhanh\u201D." })) : (_jsx("div", { className: "room-list", children: publicRooms.map((rm) => (_jsxs("div", { className: "room-item", children: [_jsxs("div", { children: [_jsxs("strong", { children: ["Ph\u00F2ng ", rm.code, " \u00B7 ", rm.hostName, " (", rm.hostElo, ")"] }), _jsxs("div", { className: "hint-note", children: [TIME_CONTROLS[rm.timeControl]?.label, " \u00B7", ' ', rm.status === 'waiting' ? 'Đang chờ đối thủ' : 'Đang thi đấu', " (", rm.playersCount, "/2 ng\u01B0\u1EDDi, ", rm.spectatorsCount, " xem)"] })] }), _jsx("button", { type: "button", className: `btn${rm.status === 'waiting' ? ' primary' : ''}`, style: { flex: 'none' }, onClick: () => connectToRoom(rm.code, rm.status === 'waiting' ? 'auto' : 'spectator'), children: rm.status === 'waiting' ? 'Vào đấu' : 'Xem (Khán giả)' })] }, rm.code))) }))] })] })), navTab === 'leaderboard' && (_jsxs("div", { className: "grid-2", children: [_jsxs("section", { className: "card", children: [_jsx("h2", { children: "B\u1EA3ng X\u1EBFp H\u1EA1ng Elo" }), leaderboard.length === 0 ? (_jsx("p", { className: "hint-note", children: "Ch\u01B0a c\u00F3 d\u1EEF li\u1EC7u x\u1EBFp h\u1EA1ng tr\u00EAn m\u00E1y ch\u1EE7." })) : (_jsxs("table", { className: "table", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { children: "#" }), _jsx("th", { children: "K\u1EF3 th\u1EE7" }), _jsx("th", { children: "Elo" }), _jsx("th", { children: "T / H / B" })] }) }), _jsx("tbody", { children: leaderboard.map((e, idx) => (_jsxs("tr", { children: [_jsx("td", { children: idx + 1 }), _jsx("td", { children: _jsx("strong", { children: e.name }) }), _jsx("td", { children: _jsx("b", { children: e.elo }) }), _jsxs("td", { children: [e.wins, " / ", e.draws, " / ", e.losses] })] }, e.id))) })] }))] }), _jsxs("section", { className: "card", children: [_jsx("h2", { children: "V\u00E1n \u0111\u1EA5u Online g\u1EA7n \u0111\u00E2y" }), recentMatches.length === 0 ? (_jsx("p", { className: "hint-note", children: "Ch\u01B0a c\u00F3 v\u00E1n \u0111\u1EA5u online ho\u00E0n th\u00E0nh." })) : (_jsx("div", { className: "room-list", children: recentMatches.map((m) => (_jsx("div", { className: "room-item", children: _jsxs("div", { children: [_jsxs("strong", { children: [m.redName, " (\u0110\u1ECF) vs ", m.blackName, " (\u0110en)"] }), _jsxs("div", { className: "hint-note", children: [m.winner ? `${sideName(m.winner)} thắng` : 'Hòa', " \u00B7 ", m.movesCount, " l\u01B0\u1EE3t \u00B7", ' ', m.reason] })] }) }, m.id))) }))] })] })), navTab === 'puzzles' && (_jsx("div", { className: "grid-2", children: CO_UP_PUZZLES.map((puz) => {
                    const done = solvedPuzzles.includes(puz.id);
                    return (_jsxs("section", { className: "card", children: [_jsxs("div", { style: { display: 'flex', justifyContent: 'space-between', gap: 8 }, children: [_jsx("h3", { style: { margin: 0 }, children: puz.title }), _jsx("span", { className: "badge", children: done ? '✅ Đã giải' : puz.difficulty })] }), _jsx("p", { className: "hint-note", style: { margin: '8px 0 12px' }, children: puz.description }), _jsx("button", { type: "button", className: "btn primary", onClick: () => startPuzzle(puz), children: done ? 'Giải lại thế này' : 'Vào giải thế cờ' })] }, puz.id));
                }) })), settingsOpen && (_jsx("div", { className: "modal-backdrop", onClick: () => setSettingsOpen(false), children: _jsxs("div", { className: "modal-card controls", onClick: (e) => e.stopPropagation(), children: [_jsx("h2", { style: { margin: 0 }, children: "C\u00E0i \u0111\u1EB7t Giao di\u1EC7n & M\u00E1y ch\u1EE7" }), _jsxs("label", { children: ["Ch\u1EE7 \u0111\u1EC1 b\u00E0n c\u1EDD", _jsxs("select", { value: theme, onChange: (e) => setTheme(e.target.value), children: [_jsx("option", { value: "classic", children: "C\u1ED5 \u0111i\u1EC3n S\u01A1n m\u00E0i (M\u1EB7c \u0111\u1ECBnh Muse v7)" }), _jsx("option", { value: "zen", children: "Thi\u1EC1n T\u1ED1i gi\u1EA3n (Phong c\u00E1ch Ziga)" }), _jsx("option", { value: "lacquer", children: "H\u1EAFc Kim Ho\u00E0ng gia (Phong c\u00E1ch K\u1EF3 V\u01B0\u01A1ng)" })] })] }), _jsxs("label", { children: ["Ch\u1EBF \u0111\u1ED9 s\u00E1ng / t\u1ED1i", _jsxs("select", { value: colorMode, onChange: (e) => setColorMode(e.target.value), children: [_jsx("option", { value: "auto", children: "Theo h\u1EC7 th\u1ED1ng" }), _jsx("option", { value: "light", children: "N\u1EC1n s\u00E1ng" }), _jsx("option", { value: "dark", children: "N\u1EC1n t\u1ED1i" })] })] }), _jsxs("label", { style: { flexDirection: 'row', alignItems: 'center', gap: 8 }, children: [_jsx("input", { type: "checkbox", checked: showViSub, onChange: (e) => setShowViSub(e.target.checked) }), "Hi\u1EC7n ch\u00FA th\u00EDch t\u00EAn qu\u00E2n ti\u1EBFng Vi\u1EC7t nh\u1ECF d\u01B0\u1EDBi ch\u1EEF H\u00E1n"] }), _jsxs("label", { children: ["URL M\u00E1y ch\u1EE7 Cloudflare Workers (Online)", _jsx("input", { className: "input-box", value: serverDraft, onChange: (e) => setServerDraft(e.target.value), placeholder: "https://co-up-viet.<your-subdomain>.workers.dev" })] }), _jsxs("div", { className: "btn-row", children: [_jsx("button", { type: "button", className: "btn primary", onClick: async () => {
                                        const next = setSavedServerUrl(serverDraft);
                                        setServerUrl(next);
                                        await syncProfileWithBackend(next, profile);
                                        setSettingsOpen(false);
                                    }, children: "L\u01B0u & Ki\u1EC3m tra k\u1EBFt n\u1ED1i" }), _jsx("button", { type: "button", className: "btn", onClick: () => setSettingsOpen(false), children: "\u0110\u00F3ng" })] })] }) }))] }));
};

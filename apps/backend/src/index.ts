import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { TIME_CONTROLS } from '@co-up/game-core';
import type { CosmeticSlot, GameMode, MatchType, RevealMode, TimeControlId } from '@co-up/game-core';
import type { Env } from './env.js';
import { GameRoomDO } from './room-do.js';
import { LobbyDO } from './lobby-do.js';

export { GameRoomDO, LobbyDO };

const app = new Hono<{ Bindings: Env }>();

app.use(
  '/api/*',
  cors({
    origin: '*',
    allowMethods: ['GET', 'POST', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization'],
  }),
);

app.get('/api/health', (c) => {
  return c.json({
    ok: true,
    service: 'co-up-viet-api',
    version: '2.5.0',
    timestamp: Date.now(),
  });
});

app.get('/api/profile/:playerId', async (c) => {
  const playerId = c.req.param('playerId').trim();
  if (!playerId) return c.json({ error: 'Thiếu playerId' }, 400);
  const lobby = c.env.LOBBY.getByName('global-lobby');
  const profile = await lobby.getPlayerProfile(playerId);
  return c.json({ profile });
});

app.post('/api/profile', async (c) => {
  const body = (await c.req.json()) as {
    id?: string;
    name?: string;
    avatarColor?: string;
  };
  if (!body.id || !body.name) {
    return c.json({ error: 'Thiếu id hoặc name' }, 400);
  }
  const lobby = c.env.LOBBY.getByName('global-lobby');
  const profile = await lobby.upsertProfile({
    id: body.id,
    name: body.name,
    avatarColor: body.avatarColor,
  });
  return c.json({ profile });
});

app.post('/api/profile/normal-game', async (c) => {
  const body = (await c.req.json()) as {
    playerId?: string;
    name?: string;
    avatarColor?: string;
  };
  if (!body.playerId) return c.json({ error: 'Thiếu playerId' }, 400);
  const lobby = c.env.LOBBY.getByName('global-lobby');
  const profile = await lobby.recordNormalGame(body.playerId, body.name, body.avatarColor);
  return c.json({ profile });
});

app.get('/api/leaderboard', async (c) => {
  const limit = Number.parseInt(c.req.query('limit') ?? '30', 10) || 30;
  const modeParam = c.req.query('mode');
  const gameMode: GameMode = modeParam === 'co_tuong' ? 'co_tuong' : 'co_up';
  const lobby = c.env.LOBBY.getByName('global-lobby');
  const entries = await lobby.getLeaderboard(limit, gameMode);
  return c.json({ entries, gameMode });
});

app.get('/api/seasons/champions', async (c) => {
  const modeParam = c.req.query('mode');
  const gameMode: GameMode | undefined =
    modeParam === 'co_tuong' || modeParam === 'co_up' ? modeParam : undefined;
  const lobby = c.env.LOBBY.getByName('global-lobby');
  const champions = await lobby.listSeasonChampions(gameMode);
  return c.json({ champions });
});

app.post('/api/seasons/award', async (c) => {
  const body = (await c.req.json()) as {
    seasonNumber?: number;
    gameMode?: GameMode;
    playerId?: string;
  };
  const seasonNumber = body.seasonNumber ?? 1;
  const gameMode: GameMode = body.gameMode === 'co_tuong' ? 'co_tuong' : 'co_up';
  const lobby = c.env.LOBBY.getByName('global-lobby');
  try {
    const champion = await lobby.awardSeasonChampion({
      seasonNumber,
      gameMode,
      playerId: body.playerId,
    });
    return c.json({ champion });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Lỗi trao danh hiệu' }, 400);
  }
});

app.get('/api/matches', async (c) => {
  const limit = Number.parseInt(c.req.query('limit') ?? '20', 10) || 20;
  const modeParam = c.req.query('mode');
  const gameMode: GameMode | undefined =
    modeParam === 'co_tuong' || modeParam === 'co_up' ? modeParam : undefined;
  const lobby = c.env.LOBBY.getByName('global-lobby');
  const matches = await lobby.getRecentMatches(limit, gameMode);
  return c.json({ matches });
});

app.get('/api/rooms', async (c) => {
  const lobby = c.env.LOBBY.getByName('global-lobby');
  const rooms = await lobby.listPublicRooms();
  return c.json({ rooms });
});

app.get('/api/rooms/:code', async (c) => {
  const code = c.req.param('code').trim().toUpperCase();
  if (!/^[A-Z0-9]{4,10}$/.test(code)) {
    return c.json({ error: 'Mã phòng phải gồm 4-10 ký tự chữ/số.' }, 400);
  }
  const roomStub = c.env.GAME_ROOM.getByName(code);
  const summary = await roomStub.getSummary();
  if (!summary) {
    return c.json({ error: `Không tìm thấy phòng #${code} hoặc phòng đã hết hạn.` }, 404);
  }
  return c.json({ room: summary });
});

app.post('/api/rooms', async (c) => {
  const body = (await c.req.json()) as {
    hostName?: string;
    hostElo?: number;
    gameMode?: GameMode;
    matchType?: MatchType;
    timeControl?: TimeControlId;
    revealMode?: RevealMode;
    isPublic?: boolean;
  };

  if ((body.timeControl !== undefined && !Object.hasOwn(TIME_CONTROLS, body.timeControl)) ||
      (body.revealMode !== undefined && !['flip', 'capturer', 'hide'].includes(body.revealMode))) {
    return c.json({ error: 'Đồng hồ hoặc chế độ lật quân không hợp lệ.' }, 400);
  }
  const lobby = c.env.LOBBY.getByName('global-lobby');
  const code = await lobby.generateRoomCode();
  const gameMode: GameMode = body.gameMode === 'co_tuong' ? 'co_tuong' : 'co_up';
  const matchType: MatchType = body.matchType === 'ranked' ? 'ranked' : 'casual';
  const timeControl: TimeControlId = body.timeControl ?? 'rapid10';
  const revealMode: RevealMode = gameMode === 'co_tuong' ? 'flip' : (body.revealMode ?? 'flip');
  const isPublic = body.isPublic ?? true;
  const hostName = (body.hostName ?? 'Kỳ Thủ').trim().slice(0, 28) || 'Kỳ Thủ';
  const hostElo = body.hostElo ?? 1200;

  const roomStub = c.env.GAME_ROOM.getByName(code);
  await roomStub.initRoom({
    code,
    hostName,
    hostElo,
    gameMode,
    matchType,
    timeControl,
    revealMode,
    isPublic,
  });

  await lobby.upsertRoom({
    code,
    hostName,
    hostElo,
    gameMode,
    matchType,
    timeControl,
    revealMode,
    isPublic,
    status: 'waiting',
    playersCount: 0,
    spectatorsCount: 0,
  });

  return c.json({ code, gameMode, matchType, timeControl, revealMode, isPublic });
});

app.post('/api/matchmake', async (c) => {
  const body = (await c.req.json()) as {
    playerId?: string;
    name?: string;
    elo?: number;
    avatarColor?: string;
    gameMode?: GameMode;
    timeControl?: TimeControlId;
    revealMode?: RevealMode;
  };
  if (!body.playerId || !body.name) {
    return c.json({ error: 'Thiếu playerId hoặc name' }, 400);
  }
  if ((body.timeControl !== undefined && !Object.hasOwn(TIME_CONTROLS, body.timeControl)) ||
      (body.revealMode !== undefined && !['flip', 'capturer', 'hide'].includes(body.revealMode))) {
    return c.json({ error: 'Đồng hồ hoặc chế độ lật quân không hợp lệ.' }, 400);
  }
  const lobby = c.env.LOBBY.getByName('global-lobby');
  const result = await lobby.enqueueMatchmake({
    playerId: body.playerId,
    name: body.name,
    elo: body.elo ?? 1200,
    avatarColor: body.avatarColor ?? '#b33724',
    gameMode: body.gameMode === 'co_tuong' ? 'co_tuong' : 'co_up',
    timeControl: body.timeControl ?? 'rapid10',
    revealMode: body.revealMode ?? 'flip',
  });
  if (result.status === 'locked') {
    return c.json(result, 403);
  }
  return c.json(result);
});

app.post('/api/matchmake/cancel', async (c) => {
  const body = (await c.req.json()) as { playerId?: string };
  if (!body.playerId) return c.json({ error: 'Thiếu playerId' }, 400);
  const lobby = c.env.LOBBY.getByName('global-lobby');
  await lobby.cancelMatchmake(body.playerId);
  return c.json({ ok: true });
});

/* ================= Wallet & Rewards Vault ================= */

app.get('/api/wallet/:playerId', async (c) => {
  const playerId = c.req.param('playerId');
  const lobby = c.env.LOBBY.getByName('global-lobby');
  const wallet = await lobby.getWallet(playerId);
  return c.json({ wallet });
});

app.post('/api/wallet/checkin', async (c) => {
  const body = (await c.req.json()) as { playerId?: string };
  if (!body.playerId) return c.json({ error: 'Thiếu playerId' }, 400);
  const lobby = c.env.LOBBY.getByName('global-lobby');
  try {
    const res = await lobby.claimDailyCheckin(body.playerId);
    return c.json(res);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Lỗi điểm danh' }, 400);
  }
});

app.post('/api/wallet/quest-claim', async (c) => {
  const body = (await c.req.json()) as { playerId?: string; questId?: string };
  if (!body.playerId || !body.questId) return c.json({ error: 'Thiếu dữ liệu' }, 400);
  const lobby = c.env.LOBBY.getByName('global-lobby');
  try {
    const wallet = await lobby.claimQuest(body.playerId, body.questId);
    return c.json({ wallet });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Lỗi nhận thưởng' }, 400);
  }
});

app.post('/api/wallet/buy', async (c) => {
  const body = (await c.req.json()) as { playerId?: string; itemId?: string };
  if (!body.playerId || !body.itemId) return c.json({ error: 'Thiếu dữ liệu' }, 400);
  const lobby = c.env.LOBBY.getByName('global-lobby');
  try {
    const wallet = await lobby.buyShopItem(body.playerId, body.itemId);
    return c.json({ wallet });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Không mua được vật phẩm' }, 400);
  }
});

app.post('/api/wallet/equip', async (c) => {
  const body = (await c.req.json()) as { playerId?: string; slot?: CosmeticSlot; itemId?: string };
  if (!body.playerId || !body.slot || !body.itemId) return c.json({ error: 'Thiếu dữ liệu' }, 400);
  const lobby = c.env.LOBBY.getByName('global-lobby');
  try {
    const wallet = await lobby.equipItem(body.playerId, body.slot, body.itemId);
    return c.json({ wallet });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Không trang bị được' }, 400);
  }
});

app.post('/api/wallet/chest', async (c) => {
  const body = (await c.req.json()) as { playerId?: string };
  if (!body.playerId) return c.json({ error: 'Thiếu playerId' }, 400);
  const lobby = c.env.LOBBY.getByName('global-lobby');
  try {
    const res = await lobby.openMysteryChest(body.playerId);
    return c.json(res);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Không mở được rương' }, 400);
  }
});

app.post('/api/wallet/reward-game', async (c) => {
  const body = (await c.req.json()) as {
    playerId?: string;
    outcome?: 'win' | 'draw' | 'loss' | 'puzzle';
    flips?: number;
  };
  if (!body.playerId || !body.outcome) return c.json({ error: 'Thiếu dữ liệu' }, 400);
  const lobby = c.env.LOBBY.getByName('global-lobby');
  const wallet = await lobby.grantGameReward(body.playerId, body.outcome, body.flips ?? 0);
  return c.json({ wallet });
});

app.post('/api/wallet/activate-plan', async (c) => {
  const body = (await c.req.json()) as {
    playerId?: string;
    plan?: 'pro-monthly' | 'pro-yearly' | 'ad-free';
  };
  if (!body.playerId || !body.plan) return c.json({ error: 'Thiếu dữ liệu' }, 400);
  const lobby = c.env.LOBBY.getByName('global-lobby');
  try {
    const wallet = await lobby.activatePlan(body.playerId, body.plan);
    return c.json({ wallet });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Không kích hoạt được gói' }, 400);
  }
});

app.post('/api/auth/login', async (c) => {
  const body = (await c.req.json()) as {
    username?: string;
    pin?: string;
    currentPlayerId?: string;
    name?: string;
    avatarColor?: string;
  };
  if (!body.username || !body.pin) {
    return c.json({ error: 'Cần nhập tên tài khoản và mã PIN.' }, 400);
  }
  const lobby = c.env.LOBBY.getByName('global-lobby');
  try {
    const res = await lobby.loginAccount({
      username: body.username,
      pin: body.pin,
      currentPlayerId: body.currentPlayerId,
      name: body.name,
      avatarColor: body.avatarColor,
    });
    return c.json(res);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Đăng nhập thất bại.' }, 401);
  }
});

app.post('/api/auth/change-pin', async (c) => {
  const body = (await c.req.json()) as {
    username?: string;
    oldPin?: string;
    newPin?: string;
  };
  if (!body.username || !body.oldPin || !body.newPin) {
    return c.json({ error: 'Cần nhập tài khoản, mã PIN cũ và mã PIN mới.' }, 400);
  }
  const lobby = c.env.LOBBY.getByName('global-lobby');
  try {
    const res = await lobby.changeAccountPin({
      username: body.username,
      oldPin: body.oldPin,
      newPin: body.newPin,
    });
    return c.json(res);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Đổi mã PIN thất bại.' }, 400);
  }
});

app.post('/api/admin/cleanup-e2e', async (c) => {
  const lobby = c.env.LOBBY.getByName('global-lobby');
  const cleaned = await lobby.cleanupTestData();
  return c.json({ ok: true, ...cleaned });
});

/* ================= Tournaments ================= */

app.get('/api/tournaments', async (c) => {
  const playerId = c.req.query('playerId');
  const lobby = c.env.LOBBY.getByName('global-lobby');
  const tournaments = await lobby.listTournaments(playerId);
  return c.json({ tournaments });
});

app.post('/api/tournaments/:id/join', async (c) => {
  const id = c.req.param('id');
  const body = (await c.req.json()) as { playerId?: string; name?: string; elo?: number };
  if (!body.playerId || !body.name) return c.json({ error: 'Thiếu playerId hoặc name' }, 400);
  const lobby = c.env.LOBBY.getByName('global-lobby');
  const tournaments = await lobby.joinTournament(id, {
    id: body.playerId,
    name: body.name,
    elo: body.elo ?? 1200,
  });
  return c.json({ tournaments });
});

app.post('/api/tournaments/:id/play', async (c) => {
  const id = c.req.param('id');
  const body = (await c.req.json()) as {
    playerId?: string;
    name?: string;
    elo?: number;
    avatarColor?: string;
  };
  if (!body.playerId || !body.name) return c.json({ error: 'Thiếu playerId hoặc name' }, 400);
  const lobby = c.env.LOBBY.getByName('global-lobby');
  try {
    const res = await lobby.findTournamentMatch(id, {
      id: body.playerId,
      name: body.name,
      elo: body.elo ?? 1200,
      avatarColor: body.avatarColor ?? '#b33724',
    });
    return c.json(res);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Lỗi ghép trận giải đấu' }, 400);
  }
});

app.get('/ws/lobby', async (c) => {
  const lobby = c.env.LOBBY.getByName('global-lobby');
  return lobby.fetch(c.req.raw);
});

app.get('/ws/room/:code', async (c) => {
  const code = c.req.param('code').trim().toUpperCase();
  if (!/^[A-Z0-9]{4,10}$/.test(code)) {
    return c.json({ error: 'Mã phòng không hợp lệ.' }, 400);
  }
  const room = c.env.GAME_ROOM.getByName(code);
  return room.fetch(c.req.raw);
});

app.all('*', async (c) => {
  if (c.env.ASSETS) {
    return c.env.ASSETS.fetch(c.req.raw);
  }
  return c.text('Not Found', 404);
});

export default app;

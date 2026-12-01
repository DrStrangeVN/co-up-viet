import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameRoomDO } from '../src/room-do.js';
import { LobbyDO, type MatchResultInput } from '../src/lobby-do.js';
import { runtime, Socket } from './helpers/runtime.js';

const join = (id: string) => ({ type: 'join', playerId: id, name: id, elo: 1200, avatarColor: '#333' });
const input: MatchResultInput = {
  matchId: 'match-1', roomCode: 'ABC123', redId: 'red', redName: 'Đỏ', blackId: 'black', blackName: 'Đen',
  winner: 'red', reason: 'Xin thua', movesCount: 4, timeControl: 'rapid10', revealMode: 'capturer', matchType: 'ranked',
};

async function setup(timeControl: 'rapid10' | 'unlimited' = 'rapid10', matchType: 'casual' | 'ranked' = 'casual') {
  const lobbyRuntime = runtime();
  const lobby = new LobbyDO(lobbyRuntime.ctx, {} as any);
  await lobbyRuntime.ready();
  if (matchType === 'ranked') {
    for (const id of ['red', 'black']) for (let i = 0; i < 3; i++) await lobby.recordNormalGame(id);
  }
  const roomRuntime = runtime();
  const room = new GameRoomDO(roomRuntime.ctx, { LOBBY: { getByName: () => lobby } } as any);
  await roomRuntime.ready();
  await room.initRoom({ code: 'ABC123', hostName: 'Đỏ', hostElo: 1200, timeControl, matchType, revealMode: 'capturer', isPublic: true });
  const send = (socket: Socket, msg: unknown) => room.webSocketMessage(socket as any, JSON.stringify(msg));
  const tokens = new Map<string, string>();
  const add = async (id: string) => {
    const socket = new Socket(); roomRuntime.sockets.push(socket);
    const existing = roomRuntime.sockets.find((other) => other.state?.[other.state.yourSeat]?.playerId === id);
    await send(socket, { ...join(id), seatToken: existing?.state?.seatToken }); return socket;
  };
  const red = await add('red');
  const black = await add('black');
  return { room, lobby, roomRuntime, lobbyRuntime, red, black, send, add };
}

afterEach(() => vi.useRealTimers());

describe('Room lifecycle and result persistence', () => {
  it('keeps the player connected when an older tab closes after reconnect', async () => {
    const env = await setup();
    const reconnected = await env.add('red');
    env.red.close(); await env.room.webSocketClose(env.red as any);
    expect(reconnected.state.red.connected).toBe(true);
    expect(reconnected.state.red.disconnectDeadline).toBeNull();
    reconnected.close(); await env.room.webSocketClose(reconnected as any);
    expect(env.black.state.red.connected).toBe(false);
    expect(env.black.state.red.disconnectDeadline).toBeGreaterThan(Date.now());
  });

  it('denies an outsider who knows a public player ID and keeps seat tokens private', async () => {
    const env = await setup();
    const attacker = new Socket(); env.roomRuntime.sockets.push(attacker);
    await env.send(attacker, join('red'));
    expect(attacker.messages.at(-1).code).toBe('SEAT_TOKEN_REQUIRED');
    expect(attacker.deserializeAttachment().seat).toBe('spectator');
    const spectator = new Socket(); env.roomRuntime.sockets.push(spectator);
    await env.send(spectator, { ...join('viewer'), preferSide: 'spectator' });
    expect(spectator.state.seatToken).toBeUndefined();
    expect(JSON.stringify(env.black.messages)).not.toContain(env.red.state.seatToken);
    expect(JSON.stringify(spectator.messages)).not.toContain(env.red.state.seatToken);
  });

  it('can reconnect using a token saved before the first snapshot was received', async () => {
    const env = await setup();
    const rt = runtime();
    const room = new GameRoomDO(rt.ctx, { LOBBY: { getByName: () => env.lobby } } as any);
    await rt.ready();
    await room.initRoom({ code: 'FIRST1', hostName: 'Host', hostElo: 1200, timeControl: 'unlimited', revealMode: 'flip', isPublic: true });
    const token = 'a'.repeat(64);
    const first = new Socket(); rt.sockets.push(first);
    first.send = () => {}; // The initial server snapshot is lost in transit.
    await room.webSocketMessage(first as any, JSON.stringify({ ...join('host'), seatToken: token }));
    const next = new Socket(); rt.sockets.push(next);
    await room.webSocketMessage(next as any, JSON.stringify({ ...join('host'), seatToken: token }));
    expect(next.state.yourSeat).toBe('red');
    expect(next.state.seatToken).toBe(token);
  });

  it('requires a capability for a legacy occupied seat while preserving the established socket', async () => {
    const env = await setup();
    const stored = JSON.parse((env.roomRuntime.db.prepare("SELECT v FROM kv WHERE k = 'room'").get() as { v: string }).v);
    delete stored.seatTokens;
    env.roomRuntime.db.prepare("UPDATE kv SET v = ? WHERE k = 'room'").run(JSON.stringify(stored));
    const restarted = new GameRoomDO(env.roomRuntime.ctx, { LOBBY: { getByName: () => env.lobby } } as any);
    await env.roomRuntime.ready();
    const outsider = new Socket(); env.roomRuntime.sockets.push(outsider);
    await restarted.webSocketMessage(outsider as any, JSON.stringify(join('red')));
    expect(outsider.messages.at(-1).code).toBe('SEAT_TOKEN_REQUIRED');
    await restarted.webSocketMessage(env.red as any, JSON.stringify(join('red')));
    expect(env.red.state.yourSeat).toBe('red');
    expect(env.red.state.seatToken).toHaveLength(36);
  });

  it('preserves settled Elo if a profile RPC returns after the clock deadline', async () => {
    vi.useFakeTimers();
    const env = await setup('rapid10', 'ranked');
    const readRating = env.lobby.getPlayerModeSeatRating.bind(env.lobby);
    vi.spyOn(env.lobby, 'getPlayerModeSeatRating').mockImplementationOnce(async (...args) => {
      const oldRating = await readRating(...args);
      vi.setSystemTime(Date.now() + 600_001);
      return oldRating;
    });
    const reconnect = await env.add('red');
    expect(reconnect.state.game.over).toBe(true);
    expect(reconnect.state.red.elo).toBe(1180);
    expect(reconnect.state.eloSummary.red.newElo).toBe(1180);
  });

  it('publishes an expired ranked result even when the joining player is rejected as locked', async () => {
    vi.useFakeTimers();
    const env = await setup('rapid10', 'ranked');
    const readRating = env.lobby.getPlayerModeSeatRating.bind(env.lobby);
    vi.spyOn(env.lobby, 'getPlayerModeSeatRating').mockImplementationOnce(async (...args) => {
      const rating = await readRating(...args);
      vi.setSystemTime(Date.now() + 600_001);
      return rating;
    });
    const outsider = new Socket(); env.roomRuntime.sockets.push(outsider);
    await env.send(outsider, join('new-locked-player'));
    expect(outsider.messages.at(-1).code).toBe('RANKED_LOCKED');
    expect(env.red.state.game.over).toBe(true);
    expect(env.red.state.eloSummary.rated).toBe(true);
    expect(await env.lobby.listPublicRooms()).toEqual([]);
  });

  it('does not extend the grace period on duplicate close/error events', async () => {
    vi.useFakeTimers();
    const env = await setup('unlimited');
    env.red.close(); await env.room.webSocketClose(env.red as any);
    const deadline = env.black.state.red.disconnectDeadline;
    vi.setSystemTime(Date.now() + 10_000);
    await env.room.webSocketClose(env.red as any);
    expect(env.black.state.red.disconnectDeadline).toBe(deadline);
  });

  it('rejects malformed frames and identity switching without losing the current seat', async () => {
    const env = await setup();
    for (const msg of [null, [], { type: 'join', playerId: 'x' }, { type: 'chat', text: {} }, { type: 'move', fromR: -1 }, { type: 'respond_draw', accept: 'yes' }]) {
      await env.send(env.red, msg);
      expect(env.red.messages.at(-1).type).toBe('error');
    }
    await env.send(env.red, join('another-player'));
    expect(env.red.messages.at(-1).code).toBe('ALREADY_JOINED');
    expect(env.red.deserializeAttachment().playerId).toBe('red');
  });

  it('releases a waiting seat when the only connection closes', async () => {
    const env = await setup();
    await env.send(env.black, { type: 'resign' });
    const fresh = runtime();
    const room = new GameRoomDO(fresh.ctx, { LOBBY: { getByName: () => env.lobby } } as any);
    await fresh.ready();
    await room.initRoom({ code: 'WAIT12', hostName: 'Host', hostElo: 1200, timeControl: 'rapid10', revealMode: 'flip', isPublic: true });
    const socket = new Socket(); fresh.sockets.push(socket);
    await room.webSocketMessage(socket as any, JSON.stringify(join('host')));
    socket.close(); await room.webSocketClose(socket as any);
    expect((await room.getSummary())?.playersCount).toBe(0);
  });

  it('adjudicates a clock that expired before a draw acceptance', async () => {
    vi.useFakeTimers();
    const env = await setup();
    await env.send(env.red, { type: 'offer_draw' });
    vi.setSystemTime(Date.now() + 600_001);
    await env.send(env.black, { type: 'respond_draw', accept: true });
    expect(env.black.state.game.winner).toBe('black');
    expect(env.black.state.game.winReason).toContain('hết thời gian');
  });

  it('does not revive a disconnected seat by reconnecting after the grace deadline', async () => {
    vi.useFakeTimers();
    const env = await setup('unlimited');
    env.red.close(); await env.room.webSocketClose(env.red as any);
    vi.setSystemTime(Date.now() + 60_001);
    const reconnected = await env.add('red');
    expect(reconnected.state.game.over).toBe(true);
    expect(reconnected.state.game.winner).toBe('black');
  });

  it('uses the first elapsed deadline even when the alarm is delayed', async () => {
    vi.useFakeTimers();
    const env = await setup();
    env.black.close(); await env.room.webSocketClose(env.black as any);
    vi.setSystemTime(Date.now() + 700_000);
    await env.room.alarm();
    expect(env.red.state.game.winner).toBe('red');
    expect(env.red.state.game.winReason).toContain('mất kết nối');
  });

  it('retries the same result after a lost RPC response without paying twice, including after restart', async () => {
    const env = await setup();
    const record = env.lobby.recordMatchResult.bind(env.lobby);
    const spy = vi.spyOn(env.lobby, 'recordMatchResult').mockImplementationOnce(async (value) => {
      await record(value); throw new Error('Response lost after commit');
    });
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await env.send(env.black, { type: 'resign' });
    expect(env.red.state.eloSummary).toBeNull();
    expect(env.roomRuntime.alarm).not.toBeNull();
    await env.send(env.red, { type: 'rematch' });
    // The next message retries pending settlement before acting on the rematch.
    expect((await env.lobby.getPlayerProfile('red')).normalGamesPlayed).toBe(1);
    const reloaded = new GameRoomDO(env.roomRuntime.ctx, { LOBBY: { getByName: () => env.lobby } } as any);
    await env.roomRuntime.ready(); await reloaded.alarm();
    expect(spy.mock.calls[0][0].matchId).toBe(spy.mock.calls[1][0].matchId);
    expect((await env.lobby.getPlayerProfile('red')).normalGamesPlayed).toBe(1);
    expect(env.red.state.eloSummary?.rated).toBe(false);
    log.mockRestore();
  });

  it('swaps seats only after both rematch votes and starts a separate result', async () => {
    const env = await setup();
    const firstId = env.red.state.matchId;
    await env.send(env.black, { type: 'resign' });
    await Promise.all([env.send(env.red, { type: 'rematch' }), env.send(env.black, { type: 'rematch' })]);
    expect(env.red.state.matchId).not.toBe(firstId);
    expect(env.red.state.yourSeat).toBe('black');
    expect(env.black.state.yourSeat).toBe('red');
    expect(env.red.state.game.log).toHaveLength(0);
    await env.send(env.red, { type: 'resign' });
    expect((await env.lobby.getPlayerProfile('red')).normalGamesPlayed).toBe(2);
    expect(env.lobbyRuntime.db.prepare('SELECT id FROM matches').all()).toHaveLength(2);
  });

  it('retries lobby synchronization and keeps REST/WS listings consistent', async () => {
    const env = await setup();
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(env.lobby, 'upsertRoom').mockRejectedValueOnce(new Error('Lobby unavailable'));
    await env.send(env.black, { type: 'resign' });
    expect((await env.lobby.listPublicRooms())).toHaveLength(1);
    await env.room.alarm();
    expect((await env.lobby.listPublicRooms())).toHaveLength(0);
    log.mockRestore();
  });

  it('caches ranked settlement and rolls back all writes if a wallet update fails', async () => {
    const env = await setup();
    const result = await env.lobby.recordMatchResult(input);
    const wallet = await env.lobby.getWallet('red');
    expect(await env.lobby.recordMatchResult(input)).toEqual(result);
    expect((await env.lobby.getWallet('red')).coins).toBe(wallet.coins);
    expect((await env.lobby.getPlayerProfile('red')).ratings.co_up.elo).toBe(1220);
    expect((await env.lobby.getPlayerProfile('red')).ratings.co_tuong.elo).toBe(1200);
    const sql = env.lobbyRuntime.ctx.storage.sql;
    const exec = sql.exec.bind(sql);
    const fail = vi.spyOn(sql, 'exec').mockImplementation((query: any, ...bindings: any[]) => {
      if (query.includes('UPDATE player_wallets')) throw new Error('Injected SQL error');
      return exec(query, ...bindings);
    });
    await expect(env.lobby.recordMatchResult({ ...input, matchId: 'failed-match' })).rejects.toThrow('Injected SQL error');
    fail.mockRestore();
    expect(env.lobbyRuntime.db.prepare('SELECT id FROM matches WHERE id = ?').all('failed-match')).toHaveLength(0);
    expect(await env.lobby.recordMatchResult({ ...input, matchId: 'failed-match' })).toBeDefined();
  });
});


describe('Matchmaking assignments', () => {
  it('returns the same ranked room to both pollers, including after lobby restart', async () => {
    const store = runtime();
    const roomStub = { initRoom: vi.fn(async () => {}) };
    const env = { GAME_ROOM: { getByName: () => roomStub } } as any;
    const observer = new Socket(); store.sockets.push(observer);
    const lobby = new LobbyDO(store.ctx, env); await store.ready();
    for (const id of ['a', 'b']) for (let i = 0; i < 3; i++) await lobby.recordNormalGame(id);
    const ticket = (id: string) => ({ playerId: id, name: id, elo: 1200, avatarColor: '#333', gameMode: 'co_up' as const, timeControl: 'rapid10' as const, revealMode: 'flip' as const });
    expect((await lobby.enqueueMatchmake(ticket('a'))).status).toBe('queued');
    const second = await lobby.enqueueMatchmake(ticket('b'));
    expect(second.status).toBe('matched');
    expect(await lobby.enqueueMatchmake(ticket('a'))).toEqual(second);
    const restarted = new LobbyDO(store.ctx, env); await store.ready();
    expect(await restarted.enqueueMatchmake(ticket('a'))).toEqual(second);
    expect(roomStub.initRoom).toHaveBeenCalledTimes(1);
    expect(observer.messages.some((message) => message.type === 'match_found')).toBe(false);
    expect(JSON.stringify(observer.messages)).not.toContain(second.status === 'matched' ? second.roomCode : 'no-room');
  });
});

import { DurableObject } from 'cloudflare:workers';
import {
  TIME_CONTROLS,
  applyMove,
  createInitialGameState,
  otherSide,
  sanitizeStateForViewer,
  sideName,
  type ChatMessage,
  type ClientMessage,
  type GameMode,
  type GameState,
  type MatchEloSummary,
  type MatchReplayInitialPiece,
  type MatchReplayMove,
  type MatchReplayPayload,
  type MatchType,
  type RevealMode,
  type RoomSeatInfo,
  type RoomSnapshotPayload,
  type ServerMessage,
  type Side,
  type TimeControlId,
  type ViewerRole,
} from '@co-up/game-core';
import type { Env } from './env.js';
import { isClientMessage } from './room-protocol.js';

interface PersistedRoomState {
  code: string;
  hostName: string;
  hostElo: number;
  gameMode?: GameMode;
  matchType?: MatchType;
  timeControl: TimeControlId;
  revealMode: RevealMode;
  isPublic: boolean;
  tournamentId?: string;
  status: 'waiting' | 'playing' | 'finished';
  red: RoomSeatInfo | null;
  black: RoomSeatInfo | null;
  redTimeMs: number;
  blackTimeMs: number;
  lastTickAt: number;
  drawOfferBy: Side | null;
  rematchVotes: { red: boolean; black: boolean };
  resultRecorded: boolean;
  matchId?: string;
  lobbySyncPending?: boolean;
  seatTokens?: Partial<Record<Side, string>>;
  reservedSeats?: { red: string; black: string };
  eloSummary?: MatchEloSummary | null;
  game: GameState;
  replayInitialPieces?: MatchReplayInitialPiece[];
  replayMoves?: MatchReplayMove[];
  chat: ChatMessage[];
}

interface WsAttachment {
  playerId: string;
  name: string;
  seat: ViewerRole;
}

const DISCONNECT_GRACE_MS = 60_000;

export class GameRoomDO extends DurableObject<Env> {
  private room: PersistedRoomState | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS kv (
          k TEXT PRIMARY KEY,
          v TEXT NOT NULL
        );
      `);
      const rows = this.ctx.storage.sql
        .exec<{ v: string }>(`SELECT v FROM kv WHERE k = 'room'`)
        .toArray();
      if (rows.length > 0) {
        this.room = JSON.parse(rows[0].v) as PersistedRoomState;
        this.room.matchId ??= crypto.randomUUID();
        this.room.seatTokens ??= {};
        for (const side of ['red', 'black'] as const) {
          if (this.room[side]) this.room.seatTokens[side] ??= crypto.randomUUID();
        }
        this.saveRoom();
      }
    });
  }

  private normalizeMode(): GameMode {
    return this.room?.gameMode ?? 'co_up';
  }

  private normalizeMatchType(): MatchType {
    if (this.room?.matchType) return this.room.matchType;
    return this.room?.tournamentId ? 'swiss' : 'casual';
  }

  private saveRoom(): void {
    if (!this.room) return;
    this.ctx.storage.sql.exec(
      `INSERT INTO kv (k, v) VALUES ('room', ?)
       ON CONFLICT(k) DO UPDATE SET v = excluded.v`,
      JSON.stringify(this.room),
    );
  }

  private snapshotInitialPieces(game: GameState): MatchReplayInitialPiece[] {
    return game.pieces.map((p) => ({
      id: p.id,
      side: p.side,
      row: p.row,
      col: p.col,
      posType: p.posType,
      faceDown: p.faceDown,
      type: p.faceDown ? null : p.type,
    }));
  }

  private createFreshRoom(opts: {
    code: string;
    hostName: string;
    hostElo: number;
    gameMode?: GameMode;
    matchType?: MatchType;
    timeControl: TimeControlId;
    revealMode: RevealMode;
    isPublic: boolean;
    tournamentId?: string;
    reservedSeats?: { red: string; black: string };
  }): PersistedRoomState {
    const tc = TIME_CONTROLS[opts.timeControl] ?? TIME_CONTROLS.rapid10;
    const gameMode: GameMode = opts.gameMode ?? 'co_up';
    const revealMode: RevealMode = gameMode === 'co_tuong' ? 'flip' : opts.revealMode;
    const matchType: MatchType = opts.matchType ?? (opts.tournamentId ? 'swiss' : 'casual');
    const game = createInitialGameState(revealMode, undefined, 'red', gameMode);
    return {
      code: opts.code,
      hostName: opts.hostName,
      hostElo: opts.hostElo,
      gameMode,
      matchType,
      timeControl: opts.timeControl,
      revealMode,
      isPublic: opts.isPublic,
      tournamentId: opts.tournamentId,
      status: 'waiting',
      red: null,
      black: null,
      redTimeMs: tc.initialMs,
      blackTimeMs: tc.initialMs,
      lastTickAt: Date.now(),
      drawOfferBy: null,
      rematchVotes: { red: false, black: false },
      resultRecorded: false,
      matchId: crypto.randomUUID(),
      seatTokens: {},
      reservedSeats: opts.reservedSeats,
      eloSummary: null,
      game,
      replayInitialPieces: this.snapshotInitialPieces(game),
      replayMoves: [],
      chat: [],
    };
  }

  async initRoom(opts: {
    code: string;
    hostName: string;
    hostElo: number;
    gameMode?: GameMode;
    matchType?: MatchType;
    timeControl: TimeControlId;
    revealMode: RevealMode;
    isPublic: boolean;
    tournamentId?: string;
    reservedSeats?: { red: string; black: string };
  }): Promise<void> {
    if (!this.room) {
      this.room = this.createFreshRoom(opts);
      this.saveRoom();
    }
  }

  async getSummary(): Promise<{
    code: string;
    status: string;
    gameMode: GameMode;
    matchType: MatchType;
    timeControl: TimeControlId;
    revealMode: RevealMode;
    playersCount: number;
  } | null> {
    if (!this.room) return null;
    return {
      code: this.room.code,
      status: this.room.status,
      gameMode: this.normalizeMode(),
      matchType: this.normalizeMatchType(),
      timeControl: this.room.timeControl,
      revealMode: this.room.revealMode,
      playersCount: (this.room.red ? 1 : 0) + (this.room.black ? 1 : 0),
    };
  }

  private countSpectators(): number {
    let n = 0;
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as WsAttachment | null;
      if (ws.readyState === WebSocket.OPEN && att?.playerId && att.seat === 'spectator') n++;
    }
    return n;
  }

  private async syncLobby(): Promise<void> {
    if (!this.room) return;
    this.room.lobbySyncPending = true;
    this.saveRoom();
    await this.scheduleNextAlarm();
    const lobby = this.env.LOBBY.getByName('global-lobby');
    try {
      await lobby.upsertRoom({
        code: this.room.code,
        hostName: this.room.red?.name ?? this.room.hostName,
        hostElo: this.room.red?.elo ?? this.room.hostElo,
        gameMode: this.normalizeMode(),
        matchType: this.normalizeMatchType(),
        timeControl: this.room.timeControl,
        revealMode: this.room.revealMode,
        isPublic: this.room.isPublic,
        tournamentId: this.room.tournamentId,
        status: this.room.status,
        playersCount: (this.room.red ? 1 : 0) + (this.room.black ? 1 : 0),
        spectatorsCount: this.countSpectators(),
      });
      this.room.lobbySyncPending = false;
      this.saveRoom();
      await this.scheduleNextAlarm();
    } catch (error) {
      console.error('Lobby sync will be retried', this.room.code, error);
      await this.scheduleNextAlarm();
    }
  }

  private applyElapsedClock(now: number): boolean {
    if (!this.room || this.room.status !== 'playing' || this.room.game.over) return false;
    if (this.room.timeControl === 'unlimited') {
      this.room.lastTickAt = now;
      return false;
    }

    const elapsed = Math.max(0, now - this.room.lastTickAt);
    this.room.lastTickAt = now;

    if (this.room.game.turn === 'red') {
      this.room.redTimeMs = Math.max(0, this.room.redTimeMs - elapsed);
      if (this.room.redTimeMs === 0) {
        this.room.game.over = true;
        this.room.game.winner = 'black';
        this.room.game.winReason = 'Đỏ hết thời gian — Đen thắng.';
        this.room.status = 'finished';
        return true;
      }
    } else {
      this.room.blackTimeMs = Math.max(0, this.room.blackTimeMs - elapsed);
      if (this.room.blackTimeMs === 0) {
        this.room.game.over = true;
        this.room.game.winner = 'red';
        this.room.game.winReason = 'Đen hết thời gian — Đỏ thắng.';
        this.room.status = 'finished';
        return true;
      }
    }
    return false;
  }

  private applyExpiredDeadlines(now: number): boolean {
    if (!this.room || this.room.status !== 'playing' || this.room.game.over) return false;
    const room = this.room;
    const remaining = room.game.turn === 'red' ? room.redTimeMs : room.blackTimeMs;
    const clockDeadline = room.timeControl === 'unlimited' ? Infinity : room.lastTickAt + remaining;
    const disconnected = (['red', 'black'] as const)
      .filter((side) => room[side] && !room[side]!.connected && room[side]!.disconnectDeadline != null)
      .sort((a, b) => room[a]!.disconnectDeadline! - room[b]!.disconnectDeadline!)[0];
    const disconnectDeadline = disconnected ? room[disconnected]!.disconnectDeadline! : Infinity;
    if (disconnected && disconnectDeadline <= now && disconnectDeadline < clockDeadline) {
      this.applyElapsedClock(disconnectDeadline);
      room.game.over = true;
      room.game.winner = otherSide(disconnected);
      room.game.winReason = `${sideName(disconnected)} mất kết nối quá 60 giây — ${sideName(otherSide(disconnected))} thắng.`;
      room.status = 'finished';
      return true;
    }
    // Leave the running clock anchored until a legal move or state snapshot commits it.
    return clockDeadline <= now ? this.applyElapsedClock(now) : false;
  }

  private async scheduleNextAlarm(): Promise<void> {
    if (!this.room) return;
    const deadlines: number[] = [];

    if (this.room.status === 'playing' && !this.room.game.over) {
      if (this.room.timeControl !== 'unlimited') {
        const remaining =
          this.room.game.turn === 'red' ? this.room.redTimeMs : this.room.blackTimeMs;
        deadlines.push(Math.max(Date.now() + 1, this.room.lastTickAt + remaining));
      }
      if (this.room.red && !this.room.red.connected && this.room.red.disconnectDeadline) {
        deadlines.push(this.room.red.disconnectDeadline);
      }
      if (this.room.black && !this.room.black.connected && this.room.black.disconnectDeadline) {
        deadlines.push(this.room.black.disconnectDeadline);
      }
    }

    if (this.room.lobbySyncPending || (this.room.game.over && !this.room.resultRecorded && this.room.red && this.room.black)) {
      deadlines.push(Date.now() + 5_000);
    }

    if (deadlines.length > 0) {
      await this.ctx.storage.setAlarm(Math.min(...deadlines));
    } else {
      await this.ctx.storage.deleteAlarm();
    }
  }

  private async finalizeIfGameOver(): Promise<void> {
    if (!this.room || !this.room.game.over) return;
    this.room.status = 'finished';

    if (!this.room.resultRecorded && this.room.red && this.room.black) {
      this.room.matchId ??= crypto.randomUUID();
      this.saveRoom();
      await this.scheduleNextAlarm();
      try {
        const lobby = this.env.LOBBY.getByName('global-lobby');
        const replay: MatchReplayPayload | undefined =
          this.room.replayInitialPieces && this.room.replayInitialPieces.length > 0
            ? {
                version: 1,
                matchId: this.room.matchId,
                gameMode: this.normalizeMode(),
                revealMode: this.room.revealMode,
                initialTurn: 'red',
                initialPieces: this.room.replayInitialPieces,
                moves: this.room.replayMoves ?? [],
                finalPieces: this.room.game.pieces
                  .filter((p) => p.type !== null)
                  .map((p) => ({ id: p.id, type: p.type! })),
                winner: this.room.game.winner,
                winReason: this.room.game.winReason,
              }
            : undefined;
        const eloRes = await lobby.recordMatchResult({
          matchId: this.room.matchId,
          roomCode: this.room.code,
          tournamentId: this.room.tournamentId,
          gameMode: this.normalizeMode(),
          matchType: this.normalizeMatchType(),
          redId: this.room.red.playerId,
          redName: this.room.red.name,
          blackId: this.room.black.playerId,
          blackName: this.room.black.name,
          winner: this.room.game.winner,
          reason: this.room.game.winReason,
          movesCount: this.room.game.log.length,
          timeControl: this.room.timeControl,
          revealMode: this.room.revealMode,
          replay,
        });
        this.room.red.elo = eloRes.redElo;
        this.room.black.elo = eloRes.blackElo;
        this.room.eloSummary = eloRes.eloSummary;
        this.room.resultRecorded = true;
        this.saveRoom();
      } catch (error) {
        console.error('Match result will be retried', this.room.matchId, error);
      }
    }
  }

  private buildPayloadForSeat(seat: ViewerRole): RoomSnapshotPayload {
    const r = this.room!;
    return {
      code: r.code,
      matchId: r.matchId,
      tournamentId: r.tournamentId,
      gameMode: this.normalizeMode(),
      matchType: this.normalizeMatchType(),
      status: r.status,
      timeControl: r.timeControl,
      revealMode: r.revealMode,
      yourSeat: seat,
      seatToken: seat === 'spectator' ? undefined : r.seatTokens?.[seat],
      red: r.red,
      black: r.black,
      spectatorsCount: this.countSpectators(),
      redTimeMs: r.redTimeMs,
      blackTimeMs: r.blackTimeMs,
      lastTickAt: r.lastTickAt,
      drawOfferBy: r.drawOfferBy,
      rematchVotes: r.rematchVotes,
      game: sanitizeStateForViewer(r.game, seat),
      eloSummary: r.eloSummary ?? null,
      chat: r.chat.slice(-40),
    };
  }

  private broadcastState(): void {
    if (!this.room) return;
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as WsAttachment | null;
      const seat: ViewerRole = att?.seat ?? 'spectator';
      const msg: ServerMessage = {
        type: 'room_state',
        payload: this.buildPayloadForSeat(seat),
      };
      try {
        ws.send(JSON.stringify(msg));
      } catch {
        // ignore closed socket
      }
    }
  }

  private sendError(ws: WebSocket, message: string, code?: string): void {
    const msg: ServerMessage = { type: 'error', message, code };
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      // ignore
    }
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade') !== 'websocket') {
      if (!this.room) {
        return Response.json({ error: 'Room not found' }, { status: 404 });
      }
      return Response.json(this.buildPayloadForSeat('spectator'));
    }

    if (!this.room) {
      return Response.json(
        { error: 'Không tìm thấy phòng đấu hoặc phòng đã kết thúc.' },
        { status: 404 },
      );
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    const initialAtt: WsAttachment = {
      playerId: '',
      name: 'Khách',
      seat: 'spectator',
    };
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(initialAtt);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    // Lobby RPCs yield; keep room transitions ordered across those awaits.
    await this.ctx.blockConcurrencyWhile(() => this.handleMessage(ws, raw));
  }

  private async handleMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== 'string' || !this.room) return;

    let msg: ClientMessage;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!isClientMessage(parsed)) throw new Error('Invalid message');
      msg = parsed;
    } catch {
      this.sendError(ws, 'Dữ liệu gửi lên không hợp lệ.');
      return;
    }

    const now = Date.now();
    if (msg.type === 'ping') {
      const pong: ServerMessage = { type: 'pong', ts: msg.ts, serverNow: now };
      ws.send(JSON.stringify(pong));
      return;
    }

    const expired = this.applyExpiredDeadlines(now);
    if (expired || (this.room.game.over && !this.room.resultRecorded)) {
      await this.finalizeIfGameOver();
      this.saveRoom();
      await this.scheduleNextAlarm();
      this.broadcastState();
      await this.syncLobby();
      if (msg.type !== 'join') return;
    }

    if (msg.type === 'join') {
      const previous = ws.deserializeAttachment() as WsAttachment | null;
      if (previous?.playerId && previous.playerId !== msg.playerId) {
        this.sendError(ws, 'Kết nối đã gắn với một người chơi.', 'ALREADY_JOINED');
        return;
      }
      const existingSide = this.room.red?.playerId === msg.playerId ? 'red' :
        this.room.black?.playerId === msg.playerId ? 'black' : null;
      if (existingSide && !(previous?.playerId === msg.playerId && previous.seat === existingSide) &&
          (!this.room.seatTokens?.[existingSide] || msg.seatToken !== this.room.seatTokens[existingSide])) {
        this.sendError(ws, 'Thiếu khóa ghế. Hãy dùng thiết bị đã vào phòng hoặc vào xem với hồ sơ khác.', 'SEAT_TOKEN_REQUIRED');
        ws.close(1008, 'Seat token required');
        return;
      }
      const safeName = msg.name.trim().slice(0, 28) || 'Kỳ Thủ';
      const lobby = this.env.LOBBY.getByName('global-lobby');
      let seatRating: { elo: number; rankedGames: number; rankedUnlocked: boolean };
      try {
        seatRating = await lobby.getPlayerModeSeatRating(
          msg.playerId, this.normalizeMode(), safeName, msg.avatarColor || '#b33724',
        );
      } catch {
        this.sendError(ws, 'Chưa tải được hồ sơ. Hãy kết nối lại.', 'PROFILE_UNAVAILABLE');
        ws.close(1013, 'Profile unavailable');
        return;
      }
      // The RPC may have taken us beyond the original disconnect/clock deadline.
      if (this.applyExpiredDeadlines(Date.now())) {
        await this.finalizeIfGameOver();
        this.saveRoom();
        await this.scheduleNextAlarm();
        this.broadcastState();
        await this.syncLobby();
      }
      if (this.normalizeMatchType() === 'ranked' && !seatRating.rankedUnlocked && msg.preferSide !== 'spectator' &&
          this.room.red?.playerId !== msg.playerId && this.room.black?.playerId !== msg.playerId) {
        this.sendError(ws, 'Cần hoàn thành 3 ván thường trước khi đấu Ranked.', 'RANKED_LOCKED');
        return;
      }
      let seat: ViewerRole = 'spectator';

      if (this.room.red?.playerId === msg.playerId) {
        seat = 'red';
        this.room.red.connected = true;
        this.room.red.disconnectDeadline = null;
        this.room.red.name = safeName;
        if (!this.room.game.over) this.room.red.elo = seatRating.elo;
      } else if (this.room.black?.playerId === msg.playerId) {
        seat = 'black';
        this.room.black.connected = true;
        this.room.black.disconnectDeadline = null;
        this.room.black.name = safeName;
        if (!this.room.game.over) this.room.black.elo = seatRating.elo;
      } else if (msg.preferSide !== 'spectator') {
        if (this.room.reservedSeats) {
          if (this.room.reservedSeats.red === msg.playerId && !this.room.red) {
            seat = 'red';
            this.room.red = {
              playerId: msg.playerId,
              name: safeName,
              elo: seatRating.elo,
              avatarColor: msg.avatarColor || '#b33724',
              connected: true,
              disconnectDeadline: null,
            };
          } else if (this.room.reservedSeats.black === msg.playerId && !this.room.black) {
            seat = 'black';
            this.room.black = {
              playerId: msg.playerId,
              name: safeName,
              elo: seatRating.elo,
              avatarColor: msg.avatarColor || '#37332e',
              connected: true,
              disconnectDeadline: null,
            };
          }
        } else if (!this.room.red && (msg.preferSide === 'red' || !msg.preferSide)) {
          seat = 'red';
          this.room.red = {
            playerId: msg.playerId,
            name: safeName,
            elo: seatRating.elo,
            avatarColor: msg.avatarColor || '#b33724',
            connected: true,
            disconnectDeadline: null,
          };
        } else if (!this.room.black) {
          seat = 'black';
          this.room.black = {
            playerId: msg.playerId,
            name: safeName,
            elo: seatRating.elo,
            avatarColor: msg.avatarColor || '#37332e',
            connected: true,
            disconnectDeadline: null,
          };
        }
      }

      if (seat !== 'spectator') {
        this.room.seatTokens ??= {};
        this.room.seatTokens[seat] ??= msg.seatToken ?? crypto.randomUUID();
      }
      ws.serializeAttachment({
        playerId: msg.playerId,
        name: safeName,
        seat,
      } satisfies WsAttachment);

      if (this.room.red && this.room.black && this.room.status === 'waiting') {
        this.room.status = 'playing';
        this.room.lastTickAt = Date.now();
      }

      this.saveRoom();
      await this.scheduleNextAlarm();
      this.broadcastState();
      await this.syncLobby();
      return;
    }

    const att = ws.deserializeAttachment() as WsAttachment | null;
    if (!att?.playerId) {
      this.sendError(ws, 'Hãy vào phòng trước.', 'NOT_JOINED');
      return;
    }

    if (msg.type === 'chat') {
      const clean = msg.text.trim().slice(0, 140);
      if (!clean) return;
      const entry: ChatMessage = {
        id: `${now}-${Math.random().toString(36).slice(2, 7)}`,
        senderName: att.name,
        senderSide: att.seat,
        text: clean,
        ts: now,
      };
      this.room.chat = [...this.room.chat.slice(-49), entry];
      this.saveRoom();
      const packet: ServerMessage = { type: 'chat_message', payload: entry };
      const json = JSON.stringify(packet);
      for (const clientWs of this.ctx.getWebSockets()) {
        try {
          clientWs.send(json);
        } catch {
          // ignore
        }
      }
      return;
    }

    if (att.seat !== 'red' && att.seat !== 'black') {
      this.sendError(ws, 'Khán giả không thể thực hiện thao tác thi đấu.');
      return;
    }

    const seat = att.seat;

    if (msg.type === 'move') {
      if (this.room.status !== 'playing' || this.room.game.over) {
        this.sendError(ws, 'Ván đấu chưa bắt đầu hoặc đã kết thúc.');
        return;
      }
      if (this.room.game.turn !== seat) {
        this.sendError(ws, 'Chưa tới lượt của bạn.');
        return;
      }

      const timedOut = this.applyElapsedClock(now);
      if (timedOut) {
        await this.finalizeIfGameOver();
        this.saveRoom();
        await this.scheduleNextAlarm();
        this.broadcastState();
        await this.syncLobby();
        return;
      }

      const movingBefore = this.room.game.pieces.find(
        (p) => !p.captured && p.row === msg.fromR && p.col === msg.fromC,
      );
      const capBefore = this.room.game.pieces.find(
        (p) => !p.captured && p.row === msg.toR && p.col === msg.toC,
      );

      const res = applyMove(this.room.game, msg.fromR, msg.fromC, msg.toR, msg.toC);
      if (!res.ok) {
        this.sendError(ws, res.error, 'ILLEGAL_MOVE');
        return;
      }

      // Add Fischer increment to mover
      const tc = TIME_CONTROLS[this.room.timeControl] ?? TIME_CONTROLS.rapid10;
      if (this.room.timeControl !== 'unlimited') {
        if (seat === 'red') this.room.redTimeMs += tc.incrementMs;
        else this.room.blackTimeMs += tc.incrementMs;
      }

      const lastLog = res.state.log[res.state.log.length - 1];
      this.room.replayMoves ??= [];
      this.room.replayMoves.push({
        ply: res.state.log.length,
        side: seat,
        fromR: msg.fromR,
        fromC: msg.fromC,
        toR: msg.toR,
        toC: msg.toC,
        wasDown: Boolean(movingBefore?.faceDown),
        revealedType: movingBefore?.faceDown ? (lastLog?.revealedType ?? null) : null,
        capturedId: capBefore?.id ?? null,
        capturedWasDown: Boolean(capBefore?.faceDown),
        capturedType: capBefore
          ? !capBefore.faceDown || this.room.revealMode === 'flip'
            ? (capBefore.type ?? null)
            : null
          : null,
        notation: lastLog?.text ?? '',
      });

      this.room.game = res.state;
      this.room.drawOfferBy = null;
      this.room.lastTickAt = now;

      await this.finalizeIfGameOver();
      this.saveRoom();
      await this.scheduleNextAlarm();
      this.broadcastState();
      if (this.room.game.over) {
        await this.syncLobby();
      }
      return;
    }

    if (msg.type === 'offer_draw') {
      if (this.room.status !== 'playing' || this.room.game.over) return;
      this.room.drawOfferBy = seat;
      this.saveRoom();
      this.broadcastState();
      return;
    }

    if (msg.type === 'respond_draw') {
      if (this.room.status !== 'playing' || this.room.game.over) return;
      if (!this.room.drawOfferBy || this.room.drawOfferBy === seat) return;

      if (msg.accept) {
        this.room.game.over = true;
        this.room.game.winner = null;
        this.room.game.winReason = 'Hai bên đồng ý hòa.';
        this.room.drawOfferBy = null;
        await this.finalizeIfGameOver();
        this.saveRoom();
        await this.scheduleNextAlarm();
        this.broadcastState();
        await this.syncLobby();
      } else {
        this.room.drawOfferBy = null;
        this.saveRoom();
        this.broadcastState();
      }
      return;
    }

    if (msg.type === 'resign' || msg.type === 'leave_forfeit') {
      if (this.room.status !== 'playing' || this.room.game.over) return;
      const winner = otherSide(seat);
      this.room.game.over = true;
      this.room.game.winner = winner;
      this.room.game.winReason =
        msg.type === 'leave_forfeit'
          ? `${sideName(seat)} rời bàn giữa ván — xử thua và ${this.normalizeMatchType() === 'casual' ? 'kết thúc ván' : 'trừ Elo'}.`
          : `${sideName(seat)} xin thua — ${sideName(winner)} thắng.`;
      await this.finalizeIfGameOver();
      this.saveRoom();
      await this.scheduleNextAlarm();
      this.broadcastState();
      await this.syncLobby();
      return;
    }

    if (msg.type === 'rematch') {
      if (!this.room.game.over) return;
      if (!this.room.resultRecorded || !this.room.red?.connected || !this.room.black?.connected) {
        this.sendError(ws, 'Đợi ghi kết quả và cả hai người kết nối để tái đấu.', 'REMATCH_NOT_READY');
        return;
      }
      this.room.rematchVotes[seat] = true;
      if (this.room.rematchVotes.red && this.room.rematchVotes.black) {
        const tc = TIME_CONTROLS[this.room.timeControl] ?? TIME_CONTROLS.rapid10;
        // Swap sides on rematch for fairness
        const oldRed = this.room.red;
        const oldBlack = this.room.black;
        this.room.red = oldBlack;
        this.room.black = oldRed;
        const oldTokens = this.room.seatTokens;
        this.room.seatTokens = { red: oldTokens?.black ?? crypto.randomUUID(), black: oldTokens?.red ?? crypto.randomUUID() };

        // Update WebSocket attachments for swapped seats
        for (const clientWs of this.ctx.getWebSockets()) {
          const clientAtt = clientWs.deserializeAttachment() as WsAttachment | null;
          if (!clientAtt) continue;
          if (clientAtt.seat === 'red') clientAtt.seat = 'black';
          else if (clientAtt.seat === 'black') clientAtt.seat = 'red';
          clientWs.serializeAttachment(clientAtt);
        }

        const gm = this.normalizeMode();
        if (this.room.reservedSeats) {
          this.room.reservedSeats = {
            red: this.room.reservedSeats.black,
            black: this.room.reservedSeats.red,
          };
        }
        this.room.status = 'playing';
        this.room.redTimeMs = tc.initialMs;
        this.room.blackTimeMs = tc.initialMs;
        this.room.lastTickAt = now;
        this.room.drawOfferBy = null;
        this.room.rematchVotes = { red: false, black: false };
        this.room.resultRecorded = false;
        this.room.matchId = crypto.randomUUID();
        this.room.eloSummary = null;
        const nextGame = createInitialGameState(this.room.revealMode, undefined, 'red', gm);
        this.room.game = nextGame;
        this.room.replayInitialPieces = this.snapshotInitialPieces(nextGame);
        this.room.replayMoves = [];
        await this.scheduleNextAlarm();
        await this.syncLobby();
      }
      this.saveRoom();
      this.broadcastState();
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    await this.ctx.blockConcurrencyWhile(() => this.handleClose(ws));
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    ws.close(1011, 'Connection error');
    await this.webSocketClose(ws);
  }

  private async handleClose(ws: WebSocket): Promise<void> {
    if (!this.room) return;
    const att = ws.deserializeAttachment() as WsAttachment | null;
    if (!att?.playerId) return;
    const side = att.seat;
    if ((side === 'red' || side === 'black') && this.room[side]?.playerId === att.playerId) {
      const stillConnected = this.ctx.getWebSockets().some((client) => {
        const other = client.deserializeAttachment() as WsAttachment | null;
        return client !== ws && client.readyState === 1 && other?.playerId === att.playerId && other.seat === side;
      });
      if (!stillConnected) {
        if (this.room.status === 'waiting') {
          this.room[side] = null;
          if (this.room.seatTokens) delete this.room.seatTokens[side];
        } else {
          const player = this.room[side]!;
          player.connected = false;
          if (this.room.status === 'playing') {
            player.disconnectDeadline ??= Date.now() + DISCONNECT_GRACE_MS;
          }
          this.room.rematchVotes[side] = false;
        }
      }
    }
    this.saveRoom();
    await this.scheduleNextAlarm();
    this.broadcastState();
    await this.syncLobby();
  }

  async alarm(): Promise<void> {
    await this.ctx.blockConcurrencyWhile(async () => {
      if (!this.room) return;
      const changed = this.applyExpiredDeadlines(Date.now());
      if (changed || (this.room.game.over && !this.room.resultRecorded)) {
        await this.finalizeIfGameOver();
        this.saveRoom();
        this.broadcastState();
        await this.syncLobby();
      } else if (this.room.lobbySyncPending) {
        await this.syncLobby();
      }
      await this.scheduleNextAlarm();
    });
  }
}

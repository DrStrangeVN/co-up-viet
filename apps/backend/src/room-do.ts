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
  eloSummary?: MatchEloSummary | null;
  game: GameState;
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
  }): PersistedRoomState {
    const tc = TIME_CONTROLS[opts.timeControl] ?? TIME_CONTROLS.rapid10;
    const gameMode: GameMode = opts.gameMode ?? 'co_up';
    const revealMode: RevealMode = gameMode === 'co_tuong' ? 'flip' : opts.revealMode;
    const matchType: MatchType = opts.matchType ?? (opts.tournamentId ? 'swiss' : 'casual');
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
      eloSummary: null,
      game: createInitialGameState(revealMode, undefined, 'red', gameMode),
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
      if (att?.seat === 'spectator') n++;
    }
    return n;
  }

  private async syncLobby(): Promise<void> {
    if (!this.room) return;
    const lobby = this.env.LOBBY.getByName('global-lobby');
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

  private async scheduleNextAlarm(): Promise<void> {
    if (!this.room) return;
    const deadlines: number[] = [];

    if (this.room.status === 'playing' && !this.room.game.over) {
      if (this.room.timeControl !== 'unlimited') {
        const remaining =
          this.room.game.turn === 'red' ? this.room.redTimeMs : this.room.blackTimeMs;
        deadlines.push(this.room.lastTickAt + Math.max(500, remaining));
      }
      if (this.room.red && !this.room.red.connected && this.room.red.disconnectDeadline) {
        deadlines.push(this.room.red.disconnectDeadline);
      }
      if (this.room.black && !this.room.black.connected && this.room.black.disconnectDeadline) {
        deadlines.push(this.room.black.disconnectDeadline);
      }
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
      this.room.resultRecorded = true;
      this.saveRoom();
      const lobby = this.env.LOBBY.getByName('global-lobby');
      const eloRes = await lobby.recordMatchResult({
        matchId: `${this.room.code}-${Date.now()}`,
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
      });
      this.room.red.elo = eloRes.redElo;
      this.room.black.elo = eloRes.blackElo;
      this.room.eloSummary = eloRes.eloSummary;
      this.saveRoom();
    }
  }

  private buildPayloadForSeat(seat: ViewerRole): RoomSnapshotPayload {
    const r = this.room!;
    return {
      code: r.code,
      tournamentId: r.tournamentId,
      gameMode: this.normalizeMode(),
      matchType: this.normalizeMatchType(),
      status: r.status,
      timeControl: r.timeControl,
      revealMode: r.revealMode,
      yourSeat: seat,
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
    const url = new URL(request.url);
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
    if (typeof raw !== 'string' || !this.room) return;

    let msg: ClientMessage;
    try {
      msg = JSON.parse(raw) as ClientMessage;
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

    if (msg.type === 'join') {
      const safeName = msg.name.trim().slice(0, 28) || 'Kỳ Thủ';
      const lobby = this.env.LOBBY.getByName('global-lobby');
      const seatRating = await lobby.getPlayerModeSeatRating(
        msg.playerId,
        this.normalizeMode(),
        safeName,
        msg.avatarColor || '#b33724',
      );
      let seat: ViewerRole = 'spectator';

      if (this.room.red?.playerId === msg.playerId) {
        seat = 'red';
        this.room.red.connected = true;
        this.room.red.disconnectDeadline = null;
        this.room.red.name = safeName;
        this.room.red.elo = seatRating.elo;
      } else if (this.room.black?.playerId === msg.playerId) {
        seat = 'black';
        this.room.black.connected = true;
        this.room.black.disconnectDeadline = null;
        this.room.black.name = safeName;
        this.room.black.elo = seatRating.elo;
      } else if (msg.preferSide !== 'spectator') {
        if (!this.room.red && (msg.preferSide === 'red' || !msg.preferSide)) {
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

      ws.serializeAttachment({
        playerId: msg.playerId,
        name: safeName,
        seat,
      } satisfies WsAttachment);

      if (this.room.red && this.room.black && this.room.status === 'waiting') {
        this.room.status = 'playing';
        this.room.lastTickAt = now;
      }

      this.saveRoom();
      await this.scheduleNextAlarm();
      this.broadcastState();
      await this.syncLobby();
      return;
    }

    const att = ws.deserializeAttachment() as WsAttachment | null;
    if (!att) return;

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
      this.room.rematchVotes[seat] = true;
      if (this.room.rematchVotes.red && this.room.rematchVotes.black) {
        const tc = TIME_CONTROLS[this.room.timeControl] ?? TIME_CONTROLS.rapid10;
        // Swap sides on rematch for fairness
        const oldRed = this.room.red;
        const oldBlack = this.room.black;
        this.room.red = oldBlack;
        this.room.black = oldRed;

        // Update WebSocket attachments for swapped seats
        for (const clientWs of this.ctx.getWebSockets()) {
          const clientAtt = clientWs.deserializeAttachment() as WsAttachment | null;
          if (!clientAtt) continue;
          if (clientAtt.seat === 'red') clientAtt.seat = 'black';
          else if (clientAtt.seat === 'black') clientAtt.seat = 'red';
          clientWs.serializeAttachment(clientAtt);
        }

        const gm = this.normalizeMode();
        this.room.status = 'playing';
        this.room.redTimeMs = tc.initialMs;
        this.room.blackTimeMs = tc.initialMs;
        this.room.lastTickAt = now;
        this.room.drawOfferBy = null;
        this.room.rematchVotes = { red: false, black: false };
        this.room.resultRecorded = false;
        this.room.eloSummary = null;
        this.room.game = createInitialGameState(this.room.revealMode, undefined, 'red', gm);
        await this.scheduleNextAlarm();
        await this.syncLobby();
      }
      this.saveRoom();
      this.broadcastState();
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    if (!this.room) return;
    const att = ws.deserializeAttachment() as WsAttachment | null;
    if (!att) return;

    const now = Date.now();
    if (att.seat === 'red' && this.room.red?.playerId === att.playerId) {
      this.room.red.connected = false;
      this.room.red.disconnectDeadline = now + DISCONNECT_GRACE_MS;
    } else if (att.seat === 'black' && this.room.black?.playerId === att.playerId) {
      this.room.black.connected = false;
      this.room.black.disconnectDeadline = now + DISCONNECT_GRACE_MS;
    }
    this.saveRoom();
    await this.scheduleNextAlarm();
    this.broadcastState();
    await this.syncLobby();
  }

  async alarm(): Promise<void> {
    if (!this.room || this.room.status !== 'playing' || this.room.game.over) return;
    const now = Date.now();

    let changed = this.applyElapsedClock(now);
    if (!changed) {
      if (
        this.room.red &&
        !this.room.red.connected &&
        this.room.red.disconnectDeadline &&
        now >= this.room.red.disconnectDeadline
      ) {
        this.room.game.over = true;
        this.room.game.winner = 'black';
        this.room.game.winReason = 'Đỏ mất kết nối quá 60 giây — Đen thắng.';
        changed = true;
      } else if (
        this.room.black &&
        !this.room.black.connected &&
        this.room.black.disconnectDeadline &&
        now >= this.room.black.disconnectDeadline
      ) {
        this.room.game.over = true;
        this.room.game.winner = 'red';
        this.room.game.winReason = 'Đen mất kết nối quá 60 giây — Đỏ thắng.';
        changed = true;
      }
    }

    if (changed) {
      await this.finalizeIfGameOver();
      this.saveRoom();
      this.broadcastState();
      await this.syncLobby();
    }
    await this.scheduleNextAlarm();
  }
}

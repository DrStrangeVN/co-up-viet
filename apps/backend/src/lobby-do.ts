import { DurableObject } from 'cloudflare:workers';
import {
  calculateEloUpdate,
  type LeaderboardEntry,
  type PlayerProfile,
  type PublicRoomSummary,
  type RevealMode,
  type Side,
  type TimeControlId,
} from '@co-up/game-core';
import type { Env } from './env.js';

interface QueueTicket {
  playerId: string;
  name: string;
  elo: number;
  avatarColor: string;
  timeControl: TimeControlId;
  revealMode: RevealMode;
  createdAt: number;
}

export interface MatchResultInput {
  matchId: string;
  roomCode: string;
  redId: string;
  redName: string;
  blackId: string;
  blackName: string;
  winner: Side | null;
  reason: string;
  movesCount: number;
  timeControl: TimeControlId;
  revealMode: RevealMode;
}

export class LobbyDO extends DurableObject<Env> {
  private queue: QueueTicket[] = [];

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS players (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          avatar_color TEXT NOT NULL DEFAULT '#b33724',
          elo INTEGER NOT NULL DEFAULT 1200,
          wins INTEGER NOT NULL DEFAULT 0,
          losses INTEGER NOT NULL DEFAULT 0,
          draws INTEGER NOT NULL DEFAULT 0,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS rooms (
          code TEXT PRIMARY KEY,
          host_name TEXT NOT NULL,
          host_elo INTEGER NOT NULL DEFAULT 1200,
          time_control TEXT NOT NULL,
          reveal_mode TEXT NOT NULL,
          is_public INTEGER NOT NULL DEFAULT 1,
          status TEXT NOT NULL DEFAULT 'waiting',
          players_count INTEGER NOT NULL DEFAULT 0,
          spectators_count INTEGER NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS matches (
          id TEXT PRIMARY KEY,
          room_code TEXT NOT NULL,
          red_name TEXT NOT NULL,
          black_name TEXT NOT NULL,
          winner TEXT,
          reason TEXT NOT NULL,
          moves_count INTEGER NOT NULL,
          time_control TEXT NOT NULL,
          reveal_mode TEXT NOT NULL,
          played_at INTEGER NOT NULL
        );
      `);
    });
  }

  private cleanStaleRooms(): void {
    const cutoff = Date.now() - 45 * 60_000;
    this.ctx.storage.sql.exec(
      `DELETE FROM rooms WHERE updated_at < ? OR (status = 'finished' AND updated_at < ?)`,
      cutoff,
      Date.now() - 5 * 60_000,
    );
  }

  private getPublicRoomsSync(): PublicRoomSummary[] {
    this.cleanStaleRooms();
    const rows = this.ctx.storage.sql
      .exec<{
        code: string;
        host_name: string;
        host_elo: number;
        time_control: string;
        reveal_mode: string;
        is_public: number;
        status: string;
        players_count: number;
        spectators_count: number;
        created_at: number;
      }>(
        `SELECT code, host_name, host_elo, time_control, reveal_mode, is_public, status, players_count, spectators_count, created_at
         FROM rooms
         WHERE is_public = 1 AND status != 'finished'
         ORDER BY CASE WHEN status = 'waiting' THEN 0 ELSE 1 END, updated_at DESC
         LIMIT 50`,
      )
      .toArray();

    return rows.map((r) => ({
      code: r.code,
      hostName: r.host_name,
      hostElo: r.host_elo,
      timeControl: r.time_control as TimeControlId,
      revealMode: r.reveal_mode as RevealMode,
      isPublic: r.is_public === 1,
      status: r.status as PublicRoomSummary['status'],
      playersCount: r.players_count,
      spectatorsCount: r.spectators_count,
      createdAt: r.created_at,
    }));
  }

  private broadcastLobbyUpdate(): void {
    const rooms = this.getPublicRoomsSync();
    const payload = JSON.stringify({ type: 'lobby_rooms', rooms });
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(payload);
      } catch {
        // Ignore closed socket
      }
    }
  }

  async upsertProfile(input: {
    id: string;
    name: string;
    avatarColor?: string;
  }): Promise<PlayerProfile> {
    const now = Date.now();
    const safeName = input.name.trim().slice(0, 28) || 'Kỳ Thủ';
    const safeColor = input.avatarColor || '#b33724';

    const existing = this.ctx.storage.sql
      .exec<{
        id: string;
        name: string;
        avatar_color: string;
        elo: number;
        wins: number;
        losses: number;
        draws: number;
      }>(`SELECT id, name, avatar_color, elo, wins, losses, draws FROM players WHERE id = ?`, input.id)
      .toArray();

    if (existing.length === 0) {
      this.ctx.storage.sql.exec(
        `INSERT INTO players (id, name, avatar_color, elo, wins, losses, draws, updated_at)
         VALUES (?, ?, ?, 1200, 0, 0, 0, ?)`,
        input.id,
        safeName,
        safeColor,
        now,
      );
      return {
        id: input.id,
        name: safeName,
        avatarColor: safeColor,
        elo: 1200,
        wins: 0,
        losses: 0,
        draws: 0,
      };
    }

    this.ctx.storage.sql.exec(
      `UPDATE players SET name = ?, avatar_color = ?, updated_at = ? WHERE id = ?`,
      safeName,
      safeColor,
      now,
      input.id,
    );
    const row = existing[0];
    return {
      id: row.id,
      name: safeName,
      avatarColor: safeColor,
      elo: row.elo,
      wins: row.wins,
      losses: row.losses,
      draws: row.draws,
    };
  }

  async getLeaderboard(limit = 30): Promise<LeaderboardEntry[]> {
    const rows = this.ctx.storage.sql
      .exec<{
        id: string;
        name: string;
        avatar_color: string;
        elo: number;
        wins: number;
        losses: number;
        draws: number;
        updated_at: number;
      }>(
        `SELECT id, name, avatar_color, elo, wins, losses, draws, updated_at
         FROM players
         ORDER BY elo DESC, wins DESC, updated_at DESC
         LIMIT ?`,
        Math.min(Math.max(limit, 1), 100),
      )
      .toArray();

    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      avatarColor: r.avatar_color,
      elo: r.elo,
      wins: r.wins,
      losses: r.losses,
      draws: r.draws,
      updatedAt: r.updated_at,
    }));
  }

  async getRecentMatches(limit = 25): Promise<
    Array<{
      id: string;
      roomCode: string;
      redName: string;
      blackName: string;
      winner: Side | null;
      reason: string;
      movesCount: number;
      timeControl: string;
      revealMode: string;
      playedAt: number;
    }>
  > {
    const rows = this.ctx.storage.sql
      .exec<{
        id: string;
        room_code: string;
        red_name: string;
        black_name: string;
        winner: string | null;
        reason: string;
        moves_count: number;
        time_control: string;
        reveal_mode: string;
        played_at: number;
      }>(
        `SELECT id, room_code, red_name, black_name, winner, reason, moves_count, time_control, reveal_mode, played_at
         FROM matches
         ORDER BY played_at DESC
         LIMIT ?`,
        Math.min(Math.max(limit, 1), 50),
      )
      .toArray();

    return rows.map((r) => ({
      id: r.id,
      roomCode: r.room_code,
      redName: r.red_name,
      blackName: r.black_name,
      winner: (r.winner as Side | null) ?? null,
      reason: r.reason,
      movesCount: r.moves_count,
      timeControl: r.time_control,
      revealMode: r.reveal_mode,
      playedAt: r.played_at,
    }));
  }

  async listPublicRooms(): Promise<PublicRoomSummary[]> {
    return this.getPublicRoomsSync();
  }

  async upsertRoom(summary: {
    code: string;
    hostName: string;
    hostElo: number;
    timeControl: TimeControlId;
    revealMode: RevealMode;
    isPublic: boolean;
    status: 'waiting' | 'playing' | 'finished';
    playersCount: number;
    spectatorsCount: number;
  }): Promise<void> {
    const now = Date.now();
    this.ctx.storage.sql.exec(
      `INSERT INTO rooms (code, host_name, host_elo, time_control, reveal_mode, is_public, status, players_count, spectators_count, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(code) DO UPDATE SET
         host_name = excluded.host_name,
         host_elo = excluded.host_elo,
         time_control = excluded.time_control,
         reveal_mode = excluded.reveal_mode,
         is_public = excluded.is_public,
         status = excluded.status,
         players_count = excluded.players_count,
         spectators_count = excluded.spectators_count,
         updated_at = excluded.updated_at`,
      summary.code,
      summary.hostName,
      summary.hostElo,
      summary.timeControl,
      summary.revealMode,
      summary.isPublic ? 1 : 0,
      summary.status,
      summary.playersCount,
      summary.spectatorsCount,
      now,
      now,
    );
    this.broadcastLobbyUpdate();
  }

  async enqueueMatchmake(input: {
    playerId: string;
    name: string;
    elo: number;
    avatarColor: string;
    timeControl: TimeControlId;
    revealMode: RevealMode;
  }): Promise<{ status: 'matched'; roomCode: string } | { status: 'queued'; queuePosition: number }> {
    const now = Date.now();
    // Prune stale tickets (> 45s) and duplicates from same player
    this.queue = this.queue.filter(
      (q) => now - q.createdAt < 45_000 && q.playerId !== input.playerId,
    );

    const opponentIdx = this.queue.findIndex(
      (q) => q.timeControl === input.timeControl && q.revealMode === input.revealMode,
    );

    if (opponentIdx !== -1) {
      const opponent = this.queue.splice(opponentIdx, 1)[0];
      const code = this.generateRoomCode();
      const roomStub = this.env.GAME_ROOM.getByName(code);
      await roomStub.initRoom({
        code,
        hostName: opponent.name,
        hostElo: opponent.elo,
        timeControl: input.timeControl,
        revealMode: input.revealMode,
        isPublic: false,
      });

      await this.upsertRoom({
        code,
        hostName: opponent.name,
        hostElo: opponent.elo,
        timeControl: input.timeControl,
        revealMode: input.revealMode,
        isPublic: false,
        status: 'waiting',
        playersCount: 0,
        spectatorsCount: 0,
      });

      // Notify opponent if listening on lobby WebSocket
      const matchMsg = JSON.stringify({
        type: 'match_found',
        roomCode: code,
        targetPlayerIds: [opponent.playerId, input.playerId],
      });
      for (const ws of this.ctx.getWebSockets()) {
        try {
          ws.send(matchMsg);
        } catch {
          // ignore
        }
      }

      return { status: 'matched', roomCode: code };
    }

    this.queue.push({
      playerId: input.playerId,
      name: input.name,
      elo: input.elo,
      avatarColor: input.avatarColor,
      timeControl: input.timeControl,
      revealMode: input.revealMode,
      createdAt: now,
    });

    return { status: 'queued', queuePosition: this.queue.length };
  }

  async cancelMatchmake(playerId: string): Promise<void> {
    this.queue = this.queue.filter((q) => q.playerId !== playerId);
  }

  async recordMatchResult(
    input: MatchResultInput,
  ): Promise<{ redElo: number; blackElo: number; redDelta: number; blackDelta: number }> {
    const now = Date.now();

    const ensurePlayer = (id: string, name: string) => {
      const rows = this.ctx.storage.sql
        .exec<{ elo: number; wins: number; losses: number; draws: number }>(
          `SELECT elo, wins, losses, draws FROM players WHERE id = ?`,
          id,
        )
        .toArray();
      if (rows.length > 0) return rows[0];
      this.ctx.storage.sql.exec(
        `INSERT INTO players (id, name, avatar_color, elo, wins, losses, draws, updated_at)
         VALUES (?, ?, '#b33724', 1200, 0, 0, 0, ?)`,
        id,
        name,
        now,
      );
      return { elo: 1200, wins: 0, losses: 0, draws: 0 };
    };

    const red = ensurePlayer(input.redId, input.redName);
    const black = ensurePlayer(input.blackId, input.blackName);

    const eloRes = calculateEloUpdate(
      red.elo,
      black.elo,
      input.winner,
      red.wins + red.losses + red.draws,
      black.wins + black.losses + black.draws,
    );

    const redWinInc = input.winner === 'red' ? 1 : 0;
    const redLossInc = input.winner === 'black' ? 1 : 0;
    const redDrawInc = input.winner === null ? 1 : 0;

    const blackWinInc = input.winner === 'black' ? 1 : 0;
    const blackLossInc = input.winner === 'red' ? 1 : 0;
    const blackDrawInc = input.winner === null ? 1 : 0;

    this.ctx.storage.sql.exec(
      `UPDATE players
       SET name = ?, elo = ?, wins = wins + ?, losses = losses + ?, draws = draws + ?, updated_at = ?
       WHERE id = ?`,
      input.redName,
      eloRes.newRedElo,
      redWinInc,
      redLossInc,
      redDrawInc,
      now,
      input.redId,
    );

    this.ctx.storage.sql.exec(
      `UPDATE players
       SET name = ?, elo = ?, wins = wins + ?, losses = losses + ?, draws = draws + ?, updated_at = ?
       WHERE id = ?`,
      input.blackName,
      eloRes.newBlackElo,
      blackWinInc,
      blackLossInc,
      blackDrawInc,
      now,
      input.blackId,
    );

    this.ctx.storage.sql.exec(
      `INSERT OR IGNORE INTO matches (id, room_code, red_name, black_name, winner, reason, moves_count, time_control, reveal_mode, played_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      input.matchId,
      input.roomCode,
      input.redName,
      input.blackName,
      input.winner,
      input.reason,
      input.movesCount,
      input.timeControl,
      input.revealMode,
      now,
    );

    return {
      redElo: eloRes.newRedElo,
      blackElo: eloRes.newBlackElo,
      redDelta: eloRes.redDelta,
      blackDelta: eloRes.blackDelta,
    };
  }

  generateRoomCode(): string {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += alphabet[bytes[i] % alphabet.length];
    }
    return code;
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade') === 'websocket') {
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server);
      server.send(JSON.stringify({ type: 'lobby_rooms', rooms: this.getPublicRoomsSync() }));
      return new Response(null, { status: 101, webSocket: client });
    }
    return new Response('LobbyDO ready', { status: 200 });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== 'string') return;
    try {
      const msg = JSON.parse(message) as { type?: string; playerId?: string };
      if (msg.type === 'ping') {
        ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
      } else if (msg.type === 'cancel_matchmake' && msg.playerId) {
        await this.cancelMatchmake(msg.playerId);
      }
    } catch {
      // ignore malformed
    }
  }
}

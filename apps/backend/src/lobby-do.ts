import { DurableObject } from 'cloudflare:workers';
import {
  CHEST_COST_COINS,
  DAILY_QUEST_TEMPLATES,
  DAILY_STREAK_REWARDS,
  DEFAULT_EQUIPPED,
  DEFAULT_OWNED,
  calculateEloUpdate,
  findShopItem,
  rollMysteryChestReward,
  type ChestReward,
  type CosmeticSlot,
  type EquippedCosmetics,
  type LeaderboardEntry,
  type PlayerProfile,
  type PublicRoomSummary,
  type QuestProgressItem,
  type RevealMode,
  type Side,
  type TimeControlId,
  type TournamentInfo,
  type TournamentStanding,
  type WalletState,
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
  tournamentId?: string;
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

interface StoredQuests {
  day: string;
  items: Record<string, { progress: number; claimed: boolean }>;
}

function todayUtcKey(): string {
  return new Date().toISOString().slice(0, 10);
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
          tournament_id TEXT,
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
        CREATE TABLE IF NOT EXISTS player_wallets (
          player_id TEXT PRIMARY KEY,
          coins INTEGER NOT NULL DEFAULT 500,
          gems INTEGER NOT NULL DEFAULT 15,
          checkin_streak INTEGER NOT NULL DEFAULT 0,
          last_checkin_day TEXT,
          owned_json TEXT NOT NULL,
          equipped_json TEXT NOT NULL,
          quests_json TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS tournaments (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          subtitle TEXT NOT NULL,
          format TEXT NOT NULL,
          time_control TEXT NOT NULL,
          reveal_mode TEXT NOT NULL,
          prize_coins INTEGER NOT NULL,
          prize_gems INTEGER NOT NULL,
          status TEXT NOT NULL DEFAULT 'active',
          ends_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS accounts (
          username TEXT PRIMARY KEY,
          pin_hash TEXT NOT NULL,
          player_id TEXT NOT NULL,
          created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS tournament_entries (
          tournament_id TEXT NOT NULL,
          player_id TEXT NOT NULL,
          player_name TEXT NOT NULL,
          elo INTEGER NOT NULL DEFAULT 1200,
          points INTEGER NOT NULL DEFAULT 0,
          wins INTEGER NOT NULL DEFAULT 0,
          draws INTEGER NOT NULL DEFAULT 0,
          losses INTEGER NOT NULL DEFAULT 0,
          streak INTEGER NOT NULL DEFAULT 0,
          updated_at INTEGER NOT NULL,
          PRIMARY KEY (tournament_id, player_id)
        );
      `);
      // Safe column migrations for live Durable Object SQLite upgrades
      for (const ddl of [
        `ALTER TABLE rooms ADD COLUMN tournament_id TEXT`,
        `ALTER TABLE player_wallets ADD COLUMN pro_plan TEXT NOT NULL DEFAULT 'none'`,
        `ALTER TABLE player_wallets ADD COLUMN ad_free INTEGER NOT NULL DEFAULT 0`,
        `ALTER TABLE player_wallets ADD COLUMN account_name TEXT`,
      ]) {
        try {
          this.ctx.storage.sql.exec(ddl);
        } catch {
          // Already exists
        }
      }
      this.seedTournamentsIfEmpty();
    });
  }

  private seedTournamentsIfEmpty(): void {
    const oldIds = ['cup-chop-hoang-hon', 'dau-truong-nhanh-vn', 'giai-an-quan-cao-thu'];
    for (const oldId of oldIds) {
      const entries = this.ctx.storage.sql
        .exec<{ c: number }>(
          `SELECT COUNT(*) as c FROM tournament_entries WHERE tournament_id = ?`,
          oldId,
        )
        .one().c;
      if (entries === 0) {
        this.ctx.storage.sql.exec(`DELETE FROM tournaments WHERE id = ?`, oldId);
      }
    }

    const weekAhead = Date.now() + 7 * 24 * 3600_000;
    const seeds = [
      {
        id: 'swiss-1200',
        name: 'Giải Swiss 12:00 (Trưa)',
        subtitle: 'Khung giờ trưa 12:00 · Hệ Thụy Sĩ 5+3 · Lật quân công khai',
        format: 'Swiss · 12:00',
        timeControl: 'blitz5',
        revealMode: 'flip',
        prizeCoins: 1500,
        prizeGems: 30,
        endsAt: weekAhead,
      },
      {
        id: 'swiss-1900',
        name: 'Giải Swiss 19:00 (Tối)',
        subtitle: 'Khung giờ vàng 19:00 · Hệ Thụy Sĩ 10+5 · Không lật quân ăn',
        format: 'Swiss · 19:00',
        timeControl: 'rapid10',
        revealMode: 'hide',
        prizeCoins: 2500,
        prizeGems: 50,
        endsAt: weekAhead,
      },
      {
        id: 'swiss-2100',
        name: 'Giải Swiss 21:00 (Cao Thủ)',
        subtitle: 'Khung giờ tối 21:00 · Hệ Thụy Sĩ 10+5 · Chỉ người ăn thấy',
        format: 'Swiss · 21:00',
        timeControl: 'rapid10',
        revealMode: 'capturer',
        prizeCoins: 3500,
        prizeGems: 80,
        endsAt: weekAhead,
      },
    ];

    for (const s of seeds) {
      this.ctx.storage.sql.exec(
        `INSERT INTO tournaments (id, name, subtitle, format, time_control, reveal_mode, prize_coins, prize_gems, status, ends_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           subtitle = excluded.subtitle,
           format = excluded.format,
           time_control = excluded.time_control,
           reveal_mode = excluded.reveal_mode,
           prize_coins = excluded.prize_coins,
           prize_gems = excluded.prize_gems`,
        s.id,
        s.name,
        s.subtitle,
        s.format,
        s.timeControl,
        s.revealMode,
        s.prizeCoins,
        s.prizeGems,
        s.endsAt,
      );
    }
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
        tournament_id: string | null;
        status: string;
        players_count: number;
        spectators_count: number;
        created_at: number;
      }>(
        `SELECT code, host_name, host_elo, time_control, reveal_mode, is_public, tournament_id, status, players_count, spectators_count, created_at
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
      tournamentId: r.tournament_id ?? undefined,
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
    tournamentId?: string;
    status: 'waiting' | 'playing' | 'finished';
    playersCount: number;
    spectatorsCount: number;
  }): Promise<void> {
    const now = Date.now();
    this.ctx.storage.sql.exec(
      `INSERT INTO rooms (code, host_name, host_elo, time_control, reveal_mode, is_public, tournament_id, status, players_count, spectators_count, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(code) DO UPDATE SET
         host_name = excluded.host_name,
         host_elo = excluded.host_elo,
         time_control = excluded.time_control,
         reveal_mode = excluded.reveal_mode,
         is_public = excluded.is_public,
         tournament_id = COALESCE(excluded.tournament_id, rooms.tournament_id),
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
      summary.tournamentId ?? null,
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

    // Credit coins + quest progress to both players
    this.creditOutcomeToWallet(input.redId, input.winner === 'red' ? 'win' : input.winner === null ? 'draw' : 'loss', input.movesCount);
    this.creditOutcomeToWallet(input.blackId, input.winner === 'black' ? 'win' : input.winner === null ? 'draw' : 'loss', input.movesCount);

    // Update tournament standings if this was a tournament match
    if (input.tournamentId) {
      this.updateTournamentStanding(input.tournamentId, input.redId, input.redName, eloRes.newRedElo, input.winner === 'red' ? 'win' : input.winner === null ? 'draw' : 'loss');
      this.updateTournamentStanding(input.tournamentId, input.blackId, input.blackName, eloRes.newBlackElo, input.winner === 'black' ? 'win' : input.winner === null ? 'draw' : 'loss');
    }

    return {
      redElo: eloRes.newRedElo,
      blackElo: eloRes.newBlackElo,
      redDelta: eloRes.redDelta,
      blackDelta: eloRes.blackDelta,
    };
  }

  private ensureWalletRow(playerId: string): {
    player_id: string;
    coins: number;
    gems: number;
    checkin_streak: number;
    last_checkin_day: string | null;
    owned_json: string;
    equipped_json: string;
    quests_json: string;
    pro_plan: string;
    ad_free: number;
    account_name: string | null;
  } {
    const rows = this.ctx.storage.sql
      .exec<{
        player_id: string;
        coins: number;
        gems: number;
        checkin_streak: number;
        last_checkin_day: string | null;
        owned_json: string;
        equipped_json: string;
        quests_json: string;
        pro_plan: string;
        ad_free: number;
        account_name: string | null;
      }>(
        `SELECT player_id, coins, gems, checkin_streak, last_checkin_day, owned_json, equipped_json, quests_json, pro_plan, ad_free, account_name
         FROM player_wallets WHERE player_id = ?`,
        playerId,
      )
      .toArray();

    const today = todayUtcKey();
    if (rows.length > 0) {
      const row = rows[0];
      const parsedQuests = JSON.parse(row.quests_json) as StoredQuests;
      if (parsedQuests.day !== today) {
        const fresh: StoredQuests = { day: today, items: {} };
        this.ctx.storage.sql.exec(
          `UPDATE player_wallets SET quests_json = ?, updated_at = ? WHERE player_id = ?`,
          JSON.stringify(fresh),
          Date.now(),
          playerId,
        );
        row.quests_json = JSON.stringify(fresh);
      }
      return row;
    }

    const freshQuests: StoredQuests = { day: today, items: {} };
    const ownedJson = JSON.stringify(DEFAULT_OWNED);
    const equippedJson = JSON.stringify(DEFAULT_EQUIPPED);
    const questsJson = JSON.stringify(freshQuests);
    this.ctx.storage.sql.exec(
      `INSERT INTO player_wallets (player_id, coins, gems, checkin_streak, last_checkin_day, owned_json, equipped_json, quests_json, pro_plan, ad_free, account_name, updated_at)
       VALUES (?, 500, 15, 0, NULL, ?, ?, ?, 'none', 0, NULL, ?)`,
      playerId,
      ownedJson,
      equippedJson,
      questsJson,
      Date.now(),
    );
    return {
      player_id: playerId,
      coins: 500,
      gems: 15,
      checkin_streak: 0,
      last_checkin_day: null,
      owned_json: ownedJson,
      equipped_json: equippedJson,
      quests_json: questsJson,
      pro_plan: 'none',
      ad_free: 0,
      account_name: null,
    };
  }

  private formatWalletRow(row: ReturnType<LobbyDO['ensureWalletRow']>): WalletState {
    const today = todayUtcKey();
    const storedQuests = JSON.parse(row.quests_json) as StoredQuests;
    const quests: QuestProgressItem[] = DAILY_QUEST_TEMPLATES.map((tpl) => {
      const entry = storedQuests.items[tpl.id];
      return {
        ...tpl,
        progress: Math.min(tpl.target, entry?.progress ?? 0),
        claimed: Boolean(entry?.claimed),
      };
    });

    return {
      playerId: row.player_id,
      accountName: row.account_name ?? null,
      proPlan: (row.pro_plan as WalletState['proPlan']) || 'none',
      adFree: row.ad_free === 1 || row.pro_plan === 'monthly' || row.pro_plan === 'yearly',
      coins: row.coins,
      gems: row.gems,
      checkinStreak: row.checkin_streak,
      lastCheckinDay: row.last_checkin_day,
      checkedInToday: row.last_checkin_day === today,
      owned: JSON.parse(row.owned_json) as string[],
      equipped: JSON.parse(row.equipped_json) as EquippedCosmetics,
      quests,
    };
  }

  private creditOutcomeToWallet(playerId: string, outcome: 'win' | 'draw' | 'loss' | 'puzzle', movesCount = 0): void {
    const row = this.ensureWalletRow(playerId);
    const rewardCoins = outcome === 'win' ? 120 : outcome === 'puzzle' ? 80 : outcome === 'draw' ? 60 : 35;
    const storedQuests = JSON.parse(row.quests_json) as StoredQuests;
    const bump = (id: string, delta: number) => {
      const cur = storedQuests.items[id] ?? { progress: 0, claimed: false };
      cur.progress += delta;
      storedQuests.items[id] = cur;
    };
    if (outcome === 'puzzle') {
      bump('puzzle-1', 1);
    } else {
      bump('play-1', 1);
      if (outcome === 'win') bump('win-1', 1);
      if (movesCount > 0) bump('flip-10', Math.min(6, Math.max(1, Math.floor(movesCount / 2))));
    }

    this.ctx.storage.sql.exec(
      `UPDATE player_wallets SET coins = coins + ?, quests_json = ?, updated_at = ? WHERE player_id = ?`,
      rewardCoins,
      JSON.stringify(storedQuests),
      Date.now(),
      playerId,
    );
  }

  async getWallet(playerId: string): Promise<WalletState> {
    return this.formatWalletRow(this.ensureWalletRow(playerId));
  }

  async claimDailyCheckin(playerId: string): Promise<{ wallet: WalletState; coinsAdded: number; gemsAdded: number }> {
    const row = this.ensureWalletRow(playerId);
    const today = todayUtcKey();
    if (row.last_checkin_day === today) {
      throw new Error('Bạn đã điểm danh hôm nay rồi.');
    }

    const nextStreak = (row.checkin_streak % 7) + 1;
    const tier = DAILY_STREAK_REWARDS[nextStreak - 1] ?? DAILY_STREAK_REWARDS[0];
    this.ctx.storage.sql.exec(
      `UPDATE player_wallets
       SET coins = coins + ?, gems = gems + ?, checkin_streak = ?, last_checkin_day = ?, updated_at = ?
       WHERE player_id = ?`,
      tier.coins,
      tier.gems,
      nextStreak,
      today,
      Date.now(),
      playerId,
    );
    return {
      wallet: this.formatWalletRow(this.ensureWalletRow(playerId)),
      coinsAdded: tier.coins,
      gemsAdded: tier.gems,
    };
  }

  async grantGameReward(playerId: string, outcome: 'win' | 'draw' | 'loss' | 'puzzle', flips = 0): Promise<WalletState> {
    this.creditOutcomeToWallet(playerId, outcome, flips * 2);
    return this.formatWalletRow(this.ensureWalletRow(playerId));
  }

  async activatePlan(
    playerId: string,
    plan: 'pro-monthly' | 'pro-yearly' | 'ad-free',
  ): Promise<WalletState> {
    const row = this.ensureWalletRow(playerId);
    const owned = JSON.parse(row.owned_json) as string[];
    let nextPro = row.pro_plan || 'none';
    let nextAdFree = row.ad_free;

    if (plan === 'pro-monthly') {
      nextPro = 'monthly';
      nextAdFree = 1;
    } else if (plan === 'pro-yearly') {
      nextPro = 'yearly';
      nextAdFree = 1;
      if (!owned.includes('gold-dragon')) owned.push('gold-dragon');
    } else if (plan === 'ad-free') {
      nextAdFree = 1;
    } else {
      throw new Error('Gói nâng cấp không hợp lệ.');
    }

    this.ctx.storage.sql.exec(
      `UPDATE player_wallets SET pro_plan = ?, ad_free = ?, owned_json = ?, updated_at = ? WHERE player_id = ?`,
      nextPro,
      nextAdFree,
      JSON.stringify(owned),
      Date.now(),
      playerId,
    );
    return this.formatWalletRow(this.ensureWalletRow(playerId));
  }

  async loginAccount(input: {
    username: string;
    pin: string;
    currentPlayerId?: string;
    name?: string;
    avatarColor?: string;
  }): Promise<{ profile: PlayerProfile; wallet: WalletState; accountName: string; created: boolean }> {
    const cleanUser = input.username.trim().toLowerCase().replace(/[^a-z0-9_.-]/g, '').slice(0, 24);
    if (cleanUser.length < 3) {
      throw new Error('Tên đăng nhập cần tối thiểu 3 ký tự (chữ/số).');
    }
    const cleanPin = input.pin.trim();
    if (cleanPin.length < 4 || cleanPin.length > 16) {
      throw new Error('Mã PIN cần từ 4 đến 16 ký tự.');
    }

    const hashBytes = new Uint8Array(
      await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`coup:${cleanUser}:${cleanPin}`)),
    );
    const pinHash = Array.from(hashBytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');

    const existing = this.ctx.storage.sql
      .exec<{ username: string; pin_hash: string; player_id: string }>(
        `SELECT username, pin_hash, player_id FROM accounts WHERE username = ?`,
        cleanUser,
      )
      .toArray();

    let playerId: string;
    let created = false;
    if (existing.length > 0) {
      if (existing[0].pin_hash !== pinHash) {
        throw new Error('Sai mã PIN cho tài khoản này.');
      }
      playerId = existing[0].player_id;
    } else {
      created = true;
      playerId = input.currentPlayerId?.trim() || `acct-${cleanUser}`;
      this.ctx.storage.sql.exec(
        `INSERT INTO accounts (username, pin_hash, player_id, created_at) VALUES (?, ?, ?, ?)`,
        cleanUser,
        pinHash,
        playerId,
        Date.now(),
      );
    }

    const profile = await this.upsertProfile({
      id: playerId,
      name: (input.name ?? cleanUser).trim().slice(0, 28) || cleanUser,
      avatarColor: input.avatarColor ?? '#2f66c2',
    });
    this.ensureWalletRow(playerId);
    this.ctx.storage.sql.exec(
      `UPDATE player_wallets SET account_name = ?, updated_at = ? WHERE player_id = ?`,
      cleanUser,
      Date.now(),
      playerId,
    );
    const wallet = await this.getWallet(playerId);
    return { profile, wallet, accountName: cleanUser, created };
  }

  async claimQuest(playerId: string, questId: string): Promise<WalletState> {
    const row = this.ensureWalletRow(playerId);
    const tpl = DAILY_QUEST_TEMPLATES.find((q) => q.id === questId);
    if (!tpl) throw new Error('Nhiệm vụ không tồn tại.');
    const storedQuests = JSON.parse(row.quests_json) as StoredQuests;
    const cur = storedQuests.items[questId];
    if (!cur || cur.progress < tpl.target) {
      throw new Error('Nhiệm vụ chưa hoàn thành.');
    }
    if (cur.claimed) {
      throw new Error('Nhiệm vụ này đã nhận thưởng rồi.');
    }
    cur.claimed = true;
    this.ctx.storage.sql.exec(
      `UPDATE player_wallets SET coins = coins + ?, gems = gems + ?, quests_json = ?, updated_at = ? WHERE player_id = ?`,
      tpl.rewardCoins,
      tpl.rewardGems,
      JSON.stringify(storedQuests),
      Date.now(),
      playerId,
    );
    return this.formatWalletRow(this.ensureWalletRow(playerId));
  }

  async buyShopItem(playerId: string, itemId: string): Promise<WalletState> {
    const item = findShopItem(itemId);
    if (!item) throw new Error('Vật phẩm không tồn tại.');
    const row = this.ensureWalletRow(playerId);
    const owned = JSON.parse(row.owned_json) as string[];
    if (owned.includes(item.id)) {
      return this.formatWalletRow(row);
    }

    if (item.currency === 'coins' && row.coins < item.price) {
      throw new Error(`Không đủ Xu Vàng (cần ${item.price} Xu).`);
    }
    if (item.currency === 'gems' && row.gems < item.price) {
      throw new Error(`Không đủ Ngọc Bích (cần ${item.price} Ngọc).`);
    }

    owned.push(item.id);
    const equipped = JSON.parse(row.equipped_json) as EquippedCosmetics;
    equipped[item.slot] = item.id as never;

    this.ctx.storage.sql.exec(
      `UPDATE player_wallets
       SET coins = coins - ?, gems = gems - ?, owned_json = ?, equipped_json = ?, updated_at = ?
       WHERE player_id = ?`,
      item.currency === 'coins' ? item.price : 0,
      item.currency === 'gems' ? item.price : 0,
      JSON.stringify(owned),
      JSON.stringify(equipped),
      Date.now(),
      playerId,
    );
    return this.formatWalletRow(this.ensureWalletRow(playerId));
  }

  async equipItem(playerId: string, slot: CosmeticSlot, itemId: string): Promise<WalletState> {
    const row = this.ensureWalletRow(playerId);
    const owned = JSON.parse(row.owned_json) as string[];
    if (!owned.includes(itemId)) {
      throw new Error('Bạn chưa sở hữu vật phẩm này.');
    }
    const equipped = JSON.parse(row.equipped_json) as EquippedCosmetics;
    equipped[slot] = itemId as never;
    this.ctx.storage.sql.exec(
      `UPDATE player_wallets SET equipped_json = ?, updated_at = ? WHERE player_id = ?`,
      JSON.stringify(equipped),
      Date.now(),
      playerId,
    );
    return this.formatWalletRow(this.ensureWalletRow(playerId));
  }

  async openMysteryChest(playerId: string): Promise<{ reward: ChestReward; wallet: WalletState }> {
    const row = this.ensureWalletRow(playerId);
    if (row.coins < CHEST_COST_COINS) {
      throw new Error(`Cần ${CHEST_COST_COINS} Xu Vàng để mở Rương Kỳ Thủ.`);
    }
    const owned = JSON.parse(row.owned_json) as string[];
    const reward = rollMysteryChestReward(owned);
    if (reward.item && !owned.includes(reward.item.id)) {
      owned.push(reward.item.id);
    }

    this.ctx.storage.sql.exec(
      `UPDATE player_wallets
       SET coins = coins - ? + ?, gems = gems + ?, owned_json = ?, updated_at = ?
       WHERE player_id = ?`,
      CHEST_COST_COINS,
      reward.coinsDelta,
      reward.gemsDelta,
      JSON.stringify(owned),
      Date.now(),
      playerId,
    );
    return { reward, wallet: this.formatWalletRow(this.ensureWalletRow(playerId)) };
  }

  private updateTournamentStanding(
    tournamentId: string,
    playerId: string,
    playerName: string,
    elo: number,
    outcome: 'win' | 'draw' | 'loss',
  ): void {
    const rows = this.ctx.storage.sql
      .exec<{ points: number; wins: number; draws: number; losses: number; streak: number }>(
        `SELECT points, wins, draws, losses, streak FROM tournament_entries WHERE tournament_id = ? AND player_id = ?`,
        tournamentId,
        playerId,
      )
      .toArray();
    const cur = rows[0] ?? { points: 0, wins: 0, draws: 0, losses: 0, streak: 0 };
    const nextStreak = outcome === 'win' ? cur.streak + 1 : 0;
    const ptsDelta = outcome === 'win' ? (nextStreak >= 2 ? 4 : 2) : outcome === 'draw' ? 1 : 0;

    this.ctx.storage.sql.exec(
      `INSERT INTO tournament_entries (tournament_id, player_id, player_name, elo, points, wins, draws, losses, streak, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(tournament_id, player_id) DO UPDATE SET
         player_name = excluded.player_name,
         elo = excluded.elo,
         points = tournament_entries.points + ?,
         wins = tournament_entries.wins + ?,
         draws = tournament_entries.draws + ?,
         losses = tournament_entries.losses + ?,
         streak = ?,
         updated_at = excluded.updated_at`,
      tournamentId,
      playerId,
      playerName,
      elo,
      ptsDelta,
      outcome === 'win' ? 1 : 0,
      outcome === 'draw' ? 1 : 0,
      outcome === 'loss' ? 1 : 0,
      nextStreak,
      Date.now(),
      ptsDelta,
      outcome === 'win' ? 1 : 0,
      outcome === 'draw' ? 1 : 0,
      outcome === 'loss' ? 1 : 0,
      nextStreak,
    );
  }

  async listTournaments(playerId?: string): Promise<TournamentInfo[]> {
    const rows = this.ctx.storage.sql
      .exec<{
        id: string;
        name: string;
        subtitle: string;
        format: string;
        time_control: string;
        reveal_mode: string;
        prize_coins: number;
        prize_gems: number;
        status: string;
        ends_at: number;
      }>(`SELECT * FROM tournaments ORDER BY prize_coins ASC`)
      .toArray();

    return rows.map((t) => {
      const standingsRows = this.ctx.storage.sql
        .exec<{
          player_id: string;
          player_name: string;
          elo: number;
          points: number;
          wins: number;
          draws: number;
          losses: number;
          streak: number;
        }>(
          `SELECT player_id, player_name, elo, points, wins, draws, losses, streak
           FROM tournament_entries
           WHERE tournament_id = ?
           ORDER BY points DESC, wins DESC, elo DESC
           LIMIT 20`,
          t.id,
        )
        .toArray();

      const countRow = this.ctx.storage.sql
        .exec<{ c: number }>(
          `SELECT COUNT(*) as c FROM tournament_entries WHERE tournament_id = ?`,
          t.id,
        )
        .one();

      const joined = playerId
        ? this.ctx.storage.sql
            .exec<{ c: number }>(
              `SELECT COUNT(*) as c FROM tournament_entries WHERE tournament_id = ? AND player_id = ?`,
              t.id,
              playerId,
            )
            .one().c > 0
        : false;

      const standings: TournamentStanding[] = standingsRows.map((s) => ({
        playerId: s.player_id,
        playerName: s.player_name,
        elo: s.elo,
        points: s.points,
        wins: s.wins,
        draws: s.draws,
        losses: s.losses,
        streak: s.streak,
      }));

      return {
        id: t.id,
        name: t.name,
        subtitle: t.subtitle,
        format: t.format,
        timeControl: t.time_control as TimeControlId,
        revealMode: t.reveal_mode as RevealMode,
        prizeCoins: t.prize_coins,
        prizeGems: t.prize_gems,
        status: t.status as TournamentInfo['status'],
        endsAt: t.ends_at,
        participantsCount: countRow.c,
        joined,
        standings,
      };
    });
  }

  async joinTournament(
    tournamentId: string,
    player: { id: string; name: string; elo: number },
  ): Promise<TournamentInfo[]> {
    this.ctx.storage.sql.exec(
      `INSERT OR IGNORE INTO tournament_entries (tournament_id, player_id, player_name, elo, points, wins, draws, losses, streak, updated_at)
       VALUES (?, ?, ?, ?, 0, 0, 0, 0, 0, ?)`,
      tournamentId,
      player.id,
      player.name.trim().slice(0, 28) || 'Kỳ Thủ',
      player.elo || 1200,
      Date.now(),
    );
    return this.listTournaments(player.id);
  }

  async findTournamentMatch(
    tournamentId: string,
    player: { id: string; name: string; elo: number; avatarColor: string },
  ): Promise<{ roomCode: string; paired: boolean }> {
    const tRows = this.ctx.storage.sql
      .exec<{ time_control: string; reveal_mode: string }>(
        `SELECT time_control, reveal_mode FROM tournaments WHERE id = ?`,
        tournamentId,
      )
      .toArray();
    if (tRows.length === 0) throw new Error('Giải đấu không tồn tại.');

    await this.joinTournament(tournamentId, player);
    const tc = tRows[0].time_control as TimeControlId;
    const rm = tRows[0].reveal_mode as RevealMode;

    // Look for an open waiting room belonging to this tournament
    const waiting = this.ctx.storage.sql
      .exec<{ code: string }>(
        `SELECT code FROM rooms WHERE tournament_id = ? AND status = 'waiting' AND players_count < 2 ORDER BY updated_at DESC LIMIT 1`,
        tournamentId,
      )
      .toArray();

    if (waiting.length > 0) {
      return { roomCode: waiting[0].code, paired: true };
    }

    const code = this.generateRoomCode();
    const roomStub = this.env.GAME_ROOM.getByName(code);
    await roomStub.initRoom({
      code,
      hostName: player.name,
      hostElo: player.elo,
      timeControl: tc,
      revealMode: rm,
      isPublic: true,
      tournamentId,
    });
    await this.upsertRoom({
      code,
      hostName: player.name,
      hostElo: player.elo,
      timeControl: tc,
      revealMode: rm,
      isPublic: true,
      tournamentId,
      status: 'waiting',
      playersCount: 0,
      spectatorsCount: 0,
    });
    return { roomCode: code, paired: false };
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

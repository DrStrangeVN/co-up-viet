import { DurableObject } from 'cloudflare:workers';
import {
  BOT_LEVEL_ORDER,
  CHEST_COST_COINS,
  DAILY_QUEST_TEMPLATES,
  DAILY_STREAK_REWARDS,
  DEFAULT_EQUIPPED,
  DEFAULT_OWNED,
  INITIAL_ELO,
  MATCHMAKE_BOT_SUGGEST_MS,
  MATCH_REWARD_COINS,
  NORMAL_GAMES_FOR_RANKED,
  PLACEMENT_GAMES_REQUIRED,
  WEEKLY_GOAL_TEMPLATES,
  calculateEloUpdate,
  calculatePuzzleReward,
  canMatchPlayers,
  computeMatchmakeRange,
  findPuzzleById,
  findShopItem,
  isRankedUnlocked,
  normalizeSolvedPuzzles,
  rollMysteryChestReward,
  type BotLevel,
  type ChestReward,
  type CloudBackupPayload,
  type CosmeticSlot,
  type EquippedCosmetics,
  type GameMode,
  type LeaderboardEntry,
  type MatchEloSummary,
  type MatchReplayPayload,
  type MatchType,
  type ModeRatingStats,
  type PlayerProfile,
  type PublicRoomSummary,
  type PuzzleHintTier,
  type QuestProgressItem,
  type RevealMode,
  type SeasonChampionInfo,
  type Side,
  type TimeControlId,
  type TournamentInfo,
  type TournamentStanding,
  type WalletState,
} from '@co-up/game-core';
import type { Env } from './env.js';

type MatchmakingQueueRow = {
  player_id: string;
  name: string;
  elo: number;
  ranked_games: number;
  avatar_color: string;
  game_mode: string;
  time_control: string;
  reveal_mode: string;
  created_at: number;
  last_seen_at: number;
};

export interface MatchResultInput {
  matchId: string;
  roomCode: string;
  tournamentId?: string;
  gameMode?: GameMode;
  matchType?: MatchType;
  redId: string;
  redName: string;
  blackId: string;
  blackName: string;
  winner: Side | null;
  reason: string;
  movesCount: number;
  timeControl: TimeControlId;
  revealMode: RevealMode;
  replay?: MatchReplayPayload;
}

export interface RecordedMatchResult {
  redElo: number;
  blackElo: number;
  redDelta: number;
  blackDelta: number;
  eloSummary: MatchEloSummary;
}

interface StoredQuests {
  day: string;
  items: Record<string, { progress: number; claimed: boolean }>;
}

interface StoredWeeklyQuests {
  week: string;
  items: Record<string, { progress: number; claimed: boolean }>;
}

type PlayerSqlRow = {
  id: string;
  name: string;
  avatar_color: string;
  elo: number;
  wins: number;
  losses: number;
  draws: number;
  co_tuong_elo: number;
  co_tuong_wins: number;
  co_tuong_losses: number;
  co_tuong_draws: number;
  ranked_games_co_up: number;
  ranked_games_co_tuong: number;
  normal_games: number;
  updated_at: number;
};

function todayUtcKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function currentIsoWeekKey(nowMs = Date.now()): string {
  const d = new Date(nowMs);
  const utc = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

const AUTH_MAX_FAILURES = 5;
const AUTH_LOCKOUT_MS = 15 * 60_000;

export class LobbyDO extends DurableObject<Env> {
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
          co_tuong_elo INTEGER NOT NULL DEFAULT 1200,
          co_tuong_wins INTEGER NOT NULL DEFAULT 0,
          co_tuong_losses INTEGER NOT NULL DEFAULT 0,
          co_tuong_draws INTEGER NOT NULL DEFAULT 0,
          ranked_games_co_up INTEGER NOT NULL DEFAULT 0,
          ranked_games_co_tuong INTEGER NOT NULL DEFAULT 0,
          normal_games INTEGER NOT NULL DEFAULT 0,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS rooms (
          code TEXT PRIMARY KEY,
          host_name TEXT NOT NULL,
          host_elo INTEGER NOT NULL DEFAULT 1200,
          game_mode TEXT NOT NULL DEFAULT 'co_up',
          match_type TEXT NOT NULL DEFAULT 'casual',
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
        CREATE TABLE IF NOT EXISTS match_assignments (
          player_id TEXT PRIMARY KEY,
          room_code TEXT NOT NULL,
          game_mode TEXT NOT NULL,
          expires_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS matches (
          id TEXT PRIMARY KEY,
          room_code TEXT NOT NULL,
          game_mode TEXT NOT NULL DEFAULT 'co_up',
          match_type TEXT NOT NULL DEFAULT 'casual',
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
          game_mode TEXT NOT NULL DEFAULT 'co_up',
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
        CREATE TABLE IF NOT EXISTS season_champions (
          id TEXT PRIMARY KEY,
          season_number INTEGER NOT NULL,
          label TEXT NOT NULL,
          player_id TEXT NOT NULL,
          player_name TEXT NOT NULL,
          game_mode TEXT NOT NULL,
          peak_elo INTEGER NOT NULL DEFAULT 1200,
          awarded_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS session_tokens (
          token TEXT PRIMARY KEY,
          player_id TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          last_used_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_session_tokens_player ON session_tokens(player_id);
        CREATE TABLE IF NOT EXISTS auth_rate_limits (
          key TEXT PRIMARY KEY,
          fail_count INTEGER NOT NULL DEFAULT 0,
          locked_until INTEGER NOT NULL DEFAULT 0,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS matchmaking_queue (
          player_id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          elo INTEGER NOT NULL,
          ranked_games INTEGER NOT NULL DEFAULT 0,
          avatar_color TEXT NOT NULL,
          game_mode TEXT NOT NULL,
          time_control TEXT NOT NULL,
          reveal_mode TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          last_seen_at INTEGER NOT NULL
        );
      `);
      // Safe column migrations for live Durable Object SQLite upgrades
      for (const ddl of [
        `ALTER TABLE players ADD COLUMN co_tuong_elo INTEGER NOT NULL DEFAULT 1200`,
        `ALTER TABLE players ADD COLUMN co_tuong_wins INTEGER NOT NULL DEFAULT 0`,
        `ALTER TABLE players ADD COLUMN co_tuong_losses INTEGER NOT NULL DEFAULT 0`,
        `ALTER TABLE players ADD COLUMN co_tuong_draws INTEGER NOT NULL DEFAULT 0`,
        `ALTER TABLE players ADD COLUMN ranked_games_co_up INTEGER NOT NULL DEFAULT 0`,
        `ALTER TABLE players ADD COLUMN ranked_games_co_tuong INTEGER NOT NULL DEFAULT 0`,
        `ALTER TABLE players ADD COLUMN normal_games INTEGER NOT NULL DEFAULT 0`,
        `ALTER TABLE rooms ADD COLUMN tournament_id TEXT`,
        `ALTER TABLE rooms ADD COLUMN game_mode TEXT NOT NULL DEFAULT 'co_up'`,
        `ALTER TABLE rooms ADD COLUMN match_type TEXT NOT NULL DEFAULT 'casual'`,
        `ALTER TABLE matches ADD COLUMN game_mode TEXT NOT NULL DEFAULT 'co_up'`,
        `ALTER TABLE matches ADD COLUMN match_type TEXT NOT NULL DEFAULT 'casual'`,
        `ALTER TABLE matches ADD COLUMN result_json TEXT`,
        `ALTER TABLE matches ADD COLUMN red_id TEXT`,
        `ALTER TABLE matches ADD COLUMN black_id TEXT`,
        `ALTER TABLE matches ADD COLUMN replay_json TEXT`,
        `ALTER TABLE tournaments ADD COLUMN game_mode TEXT NOT NULL DEFAULT 'co_up'`,
        `ALTER TABLE player_wallets ADD COLUMN pro_plan TEXT NOT NULL DEFAULT 'none'`,
        `ALTER TABLE player_wallets ADD COLUMN ad_free INTEGER NOT NULL DEFAULT 0`,
        `ALTER TABLE player_wallets ADD COLUMN account_name TEXT`,
        `ALTER TABLE player_wallets ADD COLUMN solved_puzzles_json TEXT NOT NULL DEFAULT '[]'`,
        `ALTER TABLE player_wallets ADD COLUMN weekly_quests_json TEXT NOT NULL DEFAULT '{}'`,
        `ALTER TABLE player_wallets ADD COLUMN cloud_backup_json TEXT`,
        `ALTER TABLE player_wallets ADD COLUMN cloud_backup_at INTEGER NOT NULL DEFAULT 0`,
        `ALTER TABLE accounts ADD COLUMN recovery_email TEXT`,
        `ALTER TABLE accounts ADD COLUMN recovery_code_hash TEXT`,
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

  private cleanupSyntheticTestData(): { deletedPlayers: number; deletedMatches: number; deletedTours: number } {
    const oldIds = ['cup-chop-hoang-hon', 'dau-truong-nhanh-vn', 'giai-an-quan-cao-thu'];
    let deletedTours = 0;
    for (const oldId of oldIds) {
      this.ctx.storage.sql.exec(`DELETE FROM tournament_entries WHERE tournament_id = ?`, oldId);
      const res = this.ctx.storage.sql.exec(`DELETE FROM tournaments WHERE id = ?`, oldId);
      deletedTours += res.rowsWritten;
    }

    this.ctx.storage.sql.exec(`DELETE FROM match_assignments WHERE player_id LIKE 'e2e-%' OR player_id LIKE 'test-%'`);
    this.ctx.storage.sql.exec(`DELETE FROM matchmaking_queue WHERE player_id LIKE 'e2e-%' OR player_id LIKE 'test-%'`);
    this.ctx.storage.sql.exec(`DELETE FROM session_tokens WHERE player_id LIKE 'e2e-%' OR player_id LIKE 'test-%'`);
    const staleRateLimitCutoff = Date.now() - 24 * 3600_000;
    this.ctx.storage.sql.exec(
      `DELETE FROM auth_rate_limits
       WHERE key LIKE '%:tester_%'
          OR key LIKE '%:e2e-%'
          OR key LIKE '%:e2e_%'
          OR key LIKE '%:test-%'
          OR (locked_until > 0 AND locked_until < ?)
          OR (locked_until = 0 AND updated_at < ?)`,
      Date.now(),
      staleRateLimitCutoff,
    );
    const pDel = this.ctx.storage.sql.exec(
      `DELETE FROM players
       WHERE id LIKE 'e2e-%'
          OR id LIKE 'test-%'
          OR (name IN ('Kỳ Thủ Đỏ', 'Kỳ Thủ Đen', 'Kỳ Thủ Tướng') AND id NOT IN (SELECT player_id FROM accounts))`,
    );
    this.ctx.storage.sql.exec(
      `DELETE FROM player_wallets WHERE player_id LIKE 'e2e-%' OR player_id LIKE 'test-%' OR account_name LIKE 'tester_%'`,
    );
    this.ctx.storage.sql.exec(
      `DELETE FROM accounts WHERE player_id LIKE 'e2e-%' OR player_id LIKE 'test-%' OR username LIKE 'tester_%'`,
    );
    this.ctx.storage.sql.exec(
      `DELETE FROM tournament_entries
       WHERE player_id LIKE 'e2e-%'
          OR player_id LIKE 'test-%'
          OR player_name IN ('Kỳ Thủ Đỏ', 'Kỳ Thủ Đen', 'Kỳ Thủ Tướng')`,
    );
    this.ctx.storage.sql.exec(
      `DELETE FROM rooms
       WHERE host_name IN ('Kỳ Thủ Đỏ', 'Kỳ Thủ Đen', 'Kỳ Thủ Tướng')
          OR host_name LIKE 'E2E%'
          OR host_name LIKE 'test-%'`,
    );
    this.ctx.storage.sql.exec(
      `DELETE FROM season_champions WHERE player_id LIKE 'e2e-%' OR player_id LIKE 'test-%'`,
    );
    const mDel = this.ctx.storage.sql.exec(
      `DELETE FROM matches
       WHERE (red_name = 'Kỳ Thủ Đỏ' AND (black_name = 'Kỳ Thủ Đen' OR black_name = 'Kỳ Thủ Tướng'))
          OR red_id LIKE 'e2e-%'
          OR black_id LIKE 'e2e-%'
          OR red_id LIKE 'test-%'
          OR black_id LIKE 'test-%'`,
    );

    // Prune stale 0-game anonymous guest rows older than 24h not bound to any registered account
    const staleCutoff = Date.now() - 24 * 3600_000;
    this.ctx.storage.sql.exec(
      `DELETE FROM players
       WHERE id LIKE 'p-%'
         AND updated_at < ?
         AND (wins + losses + draws + co_tuong_wins + co_tuong_losses + co_tuong_draws + normal_games) = 0
         AND id NOT IN (SELECT player_id FROM accounts)`,
      staleCutoff,
    );

    return {
      deletedPlayers: pDel.rowsWritten,
      deletedMatches: mDel.rowsWritten,
      deletedTours,
    };
  }

  async cleanupTestData(): Promise<{ deletedPlayers: number; deletedMatches: number; deletedTours: number }> {
    return this.cleanupSyntheticTestData();
  }

  private seedTournamentsIfEmpty(): void {
    const oldIds = ['cup-chop-hoang-hon', 'dau-truong-nhanh-vn', 'giai-an-quan-cao-thu'];
    for (const oldId of oldIds) {
      this.ctx.storage.sql.exec(`DELETE FROM tournament_entries WHERE tournament_id = ?`, oldId);
      this.ctx.storage.sql.exec(`DELETE FROM tournaments WHERE id = ?`, oldId);
    }

    const weekAhead = Date.now() + 7 * 24 * 3600_000;
    const seeds = [
      {
        id: 'swiss-1200',
        name: 'Giải Swiss 12:00 (Trưa)',
        subtitle: 'Cờ Úp · Khung giờ trưa 12:00 · Hệ Thụy Sĩ 5+3 · Lật quân công khai',
        format: 'Swiss · 12:00',
        gameMode: 'co_up',
        timeControl: 'blitz5',
        revealMode: 'flip',
        prizeCoins: 1500,
        prizeGems: 30,
        endsAt: weekAhead,
      },
      {
        id: 'swiss-1900',
        name: 'Giải Swiss 19:00 (Tối)',
        subtitle: 'Cờ Úp · Khung giờ vàng 19:00 · Hệ Thụy Sĩ 10+5 · Không lật quân ăn',
        format: 'Swiss · 19:00',
        gameMode: 'co_up',
        timeControl: 'rapid10',
        revealMode: 'hide',
        prizeCoins: 2500,
        prizeGems: 50,
        endsAt: weekAhead,
      },
      {
        id: 'swiss-ct-2000',
        name: 'Giải Swiss Cờ Tướng 20:00',
        subtitle: 'Cờ Tướng truyền thống · Khung giờ 20:00 · Hệ Thụy Sĩ 10+5 · Tính Elo Cờ Tướng',
        format: 'Swiss · 20:00',
        gameMode: 'co_tuong',
        timeControl: 'rapid10',
        revealMode: 'flip',
        prizeCoins: 2800,
        prizeGems: 60,
        endsAt: weekAhead,
      },
      {
        id: 'swiss-2100',
        name: 'Giải Swiss 21:00 (Cao Thủ)',
        subtitle: 'Cờ Úp · Khung giờ tối 21:00 · Hệ Thụy Sĩ 10+5 · Chỉ người ăn thấy',
        format: 'Swiss · 21:00',
        gameMode: 'co_up',
        timeControl: 'rapid10',
        revealMode: 'capturer',
        prizeCoins: 3500,
        prizeGems: 80,
        endsAt: weekAhead,
      },
    ];

    for (const s of seeds) {
      this.ctx.storage.sql.exec(
        `INSERT INTO tournaments (id, name, subtitle, format, game_mode, time_control, reveal_mode, prize_coins, prize_gems, status, ends_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           subtitle = excluded.subtitle,
           format = excluded.format,
           game_mode = excluded.game_mode,
           time_control = excluded.time_control,
           reveal_mode = excluded.reveal_mode,
           prize_coins = excluded.prize_coins,
           prize_gems = excluded.prize_gems`,
        s.id,
        s.name,
        s.subtitle,
        s.format,
        s.gameMode,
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
    const emptyRoomCutoff = Date.now() - 5 * 60_000;
    const rows = this.ctx.storage.sql
      .exec<{
        code: string;
        host_name: string;
        host_elo: number;
        game_mode: string;
        match_type: string;
        time_control: string;
        reveal_mode: string;
        is_public: number;
        tournament_id: string | null;
        status: string;
        players_count: number;
        spectators_count: number;
        created_at: number;
      }>(
        `SELECT code, host_name, host_elo, game_mode, match_type, time_control, reveal_mode, is_public, tournament_id, status, players_count, spectators_count, created_at
         FROM rooms
         WHERE is_public = 1
           AND status != 'finished'
           AND (players_count > 0 OR updated_at > ?)
           AND host_name NOT IN ('Kỳ Thủ Đỏ', 'Kỳ Thủ Đen', 'Kỳ Thủ Tướng')
           AND host_name NOT LIKE 'test-%'
         ORDER BY CASE WHEN status = 'waiting' THEN 0 ELSE 1 END, updated_at DESC
         LIMIT 50`,
        emptyRoomCutoff,
      )
      .toArray();

    return rows.map((r) => ({
      code: r.code,
      hostName: r.host_name,
      hostElo: r.host_elo,
      gameMode: (r.game_mode === 'co_tuong' ? 'co_tuong' : 'co_up') as GameMode,
      matchType: (r.match_type === 'ranked' || r.match_type === 'swiss' ? r.match_type : 'casual') as MatchType,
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

  private ensurePlayerRow(id: string, name = 'Kỳ Thủ', avatarColor = '#b33724'): PlayerSqlRow {
    const now = Date.now();
    const rows = this.ctx.storage.sql
      .exec<PlayerSqlRow>(
        `SELECT id, name, avatar_color, elo, wins, losses, draws,
                co_tuong_elo, co_tuong_wins, co_tuong_losses, co_tuong_draws,
                ranked_games_co_up, ranked_games_co_tuong, normal_games, updated_at
         FROM players WHERE id = ?`,
        id,
      )
      .toArray();
    if (rows.length > 0) return rows[0];

    const safeName = name.trim().slice(0, 28) || 'Kỳ Thủ';
    const safeColor = avatarColor || '#b33724';
    this.ctx.storage.sql.exec(
      `INSERT INTO players (
         id, name, avatar_color, elo, wins, losses, draws,
         co_tuong_elo, co_tuong_wins, co_tuong_losses, co_tuong_draws,
         ranked_games_co_up, ranked_games_co_tuong, normal_games, updated_at
       ) VALUES (?, ?, ?, ?, 0, 0, 0, ?, 0, 0, 0, 0, 0, 0, ?)`,
      id,
      safeName,
      safeColor,
      INITIAL_ELO,
      INITIAL_ELO,
      now,
    );
    return {
      id,
      name: safeName,
      avatar_color: safeColor,
      elo: INITIAL_ELO,
      wins: 0,
      losses: 0,
      draws: 0,
      co_tuong_elo: INITIAL_ELO,
      co_tuong_wins: 0,
      co_tuong_losses: 0,
      co_tuong_draws: 0,
      ranked_games_co_up: 0,
      ranked_games_co_tuong: 0,
      normal_games: 0,
      updated_at: now,
    };
  }

  private getModeStatsFromRow(row: PlayerSqlRow, mode: GameMode): ModeRatingStats {
    if (mode === 'co_tuong') {
      const games = Math.max(
        row.ranked_games_co_tuong,
        row.co_tuong_wins + row.co_tuong_losses + row.co_tuong_draws,
      );
      return {
        elo: row.co_tuong_elo,
        wins: row.co_tuong_wins,
        losses: row.co_tuong_losses,
        draws: row.co_tuong_draws,
        rankedGames: games,
        placementRemaining: Math.max(0, PLACEMENT_GAMES_REQUIRED - games),
      };
    }
    const games = Math.max(row.ranked_games_co_up, row.wins + row.losses + row.draws);
    return {
      elo: row.elo,
      wins: row.wins,
      losses: row.losses,
      draws: row.draws,
      rankedGames: games,
      placementRemaining: Math.max(0, PLACEMENT_GAMES_REQUIRED - games),
    };
  }

  private listChampionsForPlayer(playerId: string): SeasonChampionInfo[] {
    const rows = this.ctx.storage.sql
      .exec<{
        season_number: number;
        label: string;
        game_mode: string;
        peak_elo: number;
        awarded_at: number;
      }>(
        `SELECT season_number, label, game_mode, peak_elo, awarded_at
         FROM season_champions
         WHERE player_id = ?
         ORDER BY season_number DESC, awarded_at DESC`,
        playerId,
      )
      .toArray();
    return rows.map((r) => ({
      seasonNumber: r.season_number,
      label: r.label,
      gameMode: (r.game_mode === 'co_tuong' ? 'co_tuong' : 'co_up') as GameMode,
      peakElo: r.peak_elo,
      awardedAt: r.awarded_at,
    }));
  }

  private formatPlayerProfile(row: PlayerSqlRow): PlayerProfile {
    const coUp = this.getModeStatsFromRow(row, 'co_up');
    const coTuong = this.getModeStatsFromRow(row, 'co_tuong');
    return {
      id: row.id,
      name: row.name,
      avatarColor: row.avatar_color,
      elo: coUp.elo,
      wins: coUp.wins,
      losses: coUp.losses,
      draws: coUp.draws,
      ratings: {
        co_up: coUp,
        co_tuong: coTuong,
      },
      normalGamesPlayed: row.normal_games,
      rankedUnlocked: isRankedUnlocked(row.normal_games),
      championTitles: this.listChampionsForPlayer(row.id),
    };
  }

  async getPlayerProfile(id: string): Promise<PlayerProfile> {
    const row = this.ensurePlayerRow(id);
    return this.formatPlayerProfile(row);
  }

  async getPlayerModeSeatRating(
    id: string,
    gameMode: GameMode,
    name?: string,
    avatarColor?: string,
  ): Promise<{ elo: number; rankedGames: number; rankedUnlocked: boolean }> {
    const row = this.ensurePlayerRow(id, name, avatarColor);
    const stats = this.getModeStatsFromRow(row, gameMode);
    return { elo: stats.elo, rankedGames: stats.rankedGames, rankedUnlocked: isRankedUnlocked(row.normal_games) };
  }

  async recordNormalGame(id: string, name?: string, avatarColor?: string): Promise<PlayerProfile> {
    this.ensurePlayerRow(id, name, avatarColor);
    this.ctx.storage.sql.exec(
      `UPDATE players SET normal_games = normal_games + 1, updated_at = ? WHERE id = ?`,
      Date.now(),
      id,
    );
    return this.getPlayerProfile(id);
  }

  async listSeasonChampions(gameMode?: GameMode): Promise<Array<SeasonChampionInfo & { playerId: string; playerName: string }>> {
    const rows = gameMode
      ? this.ctx.storage.sql
          .exec<{
            season_number: number;
            label: string;
            player_id: string;
            player_name: string;
            game_mode: string;
            peak_elo: number;
            awarded_at: number;
          }>(
            `SELECT season_number, label, player_id, player_name, game_mode, peak_elo, awarded_at
             FROM season_champions WHERE game_mode = ? ORDER BY season_number DESC`,
            gameMode,
          )
          .toArray()
      : this.ctx.storage.sql
          .exec<{
            season_number: number;
            label: string;
            player_id: string;
            player_name: string;
            game_mode: string;
            peak_elo: number;
            awarded_at: number;
          }>(
            `SELECT season_number, label, player_id, player_name, game_mode, peak_elo, awarded_at
             FROM season_champions ORDER BY season_number DESC, game_mode ASC`,
          )
          .toArray();
    return rows.map((r) => ({
      seasonNumber: r.season_number,
      label: r.label,
      playerId: r.player_id,
      playerName: r.player_name,
      gameMode: (r.game_mode === 'co_tuong' ? 'co_tuong' : 'co_up') as GameMode,
      peakElo: r.peak_elo,
      awardedAt: r.awarded_at,
    }));
  }

  async awardSeasonChampion(input: {
    seasonNumber: number;
    gameMode: GameMode;
    playerId?: string;
  }): Promise<SeasonChampionInfo & { playerId: string; playerName: string }> {
    const seasonNum = Math.max(1, Math.floor(input.seasonNumber));
    const label = `Vô Địch Mùa ${seasonNum}`;
    const mode: GameMode = input.gameMode === 'co_tuong' ? 'co_tuong' : 'co_up';

    let target: PlayerSqlRow | null = null;
    if (input.playerId) {
      target = this.ensurePlayerRow(input.playerId);
    } else {
      const orderCol = mode === 'co_tuong' ? 'co_tuong_elo' : 'elo';
      const top = this.ctx.storage.sql
        .exec<PlayerSqlRow>(
          `SELECT id, name, avatar_color, elo, wins, losses, draws,
                  co_tuong_elo, co_tuong_wins, co_tuong_losses, co_tuong_draws,
                  ranked_games_co_up, ranked_games_co_tuong, normal_games, updated_at
           FROM players ORDER BY ${orderCol} DESC, updated_at DESC LIMIT 1`,
        )
        .toArray();
      target = top[0] ?? null;
    }

    if (!target) {
      throw new Error('Chưa có kỳ thủ để trao danh hiệu mùa giải.');
    }

    const peakElo = mode === 'co_tuong' ? target.co_tuong_elo : target.elo;
    const now = Date.now();
    const recordId = `season-${seasonNum}-${mode}`;
    this.ctx.storage.sql.exec(
      `INSERT INTO season_champions (id, season_number, label, player_id, player_name, game_mode, peak_elo, awarded_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         label = excluded.label,
         player_id = excluded.player_id,
         player_name = excluded.player_name,
         peak_elo = excluded.peak_elo,
         awarded_at = excluded.awarded_at`,
      recordId,
      seasonNum,
      label,
      target.id,
      target.name,
      mode,
      peakElo,
      now,
    );

    return {
      seasonNumber: seasonNum,
      label,
      playerId: target.id,
      playerName: target.name,
      gameMode: mode,
      peakElo,
      awardedAt: now,
    };
  }

  async upsertProfile(input: {
    id: string;
    name: string;
    avatarColor?: string;
  }): Promise<PlayerProfile> {
    const now = Date.now();
    const safeName = input.name.trim().slice(0, 28) || 'Kỳ Thủ';
    const safeColor = input.avatarColor || '#b33724';
    this.ensurePlayerRow(input.id, safeName, safeColor);
    this.ctx.storage.sql.exec(
      `UPDATE players SET name = ?, avatar_color = ?, updated_at = ? WHERE id = ?`,
      safeName,
      safeColor,
      now,
      input.id,
    );
    return this.getPlayerProfile(input.id);
  }

  private issueSessionToken(playerId: string): string {
    const now = Date.now();
    const token = `${crypto.randomUUID()}-${crypto.randomUUID()}`;
    this.ctx.storage.sql.exec(
      `INSERT INTO session_tokens (token, player_id, created_at, last_used_at) VALUES (?, ?, ?, ?)`,
      token,
      playerId,
      now,
      now,
    );
    const active = this.ctx.storage.sql
      .exec<{ token: string }>(
        `SELECT token FROM session_tokens WHERE player_id = ? ORDER BY created_at DESC`,
        playerId,
      )
      .toArray();
    for (const stale of active.slice(10)) {
      this.ctx.storage.sql.exec(`DELETE FROM session_tokens WHERE token = ?`, stale.token);
    }
    return token;
  }

  private revokeSessionTokensForPlayer(playerId: string): void {
    this.ctx.storage.sql.exec(`DELETE FROM session_tokens WHERE player_id = ?`, playerId);
  }

  async issueSessionTokenRpc(playerId: string): Promise<string> {
    return this.issueSessionToken(playerId);
  }

  async verifySessionToken(token: string | null | undefined): Promise<{ playerId: string } | null> {
    const clean = token?.trim();
    if (!clean) return null;
    const rows = this.ctx.storage.sql
      .exec<{ player_id: string }>(`SELECT player_id FROM session_tokens WHERE token = ?`, clean)
      .toArray();
    if (rows.length === 0) return null;
    this.ctx.storage.sql.exec(`UPDATE session_tokens SET last_used_at = ? WHERE token = ?`, Date.now(), clean);
    return { playerId: rows[0].player_id };
  }

  async hasProtectedIdentity(playerId: string): Promise<boolean> {
    const hasAccount =
      (this.ctx.storage.sql
        .exec<{ c: number }>(`SELECT COUNT(*) as c FROM accounts WHERE player_id = ?`, playerId)
        .toArray()[0]?.c ?? 0) > 0;
    if (hasAccount) return true;
    const hasToken =
      (this.ctx.storage.sql
        .exec<{ c: number }>(`SELECT COUNT(*) as c FROM session_tokens WHERE player_id = ?`, playerId)
        .toArray()[0]?.c ?? 0) > 0;
    return hasToken;
  }

  async getAccountPlayerId(username: string): Promise<string | null> {
    const cleanUser = this.normalizeAccountUsername(username);
    const rows = this.ctx.storage.sql
      .exec<{ player_id: string }>(`SELECT player_id FROM accounts WHERE username = ?`, cleanUser)
      .toArray();
    return rows[0]?.player_id ?? null;
  }

  async getLeaderboard(limit = 30, gameMode: GameMode = 'co_up'): Promise<LeaderboardEntry[]> {
    const mode: GameMode = gameMode === 'co_tuong' ? 'co_tuong' : 'co_up';
    const orderSql =
      mode === 'co_tuong'
        ? `ORDER BY co_tuong_elo DESC, co_tuong_wins DESC, updated_at DESC`
        : `ORDER BY elo DESC, wins DESC, updated_at DESC`;
    const activeCond =
      mode === 'co_tuong'
        ? `(ranked_games_co_tuong > 0 OR co_tuong_wins + co_tuong_losses + co_tuong_draws > 0)`
        : `(ranked_games_co_up > 0 OR wins + losses + draws > 0)`;
    const nonSyntheticCond = `id NOT LIKE 'e2e-%' AND id NOT LIKE 'test-%' AND name NOT IN ('Kỳ Thủ Đỏ', 'Kỳ Thủ Đen', 'Kỳ Thủ Tướng')`;
    const safeLimit = Math.min(Math.max(limit, 1), 100);

    const rows = this.ctx.storage.sql
      .exec<PlayerSqlRow>(
        `SELECT id, name, avatar_color, elo, wins, losses, draws,
                co_tuong_elo, co_tuong_wins, co_tuong_losses, co_tuong_draws,
                ranked_games_co_up, ranked_games_co_tuong, normal_games, updated_at
         FROM players
         WHERE ${activeCond} AND ${nonSyntheticCond}
         ${orderSql}
         LIMIT ?`,
        safeLimit,
      )
      .toArray();

    const champions = await this.listSeasonChampions(mode);
    const champByPlayer = new Map<string, string>();
    for (const c of champions) {
      if (!champByPlayer.has(c.playerId)) {
        champByPlayer.set(c.playerId, c.label);
      }
    }

    return rows.map((r) => {
      const stats = this.getModeStatsFromRow(r, mode);
      return {
        id: r.id,
        name: r.name,
        avatarColor: r.avatar_color,
        elo: stats.elo,
        wins: stats.wins,
        losses: stats.losses,
        draws: stats.draws,
        gameMode: mode,
        rankedGames: stats.rankedGames,
        activeChampionLabel: champByPlayer.get(r.id) ?? null,
        updatedAt: r.updated_at,
      };
    });
  }

  async getRecentMatches(limit = 25, gameMode?: GameMode) {
    const res = await this.listMatchesPaged({ limit, offset: 0, gameMode });
    return res.matches;
  }

  async listMatchesPaged(opts?: {
    limit?: number;
    offset?: number;
    gameMode?: GameMode;
    playerId?: string;
  }): Promise<{
    matches: Array<{
      id: string;
      roomCode: string;
      gameMode: GameMode;
      matchType: MatchType;
      redId: string | null;
      blackId: string | null;
      redName: string;
      blackName: string;
      winner: Side | null;
      reason: string;
      movesCount: number;
      timeControl: string;
      revealMode: string;
      playedAt: number;
      hasReplay: boolean;
    }>;
    total: number;
    hasMore: boolean;
  }> {
    const safeLimit = Math.min(Math.max(opts?.limit ?? 20, 1), 50);
    const safeOffset = Math.max(opts?.offset ?? 0, 0);
    const clauses: string[] = [];
    const bindings: Array<string | number> = [];

    if (opts?.gameMode) {
      clauses.push('game_mode = ?');
      bindings.push(opts.gameMode);
    }
    if (opts?.playerId) {
      clauses.push('(red_id = ? OR black_id = ?)');
      bindings.push(opts.playerId, opts.playerId);
    } else {
      // Public community match feed excludes synthetic test fixtures and 0-2 move instant-abort stubs
      clauses.push(
        `NOT (red_name = 'Kỳ Thủ Đỏ' AND black_name IN ('Kỳ Thủ Đen', 'Kỳ Thủ Tướng'))`,
      );
      clauses.push(`(red_id IS NULL OR (red_id NOT LIKE 'e2e-%' AND red_id NOT LIKE 'test-%'))`);
      clauses.push(`(black_id IS NULL OR (black_id NOT LIKE 'e2e-%' AND black_id NOT LIKE 'test-%'))`);
      clauses.push(`moves_count >= 4`);
    }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const total =
      this.ctx.storage.sql
        .exec<{ c: number }>(`SELECT COUNT(*) as c FROM matches ${whereSql}`, ...bindings)
        .toArray()[0]?.c ?? 0;

    const rows = this.ctx.storage.sql
      .exec<{
        id: string;
        room_code: string;
        game_mode: string;
        match_type: string;
        red_id: string | null;
        black_id: string | null;
        red_name: string;
        black_name: string;
        winner: string | null;
        reason: string;
        moves_count: number;
        time_control: string;
        reveal_mode: string;
        played_at: number;
        has_replay: number;
      }>(
        `SELECT id, room_code, game_mode, match_type, red_id, black_id, red_name, black_name, winner, reason, moves_count, time_control, reveal_mode, played_at,
                CASE WHEN replay_json IS NOT NULL AND length(replay_json) > 2 THEN 1 ELSE 0 END as has_replay
         FROM matches ${whereSql} ORDER BY played_at DESC LIMIT ? OFFSET ?`,
        ...bindings,
        safeLimit,
        safeOffset,
      )
      .toArray();

    return {
      matches: rows.map((r) => ({
        id: r.id,
        roomCode: r.room_code,
        gameMode: (r.game_mode === 'co_tuong' ? 'co_tuong' : 'co_up') as GameMode,
        matchType: (r.match_type === 'ranked' || r.match_type === 'swiss' ? r.match_type : 'casual') as MatchType,
        redId: r.red_id ?? null,
        blackId: r.black_id ?? null,
        redName: r.red_name,
        blackName: r.black_name,
        winner: (r.winner as Side | null) ?? null,
        reason: r.reason,
        movesCount: r.moves_count,
        timeControl: r.time_control,
        revealMode: r.reveal_mode,
        playedAt: r.played_at,
        hasReplay: r.has_replay === 1,
      })),
      total,
      hasMore: safeOffset + rows.length < total,
    };
  }

  async getMatchReplay(matchId: string): Promise<{
    match: {
      id: string;
      roomCode: string;
      gameMode: GameMode;
      matchType: MatchType;
      redId: string | null;
      blackId: string | null;
      redName: string;
      blackName: string;
      winner: Side | null;
      reason: string;
      movesCount: number;
      timeControl: string;
      revealMode: string;
      playedAt: number;
    };
    replay: MatchReplayPayload | null;
  } | null> {
    const rows = this.ctx.storage.sql
      .exec<{
        id: string;
        room_code: string;
        game_mode: string;
        match_type: string;
        red_id: string | null;
        black_id: string | null;
        red_name: string;
        black_name: string;
        winner: string | null;
        reason: string;
        moves_count: number;
        time_control: string;
        reveal_mode: string;
        played_at: number;
        replay_json: string | null;
      }>(
        `SELECT id, room_code, game_mode, match_type, red_id, black_id, red_name, black_name, winner, reason, moves_count, time_control, reveal_mode, played_at, replay_json
         FROM matches WHERE id = ?`,
        matchId,
      )
      .toArray();
    if (rows.length === 0) return null;
    const r = rows[0];
    return {
      match: {
        id: r.id,
        roomCode: r.room_code,
        gameMode: (r.game_mode === 'co_tuong' ? 'co_tuong' : 'co_up') as GameMode,
        matchType: (r.match_type === 'ranked' || r.match_type === 'swiss' ? r.match_type : 'casual') as MatchType,
        redId: r.red_id ?? null,
        blackId: r.black_id ?? null,
        redName: r.red_name,
        blackName: r.black_name,
        winner: (r.winner as Side | null) ?? null,
        reason: r.reason,
        movesCount: r.moves_count,
        timeControl: r.time_control,
        revealMode: r.reveal_mode,
        playedAt: r.played_at,
      },
      replay: r.replay_json ? (JSON.parse(r.replay_json) as MatchReplayPayload) : null,
    };
  }

  async listPublicRooms(): Promise<PublicRoomSummary[]> {
    return this.getPublicRoomsSync();
  }

  async upsertRoom(summary: {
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
    playersCount: number;
    spectatorsCount: number;
  }): Promise<void> {
    const now = Date.now();
    const gameMode: GameMode = summary.gameMode ?? 'co_up';
    const matchType: MatchType = summary.matchType ?? (summary.tournamentId ? 'swiss' : 'casual');
    this.ctx.storage.sql.exec(
      `INSERT INTO rooms (code, host_name, host_elo, game_mode, match_type, time_control, reveal_mode, is_public, tournament_id, status, players_count, spectators_count, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(code) DO UPDATE SET
         host_name = excluded.host_name,
         host_elo = excluded.host_elo,
         game_mode = excluded.game_mode,
         match_type = excluded.match_type,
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
      gameMode,
      matchType,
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

  async enqueueMatchmake(input: Parameters<LobbyDO['enqueueMatchmakeOnce']>[0]) {
    return this.ctx.blockConcurrencyWhile(() => this.enqueueMatchmakeOnce(input));
  }

  private async enqueueMatchmakeOnce(input: {
    playerId: string;
    name: string;
    elo?: number;
    avatarColor: string;
    gameMode?: GameMode;
    timeControl: TimeControlId;
    revealMode: RevealMode;
  }): Promise<
    | {
        status: 'locked';
        code: 'RANKED_LOCKED';
        error: string;
        normalGamesPlayed: number;
        requiredNormalGames: number;
      }
    | { status: 'matched'; roomCode: string; gameMode: GameMode }
    | {
        status: 'queued';
        queuePosition: number;
        waitedMs: number;
        searchRange: number;
        botSuggestAfterMs: number;
      }
  > {
    const now = Date.now();
    const gameMode: GameMode = input.gameMode === 'co_tuong' ? 'co_tuong' : 'co_up';
    const revealMode: RevealMode = gameMode === 'co_tuong' ? 'flip' : input.revealMode;
    this.ctx.storage.sql.exec(`DELETE FROM match_assignments WHERE expires_at <= ?`, now);
    const assigned = this.ctx.storage.sql.exec<{ room_code: string; game_mode: GameMode }>(
      `SELECT room_code, game_mode FROM match_assignments WHERE player_id = ?`, input.playerId,
    ).toArray()[0];
    if (assigned) return { status: 'matched', roomCode: assigned.room_code, gameMode: assigned.game_mode };
    const playerRow = this.ensurePlayerRow(input.playerId, input.name, input.avatarColor);

    if (!isRankedUnlocked(playerRow.normal_games)) {
      return {
        status: 'locked',
        code: 'RANKED_LOCKED',
        error: `Tài khoản mới cần hoàn thành tối thiểu ${NORMAL_GAMES_FOR_RANKED} ván thường (Đánh với Bot hoặc Phòng Tùy chọn) trước khi vào ghép trận Ranked (${playerRow.normal_games}/${NORMAL_GAMES_FOR_RANKED}).`,
        normalGamesPlayed: playerRow.normal_games,
        requiredNormalGames: NORMAL_GAMES_FOR_RANKED,
      };
    }

    const modeStats = this.getModeStatsFromRow(playerRow, gameMode);
    const existingRows = this.ctx.storage.sql
      .exec<MatchmakingQueueRow>(
        `SELECT player_id, name, elo, ranked_games, avatar_color, game_mode, time_control, reveal_mode, created_at, last_seen_at
         FROM matchmaking_queue WHERE player_id = ?`,
        input.playerId,
      )
      .toArray();
    const existingTicket =
      existingRows[0] &&
      existingRows[0].game_mode === gameMode &&
      existingRows[0].time_control === input.timeControl &&
      existingRows[0].reveal_mode === revealMode
        ? existingRows[0]
        : null;
    const createdAt = existingTicket ? existingTicket.created_at : now;

    // Prune heartbeat timeouts (>35s without poll) and remove self before matching
    this.ctx.storage.sql.exec(
      `DELETE FROM matchmaking_queue WHERE last_seen_at <= ? OR player_id = ?`,
      now - 35_000,
      input.playerId,
    );

    const candidates = this.ctx.storage.sql
      .exec<MatchmakingQueueRow>(
        `SELECT player_id, name, elo, ranked_games, avatar_color, game_mode, time_control, reveal_mode, created_at, last_seen_at
         FROM matchmaking_queue
         WHERE game_mode = ? AND time_control = ? AND reveal_mode = ?
         ORDER BY created_at ASC`,
        gameMode,
        input.timeControl,
        revealMode,
      )
      .toArray();

    const myWaitedMs = now - createdAt;
    let opponent: MatchmakingQueueRow | null = null;
    let bestDiff = Infinity;

    for (const candidate of candidates) {
      const ok = canMatchPlayers(
        {
          elo: modeStats.elo,
          waitedMs: myWaitedMs,
          rankedGames: modeStats.rankedGames,
          gameMode,
        },
        {
          elo: candidate.elo,
          waitedMs: now - candidate.created_at,
          rankedGames: candidate.ranked_games,
          gameMode: candidate.game_mode as GameMode,
        },
      );
      if (!ok) continue;
      const diff = Math.abs(modeStats.elo - candidate.elo);
      if (diff < bestDiff) {
        bestDiff = diff;
        opponent = candidate;
      }
    }

    if (opponent) {
      const code = this.generateRoomCode();
      const roomStub = this.env.GAME_ROOM.getByName(code);
      await roomStub.initRoom({
        code,
        hostName: opponent.name,
        hostElo: opponent.elo,
        gameMode,
        matchType: 'ranked',
        timeControl: input.timeControl,
        revealMode,
        isPublic: false,
        reservedSeats: { red: opponent.player_id, black: input.playerId },
      });

      this.ctx.storage.transactionSync(() => {
        this.ctx.storage.sql.exec(`DELETE FROM matchmaking_queue WHERE player_id = ?`, opponent.player_id);
        for (const playerId of [opponent.player_id, input.playerId]) {
          this.ctx.storage.sql.exec(
            `INSERT OR REPLACE INTO match_assignments (player_id, room_code, game_mode, expires_at) VALUES (?, ?, ?, ?)`,
            playerId, code, gameMode, Date.now() + 5 * 60_000,
          );
        }
      });

      await this.upsertRoom({
        code,
        hostName: opponent.name,
        hostElo: opponent.elo,
        gameMode,
        matchType: 'ranked',
        timeControl: input.timeControl,
        revealMode,
        isPublic: false,
        status: 'waiting',
        playersCount: 0,
        spectatorsCount: 0,
      });

      return { status: 'matched', roomCode: code, gameMode };
    }

    this.ctx.storage.sql.exec(
      `INSERT INTO matchmaking_queue (player_id, name, elo, ranked_games, avatar_color, game_mode, time_control, reveal_mode, created_at, last_seen_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(player_id) DO UPDATE SET
         name = excluded.name,
         elo = excluded.elo,
         ranked_games = excluded.ranked_games,
         avatar_color = excluded.avatar_color,
         game_mode = excluded.game_mode,
         time_control = excluded.time_control,
         reveal_mode = excluded.reveal_mode,
         created_at = excluded.created_at,
         last_seen_at = excluded.last_seen_at`,
      input.playerId,
      input.name,
      modeStats.elo,
      modeStats.rankedGames,
      input.avatarColor,
      gameMode,
      input.timeControl,
      revealMode,
      createdAt,
      now,
    );

    const queuePosition =
      this.ctx.storage.sql
        .exec<{ c: number }>(`SELECT COUNT(*) as c FROM matchmaking_queue WHERE created_at <= ?`, createdAt)
        .toArray()[0]?.c ?? 1;

    return {
      status: 'queued',
      queuePosition,
      waitedMs: myWaitedMs,
      searchRange: computeMatchmakeRange(myWaitedMs, modeStats.rankedGames < PLACEMENT_GAMES_REQUIRED),
      botSuggestAfterMs: MATCHMAKE_BOT_SUGGEST_MS,
    };
  }

  async cancelMatchmake(playerId: string): Promise<void> {
    this.ctx.storage.sql.exec(`DELETE FROM matchmaking_queue WHERE player_id = ?`, playerId);
    this.ctx.storage.sql.exec(`DELETE FROM match_assignments WHERE player_id = ?`, playerId);
  }

  async recordMatchResult(input: MatchResultInput): Promise<RecordedMatchResult> {
    return this.ctx.storage.transactionSync(() => this.recordMatchResultOnce(input));
  }

  private saveMatchResult(matchId: string, result: RecordedMatchResult): RecordedMatchResult {
    this.ctx.storage.sql.exec(`UPDATE matches SET result_json = ? WHERE id = ?`, JSON.stringify(result), matchId);
    return result;
  }

  private recordMatchResultOnce(input: MatchResultInput): RecordedMatchResult {
    const previous = this.ctx.storage.sql.exec<{ result_json: string | null }>(
      `SELECT result_json FROM matches WHERE id = ?`, input.matchId,
    ).toArray()[0];
    if (previous) {
      if (!previous.result_json) throw new Error('Legacy match already recorded');
      return JSON.parse(previous.result_json) as RecordedMatchResult;
    }
    const now = Date.now();
    const gameMode: GameMode = input.gameMode === 'co_tuong' ? 'co_tuong' : 'co_up';
    const matchType: MatchType =
      input.matchType ?? (input.tournamentId ? 'swiss' : 'casual');

    this.ctx.storage.sql.exec(`DELETE FROM match_assignments WHERE room_code = ?`, input.roomCode);
    const redRow = this.ensurePlayerRow(input.redId, input.redName);
    const blackRow = this.ensurePlayerRow(input.blackId, input.blackName);
    const redStats = this.getModeStatsFromRow(redRow, gameMode);
    const blackStats = this.getModeStatsFromRow(blackRow, gameMode);

    this.ctx.storage.sql.exec(
      `INSERT OR IGNORE INTO matches (id, room_code, game_mode, match_type, red_id, black_id, red_name, black_name, winner, reason, moves_count, time_control, reveal_mode, played_at, replay_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      input.matchId,
      input.roomCode,
      gameMode,
      matchType,
      input.redId,
      input.blackId,
      input.redName,
      input.blackName,
      input.winner,
      input.reason,
      input.movesCount,
      input.timeControl,
      input.revealMode,
      now,
      input.replay ? JSON.stringify(input.replay) : null,
    );

    this.creditOutcomeToWallet(
      input.redId,
      input.winner === 'red' ? 'win' : input.winner === null ? 'draw' : 'loss',
      input.movesCount,
      { isRankedOrSwiss: matchType === 'ranked' || matchType === 'swiss' },
    );
    this.creditOutcomeToWallet(
      input.blackId,
      input.winner === 'black' ? 'win' : input.winner === null ? 'draw' : 'loss',
      input.movesCount,
      { isRankedOrSwiss: matchType === 'ranked' || matchType === 'swiss' },
    );

    if (matchType === 'casual') {
      this.ctx.storage.sql.exec(
        `UPDATE players SET name = ?, normal_games = normal_games + 1, updated_at = ? WHERE id = ?`,
        input.redName,
        now,
        input.redId,
      );
      this.ctx.storage.sql.exec(
        `UPDATE players SET name = ?, normal_games = normal_games + 1, updated_at = ? WHERE id = ?`,
        input.blackName,
        now,
        input.blackId,
      );
      return this.saveMatchResult(input.matchId, {
        redElo: redStats.elo,
        blackElo: blackStats.elo,
        redDelta: 0,
        blackDelta: 0,
        eloSummary: {
          rated: false,
          reason: 'Phòng Tùy chọn (Casual) không tính điểm Elo.',
          gameMode,
          matchType,
        },
      });
    }

    if (matchType === 'ranked' && input.redId !== input.blackId) {
      const oneHourAgo = now - 60 * 60_000;
      const pairRows = this.ctx.storage.sql
        .exec<{ result_json: string | null }>(
          `SELECT result_json FROM matches
           WHERE id != ? AND match_type = 'ranked' AND played_at >= ?
             AND ((red_id = ? AND black_id = ?) OR (red_id = ? AND black_id = ?))`,
          input.matchId,
          oneHourAgo,
          input.redId,
          input.blackId,
          input.blackId,
          input.redId,
        )
        .toArray();
      const recentRatedCount = pairRows.filter((row) => {
        if (!row.result_json) return false;
        try {
          const parsed = JSON.parse(row.result_json) as { eloSummary?: { rated?: boolean } };
          return parsed.eloSummary?.rated === true;
        } catch {
          return false;
        }
      }).length;
      if (recentRatedCount >= 3) {
        return this.saveMatchResult(input.matchId, {
          redElo: redStats.elo,
          blackElo: blackStats.elo,
          redDelta: 0,
          blackDelta: 0,
          eloSummary: {
            rated: false,
            reason: 'Giới hạn chống cày Elo: tối đa 3 ván Ranked tính điểm giữa cùng cặp đấu trong 1 giờ.',
            gameMode,
            matchType,
          },
        });
      }
    }

    const eloRes = calculateEloUpdate(
      redStats.elo,
      blackStats.elo,
      input.winner,
      redStats.rankedGames,
      blackStats.rankedGames,
    );

    const redWinInc = input.winner === 'red' ? 1 : 0;
    const redLossInc = input.winner === 'black' ? 1 : 0;
    const redDrawInc = input.winner === null ? 1 : 0;

    const blackWinInc = input.winner === 'black' ? 1 : 0;
    const blackLossInc = input.winner === 'red' ? 1 : 0;
    const blackDrawInc = input.winner === null ? 1 : 0;

    if (gameMode === 'co_tuong') {
      this.ctx.storage.sql.exec(
        `UPDATE players
         SET name = ?, co_tuong_elo = ?, co_tuong_wins = co_tuong_wins + ?, co_tuong_losses = co_tuong_losses + ?, co_tuong_draws = co_tuong_draws + ?, ranked_games_co_tuong = ?, updated_at = ?
         WHERE id = ?`,
        input.redName,
        eloRes.newRedElo,
        redWinInc,
        redLossInc,
        redDrawInc,
        redStats.rankedGames + 1,
        now,
        input.redId,
      );
      this.ctx.storage.sql.exec(
        `UPDATE players
         SET name = ?, co_tuong_elo = ?, co_tuong_wins = co_tuong_wins + ?, co_tuong_losses = co_tuong_losses + ?, co_tuong_draws = co_tuong_draws + ?, ranked_games_co_tuong = ?, updated_at = ?
         WHERE id = ?`,
        input.blackName,
        eloRes.newBlackElo,
        blackWinInc,
        blackLossInc,
        blackDrawInc,
        blackStats.rankedGames + 1,
        now,
        input.blackId,
      );
    } else {
      this.ctx.storage.sql.exec(
        `UPDATE players
         SET name = ?, elo = ?, wins = wins + ?, losses = losses + ?, draws = draws + ?, ranked_games_co_up = ?, updated_at = ?
         WHERE id = ?`,
        input.redName,
        eloRes.newRedElo,
        redWinInc,
        redLossInc,
        redDrawInc,
        redStats.rankedGames + 1,
        now,
        input.redId,
      );
      this.ctx.storage.sql.exec(
        `UPDATE players
         SET name = ?, elo = ?, wins = wins + ?, losses = losses + ?, draws = draws + ?, ranked_games_co_up = ?, updated_at = ?
         WHERE id = ?`,
        input.blackName,
        eloRes.newBlackElo,
        blackWinInc,
        blackLossInc,
        blackDrawInc,
        blackStats.rankedGames + 1,
        now,
        input.blackId,
      );
    }

    if (input.tournamentId) {
      this.updateTournamentStanding(
        input.tournamentId,
        input.redId,
        input.redName,
        eloRes.newRedElo,
        input.winner === 'red' ? 'win' : input.winner === null ? 'draw' : 'loss',
      );
      this.updateTournamentStanding(
        input.tournamentId,
        input.blackId,
        input.blackName,
        eloRes.newBlackElo,
        input.winner === 'black' ? 'win' : input.winner === null ? 'draw' : 'loss',
      );
    }

    return this.saveMatchResult(input.matchId, {
      redElo: eloRes.newRedElo,
      blackElo: eloRes.newBlackElo,
      redDelta: eloRes.redDelta,
      blackDelta: eloRes.blackDelta,
      eloSummary: {
        rated: true,
        reason:
          matchType === 'swiss'
            ? 'Giải Swiss tính Elo Ranked chính thức.'
            : 'Trận Ranked tính điểm Elo.',
        gameMode,
        matchType,
        red: {
          playerId: input.redId,
          oldElo: eloRes.oldRedElo,
          newElo: eloRes.newRedElo,
          delta: eloRes.redDelta,
          kFactor: eloRes.redK,
          oldTierId: eloRes.redRankChange.oldTier.id,
          oldTierName: eloRes.redRankChange.oldTier.name,
          newTierId: eloRes.redRankChange.newTier.id,
          newTierName: eloRes.redRankChange.newTier.name,
          rankDirection: eloRes.redRankChange.direction,
        },
        black: {
          playerId: input.blackId,
          oldElo: eloRes.oldBlackElo,
          newElo: eloRes.newBlackElo,
          delta: eloRes.blackDelta,
          kFactor: eloRes.blackK,
          oldTierId: eloRes.blackRankChange.oldTier.id,
          oldTierName: eloRes.blackRankChange.oldTier.name,
          newTierId: eloRes.blackRankChange.newTier.id,
          newTierName: eloRes.blackRankChange.newTier.name,
          rankDirection: eloRes.blackRankChange.direction,
        },
      },
    });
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
    weekly_quests_json: string;
    solved_puzzles_json: string;
    cloud_backup_json: string | null;
    cloud_backup_at: number;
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
        weekly_quests_json: string;
        solved_puzzles_json: string;
        cloud_backup_json: string | null;
        cloud_backup_at: number;
        pro_plan: string;
        ad_free: number;
        account_name: string | null;
      }>(
        `SELECT player_id, coins, gems, checkin_streak, last_checkin_day, owned_json, equipped_json,
                quests_json, weekly_quests_json, solved_puzzles_json, cloud_backup_json, cloud_backup_at,
                pro_plan, ad_free, account_name
         FROM player_wallets WHERE player_id = ?`,
        playerId,
      )
      .toArray();

    const today = todayUtcKey();
    const thisWeek = currentIsoWeekKey();
    if (rows.length > 0) {
      const row = rows[0];
      let dirty = false;
      try {
        const parsedQuests = JSON.parse(row.quests_json) as StoredQuests;
        if (parsedQuests.day !== today) {
          row.quests_json = JSON.stringify({ day: today, items: {} } satisfies StoredQuests);
          dirty = true;
        }
      } catch {
        row.quests_json = JSON.stringify({ day: today, items: {} } satisfies StoredQuests);
        dirty = true;
      }
      try {
        const parsedWeekly = JSON.parse(row.weekly_quests_json || '{}') as Partial<StoredWeeklyQuests>;
        if (parsedWeekly.week !== thisWeek || !parsedWeekly.items) {
          row.weekly_quests_json = JSON.stringify({ week: thisWeek, items: {} } satisfies StoredWeeklyQuests);
          dirty = true;
        }
      } catch {
        row.weekly_quests_json = JSON.stringify({ week: thisWeek, items: {} } satisfies StoredWeeklyQuests);
        dirty = true;
      }
      if (dirty) {
        this.ctx.storage.sql.exec(
          `UPDATE player_wallets SET quests_json = ?, weekly_quests_json = ?, updated_at = ? WHERE player_id = ?`,
          row.quests_json,
          row.weekly_quests_json,
          Date.now(),
          playerId,
        );
      }
      return row;
    }

    const freshQuests: StoredQuests = { day: today, items: {} };
    const freshWeekly: StoredWeeklyQuests = { week: thisWeek, items: {} };
    const ownedJson = JSON.stringify(DEFAULT_OWNED);
    const equippedJson = JSON.stringify(DEFAULT_EQUIPPED);
    const questsJson = JSON.stringify(freshQuests);
    const weeklyJson = JSON.stringify(freshWeekly);
    this.ctx.storage.sql.exec(
      `INSERT INTO player_wallets (
         player_id, coins, gems, checkin_streak, last_checkin_day, owned_json, equipped_json,
         quests_json, weekly_quests_json, solved_puzzles_json, cloud_backup_json, cloud_backup_at,
         pro_plan, ad_free, account_name, updated_at
       ) VALUES (?, 500, 15, 0, NULL, ?, ?, ?, ?, '[]', NULL, 0, 'none', 0, NULL, ?)`,
      playerId,
      ownedJson,
      equippedJson,
      questsJson,
      weeklyJson,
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
      weekly_quests_json: weeklyJson,
      solved_puzzles_json: '[]',
      cloud_backup_json: null,
      cloud_backup_at: 0,
      pro_plan: 'none',
      ad_free: 0,
      account_name: null,
    };
  }

  private getAccountRecoveryMeta(playerId: string): { recoveryEmail: string | null; hasRecoveryCode: boolean } {
    const rows = this.ctx.storage.sql
      .exec<{ recovery_email: string | null; recovery_code_hash: string | null }>(
        `SELECT recovery_email, recovery_code_hash FROM accounts WHERE player_id = ? LIMIT 1`,
        playerId,
      )
      .toArray();
    if (rows.length === 0) return { recoveryEmail: null, hasRecoveryCode: false };
    return {
      recoveryEmail: rows[0].recovery_email ?? null,
      hasRecoveryCode: Boolean(rows[0].recovery_code_hash),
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

    const storedWeekly = (() => {
      try {
        return JSON.parse(row.weekly_quests_json || '{}') as Partial<StoredWeeklyQuests>;
      } catch {
        return { week: currentIsoWeekKey(), items: {} };
      }
    })();
    const weeklyQuests: QuestProgressItem[] = WEEKLY_GOAL_TEMPLATES.map((tpl) => {
      const entry = storedWeekly.items?.[tpl.id];
      return {
        ...tpl,
        progress: Math.min(tpl.target, entry?.progress ?? 0),
        claimed: Boolean(entry?.claimed),
      };
    });

    const solvedPuzzles = (() => {
      try {
        return normalizeSolvedPuzzles(JSON.parse(row.solved_puzzles_json || '[]') as string[]);
      } catch {
        return [];
      }
    })();

    const recoveryMeta = this.getAccountRecoveryMeta(row.player_id);

    return {
      playerId: row.player_id,
      accountName: row.account_name ?? null,
      recoveryEmail: recoveryMeta.recoveryEmail,
      hasRecoveryCode: recoveryMeta.hasRecoveryCode,
      cloudBackupAt: row.cloud_backup_at > 0 ? row.cloud_backup_at : null,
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
      weeklyQuests,
      solvedPuzzles,
    };
  }

  private creditOutcomeToWallet(
    playerId: string,
    outcome: 'win' | 'draw' | 'loss' | 'puzzle',
    movesCount = 0,
    opts?: {
      puzzleId?: string;
      hintLevel?: PuzzleHintTier;
      isBot?: boolean;
      isRankedOrSwiss?: boolean;
    },
  ): { coinsAdded: number; gemsAdded: number; alreadySolved: boolean; note?: string } {
    const row = this.ensureWalletRow(playerId);
    const storedQuests = JSON.parse(row.quests_json) as StoredQuests;
    const storedWeekly: StoredWeeklyQuests = (() => {
      try {
        const parsed = JSON.parse(row.weekly_quests_json || '{}') as Partial<StoredWeeklyQuests>;
        return {
          week: parsed.week === currentIsoWeekKey() ? parsed.week : currentIsoWeekKey(),
          items: parsed.week === currentIsoWeekKey() && parsed.items ? parsed.items : {},
        };
      } catch {
        return { week: currentIsoWeekKey(), items: {} };
      }
    })();

    const bumpDaily = (id: string, delta: number) => {
      const cur = storedQuests.items[id] ?? { progress: 0, claimed: false };
      cur.progress += delta;
      storedQuests.items[id] = cur;
    };
    const bumpWeekly = (id: string, delta: number) => {
      const cur = storedWeekly.items[id] ?? { progress: 0, claimed: false };
      cur.progress += delta;
      storedWeekly.items[id] = cur;
    };

    let solvedPuzzles = (() => {
      try {
        return normalizeSolvedPuzzles(JSON.parse(row.solved_puzzles_json || '[]') as string[]);
      } catch {
        return [];
      }
    })();

    let rewardCoins = 0;
    let alreadySolved = false;
    let note: string | undefined;

    if (outcome === 'puzzle') {
      const puzzle = opts?.puzzleId ? findPuzzleById(opts.puzzleId) : undefined;
      if (!puzzle) {
        return {
          coinsAdded: 0,
          gemsAdded: 0,
          alreadySolved: false,
          note: 'Thiếu mã thế cờ hợp lệ — không cộng thưởng.',
        };
      }
      if (solvedPuzzles.includes(puzzle.id)) {
        alreadySolved = true;
        rewardCoins = 0;
        note = 'Thế cờ này đã giải trước đó — ghi nhận luyện tập (+0 Xu, không tính nhiệm vụ).';
        return { coinsAdded: 0, gemsAdded: 0, alreadySolved: true, note };
      }
      const hintLevel: PuzzleHintTier =
        opts?.hintLevel === 2 ? 2 : opts?.hintLevel === 1 ? 1 : 0;
      rewardCoins = calculatePuzzleReward(puzzle.rewardCoins, hintLevel);
      solvedPuzzles = normalizeSolvedPuzzles([...solvedPuzzles, puzzle.id]);
      bumpDaily('puzzle-1', 1);
      bumpWeekly('weekly-puzzle-3', 1);
    } else {
      rewardCoins = MATCH_REWARD_COINS[outcome];
      bumpDaily('play-1', 1);
      if (outcome === 'win') bumpDaily('win-1', 1);
      if (movesCount > 0) bumpDaily('flip-10', Math.min(6, Math.max(1, Math.floor(movesCount / 2))));
      if (opts?.isBot && outcome === 'win') bumpWeekly('weekly-bot-win-2', 1);
      if (opts?.isRankedOrSwiss) bumpWeekly('weekly-ranked-1', 1);
    }

    this.ctx.storage.sql.exec(
      `UPDATE player_wallets
       SET coins = coins + ?, quests_json = ?, weekly_quests_json = ?, solved_puzzles_json = ?, updated_at = ?
       WHERE player_id = ?`,
      rewardCoins,
      JSON.stringify(storedQuests),
      JSON.stringify(storedWeekly),
      JSON.stringify(solvedPuzzles),
      Date.now(),
      playerId,
    );
    return { coinsAdded: rewardCoins, gemsAdded: 0, alreadySolved, note };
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

  async grantGameReward(
    playerId: string,
    outcome: 'win' | 'draw' | 'loss' | 'puzzle',
    flips = 0,
    opts?: {
      puzzleId?: string;
      hintLevel?: PuzzleHintTier;
      isBot?: boolean;
    },
  ): Promise<{ wallet: WalletState; coinsAdded: number; gemsAdded: number; alreadySolved: boolean; note?: string }> {
    const res = this.creditOutcomeToWallet(playerId, outcome, flips * 2, opts);
    return {
      wallet: this.formatWalletRow(this.ensureWalletRow(playerId)),
      ...res,
    };
  }

  async activatePlan(
    playerId: string,
    plan: 'pro-monthly' | 'pro-yearly' | 'ad-free',
  ): Promise<WalletState> {
    const row = this.ensureWalletRow(playerId);
    const hasAccount =
      Boolean(row.account_name) ||
      this.ctx.storage.sql
        .exec<{ username: string }>(`SELECT username FROM accounts WHERE player_id = ?`, playerId)
        .toArray().length > 0;
    if (!hasAccount) {
      throw new Error('Cần tạo tài khoản sao lưu đám mây (trong mục Hồ sơ) trước khi kích hoạt gói.');
    }
    const owned = JSON.parse(row.owned_json) as string[];
    let nextPro = row.pro_plan || 'none';
    let nextAdFree = row.ad_free;

    if (plan === 'pro-monthly') {
      nextPro = 'monthly';
    } else if (plan === 'pro-yearly') {
      nextPro = 'yearly';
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

  private normalizeAccountUsername(raw: string): string {
    const cleanUser = raw.trim().toLowerCase().replace(/[^a-z0-9_.-]/g, '').slice(0, 24);
    if (cleanUser.length < 3) {
      throw new Error('Tên đăng nhập cần tối thiểu 3 ký tự (chữ/số).');
    }
    return cleanUser;
  }

  private normalizeEmail(raw?: string | null): string | null {
    const clean = (raw ?? '').trim().toLowerCase();
    if (!clean) return null;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean) || clean.length > 120) {
      throw new Error('Địa chỉ email khôi phục không hợp lệ.');
    }
    return clean;
  }

  private generateRecoveryCode(): string {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    let raw = '';
    for (let i = 0; i < 12; i++) raw += alphabet[bytes[i] % alphabet.length];
    return `COUP-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
  }

  private async hashRecoveryCode(cleanUser: string, code: string): Promise<string> {
    const normalized = code.trim().toUpperCase().replace(/\s+/g, '');
    if (normalized.length < 8) {
      throw new Error('Mã khôi phục không hợp lệ.');
    }
    const hashBytes = new Uint8Array(
      await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(`coup-recovery:${cleanUser}:${normalized}`),
      ),
    );
    return Array.from(hashBytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  private async hashAccountPin(cleanUser: string, pin: string, label = 'Mã PIN'): Promise<string> {
    const cleanPin = pin.trim();
    if (cleanPin.length < 4 || cleanPin.length > 16) {
      throw new Error(`${label} cần từ 4 đến 16 ký tự.`);
    }
    const hashBytes = new Uint8Array(
      await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`coup:${cleanUser}:${cleanPin}`)),
    );
    return Array.from(hashBytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  private parseCloudBackup(raw: string | null): CloudBackupPayload | null {
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as CloudBackupPayload;
      if (parsed && parsed.version === 1) {
        return {
          ...parsed,
          solvedPuzzles: normalizeSolvedPuzzles(parsed.solvedPuzzles),
          localMatches: Array.isArray(parsed.localMatches) ? parsed.localMatches.slice(0, 20) : [],
        };
      }
    } catch {
      // ignore corrupt
    }
    return null;
  }

  private assertAuthNotThrottled(scope: string, key: string): void {
    const mapKey = `${scope}:${key}`;
    const now = Date.now();
    const rows = this.ctx.storage.sql
      .exec<{ fail_count: number; locked_until: number; updated_at: number }>(
        `SELECT fail_count, locked_until, updated_at FROM auth_rate_limits WHERE key = ?`,
        mapKey,
      )
      .toArray();
    if (rows.length === 0) return;
    const entry = rows[0];
    if (entry.locked_until > now) {
      const mins = Math.max(1, Math.ceil((entry.locked_until - now) / 60_000));
      const err = new Error(
        `RATE_LIMITED:Thử sai quá nhiều lần. Vui lòng thử lại sau khoảng ${mins} phút.`,
      ) as Error & { statusCode?: number };
      err.statusCode = 429;
      throw err;
    }
    const lockExpired = entry.locked_until > 0 && entry.locked_until <= now;
    const windowExpired = entry.locked_until === 0 && now - entry.updated_at > AUTH_LOCKOUT_MS;
    if (lockExpired || windowExpired) {
      this.ctx.storage.sql.exec(`DELETE FROM auth_rate_limits WHERE key = ?`, mapKey);
    }
  }

  private recordAuthFailure(scope: string, key: string): void {
    const mapKey = `${scope}:${key}`;
    const now = Date.now();
    const rows = this.ctx.storage.sql
      .exec<{ fail_count: number; locked_until: number; updated_at: number }>(
        `SELECT fail_count, locked_until, updated_at FROM auth_rate_limits WHERE key = ?`,
        mapKey,
      )
      .toArray();
    let nextCount = 1;
    let nextLockedUntil = 0;
    if (rows.length > 0) {
      const prev = rows[0];
      const resetWindow =
        (prev.locked_until > 0 && prev.locked_until <= now) ||
        (prev.locked_until === 0 && now - prev.updated_at > AUTH_LOCKOUT_MS);
      nextCount = resetWindow ? 1 : prev.fail_count + 1;
    }
    if (nextCount >= AUTH_MAX_FAILURES) {
      nextLockedUntil = now + AUTH_LOCKOUT_MS;
    }
    this.ctx.storage.sql.exec(
      `INSERT INTO auth_rate_limits (key, fail_count, locked_until, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET
         fail_count = excluded.fail_count,
         locked_until = excluded.locked_until,
         updated_at = excluded.updated_at`,
      mapKey,
      nextCount,
      nextLockedUntil,
      now,
    );
  }

  private clearAuthFailure(scope: string, key: string): void {
    this.ctx.storage.sql.exec(`DELETE FROM auth_rate_limits WHERE key = ?`, `${scope}:${key}`);
  }

  async loginAccount(input: {
    username: string;
    pin: string;
    email?: string;
    currentPlayerId?: string;
    name?: string;
    avatarColor?: string;
  }): Promise<{
    profile: PlayerProfile;
    wallet: WalletState;
    accountName: string;
    created: boolean;
    sessionToken: string;
    recoveryCode?: string;
    cloudBackup?: CloudBackupPayload | null;
  }> {
    const cleanUser = this.normalizeAccountUsername(input.username);
    this.assertAuthNotThrottled('login', cleanUser);
    const pinHash = await this.hashAccountPin(cleanUser, input.pin);
    const cleanEmail = this.normalizeEmail(input.email);

    const existing = this.ctx.storage.sql
      .exec<{ username: string; pin_hash: string; player_id: string }>(
        `SELECT username, pin_hash, player_id FROM accounts WHERE username = ?`,
        cleanUser,
      )
      .toArray();

    let playerId: string;
    let created = false;
    let issuedRecoveryCode: string | undefined;

    if (existing.length > 0) {
      if (existing[0].pin_hash !== pinHash) {
        this.recordAuthFailure('login', cleanUser);
        throw new Error('Sai mã PIN cho tài khoản này.');
      }
      this.clearAuthFailure('login', cleanUser);
      playerId = existing[0].player_id;
    } else {
      created = true;
      const requestedId = input.currentPlayerId?.trim();
      const idAlreadyBound = requestedId
        ? this.ctx.storage.sql
            .exec<{ username: string }>(`SELECT username FROM accounts WHERE player_id = ?`, requestedId)
            .toArray().length > 0
        : false;
      playerId = requestedId && !idAlreadyBound ? requestedId : `acct-${cleanUser}`;
      issuedRecoveryCode = this.generateRecoveryCode();
      const recoveryHash = await this.hashRecoveryCode(cleanUser, issuedRecoveryCode);
      this.ctx.storage.sql.exec(
        `INSERT INTO accounts (username, pin_hash, player_id, created_at, recovery_email, recovery_code_hash)
         VALUES (?, ?, ?, ?, ?, ?)`,
        cleanUser,
        pinHash,
        playerId,
        Date.now(),
        cleanEmail,
        recoveryHash,
      );
    }

    const existingPlayerRow = this.ctx.storage.sql
      .exec<{ id: string }>(`SELECT id FROM players WHERE id = ?`, playerId)
      .toArray();

    const profile =
      created || existingPlayerRow.length === 0
        ? await this.upsertProfile({
            id: playerId,
            name: (input.name ?? cleanUser).trim().slice(0, 28) || cleanUser,
            avatarColor: input.avatarColor ?? '#2f66c2',
          })
        : await this.getPlayerProfile(playerId);

    const wRow = this.ensureWalletRow(playerId);
    this.ctx.storage.sql.exec(
      `UPDATE player_wallets SET account_name = ?, updated_at = ? WHERE player_id = ?`,
      cleanUser,
      Date.now(),
      playerId,
    );
    const wallet = await this.getWallet(playerId);
    const cloudBackup = this.parseCloudBackup(wRow.cloud_backup_json);
    const sessionToken = this.issueSessionToken(playerId);
    return {
      profile,
      wallet,
      accountName: cleanUser,
      created,
      sessionToken,
      recoveryCode: issuedRecoveryCode,
      cloudBackup,
    };
  }

  async setupAccountRecovery(input: {
    playerId: string;
    username: string;
    pin: string;
    email?: string;
    regenerateCode?: boolean;
  }): Promise<{
    ok: true;
    recoveryEmail: string | null;
    recoveryCode?: string;
    wallet: WalletState;
  }> {
    const cleanUser = this.normalizeAccountUsername(input.username);
    this.assertAuthNotThrottled('login', cleanUser);
    const pinHash = await this.hashAccountPin(cleanUser, input.pin, 'Mã PIN hiện tại');
    const existing = this.ctx.storage.sql
      .exec<{
        username: string;
        pin_hash: string;
        player_id: string;
        recovery_email: string | null;
        recovery_code_hash: string | null;
      }>(
        `SELECT username, pin_hash, player_id, recovery_email, recovery_code_hash FROM accounts WHERE username = ?`,
        cleanUser,
      )
      .toArray();
    if (existing.length === 0 || existing[0].player_id !== input.playerId) {
      throw new Error('Không tìm thấy tài khoản khớp phiên hiện tại.');
    }
    if (existing[0].pin_hash !== pinHash) {
      this.recordAuthFailure('login', cleanUser);
      throw new Error('Mã PIN hiện tại không đúng.');
    }
    this.clearAuthFailure('login', cleanUser);

    const nextEmail =
      input.email !== undefined ? this.normalizeEmail(input.email) : existing[0].recovery_email;
    let nextCode: string | undefined;
    let nextHash = existing[0].recovery_code_hash;
    if (input.regenerateCode || !nextHash) {
      nextCode = this.generateRecoveryCode();
      nextHash = await this.hashRecoveryCode(cleanUser, nextCode);
    }

    this.ctx.storage.sql.exec(
      `UPDATE accounts SET recovery_email = ?, recovery_code_hash = ? WHERE username = ?`,
      nextEmail,
      nextHash,
      cleanUser,
    );

    return {
      ok: true,
      recoveryEmail: nextEmail,
      recoveryCode: nextCode,
      wallet: await this.getWallet(input.playerId),
    };
  }

  async recoverAccountWithCode(input: {
    username: string;
    email?: string;
    recoveryCode: string;
    newPin: string;
  }): Promise<{
    profile: PlayerProfile;
    wallet: WalletState;
    accountName: string;
    sessionToken: string;
    nextRecoveryCode: string;
    cloudBackup: CloudBackupPayload | null;
  }> {
    const cleanUser = this.normalizeAccountUsername(input.username);
    this.assertAuthNotThrottled('recover', cleanUser);
    const newPinHash = await this.hashAccountPin(cleanUser, input.newPin, 'Mã PIN mới');
    const providedCodeHash = await this.hashRecoveryCode(cleanUser, input.recoveryCode);

    const existing = this.ctx.storage.sql
      .exec<{
        username: string;
        player_id: string;
        recovery_email: string | null;
        recovery_code_hash: string | null;
      }>(
        `SELECT username, player_id, recovery_email, recovery_code_hash FROM accounts WHERE username = ?`,
        cleanUser,
      )
      .toArray();
    if (existing.length === 0) {
      this.recordAuthFailure('recover', cleanUser);
      throw new Error('Không tìm thấy tài khoản này.');
    }
    const acct = existing[0];
    if (!acct.recovery_code_hash || acct.recovery_code_hash !== providedCodeHash) {
      this.recordAuthFailure('recover', cleanUser);
      throw new Error('Mã khôi phục không đúng hoặc đã hết hiệu lực.');
    }
    if (acct.recovery_email) {
      let providedEmail: string | null = null;
      try {
        providedEmail = this.normalizeEmail(input.email);
      } catch {
        providedEmail = null;
      }
      if (!providedEmail || providedEmail !== acct.recovery_email) {
        this.recordAuthFailure('recover', cleanUser);
        throw new Error('Email khôi phục không khớp với email đã đăng ký của tài khoản.');
      }
    }
    this.clearAuthFailure('recover', cleanUser);
    this.clearAuthFailure('login', cleanUser);

    const nextRecoveryCode = this.generateRecoveryCode();
    const nextRecoveryHash = await this.hashRecoveryCode(cleanUser, nextRecoveryCode);
    this.ctx.storage.sql.exec(
      `UPDATE accounts SET pin_hash = ?, recovery_code_hash = ? WHERE username = ?`,
      newPinHash,
      nextRecoveryHash,
      cleanUser,
    );

    const playerId = acct.player_id;
    this.revokeSessionTokensForPlayer(playerId);
    const sessionToken = this.issueSessionToken(playerId);
    const profile = await this.getPlayerProfile(playerId);
    const wRow = this.ensureWalletRow(playerId);
    const wallet = this.formatWalletRow(wRow);
    const cloudBackup = this.parseCloudBackup(wRow.cloud_backup_json);

    return {
      profile,
      wallet,
      accountName: cleanUser,
      sessionToken,
      nextRecoveryCode,
      cloudBackup,
    };
  }

  async saveCloudBackup(
    playerId: string,
    payload: Partial<CloudBackupPayload>,
  ): Promise<{ wallet: WalletState; cloudBackup: CloudBackupPayload; cloudBackupAt: number }> {
    const row = this.ensureWalletRow(playerId);
    const existingSolved = (() => {
      try {
        return normalizeSolvedPuzzles(JSON.parse(row.solved_puzzles_json || '[]') as string[]);
      } catch {
        return [];
      }
    })();
    const existingBackup = this.parseCloudBackup(row.cloud_backup_json);

    const mergedSolved = normalizeSolvedPuzzles([
      ...existingSolved,
      ...(existingBackup?.solvedPuzzles ?? []),
      ...(Array.isArray(payload.solvedPuzzles) ? payload.solvedPuzzles : []),
    ]);

    const mergedMatchesMap = new Map<string, CloudBackupPayload['localMatches'][number]>();
    for (const m of existingBackup?.localMatches ?? []) {
      if (m && typeof m.id === 'string') mergedMatchesMap.set(m.id, m);
    }
    for (const m of Array.isArray(payload.localMatches) ? payload.localMatches : []) {
      if (m && typeof m.id === 'string') mergedMatchesMap.set(m.id, m);
    }
    const mergedMatches = Array.from(mergedMatchesMap.values())
      .sort((a, b) => (b.playedAt || 0) - (a.playedAt || 0))
      .slice(0, 20);

    const prevStats = existingBackup?.stats ?? {
      currentWinStreak: 0,
      bestWinStreak: 0,
      botGames: 0,
      botWins: 0,
      highestBotBeaten: null,
    };
    const nextStats = payload.stats ?? prevStats;
    const rankBot = (lvl: BotLevel | null | undefined) => (lvl ? BOT_LEVEL_ORDER.indexOf(lvl) : -1);
    const highestBotBeaten =
      rankBot(nextStats.highestBotBeaten) >= rankBot(prevStats.highestBotBeaten)
        ? (nextStats.highestBotBeaten ?? prevStats.highestBotBeaten ?? null)
        : prevStats.highestBotBeaten;

    const now = Date.now();
    const mergedBackup: CloudBackupPayload = {
      version: 1,
      updatedAt: now,
      solvedPuzzles: mergedSolved,
      stats: {
        currentWinStreak: Math.max(0, Number(nextStats.currentWinStreak) || 0),
        bestWinStreak: Math.max(
          prevStats.bestWinStreak || 0,
          Number(nextStats.bestWinStreak) || 0,
        ),
        botGames: Math.max(prevStats.botGames || 0, Number(nextStats.botGames) || 0),
        botWins: Math.max(prevStats.botWins || 0, Number(nextStats.botWins) || 0),
        highestBotBeaten,
      },
      localMatches: mergedMatches,
    };

    this.ctx.storage.sql.exec(
      `UPDATE player_wallets
       SET solved_puzzles_json = ?, cloud_backup_json = ?, cloud_backup_at = ?, updated_at = ?
       WHERE player_id = ?`,
      JSON.stringify(mergedSolved),
      JSON.stringify(mergedBackup),
      now,
      now,
      playerId,
    );

    return {
      wallet: this.formatWalletRow(this.ensureWalletRow(playerId)),
      cloudBackup: mergedBackup,
      cloudBackupAt: now,
    };
  }

  async getCloudBackup(playerId: string): Promise<{
    cloudBackup: CloudBackupPayload | null;
    cloudBackupAt: number | null;
    solvedPuzzles: string[];
  }> {
    const row = this.ensureWalletRow(playerId);
    const solvedPuzzles = (() => {
      try {
        return normalizeSolvedPuzzles(JSON.parse(row.solved_puzzles_json || '[]') as string[]);
      } catch {
        return [];
      }
    })();
    return {
      cloudBackup: this.parseCloudBackup(row.cloud_backup_json),
      cloudBackupAt: row.cloud_backup_at > 0 ? row.cloud_backup_at : null,
      solvedPuzzles,
    };
  }

  async changeAccountPin(input: {
    username: string;
    oldPin: string;
    newPin: string;
  }): Promise<{ ok: true; accountName: string; playerId: string; sessionToken: string }> {
    const cleanUser = this.normalizeAccountUsername(input.username);
    this.assertAuthNotThrottled('login', cleanUser);
    const oldHash = await this.hashAccountPin(cleanUser, input.oldPin, 'Mã PIN hiện tại');
    const newHash = await this.hashAccountPin(cleanUser, input.newPin, 'Mã PIN mới');

    const existing = this.ctx.storage.sql
      .exec<{ username: string; pin_hash: string; player_id: string }>(
        `SELECT username, pin_hash, player_id FROM accounts WHERE username = ?`,
        cleanUser,
      )
      .toArray();
    if (existing.length === 0) {
      throw new Error('Không tìm thấy tài khoản.');
    }
    if (existing[0].pin_hash !== oldHash) {
      this.recordAuthFailure('login', cleanUser);
      throw new Error('Mã PIN hiện tại không đúng.');
    }
    this.clearAuthFailure('login', cleanUser);

    this.ctx.storage.sql.exec(
      `UPDATE accounts SET pin_hash = ? WHERE username = ?`,
      newHash,
      cleanUser,
    );
    const playerId = existing[0].player_id;
    this.revokeSessionTokensForPlayer(playerId);
    const sessionToken = this.issueSessionToken(playerId);
    return { ok: true, accountName: cleanUser, playerId, sessionToken };
  }

  async claimQuest(playerId: string, questId: string): Promise<{ wallet: WalletState; coinsAdded: number; gemsAdded: number }> {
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
    return {
      wallet: this.formatWalletRow(this.ensureWalletRow(playerId)),
      coinsAdded: tpl.rewardCoins,
      gemsAdded: tpl.rewardGems,
    };
  }

  async claimWeeklyQuest(playerId: string, questId: string): Promise<{ wallet: WalletState; coinsAdded: number; gemsAdded: number }> {
    const row = this.ensureWalletRow(playerId);
    const tpl = WEEKLY_GOAL_TEMPLATES.find((q) => q.id === questId);
    if (!tpl) throw new Error('Mục tiêu tuần không tồn tại.');
    const storedWeekly = JSON.parse(row.weekly_quests_json || '{}') as StoredWeeklyQuests;
    const cur = storedWeekly.items?.[questId];
    if (!cur || cur.progress < tpl.target) {
      throw new Error('Mục tiêu tuần chưa hoàn thành.');
    }
    if (cur.claimed) {
      throw new Error('Mục tiêu tuần này đã nhận thưởng rồi.');
    }
    cur.claimed = true;
    this.ctx.storage.sql.exec(
      `UPDATE player_wallets SET coins = coins + ?, gems = gems + ?, weekly_quests_json = ?, updated_at = ? WHERE player_id = ?`,
      tpl.rewardCoins,
      tpl.rewardGems,
      JSON.stringify(storedWeekly),
      Date.now(),
      playerId,
    );
    return {
      wallet: this.formatWalletRow(this.ensureWalletRow(playerId)),
      coinsAdded: tpl.rewardCoins,
      gemsAdded: tpl.rewardGems,
    };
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
        game_mode: string;
        time_control: string;
        reveal_mode: string;
        prize_coins: number;
        prize_gems: number;
        status: string;
        ends_at: number;
      }>(`SELECT * FROM tournaments ORDER BY prize_coins ASC`)
      .toArray();

    return rows.map((t) => {
      const nonSynthEntryCond = `player_id NOT LIKE 'e2e-%' AND player_id NOT LIKE 'test-%' AND player_name NOT IN ('Kỳ Thủ Đỏ', 'Kỳ Thủ Đen', 'Kỳ Thủ Tướng')`;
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
           WHERE tournament_id = ? AND ${nonSynthEntryCond}
           ORDER BY points DESC, wins DESC, elo DESC
           LIMIT 20`,
          t.id,
        )
        .toArray();

      const countRow =
        this.ctx.storage.sql
          .exec<{ c: number }>(
            `SELECT COUNT(*) as c FROM tournament_entries WHERE tournament_id = ? AND ${nonSynthEntryCond}`,
            t.id,
          )
          .toArray()[0] ?? { c: 0 };

      const joined = playerId
        ? (this.ctx.storage.sql
            .exec<{ c: number }>(
              `SELECT COUNT(*) as c FROM tournament_entries WHERE tournament_id = ? AND player_id = ?`,
              t.id,
              playerId,
            )
            .toArray()[0]?.c ?? 0) > 0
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
        gameMode: (t.game_mode === 'co_tuong' ? 'co_tuong' : 'co_up') as GameMode,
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
    const tRows = this.ctx.storage.sql
      .exec<{ game_mode: string }>(`SELECT game_mode FROM tournaments WHERE id = ?`, tournamentId)
      .toArray();
    const gm: GameMode = tRows[0]?.game_mode === 'co_tuong' ? 'co_tuong' : 'co_up';
    const seat = await this.getPlayerModeSeatRating(player.id, gm, player.name);

    this.ctx.storage.sql.exec(
      `INSERT OR IGNORE INTO tournament_entries (tournament_id, player_id, player_name, elo, points, wins, draws, losses, streak, updated_at)
       VALUES (?, ?, ?, ?, 0, 0, 0, 0, 0, ?)`,
      tournamentId,
      player.id,
      player.name.trim().slice(0, 28) || 'Kỳ Thủ',
      seat.elo || INITIAL_ELO,
      Date.now(),
    );
    return this.listTournaments(player.id);
  }

  async findTournamentMatch(
    tournamentId: string,
    player: { id: string; name: string; elo: number; avatarColor: string },
  ): Promise<{ roomCode: string; paired: boolean }> {
    const tRows = this.ctx.storage.sql
      .exec<{ game_mode: string; time_control: string; reveal_mode: string }>(
        `SELECT game_mode, time_control, reveal_mode FROM tournaments WHERE id = ?`,
        tournamentId,
      )
      .toArray();
    if (tRows.length === 0) throw new Error('Giải đấu không tồn tại.');

    await this.joinTournament(tournamentId, player);
    const gm: GameMode = tRows[0].game_mode === 'co_tuong' ? 'co_tuong' : 'co_up';
    const tc = tRows[0].time_control as TimeControlId;
    const rm = (gm === 'co_tuong' ? 'flip' : tRows[0].reveal_mode) as RevealMode;
    const seat = await this.getPlayerModeSeatRating(player.id, gm, player.name, player.avatarColor);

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
      hostElo: seat.elo,
      gameMode: gm,
      matchType: 'swiss',
      timeControl: tc,
      revealMode: rm,
      isPublic: true,
      tournamentId,
    });
    await this.upsertRoom({
      code,
      hostName: player.name,
      hostElo: seat.elo,
      gameMode: gm,
      matchType: 'swiss',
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

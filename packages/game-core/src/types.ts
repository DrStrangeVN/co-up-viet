export type Side = 'red' | 'black';
export type ViewerRole = Side | 'spectator';

/**
 * Piece codes matching Muse.ai v7 + standard Xiangqi/Jieqi:
 * G = Tướng (General), A = Sĩ (Advisor), E = Tượng (Elephant),
 * H = Mã (Horse), R = Xe (Chariot), C = Pháo (Cannon), P = Tốt/Chốt (Pawn)
 */
export type PieceType = 'G' | 'A' | 'E' | 'H' | 'R' | 'C' | 'P';

export type RevealMode = 'flip' | 'capturer' | 'hide';

export type GameMode = 'co_up' | 'co_tuong';

export type MatchType = 'ranked' | 'casual' | 'swiss';

export type RankTierId =
  | 'tan-binh'
  | 'ky-dong'
  | 'ky-si'
  | 'ky-thu'
  | 'kien-tuong'
  | 'dai-kien-tuong'
  | 'cao-thu'
  | 'dai-su'
  | 'ky-thanh';

export type RankEmblemMaterial =
  | 'wood-bronze'
  | 'bronze'
  | 'silver'
  | 'gold'
  | 'platinum'
  | 'diamond'
  | 'crimson-diamond'
  | 'gold-crown'
  | 'dragon-crown';

export type TimeControlId = 'blitz5' | 'rapid10' | 'classic15' | 'unlimited';

export type BotLevel = 'easy' | 'medium' | 'hard' | 'master' | 'grandmaster' | 'legend';

export interface TimeControlSpec {
  id: TimeControlId;
  label: string;
  initialMs: number;
  incrementMs: number;
}

export interface Piece {
  id: number;
  side: Side;
  /** null only in sanitized client payloads when hidden from this viewer */
  type: PieceType | null;
  /** Position-derived movement role while face-down */
  posType: PieceType;
  faceDown: boolean;
  row: number;
  col: number;
  captured: boolean;
  capturedBy: Side | null;
  capSeq: number;
}

export interface MoveCandidate {
  r: number;
  c: number;
  capId: number | null;
}

export interface MoveRecord {
  ply: number;
  side: Side;
  fromR: number;
  fromC: number;
  toR: number;
  toC: number;
  moverPosType: PieceType;
  moverWasFaceDown: boolean;
  revealedType: PieceType | null;
  capturedPieceId: number | null;
  capturedType: PieceType | null;
  capturedWasFaceDown: boolean;
  isCheck: boolean;
  text: string;
  fenAfter?: string;
}

export interface GameState {
  pieces: Piece[];
  turn: Side;
  revealMode: RevealMode;
  gameMode?: GameMode;
  over: boolean;
  winner: Side | null;
  winReason: string;
  log: MoveRecord[];
  capCounter: number;
  lastMove: { fr: number; fc: number; tr: number; tc: number } | null;
  lastFlipId: number | null;
  noCapPlies: number;
  posHistory: string[];
  plyChecks: boolean[];
  plyMovers: Side[];
  plyChasedTargets?: string[][];
}

export interface SanitizedGameState extends GameState {
  viewer: ViewerRole;
}

export interface ModeRatingStats {
  elo: number;
  wins: number;
  losses: number;
  draws: number;
  rankedGames: number;
  placementRemaining: number;
}

export interface SeasonChampionInfo {
  seasonNumber: number;
  label: string;
  gameMode: GameMode;
  awardedAt: number;
  peakElo: number;
}

export interface SideEloSummary {
  playerId: string;
  oldElo: number;
  newElo: number;
  delta: number;
  kFactor: 40 | 32 | 24 | 16;
  oldTierId: RankTierId;
  oldTierName: string;
  newTierId: RankTierId;
  newTierName: string;
  rankDirection: 'promoted' | 'demoted' | 'same';
}

export interface MatchEloSummary {
  rated: boolean;
  reason: string;
  gameMode: GameMode;
  matchType: MatchType;
  red?: SideEloSummary;
  black?: SideEloSummary;
}

export interface PlayerProfile {
  id: string;
  name: string;
  avatarColor: string;
  elo: number;
  wins: number;
  losses: number;
  draws: number;
  ratings?: Record<GameMode, ModeRatingStats>;
  normalGamesPlayed?: number;
  rankedUnlocked?: boolean;
  championTitles?: SeasonChampionInfo[];
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  avatarColor: string;
  elo: number;
  wins: number;
  losses: number;
  draws: number;
  gameMode?: GameMode;
  rankedGames?: number;
  activeChampionLabel?: string | null;
  updatedAt: number;
}

export interface PublicRoomSummary {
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
  createdAt: number;
}

export interface TournamentStanding {
  playerId: string;
  playerName: string;
  elo: number;
  points: number;
  wins: number;
  draws: number;
  losses: number;
  streak: number;
}

export interface TournamentInfo {
  id: string;
  name: string;
  subtitle: string;
  format: string;
  gameMode?: GameMode;
  timeControl: TimeControlId;
  revealMode: RevealMode;
  prizeCoins: number;
  prizeGems: number;
  status: 'active' | 'upcoming' | 'finished';
  endsAt: number;
  participantsCount: number;
  joined: boolean;
  standings: TournamentStanding[];
}

export interface RoomSeatInfo {
  playerId: string;
  name: string;
  elo: number;
  avatarColor: string;
  connected: boolean;
  disconnectDeadline: number | null;
}

export interface RoomSnapshotPayload {
  code: string;
  matchId?: string;
  tournamentId?: string;
  gameMode?: GameMode;
  matchType?: MatchType;
  status: 'waiting' | 'playing' | 'finished';
  timeControl: TimeControlId;
  revealMode: RevealMode;
  yourSeat: ViewerRole;
  seatToken?: string;
  red: RoomSeatInfo | null;
  black: RoomSeatInfo | null;
  spectatorsCount: number;
  redTimeMs: number;
  blackTimeMs: number;
  lastTickAt: number;
  drawOfferBy: Side | null;
  rematchVotes: { red: boolean; black: boolean };
  game: SanitizedGameState;
  eloSummary?: MatchEloSummary | null;
  chat: ChatMessage[];
}

export interface ChatMessage {
  id: string;
  senderName: string;
  senderSide: ViewerRole;
  text: string;
  ts: number;
}

export type ClientMessage =
  | {
      type: 'join';
      seatToken?: string;
      playerId: string;
      name: string;
      elo: number;
      avatarColor: string;
      preferSide?: Side | 'spectator';
    }
  | { type: 'move'; fromR: number; fromC: number; toR: number; toC: number }
  | { type: 'offer_draw' }
  | { type: 'respond_draw'; accept: boolean }
  | { type: 'resign' }
  | { type: 'leave_forfeit' }
  | { type: 'rematch' }
  | { type: 'chat'; text: string }
  | { type: 'ping'; ts: number };

export type ServerMessage =
  | { type: 'room_state'; payload: RoomSnapshotPayload }
  | { type: 'chat_message'; payload: ChatMessage }
  | { type: 'error'; message: string; code?: string }
  | { type: 'pong'; ts: number; serverNow: number };

export type PuzzleDifficulty = 'Cơ bản' | 'Trung cấp' | 'Cao thủ' | 'Đại sư';
export type PuzzleCategory =
  | 'Sát cục 1 nước'
  | 'Sát cục 2 nước'
  | 'Đòn Cờ Úp'
  | 'Khai cuộc lật quân'
  | 'Tàn cuộc';

export interface PuzzleMove {
  fromR: number;
  fromC: number;
  toR: number;
  toC: number;
}

export interface PuzzleDef {
  id: string;
  title: string;
  difficulty: PuzzleDifficulty;
  category: PuzzleCategory;
  rewardCoins: number;
  goalType: 'mate' | 'tactic';
  description: string;
  /** Tier 1 hint: tactical direction without revealing exact coordinates (-20% reward) */
  strategicHint: string;
  /** Tier 2 hint: exact 1-based move guidance (-50% reward) */
  hint: string;
  turn: Side;
  pieces: Piece[];
  /**
   * Solution line:
   * - length 1: single decisive move (mate-in-1 or tactical capture/flip)
   * - length 3: [playerMove1, opponentForcedReply, playerMove2] (mate-in-2)
   */
  solution: PuzzleMove[];
}

export interface PlayerRetentionStats {
  currentWinStreak: number;
  bestWinStreak: number;
  botGames: number;
  botWins: number;
  highestBotBeaten: BotLevel | null;
}

export interface PersonalMatchRecord {
  id: string;
  gameMode: GameMode;
  opponentLabel: string;
  botLevel?: BotLevel | null;
  playerSide: Side;
  winner: Side | null;
  reason: string;
  movesCount: number;
  playedAt: number;
  replay?: MatchReplayPayload | null;
}

export interface CloudBackupPayload {
  version: 1;
  updatedAt: number;
  solvedPuzzles: string[];
  stats: PlayerRetentionStats;
  localMatches: PersonalMatchRecord[];
}

export interface MatchReplayInitialPiece {
  id: number;
  side: Side;
  row: number;
  col: number;
  posType: PieceType;
  faceDown: boolean;
  type: PieceType | null;
}

export interface MatchReplayMove {
  ply: number;
  side: Side;
  fromR: number;
  fromC: number;
  toR: number;
  toC: number;
  wasDown: boolean;
  revealedType: PieceType | null;
  capturedId: number | null;
  capturedWasDown: boolean;
  capturedType: PieceType | null;
  notation: string;
}

export interface MatchReplayPayload {
  version: 1;
  matchId: string;
  gameMode: GameMode;
  revealMode: RevealMode;
  initialTurn: Side;
  initialPieces: MatchReplayInitialPiece[];
  moves: MatchReplayMove[];
  finalPieces?: Array<{ id: number; type: PieceType }>;
  winner: Side | null;
  winReason: string;
}

export type PlyClassification = 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder' | 'flip_luck';

export interface PlyAnalysisItem {
  ply: number;
  side: Side;
  notation: string;
  evalBefore: number;
  evalAfter: number;
  delta: number;
  tacticalDelta: number;
  flipDelta: number;
  classification: PlyClassification;
  wasFlip: boolean;
  revealedType: PieceType | null;
  note: string;
}

export interface GameAnalysisReport {
  gameMode: GameMode;
  perspective: Side;
  totalPlies: number;
  redAccuracy: number;
  blackAccuracy: number;
  counts: Record<
    Side,
    {
      good: number;
      inaccuracy: number;
      mistake: number;
      blunder: number;
      flipLuck: number;
    }
  >;
  plies: PlyAnalysisItem[];
  evalSeries: number[];
}

import type { GameRoomDO } from './room-do.js';
import type { LobbyDO } from './lobby-do.js';

export interface Env {
  ASSETS: Fetcher;
  GAME_ROOM: DurableObjectNamespace<GameRoomDO>;
  LOBBY: DurableObjectNamespace<LobbyDO>;
  ADMIN_API_KEY?: string;
}

import type { ClientMessage } from '@co-up/game-core';

export function isClientMessage(value: unknown): value is ClientMessage {
  if (!value || typeof value !== 'object') return false;
  const msg = value as Record<string, unknown>;
  switch (msg.type) {
    case 'join':
      return typeof msg.playerId === 'string' && msg.playerId.trim().length > 0 && msg.playerId.length <= 128 &&
        typeof msg.name === 'string' && typeof msg.avatarColor === 'string' &&
        (msg.seatToken === undefined || (typeof msg.seatToken === 'string' && msg.seatToken.length >= 32 && msg.seatToken.length <= 128)) &&
        (msg.preferSide === undefined || ['red', 'black', 'spectator'].includes(String(msg.preferSide)));
    case 'move':
      return ['fromR', 'toR'].every((key) => Number.isInteger(msg[key]) && Number(msg[key]) >= 0 && Number(msg[key]) < 10) &&
        ['fromC', 'toC'].every((key) => Number.isInteger(msg[key]) && Number(msg[key]) >= 0 && Number(msg[key]) < 9);
    case 'chat':
      return typeof msg.text === 'string';
    case 'ping':
      return typeof msg.ts === 'number' && Number.isFinite(msg.ts);
    case 'respond_draw':
      return typeof msg.accept === 'boolean';
    case 'offer_draw':
    case 'resign':
    case 'leave_forfeit':
    case 'rematch':
      return true;
    default:
      return false;
  }
}

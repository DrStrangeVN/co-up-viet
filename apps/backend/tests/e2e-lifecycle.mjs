import assert from 'node:assert/strict';
import { connectWs } from './ws-client.mjs';

const base = process.env.COUP_BACKEND_URL || 'http://127.0.0.1:8787';
const wsBase = base.replace(/^http/, 'ws');
const sockets = [];
const req = async (path, body) => {
  const response = await fetch(`${base}${path}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  assert.equal(response.ok, true, `${path}: HTTP ${response.status}`);
  return response.json();
};
const connect = async (path) => {
  const socket = await connectWs(`${wsBase}${path}`); sockets.push(socket); return socket;
};
const join = (id) => ({ type: 'join', playerId: id, name: id, elo: 1200, avatarColor: '#333' });
const id = `e2e-life-${Date.now()}`;
const state = (predicate) => (msg) => msg.type === 'room_state' && predicate(msg.payload);

try {
  console.log('Lifecycle: lobby WS + REST, malformed input, multi-tab reconnect, rematch, ranked gate');
  const lobby = await connect('/ws/lobby');
  await lobby.waitFor((msg) => msg.type === 'lobby_rooms');
  const { code } = await req('/api/rooms', { hostName: id, isPublic: true, timeControl: 'unlimited' });
  await lobby.waitFor((msg) => msg.type === 'lobby_rooms' && msg.rooms.some((room) => room.code === code));
  const red = await connect(`/ws/room/${code}`); red.send(join(`${id}-red`));
  const firstRed = await red.waitFor(state((room) => room.yourSeat === 'red'));
  const black = await connect(`/ws/room/${code}`); black.send(join(`${id}-black`));
  await black.waitFor(state((room) => room.status === 'playing'));
  const reconnect = await connect(`/ws/room/${code}`); reconnect.send({ ...join(`${id}-red`), seatToken: firstRed.payload.seatToken });
  await reconnect.waitFor(state((room) => room.yourSeat === 'red' && room.status === 'playing'));
  const imposter = await connect(`/ws/room/${code}`); imposter.ws.send(JSON.stringify(join(`${id}-red`)));
  await imposter.waitFor((msg) => msg.type === 'error' && msg.code === 'SEAT_TOKEN_REQUIRED');
  red.close();
  black.send({ type: 'offer_draw' });
  const afterClose = await reconnect.waitFor(state((room) => room.drawOfferBy === 'black'));
  assert.equal(afterClose.payload.red.connected, true);
  assert.equal(afterClose.payload.red.disconnectDeadline, null);
  reconnect.send(null);
  await reconnect.waitFor((msg) => msg.type === 'error');
  reconnect.send(join(`${id}-imposter`));
  await reconnect.waitFor((msg) => msg.type === 'error' && msg.code === 'ALREADY_JOINED');
  black.send({ type: 'resign' });
  const done = await reconnect.waitFor(state((room) => room.game.over));
  assert.equal(done.payload.eloSummary.rated, false);
  await lobby.waitFor((msg) => msg.type === 'lobby_rooms' && !msg.rooms.some((room) => room.code === code));
  assert.ok(!(await req('/api/rooms')).rooms.some((room) => room.code === code));
  reconnect.send({ type: 'rematch' }); black.send({ type: 'rematch' });
  const rematch = await reconnect.waitFor(state((room) => room.status === 'playing' && room.yourSeat === 'black'));
  assert.equal(rematch.payload.game.log.length, 0);
  assert.ok(rematch.payload.game.pieces.filter((piece) => piece.faceDown).every((piece) => piece.type === null));
  black.send({ type: 'move', fromR: 6, fromC: 0, toR: 5, toC: 0 });
  await reconnect.waitFor(state((room) => room.game.log.length === 1));
  reconnect.send({ type: 'leave_forfeit' });
  await black.waitFor(state((room) => room.game.over && room.game.log.length === 1));
  assert.equal((await req(`/api/profile/${id}-red`)).profile.normalGamesPlayed, 2);
  const lockedRoom = await req('/api/rooms', { hostName: id, matchType: 'ranked', isPublic: false });
  const locked = await connect(`/ws/room/${lockedRoom.code}`); locked.send(join(`${id}-new`));
  await locked.waitFor((msg) => msg.type === 'error' && msg.code === 'RANKED_LOCKED');
  const invalid = await fetch(`${base}/api/rooms`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ timeControl: 'made-up' }) });
  assert.equal(invalid.status, 400);
  console.log('ALL LIFECYCLE E2E CHECKS PASSED');
} finally {
  for (const socket of sockets) socket.close();
}

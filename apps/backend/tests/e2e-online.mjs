import assert from 'node:assert/strict';

const BASE_HTTP = process.env.COUP_BACKEND_URL || 'http://127.0.0.1:8787';
const BASE_WS = BASE_HTTP.replace(/^http/, 'ws');

async function jsonReq(path, method = 'GET', body) {
  const res = await fetch(`${BASE_HTTP}${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`HTTP ${res.status} on ${path}: ${JSON.stringify(data)}`);
  return data;
}

function connectWs(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const messages = [];
    const waiters = [];

    ws.addEventListener('message', (ev) => {
      const parsed = JSON.parse(String(ev.data));
      messages.push(parsed);
      while (waiters.length > 0) {
        const w = waiters[0];
        if (w.predicate(parsed)) {
          waiters.shift();
          w.resolve(parsed);
          return;
        }
        break;
      }
    });

    ws.addEventListener('open', () => {
      resolve({
        ws,
        send(obj) {
          ws.send(JSON.stringify(obj));
        },
        waitFor(predicate, timeoutMs = 5000) {
          const existing = messages.find(predicate);
          if (existing) {
            messages.splice(messages.indexOf(existing), 1);
            return Promise.resolve(existing);
          }
          return new Promise((res, rej) => {
            const timer = setTimeout(() => {
              const idx = waiters.findIndex((x) => x.resolve === res);
              if (idx >= 0) waiters.splice(idx, 1);
              rej(new Error(`Timeout waiting for WS message (${timeoutMs}ms)`));
            }, timeoutMs);
            waiters.push({
              predicate,
              resolve: (val) => {
                clearTimeout(timer);
                const idx = messages.indexOf(val);
                if (idx >= 0) messages.splice(idx, 1);
                res(val);
              },
            });
          });
        },
        close() {
          ws.close();
        },
      });
    });

    ws.addEventListener('error', (err) => reject(err));
  });
}

async function run() {
  console.log('1. Checking /api/health...');
  const health = await jsonReq('/api/health');
  assert.equal(health.ok, true);

  console.log('2. Registering Red & Black profiles...');
  const p1Id = `e2e-red-${Date.now()}`;
  const p2Id = `e2e-black-${Date.now()}`;
  const r1 = await jsonReq('/api/profile', 'POST', { id: p1Id, name: 'Kỳ Thủ Đỏ' });
  const r2 = await jsonReq('/api/profile', 'POST', { id: p2Id, name: 'Kỳ Thủ Đen' });
  assert.equal(r1.profile.elo, 1200);
  assert.equal(r2.profile.elo, 1200);

  console.log('3. Creating online room (capturer reveal mode)...');
  const room = await jsonReq('/api/rooms', 'POST', {
    hostName: 'Kỳ Thủ Đỏ',
    hostElo: 1200,
    timeControl: 'rapid10',
    revealMode: 'capturer',
    isPublic: true,
  });
  assert.match(room.code, /^[A-Z0-9]{6}$/);

  const publicRooms = await jsonReq('/api/rooms');
  assert.ok(publicRooms.rooms.some((x) => x.code === room.code));

  console.log('4. Connecting Red, Black, and Spectator WebSockets...');
  const redWs = await connectWs(`${BASE_WS}/ws/room/${room.code}`);
  redWs.send({ type: 'join', playerId: p1Id, name: 'Kỳ Thủ Đỏ', elo: 1200, avatarColor: '#b33724' });
  await redWs.waitFor((m) => m.type === 'room_state' && m.payload.yourSeat === 'red');

  const blackWs = await connectWs(`${BASE_WS}/ws/room/${room.code}`);
  blackWs.send({ type: 'join', playerId: p2Id, name: 'Kỳ Thủ Đen', elo: 1200, avatarColor: '#37332e' });

  const playingRed = await redWs.waitFor(
    (m) => m.type === 'room_state' && m.payload.status === 'playing',
  );
  const playingBlack = await blackWs.waitFor(
    (m) => m.type === 'room_state' && m.payload.status === 'playing',
  );

  console.log('5. Verifying anti-cheat hidden piece redaction...');
  for (const view of [playingRed.payload.game, playingBlack.payload.game]) {
    const faceDownPieces = view.pieces.filter((p) => p.faceDown);
    assert.equal(faceDownPieces.length, 30);
    assert.ok(
      faceDownPieces.every((p) => p.type === null),
      'Server leaked face-down piece type!',
    );
  }

  console.log('6. Playing opening moves & rejecting illegal move...');
  // Red moves face-down Horse at (9,1) -> (7,2)
  redWs.send({ type: 'move', fromR: 9, fromC: 1, toR: 7, toC: 2 });
  const afterRedMove = await blackWs.waitFor(
    (m) => m.type === 'room_state' && m.payload.game.turn === 'black',
  );
  const flippedPiece = afterRedMove.payload.game.pieces.find((p) => p.row === 7 && p.col === 2);
  assert.equal(flippedPiece.faceDown, false);
  assert.ok(flippedPiece.type !== null, 'Moved piece must reveal its type');

  // Red tries to move out of turn -> must receive error
  redWs.send({ type: 'move', fromR: 9, fromC: 7, toR: 7, toC: 6 });
  const errMsg = await redWs.waitFor((m) => m.type === 'error');
  assert.ok(errMsg.message.length > 0);

  // Black moves face-down Pawn at (3,0) -> (4,0)
  blackWs.send({ type: 'move', fromR: 3, fromC: 0, toR: 4, toC: 0 });
  await redWs.waitFor((m) => m.type === 'room_state' && m.payload.game.turn === 'red');

  console.log('7. Testing resign + Elo update + Leaderboard...');
  blackWs.send({ type: 'resign' });
  const finished = await redWs.waitFor(
    (m) => m.type === 'room_state' && m.payload.game.over === true,
  );
  assert.equal(finished.payload.game.winner, 'red');
  assert.ok(finished.payload.red.elo > 1200);
  assert.ok(finished.payload.black.elo < 1200);

  const lb = await jsonReq('/api/leaderboard');
  const redEntry = lb.entries.find((e) => e.id === p1Id);
  assert.ok(redEntry && redEntry.wins === 1 && redEntry.elo > 1200);

  console.log('8. Testing Wallet (checkin, buy, equip, mystery chest)...');
  const w0 = await jsonReq(`/api/wallet/${p1Id}`);
  assert.ok(w0.wallet.coins >= 620, 'Winner should receive +120 coins');
  const checkin = await jsonReq('/api/wallet/checkin', 'POST', { playerId: p1Id });
  assert.equal(checkin.coinsAdded, 100);
  const bought = await jsonReq('/api/wallet/buy', 'POST', { playerId: p1Id, itemId: 'zen-bamboo' });
  assert.ok(bought.wallet.owned.includes('zen-bamboo'));
  assert.equal(bought.wallet.equipped.boardSkin, 'zen-bamboo');
  const chest = await jsonReq('/api/wallet/chest', 'POST', { playerId: p1Id });
  assert.ok(chest.reward && chest.reward.label);

  console.log('9. Testing Tournaments (list Swiss 12:00/19:00/21:00, join, find match)...');
  const tours = await jsonReq(`/api/tournaments?playerId=${p1Id}`);
  assert.ok(tours.tournaments.length >= 3);
  assert.ok(tours.tournaments.some((t) => t.format.includes('12:00')));
  assert.ok(tours.tournaments.some((t) => t.format.includes('19:00')));
  assert.ok(tours.tournaments.some((t) => t.format.includes('21:00')));
  const tourId = tours.tournaments[0].id;
  const joined = await jsonReq(`/api/tournaments/${tourId}/join`, 'POST', {
    playerId: p1Id,
    name: 'Kỳ Thủ Đỏ',
    elo: redEntry.elo,
  });
  assert.equal(joined.tournaments.find((t) => t.id === tourId)?.joined, true);
  const tMatch = await jsonReq(`/api/tournaments/${tourId}/play`, 'POST', {
    playerId: p1Id,
    name: 'Kỳ Thủ Đỏ',
    elo: redEntry.elo,
  });
  assert.match(tMatch.roomCode, /^[A-Z0-9]{6}$/);

  console.log('10. Testing invalid room lookup (A7K9P2 returns 404)...');
  const badRoomRes = await fetch(`${BASE_HTTP}/api/rooms/A7K9P2`);
  assert.equal(badRoomRes.status, 404);

  console.log('11. Testing Account Login/PIN verify & Pro/Ad-Free activation...');
  const acctName = `tester_${Date.now().toString(36)}`;
  const loginRes = await jsonReq('/api/auth/login', 'POST', {
    username: acctName,
    pin: '1234',
    currentPlayerId: p1Id,
    name: 'Kỳ Thủ Đỏ',
    avatarColor: '#2f66c2',
  });
  assert.equal(loginRes.accountName, acctName);
  const badPinRes = await fetch(`${BASE_HTTP}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: acctName, pin: '9999' }),
  });
  assert.equal(badPinRes.status, 401);
  const proRes = await jsonReq('/api/wallet/activate-plan', 'POST', {
    playerId: p1Id,
    plan: 'pro-yearly',
  });
  assert.equal(proRes.wallet.proPlan, 'yearly');
  assert.equal(proRes.wallet.adFree, true);
  assert.ok(proRes.wallet.owned.includes('gold-dragon'));

  redWs.close();
  blackWs.close();
  console.log('ALL BACKEND E2E CHECKS PASSED!');
}

run().catch((err) => {
  console.error('E2E FAILED:', err);
  process.exit(1);
});

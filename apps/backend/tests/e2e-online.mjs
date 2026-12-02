import { connectWs } from './ws-client.mjs';
import assert from 'node:assert/strict';

const BASE_HTTP = process.env.COUP_BACKEND_URL || 'http://127.0.0.1:8787';
const BASE_WS = BASE_HTTP.replace(/^http/, 'ws');
const ADMIN_KEY = process.env.COUP_ADMIN_KEY || '';
const tokens = new Map();

async function jsonReq(path, method = 'GET', body, tokenOverride) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  const inferredId = body && (body.playerId || body.id);
  const bearer = tokenOverride ?? (inferredId ? tokens.get(inferredId) : undefined);
  if (bearer) headers.Authorization = `Bearer ${bearer}`;

  const res = await fetch(`${BASE_HTTP}${path}`, {
    method,
    headers: Object.keys(headers).length ? headers : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`HTTP ${res.status} on ${path}: ${JSON.stringify(data)}`);
  return data;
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
  assert.ok(r1.sessionToken && r2.sessionToken);
  tokens.set(p1Id, r1.sessionToken);
  tokens.set(p2Id, r2.sessionToken);
  assert.equal(r1.profile.elo, 1200);
  assert.equal(r2.profile.elo, 1200);

  // Verify auth checks: unauthenticated checkin -> 401, cross-player token -> 403
  const unauthRes = await fetch(`${BASE_HTTP}/api/wallet/checkin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ playerId: p1Id }),
  });
  assert.equal(unauthRes.status, 401);
  const crossRes = await fetch(`${BASE_HTTP}/api/wallet/checkin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens.get(p2Id)}` },
    body: JSON.stringify({ playerId: p1Id }),
  });
  assert.equal(crossRes.status, 403);

  console.log('3. Creating online room (capturer reveal mode)...');
  const room = await jsonReq('/api/rooms', 'POST', {
    hostName: 'Kỳ Thủ Kiểm Thử',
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

  console.log('7. Testing Casual resign does NOT alter Elo & increments normalGamesPlayed...');
  blackWs.send({ type: 'resign' });
  const casualFinished = await redWs.waitFor(
    (m) => m.type === 'room_state' && m.payload.game.over === true,
  );
  assert.equal(casualFinished.payload.game.winner, 'red');
  assert.equal(casualFinished.payload.matchType, 'casual');
  assert.equal(casualFinished.payload.eloSummary?.rated, false);
  assert.equal(casualFinished.payload.red.elo, 1200);
  assert.equal(casualFinished.payload.black.elo, 1200);

  const p1AfterCasual = await jsonReq(`/api/profile/${p1Id}`);
  assert.equal(p1AfterCasual.profile.normalGamesPlayed, 1);
  assert.equal(p1AfterCasual.profile.rankedUnlocked, false);

  console.log('8. Testing 3-game Ranked Lock (403 RANKED_LOCKED -> unlock -> mode isolation -> K=40 Ranked Elo)...');
  const mmLockedHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${tokens.get(p1Id)}`,
  };
  const lockedMm = await fetch(`${BASE_HTTP}/api/matchmake`, {
    method: 'POST',
    headers: mmLockedHeaders,
    body: JSON.stringify({
      playerId: p1Id,
      name: 'Kỳ Thủ Đỏ',
      elo: 1200,
      avatarColor: '#b33724',
      gameMode: 'co_up',
      timeControl: 'rapid10',
      revealMode: 'flip',
    }),
  });
  assert.equal(lockedMm.status, 403);
  const lockedData = await lockedMm.json();
  assert.equal(lockedData.code, 'RANKED_LOCKED');

  // Complete 2 more normal games for both p1 and p2 (total 3)
  await jsonReq('/api/profile/normal-game', 'POST', { playerId: p1Id });
  await jsonReq('/api/profile/normal-game', 'POST', { playerId: p1Id });
  await jsonReq('/api/profile/normal-game', 'POST', { playerId: p2Id });
  await jsonReq('/api/profile/normal-game', 'POST', { playerId: p2Id });

  const p1Unlocked = await jsonReq(`/api/profile/${p1Id}`);
  assert.equal(p1Unlocked.profile.rankedUnlocked, true);

  // co_tuong queue must NOT cross-match co_up ticket
  const p3Id = `e2e-ct-${Date.now()}`;
  const r3 = await jsonReq('/api/profile', 'POST', { id: p3Id, name: 'Kỳ Thủ Tướng' });
  tokens.set(p3Id, r3.sessionToken);
  await jsonReq('/api/profile/normal-game', 'POST', { playerId: p3Id });
  await jsonReq('/api/profile/normal-game', 'POST', { playerId: p3Id });
  await jsonReq('/api/profile/normal-game', 'POST', { playerId: p3Id });

  const mmCt = await jsonReq('/api/matchmake', 'POST', {
    playerId: p3Id,
    name: 'Kỳ Thủ Tướng',
    elo: 1200,
    avatarColor: '#248a5e',
    gameMode: 'co_tuong',
    timeControl: 'rapid10',
    revealMode: 'flip',
  });
  assert.equal(mmCt.status, 'queued');

  const mmCu1 = await jsonReq('/api/matchmake', 'POST', {
    playerId: p1Id,
    name: 'Kỳ Thủ Đỏ',
    elo: 1200,
    avatarColor: '#b33724',
    gameMode: 'co_up',
    timeControl: 'rapid10',
    revealMode: 'flip',
  });
  assert.equal(mmCu1.status, 'queued', 'co_up ticket must not match co_tuong queue');

  const mmCu2 = await jsonReq('/api/matchmake', 'POST', {
    playerId: p2Id,
    name: 'Kỳ Thủ Đen',
    elo: 1200,
    avatarColor: '#37332e',
    gameMode: 'co_up',
    timeControl: 'rapid10',
    revealMode: 'flip',
  });
  assert.equal(mmCu2.status, 'matched');
  assert.equal(mmCu2.gameMode, 'co_up');
  const firstPollerMatch = await jsonReq('/api/matchmake', 'POST', { playerId: p1Id, name: 'Kỳ Thủ Đỏ', gameMode: 'co_up', timeControl: 'rapid10', revealMode: 'flip' });
  assert.equal(firstPollerMatch.roomCode, mmCu2.roomCode, 'Both ranked pollers must receive the same room');
  await jsonReq('/api/matchmake/cancel', 'POST', { playerId: p3Id });

  // Join Ranked Cờ Úp room & verify K=40 Elo via leave_forfeit
  const rRedWs = await connectWs(`${BASE_WS}/ws/room/${mmCu2.roomCode}`);
  rRedWs.send({ type: 'join', playerId: p1Id, name: 'Kỳ Thủ Đỏ', elo: 1200, avatarColor: '#b33724' });
  await rRedWs.waitFor((m) => m.type === 'room_state' && m.payload.yourSeat === 'red');

  const rBlackWs = await connectWs(`${BASE_WS}/ws/room/${mmCu2.roomCode}`);
  rBlackWs.send({ type: 'join', playerId: p2Id, name: 'Kỳ Thủ Đen', elo: 1200, avatarColor: '#37332e' });
  await rRedWs.waitFor((m) => m.type === 'room_state' && m.payload.status === 'playing');

  rBlackWs.send({ type: 'leave_forfeit' });
  const rankedFinished = await rRedWs.waitFor(
    (m) => m.type === 'room_state' && m.payload.game.over === true,
  );
  assert.equal(rankedFinished.payload.game.winner, 'red');
  assert.equal(rankedFinished.payload.matchType, 'ranked');
  assert.equal(rankedFinished.payload.eloSummary?.rated, true);
  assert.equal(rankedFinished.payload.eloSummary?.red?.kFactor, 40);
  assert.equal(rankedFinished.payload.eloSummary?.red?.newElo, 1220);
  assert.equal(rankedFinished.payload.eloSummary?.black?.newElo, 1180);

  // Verify Cờ Úp Ranked did NOT touch Cờ Tướng Elo
  const p1Dual = await jsonReq(`/api/profile/${p1Id}`);
  assert.equal(p1Dual.profile.ratings.co_up.elo, 1220);
  assert.equal(p1Dual.profile.ratings.co_tuong.elo, 1200);

  // Play a Ranked Cờ Tướng room (created with matchType: ranked) and check open 32-piece board + independent Cờ Tướng Elo
  const ctRoom = await jsonReq('/api/rooms', 'POST', {
    hostName: 'Kỳ Thủ Tướng',
    hostElo: 1200,
    gameMode: 'co_tuong',
    matchType: 'ranked',
    timeControl: 'rapid10',
    revealMode: 'flip',
    isPublic: false,
  });
  const ctRedWs = await connectWs(`${BASE_WS}/ws/room/${ctRoom.code}`);
  ctRedWs.send({ type: 'join', playerId: p1Id, name: 'Kỳ Thủ Đỏ', elo: 1200, avatarColor: '#b33724' });
  await ctRedWs.waitFor((m) => m.type === 'room_state' && m.payload.yourSeat === 'red');
  const ctBlackWs = await connectWs(`${BASE_WS}/ws/room/${ctRoom.code}`);
  ctBlackWs.send({ type: 'join', playerId: p3Id, name: 'Kỳ Thủ Tướng', elo: 1200, avatarColor: '#248a5e' });
  const ctPlaying = await ctRedWs.waitFor(
    (m) => m.type === 'room_state' && m.payload.status === 'playing',
  );
  assert.equal(ctPlaying.payload.gameMode, 'co_tuong');
  assert.equal(
    ctPlaying.payload.game.pieces.every((p) => !p.faceDown && p.type !== null),
    true,
    'Cờ Tướng pieces must all be face-up',
  );
  ctRedWs.send({ type: 'resign' });
  const ctDone = await ctBlackWs.waitFor(
    (m) => m.type === 'room_state' && m.payload.game.over === true,
  );
  assert.equal(ctDone.payload.eloSummary?.black?.newElo, 1220);

  const p1AfterCt = await jsonReq(`/api/profile/${p1Id}`);
  assert.equal(p1AfterCt.profile.ratings.co_up.elo, 1220, 'co_up Elo must stay isolated');
  assert.equal(p1AfterCt.profile.ratings.co_tuong.elo, 1180);

  // Season Champion badge check (admin guard + optional authenticated check)
  const unauthAward = await fetch(`${BASE_HTTP}/api/seasons/award`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ seasonNumber: 1, gameMode: 'co_up', playerId: p1Id }),
  });
  assert.equal(unauthAward.status, 403);

  // v2.7.0: synthetic e2e-* / 'Kỳ Thủ Đỏ' test players must NOT pollute public leaderboards
  const lbCoUp = await jsonReq('/api/leaderboard?mode=co_up');
  assert.equal(
    lbCoUp.entries.some((e) => e.id === p1Id || e.name === 'Kỳ Thủ Đỏ'),
    false,
    'Synthetic e2e players must be filtered from public Cờ Úp leaderboard',
  );

  if (ADMIN_KEY) {
    const awardRes = await fetch(`${BASE_HTTP}/api/seasons/award`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Admin-Key': ADMIN_KEY },
      body: JSON.stringify({ seasonNumber: 1, gameMode: 'co_up', playerId: p1Id }),
    });
    assert.equal(awardRes.status, 200);
    const champRes = await awardRes.json();
    assert.equal(champRes.champion.label, 'Vô Địch Mùa 1');
  }

  // Server replay + paginated match history check
  const p1History = await jsonReq(`/api/matches?playerId=${encodeURIComponent(p1Id)}&limit=5&offset=0`);
  assert.ok(p1History.total >= 1 && Array.isArray(p1History.matches));
  const firstWithReplay = p1History.matches.find((m) => m.hasReplay);
  assert.ok(firstWithReplay, 'Completed online match should store replay');
  const replayData = await jsonReq(`/api/matches/${encodeURIComponent(firstWithReplay.id)}/replay`);
  assert.ok(replayData.replay && Array.isArray(replayData.replay.initialPieces));

  const lbCoTuong = await jsonReq('/api/leaderboard?mode=co_tuong');
  assert.equal(
    lbCoTuong.entries.some((e) => e.id === p3Id || e.name === 'Kỳ Thủ Tướng'),
    false,
    'Synthetic e2e players must be filtered from public Cờ Tướng leaderboard',
  );

  rRedWs.close();
  rBlackWs.close();
  ctRedWs.close();
  ctBlackWs.close();

  console.log('9. Testing v2.7 Wallet (rebalanced checkin, puzzle anti-farming, quests, buy, equip, mystery chest)...');
  const w0 = await jsonReq(`/api/wallet/${p1Id}`);
  // 500 start + 2 wins (45*2) + 1 loss (15) = 605 Xu
  assert.ok(w0.wallet.coins >= 605, `Winner should receive rebalanced match coins (got ${w0.wallet.coins})`);
  const checkin = await jsonReq('/api/wallet/checkin', 'POST', { playerId: p1Id });
  assert.equal(checkin.coinsAdded, 50);
  assert.equal(checkin.gemsAdded, 1);

  // Puzzle first solve pays exact 40 Xu; repeat solve pays 0 Xu & alreadySolved=true
  const puz1 = await jsonReq('/api/wallet/reward-game', 'POST', {
    playerId: p1Id,
    outcome: 'puzzle',
    puzzleId: 'puzzle-01-si-chien-pha-cung',
    hintLevel: 0,
  });
  assert.equal(puz1.coinsAdded, 40);
  assert.equal(puz1.alreadySolved, false);
  const puz1Repeat = await jsonReq('/api/wallet/reward-game', 'POST', {
    playerId: p1Id,
    outcome: 'puzzle',
    puzzleId: 'puzzle-01-si-chien-pha-cung',
    hintLevel: 0,
  });
  assert.equal(puz1Repeat.coinsAdded, 0);
  assert.equal(puz1Repeat.alreadySolved, true);

  // Claim daily quests + weekly ranked goal to afford zen-bamboo (850 Xu) + chest (200 Xu)
  await jsonReq('/api/wallet/quest-claim', 'POST', { playerId: p1Id, questId: 'play-1' });
  await jsonReq('/api/wallet/quest-claim', 'POST', { playerId: p1Id, questId: 'win-1' });
  await jsonReq('/api/wallet/quest-claim', 'POST', { playerId: p1Id, questId: 'puzzle-1' });
  await jsonReq('/api/wallet/weekly-claim', 'POST', { playerId: p1Id, questId: 'weekly-ranked-1' });
  await jsonReq('/api/wallet/reward-game', 'POST', {
    playerId: p1Id,
    outcome: 'puzzle',
    puzzleId: 'puzzle-19-phe-xe-dan-tuong-2n',
    hintLevel: 0,
  });

  const bought = await jsonReq('/api/wallet/buy', 'POST', { playerId: p1Id, itemId: 'zen-bamboo' });
  assert.ok(bought.wallet.owned.includes('zen-bamboo'));
  assert.equal(bought.wallet.equipped.boardSkin, 'zen-bamboo');
  const chest = await jsonReq('/api/wallet/chest', 'POST', { playerId: p1Id });
  assert.ok(chest.reward && chest.reward.label);

  console.log('10. Testing Tournaments (list Swiss Cờ Úp & Cờ Tướng, join, find match)...');
  const tours = await jsonReq(`/api/tournaments?playerId=${p1Id}`);
  assert.ok(tours.tournaments.length >= 4);
  assert.ok(tours.tournaments.some((t) => t.format.includes('12:00')));
  assert.ok(tours.tournaments.some((t) => t.format.includes('19:00')));
  assert.ok(tours.tournaments.some((t) => t.format.includes('20:00') && t.gameMode === 'co_tuong'));
  assert.ok(tours.tournaments.some((t) => t.format.includes('21:00')));
  const tourId = tours.tournaments[0].id;
  const joined = await jsonReq(`/api/tournaments/${tourId}/join`, 'POST', {
    playerId: p1Id,
    name: 'Kỳ Thủ Đỏ',
    elo: p1AfterCt.profile.ratings.co_up.elo,
  });
  assert.equal(joined.tournaments.find((t) => t.id === tourId)?.joined, true);
  const tMatch = await jsonReq(`/api/tournaments/${tourId}/play`, 'POST', {
    playerId: p1Id,
    name: 'Kỳ Thủ Đỏ',
    elo: p1AfterCt.profile.ratings.co_up.elo,
  });
  assert.match(tMatch.roomCode, /^[A-Z0-9]{6}$/);

  console.log('11. Testing invalid room lookup (A7K9P2 returns 404)...');
  const badRoomRes = await fetch(`${BASE_HTTP}/api/rooms/A7K9P2`);
  assert.equal(badRoomRes.status, 404);

  console.log('12. Testing Account Login/PIN verify, name preservation, change-PIN & Pro/Ad-Free...');
  const acctName = `tester_${Date.now().toString(36)}`;
  const loginRes = await jsonReq('/api/auth/login', 'POST', {
    username: acctName,
    pin: '1234',
    currentPlayerId: p1Id,
    name: 'Kỳ Thủ Đỏ',
    avatarColor: '#2f66c2',
  });
  assert.equal(loginRes.accountName, acctName);
  assert.equal(loginRes.created, true);

  // Re-login with guest overwrite payload must NOT clobber existing registered player name
  const reloginRes = await jsonReq('/api/auth/login', 'POST', {
    username: acctName,
    pin: '1234',
    name: 'Guest Overwrite Should Be Ignored',
    avatarColor: '#000000',
  });
  assert.equal(reloginRes.created, false);
  assert.equal(reloginRes.profile.name, 'Kỳ Thủ Đỏ');

  const badPinRes = await fetch(`${BASE_HTTP}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: acctName, pin: '9999' }),
  });
  assert.equal(badPinRes.status, 401);

  const changePinRes = await jsonReq(
    '/api/auth/change-pin',
    'POST',
    { username: acctName, oldPin: '1234', newPin: '5678' },
    loginRes.sessionToken,
  );
  assert.equal(changePinRes.ok, true);
  assert.ok(changePinRes.sessionToken && changePinRes.sessionToken !== loginRes.sessionToken);
  tokens.set(p1Id, changePinRes.sessionToken);

  const oldPinAfterChange = await fetch(`${BASE_HTTP}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: acctName, pin: '1234' }),
  });
  assert.equal(oldPinAfterChange.status, 401);

  const newPinLogin = await jsonReq('/api/auth/login', 'POST', {
    username: acctName,
    pin: '5678',
  });
  assert.equal(newPinLogin.profile.id, p1Id);
  assert.ok(newPinLogin.sessionToken);
  tokens.set(p1Id, newPinLogin.sessionToken);

  const proRes = await jsonReq('/api/wallet/activate-plan', 'POST', {
    playerId: p1Id,
    plan: 'pro-yearly',
  });
  assert.equal(proRes.wallet.proPlan, 'yearly');
  assert.equal(proRes.wallet.adFree, true);
  assert.ok(proRes.wallet.owned.includes('gold-dragon'));

  redWs.close();
  blackWs.close();

  console.log('13. Checking admin cleanup route protection...');
  const unauthCleanup = await fetch(`${BASE_HTTP}/api/admin/cleanup-e2e`, { method: 'POST' });
  assert.equal(unauthCleanup.status, 403);
  if (ADMIN_KEY) {
    const cleanRes = await fetch(`${BASE_HTTP}/api/admin/cleanup-e2e`, {
      method: 'POST',
      headers: { 'X-Admin-Key': ADMIN_KEY },
    });
    assert.equal(cleanRes.status, 200);
    const cleaned = await cleanRes.json();
    assert.equal(cleaned.ok, true);
  }
  console.log('ALL BACKEND E2E CHECKS PASSED!');
}

run().catch((err) => {
  console.error('E2E FAILED:', err);
  process.exit(1);
});

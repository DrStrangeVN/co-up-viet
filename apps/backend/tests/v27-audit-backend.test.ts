import { describe, expect, it } from 'vitest';
import { CO_UP_PUZZLES, MATCH_REWARD_COINS } from '@co-up/game-core';
import { app } from '../src/index.js';
import { LobbyDO } from '../src/lobby-do.js';
import { runtime } from './helpers/runtime.js';

async function makeEnv() {
  const store = runtime();
  const lobby = new LobbyDO(store.ctx, {} as any);
  await store.ready();
  const env = {
    LOBBY: { getByName: () => lobby },
    GAME_ROOM: { getByName: () => ({ getSummary: async () => null }) },
    ADMIN_API_KEY: 'test-admin-v27',
  } as any;
  return { store, lobby, env };
}

async function createAuthedPlayer(env: any, id: string, name: string) {
  const res = await app.request(
    '/api/profile',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, name }),
    },
    env,
  );
  expect(res.status).toBe(200);
  return (await res.json()) as { profile: { id: string }; sessionToken: string };
}

describe('v2.7.0 Audit Upgrade — Economy Anti-Farming, Clean Data, Cloud Backup & Recovery', () => {
  it('pays exact puzzle first-solve reward with hint deductions and blocks repeat-solve coin/quest farming', async () => {
    const { env } = await makeEnv();
    const { profile, sessionToken } = await createAuthedPlayer(env, 'p-econ-1', 'Kỳ Thủ A');
    const auth = { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionToken}` };

    const initWallet = ((await (await app.request(`/api/wallet/${profile.id}`, {}, env)).json()) as any).wallet;
    const startCoins = initWallet.coins;

    // 1) Solve puzzle-01 (40 Xu) with no hint -> exact +40 Xu, quest 1/1, weekly 1/3
    const p1 = CO_UP_PUZZLES[0];
    const r1 = (await (
      await app.request(
        '/api/wallet/reward-game',
        {
          method: 'POST',
          headers: auth,
          body: JSON.stringify({ playerId: profile.id, outcome: 'puzzle', puzzleId: p1.id, hintLevel: 0 }),
        },
        env,
      )
    ).json()) as any;
    expect(r1.coinsAdded).toBe(p1.rewardCoins);
    expect(r1.alreadySolved).toBe(false);
    expect(r1.wallet.coins).toBe(startCoins + p1.rewardCoins);
    expect(r1.wallet.solvedPuzzles).toEqual([p1.id]);
    expect(r1.wallet.quests.find((q: any) => q.id === 'puzzle-1').progress).toBe(1);
    expect(r1.wallet.weeklyQuests.find((q: any) => q.id === 'weekly-puzzle-3').progress).toBe(1);

    // 2) Re-solve puzzle-01 -> +0 Xu, alreadySolved=true, NO quest/weekly increment
    const rRepeat = (await (
      await app.request(
        '/api/wallet/reward-game',
        {
          method: 'POST',
          headers: auth,
          body: JSON.stringify({ playerId: profile.id, outcome: 'puzzle', puzzleId: p1.id, hintLevel: 0 }),
        },
        env,
      )
    ).json()) as any;
    expect(rRepeat.coinsAdded).toBe(0);
    expect(rRepeat.alreadySolved).toBe(true);
    expect(rRepeat.wallet.coins).toBe(startCoins + p1.rewardCoins);
    expect(rRepeat.wallet.weeklyQuests.find((q: any) => q.id === 'weekly-puzzle-3').progress).toBe(1);

    // 3) Solve puzzle-02 with Tier-1 hint (-20%) and puzzle-03 with Tier-2 hint (-50%)
    const p2 = CO_UP_PUZZLES[1];
    const p3 = CO_UP_PUZZLES[2];
    const r2 = (await (
      await app.request(
        '/api/wallet/reward-game',
        {
          method: 'POST',
          headers: auth,
          body: JSON.stringify({ playerId: profile.id, outcome: 'puzzle', puzzleId: p2.id, hintLevel: 1 }),
        },
        env,
      )
    ).json()) as any;
    expect(r2.coinsAdded).toBe(Math.round(p2.rewardCoins * 0.8));

    const r3 = (await (
      await app.request(
        '/api/wallet/reward-game',
        {
          method: 'POST',
          headers: auth,
          body: JSON.stringify({ playerId: profile.id, outcome: 'puzzle', puzzleId: p3.id, hintLevel: 2 }),
        },
        env,
      )
    ).json()) as any;
    expect(r3.coinsAdded).toBe(Math.round(p3.rewardCoins * 0.5));
    expect(r3.wallet.coins).toBe(startCoins + p1.rewardCoins + r2.coinsAdded + r3.coinsAdded);
    expect(r3.wallet.weeklyQuests.find((q: any) => q.id === 'weekly-puzzle-3').progress).toBe(3);

    // 4) Claim weekly-puzzle-3 -> exact +100 Xu +3 Ngọc, double claim fails
    const wClaim = await app.request(
      '/api/wallet/weekly-claim',
      {
        method: 'POST',
        headers: auth,
        body: JSON.stringify({ playerId: profile.id, questId: 'weekly-puzzle-3' }),
      },
      env,
    );
    expect(wClaim.status).toBe(200);
    const wData = (await wClaim.json()) as any;
    expect(wData.coinsAdded).toBe(100);
    expect(wData.gemsAdded).toBe(3);
    expect(wData.wallet.coins).toBe(r3.wallet.coins + 100);
    expect(wData.wallet.gems).toBe(initWallet.gems + 3);

    const wDup = await app.request(
      '/api/wallet/weekly-claim',
      {
        method: 'POST',
        headers: auth,
        body: JSON.stringify({ playerId: profile.id, questId: 'weekly-puzzle-3' }),
      },
      env,
    );
    expect(wDup.status).toBe(400);

    // 5) Missing/invalid puzzleId pays 0
    const rBad = (await (
      await app.request(
        '/api/wallet/reward-game',
        {
          method: 'POST',
          headers: auth,
          body: JSON.stringify({ playerId: profile.id, outcome: 'puzzle', puzzleId: 'non-existent' }),
        },
        env,
      )
    ).json()) as any;
    expect(rBad.coinsAdded).toBe(0);

    // 6) Winning 2 Bot games completes weekly-bot-win-2 with exact MATCH_REWARD_COINS.win
    const b1 = (await (
      await app.request(
        '/api/wallet/reward-game',
        {
          method: 'POST',
          headers: auth,
          body: JSON.stringify({ playerId: profile.id, outcome: 'win', flips: 5, isBot: true }),
        },
        env,
      )
    ).json()) as any;
    expect(b1.coinsAdded).toBe(MATCH_REWARD_COINS.win);
    expect(b1.wallet.weeklyQuests.find((q: any) => q.id === 'weekly-bot-win-2').progress).toBe(1);
  });

  it('filters synthetic test players and 0-move stubs from public leaderboard and community history', async () => {
    const { lobby, env } = await makeEnv();

    // Seed synthetic players + unplayed guest
    await lobby.upsertProfile({ id: 'e2e-red-1', name: 'Kỳ Thủ Đỏ' });
    await lobby.upsertProfile({ id: 'test-black-1', name: 'Kỳ Thủ Đen' });
    await lobby.upsertProfile({ id: 'p-guest-0', name: 'Khách Chưa Đấu' });

    // Record a synthetic 0-move match AND a real ranked match
    await lobby.recordMatchResult({
      matchId: 'm-synth-0',
      roomCode: 'SYN001',
      redId: 'e2e-red-1',
      redName: 'Kỳ Thủ Đỏ',
      blackId: 'test-black-1',
      blackName: 'Kỳ Thủ Đen',
      winner: 'red',
      reason: 'Xin thua',
      movesCount: 0,
      timeControl: 'rapid10',
      revealMode: 'flip',
      matchType: 'ranked',
    });

    await lobby.recordMatchResult({
      matchId: 'm-real-1',
      roomCode: 'REAL01',
      redId: 'p-real-a',
      redName: 'Minh Anh',
      blackId: 'p-real-b',
      blackName: 'Quốc Bảo',
      winner: 'red',
      reason: 'Chiếu bí',
      movesCount: 28,
      timeControl: 'rapid10',
      revealMode: 'flip',
      matchType: 'ranked',
    });

    const lb = ((await (await app.request('/api/leaderboard?mode=co_up', {}, env)).json()) as any).entries;
    expect(lb.map((e: any) => e.name)).toEqual(['Minh Anh', 'Quốc Bảo']);

    const pubMatches = ((await (await app.request('/api/matches?mode=co_up', {}, env)).json()) as any).matches;
    expect(pubMatches).toHaveLength(1);
    expect(pubMatches[0].roomCode).toBe('REAL01');

    // Swiss tournaments expose all 4 consistent time slots (12:00, 19:00, 20:00, 21:00)
    const tours = ((await (await app.request('/api/tournaments', {}, env)).json()) as any).tournaments;
    expect(tours).toHaveLength(4);
    expect(tours.map((t: any) => t.format).sort()).toEqual([
      'Swiss · 12:00',
      'Swiss · 19:00',
      'Swiss · 20:00',
      'Swiss · 21:00',
    ]);
  });

  it('supports full cloud backup and recovery-code + email PIN reset with code rotation', async () => {
    const { env } = await makeEnv();

    // 1) Register new account with email -> receives one-time recoveryCode
    const regRes = await app.request(
      '/api/auth/login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'nguyenvana',
          pin: '1234',
          email: 'vana@example.com',
          name: 'Nguyễn Văn A',
        }),
      },
      env,
    );
    expect(regRes.status).toBe(200);
    const reg = (await regRes.json()) as any;
    expect(reg.created).toBe(true);
    expect(reg.recoveryCode).toMatch(/^COUP-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    expect(reg.wallet.recoveryEmail).toBe('vana@example.com');
    expect(reg.wallet.hasRecoveryCode).toBe(true);

    const auth = { 'Content-Type': 'application/json', Authorization: `Bearer ${reg.sessionToken}` };

    // 2) Activate Pro plan & save cloud backup (puzzles + streaks + personal matches)
    await app.request(
      '/api/wallet/activate-plan',
      {
        method: 'POST',
        headers: auth,
        body: JSON.stringify({ playerId: reg.profile.id, plan: 'pro-yearly' }),
      },
      env,
    );

    const saveRes = await app.request(
      '/api/cloud/backup',
      {
        method: 'POST',
        headers: auth,
        body: JSON.stringify({
          playerId: reg.profile.id,
          backup: {
            version: 1,
            updatedAt: Date.now(),
            solvedPuzzles: [CO_UP_PUZZLES[0].id, CO_UP_PUZZLES[1].id, 'stale-id'],
            stats: {
              currentWinStreak: 3,
              bestWinStreak: 5,
              botGames: 8,
              botWins: 6,
              highestBotBeaten: 'hard',
            },
            localMatches: [
              {
                id: 'lm-1',
                gameMode: 'co_up',
                opponentLabel: 'Bot Cấp 3 · Trung cấp',
                playerSide: 'red',
                winner: 'red',
                reason: 'Chiếu bí',
                movesCount: 22,
                playedAt: Date.now(),
              },
            ],
          },
        }),
      },
      env,
    );
    expect(saveRes.status).toBe(200);
    const saved = (await saveRes.json()) as any;
    expect(saved.cloudBackup.solvedPuzzles).toEqual([CO_UP_PUZZLES[0].id, CO_UP_PUZZLES[1].id]);
    expect(saved.cloudBackup.stats.bestWinStreak).toBe(5);
    expect(saved.wallet.cloudBackupAt).toBeGreaterThan(0);

    // Unauthenticated cloud backup read must fail with 401
    const unauthRead = await app.request(`/api/cloud/backup/${reg.profile.id}`, {}, env);
    expect(unauthRead.status).toBe(401);

    // 3) Wrong recovery code or wrong email fails
    const badCode = await app.request(
      '/api/auth/recover',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'nguyenvana',
          email: 'vana@example.com',
          recoveryCode: 'COUP-AAAA-BBBB-CCCC',
          newPin: '9876',
        }),
      },
      env,
    );
    expect(badCode.status).toBe(400);

    const badEmail = await app.request(
      '/api/auth/recover',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'nguyenvana',
          email: 'wrong@example.com',
          recoveryCode: reg.recoveryCode,
          newPin: '9876',
        }),
      },
      env,
    );
    expect(badEmail.status).toBe(400);

    // 4) Valid recovery resets PIN, rotates recoveryCode, and restores full cloud data + Pro plan
    const recRes = await app.request(
      '/api/auth/recover',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'nguyenvana',
          email: 'VANA@example.com',
          recoveryCode: reg.recoveryCode,
          newPin: '9876',
        }),
      },
      env,
    );
    expect(recRes.status).toBe(200);
    const rec = (await recRes.json()) as any;
    expect(rec.wallet.proPlan).toBe('yearly');
    expect(rec.wallet.owned).toContain('gold-dragon');
    expect(rec.cloudBackup.solvedPuzzles).toEqual([CO_UP_PUZZLES[0].id, CO_UP_PUZZLES[1].id]);
    expect(rec.cloudBackup.stats.highestBotBeaten).toBe('hard');
    expect(rec.nextRecoveryCode).not.toBe(reg.recoveryCode);

    // 5) Replaying the old recovery code is blocked
    const replayCode = await app.request(
      '/api/auth/recover',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'nguyenvana',
          email: 'vana@example.com',
          recoveryCode: reg.recoveryCode,
          newPin: '5555',
        }),
      },
      env,
    );
    expect(replayCode.status).toBe(400);

    // 6) Old PIN fails, new PIN works
    const oldPinLogin = await app.request(
      '/api/auth/login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'nguyenvana', pin: '1234' }),
      },
      env,
    );
    expect(oldPinLogin.status).toBe(401);

    const newPinLogin = await app.request(
      '/api/auth/login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'nguyenvana', pin: '9876' }),
      },
      env,
    );
    expect(newPinLogin.status).toBe(200);
    const loggedIn = (await newPinLogin.json()) as any;
    expect(loggedIn.cloudBackup.localMatches).toHaveLength(1);
  });

  it('filters synthetic rooms, synthetic Swiss entries, 1-2 move public spam, separates pro_plan from permanent ad_free, and throttles auth brute force', async () => {
    const { store, lobby, env } = await makeEnv();

    // 1) Synthetic rooms & real rooms in Sảnh
    await lobby.upsertRoom({
      code: 'SYN001',
      hostName: 'Kỳ Thủ Đỏ',
      hostElo: 1200,
      gameMode: 'co_up',
      matchType: 'casual',
      timeControl: 'rapid10',
      revealMode: 'flip',
      isPublic: true,
      status: 'waiting',
      playersCount: 1,
      spectatorsCount: 0,
    });
    await lobby.upsertRoom({
      code: 'REAL99',
      hostName: 'Hữu Phước',
      hostElo: 1350,
      gameMode: 'co_up',
      matchType: 'casual',
      timeControl: 'rapid10',
      revealMode: 'flip',
      isPublic: true,
      status: 'waiting',
      playersCount: 1,
      spectatorsCount: 0,
    });

    const roomsRes = (await (await app.request('/api/rooms', {}, env)).json()) as any;
    expect(roomsRes.rooms.map((r: any) => r.code)).toEqual(['REAL99']);

    // 2) Synthetic Swiss tournament entries filtered out of count & standings
    await lobby.joinTournament('swiss-1200', { id: 'e2e-bot-1', name: 'Kỳ Thủ Đỏ', elo: 1200 });
    await lobby.joinTournament('swiss-1200', { id: 'p-real-tour', name: 'Hữu Phước', elo: 1350 });
    const toursRes = (await (await app.request('/api/tournaments', {}, env)).json()) as any;
    const t1200 = toursRes.tournaments.find((t: any) => t.id === 'swiss-1200');
    expect(t1200.participantsCount).toBe(1);
    expect(t1200.standings.map((s: any) => s.playerName)).toEqual(['Hữu Phước']);

    // 3) 2-move instant-abort excluded from public community matches, but preserved for personal history
    await lobby.recordMatchResult({
      matchId: 'm-abort-2',
      roomCode: 'ABR002',
      redId: 'p-real-tour',
      redName: 'Hữu Phước',
      blackId: 'p-real-opp',
      blackName: 'Lan Anh',
      winner: 'red',
      reason: 'Đối thủ rời bàn',
      movesCount: 2,
      timeControl: 'rapid10',
      revealMode: 'flip',
      matchType: 'casual',
    });
    const publicFeed = (await (await app.request('/api/matches?mode=co_up', {}, env)).json()) as any;
    expect(publicFeed.matches).toHaveLength(0);
    const mineFeed = (await (
      await app.request('/api/matches?mode=co_up&playerId=p-real-tour', {}, env)
    ).json()) as any;
    expect(mineFeed.matches).toHaveLength(1);
    expect(mineFeed.matches[0].roomCode).toBe('ABR002');

    // 4) Guest without cloud account cannot activate Pro/Ad-free; registered account can.
    const guest = await createAuthedPlayer(env, 'p-guest-no-acct', 'Khách Chưa Sao Lưu');
    const guestProRes = await app.request(
      '/api/wallet/activate-plan',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${guest.sessionToken}` },
        body: JSON.stringify({ playerId: guest.profile.id, plan: 'pro-monthly' }),
      },
      env,
    );
    expect(guestProRes.status).toBe(400);

    // Pro monthly does NOT permanently flip ad_free column; auth brute-force persists across DO restart
    const regRes = await app.request(
      '/api/auth/login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'throttleuser', pin: '4321', name: 'Throttle Test' }),
      },
      env,
    );
    const reg = (await regRes.json()) as any;
    const auth = { 'Content-Type': 'application/json', Authorization: `Bearer ${reg.sessionToken}` };
    const proRes = (await (
      await app.request(
        '/api/wallet/activate-plan',
        {
          method: 'POST',
          headers: auth,
          body: JSON.stringify({ playerId: reg.profile.id, plan: 'pro-monthly' }),
        },
        env,
      )
    ).json()) as any;
    expect(proRes.wallet.proPlan).toBe('monthly');
    expect(proRes.wallet.adFree).toBe(true);

    // 5 consecutive wrong PIN attempts trigger HTTP 429 on the 6th attempt
    for (let i = 0; i < 5; i++) {
      const fail = await app.request(
        '/api/auth/login',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: 'throttleuser', pin: '0000' }),
        },
        env,
      );
      expect(fail.status).toBe(401);
    }

    // Simulate Durable Object eviction & cold restart with same SQLite storage
    const restartedLobby = new LobbyDO(store.ctx, {} as any);
    await store.ready();
    const restartedEnv = {
      ...env,
      LOBBY: { getByName: () => restartedLobby },
    };

    const throttled = await app.request(
      '/api/auth/login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'throttleuser', pin: '4321' }),
      },
      restartedEnv,
    );
    expect(throttled.status).toBe(429);

    // Also verify recovery brute-force persists across DO restart
    for (let i = 0; i < 5; i++) {
      const badRec = await app.request(
        '/api/auth/recover',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username: 'throttleuser',
            recoveryCode: 'COUP-XXXX-YYYY-ZZZZ',
            newPin: '8765',
          }),
        },
        restartedEnv,
      );
      expect(badRec.status).toBe(400);
    }
    const restartedLobby2 = new LobbyDO(store.ctx, {} as any);
    await store.ready();
    const restartedEnv2 = {
      ...env,
      LOBBY: { getByName: () => restartedLobby2 },
    };
    const recThrottled = await app.request(
      '/api/auth/recover',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'throttleuser',
          recoveryCode: reg.recoveryCode,
          newPin: '8765',
        }),
      },
      restartedEnv2,
    );
    expect(recThrottled.status).toBe(429);

    // Valid recovery on a fresh user clears login throttle and restores access
    const reg2Res = await app.request(
      '/api/auth/login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'throttleuser2', pin: '4321', name: 'Throttle Test 2' }),
      },
      restartedEnv2,
    );
    const reg2 = (await reg2Res.json()) as any;
    for (let i = 0; i < 5; i++) {
      const fail = await app.request(
        '/api/auth/login',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: 'throttleuser2', pin: '0000' }),
        },
        restartedEnv2,
      );
      expect(fail.status).toBe(401);
    }
    const recOk = await app.request(
      '/api/auth/recover',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'throttleuser2',
          recoveryCode: reg2.recoveryCode,
          newPin: '8765',
        }),
      },
      restartedEnv2,
    );
    expect(recOk.status).toBe(200);

    // Unauthenticated /api/auth/change-pin must return 401 uniformly (no username enumeration)
    const cpUnauthExisting = await app.request(
      '/api/auth/change-pin',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'throttleuser2', oldPin: '8765', newPin: '9999' }),
      },
      restartedEnv2,
    );
    const cpUnauthMissing = await app.request(
      '/api/auth/change-pin',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'no_such_user_xyz', oldPin: '8765', newPin: '9999' }),
      },
      restartedEnv2,
    );
    expect(cpUnauthExisting.status).toBe(401);
    expect(cpUnauthMissing.status).toBe(401);

    // Cross-account /api/auth/change-pin must return 403
    const cpWrongOwner = await app.request(
      '/api/auth/change-pin',
      {
        method: 'POST',
        headers: auth,
        body: JSON.stringify({ username: 'throttleuser2', oldPin: '8765', newPin: '9999' }),
      },
      restartedEnv2,
    );
    expect(cpWrongOwner.status).toBe(403);

    // Stale partial failure window (>15 min) resets cleanly instead of locking on 1 new typo
    const reg3 = (await (
      await app.request(
        '/api/auth/login',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: 'windowuser', pin: '1111', email: 'win@example.com' }),
        },
        restartedEnv2,
      )
    ).json()) as any;
    store.ctx.storage.sql.exec(
      `INSERT OR REPLACE INTO auth_rate_limits (key, fail_count, locked_until, updated_at) VALUES (?, 4, 0, ?)`,
      'login:windowuser',
      Date.now() - 20 * 60_000,
    );
    // 1 wrong PIN after stale window -> should NOT lock (fail_count resets to 1)
    const oneFail = await app.request(
      '/api/auth/login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'windowuser', pin: '0000' }),
      },
      restartedEnv2,
    );
    expect(oneFail.status).toBe(401);
    const validAfterReset = await app.request(
      '/api/auth/login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'windowuser', pin: '1111' }),
      },
      restartedEnv2,
    );
    expect(validAfterReset.status).toBe(200);

    // Malformed email in /api/auth/recover still counts toward brute-force throttling
    for (let i = 0; i < 5; i++) {
      const badFmt = await app.request(
        '/api/auth/recover',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username: 'windowuser',
            email: 'not-an-email',
            recoveryCode: reg3.recoveryCode,
            newPin: '2222',
          }),
        },
        restartedEnv2,
      );
      expect(badFmt.status).toBe(400);
    }
    const lockedAfterMalformed = await app.request(
      '/api/auth/recover',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'windowuser',
          email: 'win@example.com',
          recoveryCode: reg3.recoveryCode,
          newPin: '2222',
        }),
      },
      restartedEnv2,
    );
    expect(lockedAfterMalformed.status).toBe(429);
  });
});

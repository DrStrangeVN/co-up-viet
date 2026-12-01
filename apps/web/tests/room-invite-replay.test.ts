import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  analyzeGamePublic,
  applyMove,
  buildPublicReplaySnapshots,
  createInitialGameState,
  type MatchReplayPayload,
} from '@co-up/game-core';
import { buildRoomInvite, inviteServerUrl, readRoomInvite } from '../src/net/roomInvite.js';
import { getOrCreateSeatToken } from '../src/net/seatSession.js';
import { apiClient, clearSessionToken, getSessionToken, setSessionToken } from '../src/net/apiClient.js';
import { replayPlies } from '../src/components/ReplayBar.js';

describe('Room invitations', () => {
  it('reads and normalizes invitations without automatically selecting a seat', () => {
    expect(readRoomInvite('https://example.com/?room=abC123')).toBe('ABC123');
    expect(readRoomInvite('https://example.com/?other=ABC123')).toBeNull();
  });
  it('ignores invalid codes and URLs', () => {
    for (const href of ['invalid', 'https://example.com/?room=%3Cscript%3E', 'https://example.com/?room=A', 'https://example.com/?room=12345678901']) {
      expect(readRoomInvite(href)).toBeNull();
    }
  });
  it('shares an HTTP link for the configured server and removes unrelated query/hash data', () => {
    expect(buildRoomInvite('https://example.com/settings?token=private#profile', ' abc123 ')).toBe('https://example.com/?room=ABC123');
    expect(() => buildRoomInvite('file:///index.html', 'ABC123')).toThrow();
    expect(() => buildRoomInvite('https://example.com', '<script>')).toThrow();
  });
});

describe('Replay availability', () => {
  it('includes every local ply', () => expect(replayPlies(3)).toEqual([0, 1, 2, 3]));
  it('does not offer missing snapshots after a late join or reconnect', () => {
    expect(replayPlies(12, [8, 9, 12])).toEqual([8, 9, 12]);
    expect(replayPlies(12, [])).toEqual([12]);
  });
  it('drops old rematch plies and invalid or duplicate snapshot keys', () => {
    expect(replayPlies(2, [0, 1, 2, 2, 3, 9, -1, 0.5, NaN])).toEqual([0, 1, 2]);
  });
});


describe('Seat reconnect capabilities', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('persists a secret before joining and keeps it separate for each room, server, and player', () => {
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (key: string) => storage.get(key), setItem: (key: string, value: string) => storage.set(key, value) });
    const token = getOrCreateSeatToken('https://one.test', 'ABC123', 'red');
    expect(token).toHaveLength(64);
    expect(storage.size).toBe(1);
    expect(getOrCreateSeatToken('https://one.test', 'ABC123', 'red')).toBe(token);
    expect(getOrCreateSeatToken('https://two.test', 'ABC123', 'red')).not.toBe(token);
    expect(getOrCreateSeatToken('https://one.test', 'DEF456', 'red')).not.toBe(token);
    expect(getOrCreateSeatToken('https://one.test', 'ABC123', 'black')).not.toBe(token);
  });
});


describe('Invite server selection', () => {
  it('uses the inviting web server even with a different server saved locally', () => {
    expect(inviteServerUrl('https://invite.example/?room=ABC123', 'https://saved.example')).toBe('https://invite.example');
    expect(inviteServerUrl('https://invite.example/', 'https://saved.example')).toBe('https://saved.example');
    expect(inviteServerUrl('coup://app/?room=ABC123', 'https://saved.example')).toBe('https://saved.example');
  });
});

describe('v2.6.0 Session tokens & replay analysis integration', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('persists per-player sessionToken and attaches Bearer header on wallet mutations', async () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
    });

    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const headers = (init?.headers ?? {}) as Record<string, string>;
      return new Response(
        JSON.stringify({
          wallet: { coins: 600, gems: 15, owned: [], equipped: {} },
          coinsAdded: 100,
          gemsAdded: 0,
          seenAuth: headers.Authorization ?? null,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    setSessionToken('p-test-1', 'tok-abc-123');
    expect(getSessionToken('p-test-1')).toBe('tok-abc-123');

    const res = (await apiClient.claimCheckin('https://example.test', 'p-test-1')) as any;
    expect(res.seenAuth).toBe('Bearer tok-abc-123');

    clearSessionToken('p-test-1');
    expect(getSessionToken('p-test-1')).toBeNull();
  });

  it('reconstructs public server replay snapshots and computes analysis without leaking hidden pieces', () => {
    const s0 = createInitialGameState('capturer', undefined, 'red', 'co_up');
    const s1 = applyMove(s0, 9, 1, 7, 2);
    expect(s1.ok).toBe(true);
    if (!s1.ok) return;

    const replay: MatchReplayPayload = {
      version: 1,
      matchId: 'web-replay-check',
      gameMode: 'co_up',
      revealMode: 'capturer',
      initialTurn: 'red',
      initialPieces: s0.pieces.map((p) => ({
        id: p.id,
        side: p.side,
        row: p.row,
        col: p.col,
        posType: p.posType,
        faceDown: p.faceDown,
        type: p.faceDown ? null : p.type,
      })),
      moves: [
        {
          ply: 1,
          side: 'red',
          fromR: 9,
          fromC: 1,
          toR: 7,
          toC: 2,
          wasDown: true,
          revealedType: s1.state.log[0].revealedType,
          capturedId: null,
          capturedWasDown: false,
          capturedType: null,
          notation: s1.state.log[0].text,
        },
      ],
      finalPieces: s1.state.pieces.map((p) => ({ id: p.id, type: p.type! })),
      winner: 'red',
      winReason: 'Đen xin thua — Đỏ thắng.',
    };

    const snaps = buildPublicReplaySnapshots(replay);
    expect(snaps[0].pieces.every((p) => !p.faceDown || p.type === null)).toBe(true);
    const report = analyzeGamePublic(snaps, 'red');
    expect(report.totalPlies).toBe(1);
    expect(report.plies[0].wasFlip).toBe(true);
  });
});

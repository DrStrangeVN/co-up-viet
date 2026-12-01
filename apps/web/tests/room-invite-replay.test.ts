import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildRoomInvite, inviteServerUrl, readRoomInvite } from '../src/net/roomInvite.js';
import { getOrCreateSeatToken } from '../src/net/seatSession.js';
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

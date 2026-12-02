import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { apiClient, getSessionToken, setSessionToken } from '../src/net/apiClient.js';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

function listTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listTsFiles(full));
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

describe('v2.7.0 Web Client API & UI Hygiene Verification', () => {
  it('sends puzzleId/hintLevel/isBot on rewardGame and persists rotated token on authRecover', async () => {
    const prevStorage = globalThis.localStorage;
    const prevFetch = globalThis.fetch;
    globalThis.localStorage = createMemoryStorage();
    try {
      setSessionToken('p-web-1', 'tok-initial');
      const seen: Array<{ url: string; auth?: string; body?: any }> = [];

      globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const headers = (init?.headers ?? {}) as Record<string, string>;
        const body = init?.body ? JSON.parse(String(init.body)) : undefined;
        seen.push({ url, auth: headers.Authorization, body });

        if (url.endsWith('/api/wallet/reward-game')) {
          return new Response(
            JSON.stringify({ wallet: { playerId: 'p-web-1', coins: 532 }, coinsAdded: 32, gemsAdded: 0, alreadySolved: false }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        if (url.endsWith('/api/auth/recover')) {
          return new Response(
            JSON.stringify({
              profile: { id: 'p-web-1', name: 'A' },
              wallet: { playerId: 'p-web-1', coins: 532 },
              accountName: 'tester',
              sessionToken: 'tok-recovered-999',
              nextRecoveryCode: 'COUP-1111-2222-3333',
              cloudBackup: null,
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        if (url.endsWith('/api/cloud/backup')) {
          return new Response(
            JSON.stringify({ wallet: { playerId: 'p-web-1' }, cloudBackup: body.backup, cloudBackupAt: 12345 }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(JSON.stringify({}), { status: 200 });
      }) as typeof fetch;

      const rewardRes = await apiClient.rewardGame('https://example.test', 'p-web-1', 'puzzle', 0, {
        puzzleId: 'puzzle-01-si-chien-pha-cung',
        hintLevel: 1,
      });
      expect(rewardRes.coinsAdded).toBe(32);
      expect(seen[0].auth).toBe('Bearer tok-initial');
      expect(seen[0].body.puzzleId).toBe('puzzle-01-si-chien-pha-cung');
      expect(seen[0].body.hintLevel).toBe(1);

      await apiClient.authRecover('https://example.test', {
        username: 'tester',
        recoveryCode: 'COUP-AAAA-BBBB-CCCC',
        newPin: '5678',
      });
      expect(getSessionToken('p-web-1')).toBe('tok-recovered-999');

      await apiClient.saveCloudBackup('https://example.test', 'p-web-1', {
        version: 1,
        updatedAt: Date.now(),
        solvedPuzzles: ['puzzle-01-si-chien-pha-cung'],
      });
      expect(seen[2].auth).toBe('Bearer tok-recovered-999');
    } finally {
      globalThis.localStorage = prevStorage;
      globalThis.fetch = prevFetch;
    }
  });

  it('contains zero forbidden legacy strings, typos, or internal PRD copy across apps/web/src', () => {
    const srcDir = path.resolve(import.meta.dirname, '..', 'src');
    const files = listTsFiles(srcDir);
    expect(files.length).toBeGreaterThan(10);

    for (const file of files) {
      const text = fs.readFileSync(file, 'utf8');
      expect(text.toLowerCase(), `${file} must not contain kỳ vương`).not.toContain('kỳ vương');
      expect(text.toLowerCase(), `${file} must not contain ky-vuong`).not.toContain('ky-vuong');
      expect(text, `${file} must not expose internal PRD label`).not.toContain('PRD');
      expect(text, `${file} must not have typo đàu`).not.toContain('đàu tiên');
      expect(text, `${file} must not have missing space Chuỗi1`).not.toContain('Chuỗi1');
    }
  });
});

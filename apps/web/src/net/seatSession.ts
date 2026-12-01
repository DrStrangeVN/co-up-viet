const tokens = new Map<string, string>();
const key = (serverUrl: string, code: string, playerId: string) => `coup_seat_v1:${serverUrl}:${code}:${playerId}`;

export function loadSeatToken(serverUrl: string, code: string, playerId: string): string | undefined {
  const storageKey = key(serverUrl, code, playerId);
  try { return localStorage.getItem(storageKey) ?? tokens.get(storageKey); }
  catch { return tokens.get(storageKey); }
}

export function saveSeatToken(serverUrl: string, code: string, playerId: string, token: string): void {
  const storageKey = key(serverUrl, code, playerId);
  tokens.set(storageKey, token);
  try { localStorage.setItem(storageKey, token); }
  catch { /* In-memory reconnect remains available if storage is restricted. */ }
}

export function getOrCreateSeatToken(serverUrl: string, code: string, playerId: string): string {
  const existing = loadSeatToken(serverUrl, code, playerId);
  if (existing) return existing;
  const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, '0')).join('');
  saveSeatToken(serverUrl, code, playerId, token);
  return token;
}

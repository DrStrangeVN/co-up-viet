export function readRoomInvite(href: string): string | null {
  try {
    const code = new URL(href).searchParams.get('room')?.trim().toUpperCase();
    return code && /^[A-Z0-9]{4,10}$/.test(code) ? code : null;
  } catch {
    return null;
  }
}

export function buildRoomInvite(serverUrl: string, code: string): string {
  const cleanCode = code.trim().toUpperCase();
  if (!/^[A-Z0-9]{4,10}$/.test(cleanCode)) throw new Error('Mã phòng không hợp lệ.');
  const url = new URL('/', serverUrl);
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Địa chỉ máy chủ không hợp lệ.');
  url.searchParams.set('room', cleanCode);
  return url.href;
}

export function inviteServerUrl(href: string, fallback: string): string {
  if (!readRoomInvite(href)) return fallback;
  const url = new URL(href);
  return ['http:', 'https:'].includes(url.protocol) && url.hostname !== 'appassets.androidplatform.net'
    ? url.origin : fallback;
}

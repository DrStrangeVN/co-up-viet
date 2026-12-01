const STORAGE_SERVER_KEY = 'coup_server_url_v1';
export const DEFAULT_CLOUDFLARE_URL = 'https://co-up-viet.diligent-salmonberry.workers.dev';
export function getDefaultServerUrl() {
    if (typeof window === 'undefined')
        return DEFAULT_CLOUDFLARE_URL;
    const saved = localStorage.getItem(STORAGE_SERVER_KEY);
    if (saved && /^https?:\/\//i.test(saved))
        return saved.replace(/\/+$/, '');
    const { protocol, hostname, origin } = window.location;
    // Native WebView schemes default to the live Cloudflare Workers backend
    if (protocol === 'coup:' ||
        hostname === 'appassets.androidplatform.net' ||
        protocol === 'file:') {
        return DEFAULT_CLOUDFLARE_URL;
    }
    return origin;
}
export function setSavedServerUrl(url) {
    const clean = url.trim().replace(/\/+$/, '');
    if (typeof localStorage !== 'undefined') {
        if (clean)
            localStorage.setItem(STORAGE_SERVER_KEY, clean);
        else
            localStorage.removeItem(STORAGE_SERVER_KEY);
    }
    return getDefaultServerUrl();
}
export function toWsUrl(httpBase, wsPath) {
    const clean = httpBase.replace(/\/+$/, '');
    const wsBase = clean.replace(/^http/i, 'ws');
    return `${wsBase}${wsPath}`;
}
async function req(baseUrl, path, init) {
    const res = await fetch(`${baseUrl}${path}`, {
        ...init,
        headers: {
            'Content-Type': 'application/json',
            ...(init?.headers || {}),
        },
    });
    const data = (await res.json());
    if (!res.ok) {
        throw new Error(data.error || `Lỗi máy chủ (${res.status})`);
    }
    return data;
}
export const apiClient = {
    health(baseUrl) {
        return req(baseUrl, '/api/health');
    },
    upsertProfile(baseUrl, input) {
        return req(baseUrl, '/api/profile', {
            method: 'POST',
            body: JSON.stringify(input),
        });
    },
    getLeaderboard(baseUrl) {
        return req(baseUrl, '/api/leaderboard');
    },
    getMatches(baseUrl) {
        return req(baseUrl, '/api/matches');
    },
    listRooms(baseUrl) {
        return req(baseUrl, '/api/rooms');
    },
    createRoom(baseUrl, input) {
        return req(baseUrl, '/api/rooms', {
            method: 'POST',
            body: JSON.stringify(input),
        });
    },
    matchmake(baseUrl, input) {
        return req(baseUrl, '/api/matchmake', {
            method: 'POST',
            body: JSON.stringify(input),
        });
    },
};

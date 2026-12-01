import { useCallback, useEffect, useRef, useState } from 'react';
import type { PublicRoomSummary } from '@co-up/game-core';
import { apiClient, toWsUrl } from '../net/apiClient.js';

export function useLobbyRooms(serverUrl: string, enabled: boolean) {
  const [rooms, setRooms] = useState<PublicRoomSummary[]>([]);
  const refreshRef = useRef<() => void>(() => {});
  const refresh = useCallback(() => refreshRef.current(), []);
  useEffect(() => {
    if (!enabled) return;
    let disposed = false;
    let socket: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let version = 0;
    let attempts = 0;
    const reload = async () => {
      const requestVersion = ++version;
      try {
        const result = await apiClient.listRooms(serverUrl);
        if (!disposed && requestVersion === version) setRooms(result.rooms);
      } catch { /* Keep the last known rooms while offline. */ }
    };
    refreshRef.current = () => { void reload(); };
    const connect = () => {
      if (disposed) return;
      try { socket = new WebSocket(toWsUrl(serverUrl, '/ws/lobby')); }
      catch {
        timer = setTimeout(connect, 10_000);
        return;
      }
      socket.onopen = () => { attempts = 0; void reload(); };
      socket.onmessage = (event) => {
        if (disposed) return;
        try {
          const message = JSON.parse(String(event.data));
          if (message?.type === 'lobby_rooms' && Array.isArray(message.rooms)) {
            version++;
            setRooms(message.rooms);
          }
        } catch { /* Ignore malformed frames. */ }
      };
      socket.onclose = () => {
        if (!disposed) timer = setTimeout(connect, Math.min(15_000, 1000 * 2 ** attempts++));
      };
      socket.onerror = () => socket?.close();
    };
    const onVisible = () => { if (document.visibilityState === 'visible') void reload(); };
    void reload();
    connect();
    const poll = setInterval(() => {
      if (document.visibilityState === 'visible' && socket?.readyState !== WebSocket.OPEN) void reload();
    }, 10_000);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      disposed = true;
      refreshRef.current = () => {};
      clearInterval(poll);
      clearTimeout(timer);
      socket?.close();
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [serverUrl, enabled]);
  return { rooms, refresh };
}

import React, { useEffect, useState } from 'react';
import { GAME_MODE_LABELS, TIME_CONTROLS } from '@co-up/game-core';
import { apiClient } from '../net/apiClient.js';
import { buildRoomInvite } from '../net/roomInvite.js';
import { nativeShare } from '../native/bridge.js';

type RoomSummary = Awaited<ReturnType<typeof apiClient.getRoom>>['room'];

export function RoomInviteCard({ serverUrl, code, onJoin }: {
  serverUrl: string;
  code: string;
  onJoin: (code: string, preferSide?: 'auto' | 'spectator') => void;
}) {
  const [room, setRoom] = useState<RoomSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    setRoom(null);
    setError(null);
    void apiClient.getRoom(serverUrl, code).then(({ room: summary }) => {
      if (!cancelled) setRoom(summary);
    }).catch((err: unknown) => {
      if (!cancelled) setError(err instanceof Error ? err.message : 'Không tải được lời mời.');
    });
    return () => { cancelled = true; };
  }, [serverUrl, code]);
  return (
    <section className="glass-bento card-pad room-invite" aria-label="Lời mời đấu">
      <h3>Lời mời vào phòng #{code}</h3>
      {error ? <p role="alert">{error}</p> : !room ? <p role="status">Đang kiểm tra phòng…</p> : <>
        <p>{GAME_MODE_LABELS[room.gameMode]} · {TIME_CONTROLS[room.timeControl]?.label} · {room.matchType === 'casual' ? 'Không tính Elo' : 'Tính Elo'}</p>
        <p>{room.status === 'waiting' ? `Đang chờ · ${room.playersCount}/2 người` : room.status === 'playing' ? 'Ván đấu đang diễn ra' : 'Ván đấu đã kết thúc'}</p>
        <div className="btn-row">
          {room.status === 'waiting' && room.playersCount < 2 && <button type="button" className="glass-cta" onClick={() => onJoin(code)}>Nhận lời mời</button>}
          <button type="button" className="glass-btn" onClick={() => onJoin(code, 'spectator')}>Xem bàn đấu</button>
        </div>
      </>}
    </section>
  );
}

export function RoomInviteButton({ serverUrl, code }: { serverUrl: string; code: string }) {
  const [shared, setShared] = useState(false);
  const [manualLink, setManualLink] = useState<string | null>(null);
  return <>
    <button type="button" className="glass-btn" onClick={async () => {
      const link = buildRoomInvite(serverUrl, code);
      const success = await nativeShare('Mời đấu Cờ Úp Việt', `Vào phòng #${code}: ${link}`);
      setShared(success);
      if (!success) setManualLink(link);
    }}>Mời bạn</button>
    {shared && <span className="hint-note" role="status">Đã chia sẻ hoặc chép link mời.</span>}
    {manualLink && <input className="glass-input input-box" aria-label="Link mời đấu" value={manualLink} readOnly onFocus={(event) => event.currentTarget.select()} />}
  </>;
}

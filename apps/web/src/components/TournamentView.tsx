import React, { useState } from 'react';
import {
  CO_UP_PUZZLES,
  TIME_CONTROLS,
  sideName,
  type LeaderboardEntry,
  type PlayerProfile,
  type PuzzleDef,
  type Side,
  type TournamentInfo,
} from '@co-up/game-core';
import { AvatarWithFrame, RankBadge } from './RankBadge.js';

interface TournamentViewProps {
  profile: PlayerProfile;
  tournaments: TournamentInfo[];
  leaderboard: LeaderboardEntry[];
  recentMatches: Array<{
    id: string;
    roomCode: string;
    redName: string;
    blackName: string;
    winner: Side | null;
    reason: string;
    movesCount: number;
    playedAt: number;
  }>;
  solvedPuzzles: string[];
  onRefresh: () => void;
  onJoinTournament: (id: string) => void;
  onPlayTournament: (id: string) => void;
  onStartPuzzle: (puz: PuzzleDef) => void;
}

type CompeteSubTab = 'tournaments' | 'leaderboard' | 'puzzles';

export const TournamentView: React.FC<TournamentViewProps> = ({
  profile,
  tournaments,
  leaderboard,
  recentMatches,
  solvedPuzzles,
  onRefresh,
  onJoinTournament,
  onPlayTournament,
  onStartPuzzle,
}) => {
  const [subTab, setSubTab] = useState<CompeteSubTab>('tournaments');
  const [expandedId, setExpandedId] = useState<string | null>(tournaments[0]?.id ?? null);

  const top3 = leaderboard.slice(0, 3);
  const myIndex = leaderboard.findIndex((e) => e.id === profile.id);

  return (
    <div className="page-section">
      <div className="seg-bar">
        <button
          type="button"
          className={`seg-btn${subTab === 'tournaments' ? ' active' : ''}`}
          onClick={() => setSubTab('tournaments')}
        >
          Giải Đấu ({tournaments.length})
        </button>
        <button
          type="button"
          className={`seg-btn${subTab === 'leaderboard' ? ' active' : ''}`}
          onClick={() => setSubTab('leaderboard')}
        >
          Xếp Hạng Elo
        </button>
        <button
          type="button"
          className={`seg-btn${subTab === 'puzzles' ? ' active' : ''}`}
          onClick={() => setSubTab('puzzles')}
        >
          Cờ Thế ({solvedPuzzles.length}/{CO_UP_PUZZLES.length})
        </button>
      </div>

      {subTab === 'tournaments' && (
        <div className="stack-gap">
          <div className="section-head">
            <div>
              <h2>Đấu Trường & Giải Đấu Cờ Úp</h2>
              <p className="hint-note">
                Thắng nhận +2 điểm (chuỗi 2+ thắng nhận +4 điểm) · Thưởng Xu & Ngọc trực tiếp trên Cloudflare.
              </p>
            </div>
            <button type="button" className="btn slim" onClick={onRefresh}>
              Làm mới
            </button>
          </div>

          {tournaments.length === 0 ? (
            <div className="card">
              <p className="hint-note">Đang tải danh sách giải đấu từ máy chủ Cloudflare…</p>
            </div>
          ) : (
            <div className="tour-grid">
              {tournaments.map((t) => {
                const isExpanded = expandedId === t.id;
                return (
                  <article key={t.id} className="card tour-card">
                    <div className="tour-top">
                      <div>
                        <span className="tour-format">{t.format}</span>
                        <h3>{t.name}</h3>
                        <p className="hint-note">{t.subtitle}</p>
                      </div>
                      <div className="prize-box">
                        <span className="currency-chip coin">🪙 {t.prizeCoins}</span>
                        <span className="currency-chip gem">💎 {t.prizeGems}</span>
                      </div>
                    </div>

                    <div className="tour-meta">
                      <span>⏱ {TIME_CONTROLS[t.timeControl]?.label}</span>
                      <span>👥 {t.participantsCount} kỳ thủ</span>
                      <span>
                        {t.revealMode === 'capturer' ? '🕵️ Ẩn quân giải đấu' : '🔓 Lật quân ăn'}
                      </span>
                    </div>

                    <div className="btn-row">
                      {!t.joined ? (
                        <button
                          type="button"
                          className="btn primary"
                          onClick={() => onJoinTournament(t.id)}
                        >
                          Đăng ký tham gia
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn primary"
                          onClick={() => onPlayTournament(t.id)}
                        >
                          Đấu trận giải ngay
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn"
                        onClick={() => setExpandedId(isExpanded ? null : t.id)}
                      >
                        {isExpanded ? 'Thu gọn BXH' : `Xem BXH (${t.standings.length})`}
                      </button>
                    </div>

                    {isExpanded && (
                      <div className="tour-standings">
                        {t.standings.length === 0 ? (
                          <p className="hint-note">Chưa có trận nào được ghi nhận — hãy là người đầu tiên!</p>
                        ) : (
                          <table className="table">
                            <thead>
                              <tr>
                                <th>#</th>
                                <th>Kỳ thủ</th>
                                <th>Điểm</th>
                                <th>T/H/B</th>
                              </tr>
                            </thead>
                            <tbody>
                              {t.standings.map((s, idx) => (
                                <tr key={s.playerId}>
                                  <td>{idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : idx + 1}</td>
                                  <td>
                                    <strong>{s.playerName}</strong>{' '}
                                    {s.streak >= 2 && <span className="streak-tag">🔥{s.streak}</span>}
                                  </td>
                                  <td>
                                    <b>{s.points}</b>
                                  </td>
                                  <td>
                                    {s.wins}/{s.draws}/{s.losses}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {subTab === 'leaderboard' && (
        <div className="stack-gap">
          {top3.length > 0 && (
            <div className="podium-row">
              {top3.map((entry, idx) => (
                <div key={entry.id} className={`card podium-card rank-${idx + 1}`}>
                  <div className="podium-medal">{idx === 0 ? '🥇' : idx === 1 ? '🥈' : '🥉'}</div>
                  <AvatarWithFrame name={entry.name} color={entry.avatarColor} size={42} />
                  <strong className="podium-name">{entry.name}</strong>
                  <RankBadge elo={entry.elo} />
                  <span className="hint-note">
                    {entry.wins}T · {entry.draws}H · {entry.losses}B
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="grid-2">
            <section className="card">
              <div className="section-head">
                <h3>Bảng Xếp Hạng Toàn Cầu</h3>
                <button type="button" className="btn slim" onClick={onRefresh}>
                  Cập nhật
                </button>
              </div>
              {leaderboard.length === 0 ? (
                <p className="hint-note">Chưa có dữ liệu xếp hạng.</p>
              ) : (
                <table className="table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Kỳ thủ</th>
                      <th>Danh hiệu</th>
                      <th>T/H/B</th>
                    </tr>
                  </thead>
                  <tbody>
                    {leaderboard.map((e, idx) => (
                      <tr key={e.id} className={e.id === profile.id ? 'highlight-row' : ''}>
                        <td>{idx + 1}</td>
                        <td>
                          <strong>{e.name}</strong>
                        </td>
                        <td>
                          <RankBadge elo={e.elo} compact /> <b>{e.elo}</b>
                        </td>
                        <td>
                          {e.wins}/{e.draws}/{e.losses}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {myIndex >= 0 && (
                <div className="pinned-rank">
                  Vị trí của bạn: <b>#{myIndex + 1}</b> · <b>{profile.name}</b> ({profile.elo} Elo)
                </div>
              )}
            </section>

            <section className="card">
              <h3>Trận Online Gần Đây</h3>
              {recentMatches.length === 0 ? (
                <p className="hint-note">Chưa có trận đấu hoàn thành.</p>
              ) : (
                <div className="room-list">
                  {recentMatches.map((m) => (
                    <div key={m.id} className="room-item">
                      <div>
                        <strong>
                          {m.redName} (Đỏ) vs {m.blackName} (Đen)
                        </strong>
                        <div className="hint-note">
                          {m.winner ? `${sideName(m.winner)} thắng` : 'Hòa'} · {m.movesCount} lượt ·{' '}
                          {m.reason}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {subTab === 'puzzles' && (
        <div className="grid-2">
          {CO_UP_PUZZLES.map((puz) => {
            const done = solvedPuzzles.includes(puz.id);
            return (
              <section key={puz.id} className="card">
                <div className="section-head">
                  <h3 style={{ margin: 0 }}>{puz.title}</h3>
                  <span className="badge">{done ? '✅ Đã giải (+80 Xu)' : puz.difficulty}</span>
                </div>
                <p className="hint-note" style={{ margin: '8px 0 12px' }}>
                  {puz.description}
                </p>
                <button type="button" className="btn primary" onClick={() => onStartPuzzle(puz)}>
                  {done ? 'Giải lại thế này' : 'Vào giải (+80 Xu)'}
                </button>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};

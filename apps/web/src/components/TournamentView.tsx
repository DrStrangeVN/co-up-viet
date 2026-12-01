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
import { RankBadge } from './RankBadge.js';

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
  serverStatus: 'unknown' | 'online' | 'offline';
  onRefresh: () => void;
  onJoinTournament: (id: string) => void;
  onPlayTournament: (id: string) => void;
  onStartPuzzle: (puz: PuzzleDef) => void;
}

export const TournamentView: React.FC<TournamentViewProps> = ({
  profile,
  tournaments,
  leaderboard,
  recentMatches,
  solvedPuzzles,
  serverStatus,
  onRefresh,
  onJoinTournament,
  onPlayTournament,
  onStartPuzzle,
}) => {
  const [subTab, setSubTab] = useState<'tournaments' | 'leaderboard' | 'puzzles'>('tournaments');
  const [expandedId, setExpandedId] = useState<string | null>('swiss-1900');

  const top3 = leaderboard.slice(0, 3);
  const myIndex = leaderboard.findIndex((e) => e.id === profile.id);
  const hasRealGames = leaderboard.some((e) => e.wins + e.draws + e.losses > 0);

  return (
    <div className="page-section">
      <div className="seg-bar">
        <button
          type="button"
          className={`seg-btn${subTab === 'tournaments' ? ' active' : ''}`}
          onClick={() => setSubTab('tournaments')}
        >
          Giải Swiss (12:00 · 19:00 · 21:00)
        </button>
        <button
          type="button"
          className={`seg-btn${subTab === 'leaderboard' ? ' active' : ''}`}
          onClick={() => setSubTab('leaderboard')}
        >
          Bảng Xếp Hạng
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
          <div className="glass-bento strip-row">
            <div className="strip-item">
              <span className="dot" style={{ background: 'var(--green)' }} />
              <span>Lịch Swiss hằng ngày: 12:00 Trưa · 19:00 Tối · 21:00 Cao Thủ</span>
            </div>
            <button type="button" className="glass-btn slim" onClick={onRefresh}>
              Làm mới
            </button>
          </div>

          {tournaments.length === 0 ? (
            <div className="glass-bento empty-state">
              <p className="hint-note">
                {serverStatus === 'offline'
                  ? 'Chế độ ngoại tuyến — kết nối Cloudflare trong Hồ sơ để tải lịch giải Swiss.'
                  : 'Chưa có giải đấu đang mở lúc này. Hãy bấm Làm mới sau ít phút.'}
              </p>
            </div>
          ) : (
            <div className="tour-grid">
              {tournaments.map((t) => (
                <article key={t.id} className="glass-bento tour-card">
                  <div className="tour-top">
                    <span className="glass-dot-tag">
                      <span className="dot" style={{ background: 'var(--green)' }} />
                      {t.format}
                    </span>
                    <div className="prize-box">
                      <span className="glass-dot-tag">
                        <span className="dot" style={{ background: 'var(--amber)' }} />
                        {t.prizeCoins} Xu
                      </span>
                      <span className="glass-dot-tag">
                        <span className="dot" style={{ background: 'var(--primary)' }} />
                        {t.prizeGems} Ngọc
                      </span>
                    </div>
                  </div>
                  <h3>{t.name}</h3>
                  <p className="hint-note">{t.subtitle}</p>
                  <div className="tour-meta">
                    <span>{TIME_CONTROLS[t.timeControl]?.label ?? t.timeControl}</span>
                    <span>{t.participantsCount} kỳ thủ đã ghi danh</span>
                  </div>
                  <div className="btn-row">
                    {!t.joined ? (
                      <button
                        type="button"
                        className="glass-cta"
                        onClick={() => onJoinTournament(t.id)}
                      >
                        Ghi danh miễn phí
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="glass-cta"
                        onClick={() => onPlayTournament(t.id)}
                      >
                        Ghép bàn Swiss ngay
                      </button>
                    )}
                    <button
                      type="button"
                      className="glass-btn"
                      onClick={() => setExpandedId(expandedId === t.id ? null : t.id)}
                    >
                      {expandedId === t.id ? 'Ẩn bảng điểm' : 'Bảng điểm'}
                    </button>
                  </div>

                  {expandedId === t.id && (
                    <div className="tour-standings">
                      {t.standings.length === 0 ? (
                        <p className="hint-note">
                          Chưa có trận nào hoàn thành trong khung giờ này.
                        </p>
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
                            {t.standings.slice(0, 8).map((s, idx) => (
                              <tr key={s.playerId}>
                                <td>{idx + 1}</td>
                                <td>
                                  {s.playerName}
                                  {s.streak >= 2 && (
                                    <span className="glass-dot-tag compact" style={{ marginLeft: 6 }}>
                                      <span className="dot" style={{ background: 'var(--amber)' }} />
                                      Chuỗi {s.streak}
                                    </span>
                                  )}
                                </td>
                                <td>
                                  <strong>{s.points}</strong>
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
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === 'leaderboard' && (
        <div className="stack-gap">
          {!hasRealGames && leaderboard.length > 0 && (
            <div className="glass-bento strip-row">
              <div className="strip-item">
                <span className="dot" style={{ background: 'var(--amber)' }} />
                <span>
                  Dữ liệu khởi tạo phòng thử — các kỳ thủ chưa phát sinh trận xếp hạng chính thức.
                </span>
              </div>
            </div>
          )}

          {top3.length > 0 && (
            <div className="bento-kpis">
              {top3.map((entry, idx) => (
                <div key={entry.id} className="glass-bento kpi-card">
                  <div className="kpi-head">
                    <span>Hạng {idx + 1}</span>
                    <RankBadge elo={entry.elo} compact />
                  </div>
                  <strong className="kpi-val">{entry.elo} Elo</strong>
                  <div className="kpi-foot">
                    <span className="dot" style={{ background: entry.avatarColor || 'var(--primary)' }} />
                    <span>
                      {entry.name} · {entry.wins}T/{entry.draws}H/{entry.losses}B
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="bento-main">
            <section className="glass-bento card-pad">
              <div className="section-head">
                <h3>Bảng Xếp Hạng</h3>
                <button type="button" className="glass-btn slim" onClick={onRefresh}>
                  Làm mới
                </button>
              </div>
              {leaderboard.length === 0 ? (
                <p className="hint-note">
                  Chưa có dữ liệu bảng xếp hạng (chế độ ngoại tuyến hoặc máy chủ trống).
                </p>
              ) : (
                <table className="table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Kỳ thủ</th>
                      <th>Quân hàm</th>
                      <th>T/H/B</th>
                    </tr>
                  </thead>
                  <tbody>
                    {leaderboard.map((e, idx) => (
                      <tr key={e.id} className={e.id === profile.id ? 'highlight-row' : ''}>
                        <td>{idx + 1}</td>
                        <td>{e.name}</td>
                        <td>
                          <RankBadge elo={e.elo} />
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
                  <span>Hạng hiện tại của bạn: #{myIndex + 1}</span>
                  <strong>{leaderboard[myIndex].elo} Elo</strong>
                </div>
              )}
            </section>

            <section className="glass-bento card-pad">
              <div className="section-head">
                <h3>Lịch Sử Trận Online</h3>
              </div>
              {recentMatches.length === 0 ? (
                <p className="hint-note">Chưa có trận đấu online nào được ghi nhận.</p>
              ) : (
                <div className="room-list">
                  {recentMatches.map((m) => (
                    <div key={m.id} className="room-item">
                      <div>
                        <strong>#{m.roomCode}</strong> · {m.redName} vs {m.blackName}
                        <div className="hint-note">
                          {m.winner ? `${sideName(m.winner)} thắng` : 'Hòa'} · {m.movesCount} nước
                        </div>
                      </div>
                      <span className="glass-dot-tag">
                        <span
                          className="dot"
                          style={{
                            background: m.winner ? 'var(--green)' : 'var(--muted)',
                          }}
                        />
                        {m.winner ? 'Hoàn thành' : 'Hòa'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {subTab === 'puzzles' && (
        <div className="stack-gap">
          <div className="glass-bento strip-row">
            <div className="strip-item">
              <span className="dot" style={{ background: 'var(--primary)' }} />
              <span>
                Đã giải {solvedPuzzles.length}/{CO_UP_PUZZLES.length} thế cờ chuẩn Cờ Úp (+80 Xu mỗi thế mới)
              </span>
            </div>
          </div>

          <div className="grid-2">
            {CO_UP_PUZZLES.map((puz) => {
              const done = solvedPuzzles.includes(puz.id);
              return (
                <section key={puz.id} className="glass-bento card-pad">
                  <div className="section-head">
                    <h3>{puz.title}</h3>
                    <span className="glass-dot-tag">
                      <span
                        className="dot"
                        style={{ background: done ? 'var(--green)' : 'var(--amber)' }}
                      />
                      {done ? 'Đã giải (+80 Xu)' : puz.difficulty}
                    </span>
                  </div>
                  <p className="hint-note" style={{ margin: '8px 0 12px' }}>
                    {puz.description}
                  </p>
                  <button
                    type="button"
                    className="glass-cta"
                    onClick={() => onStartPuzzle(puz)}
                  >
                    Vào giải thế cờ
                  </button>
                </section>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

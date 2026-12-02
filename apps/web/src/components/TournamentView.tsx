import React, { useMemo, useState } from 'react';
import {
  CO_UP_PUZZLES,
  GAME_MODE_LABELS,
  PUZZLE_CATEGORIES,
  PUZZLE_DIFFICULTIES,
  TIME_CONTROLS,
  normalizeSolvedPuzzles,
  sideName,
  type GameMode,
  type LeaderboardEntry,
  type PersonalMatchRecord,
  type PlayerProfile,
  type PuzzleCategory,
  type PuzzleDef,
  type PuzzleDifficulty,
  type RevealMode,
  type Side,
  type TournamentInfo,
} from '@co-up/game-core';
import { RankBadge } from './RankBadge.js';

export type LocalMatchRecord = PersonalMatchRecord;

interface TournamentViewProps {
  profile: PlayerProfile;
  tournaments: TournamentInfo[];
  leaderboard: LeaderboardEntry[];
  leaderboardMode: GameMode;
  recentMatches: Array<{
    id: string;
    roomCode: string;
    gameMode?: GameMode;
    matchType?: string;
    redName: string;
    blackName: string;
    winner: Side | null;
    reason: string;
    movesCount: number;
    playedAt: number;
    hasReplay?: boolean;
  }>;
  matchesScope?: 'all' | 'mine';
  matchesHasMore?: boolean;
  loadingMoreMatches?: boolean;
  localMatches?: LocalMatchRecord[];
  solvedPuzzles: string[];
  serverStatus: 'unknown' | 'online' | 'offline';
  onChangeLeaderboardMode: (mode: GameMode) => void;
  onChangeMatchesScope?: (scope: 'all' | 'mine') => void;
  onLoadMoreMatches?: () => void;
  onOpenMatchReplay?: (matchId: string) => void;
  onOpenLocalReplay?: (record: LocalMatchRecord) => void;
  onRefresh: () => void;
  onJoinTournament: (id: string) => void;
  onPlayTournament: (id: string) => void;
  onPracticeTournamentBot?: (gameMode: GameMode, revealMode: RevealMode) => void;
  onStartPuzzle: (puz: PuzzleDef) => void;
}

function formatRelativeTime(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Vừa xong';
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min} phút trước`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `${hrs} giờ trước`;
  return `${Math.floor(hrs / 24)} ngày trước`;
}

function matchTypeLabel(raw?: string): string {
  if (raw === 'ranked') return 'Ranked';
  if (raw === 'swiss' || raw === 'tournament') return 'Giải Swiss';
  return 'Tùy chọn';
}

export const TournamentView: React.FC<TournamentViewProps> = ({
  profile,
  tournaments,
  leaderboard,
  leaderboardMode,
  recentMatches,
  matchesScope = 'all',
  matchesHasMore = false,
  loadingMoreMatches = false,
  localMatches = [],
  solvedPuzzles,
  serverStatus,
  onChangeLeaderboardMode,
  onChangeMatchesScope,
  onLoadMoreMatches,
  onOpenMatchReplay,
  onOpenLocalReplay,
  onRefresh,
  onJoinTournament,
  onPlayTournament,
  onPracticeTournamentBot,
  onStartPuzzle,
}) => {
  const [subTab, setSubTab] = useState<'tournaments' | 'leaderboard' | 'puzzles'>('tournaments');
  const [expandedId, setExpandedId] = useState<string | null>('swiss-1900');
  const [diffFilter, setDiffFilter] = useState<PuzzleDifficulty | 'all'>('all');
  const [catFilter, setCatFilter] = useState<PuzzleCategory | 'all'>('all');
  const [unsolvedOnly, setUnsolvedOnly] = useState(false);

  const normalizedSolved = useMemo(
    () => normalizeSolvedPuzzles(solvedPuzzles),
    [solvedPuzzles],
  );

  const filteredPuzzles = useMemo(
    () =>
      CO_UP_PUZZLES.filter((p) => {
        if (diffFilter !== 'all' && p.difficulty !== diffFilter) return false;
        if (catFilter !== 'all' && p.category !== catFilter) return false;
        if (unsolvedOnly && normalizedSolved.includes(p.id)) return false;
        return true;
      }),
    [diffFilter, catFilter, unsolvedOnly, normalizedSolved],
  );

  const diffDotColor = (d: PuzzleDifficulty) => {
    if (d === 'Cơ bản') return 'var(--green)';
    if (d === 'Trung cấp') return 'var(--primary)';
    if (d === 'Cao thủ') return 'var(--amber)';
    return 'var(--rose)';
  };

  const handleRandomPuzzle = () => {
    const pool = filteredPuzzles.filter((p) => !normalizedSolved.includes(p.id));
    const list =
      pool.length > 0 ? pool : filteredPuzzles.length > 0 ? filteredPuzzles : CO_UP_PUZZLES;
    const picked = list[Math.floor(Math.random() * list.length)];
    if (picked) onStartPuzzle(picked);
  };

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
          Giải Swiss (4 khung giờ)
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
          Cờ Thế ({normalizedSolved.length}/{CO_UP_PUZZLES.length})
        </button>
      </div>

      {subTab === 'tournaments' && (
        <div className="stack-gap">
          <div className="glass-bento strip-row">
            <div className="strip-item">
              <span className="dot" style={{ background: 'var(--green)' }} />
              <span>
                Lịch Swiss hằng ngày: Cờ Úp 12:00 · 19:00 · 21:00 | Cờ Tướng 20:00
              </span>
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
              {tournaments.map((t) => {
                const gm = t.gameMode ?? 'co_up';
                const waitingForPlayers = t.participantsCount < 2;
                return (
                  <article key={t.id} className="glass-bento tour-card">
                    <div className="tour-top">
                      <div className="btn-row" style={{ gap: 6 }}>
                        <span className="glass-dot-tag">
                          <span
                            className="dot"
                            style={{
                              background: waitingForPlayers ? 'var(--amber)' : 'var(--green)',
                            }}
                          />
                          {t.format}
                        </span>
                        <span className="glass-dot-tag compact">
                          {GAME_MODE_LABELS[gm]} · Tính Elo
                        </span>
                      </div>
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
                      <span>
                        {t.participantsCount === 0
                          ? 'Đang mở ghi danh · 0 người tham gia (cần tối thiểu 2 kỳ thủ)'
                          : t.participantsCount === 1
                            ? 'Đang chờ thêm kỳ thủ (1/2 để bắt đầu ghép bàn)'
                            : `${t.participantsCount} kỳ thủ đã ghi danh`}
                      </span>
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
                          {waitingForPlayers ? 'Tạo bàn chờ đối thủ' : 'Ghép bàn Swiss ngay'}
                        </button>
                      )}
                      {waitingForPlayers && onPracticeTournamentBot && (
                        <button
                          type="button"
                          className="glass-btn"
                          onClick={() => onPracticeTournamentBot(gm, t.revealMode)}
                        >
                          Đấu tập với Bot (Không Elo)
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
                                      <span
                                        className="glass-dot-tag compact"
                                        style={{ marginLeft: 6 }}
                                      >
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
                );
              })}
            </div>
          )}
        </div>
      )}

      {subTab === 'leaderboard' && (
        <div className="stack-gap">
          <div className="seg-bar">
            <button
              type="button"
              className={`seg-btn${leaderboardMode === 'co_up' ? ' active' : ''}`}
              onClick={() => onChangeLeaderboardMode('co_up')}
            >
              BXH Cờ Úp
            </button>
            <button
              type="button"
              className={`seg-btn${leaderboardMode === 'co_tuong' ? ' active' : ''}`}
              onClick={() => onChangeLeaderboardMode('co_tuong')}
            >
              BXH Cờ Tướng
            </button>
          </div>

          {top3.length > 0 && (
            <div className="bento-kpis">
              {top3.map((entry, idx) => (
                <div key={entry.id} className="glass-bento kpi-card">
                  <div className="kpi-head">
                    <span>Hạng {idx + 1}</span>
                    <RankBadge
                      elo={entry.elo}
                      compact
                      championLabel={entry.activeChampionLabel}
                    />
                  </div>
                  <strong className="kpi-val">{entry.elo} Elo</strong>
                  <div className="kpi-foot">
                    <span
                      className="dot"
                      style={{ background: entry.avatarColor || 'var(--primary)' }}
                    />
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
                <h3>Bảng Xếp Hạng · {GAME_MODE_LABELS[leaderboardMode]}</h3>
                <button type="button" className="glass-btn slim" onClick={onRefresh}>
                  Làm mới
                </button>
              </div>
              {leaderboard.length === 0 ? (
                <div className="empty-state">
                  <p className="hint-note">
                    {serverStatus === 'offline'
                      ? 'Chế độ ngoại tuyến — kết nối máy chủ để xem Bảng Xếp Hạng thực tế.'
                      : `Chưa có kỳ thủ nào hoàn thành ván Ranked ${GAME_MODE_LABELS[leaderboardMode]}. Hãy hoàn thành 3 ván thường để mở khóa và trở thành người đầu tiên lên bảng!`}
                  </p>
                </div>
              ) : (
                <table className="table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Kỳ thủ</th>
                      <th>Xưng danh</th>
                      <th>T/H/B</th>
                    </tr>
                  </thead>
                  <tbody>
                    {leaderboard.map((e, idx) => (
                      <tr key={e.id} className={e.id === profile.id ? 'highlight-row' : ''}>
                        <td>{idx + 1}</td>
                        <td>{e.name}</td>
                        <td>
                          <RankBadge elo={e.elo} championLabel={e.activeChampionLabel} />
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
                {onChangeMatchesScope && (
                  <div className="btn-row" style={{ gap: 6 }}>
                    <button
                      type="button"
                      className={`filter-pill${matchesScope === 'all' ? ' active' : ''}`}
                      onClick={() => onChangeMatchesScope('all')}
                    >
                      Cộng đồng
                    </button>
                    <button
                      type="button"
                      className={`filter-pill${matchesScope === 'mine' ? ' active' : ''}`}
                      onClick={() => onChangeMatchesScope('mine')}
                    >
                      Của tôi
                    </button>
                  </div>
                )}
              </div>
              {recentMatches.length === 0 ? (
                <p className="hint-note">
                  {matchesScope === 'mine'
                    ? 'Bạn chưa có trận đấu online nào được ghi nhận.'
                    : 'Chưa có trận đấu online công khai nào hoàn thành.'}
                </p>
              ) : (
                <div className="room-list">
                  {recentMatches.map((m) => (
                    <div key={m.id} className="room-item">
                      <div>
                        <strong>#{m.roomCode}</strong> · {m.redName} vs {m.blackName}
                        <div className="hint-note">
                          {GAME_MODE_LABELS[m.gameMode === 'co_tuong' ? 'co_tuong' : 'co_up']} ·{' '}
                          {matchTypeLabel(m.matchType)} ·{' '}
                          {m.winner ? `${sideName(m.winner)} thắng` : 'Hòa'} · {m.movesCount} nước ·{' '}
                          {formatRelativeTime(m.playedAt)}
                        </div>
                      </div>
                      <div className="btn-row" style={{ gap: 6 }}>
                        {m.hasReplay && onOpenMatchReplay && (
                          <button
                            type="button"
                            className="glass-btn slim"
                            onClick={() => onOpenMatchReplay(m.id)}
                          >
                            Xem lại
                          </button>
                        )}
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
                    </div>
                  ))}
                  {matchesHasMore && onLoadMoreMatches && (
                    <button
                      type="button"
                      className="glass-btn"
                      disabled={loadingMoreMatches}
                      onClick={onLoadMoreMatches}
                    >
                      {loadingMoreMatches ? 'Đang tải...' : 'Tải thêm trận đấu'}
                    </button>
                  )}
                </div>
              )}

              <div style={{ borderTop: '0.5px solid var(--line)', paddingTop: 12, marginTop: 14 }}>
                <h3 style={{ margin: '0 0 8px' }}>Lịch Sử Cá Nhân (Bot & 2 Người)</h3>
                {localMatches.length === 0 ? (
                  <p className="hint-note">
                    Chưa có ván Bot hoặc 2 Người nào hoàn thành. Ván hoàn thành sẽ tự lưu biên bản để bạn xem lại và phân tích.
                  </p>
                ) : (
                  <div className="room-list">
                    {localMatches.map((lm) => {
                      const won = lm.winner === lm.playerSide;
                      const draw = lm.winner === null;
                      return (
                        <div key={lm.id} className="room-item">
                          <div>
                            <strong>{lm.opponentLabel}</strong>
                            <div className="hint-note">
                              {GAME_MODE_LABELS[lm.gameMode]} · {lm.movesCount} nước · {lm.reason} ·{' '}
                              {formatRelativeTime(lm.playedAt)}
                            </div>
                          </div>
                          <div className="btn-row" style={{ gap: 6 }}>
                            {lm.replay && onOpenLocalReplay && (
                              <button
                                type="button"
                                className="glass-btn slim"
                                onClick={() => onOpenLocalReplay(lm)}
                              >
                                Xem lại
                              </button>
                            )}
                            <span className="glass-dot-tag">
                              <span
                                className="dot"
                                style={{
                                  background: draw
                                    ? 'var(--muted)'
                                    : won
                                      ? 'var(--green)'
                                      : 'var(--rose)',
                                }}
                              />
                              {draw ? 'Hòa' : won ? 'Thắng' : 'Thua'}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          </div>
        </div>
      )}

      {subTab === 'puzzles' && (
        <div className="stack-gap">
          <div className="glass-bento card-pad">
            <div className="strip-row" style={{ marginBottom: 8 }}>
              <div className="strip-item">
                <span className="dot" style={{ background: 'var(--primary)' }} />
                <span>
                  Đã giải {normalizedSolved.length}/{CO_UP_PUZZLES.length} thế cờ chuẩn Cờ Úp (thưởng 40–100 Xu cho lần giải đầu tiên; giải lại để luyện tập)
                </span>
              </div>
              <div className="btn-row">
                <button
                  type="button"
                  className={`filter-pill${unsolvedOnly ? ' active' : ''}`}
                  onClick={() => setUnsolvedOnly((v) => !v)}
                >
                  Chỉ thế chưa giải
                </button>
                <button type="button" className="glass-cta slim" onClick={handleRandomPuzzle}>
                  Thử thách ngẫu nhiên
                </button>
              </div>
            </div>
            <div className="puzzle-progress-bar" aria-label="Tiến độ Cờ Thế">
              <div
                className="puzzle-progress-fill"
                style={{
                  width: `${Math.round((normalizedSolved.length / Math.max(1, CO_UP_PUZZLES.length)) * 100)}%`,
                }}
              />
            </div>

            <div className="filter-group" style={{ marginTop: 12 }}>
              <div className="filter-pills">
                <button
                  type="button"
                  className={`filter-pill${diffFilter === 'all' ? ' active' : ''}`}
                  onClick={() => setDiffFilter('all')}
                >
                  Tất cả ({CO_UP_PUZZLES.length})
                </button>
                {PUZZLE_DIFFICULTIES.map((d) => {
                  const cnt = CO_UP_PUZZLES.filter((p) => p.difficulty === d).length;
                  return (
                    <button
                      key={d}
                      type="button"
                      className={`filter-pill${diffFilter === d ? ' active' : ''}`}
                      onClick={() => setDiffFilter(d)}
                    >
                      {d} ({cnt})
                    </button>
                  );
                })}
              </div>

              <div className="filter-pills">
                <button
                  type="button"
                  className={`filter-pill${catFilter === 'all' ? ' active' : ''}`}
                  onClick={() => setCatFilter('all')}
                >
                  Mọi chủ đề
                </button>
                {PUZZLE_CATEGORIES.map((c) => {
                  const cnt = CO_UP_PUZZLES.filter((p) => p.category === c).length;
                  return (
                    <button
                      key={c}
                      type="button"
                      className={`filter-pill${catFilter === c ? ' active' : ''}`}
                      onClick={() => setCatFilter(c)}
                    >
                      {c} ({cnt})
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {filteredPuzzles.length === 0 ? (
            <div className="glass-bento empty-state">
              <p className="hint-note">Không có thế cờ nào khớp bộ lọc hiện tại.</p>
            </div>
          ) : (
            <div className="grid-2">
              {filteredPuzzles.map((puz) => {
                const done = normalizedSolved.includes(puz.id);
                const movesLabel = puz.solution.length > 1 ? '2 nước' : '1 nước';
                return (
                  <section key={puz.id} className="glass-bento card-pad">
                    <div className="section-head">
                      <h3>{puz.title}</h3>
                      <span className="glass-dot-tag">
                        <span
                          className="dot"
                          style={{
                            background: done ? 'var(--green)' : diffDotColor(puz.difficulty),
                          }}
                        />
                        {done ? 'Đã giải' : puz.difficulty}
                      </span>
                    </div>
                    <div className="puzzle-card-tags">
                      <span className="glass-dot-tag compact">{puz.category}</span>
                      <span className="glass-dot-tag compact">{movesLabel}</span>
                      <span className="glass-dot-tag compact">
                        <span
                          className="dot"
                          style={{ background: done ? 'var(--muted)' : 'var(--amber)' }}
                        />
                        {done ? 'Đã nhận thưởng (Luyện tập)' : `Lần đầu +${puz.rewardCoins} Xu`}
                      </span>
                    </div>
                    <p className="hint-note" style={{ margin: '10px 0 12px' }}>
                      {puz.description}
                    </p>
                    <button
                      type="button"
                      className={done ? 'glass-btn' : 'glass-cta'}
                      onClick={() => onStartPuzzle(puz)}
                    >
                      {done ? 'Luyện tập lại' : 'Vào giải thế cờ'}
                    </button>
                  </section>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

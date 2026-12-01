import React, { memo, useEffect, useMemo, useRef } from 'react';
import {
  inCheck,
  pieceChar,
  pieceTypeName,
  sideName,
  type BoardSkinId,
  type CaptureEffectId,
  type GameState,
  type MatchEloSummary,
  type MoveCandidate,
  type Piece,
  type PieceSkinId,
  type Side,
  type ViewerRole,
} from '@co-up/game-core';

interface BoardProps {
  game: GameState;
  flipped: boolean;
  boardView: '2d' | '3d';
  boardSkin: BoardSkinId;
  pieceSkin: PieceSkinId;
  captureEffect: CaptureEffectId;
  selectedId: number | null;
  legalMoves: MoveCandidate[];
  hintMove: { fromR: number; fromC: number; toR: number; toC: number } | null;
  showViSub: boolean;
  showEvalBar: boolean;
  evalData: { scoreCp: number; redWinPct: number };
  drawWarnText: string | null;
  eloSummary?: MatchEloSummary | null;
  nonRatedNotice?: string | null;
  yourSeat?: ViewerRole;
  onConfirmDrawWarn: () => void;
  onCancelDrawWarn: () => void;
  onSquareTap: (r: number, c: number) => void;
  onNewOrRematch?: () => void;
  onAnalyzeGame?: () => void;
  analyzingGame?: boolean;
  winActionLabel?: string;
  isReplaying?: boolean;
  onExitReplay?: () => void;
}

const BOARD_SKIN_COLORS: Record<
  BoardSkinId,
  { bg1: string; bg2: string; bg3: string; frame: string; line: string; river: string }
> = {
  'classic-wood': {
    bg1: '#f0d49b',
    bg2: '#eccf95',
    bg3: '#dfa95f',
    frame: '#7c4a1e',
    line: '#5f3a0e',
    river: '#5f3a0e',
  },
  'zen-bamboo': {
    bg1: '#efe8d0',
    bg2: '#e4dac0',
    bg3: '#d5c79e',
    frame: '#4f5d42',
    line: '#3a452f',
    river: '#3a452f',
  },
  'jade-marble': {
    bg1: '#dceee4',
    bg2: '#cce0d5',
    bg3: '#b4d0c1',
    frame: '#1f4e3d',
    line: '#194032',
    river: '#194032',
  },
  'royal-lacquer': {
    bg1: '#4c3423',
    bg2: '#3a2719',
    bg3: '#2c1c12',
    frame: '#6d4a18',
    line: '#d6a449',
    river: '#e6be6a',
  },
};

export const Board: React.FC<BoardProps> = memo(
  ({
    game,
    flipped,
    boardView,
    boardSkin,
    pieceSkin,
    captureEffect,
    selectedId,
    legalMoves,
    hintMove,
    showViSub,
    showEvalBar,
    evalData,
    drawWarnText,
    eloSummary = null,
    nonRatedNotice = null,
    yourSeat = 'red',
    onConfirmDrawWarn,
    onCancelDrawWarn,
    onSquareTap,
    onNewOrRematch,
    onAnalyzeGame,
    analyzingGame = false,
    winActionLabel = 'Chơi ván mới',
    isReplaying = false,
    onExitReplay,
  }) => {
    const wrapRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const lastDrawnKey = useRef<string>('');
    const lastPointerDownAt = useRef<number>(0);

    const dispRow = (r: number) => (flipped ? 9 - r : r);
    const dispCol = (c: number) => (flipped ? 8 - c : c);

    const posStyle = (r: number, c: number): React.CSSProperties => ({
      left: `${8 + dispCol(c) * 10.5}%`,
      top: `${8 + (dispRow(r) * 84) / 9}%`,
    });

    const palette = BOARD_SKIN_COLORS[boardSkin] ?? BOARD_SKIN_COLORS['classic-wood'];

    useEffect(() => {
      const renderGrid = (force = false) => {
        const canvas = canvasRef.current;
        const wrap = wrapRef.current;
        if (!canvas || !wrap) return;
        const w = wrap.clientWidth;
        const h = wrap.clientHeight;
        if (!w || !h) return;

        const dpr = window.devicePixelRatio || 1;
        const targetW = Math.round(w * dpr);
        const targetH = Math.round(h * dpr);
        const cacheKey = `${boardSkin}:${flipped ? 1 : 0}:${targetW}x${targetH}`;
        if (
          !force &&
          lastDrawnKey.current === cacheKey &&
          canvas.width === targetW &&
          canvas.height === targetH
        ) {
          return;
        }

        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        lastDrawnKey.current = cacheKey;
        ctx.setTransform(targetW / 900, 0, 0, targetH / 1000, 0, 0);
        const X = (c: number) => 72 + c * 94.5;
        const Y = (r: number) => 80 + (r * 840) / 9;

        ctx.strokeStyle = 'rgba(255,255,255,0.06)';
        ctx.lineWidth = 2;
        for (let y = 20; y < 1000; y += 28) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(900, y + 6);
          ctx.stroke();
        }

        ctx.strokeStyle = palette.line;
        ctx.fillStyle = palette.river;
        ctx.lineCap = 'square';

        const seg = (x1: number, y1: number, x2: number, y2: number) => {
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        };

        ctx.lineWidth = 11;
        ctx.strokeRect(40, 48, 820, 904);
        ctx.lineWidth = 2.6;
        ctx.strokeRect(56, 64, 788, 872);

        ctx.lineWidth = 3.4;
        for (let r = 0; r < 10; r++) seg(X(0), Y(r), X(8), Y(r));
        for (let c = 0; c < 9; c++) {
          if (c === 0 || c === 8) {
            seg(X(c), Y(0), X(c), Y(9));
          } else {
            seg(X(c), Y(0), X(c), Y(4));
            seg(X(c), Y(5), X(c), Y(9));
          }
        }

        seg(X(3), Y(0), X(5), Y(2));
        seg(X(5), Y(0), X(3), Y(2));
        seg(X(3), Y(7), X(5), Y(9));
        seg(X(5), Y(7), X(3), Y(9));

        const marker = (mc: number, mr: number) => {
          const x = X(mc);
          const y = Y(mr);
          const g = 7;
          const len = 17;
          for (const [dx, dy] of [
            [-1, -1],
            [1, -1],
            [-1, 1],
            [1, 1],
          ]) {
            if (mc === 0 && dx < 0) continue;
            if (mc === 8 && dx > 0) continue;
            ctx.beginPath();
            ctx.moveTo(x + dx * (g + len), y + dy * g);
            ctx.lineTo(x + dx * g, y + dy * g);
            ctx.lineTo(x + dx * g, y + dy * (g + len));
            ctx.stroke();
          }
        };

        const pts: [number, number][] = [
          [1, 2],
          [7, 2],
          [0, 3],
          [2, 3],
          [4, 3],
          [6, 3],
          [8, 3],
          [1, 7],
          [7, 7],
          [0, 6],
          [2, 6],
          [4, 6],
          [6, 6],
          [8, 6],
        ];
        for (const [mc, mr] of pts) marker(mc, mr);

        ctx.font = '900 50px "Noto Serif SC", "Songti SC", serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(flipped ? '漢 界' : '楚 河', 261, 520);
        ctx.fillText(flipped ? '楚 河' : '漢 界', 639, 520);
      };

      renderGrid(true);
      const raf = requestAnimationFrame(() => renderGrid(true));
      const onResize = () => renderGrid(false);
      window.addEventListener('resize', onResize);
      let ro: ResizeObserver | null = null;
      if (typeof ResizeObserver !== 'undefined' && wrapRef.current) {
        ro = new ResizeObserver(() => renderGrid(false));
        ro.observe(wrapRef.current);
      }
      if (document.fonts && document.fonts.ready) {
        void document.fonts.ready.then(() => renderGrid(true));
      }
      return () => {
        cancelAnimationFrame(raf);
        window.removeEventListener('resize', onResize);
        ro?.disconnect();
      };
    }, [flipped, boardSkin, palette]);

    const gameMode = game.gameMode ?? 'co_up';
    const redInCheck = !game.over && inCheck('red', game.pieces, gameMode);
    const blackInCheck = !game.over && inCheck('black', game.pieces, gameMode);
    const checkSide: Side | null = redInCheck ? 'red' : blackInCheck ? 'black' : null;

    const isCheckedGeneral = (p: Piece): boolean => {
      if (p.faceDown || p.type !== 'G') return false;
      return (p.side === 'red' && redInCheck) || (p.side === 'black' && blackInCheck);
    };

    const legalMap = useMemo(() => {
      const m = new Map<string, MoveCandidate>();
      for (const mv of legalMoves) m.set(`${mv.r},${mv.c}`, mv);
      return m;
    }, [legalMoves]);

    const hitSquares = useMemo(() => {
      const list: Array<{ r: number; c: number }> = [];
      for (let r = 0; r < 10; r++) {
        for (let c = 0; c < 9; c++) {
          list.push({ r, c });
        }
      }
      return list;
    }, []);

    const lastMoveHadCapture =
      game.log.length > 0 && game.log[game.log.length - 1].capturedPieceId !== null;

    const evalLabel = useMemo(() => {
      if (Math.abs(evalData.scoreCp) >= 9000) return 'Sát';
      const val = (evalData.scoreCp / 100).toFixed(1);
      return evalData.scoreCp > 0 ? `+${val}` : val;
    }, [evalData.scoreCp]);

    return (
      <div className="board-stage">
        {showEvalBar && (
          <div
            className="eval-bar"
            title={`Đánh giá thế trận công khai: Đỏ ${evalData.redWinPct}%`}
            aria-label={`Ưu thế Đỏ ${evalData.redWinPct}%`}
          >
            <div
              className="eval-fill-black"
              style={{ height: `${100 - evalData.redWinPct}%` }}
            />
            <div
              className="eval-fill-red"
              style={{ height: `${evalData.redWinPct}%` }}
            />
            <span className="eval-score">{evalLabel}</span>
          </div>
        )}

        <div className={`board-perspective ${boardView === '3d' ? 'mode-3d' : 'mode-2d'}`}>
          <div
            className={`board-wrap skin-${boardSkin}`}
            ref={wrapRef}
            style={{
              background: `linear-gradient(145deg, ${palette.bg1}, ${palette.bg2} 55%, ${palette.bg3})`,
              borderColor: palette.frame,
            }}
            role="application"
            aria-label={gameMode === 'co_tuong' ? 'Bàn cờ tướng 9 cột 10 hàng' : 'Bàn cờ úp 9 cột 10 hàng'}
          >
            <canvas ref={canvasRef} aria-hidden="true" />

            <div className="layer">
              {game.lastMove && (
                <>
                  <div className="lm" style={posStyle(game.lastMove.fr, game.lastMove.fc)} />
                  <div
                    className={`lm${lastMoveHadCapture ? ` fx-${captureEffect}` : ''}`}
                    style={posStyle(game.lastMove.tr, game.lastMove.tc)}
                  />
                </>
              )}
              {hintMove && (
                <>
                  <div className="hint-box" style={posStyle(hintMove.fromR, hintMove.fromC)} />
                  <div className="hint-box" style={posStyle(hintMove.toR, hintMove.toC)} />
                </>
              )}
            </div>

            <div className="layer">
              {legalMoves.map((m) => (
                <div
                  key={`${m.r}-${m.c}`}
                  className={`hint${m.capId !== null ? ' cap' : ''}`}
                  style={posStyle(m.r, m.c)}
                />
              ))}
            </div>

            <div className="layer">
              {game.pieces
                .filter((p) => !p.captured)
                .map((p) => {
                  const cls = [
                    'piece',
                    `pskin-${pieceSkin}`,
                    p.side,
                    p.faceDown ? 'down' : 'up',
                    p.id === selectedId ? 'selected' : '',
                    p.id === game.lastFlipId ? 'just-flipped' : '',
                    isCheckedGeneral(p) ? 'in-check' : '',
                  ]
                    .filter(Boolean)
                    .join(' ');
                  const displayType = p.type ?? p.posType;
                  return (
                    <div key={p.id} className={cls} style={posStyle(p.row, p.col)}>
                      {!p.faceDown && (
                        <>
                          <span className="p-char">{pieceChar(displayType, p.side)}</span>
                          {showViSub && (
                            <span className="p-sub">{pieceTypeName(displayType, p.side)}</span>
                          )}
                        </>
                      )}
                    </div>
                  );
                })}
            </div>

            {/* 90 in-plane hit cells with zero-latency pointerdown + keyboard accessibility */}
            <div className="hit-layer">
              {hitSquares.map(({ r, c }) => {
                const isTarget = legalMap.has(`${r},${c}`);
                return (
                  <button
                    key={`${r}-${c}`}
                    type="button"
                    className={`hit-cell${isTarget ? ' is-target' : ''}`}
                    style={posStyle(r, c)}
                    aria-label={`Ô hàng ${r + 1} cột ${c + 1}`}
                    onPointerDown={(ev) => {
                      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
                      ev.stopPropagation();
                      lastPointerDownAt.current = Date.now();
                      if (!drawWarnText && !game.over) onSquareTap(r, c);
                    }}
                    onClick={(ev) => {
                      ev.stopPropagation();
                      // Keyboard Enter/Space activation or fallback without double firing pointerdown
                      if (Date.now() - lastPointerDownAt.current < 320) return;
                      if (!drawWarnText && !game.over) onSquareTap(r, c);
                    }}
                  />
                );
              })}
            </div>

            {checkSide && !game.over && (
              <div className="check-alert-badge" role="status" aria-live="polite">
                <span className="dot" />
                <span>CHIẾU! ({sideName(checkSide)})</span>
              </div>
            )}

            {isReplaying && !game.over && (
              <button
                type="button"
                className="replay-stage-badge glass-btn"
                onClick={() => onExitReplay?.()}
              >
                <span className="dot" style={{ background: 'var(--amber)' }} />
                <span>Đang xem lại nước cũ · Về hiện tại</span>
              </button>
            )}

            {game.over && (
              <div className="win-banner glass-modal">
                <p className={`win-title${game.winner === 'red' ? ' red' : ''}`}>
                  {game.winner ? `${sideName(game.winner as Side)} thắng!` : 'Hòa!'}
                </p>
                <p className="win-sub">
                  {game.winReason}
                  {game.revealMode !== 'flip' && gameMode !== 'co_tuong'
                    ? ' Các quân úp đã ăn nay được lật lên trong danh sách.'
                    : ''}
                </p>
                {eloSummary && (
                  <div className="win-elo-box">
                    {eloSummary.rated ? (
                      (() => {
                        const mine =
                          yourSeat === 'black'
                            ? eloSummary.black
                            : yourSeat === 'red'
                              ? eloSummary.red
                              : eloSummary.red;
                        if (!mine) return null;
                        const sign = mine.delta > 0 ? `+${mine.delta}` : `${mine.delta}`;
                        return (
                          <>
                            <div className="win-elo-line">
                              <span>
                                Elo {mine.oldElo} → <strong>{mine.newElo}</strong>
                              </span>
                              <span
                                className={`elo-delta ${
                                  mine.delta > 0 ? 'pos' : mine.delta < 0 ? 'neg' : 'zero'
                                }`}
                              >
                                ({sign})
                              </span>
                              <span className="glass-dot-tag compact">K={mine.kFactor}</span>
                            </div>
                            {mine.rankDirection === 'promoted' && (
                              <p className="win-rank-change promoted">
                                Thăng hạng: {mine.oldTierName} → {mine.newTierName}!
                              </p>
                            )}
                            {mine.rankDirection === 'demoted' && (
                              <p className="win-rank-change demoted">
                                Xuống hạng: {mine.oldTierName} → {mine.newTierName}
                              </p>
                            )}
                          </>
                        );
                      })()
                    ) : (
                      <p className="hint-note" style={{ margin: 0 }}>
                        {eloSummary.reason}
                      </p>
                    )}
                  </div>
                )}
                {!eloSummary && nonRatedNotice && (
                  <p className="win-elo-box hint-note" style={{ margin: '0 0 10px' }}>
                    {nonRatedNotice}
                  </p>
                )}
                <div className="btn-row" style={{ justifyContent: 'center' }}>
                  {onAnalyzeGame && (
                    <button
                      className="glass-btn"
                      type="button"
                      disabled={analyzingGame}
                      onClick={onAnalyzeGame}
                    >
                      {analyzingGame ? 'Đang phân tích...' : 'Phân tích ván'}
                    </button>
                  )}
                  {onNewOrRematch && (
                    <button className="glass-cta" type="button" onClick={onNewOrRematch}>
                      {winActionLabel}
                    </button>
                  )}
                </div>
              </div>
            )}

            {drawWarnText && !game.over && (
              <div className="draw-warn glass-modal">
                <p className="dw-title">Cảnh báo: nước này sẽ kết thúc ván</p>
                <p className="dw-text">{drawWarnText}</p>
                <div className="btn-row" style={{ justifyContent: 'center' }}>
                  <button className="glass-cta" type="button" onClick={onConfirmDrawWarn}>
                    Vẫn đi nước này
                  </button>
                  <button className="glass-btn" type="button" onClick={onCancelDrawWarn}>
                    Chọn nước khác
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  },
);

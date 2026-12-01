import React, { useEffect, useRef } from 'react';
import {
  inBoard,
  inCheck,
  pieceChar,
  pieceTypeName,
  sideName,
  type GameState,
  type MoveCandidate,
  type Piece,
  type Side,
} from '@co-up/game-core';

interface BoardProps {
  game: GameState;
  flipped: boolean;
  selectedId: number | null;
  legalMoves: MoveCandidate[];
  hintMove: { fromR: number; fromC: number; toR: number; toC: number } | null;
  showViSub: boolean;
  drawWarnText: string | null;
  onConfirmDrawWarn: () => void;
  onCancelDrawWarn: () => void;
  onSquareTap: (r: number, c: number) => void;
  onNewOrRematch?: () => void;
  winActionLabel?: string;
}

export const Board: React.FC<BoardProps> = ({
  game,
  flipped,
  selectedId,
  legalMoves,
  hintMove,
  showViSub,
  drawWarnText,
  onConfirmDrawWarn,
  onCancelDrawWarn,
  onSquareTap,
  onNewOrRematch,
  winActionLabel = 'Chơi ván mới',
}) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const dispRow = (r: number) => (flipped ? 9 - r : r);
  const dispCol = (c: number) => (flipped ? 8 - c : c);

  const posStyle = (r: number, c: number): React.CSSProperties => ({
    left: `${8 + dispCol(c) * 10.5}%`,
    top: `${8 + (dispRow(r) * 84) / 9}%`,
  });

  useEffect(() => {
    const drawBoard = () => {
      const canvas = canvasRef.current;
      const wrap = wrapRef.current;
      if (!canvas || !wrap) return;
      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      if (!w || !h) return;

      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.setTransform(canvas.width / 900, 0, 0, canvas.height / 1000, 0, 0);
      const X = (c: number) => 72 + c * 94.5;
      const Y = (r: number) => 80 + (r * 840) / 9;

      const computedLine =
        getComputedStyle(document.documentElement).getPropertyValue('--board-line').trim() ||
        '#5f3a0e';
      ctx.strokeStyle = computedLine;
      ctx.fillStyle = computedLine;
      ctx.lineCap = 'square';

      const seg = (x1: number, y1: number, x2: number, y2: number) => {
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      };

      // Double outer border
      ctx.lineWidth = 11;
      ctx.strokeRect(40, 48, 820, 904);
      ctx.lineWidth = 2.6;
      ctx.strokeRect(56, 64, 788, 872);

      // 9x10 grid with river gap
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

      // Palace diagonals
      seg(X(3), Y(0), X(5), Y(2));
      seg(X(5), Y(0), X(3), Y(2));
      seg(X(3), Y(7), X(5), Y(9));
      seg(X(5), Y(7), X(3), Y(9));

      // Cannon & Pawn corner markers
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

      // River calligraphy
      ctx.font = '900 50px "Noto Serif SC", "Songti SC", serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(flipped ? '漢 界' : '楚 河', 261, 520);
      ctx.fillText(flipped ? '楚 河' : '漢 界', 639, 520);
    };

    drawBoard();
    window.addEventListener('resize', drawBoard);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && wrapRef.current) {
      ro = new ResizeObserver(drawBoard);
      ro.observe(wrapRef.current);
    }
    if (document.fonts && document.fonts.ready) {
      void document.fonts.ready.then(drawBoard);
    }
    return () => {
      window.removeEventListener('resize', drawBoard);
      ro?.disconnect();
    };
  }, [flipped]);

  const handleBoardClick = (ev: React.MouseEvent<HTMLDivElement>) => {
    const target = ev.target as HTMLElement;
    if (target.closest('.win-banner') || target.closest('.draw-warn')) return;
    if (drawWarnText) return;
    const wrap = wrapRef.current;
    if (!wrap) return;
    const rect = wrap.getBoundingClientRect();
    const fx = (ev.clientX - rect.left) / rect.width;
    const fy = (ev.clientY - rect.top) / rect.height;
    const dc = Math.round((fx * 100 - 8) / 10.5);
    const dr = Math.round((fy * 100 - 8) / (84 / 9));
    const r = flipped ? 9 - dr : dr;
    const c = flipped ? 8 - dc : dc;
    if (!inBoard(r, c)) return;
    onSquareTap(r, c);
  };

  const redInCheck = !game.over && inCheck('red', game.pieces);
  const blackInCheck = !game.over && inCheck('black', game.pieces);

  const isCheckedGeneral = (p: Piece): boolean => {
    if (p.faceDown || p.type !== 'G') return false;
    return (p.side === 'red' && redInCheck) || (p.side === 'black' && blackInCheck);
  };

  return (
    <div
      className="board-wrap"
      ref={wrapRef}
      onClick={handleBoardClick}
      role="application"
      aria-label="Bàn cờ úp 9 cột 10 hàng"
    >
      <canvas ref={canvasRef} aria-hidden="true" />

      <div className="layer">
        {game.lastMove && (
          <>
            <div className="lm" style={posStyle(game.lastMove.fr, game.lastMove.fc)} />
            <div className="lm" style={posStyle(game.lastMove.tr, game.lastMove.tc)} />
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

      {game.over && (
        <div className="win-banner">
          <p className={`win-title${game.winner === 'red' ? ' red' : ''}`}>
            {game.winner ? `${sideName(game.winner as Side)} thắng!` : 'Hòa!'}
          </p>
          <p className="win-sub">
            {game.winReason}
            {game.revealMode !== 'flip'
              ? ' Các quân úp đã ăn nay được lật lên trong danh sách bên dưới.'
              : ''}
          </p>
          {onNewOrRematch && (
            <button className="btn primary" type="button" onClick={onNewOrRematch}>
              {winActionLabel}
            </button>
          )}
        </div>
      )}

      {drawWarnText && !game.over && (
        <div className="draw-warn">
          <p className="dw-title">Cảnh báo: nước này sẽ kết thúc ván</p>
          <p className="dw-text">{drawWarnText}</p>
          <div className="btn-row">
            <button className="btn primary" type="button" onClick={onConfirmDrawWarn}>
              Vẫn đi nước này
            </button>
            <button className="btn" type="button" onClick={onCancelDrawWarn}>
              Chọn nước khác
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

import { jsx as _jsx, Fragment as _Fragment, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useRef } from 'react';
import { inBoard, inCheck, pieceChar, pieceTypeName, sideName, } from '@co-up/game-core';
export const Board = ({ game, flipped, selectedId, legalMoves, hintMove, showViSub, drawWarnText, onConfirmDrawWarn, onCancelDrawWarn, onSquareTap, onNewOrRematch, winActionLabel = 'Chơi ván mới', }) => {
    const wrapRef = useRef(null);
    const canvasRef = useRef(null);
    const dispRow = (r) => (flipped ? 9 - r : r);
    const dispCol = (c) => (flipped ? 8 - c : c);
    const posStyle = (r, c) => ({
        left: `${8 + dispCol(c) * 10.5}%`,
        top: `${8 + (dispRow(r) * 84) / 9}%`,
    });
    useEffect(() => {
        const drawBoard = () => {
            const canvas = canvasRef.current;
            const wrap = wrapRef.current;
            if (!canvas || !wrap)
                return;
            const w = wrap.clientWidth;
            const h = wrap.clientHeight;
            if (!w || !h)
                return;
            const dpr = window.devicePixelRatio || 1;
            canvas.width = Math.round(w * dpr);
            canvas.height = Math.round(h * dpr);
            const ctx = canvas.getContext('2d');
            if (!ctx)
                return;
            ctx.setTransform(canvas.width / 900, 0, 0, canvas.height / 1000, 0, 0);
            const X = (c) => 72 + c * 94.5;
            const Y = (r) => 80 + (r * 840) / 9;
            const computedLine = getComputedStyle(document.documentElement).getPropertyValue('--board-line').trim() ||
                '#5f3a0e';
            ctx.strokeStyle = computedLine;
            ctx.fillStyle = computedLine;
            ctx.lineCap = 'square';
            const seg = (x1, y1, x2, y2) => {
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
            for (let r = 0; r < 10; r++)
                seg(X(0), Y(r), X(8), Y(r));
            for (let c = 0; c < 9; c++) {
                if (c === 0 || c === 8) {
                    seg(X(c), Y(0), X(c), Y(9));
                }
                else {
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
            const marker = (mc, mr) => {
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
                    if (mc === 0 && dx < 0)
                        continue;
                    if (mc === 8 && dx > 0)
                        continue;
                    ctx.beginPath();
                    ctx.moveTo(x + dx * (g + len), y + dy * g);
                    ctx.lineTo(x + dx * g, y + dy * g);
                    ctx.lineTo(x + dx * g, y + dy * (g + len));
                    ctx.stroke();
                }
            };
            const pts = [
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
            for (const [mc, mr] of pts)
                marker(mc, mr);
            // River calligraphy
            ctx.font = '900 50px "Noto Serif SC", "Songti SC", serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'alphabetic';
            ctx.fillText(flipped ? '漢 界' : '楚 河', 261, 520);
            ctx.fillText(flipped ? '楚 河' : '漢 界', 639, 520);
        };
        drawBoard();
        window.addEventListener('resize', drawBoard);
        let ro = null;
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
    const handleBoardClick = (ev) => {
        const target = ev.target;
        if (target.closest('.win-banner') || target.closest('.draw-warn'))
            return;
        if (drawWarnText)
            return;
        const wrap = wrapRef.current;
        if (!wrap)
            return;
        const rect = wrap.getBoundingClientRect();
        const fx = (ev.clientX - rect.left) / rect.width;
        const fy = (ev.clientY - rect.top) / rect.height;
        const dc = Math.round((fx * 100 - 8) / 10.5);
        const dr = Math.round((fy * 100 - 8) / (84 / 9));
        const r = flipped ? 9 - dr : dr;
        const c = flipped ? 8 - dc : dc;
        if (!inBoard(r, c))
            return;
        onSquareTap(r, c);
    };
    const redInCheck = !game.over && inCheck('red', game.pieces);
    const blackInCheck = !game.over && inCheck('black', game.pieces);
    const isCheckedGeneral = (p) => {
        if (p.faceDown || p.type !== 'G')
            return false;
        return (p.side === 'red' && redInCheck) || (p.side === 'black' && blackInCheck);
    };
    return (_jsxs("div", { className: "board-wrap", ref: wrapRef, onClick: handleBoardClick, role: "application", "aria-label": "B\u00E0n c\u1EDD \u00FAp 9 c\u1ED9t 10 h\u00E0ng", children: [_jsx("canvas", { ref: canvasRef, "aria-hidden": "true" }), _jsxs("div", { className: "layer", children: [game.lastMove && (_jsxs(_Fragment, { children: [_jsx("div", { className: "lm", style: posStyle(game.lastMove.fr, game.lastMove.fc) }), _jsx("div", { className: "lm", style: posStyle(game.lastMove.tr, game.lastMove.tc) })] })), hintMove && (_jsxs(_Fragment, { children: [_jsx("div", { className: "hint-box", style: posStyle(hintMove.fromR, hintMove.fromC) }), _jsx("div", { className: "hint-box", style: posStyle(hintMove.toR, hintMove.toC) })] }))] }), _jsx("div", { className: "layer", children: legalMoves.map((m) => (_jsx("div", { className: `hint${m.capId !== null ? ' cap' : ''}`, style: posStyle(m.r, m.c) }, `${m.r}-${m.c}`))) }), _jsx("div", { className: "layer", children: game.pieces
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
                    return (_jsx("div", { className: cls, style: posStyle(p.row, p.col), children: !p.faceDown && (_jsxs(_Fragment, { children: [_jsx("span", { className: "p-char", children: pieceChar(displayType, p.side) }), showViSub && (_jsx("span", { className: "p-sub", children: pieceTypeName(displayType, p.side) }))] })) }, p.id));
                }) }), game.over && (_jsxs("div", { className: "win-banner", children: [_jsx("p", { className: `win-title${game.winner === 'red' ? ' red' : ''}`, children: game.winner ? `${sideName(game.winner)} thắng!` : 'Hòa!' }), _jsxs("p", { className: "win-sub", children: [game.winReason, game.revealMode !== 'flip'
                                ? ' Các quân úp đã ăn nay được lật lên trong danh sách bên dưới.'
                                : ''] }), onNewOrRematch && (_jsx("button", { className: "btn primary", type: "button", onClick: onNewOrRematch, children: winActionLabel }))] })), drawWarnText && !game.over && (_jsxs("div", { className: "draw-warn", children: [_jsx("p", { className: "dw-title", children: "C\u1EA3nh b\u00E1o: n\u01B0\u1EDBc n\u00E0y s\u1EBD k\u1EBFt th\u00FAc v\u00E1n" }), _jsx("p", { className: "dw-text", children: drawWarnText }), _jsxs("div", { className: "btn-row", children: [_jsx("button", { className: "btn primary", type: "button", onClick: onConfirmDrawWarn, children: "V\u1EABn \u0111i n\u01B0\u1EDBc n\u00E0y" }), _jsx("button", { className: "btn", type: "button", onClick: onCancelDrawWarn, children: "Ch\u1ECDn n\u01B0\u1EDBc kh\u00E1c" })] })] }))] }));
};

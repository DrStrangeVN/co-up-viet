import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { getVisibleHiddenPool, pieceChar, pieceTypeName, sideName, } from '@co-up/game-core';
export const SidePanel = ({ side, whoLabel, game, viewer }) => {
    const flipped = game.pieces.filter((p) => p.side === side && !p.captured && !p.faceDown && p.type !== 'G');
    const captured = game.pieces
        .filter((p) => p.captured && p.capturedBy === side)
        .sort((a, b) => a.capSeq - b.capSeq);
    const remain = game.pieces.filter((p) => p.side === side && !p.captured).length;
    const hiddenCount = game.pieces.filter((p) => p.side === side && !p.captured && p.faceDown).length;
    const pool = getVisibleHiddenPool(game.pieces, side, viewer, game.revealMode, game.over);
    const renderChip = (p) => {
        const mystery = p.faceDown &&
            !game.over &&
            (game.revealMode === 'hide' ||
                (game.revealMode === 'capturer' && (viewer === 'spectator' || p.capturedBy !== viewer)) ||
                p.type === null);
        if (mystery || !p.type) {
            return (_jsxs("span", { className: "chip", children: [_jsx("span", { className: "disc mystery", children: "?" }), "Qu\u00E2n \u00FAp"] }, p.id));
        }
        return (_jsxs("span", { className: "chip", children: [_jsx("span", { className: `disc ${p.side}`, children: pieceChar(p.type, p.side) }), pieceTypeName(p.type, p.side)] }, p.id));
    };
    const poolSummary = ['R', 'H', 'C', 'E', 'A', 'P']
        .filter((t) => pool[t] > 0)
        .map((t) => `${pieceTypeName(t, side)}×${pool[t]}`)
        .join(' · ');
    return (_jsxs("section", { className: "card side-card", children: [_jsxs("h3", { children: [_jsx("span", { className: `side-dot ${side}` }), sideName(side), " ", _jsx("span", { className: "who", children: whoLabel }), _jsxs("span", { className: "remain", children: ["C\u00F2n ", remain, " qu\u00E2n (", hiddenCount, " \u00FAp)"] })] }), _jsxs("div", { className: "prow", children: [_jsx("span", { className: "lbl", children: "\u0110\u00E3 l\u1EADt" }), _jsx("div", { className: "chips", children: flipped.length ? (flipped.map((p) => renderChip(p))) : (_jsx("span", { className: "empty", children: "Ch\u01B0a l\u1EADt qu\u00E2n n\u00E0o" })) })] }), _jsxs("div", { className: "prow", children: [_jsx("span", { className: "lbl", children: "\u0110\u00E3 \u0103n" }), _jsx("div", { className: "chips", children: captured.length ? (captured.map((p) => renderChip(p))) : (_jsx("span", { className: "empty", children: "Ch\u01B0a \u0103n qu\u00E2n n\u00E0o" })) })] }), hiddenCount > 0 && (_jsxs("p", { className: "hint-note", style: { marginTop: 6 }, children: ["Qu\u00E2n \u00FAp c\u00F2n \u1EA9n kh\u1EA3 d\u0129: ", poolSummary || '—'] }))] }));
};

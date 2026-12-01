import { describe, expect, it, vi } from 'vitest';
import {
  BOT_LEVEL_ELOS,
  BOT_LEVEL_LABELS,
  BOT_LEVEL_ORDER,
  CO_UP_PUZZLES,
  PUZZLE_CATEGORIES,
  PUZZLE_DIFFICULTIES,
  allLegalMoves,
  applyMove,
  createInitialGameState,
  pickBestBotMove,
} from '../src/index.js';

describe('Cờ Úp puzzles catalog (24 curated puzzles)', () => {
  it('contains at least 24 puzzles with unique IDs covering all difficulties and categories', () => {
    expect(CO_UP_PUZZLES.length).toBeGreaterThanOrEqual(24);
    const ids = new Set(CO_UP_PUZZLES.map((p) => p.id));
    expect(ids.size).toBe(CO_UP_PUZZLES.length);

    for (const diff of PUZZLE_DIFFICULTIES) {
      const count = CO_UP_PUZZLES.filter((p) => p.difficulty === diff).length;
      expect(count, `Difficulty ${diff} must have >= 5 puzzles`).toBeGreaterThanOrEqual(5);
    }

    for (const cat of PUZZLE_CATEGORIES) {
      const count = CO_UP_PUZZLES.filter((p) => p.category === cat).length;
      expect(count, `Category ${cat} must have >= 3 puzzles`).toBeGreaterThanOrEqual(3);
    }
  });

  it('verifies every puzzle has valid geometry and working winning/tactical solution lines', () => {
    const errors: string[] = [];
    for (const puz of CO_UP_PUZZLES) {
      const coords = new Set<string>();
      const pieceIds = new Set<number>();
      for (const pc of puz.pieces) {
        const key = `${pc.row},${pc.col}`;
        if (coords.has(key)) errors.push(`${puz.id}: duplicate square ${key}`);
        coords.add(key);
        if (pieceIds.has(pc.id)) errors.push(`${puz.id}: duplicate piece id ${pc.id}`);
        pieceIds.add(pc.id);
      }

      const init = createInitialGameState('flip', puz.pieces, puz.turn);
      if (init.over) {
        errors.push(`${puz.id}: started already over (${init.winReason})`);
        continue;
      }
      if (puz.solution.length !== 1 && puz.solution.length !== 3) {
        errors.push(`${puz.id}: bad solution length ${puz.solution.length}`);
        continue;
      }

      if (puz.goalType === 'tactic') {
        let cur = init;
        for (const mv of puz.solution) {
          const res = applyMove(cur, mv.fromR, mv.fromC, mv.toR, mv.toC);
          if (!res.ok) {
            errors.push(`${puz.id}: tactic move failed (${res.error})`);
            break;
          }
          cur = res.state;
        }
        if (cur.over && cur.winner !== puz.turn) {
          errors.push(`${puz.id}: tactic lost (${cur.winReason})`);
        }
        continue;
      }

      if (puz.solution.length === 1) {
        const mv = puz.solution[0];
        const res = applyMove(init, mv.fromR, mv.fromC, mv.toR, mv.toC);
        if (!res.ok) {
          errors.push(`${puz.id}: mate-in-1 illegal (${res.error})`);
        } else if (!res.state.over || res.state.winner !== puz.turn) {
          const opp = allLegalMoves(res.state.turn, res.state.pieces).map(
            (m) => `(${m.piece.row},${m.piece.col})->(${m.move.r},${m.move.c})`,
          );
          errors.push(`${puz.id}: mate-in-1 not mate; replies=${opp.slice(0, 5).join(', ')}`);
        }
      } else {
        const [m1, m2, m3] = puz.solution;
        const r1 = applyMove(init, m1.fromR, m1.fromC, m1.toR, m1.toC);
        if (!r1.ok) {
          errors.push(`${puz.id}: mate-in-2 step 1 bad (${r1.error})`);
          continue;
        }
        if (r1.state.over) {
          errors.push(`${puz.id}: mate-in-2 step 1 ended prematurely`);
          continue;
        }

        const replies = allLegalMoves(r1.state.turn, r1.state.pieces);
        if (replies.length === 0) {
          errors.push(`${puz.id}: no replies after step 1`);
          continue;
        }

        for (const rep of replies) {
          const rRep = applyMove(
            r1.state,
            rep.piece.row,
            rep.piece.col,
            rep.move.r,
            rep.move.c,
          );
          if (!rRep.ok) continue;
          if (rRep.state.over && rRep.state.winner === puz.turn) continue;
          const followUps = allLegalMoves(puz.turn, rRep.state.pieces);
          const hasMate = followUps.some((cand) => {
            const rf = applyMove(
              rRep.state,
              cand.piece.row,
              cand.piece.col,
              cand.move.r,
              cand.move.c,
            );
            return rf.ok && rf.state.over && rf.state.winner === puz.turn;
          });
          if (!hasMate) {
            errors.push(
              `${puz.id}: reply (${rep.piece.row},${rep.piece.col})->(${rep.move.r},${rep.move.c}) escapes mate-in-2`,
            );
            break;
          }
        }

        const r2 = applyMove(r1.state, m2.fromR, m2.fromC, m2.toR, m2.toC);
        if (!r2.ok) {
          errors.push(`${puz.id}: canonical step 2 illegal (${r2.error})`);
          continue;
        }
        if (r2.state.over) {
          errors.push(`${puz.id}: canonical step 2 ended prematurely`);
          continue;
        }
        const r3 = applyMove(r2.state, m3.fromR, m3.fromC, m3.toR, m3.toC);
        if (!r3.ok) {
          errors.push(`${puz.id}: canonical step 3 illegal (${r3.error})`);
        } else if (!r3.state.over || r3.state.winner !== puz.turn) {
          errors.push(`${puz.id}: canonical step 3 did not deliver checkmate`);
        }
      }
    }
    expect(errors).toEqual([]);
  });
});

describe('6-tier AI difficulty & tactical strength', () => {
  it('defines metadata and produces legal moves across all 6 tiers', () => {
    expect(BOT_LEVEL_ORDER).toEqual([
      'easy',
      'medium',
      'hard',
      'master',
      'grandmaster',
      'legend',
    ]);
    for (const lvl of BOT_LEVEL_ORDER) {
      expect(BOT_LEVEL_LABELS[lvl]).toBeTruthy();
      expect(BOT_LEVEL_ELOS[lvl]).toBeGreaterThan(900);
      const state = createInitialGameState('flip');
      const pick = pickBestBotMove(state, lvl);
      expect(pick).not.toBeNull();
      if (pick) {
        const res = applyMove(state, pick.fromR, pick.fromC, pick.toR, pick.toC);
        expect(res.ok).toBe(true);
      }
    }
  }, 45_000);

  it('grandmaster and legend AI find forced mate-in-1 and never peek at face-down identities', () => {
    const puz1 = CO_UP_PUZZLES[0];
    const mateState = createInitialGameState('flip', puz1.pieces, puz1.turn);
    for (const lvl of ['grandmaster', 'legend'] as const) {
      const pick = pickBestBotMove(mateState, lvl);
      expect(pick).not.toBeNull();
      expect(pick?.fromR).toBe(puz1.solution[0].fromR);
      expect(pick?.fromC).toBe(puz1.solution[0].fromC);
      expect(pick?.toR).toBe(puz1.solution[0].toR);
      expect(pick?.toC).toBe(puz1.solution[0].toC);
    }

    const stateA = createInitialGameState('flip');
    stateA.turn = 'black';
    const stateB = createInitialGameState('flip', stateA.pieces, 'black');
    stateB.pieces = stateB.pieces.map((p) =>
      p.faceDown ? { ...p, type: p.posType === 'R' ? 'P' : 'R' } : p,
    );

    const search = (state: typeof stateA) => {
      // Equal search work verifies hidden-information fairness independently of machine load.
      let ticks = 0;
      const clock = vi.spyOn(Date, 'now').mockImplementation(() => 1_700_000_000_000 + 100 * ticks++);
      try { return pickBestBotMove(state, 'grandmaster'); }
      finally { clock.mockRestore(); }
    };
    const pickA = search(stateA);
    const pickB = search(stateB);
    expect(pickA).not.toBeNull();
    expect(pickB).not.toBeNull();
    expect(pickA?.fromR).toBe(pickB?.fromR);
    expect(pickA?.fromC).toBe(pickB?.fromC);
    expect(pickA?.toR).toBe(pickB?.toR);
    expect(pickA?.toC).toBe(pickB?.toC);
    expect(pickA?.score).toBe(pickB?.score);
    expect(pickA?.nodes).toBe(pickB?.nodes);
    expect(pickA?.depthReached).toBe(pickB?.depthReached);
  }, 45_000);

  it('always produces a legal Black reply after Red opening move across all 6 levels in both Cờ Úp & Cờ Tướng', () => {
    for (const mode of ['co_up', 'co_tuong'] as const) {
      const init = createInitialGameState('flip', undefined, 'red', mode);
      const afterRed = applyMove(init, 6, 6, 5, 6);
      expect(afterRed.ok).toBe(true);
      if (!afterRed.ok) continue;

      for (const lvl of BOT_LEVEL_ORDER) {
        const pick = pickBestBotMove(afterRed.state, lvl);
        expect(pick, `${mode} ${lvl} must return a move`).not.toBeNull();
        if (pick) {
          const replyRes = applyMove(afterRed.state, pick.fromR, pick.fromC, pick.toR, pick.toC);
          expect(replyRes.ok, `${mode} ${lvl} reply must be legal`).toBe(true);
        }
      }
    }
  }, 25_000);
});

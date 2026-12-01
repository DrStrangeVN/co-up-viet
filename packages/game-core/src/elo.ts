export interface EloResult {
  newRedElo: number;
  newBlackElo: number;
  redDelta: number;
  blackDelta: number;
}

export function calculateEloUpdate(
  redElo: number,
  blackElo: number,
  winner: 'red' | 'black' | null,
  redGamesPlayed = 20,
  blackGamesPlayed = 20,
): EloResult {
  const expectedRed = 1 / (1 + Math.pow(10, (blackElo - redElo) / 400));
  const expectedBlack = 1 - expectedRed;

  const actualRed = winner === 'red' ? 1 : winner === 'black' ? 0 : 0.5;
  const actualBlack = 1 - actualRed;

  const kRed = redGamesPlayed < 30 ? 32 : 20;
  const kBlack = blackGamesPlayed < 30 ? 32 : 20;

  const redDelta = Math.round(kRed * (actualRed - expectedRed));
  const blackDelta = Math.round(kBlack * (actualBlack - expectedBlack));

  return {
    newRedElo: Math.max(400, redElo + redDelta),
    newBlackElo: Math.max(400, blackElo + blackDelta),
    redDelta,
    blackDelta,
  };
}

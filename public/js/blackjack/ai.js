// 블랙잭 AI 손님. blackjackAiStep(game)을 부르면 지금 기다리는 AI가 한 번 움직인다.
//   쉬움: 딜러처럼 17 미만이면 받는다. 더블·스플릿은 하지 않는다.
//   보통(그 위): 기본 전략표대로 둔다.
import { handValue, cardValue, rankOf, MIN_BET, MAX_BET } from './engine.js';

const tens = (n) => Math.floor(n / 10) * 10;

function aiBet(g, p) {
  const pl = g.players[p];
  const want = pl.level === 'easy' ? 10 + 10 * Math.floor(g.rng() * 5) : Math.min(100, tens(pl.chips * 0.05));
  return Math.max(MIN_BET, Math.min(want, tens(pl.chips), MAX_BET));
}

// 기본 전략. 돌려주는 값: 'hit' | 'stand' | 'double' | 'split'
export function advise(g, p, level = 'normal') {
  const hand = g.activeHand(p);
  if (!hand) return null;
  const can = g.options(p);
  const { total, soft } = handValue(hand.cards);
  const up = cardValue(g.dealer.cards[0]); // 2~11 (A는 11)
  if (level === 'easy') return total < 17 ? 'hit' : 'stand';
  const dbl = (otherwise) => (can.double ? 'double' : otherwise);

  if (can.split) {
    const v = rankOf(hand.cards[0]) === 0 ? 11 : cardValue(hand.cards[0]);
    const yes = (v === 11 || v === 8)
      || (v === 9 && up <= 9 && up !== 7)
      || (v === 7 && up <= 7)
      || (v === 6 && up <= 6)
      || (v === 4 && (up === 5 || up === 6))
      || ((v === 2 || v === 3) && up <= 7);
    if (yes) return 'split';
  }
  if (soft) {
    if (total >= 19) return 'stand';
    if (total === 18) return up >= 3 && up <= 6 ? dbl('stand') : up <= 8 ? 'stand' : 'hit';
    if (total === 17) return up >= 3 && up <= 6 ? dbl('hit') : 'hit';
    if (total >= 15) return up >= 4 && up <= 6 ? dbl('hit') : 'hit';
    return up === 5 || up === 6 ? dbl('hit') : 'hit';
  }
  if (total >= 17) return 'stand';
  if (total >= 13) return up <= 6 ? 'stand' : 'hit';
  if (total === 12) return up >= 4 && up <= 6 ? 'stand' : 'hit';
  if (total === 11) return up <= 10 ? dbl('hit') : 'hit';
  if (total === 10) return up <= 9 ? dbl('hit') : 'hit';
  if (total === 9) return up >= 3 && up <= 6 ? dbl('hit') : 'hit';
  return 'hit';
}

export function blackjackAiStep(g) {
  const p = g.waitingFor();
  if (p < 0 || !g.players[p].isAI) return false;
  if (g.phase === 'bet') return g.bet(p, aiBet(g, p)).ok;
  if (g.phase === 'play') {
    const move = advise(g, p, g.players[p].level);
    return move ? g[move](p).ok : false;
  }
  if (g.phase === 'done') {
    // 사람 자리가 있는데 모두 끊겨 있으면 넘기지 않고 기다린다 (아무도 없는 판이 끝없이 돌지 않게)
    const seats = g.players.filter((pl) => pl.human);
    if (seats.length && seats.every((pl) => pl.isAI)) return false;
    return g.nextRound(p).ok;
  }
  return false;
}

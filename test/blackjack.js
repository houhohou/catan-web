// 블랙잭 테스트: 점수 세기, 판 규칙, 정산, AI끼리 끝까지 두기
import assert from 'node:assert/strict';
import { BlackjackGame, handValue, isNatural, mulberry32, CARD_COUNT, START_CHIPS } from '../public/js/blackjack/engine.js';
import { blackjackAiStep, advise } from '../public/js/blackjack/ai.js';

const t = (name, fn) => { fn(); console.log(`ok   ${name}`); };
// 숫자(1=A, 11=J, 12=Q, 13=K)로 카드 번호를 만든다. 같은 숫자를 여러 번 쓰면 다른 카드가 나온다.
function deck() {
  const used = new Set();
  return (rank) => {
    for (let id = rank - 1; id < CARD_COUNT; id += 13) if (!used.has(id)) { used.add(id); return id; }
    throw new Error('no card');
  };
}
// 뽑을 순서를 정해 둔 게임. order는 뽑히는 순서대로: 사람마다 두 장씩, 딜러 두 장, 그 뒤 받는 카드.
function setup(order, { n = 1, bets = [100] } = {}) {
  const g = new BlackjackGame({ numPlayers: n, rng: mulberry32(1), humans: [...Array(n).keys()] });
  const C = deck();
  const top = order.map(C);
  g.shoe = [...g.shoe.filter((id) => !top.includes(id)), ...top.reverse()];
  assert.deepEqual(g.invariants(), []);
  bets.forEach((b, i) => assert.ok(g.bet(i, b).ok));
  return g;
}

t('카드 312장(6벌), 처음 칩 1000', () => {
  const g = new BlackjackGame({ numPlayers: 4, rng: mulberry32(2), humans: [] });
  assert.equal(CARD_COUNT, 312);
  assert.ok(g.players.every((p) => p.chips === START_CHIPS));
  assert.deepEqual(g.invariants(), []);
  assert.throws(() => new BlackjackGame({ numPlayers: 5 }));
});

t('점수: A는 11 또는 1, 그림 카드는 10, 가려진 카드는 세지 않는다', () => {
  const C = deck();
  assert.deepEqual(handValue([C(1), C(13)]), { total: 21, soft: true });
  assert.deepEqual(handValue([C(1), C(6), C(9)]), { total: 16, soft: false });
  assert.deepEqual(handValue([C(1), C(1), C(9)]), { total: 21, soft: true });
  assert.deepEqual(handValue([C(11), C(12), C(5)]), { total: 25, soft: false });
  assert.equal(handValue([C(10), -1]).total, 10);
});

t('칩 걸기: 10 단위, 10~500, 가진 만큼만, 차례대로', () => {
  const g = new BlackjackGame({ numPlayers: 2, rng: mulberry32(3), humans: [0, 1] });
  for (const bad of [0, 5, 15, 510, -10, 1.5, '100', null, NaN]) assert.equal(g.bet(0, bad).ok, false);
  assert.equal(g.bet(1, 100).ok, false, '남의 차례');
  assert.equal(g.hit(0).ok, false, '걸기 전에는 못 받는다');
  assert.ok(g.bet(0, 100).ok);
  assert.equal(g.players[0].chips, 900);
  assert.equal(g.phase, 'bet');
  assert.ok(g.bet(1, 500).ok);
  assert.equal(g.phase === 'play' || g.phase === 'done', true);
  assert.deepEqual(g.invariants(), []);
});

t('이기면 건 칩만큼 딴다, 지면 잃는다, 같으면 돌려받는다', () => {
  let g = setup([10, 9, 10, 8]); // 나 19, 딜러 18
  assert.ok(g.stand(0).ok);
  assert.equal(g.phase, 'done');
  assert.equal(g.players[0].hands[0].result, 'win');
  assert.equal(g.players[0].chips, 1100);
  g = setup([10, 7, 10, 8]); // 나 17, 딜러 18
  g.stand(0);
  assert.equal(g.players[0].hands[0].result, 'lose');
  assert.equal(g.players[0].chips, 900);
  g = setup([10, 8, 10, 8]);
  g.stand(0);
  assert.equal(g.players[0].hands[0].result, 'push');
  assert.equal(g.players[0].chips, 1000);
});

t('21을 넘으면 버스트, 딜러가 넘으면 남은 사람이 이긴다', () => {
  let g = setup([10, 6, 10, 7, 10]); // 16에서 10을 받아 26
  assert.ok(g.hit(0).ok);
  assert.equal(g.players[0].hands[0].result, 'bust');
  assert.equal(g.players[0].chips, 900);
  assert.equal(g.dealer.cards.length, 2, '모두 버스트면 딜러는 더 받지 않는다');
  g = setup([10, 3, 10, 6, 10]); // 나 13 스탠드, 딜러 16 + 10 = 26
  g.stand(0);
  assert.equal(handValue(g.dealer.cards).total, 26);
  assert.equal(g.players[0].hands[0].result, 'win');
});

t('딜러는 17 미만이면 받고, 17 이상(A가 낀 17도)에서 멈춘다', () => {
  let g = setup([10, 8, 2, 3, 4, 5, 10]); // 딜러 5 → 9 → 14 → 24
  g.stand(0);
  assert.equal(g.dealer.cards.length, 5);
  g = setup([10, 8, 1, 6, 10]); // 딜러 A+6 = 17에서 멈춤
  g.stand(0);
  assert.equal(g.dealer.cards.length, 2);
  assert.equal(g.players[0].hands[0].result, 'win');
});

t('블랙잭은 1.5배, 딜러도 블랙잭이면 비긴다', () => {
  let g = setup([1, 13, 10, 9]);
  assert.equal(g.phase, 'done', '받자마자 끝난다');
  assert.equal(g.players[0].hands[0].result, 'blackjack');
  assert.equal(g.players[0].chips, 1150);
  g = setup([1, 13, 1, 12]);
  assert.equal(g.players[0].hands[0].result, 'push');
  assert.equal(g.players[0].chips, 1000);
  g = setup([10, 9, 1, 12]); // 딜러만 블랙잭: 둘 틈 없이 진다
  assert.equal(g.phase, 'done');
  assert.equal(g.players[0].hands[0].result, 'lose');
});

t('더블: 처음 두 장에서만, 칩을 두 배로 걸고 한 장만 받는다', () => {
  const g = setup([5, 6, 10, 7, 10]); // 11 → 21, 딜러 17
  assert.equal(g.options(0).double, true);
  assert.ok(g.double(0).ok);
  assert.equal(g.phase, 'done');
  assert.equal(g.players[0].hands[0].cards.length, 3);
  assert.equal(g.players[0].chips, 1200);
  const h = setup([5, 3, 10, 7, 2, 10]);
  h.hit(0);
  assert.equal(h.double(0).ok, false, '세 장이면 안 된다');
  const poor = setup([5, 6, 10, 7, 10], { bets: [500] });
  poor.players[0].chips = 100;
  assert.equal(poor.double(0).ok, false, '칩이 모자라면 안 된다');
});

t('스플릿: 같은 값 두 장을 두 손으로, 각 손에 한 장씩 더', () => {
  const g = setup([8, 8, 10, 7, 3, 2, 10, 10]); // 8+3, 8+2 → 각각 10을 받아 21, 20
  assert.equal(g.options(0).split, true);
  assert.ok(g.split(0).ok);
  const pl = g.players[0];
  assert.equal(pl.hands.length, 2);
  assert.equal(pl.chips, 800);
  assert.equal(pl.hand, 0);
  g.hit(0); // 11 + 10 = 21, 자동으로 다음 손
  assert.equal(pl.hand, 1);
  g.hit(0); // 10 + 10 = 20
  g.stand(0);
  assert.equal(g.phase, 'done');
  assert.deepEqual(pl.hands.map((x) => x.result), ['win', 'win']);
  assert.equal(pl.chips, 1200);
  assert.deepEqual(g.invariants(), []);
});

t('A 스플릿은 한 장씩만 받고, 21이 돼도 블랙잭이 아니다', () => {
  const g = setup([1, 1, 10, 7, 13, 5]);
  assert.ok(g.split(0).ok);
  assert.equal(g.phase, 'done');
  const [a, b] = g.players[0].hands;
  assert.equal(isNatural(a), false);
  assert.equal(a.result, 'win'); // 21 대 17, 건 만큼만
  assert.equal(b.result, 'lose'); // 16 대 17
  assert.equal(g.players[0].chips, 1000);
});

t('여럿이 할 때: 자리 순서대로 두고, 남의 차례에는 못 둔다', () => {
  const g = setup([10, 5, 9, 9, 10, 7, 2], { n: 2, bets: [100, 50] });
  assert.equal(g.current, 0);
  assert.equal(g.stand(1).ok, false);
  g.hit(0); // 15 + 2 = 17
  g.stand(0);
  assert.equal(g.current, 1);
  g.stand(1);
  assert.equal(g.phase, 'done');
  assert.equal(g.players[0].hands[0].result, 'push');
  assert.equal(g.players[1].hands[0].result, 'win');
});

t('다음 판: 카드는 버림 더미로, 칩이 떨어진 사람은 빠지고, 사람이 모두 빠지면 끝', () => {
  const g = setup([10, 7, 10, 8], { bets: [500] });
  g.players[0].chips = 0;
  g.stand(0);
  assert.equal(g.nextRound(5).ok, false);
  assert.ok(g.nextRound(0).ok);
  assert.equal(g.phase, 'gameOver');
  assert.equal(g.waitingFor(), -1);
  assert.deepEqual(g.invariants(), []);
  const h = setup([10, 9, 10, 8]);
  h.stand(0);
  h.nextRound(0);
  assert.equal(h.phase, 'bet');
  assert.equal(h.round, 2);
  assert.equal(h.discard.length, 4);
});

t('남에게는 딜러의 가려진 카드와 카드 더미가 보이지 않는다', () => {
  const g = setup([10, 6, 10, 7]);
  const v = g.viewFor(0);
  assert.equal(v.dealer.cards[1], -1);
  assert.ok(v.dealer.cards[0] >= 0);
  assert.ok(v.shoe.every((x) => x === -1));
  g.stand(0);
  assert.ok(g.viewFor(0).dealer.cards.every((x) => x >= 0), '끝나면 보인다');
});

t('저장했다 불러와도 같은 판', () => {
  const g = setup([8, 8, 10, 7, 3, 2]);
  g.split(0);
  const copy = new BlackjackGame({ numPlayers: 1, humans: [0] }).restore(g.serialize());
  assert.equal(copy.serialize(), g.serialize());
  assert.deepEqual(copy.invariants(), []);
});

t('AI 기본 전략: 16 대 10은 받고, 13 대 6은 멈추고, 11은 더블, 8 두 장은 가른다', () => {
  assert.equal(advise(setup([10, 6, 10, 7]), 0), 'hit');
  assert.equal(advise(setup([10, 3, 6, 7]), 0), 'stand');
  assert.equal(advise(setup([5, 6, 6, 7]), 0), 'double');
  assert.equal(advise(setup([8, 8, 10, 7]), 0), 'split');
  assert.equal(advise(setup([10, 10, 6, 7]), 0), 'stand', '10 두 장은 가르지 않는다');
  assert.equal(advise(setup([1, 7, 9, 7]), 0), 'hit', 'A+7 대 9');
  assert.equal(advise(setup([10, 6, 10, 7]), 0, 'easy'), 'hit');
});

for (const [level, n] of [['easy', 4], ['normal', 4], ['normal', 1]]) {
  let rounds = 0; let chips = 0; let seats = 0; const games = 40;
  for (let seed = 1; seed <= games; seed++) {
    const g = new BlackjackGame({ numPlayers: n, rng: mulberry32(seed * 7 + n), humans: [], aiLevel: level });
    let guard = 0;
    while (g.phase !== 'gameOver' && guard++ < 20000) {
      assert.ok(blackjackAiStep(g), `멈춤: ${g.phase}`);
      if (guard % 50 === 0) assert.deepEqual(g.invariants(), []);
    }
    assert.equal(g.phase, 'gameOver');
    assert.deepEqual(g.invariants(), []);
    rounds += g.round - 1;
    for (const pl of g.players) { chips += pl.chips; seats++; }
  }
  console.log(`블랙잭 ${level} ${n}인: ${games}/${games}판 종료, 평균 ${(rounds / games).toFixed(1)}판, 끝났을 때 평균 칩 ${(chips / seats).toFixed(0)}`);
}
console.log('블랙잭 테스트 통과');

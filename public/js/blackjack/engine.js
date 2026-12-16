// 블랙잭. 가짜 칩으로만 한다 (진짜 돈은 쓰지 않는다).
// 한 판: 칩 걸기(bet) → 카드 받기(play) → 딜러 차례와 정산(done) → 다음 판.
// 딜러는 17 이상에서 멈춘다. 블랙잭은 1.5배. 더블과 스플릿이 있다.
import { mulberry32, shuffle, AI_PERSONAS } from '../game.js';

export { mulberry32 };
export const DECKS = 6;
export const CARD_COUNT = DECKS * 52;
export const START_CHIPS = 1000;
export const MIN_BET = 10;
export const MAX_BET = 500;
export const MAX_HANDS = 4; // 스플릿으로 늘어날 수 있는 손의 수
export const AI_ROUNDS = 30; // 사람이 없는 판(관전·시험)은 이만큼 하고 끝낸다
export const RANK_LABEL = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
export const SUIT_KO = ['스페이드', '하트', '다이아', '클럽'];

export const validCard = (id) => Number.isInteger(id) && id >= 0 && id < CARD_COUNT;
export const rankOf = (id) => id % 13; // 0 = A, 12 = K
export const suitOf = (id) => Math.floor(id / 13) % 4;
export const cardValue = (id) => {
  const r = rankOf(id);
  return r === 0 ? 11 : r >= 9 ? 10 : r + 1;
};
// 손의 합. 가려진 카드(-1)는 세지 않는다. soft는 A를 11로 센 것이 남아 있다는 뜻.
export function handValue(cards) {
  let total = 0;
  let aces = 0;
  for (const id of cards) {
    if (id < 0) continue;
    total += cardValue(id);
    if (rankOf(id) === 0) aces++;
  }
  while (total > 21 && aces) {
    total -= 10;
    aces--;
  }
  return { total, soft: aces > 0 };
}
// 처음 두 장으로 21 (스플릿한 손은 블랙잭으로 치지 않는다)
export const isNatural = (hand) => hand.cards.length === 2 && !hand.split && handValue(hand.cards).total === 21;

const ok = { ok: true };
const fail = (error) => ({ ok: false, error });

export class BlackjackGame {
  constructor({ numPlayers = 1, rng = Math.random, humans = [0], aiLevel = 'normal', maxRounds = 0 } = {}) {
    if (!Number.isInteger(numPlayers) || numPlayers < 1 || numPlayers > 4) throw new Error('1~4인만 지원합니다.');
    this.rng = rng;
    this.variant = 'blackjack';
    this.n = numPlayers;
    this.shoe = shuffle(Array.from({ length: CARD_COUNT }, (_, i) => i), rng);
    this.discard = [];
    this.players = Array.from({ length: numPlayers }, (_, i) => ({
      id: i,
      name: humans.includes(i) ? '나' : AI_PERSONAS[i].name,
      avatar: humans.includes(i) ? '🙂' : AI_PERSONAS[i].avatar,
      isAI: !humans.includes(i),
      human: humans.includes(i), // 사람 자리인가 (끊겨서 AI가 대신 둬도 바뀌지 않는다)
      level: aiLevel,
      chips: START_CHIPS,
      bet: 0,
      lastBet: 0,
      hands: [], // { cards, bet, done, doubled, split, result, pay }
      hand: 0, // 지금 두는 손
      out: false, // 칩이 떨어져 빠졌는가
      net: 0, // 방금 판에서 따거나 잃은 칩
    }));
    this.dealer = { cards: [], hidden: true };
    this.phase = 'bet';
    this.current = 0;
    this.round = 1;
    this.winner = -1;
    this.maxRounds = maxRounds || (humans.length ? 0 : AI_ROUNDS);
    this.log = [];
    this.say(`게임 시작! ${this.name(0)}부터 칩을 겁니다.`);
  }

  serialize() {
    const { rng, ...data } = this;
    return JSON.stringify(data);
  }
  restore(json) {
    const rng = this.rng;
    Object.assign(this, JSON.parse(json));
    this.rng = rng;
    return this;
  }
  // 자리마다 보이는 것: 딜러의 가려진 카드와 카드 더미는 숨긴다
  viewFor() {
    const data = JSON.parse(this.serialize());
    data.shoe = data.shoe.map(() => -1);
    data.discard = data.discard.map(() => -1);
    if (data.dealer.hidden && data.dealer.cards.length > 1) data.dealer.cards[1] = -1;
    return data;
  }

  say(t) {
    this.log.push(t);
    if (this.log.length > 300) this.log.splice(0, this.log.length - 300);
  }
  name(p) { return this.players[p].name; }
  waitingFor() {
    if (this.phase === 'gameOver') return -1;
    if (this.phase !== 'done') return this.current;
    const i = this.players.findIndex((pl) => !pl.isAI); // 다음 판은 사람이 넘긴다
    return i < 0 ? 0 : i;
  }
  draw() {
    if (!this.shoe.length) {
      this.shoe = shuffle(this.discard, this.rng);
      this.discard = [];
    }
    return this.shoe.pop();
  }
  activeHand(p) {
    const pl = this.players[p];
    if (this.phase !== 'play' || this.current !== p || !pl) return null;
    const hand = pl.hands[pl.hand];
    return hand && !hand.done ? hand : null;
  }
  // 지금 할 수 있는 것 (화면과 AI가 쓴다)
  options(p) {
    const hand = this.activeHand(p);
    if (!hand) return { hit: false, stand: false, double: false, split: false };
    const pl = this.players[p];
    const two = hand.cards.length === 2;
    return {
      hit: true,
      stand: true,
      double: two && pl.chips >= hand.bet,
      split: two && cardValue(hand.cards[0]) === cardValue(hand.cards[1]) && pl.hands.length < MAX_HANDS && pl.chips >= hand.bet,
    };
  }

  // ---------------------------------------------------------- 칩 걸기

  bet(p, amount) {
    const pl = this.players[p];
    if (this.phase !== 'bet' || this.current !== p || !pl || pl.out) return fail('지금은 칩을 걸 수 없습니다.');
    if (!Number.isInteger(amount) || amount < MIN_BET || amount % 10 !== 0) return fail(`칩은 ${MIN_BET}부터 10 단위로 겁니다.`);
    if (amount > MAX_BET) return fail(`한 판에 ${MAX_BET}칩까지 걸 수 있습니다.`);
    if (amount > pl.chips) return fail('칩이 모자랍니다.');
    pl.chips -= amount;
    pl.bet = amount;
    pl.lastBet = amount;
    this.say(`${pl.name}: ${amount}칩을 걸었습니다.`);
    const next = this.players.findIndex((q, i) => i > p && !q.out);
    if (next >= 0) this.current = next;
    else this.deal();
    return ok;
  }

  deal() {
    for (const pl of this.players) {
      if (pl.out) continue;
      pl.hands = [{ cards: [this.draw(), this.draw()], bet: pl.bet, done: false, doubled: false, split: false, result: null, pay: 0 }];
      pl.hand = 0;
      if (isNatural(pl.hands[0])) pl.hands[0].done = true;
    }
    this.dealer = { cards: [this.draw(), this.draw()], hidden: true };
    this.phase = 'play';
    // 딜러가 처음 두 장으로 21이면 바로 끝난다
    if (handValue(this.dealer.cards).total === 21) return this.finishRound();
    return this.advance();
  }

  // 다음에 둘 손을 찾는다. 없으면 딜러 차례로 넘어간다.
  advance() {
    for (let i = 0; i < this.n; i++) {
      const pl = this.players[i];
      if (pl.out) continue;
      const idx = pl.hands.findIndex((hd) => !hd.done);
      if (idx >= 0) {
        this.current = i;
        pl.hand = idx;
        return;
      }
    }
    this.finishRound();
  }

  // ---------------------------------------------------------- 카드 받기

  hit(p) {
    const hand = this.activeHand(p);
    if (!hand) return fail('지금은 내 차례가 아닙니다.');
    hand.cards.push(this.draw());
    if (handValue(hand.cards).total >= 21) hand.done = true;
    this.advance();
    return ok;
  }
  stand(p) {
    const hand = this.activeHand(p);
    if (!hand) return fail('지금은 내 차례가 아닙니다.');
    hand.done = true;
    this.advance();
    return ok;
  }
  // 건 칩을 두 배로 올리고 카드를 딱 한 장만 더 받는다
  double(p) {
    const hand = this.activeHand(p);
    if (!hand) return fail('지금은 내 차례가 아닙니다.');
    if (!this.options(p).double) return fail(hand.cards.length === 2 ? '칩이 모자랍니다.' : '더블은 처음 두 장일 때만 됩니다.');
    this.players[p].chips -= hand.bet;
    hand.bet *= 2;
    hand.doubled = true;
    hand.cards.push(this.draw());
    hand.done = true;
    this.advance();
    return ok;
  }
  // 같은 값 두 장을 두 손으로 가른다. 같은 칩을 한 번 더 건다. A를 가르면 한 장씩만 받는다.
  split(p) {
    const hand = this.activeHand(p);
    if (!hand) return fail('지금은 내 차례가 아닙니다.');
    if (!this.options(p).split) return fail('지금은 스플릿을 할 수 없습니다.');
    const pl = this.players[p];
    pl.chips -= hand.bet;
    const [a, b] = hand.cards;
    const aces = rankOf(a) === 0;
    hand.cards = [a, this.draw()];
    hand.split = true;
    const other = { cards: [b, this.draw()], bet: hand.bet, done: false, doubled: false, split: true, result: null, pay: 0 };
    pl.hands.splice(pl.hand + 1, 0, other);
    for (const hd of [hand, other]) if (aces || handValue(hd.cards).total === 21) hd.done = true;
    this.advance();
    return ok;
  }

  // ---------------------------------------------------------- 딜러와 정산

  finishRound() {
    const d = this.dealer;
    d.hidden = false;
    const dealerBJ = d.cards.length === 2 && handValue(d.cards).total === 21;
    const live = this.players.some((pl) => !pl.out && pl.hands.some((hd) => handValue(hd.cards).total <= 21 && !isNatural(hd)));
    if (live && !dealerBJ) while (handValue(d.cards).total < 17) d.cards.push(this.draw());
    const dv = handValue(d.cards).total;
    this.say(`딜러: ${dealerBJ ? '블랙잭' : dv > 21 ? `${dv} 버스트` : dv}`);
    for (const pl of this.players) {
      if (pl.out) continue;
      let net = 0;
      for (const hd of pl.hands) {
        const v = handValue(hd.cards).total;
        const natural = isNatural(hd);
        if (v > 21) [hd.result, hd.pay] = ['bust', 0];
        else if (natural && !dealerBJ) [hd.result, hd.pay] = ['blackjack', hd.bet + hd.bet * 1.5];
        else if (dealerBJ) [hd.result, hd.pay] = natural ? ['push', hd.bet] : ['lose', 0];
        else if (dv > 21 || v > dv) [hd.result, hd.pay] = ['win', hd.bet * 2];
        else if (v === dv) [hd.result, hd.pay] = ['push', hd.bet];
        else [hd.result, hd.pay] = ['lose', 0];
        pl.chips += hd.pay;
        net += hd.pay - hd.bet;
      }
      pl.net = net;
      this.say(`  ${pl.name} ${net > 0 ? `+${net}` : net < 0 ? `−${-net}` : '±0'} (칩 ${pl.chips})`);
    }
    this.phase = 'done';
  }

  // 다음 판으로. 누구든 넘길 수 있다.
  nextRound(p) {
    if (this.phase !== 'done' || !Number.isInteger(p) || !this.players[p]) return fail('지금은 넘길 수 없습니다.');
    for (const pl of this.players) {
      for (const hd of pl.hands) this.discard.push(...hd.cards);
      pl.hands = [];
      pl.hand = 0;
      pl.bet = 0;
      if (!pl.out && pl.chips < MIN_BET) {
        pl.out = true;
        this.say(`${pl.name}: 칩이 떨어졌습니다.`);
      }
    }
    this.discard.push(...this.dealer.cards);
    this.dealer = { cards: [], hidden: true };
    this.round++;
    const seats = this.players.filter((pl) => pl.human);
    const over = (seats.length ? seats : this.players).every((pl) => pl.out) || (this.maxRounds > 0 && this.round > this.maxRounds);
    if (over) {
      this.phase = 'gameOver';
      this.winner = this.players.reduce((best, pl, i) => (pl.chips > this.players[best].chips ? i : best), 0);
      this.say(`게임 끝! 칩이 가장 많은 사람은 ${this.name(this.winner)}입니다.`);
      return ok;
    }
    if (this.shoe.length < CARD_COUNT / 4) {
      this.shoe = shuffle([...this.shoe, ...this.discard], this.rng);
      this.discard = [];
      this.say('카드를 다시 섞었습니다.');
    }
    this.phase = 'bet';
    this.current = this.players.findIndex((pl) => !pl.out);
    return ok;
  }

  // 시험용: 카드와 칩이 맞는지 본다. 문제가 없으면 빈 배열.
  invariants() {
    const errs = [];
    const all = [...this.shoe, ...this.discard, ...this.dealer.cards, ...this.players.flatMap((pl) => pl.hands.flatMap((hd) => hd.cards))];
    if (all.length !== CARD_COUNT || new Set(all).size !== CARD_COUNT || !all.every(validCard)) errs.push('카드 수가 맞지 않습니다');
    for (const pl of this.players) if (!Number.isInteger(pl.chips) || pl.chips < 0) errs.push(`${pl.name}의 칩이 이상합니다`);
    return errs;
  }
}

// 도시와 기사 규칙 테스트
import assert from 'node:assert/strict';
import { mulberry32, RES } from '../public/js/game.js';
import { CitiesKnightsGame, ALL, BARBARIAN_STEPS } from '../public/js/cities-knights.js';
import { aiStep } from '../public/js/ai.js';

const t = (name, fn) => { fn(); console.log(`ok   ${name}`); };
// 준비 단계를 AI로 끝낸 판. 그 뒤로는 테스트가 직접 움직인다.
function ready(seed = 3, n = 3) {
  const g = new CitiesKnightsGame({ numPlayers: n, rng: mulberry32(seed), humans: [] });
  while (g.phase.startsWith('setup')) aiStep(g);
  return g;
}
const give = (g, p, cards) => { for (const [r, c] of Object.entries(cards)) { g.players[p].res[r] += c; g.bank[r] -= c; } };
const diceFor = (num) => (num <= 7 ? [1, num - 1] : [6, num - 6]);
const drain = (g) => { while (g.phase === 'pending' || g.phase === 'discard') assert.ok(aiStep(g)); };
const cityOf = (g, p) => g.ownVertices(p, 'city')[0];
// p의 도로에 닿은 빈 교차점에 기사를 세운다
function knight(g, p, level = 1, active = false) {
  const v = g.knightSpots(p)[0];
  g.knights[v] = { owner: p, level, active, activatedOn: -1, promotedOn: -1 };
  g.players[p].pieces[`k${level}`]--;
  return v;
}

t('준비: 두 번째에는 도시를 놓고, 목표는 13점', () => {
  const g = ready();
  assert.equal(g.targetVP, 13);
  g.players.forEach((pl, i) => {
    assert.equal(g.ownVertices(i, 'settlement').length, 1);
    assert.equal(g.ownVertices(i, 'city').length, 1);
    assert.equal(g.publicVP(i), 3);
  });
  assert.deepEqual(g.invariants(), []);
});

t('생산: 도시는 숲·목장·산에서 자원 1장과 상품 1장을 받는다', () => {
  const g = ready();
  const p = g.current;
  const hex = g.board.hexes.find((h) => h.terrain === 'lumber' && h.id !== g.robber);
  for (const v of Object.keys(g.buildings)) delete g.buildings[v];
  g.buildings[hex.vertices[0]] = { owner: p, type: 'city' };
  const before = { ...g.players[p].res };
  assert.ok(g.roll(p, diceFor(hex.num), 'ship').ok);
  drain(g);
  const got = (r) => g.players[p].res[r] - before[r];
  assert.ok(got('paper') >= 1);
  assert.equal(got('lumber'), got('paper'));
});

t('생산: 도시는 밭·언덕에서 자원 2장을 받는다', () => {
  const g = ready();
  const p = g.current;
  const hex = g.board.hexes.find((h) => h.terrain === 'grain' && h.id !== g.robber);
  for (const v of Object.keys(g.buildings)) delete g.buildings[v];
  g.buildings[hex.vertices[0]] = { owner: p, type: 'city' };
  const before = g.players[p].res.grain;
  g.roll(p, diceFor(hex.num), 'ship');
  drain(g);
  assert.ok(g.players[p].res.grain - before >= 2);
  assert.equal((g.players[p].res.grain - before) % 2, 0);
});

t('7: 첫 습격 전에는 도둑이 움직이지 않고, 성벽은 손패 한도를 2장 늘린다', () => {
  const g = ready();
  const p = g.current;
  const robber = g.robber;
  for (const r of ALL) { g.bank[r] += g.players[p].res[r]; g.players[p].res[r] = 0; }
  give(g, p, { brick: 5, grain: 4 }); // 9장
  g.walls[cityOf(g, p)] = true;
  g.players[p].pieces.wall--;
  assert.equal(g.handLimit(p), 9);
  g.roll(p, [3, 4], 'trade');
  assert.equal(g.pendingDiscard[p], undefined, '한도 9장이라 버리지 않는다');
  drain(g);
  assert.equal(g.phase, 'main');
  assert.equal(g.robber, robber);
  assert.equal(g.moveRobber(p, (robber + 1) % g.board.hexes.length).ok, false);
});

t('7: 상품도 손패로 세고 절반을 버린다', () => {
  const g = ready();
  const p = g.current;
  for (const r of ALL) { g.bank[r] += g.players[p].res[r]; g.players[p].res[r] = 0; }
  give(g, p, { brick: 4, paper: 3, coin: 2 }); // 9장
  g.roll(p, [3, 4], 'trade');
  assert.equal(g.pendingDiscard[p], 4);
  assert.equal(g.discard(p, { brick: 2, paper: 1 }).ok, false);
  assert.ok(g.discard(p, { brick: 2, paper: 1, coin: 1 }).ok);
  assert.equal(g.cards(p), 5);
  assert.deepEqual(g.invariants(), []);
});

t('야만인: 배가 7칸 오면 습격하고, 지면 기사가 가장 약한 사람이 도시를 잃는다', () => {
  const g = ready();
  const p = g.current;
  g.barbarian = BARBARIAN_STEPS - 1;
  const strong = (p + 1) % g.n;
  const v = knight(g, strong, 1, true);
  const cities = g.barbarianStrength();
  assert.ok(cities > g.defenseStrength());
  g.roll(p, [1, 2], 'ship');
  drain(g);
  assert.equal(g.attacks, 1);
  assert.equal(g.barbarian, 0);
  assert.equal(g.ownVertices(strong, 'city').length, 1, '기사를 깨워 둔 사람은 도시를 지킨다');
  for (let i = 0; i < g.n; i++) if (i !== strong) assert.equal(g.ownVertices(i, 'city').length, 0);
  assert.equal(g.knights[v].active, false, '습격 뒤 모든 기사가 잠든다');
  assert.deepEqual(g.invariants(), []);
});

t('야만인: 막으면 가장 센 한 사람이 수호자 승점 1점, 동점이면 진보 카드', () => {
  const g = ready();
  const p = g.current;
  g.barbarian = BARBARIAN_STEPS - 1;
  knight(g, p, 3, true);
  const vp = g.publicVP(p);
  g.roll(p, [1, 2], 'ship');
  drain(g);
  assert.equal(g.players[p].defender, 1);
  assert.equal(g.publicVP(p), vp + 1);

  const g2 = ready(5);
  const a = g2.current;
  const b = (a + 1) % g2.n;
  g2.barbarian = BARBARIAN_STEPS - 1;
  knight(g2, a, 2, true);
  knight(g2, b, 2, true);
  const cardsOf = (i) => g2.players[i].progress.length + g2.players[i].vp.length;
  const before = [cardsOf(a), cardsOf(b)];
  g2.roll(a, [1, 2], 'ship');
  drain(g2);
  assert.equal(g2.players[a].defender + g2.players[b].defender, 0);
  assert.deepEqual([cardsOf(a), cardsOf(b)], [before[0] + 1, before[1] + 1]);
  assert.deepEqual(g2.invariants(), []);
});

t('도시 발전: 단계만큼 상품을 내고, 4단계에 대도시, 5단계가 빼앗는다', () => {
  const g = ready();
  const p = g.current;
  g.roll(p, [1, 2], 'trade');
  drain(g);
  give(g, p, { cloth: 10 });
  assert.equal(g.improve(p, 'science').ok, false, '종이가 없으면 과학은 못 올린다');
  for (let level = 1; level <= 4; level++) {
    const had = g.players[p].res.cloth;
    assert.ok(g.improve(p, 'trade').ok);
    assert.equal(had - g.players[p].res.cloth, level);
  }
  drain(g);
  assert.equal(g.metro.trade.owner, p);
  assert.equal(g.publicVP(p), 3 + 2);
  // 다른 사람이 5단계에 먼저 오르면 대도시를 가져간다
  const q = (p + 1) % g.n;
  g.players[q].imp.trade = 4;
  g.endTurn(p);
  assert.equal(g.current, q);
  g.roll(q, [1, 2], 'politics');
  drain(g);
  give(g, q, { cloth: 5 - g.players[q].res.cloth > 0 ? 5 - g.players[q].res.cloth : 0 });
  assert.ok(g.improve(q, 'trade').ok);
  drain(g);
  assert.equal(g.metro.trade.owner, q);
  assert.equal(g.publicVP(p), 3);
  assert.deepEqual(g.invariants(), []);
});

t('진보 카드: 성문 색이 맞고 빨간 주사위가 (단계+1) 이하일 때만 뽑는다', () => {
  const count = (g, i) => g.players[i].progress.length + g.players[i].vp.length;
  const g = ready();
  const p = g.current;
  g.players[p].imp.science = 1; // 빨간 주사위 1~2
  g.roll(p, [3, 1], 'science');
  drain(g);
  assert.equal(count(g, p), 0);
  const g2 = ready();
  g2.players[p].imp.science = 1;
  g2.roll(p, [2, 1], 'science');
  drain(g2);
  assert.equal(count(g2, p), 1);
  const g3 = ready();
  g3.players[p].imp.science = 1;
  g3.roll(p, [2, 1], 'trade');
  drain(g3);
  assert.equal(count(g3, p), 0);
});

t('기사: 모집·깨우기·승급 비용과 제한', () => {
  const g = ready();
  const p = g.current;
  g.roll(p, [1, 2], 'trade');
  drain(g);
  give(g, p, { wool: 4, ore: 4, grain: 2 });
  const v = g.knightSpots(p)[0];
  const hand = () => g.cards(p);
  let had = hand();
  assert.ok(g.buildKnight(p, v).ok);
  assert.equal(had - hand(), 2);
  assert.equal(g.knights[v].active, false);
  assert.equal(g.activeStrength(p), 0);
  assert.ok(g.activateKnight(p, v).ok);
  assert.equal(g.activeStrength(p), 1);
  assert.equal(g.knightMoves(p, v).length, 0, '이번 턴에 깨운 기사는 움직이지 못한다');
  assert.ok(g.promoteKnight(p, v).ok);
  assert.equal(g.knights[v].level, 2);
  assert.equal(g.promoteKnight(p, v).ok, false, '한 턴에 한 번만 올린다');
  g.knights[v].promotedOn = -1;
  assert.equal(g.promoteKnight(p, v).ok, false, '3단계는 요새(정치 3단계)가 있어야 한다');
  g.players[p].imp.politics = 3;
  assert.ok(g.promoteKnight(p, v).ok);
  assert.equal(g.activeStrength(p), 3);
  assert.deepEqual(g.invariants(), []);
});

t('기사: 상대 기사는 도로를 끊고, 센 기사는 약한 기사를 밀어낸다', () => {
  const g = ready();
  const p = g.current;
  // p의 도로 3칸을 일렬로 깐다: a - b - c - d
  for (const e of Object.keys(g.roads)) delete g.roads[e];
  const E = Object.values(g.board.edges);
  let path = null;
  for (const e1 of E) {
    for (const e2 of E) {
      if (e2 === e1 || (e2.a !== e1.b && e2.b !== e1.b)) continue;
      const c = e2.a === e1.b ? e2.b : e2.a;
      const e3 = E.find((x) => x !== e2 && x !== e1 && (x.a === c || x.b === c) && x.a !== e1.a && x.b !== e1.a);
      const d = e3 && (e3.a === c ? e3.b : e3.a);
      if (e3 && [e1.a, e1.b, c, d].every((v) => !g.buildings[v])) { path = { edges: [e1, e2, e3], a: e1.a, b: e1.b, c, d }; break; }
    }
    if (path) break;
  }
  assert.ok(path);
  path.edges.forEach((e) => (g.roads[e.id] = p));
  g.updateLongest();
  assert.equal(g.players[p].longestRoad, 3);
  const q = (p + 1) % g.n;
  g.knights[path.b] = { owner: q, level: 1, active: true, activatedOn: -1, promotedOn: -1 };
  g.updateLongest();
  assert.equal(g.players[p].longestRoad, 2, '상대 기사가 길을 끊는다');
  // p의 센 기사가 a에서 b로 가서 밀어낸다
  g.roll(p, [1, 2], 'trade');
  drain(g);
  g.knights[path.a] = { owner: p, level: 2, active: true, activatedOn: -1, promotedOn: -1 };
  assert.ok(g.knightMoves(p, path.a).includes(path.b));
  assert.ok(g.moveKnight(p, path.a, path.b).ok);
  drain(g);
  assert.equal(g.knights[path.b].owner, p);
  assert.equal(g.knights[path.b].active, false, '움직인 기사는 잠든다');
  assert.equal(g.knights[path.a], undefined);
  assert.equal(Object.values(g.knights).filter((k) => k.owner === q).length, 0, '갈 곳 없는 기사는 판에서 내려간다');
  g.updateLongest();
  assert.equal(g.players[p].longestRoad, 3);
});

t('거래: 상인 조합(교역 3단계)은 상품을 2:1로 바꾼다', () => {
  const g = ready();
  const p = g.current;
  g.roll(p, [1, 2], 'trade');
  drain(g);
  give(g, p, { paper: 2 });
  assert.ok(g.tradeRatio(p, 'paper') >= 3);
  assert.equal(g.bankTrade(p, 'paper', 'brick').ok, false);
  g.players[p].imp.trade = 3;
  assert.equal(g.tradeRatio(p, 'paper'), 2);
  assert.ok(g.bankTrade(p, 'paper', 'brick').ok);
  assert.deepEqual(g.invariants(), []);
});

t('진보 카드 사용: 조건이 안 맞으면 카드가 그대로 남는다', () => {
  const g = ready();
  const p = g.current;
  const take = (card) => {
    const deck = g.decks.politics.includes(card) ? g.decks.politics : g.decks.trade.includes(card) ? g.decks.trade : g.decks.science;
    deck.splice(deck.indexOf(card), 1);
    g.players[p].progress.push(card);
  };
  take('bishop'); take('irrigation'); take('resourceMonopoly');
  assert.equal(g.playProgress(p, 'irrigation').ok, false, '주사위 전에는 못 쓴다');
  g.roll(p, [1, 2], 'trade');
  drain(g);
  assert.equal(g.playProgress(p, 'bishop').ok, false, '첫 습격 전에는 주교를 못 쓴다');
  assert.ok(g.players[p].progress.includes('bishop'));
  const q = (p + 1) % g.n;
  give(g, q, { ore: 3 });
  const had = g.players[p].res.ore;
  assert.ok(g.playProgress(p, 'resourceMonopoly', { r: 'ore' }).ok);
  assert.ok(g.players[p].res.ore - had >= 2);
  assert.equal(g.players[q].res.ore >= 1, true, '한 사람에게서 2장까지만 가져온다');
  assert.equal(g.players[p].progress.includes('resourceMonopoly'), false);
  assert.deepEqual(g.invariants(), []);
});

t('저장했다가 불러와도 같은 게임이 끝까지 진행된다', () => {
  const play = (g, steps) => { for (let i = 0; i < steps && g.phase !== 'gameOver'; i++) aiStep(g); return g; };
  const a = play(new CitiesKnightsGame({ numPlayers: 4, rng: mulberry32(77), humans: [] }), 300);
  const b = new CitiesKnightsGame({ numPlayers: 4, rng: mulberry32(1), humans: [] }).restore(a.serialize());
  assert.equal(b.serialize(), a.serialize());
  b.rng = mulberry32(9);
  play(b, 40000);
  assert.equal(b.phase, 'gameOver');
  assert.deepEqual(b.invariants(), []);
  assert.ok(RES.length === 5);
});

console.log('도시와 기사 규칙 테스트 통과');

// 상품도 플레이어끼리 주고받는다
{
  const { aiEvaluateTrade } = await import('../public/js/ai.js');
  const g = ready();
  const p = g.current;
  const q = (p + 1) % g.n;
  g.roll(p, [1, 2], 'trade');
  drain(g);
  for (const i of [p, q]) for (const r of ALL) { g.bank[r] += g.players[i].res[r]; g.players[i].res[r] = 0; }
  give(g, p, { brick: 2 });
  give(g, q, { paper: 1 });
  assert.equal(g.playerTrade(p, q, { brick: 1 }, { paper: 2 }).ok, false, '없는 상품은 못 준다');
  assert.ok(g.playerTrade(p, q, { brick: 1 }, { paper: 1 }).ok);
  assert.equal(g.players[p].res.paper, 1);
  assert.equal(g.players[q].res.paper, 0);
  assert.deepEqual(g.invariants(), []);
  // AI는 다음 발전에 꼭 필요한 상품을 같은 장수로는 내주지 않는다
  for (const i of [p, q]) for (const r of ALL) { g.bank[r] += g.players[i].res[r]; g.players[i].res[r] = 0; }
  g.players[q].imp = { trade: 0, politics: 0, science: 0 };
  give(g, q, { cloth: 1 });
  give(g, p, { brick: 1 });
  assert.equal(aiEvaluateTrade(g, q, p, { brick: 1 }, { cloth: 1 }), false);
  console.log('ok   거래: 상품도 플레이어끼리 주고받는다');
}

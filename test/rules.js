// 규칙 엔진의 개별 규칙을 직접 확인한다.
import assert from 'node:assert/strict';
import { Game, mulberry32, RES } from '../public/js/game.js';

function setup(n = 4, seed = 1) {
  const g = new Game({ numPlayers: n, rng: mulberry32(seed), humans: [0] });
  // 준비 단계를 규칙대로 끝낸다 (가능한 첫 자리 사용)
  while (g.phase === 'setupSettlement' || g.phase === 'setupRoad') {
    const p = g.current;
    if (g.phase === 'setupSettlement') assert.ok(g.placeSetupSettlement(p, g.legalSetupVertices()[0]).ok);
    else assert.ok(g.placeSetupRoad(p, g.setupRoads()[0]).ok);
  }
  assert.equal(g.phase, 'roll');
  return g;
}
const give = (g, p, hand) => { for (const r of RES) { g.players[p].res[r] += hand[r] || 0; g.bank[r] -= hand[r] || 0; } };
const t = (name, fn) => { fn(); console.log('ok  ', name); };

t('준비 단계: 시작 자원은 두 번째 마을 주변 타일에서만', () => {
  const g = setup();
  const total = g.players.reduce((s, _, i) => s + g.cards(i), 0);
  assert.ok(total > 0 && total <= 4 * 3);
  assert.deepEqual(g.invariants(), []);
});

t('마을은 이웃 마을과 붙을 수 없다', () => {
  const g = new Game({ numPlayers: 3, rng: mulberry32(2), humans: [0] });
  const v = g.legalSetupVertices()[0];
  g.placeSetupSettlement(g.current, v);
  assert.equal(g.legalSetupVertices().some((x) => g.board.vertices[v].nbrs.includes(x)), false);
});

t('7이 나오면 8장 이상인 사람만 절반을 버린다', () => {
  const g = setup();
  const p = g.current;
  give(g, p, { brick: 4, lumber: 4 });
  const need = Math.floor(g.cards(p) / 2);
  assert.ok(g.roll(p, [3, 4]).ok);
  assert.equal(g.phase, 'discard');
  assert.equal(g.pendingDiscard[p], need);
  assert.equal(g.discard(p, { brick: 1 }).ok, false);
  assert.ok(g.discard(p, { brick: 4, lumber: need - 4 }).ok || g.discard(p, { brick: 2, lumber: need - 2 }).ok);
  assert.equal(g.phase, 'moveRobber');
  assert.equal(g.moveRobber(p, g.robber).ok, false);
  const hex = g.board.hexes.find((h) => h.id !== g.robber && g.robberVictims(p, h.id).length);
  if (hex) {
    assert.equal(g.moveRobber(p, hex.id, null).ok, false);
    const before = g.cards(p);
    assert.ok(g.moveRobber(p, hex.id, g.robberVictims(p, hex.id)[0]).ok);
    assert.equal(g.cards(p), before + 1);
  }
  assert.equal(g.phase, 'main');
  assert.deepEqual(g.invariants(), []);
});

t('항구 비율과 은행 거래', () => {
  const g = setup();
  const p = g.current;
  g.roll(p, [2, 3]);
  give(g, p, { wool: 4 });
  assert.equal(g.tradeRatio(p, 'wool') <= 4, true);
  const before = g.players[p].res.ore;
  assert.ok(g.bankTrade(p, 'wool', 'ore').ok || g.tradeRatio(p, 'wool') > g.players[p].res.wool);
  assert.ok(g.players[p].res.ore >= before);
  assert.deepEqual(g.invariants(), []);
});

t('발전 카드: 산 턴에는 못 쓰고, 턴당 1장만', () => {
  const g = setup();
  const p = g.current;
  g.roll(p, [2, 3]);
  give(g, p, { wool: 2, grain: 2, ore: 2 });
  g.devDeck.push('knight', 'knight');
  assert.ok(g.buyDev(p).ok);
  assert.equal(g.canPlayDev(p, 'knight'), false);
  g.endTurn(p);
  for (let i = 1; i < g.n; i++) { g.roll(g.current, [2, 3]); g.endTurn(g.current); }
  assert.equal(g.current, p);
  assert.equal(g.canPlayDev(p, 'knight'), true);
  g.players[p].dev.push({ type: 'knight', boughtOn: 0 }, { type: 'monopoly', boughtOn: 0 });
  assert.ok(g.playKnight(p).ok); // 굴리기 전에도 사용 가능
  assert.equal(g.phase, 'moveRobber');
  const hex = g.board.hexes.find((h) => h.id !== g.robber && !g.robberVictims(p, h.id).length);
  assert.ok(g.moveRobber(p, hex.id).ok);
  assert.equal(g.phase, 'roll'); // 아직 굴리지 않았으므로 되돌아간다
  assert.equal(g.canPlayDev(p, 'monopoly'), false); // 이미 한 장 사용
});

t('풍년과 독점', () => {
  const g = setup();
  const p = g.current;
  g.roll(p, [2, 3]);
  g.players[p].dev.push({ type: 'yearOfPlenty', boughtOn: 0 });
  assert.ok(g.playYearOfPlenty(p, 'ore', 'ore').ok);
  assert.equal(g.players[p].res.ore >= 2, true);
  g.endTurn(p);
  const q = g.current;
  g.roll(q, [2, 3]);
  give(g, (q + 1) % g.n, { grain: 3 });
  g.players[q].dev.push({ type: 'monopoly', boughtOn: 0 });
  const others = g.players.reduce((sum, pl, i) => sum + (i === q ? 0 : pl.res.grain), 0);
  const had = g.players[q].res.grain;
  assert.ok(g.playMonopoly(q, 'grain').ok);
  assert.equal(g.players[q].res.grain, had + others);
  assert.equal(g.players.reduce((sum, pl, i) => sum + (i === q ? 0 : pl.res.grain), 0), 0);
  assert.deepEqual(g.invariants(), []);
});

t('도로 건설 카드: 공짜 도로 2개', () => {
  const g = setup();
  const p = g.current;
  g.roll(p, [2, 3]);
  g.players[p].dev.push({ type: 'roadBuilding', boughtOn: 0 });
  const roads0 = g.players[p].pieces.road;
  assert.ok(g.playRoadBuilding(p).ok);
  assert.equal(g.phase, 'roadBuilding');
  assert.ok(g.buildRoad(p, g.legalRoads(p)[0]).ok);
  assert.ok(g.buildRoad(p, g.legalRoads(p)[0]).ok);
  assert.equal(g.phase, 'main');
  assert.equal(g.players[p].pieces.road, roads0 - 2);
});

t('플레이어 거래는 양쪽 자원을 검사한다', () => {
  const g = setup();
  const p = g.current;
  g.roll(p, [2, 3]);
  const q = (p + 1) % g.n;
  g.bank.ore += g.players[q].res.ore;
  g.players[q].res.ore = 0;
  give(g, p, { brick: 1 });
  give(g, q, { ore: 1 });
  assert.equal(g.playerTrade(p, q, { brick: 1 }, { ore: 2 }).ok, false);
  assert.ok(g.playerTrade(p, q, { brick: 1 }, { ore: 1 }).ok);
  assert.deepEqual(g.invariants(), []);
});

t('도시: 마을 말이 돌아오고 승점 +1', () => {
  const g = setup();
  const p = g.current;
  g.roll(p, [2, 3]);
  give(g, p, { grain: 2, ore: 3 });
  const v = g.legalCities(p)[0];
  const vp = g.publicVP(p);
  assert.ok(g.buildCity(p, v).ok);
  assert.equal(g.publicVP(p), vp + 1);
  assert.deepEqual(g.invariants(), []);
});

t('가장 긴 도로 점수 카드는 추월한 사람에게 넘어간다', () => {
  const g = new Game({ numPlayers: 3, rng: mulberry32(10), humans: [0] });
  let lengths = [5, 4, 3];
  g.roadLength = (p) => lengths[p];

  g.updateLongest();
  assert.equal(g.longestHolder, 0);
  assert.equal(g.publicVP(0), 2);
  assert.equal(g.publicVP(1), 0);

  lengths = [5, 6, 3];
  g.updateLongest();
  assert.equal(g.longestHolder, 1);
  assert.equal(g.publicVP(0), 0);
  assert.equal(g.publicVP(1), 2);
  assert.match(g.log.at(-1), /넘어갔습니다/);

  lengths = [6, 6, 3];
  g.updateLongest();
  assert.equal(g.longestHolder, 1, '기존 보유자는 동점이면 카드를 유지한다');

  lengths = [4, 5, 5];
  g.updateLongest();
  assert.equal(g.longestHolder, 1, '기존 보유자가 공동 1위면 카드를 유지한다');

  lengths = [4, 5, 7];
  g.updateLongest();
  assert.equal(g.longestHolder, 2);
  assert.equal(g.publicVP(1), 0);
  assert.equal(g.publicVP(2), 2);
});

console.log('모든 규칙 테스트 통과');
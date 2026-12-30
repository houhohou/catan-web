// 탐험가와 해적 「육지다!」 테스트: 공식 배치, 규칙, 방, AI끼리 끝까지 두기
import assert from 'node:assert/strict';
import { mulberry32, RES } from '../public/js/game.js';
import { ExplorersGame, buildExplorersBoard, EP_COSTS, EP_MOVE, EP_BOOST } from '../public/js/explorers.js';
import { aiStep } from '../public/js/ai.js';
import { createRooms } from '../server/rooms.js';

const t = (name, fn) => { fn(); console.log(`ok   ${name}`); };
const tally = (list) => list.reduce((m, x) => { m[x] = (m[x] || 0) + 1; return m; }, {});
const make = (n = 4, seed = 5) => new ExplorersGame({ numPlayers: n, rng: mulberry32(seed), humans: [] });
const give = (g, p, hand) => { for (const r of Object.keys(hand)) { g.players[p].res[r] += hand[r]; g.bank[r] -= hand[r]; } };
// 굴린 뒤(건설·거래 단계)의 판. 7이 아닌 눈으로 굴린다.
function rolled(n = 4, seed = 5) {
  const g = make(n, seed);
  assert.ok(g.roll(g.current, [1, 1]).ok);
  assert.equal(g.phase, 'main');
  return g;
}
const shipOf = (g, p) => g.ownShips(p)[0];

t('판: 시작 섬 15칸과 숫자, 가려진 칸 8+8, 더미는 땅 6·바다 2·숫자 6', () => {
  const B = buildExplorersBoard();
  assert.equal(B.hexes.length, 51);
  const land = B.hexes.filter((x) => x.island === 0);
  assert.deepEqual(tally(land.map((x) => x.terrain)), { ore: 3, lumber: 4, grain: 2, wool: 4, brick: 2 });
  assert.deepEqual(land.map((x) => x.num).sort((a, b) => a - b), [3, 3, 4, 4, 5, 6, 6, 8, 8, 9, 10, 10, 11, 11, 12]);
  assert.deepEqual(tally(B.hexes.filter((x) => x.terrain === 'unknown').map((x) => x.area)), { north: 8, south: 8 });
  assert.equal(B.ports.length, 0);
  const g = make();
  for (const area of ['north', 'south']) {
    assert.equal(g.epStacks[area].filter((x) => x === 'sea').length, 2);
    assert.equal(g.epStacks[area].filter((x) => RES.includes(x)).length, 6);
    assert.equal(g.epNumbers[area].length, 6);
  }
  assert.deepEqual([...g.epNumbers.north, ...g.epNumbers.south].sort((a, b) => a - b), [3, 4, 4, 5, 5, 6, 8, 9, 9, 10, 10, 11]);
  // 북쪽과 남쪽 사이는 바다로 떨어져 있다
  const near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < 1.8;
  for (const a of B.hexes.filter((x) => x.area === 'north')) for (const b of B.hexes.filter((x) => x.area === 'south')) assert.ok(!near(a, b));
});

t('시작: 사람마다 항구 마을·개척자 배·마을·도로, 승점 3점, 금화 2개, 바로 주사위부터', () => {
  for (const n of [3, 4]) {
    for (let seed = 1; seed <= 12; seed++) {
      const g = make(n, seed);
      assert.equal(g.phase, 'roll');
      assert.equal(g.targetVP, 8);
      assert.equal(g.robber, -1);
      assert.deepEqual(g.invariants(), []);
      g.players.forEach((pl, p) => {
        assert.equal(g.publicVP(p), 3);
        assert.equal(pl.gold, 2);
        assert.deepEqual(pl.pieces, { road: 14, settlement: 4, harbor: 3, ship: 2, settler: 1, city: 0 });
        const ship = shipOf(g, p);
        assert.equal(ship.cargo, 'settler');
        assert.ok(g.seaRoute(ship.edge));
        assert.ok(g.shipEnds(ship).some((v) => g.buildings[v]?.owner === p && g.buildings[v].type === 'harbor'), '배가 내 항구 마을 옆에 있다');
        assert.ok(g.cards(p) >= 2 && g.cards(p) <= 3, '마을 둘레 땅마다 시작 자원 1장');
      });
    }
  }
  // 자리는 판마다 섞인다
  const homes = new Set(Array.from({ length: 12 }, (_, seed) => make(4, seed + 1).ownVertices(0, 'harbor')[0]));
  assert.ok(homes.size > 1);
});

t('없는 것: 도시, 발전 카드, 도둑. 7이 나오면 버리기만 하고 바로 건설·거래', () => {
  const g = make();
  const p = g.current;
  assert.equal(g.devDeck.length, 0);
  give(g, (p + 1) % 4, { wool: 8 });
  assert.ok(g.roll(p, [3, 4]).ok);
  assert.equal(g.phase, 'discard');
  const q = (p + 1) % 4;
  const need = g.pendingDiscard[q];
  assert.ok(g.discard(q, { wool: need }).ok);
  assert.equal(g.phase, 'main');
  assert.equal(g.buyDev(p).ok, false);
  assert.equal(g.buildCity(p, g.ownVertices(p, 'settlement')[0]).ok, false);
  const h = make(4, 6);
  assert.ok(h.roll(h.current, [3, 4]).ok);
  assert.equal(h.phase, 'main');
});

t('금화 보상: 주사위로 자원을 못 받은 사람은 금화 1개 (7은 빼고)', () => {
  const g = make();
  const before = g.players.map((pl) => pl.gold);
  const cards = g.players.map((_, i) => g.cards(i));
  assert.ok(g.roll(g.current, [1, 1]).ok); // 2는 어느 땅에도 없다
  g.players.forEach((pl, i) => assert.equal(pl.gold, before[i] + 1));
  const h = make(4, 7);
  const gold = h.players.map((pl) => pl.gold);
  assert.ok(h.roll(h.current, [3, 3]).ok);
  h.players.forEach((pl, i) => assert.equal(pl.gold - gold[i], h.cards(i) > make(4, 7).cards(i) ? 0 : 1));
  const k = make(4, 8);
  const g7 = k.players.map((pl) => pl.gold);
  assert.ok(k.roll(k.current, [3, 4]).ok);
  k.players.forEach((pl, i) => assert.equal(pl.gold, g7[i]));
  assert.ok(cards.every((c) => c >= 2));
});

t('거래: 은행은 언제나 3:1, 금화 2개로 자원 1장(한 턴 두 번), 자원 3장으로 금화 1개', () => {
  const g = rolled();
  const p = g.current;
  const me = g.players[p];
  RES.forEach((r) => assert.equal(g.tradeRatio(p, r), 3));
  give(g, p, { wool: 3 });
  const wool = me.res.wool;
  assert.ok(g.bankTrade(p, 'wool', 'ore').ok);
  assert.equal(me.res.wool, wool - 3);
  me.gold = 6;
  const ore = me.res.ore;
  assert.ok(g.goldTrade(p, 'ore').ok);
  assert.ok(g.goldTrade(p, 'ore').ok);
  assert.equal(g.goldTrade(p, 'ore').ok, false, '세 번째는 안 된다');
  assert.equal(me.gold, 2);
  assert.equal(me.res.ore, ore + 2);
  give(g, p, { brick: 3 });
  assert.ok(g.buyGold(p, 'brick').ok);
  assert.equal(me.gold, 3);
  assert.deepEqual(g.invariants(), []);
  assert.ok(g.endTurn(p).ok);
  assert.equal(g.goldBuys, 0);
});

t('배 이동: 한 턴 4칸, 양모 1장으로 2칸 더, 움직이면 건설·거래는 끝', () => {
  const g = rolled();
  const p = g.current;
  const ship = shipOf(g, p);
  const moves = g.shipMoves(ship.id);
  assert.ok(moves.size > 0);
  assert.ok(Math.max(...moves.values()) <= EP_MOVE);
  for (const e of moves.keys()) assert.ok(g.seaRoute(e));
  const far = [...moves].find(([e, d]) => d === 2 && !g.shipEnds({ edge: e }).some((v) => g.vertexUnknown(v)));
  assert.ok(far, '두 칸 떨어진 바닷길이 있다');
  assert.ok(g.moveShip(p, ship.id, far[0]).ok);
  assert.equal(g.phase, 'move');
  assert.equal(g.movesLeft(ship), EP_MOVE - 2);
  give(g, p, { lumber: 1, wool: 2, brick: 1, grain: 1 });
  assert.equal(g.buildRoad(p, g.legalRoads(p)[0]).ok, false, '이동 단계에는 건설하지 못한다');
  assert.equal(g.bankTrade(p, 'wool', 'ore').ok, false);
  assert.ok(g.boostShip(p, ship.id).ok);
  assert.equal(g.boostShip(p, ship.id).ok, false, '한 척에 한 번만');
  assert.equal(g.movesLeft(ship), EP_MOVE - 2 + EP_BOOST);
  assert.ok(Math.max(...g.shipMoves(ship.id).values()) <= EP_MOVE - 2 + EP_BOOST);
  assert.equal(g.moveShip((p + 1) % 4, ship.id, far[0]).ok, false, '남의 차례에는 못 움직인다');
  assert.ok(g.endTurn(p).ok);
  assert.equal(g.movesLeft(ship), EP_MOVE);
  assert.deepEqual(g.invariants(), []);
});

t('한 바닷길에는 배가 두 척까지', () => {
  const g = rolled();
  const p = g.current;
  const ship = shipOf(g, p);
  const [dest] = [...g.shipMoves(ship.id).keys()];
  const others = g.fleet.filter((s) => s.owner !== p).slice(0, 2);
  others.forEach((s) => { s.edge = dest; });
  assert.equal(g.shipMoves(ship.id).has(dest), false);
  assert.equal(g.moveShip(p, ship.id, dest).ok, false);
  others[1].edge = others[0].edge === dest ? ship.edge : dest;
});

// 가려진 타일까지 배를 몰고 간다
function sailToDiscovery(g, p) {
  const ship = shipOf(g, p);
  for (let turn = 0; turn < 12; turn++) {
    const moves = g.shipMoves(ship.id);
    const hit = [...moves.keys()].find((e) => g.shipEnds({ edge: e }).some((v) => g.vertexUnknown(v)));
    if (hit) return { ship, edge: hit };
    // 가려진 칸 쪽(오른쪽)으로 가장 멀리 간다
    const best = [...moves.keys()].sort((a, b) => g.board.vertices[g.board.edges[b].a].x - g.board.vertices[g.board.edges[a].a].x)[0];
    assert.ok(g.moveShip(p, ship.id, best).ok);
    ship.used = 0;
  }
  throw new Error('가려진 칸에 닿지 못했다');
}

t('발견: 배 끝이 가려진 타일을 가리키면 뒤집히고, 보상을 받고, 그 배는 멈춘다', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const g = rolled(4, seed);
    const p = g.current;
    const { ship, edge } = sailToDiscovery(g, p);
    const hidden = g.board.hexes.filter((x) => x.terrain === 'unknown').length;
    const cards = g.cards(p);
    const gold = g.players[p].gold;
    assert.ok(g.moveShip(p, ship.id, edge).ok);
    const found = hidden - g.board.hexes.filter((x) => x.terrain === 'unknown').length;
    assert.ok(found >= 1);
    assert.equal(g.cards(p) - cards + (g.players[p].gold - gold) / 2, found, '땅은 자원 1장, 바다는 금화 2개');
    assert.equal(g.movesLeft(ship), 0, '발견하면 더 못 움직인다');
    assert.equal(g.shipMoves(ship.id).size, 0);
    for (const hex of g.board.hexes.filter((x) => x.area && x.terrain !== 'unknown')) {
      assert.equal(!!hex.num, hex.terrain !== 'sea');
      assert.equal(hex.res, hex.terrain === 'sea' ? null : hex.terrain);
    }
    assert.deepEqual(g.invariants(), []);
  }
});

t('가려진 타일 옆에는 배를 놓지 못하고, 도로와 마을도 못 짓는다', () => {
  const g = rolled();
  const p = g.current;
  for (const e of Object.keys(g.board.edges)) {
    const E = g.board.edges[e];
    if (E.hexes.some((id) => g.board.hexes[id].terrain === 'unknown')) {
      assert.equal(g.seaRoute(e), false);
      assert.equal(g.landPath(e), false);
    }
  }
  assert.ok(g.legalShipSpots(p).every((e) => !g.vertexUnknown(g.board.edges[e].a) && !g.vertexUnknown(g.board.edges[e].b)));
});

t('개척자 배: 배 끝이 가리키는 땅에 마을을 공짜로 세우고, 배와 개척자는 돌아온다', () => {
  const g = rolled();
  const p = g.current;
  const ship = shipOf(g, p);
  // 시작 섬 해안에서 내릴 수 있는 자리를 찾아 배를 옮긴다 (거리 규칙을 지키는 자리)
  const spot = Object.keys(g.board.edges).find((e) => g.seaRoute(e) && g.shipsAt(e).length === 0 && [g.board.edges[e].a, g.board.edges[e].b].some((v) => g.vertexLand(v) && g.vertexFree(v)));
  assert.ok(spot);
  ship.edge = spot;
  const [v] = g.landSpots(ship.id);
  const vp = g.publicVP(p);
  const cards = g.cards(p);
  const blocked = g.shipEnds(ship).find((x) => x !== v);
  assert.equal(g.landSettler(p, ship.id, blocked && !g.landSpots(ship.id).includes(blocked) ? blocked : 'nowhere').ok, false);
  assert.ok(g.landSettler(p, ship.id, v).ok);
  assert.equal(g.buildings[v].type, 'settlement');
  assert.equal(g.publicVP(p), vp + 1);
  assert.equal(g.cards(p), cards, '값을 내지 않는다');
  assert.equal(g.ownShips(p).length, 0);
  assert.deepEqual([g.players[p].pieces.ship, g.players[p].pieces.settler], [3, 2]);
  assert.equal(g.phase, 'move');
  assert.deepEqual(g.invariants(), []);
  // 이웃한 자리에는 못 세운다
  const h = rolled(4, 9);
  const q = h.current;
  const s2 = shipOf(h, q);
  const home = h.ownVertices(q, 'harbor')[0];
  assert.ok(h.shipEnds(s2).includes(home));
  assert.equal(h.landSpots(s2.id).some((x) => h.board.vertices[home].nbrs.includes(x)), false);
});

t('항구 마을: 바다에 닿은 내 마을만, 승점 2점, 자원은 1장만', () => {
  const g = rolled();
  const p = g.current;
  const home = g.ownVertices(p, 'settlement')[0];
  give(g, p, { grain: 2, ore: 2 });
  if (g.coastal(home)) {
    assert.ok(g.buildHarbor(p, home).ok);
    assert.equal(g.publicVP(p), 4);
    assert.equal(g.buildings[home].basin, null);
  } else {
    assert.equal(g.buildHarbor(p, home).ok, false);
  }
  // 항구 마을은 숫자가 나와도 1장만 받는다
  const h = make(4, 3);
  const q = h.current;
  const harbor = h.ownVertices(q, 'harbor')[0];
  const hex = h.board.vertices[harbor].hexes.map((id) => h.board.hexes[id]).find((x) => x.num);
  const res = h.players[q].res[hex.res];
  const pair = [[1, 2], [1, 3], [1, 4], [2, 4], [2, 6], [3, 6], [4, 6], [5, 6], [6, 6]].find(([a, b]) => a + b === hex.num);
  assert.ok(h.roll(q, pair).ok);
  const others = hex.vertices.filter((v) => v !== harbor && h.buildings[v]?.owner === q).length;
  assert.equal(h.players[q].res[hex.res] - res, 1 + others);
  assert.deepEqual(g.invariants(), []);
});

t('배와 개척자 만들기: 항구 마을 옆에만, 개척자는 빈 정박지나 옆의 빈 배에', () => {
  const g = rolled();
  const p = g.current;
  const me = g.players[p];
  const harbor = g.ownVertices(p, 'harbor')[0];
  give(g, p, { lumber: 3, wool: 3, brick: 2, grain: 2 });
  const spots = g.legalShipSpots(p);
  assert.ok(spots.length > 0);
  assert.ok(spots.every((e) => [g.board.edges[e].a, g.board.edges[e].b].includes(harbor)));
  const far = Object.keys(g.board.edges).find((e) => g.seaRoute(e) && !spots.includes(e));
  assert.equal(g.buildShip(p, far).ok, false);
  assert.ok(g.buildShip(p, spots[0]).ok);
  const fresh = g.ownShips(p).find((s) => !s.cargo);
  assert.deepEqual(g.settlerSpots(p), { harbors: [harbor], ships: [fresh.id] });
  assert.ok(g.buildSettler(p, fresh.id).ok);
  assert.equal(fresh.cargo, 'settler');
  assert.equal(me.pieces.settler, 0);
  assert.equal(g.buildSettler(p, harbor).ok, false, '개척자 말은 2개뿐');
  assert.deepEqual(g.invariants(), []);
  // 정박지에 두었다가 빈 배에 태운다
  const h = rolled(4, 4);
  const q = h.current;
  const hv = h.ownVertices(q, 'harbor')[0];
  give(h, q, { lumber: 2, wool: 2, brick: 1, grain: 1 });
  assert.ok(h.buildSettler(q, hv).ok);
  assert.equal(h.buildings[hv].basin, 'settler');
  assert.ok(h.buildShip(q, h.legalShipSpots(q)[0]).ok);
  const empty = h.ownShips(q).find((s) => !s.cargo);
  assert.equal(h.canLoad(empty.id), hv);
  assert.ok(h.loadSettler(q, empty.id).ok);
  assert.equal(h.buildings[hv].basin, null);
  assert.equal(empty.cargo, 'settler');
  assert.ok(h.unloadSettler(q, empty.id, hv).ok);
  assert.equal(h.buildings[hv].basin, 'settler');
  assert.deepEqual(h.invariants(), []);
});

t('승리: 내 차례에 8점이 되면 끝난다', () => {
  const g = rolled();
  const p = g.current;
  const free = Object.keys(g.board.vertices).filter((v) => g.vertexLand(v) && g.vertexFree(v));
  // 마을 3개를 더 놓아 6점으로 만들고, 항구 마을 2개로 8점
  const placed = [];
  for (const v of free) {
    if (placed.length === 3) break;
    if (!g.vertexFree(v) || !g.coastal(v)) continue;
    g.buildings[v] = { owner: p, type: 'settlement' };
    g.players[p].pieces.settlement--;
    placed.push(v);
  }
  assert.equal(g.publicVP(p), 6);
  give(g, p, { grain: 4, ore: 4 });
  assert.ok(g.buildHarbor(p, placed[0]).ok);
  assert.equal(g.phase, 'main');
  assert.ok(g.buildHarbor(p, placed[1]).ok);
  assert.equal(g.phase, 'gameOver');
  assert.equal(g.winner, p);
});

t('방: 탐험가와 해적 방을 만들고, 가려진 더미는 보내지 않고, 배를 움직인다', () => {
  const rooms = createRooms({ aiDelay: 1e9 });
  const host = rooms.create({ variant: 'ep', players: 3, level: 'normal', name: '민수' });
  assert.ok(host.ok, host.error);
  assert.equal(rooms.create({ variant: 'ep', players: 2, level: 'normal', name: '민수' }).ok, false);
  assert.equal(rooms.create({ variant: 'ep', players: 3, level: 'normal', name: '민수', scenario: 'fog' }).ok, false);
  const guest = rooms.join(host.code, '지영');
  assert.ok(rooms.start(host.code, host.token).ok);
  const room = rooms._room(host.code);
  const g = room.game;
  assert.equal(g.variant, 'ep');
  const seen = rooms.view(host.code, host.token).state;
  for (const area of ['north', 'south']) {
    assert.ok(seen.epStacks[area].every((x) => x === 'hidden'));
    assert.ok(seen.epNumbers[area].every((x) => x === 0));
  }
  assert.ok(seen.board.hexes.filter((x) => x.terrain === 'unknown').length === 16);
  // 사람 차례가 올 때까지 AI를 돌린 뒤, 사람이 굴리고 배를 움직인다
  for (let i = 0; i < 400 && g.players[g.waitingFor()].isAI; i++) aiStep(g);
  const who = [host, guest].find((s) => s.seat === g.waitingFor());
  assert.ok(who);
  assert.ok(rooms.action(host.code, who.token, 'roll', [[6, 6]]).ok);
  if (g.phase === 'discard') return;
  const ship = g.ownShips(who.seat)[0];
  const [dest] = [...g.shipMoves(ship.id).keys()];
  assert.ok(rooms.action(host.code, who.token, 'moveShip', [ship.id, dest]).ok);
  assert.equal(ship.edge, dest);
  assert.equal(rooms.action(host.code, who.token, 'moveShip', [g.fleet.find((s) => s.owner !== who.seat).id, dest]).ok, false, '남의 배는 못 움직인다');
  assert.ok(rooms.action(host.code, who.token, 'endTurn', []).ok);
});

t('저장과 불러오기: 배와 더미가 그대로 돌아온다', () => {
  const g = rolled();
  const copy = new ExplorersGame({ numPlayers: 4, humans: [] }).restore(g.serialize());
  assert.deepEqual(copy.fleet, g.fleet);
  assert.deepEqual(copy.epStacks, g.epStacks);
  assert.deepEqual(copy.invariants(), []);
  assert.ok(copy.shipMoves(copy.fleet[0].id).size > 0);
});

for (const n of [3, 4]) {
  const games = 12;
  let done = 0;
  let rounds = 0;
  let found = 0;
  let landed = 0;
  const wins = Array(n).fill(0);
  for (let seed = 1; seed <= games; seed++) {
    const g = make(n, seed);
    for (let step = 0; step < 20000 && g.phase !== 'gameOver'; step++) {
      assert.ok(aiStep(g), `${n}인 ${seed}번 판이 ${g.phase}에서 멈췄다`);
      if (step % 40 === 0) assert.deepEqual(g.invariants(), []);
    }
    assert.equal(g.phase, 'gameOver', `${n}인 ${seed}번 판이 끝나지 않았다`);
    assert.deepEqual(g.invariants(), []);
    assert.ok(g.totalVP(g.winner) >= 8);
    done++;
    wins[g.winner]++;
    rounds += Math.ceil(g.turnNo / n);
    found += g.board.hexes.filter((x) => x.area && x.terrain !== 'unknown').length;
    landed += Object.keys(g.buildings).filter((v) => g.board.vertices[v].hexes.some((id) => g.board.hexes[id].area)).length;
  }
  console.log(`육지다! ${n}인: ${done}/${games}판 종료, 평균 ${(rounds / games).toFixed(1)}라운드, 승수 ${wins.join('/')}, 판당 발견 ${(found / games).toFixed(1)}칸, 새 땅 건물 ${(landed / games).toFixed(1)}개`);
}
assert.ok(EP_COSTS.harbor.grain === 2 && EP_COSTS.harbor.ore === 2 && EP_COSTS.ship.lumber === 1 && EP_COSTS.ship.wool === 1);
console.log('탐험가와 해적 테스트 통과');

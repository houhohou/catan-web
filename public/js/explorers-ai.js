// 탐험가와 해적 「육지다!」 AI: 한 번 부를 때마다 행동 하나를 한다.
import { RES, PIPS } from './game.js';
import { EP_COSTS } from './explorers.js';

const NOISE = { easy: 3, normal: 1, hard: 0.3 };

function argmax(list, score) {
  let best = null;
  let bestScore = -Infinity;
  for (const x of list) {
    const sc = score(x);
    if (sc > bestScore) {
      bestScore = sc;
      best = x;
    }
  }
  return best;
}

// 꼭짓점의 값: 닿은 땅의 숫자 점수 합, 그리고 내가 아직 못 받는 자원이면 조금 더
function spotValue(game, p, v) {
  const mine = new Set();
  for (const own of game.ownVertices(p)) for (const id of game.board.vertices[own].hexes) if (game.board.hexes[id].res) mine.add(game.board.hexes[id].res);
  let value = 0;
  for (const id of game.board.vertices[v].hexes) {
    const hex = game.board.hexes[id];
    if (!hex.res || !hex.num) continue;
    value += PIPS[hex.num] + (mine.has(hex.res) ? 0 : 1.5);
  }
  return value;
}

const missing = (game, p, cost) => RES.reduce((sum, r) => sum + Math.max(0, (cost[r] || 0) - game.players[p].res[r]), 0);

// 은행(3:1)과 금화(2:1)로 모자란 자원을 채운다. 거래를 한 번 했으면 true.
function tradeToward(game, p, cost) {
  const hand = game.players[p].res;
  const need = RES.filter((r) => hand[r] < (cost[r] || 0));
  if (!need.length) return false;
  const want = argmax(need, (r) => (cost[r] || 0) - hand[r]);
  if (game.bank[want] < 1) return false;
  if (game.players[p].gold >= 2 && game.goldBuys < 2) return game.goldTrade(p, want).ok;
  const spare = RES.filter((r) => hand[r] - (cost[r] || 0) >= 3);
  if (spare.length) return game.bankTrade(p, argmax(spare, (r) => hand[r] - (cost[r] || 0)), want).ok;
  return false;
}

// 모든 바닷길까지의 거리 (발견이 일어나는 자리에서는 더 나아가지 않는다)
function seaDistances(game, from) {
  const dist = new Map([[from, 0]]);
  const prev = new Map();
  let frontier = [from];
  while (frontier.length) {
    const next = [];
    for (const e of frontier) {
      const E = game.board.edges[e];
      if (e !== from && (game.vertexUnknown(E.a) || game.vertexUnknown(E.b))) continue;
      for (const v of [E.a, E.b]) {
        for (const e2 of game.board.vertices[v].edges) {
          if (dist.has(e2) || !game.seaRoute(e2)) continue;
          dist.set(e2, dist.get(e) + 1);
          prev.set(e2, e);
          next.push(e2);
        }
      }
    }
    frontier = next;
  }
  return { dist, prev };
}

// 배 한 척이 이번에 할 일을 하나 한다. 할 일이 없으면 false.
function shipStep(game, p, s) {
  const noise = () => game.rng() * (NOISE[game.players[p].level] || 1);
  // 1) 지금 자리에서 마을을 세울 수 있으면 세운다
  const here = game.landSpots(s.id);
  if (here.length) {
    const best = argmax(here, (v) => spotValue(game, p, v) + noise());
    if (spotValue(game, p, best) >= 4 || game.movesLeft(s) <= 0) return game.landSettler(p, s.id, best).ok;
  }
  // 2) 빈 배 옆 항구 마을에 개척자가 있으면 태운다
  if (!s.cargo && game.canLoad(s.id)) return game.loadSettler(p, s.id).ok;
  const reach = game.shipMoves(s.id);
  if (!reach.size) return here.length ? game.landSettler(p, s.id, argmax(here, (v) => spotValue(game, p, v))).ok : false;
  const { dist, prev } = seaDistances(game, s.edge);
  const edges = [...dist.keys()].filter((e) => e !== s.edge);
  const ends = (e) => [game.board.edges[e].a, game.board.edges[e].b];
  const explores = (e) => ends(e).some((v) => game.vertexUnknown(v));
  let targets;
  if (s.cargo === 'settler') {
    const can = (v) => game.vertexLand(v) && !game.vertexUnknown(v) && game.vertexFree(v);
    targets = edges.filter((e) => ends(e).some(can)).map((e) => ({ e, score: Math.max(...ends(e).filter(can).map((v) => spotValue(game, p, v))) * 1.4 - dist.get(e) + noise() }));
    // 내릴 땅이 아직 없으면 탐험한다
    if (!targets.length) targets = edges.filter(explores).map((e) => ({ e, score: -dist.get(e) + noise() }));
  } else {
    const waiting = game.ownVertices(p, 'harbor').filter((v) => game.buildings[v].basin === 'settler');
    targets = edges.filter((e) => ends(e).some((v) => waiting.includes(v))).map((e) => ({ e, score: 20 - dist.get(e) }));
    if (!targets.length) targets = edges.filter(explores).map((e) => ({ e, score: -dist.get(e) + noise() }));
    // 탐험할 곳도 없으면 내 항구 마을 옆에서 기다린다
    if (!targets.length) {
      const home = game.ownVertices(p, 'harbor');
      if (game.shipEnds(s).some((v) => home.includes(v))) return false;
      targets = edges.filter((e) => ends(e).some((v) => home.includes(v))).map((e) => ({ e, score: -dist.get(e) }));
    }
  }
  if (!targets.length) return false;
  // 목표까지 가는 길에서, 이번 턴에 닿을 수 있는 가장 먼 자리로 간다
  let step = argmax(targets, (t) => t.score).e;
  while (step && !reach.has(step)) step = prev.get(step);
  if (!step || step === s.edge) return false;
  return game.moveShip(p, s.id, step).ok;
}

function discardStep(game, p) {
  const need = game.pendingDiscard[p];
  const hand = { ...game.players[p].res };
  const out = { brick: 0, lumber: 0, wool: 0, grain: 0, ore: 0 };
  for (let i = 0; i < need; i++) {
    const r = argmax(RES.filter((x) => hand[x] > 0), (x) => hand[x]);
    hand[r]--;
    out[r]++;
  }
  return game.discard(p, out).ok;
}

function buildStep(game, p) {
  const me = game.players[p];
  const noise = () => game.rng() * (NOISE[me.level] || 1);
  // 승점이 오르는 것부터
  const harbors = game.legalHarbors(p);
  if (harbors.length && game.can(p, EP_COSTS.harbor)) return game.buildHarbor(p, argmax(harbors, (v) => spotValue(game, p, v) + noise())).ok;
  const spots = game.legalSettlements(p);
  if (spots.length && game.can(p, EP_COSTS.settlement)) return game.buildSettlement(p, argmax(spots, (v) => spotValue(game, p, v) + noise())).ok;
  // 개척자: 항구 마을 옆의 빈 배에 바로 태우는 것이 가장 빠르다
  const places = game.settlerSpots(p);
  const afloat = game.ownShips(p).filter((s) => s.cargo === 'settler').length + game.ownVertices(p, 'harbor').filter((v) => game.buildings[v].basin).length;
  if (me.pieces.settlement > afloat && (places.ships.length || places.harbors.length) && game.can(p, EP_COSTS.settler)) {
    return game.buildSettler(p, places.ships.length ? places.ships[0] : places.harbors[0]).ok;
  }
  // 배: 탐험할 배가 한 척은 있어야 하고, 개척자가 기다리면 한 척 더
  const waiting = game.ownVertices(p, 'harbor').some((v) => game.buildings[v].basin === 'settler');
  const empty = game.ownShips(p).filter((s) => !s.cargo).length;
  const shipSpots = game.legalShipSpots(p);
  const wantShip = me.pieces.ship > 0 && shipSpots.length && (game.ownShips(p).length === 0 || (waiting && empty === 0) || (empty === 0 && me.pieces.ship >= 2));
  if (wantShip && game.can(p, EP_COSTS.ship)) return game.buildShip(p, argmax(shipSpots, () => game.rng())).ok;
  // 도로: 새 마을 자리를 여는 길만 짓는다
  if (!spots.length && me.pieces.settlement > 0 && me.pieces.road > 0 && game.can(p, EP_COSTS.road)) {
    const open = (e) => {
      const E = game.board.edges[e];
      return Math.max(...[E.a, E.b].map((v) => (game.vertexFree(v) && game.vertexLand(v) && !game.vertexUnknown(v) ? spotValue(game, p, v) : 0)));
    };
    const roads = game.legalRoads(p).filter((e) => open(e) >= 5);
    if (roads.length && me.res.brick + me.res.lumber >= 3) return game.buildRoad(p, argmax(roads, (e) => open(e) + noise())).ok;
  }
  // 거래: 다음에 지을 것을 정하고 모자란 것을 채운다
  const goals = [];
  if (harbors.length) goals.push(EP_COSTS.harbor);
  if (spots.length) goals.push(EP_COSTS.settlement);
  if (me.pieces.settlement > afloat && (places.ships.length || places.harbors.length)) goals.push(EP_COSTS.settler);
  if (wantShip) goals.push(EP_COSTS.ship);
  goals.sort((a, b) => missing(game, p, a) - missing(game, p, b));
  for (const cost of goals) {
    if (missing(game, p, cost) <= 2 && tradeToward(game, p, cost)) return true;
  }
  return false;
}

export function explorersAiStep(game) {
  const p = game.waitingFor();
  if (p < 0 || !game.players[p].isAI) return false;
  switch (game.phase) {
    case 'roll':
      return game.roll(p).ok;
    case 'discard':
      return discardStep(game, p);
    case 'tradeResponse':
      return game.respondTrade(p, false).ok;
    case 'main':
      if (buildStep(game, p)) return true;
    // 지을 것이 없으면 배를 움직인다
    // eslint-disable-next-line no-fallthrough
    case 'move':
      for (const s of game.ownShips(p)) {
        if (shipStep(game, p, s)) return true;
      }
      return game.endTurn(p).ok;
    default:
      return false;
  }
}

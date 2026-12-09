// 카탄 AI. aiStep(game)을 부를 때마다 행동 하나를 실행한다.
import { RES, COSTS, PIPS } from './game.js';

const RES_W = { brick: 1, lumber: 1, wool: 0.85, grain: 1.1, ore: 1.1 };

// 난이도: 쉬움은 실수가 잦고, 어려움은 자원을 아끼고 선두를 견제한다.
export const AI_LEVELS = {
  easy: { setupNoise: 3, sloppy: 0.12, devPlay: 0.5, smart: false },
  normal: { setupNoise: 0.4, sloppy: 0, devPlay: 1, smart: false },
  hard: { setupNoise: 0, sloppy: 0, devPlay: 1, smart: true },
};
const levelOf = (game, p) => AI_LEVELS[game.players[p].level] || AI_LEVELS.normal;

function producedSet(game, p) {
  const s = new Set();
  for (const v of game.ownVertices(p)) {
    for (const hid of game.board.vertices[v].hexes) {
      const r = game.board.hexes[hid].res;
      if (r) s.add(r);
    }
  }
  return s;
}

export function vertexValue(game, v, p) {
  const V = game.board.vertices[v];
  const owned = producedSet(game, p);
  const seen = new Set();
  let s = 0;
  for (const hid of V.hexes) {
    const h = game.board.hexes[hid];
    if (h.terrain === 'gold') {
      s += PIPS[h.num] * 1.25 + 1.2;
      continue;
    }
    if (!h.res) continue;
    s += PIPS[h.num] * RES_W[h.res];
    if (!seen.has(h.res)) {
      seen.add(h.res);
      s += 0.8;
      if (!owned.has(h.res)) s += 1.5;
    }
  }
  if (V.port === 'any') s += 1;
  else if (V.port) s += 0.5 + (seen.has(V.port) ? 1.5 : 0);
  return s;
}

function argmax(list, score) {
  let best = null;
  let bs = -Infinity;
  for (const x of list) {
    const s = score(x);
    if (s > bs) {
      bs = s;
      best = x;
    }
  }
  return best;
}

// 이 도로가 앞으로 좋은 마을 자리로 이어지는 정도
function roadScore(game, p, e) {
  const E = game.board.edges[e];
  let best = 0;
  for (const w of [E.a, E.b]) {
    if (game.buildings[w]) continue;
    if (game.vertexFree(w)) {
      best = Math.max(best, vertexValue(game, w, p));
    } else {
      for (const u of game.board.vertices[w].nbrs) {
        if (game.vertexFree(u)) best = Math.max(best, vertexValue(game, u, p) * 0.6);
      }
    }
  }
  if (best < 2 && game.variant === 'seafarers') {
    const targets = Object.keys(game.board.vertices).filter((v) => game.vertexHasLand(v) && game.vertexFree(v));
    for (const w of [E.a, E.b]) {
      const W = game.board.vertices[w];
      for (const v of targets) {
        const V = game.board.vertices[v];
        const distance = Math.hypot(W.x - V.x, W.y - V.y);
        best = Math.max(best, vertexValue(game, v, p) / (1 + distance * 0.45));
      }
    }
  }
  return best + game.rng() * 0.3;
}

export function chooseGoal(game, p) {
  const options = [];
  if (game.legalSettlements(p).length) options.push({ kind: 'settlement', cost: COSTS.settlement, bonus: 0.4 });
  if (game.legalCities(p).length) options.push({ kind: 'city', cost: COSTS.city, bonus: 0.6 });
  if (game.devDeck.length) options.push({ kind: 'dev', cost: COSTS.dev, bonus: 0 });
  if (!options.length) return { kind: 'none', cost: {} };
  if (!levelOf(game, p).smart) return options[0];
  // 어려움: 지금 손패로 가장 빨리 지을 수 있는 것을 목표로 삼는다.
  const hand = game.players[p].res;
  const missing = (o) => RES.reduce((n, r) => n + Math.max(0, (o.cost[r] || 0) - hand[r]), 0);
  return options.reduce((best, o) => (missing(o) - o.bonus < missing(best) - best.bonus ? o : best));
}

// 은행/항구 거래로 목표 자원을 맞출 수 있으면 첫 거래 [줄 것, 받을 것]을 돌려준다.
function planTrade(game, p, cost) {
  const hand = { ...game.players[p].res };
  const missing = {};
  let total = 0;
  for (const r of RES) {
    const m = Math.max(0, (cost[r] || 0) - hand[r]);
    if (m) {
      missing[r] = m;
      total += m;
    }
  }
  if (!total) return null;
  const plan = [];
  for (const m of Object.keys(missing)) {
    if (game.bank[m] < missing[m]) return null;
    for (let k = 0; k < missing[m]; k++) {
      let pick = null;
      let bestSurplus = 0;
      for (const s of RES) {
        if (s === m) continue;
        const ratio = game.tradeRatio(p, s);
        const surplus = hand[s] - (cost[s] || 0);
        if (surplus >= ratio && surplus > bestSurplus) {
          pick = s;
          bestSurplus = surplus;
        }
      }
      if (!pick) return null;
      hand[pick] -= game.tradeRatio(p, pick);
      hand[m]++;
      plan.push([pick, m]);
    }
  }
  return plan[0] || null;
}

function unloadTrade(game, p) {
  if (game.cards(p) <= 7) return null;
  const hand = game.players[p].res;
  let s = null;
  let best = 0;
  for (const r of RES) {
    if (hand[r] >= game.tradeRatio(p, r) && hand[r] > best) {
      s = r;
      best = hand[r];
    }
  }
  if (!s) return null;
  let m = null;
  let min = Infinity;
  for (const r of RES) if (r !== s && game.bank[r] > 0 && hand[r] < min) {
    m = r;
    min = hand[r];
  }
  return m ? [s, m] : null;
}

function tryHumanTrade(game, p, cost) {
  const human = game.players[0];
  const me = game.players[p];
  if (!human || human.isAI || p === 0 || me.offerTurn === game.turnNo) return false;
  me.offerTurn = game.turnNo;
  if (game.publicVP(0) >= 9 || game.rng() > 0.55) return false;

  const wanted = RES.filter((r) => me.res[r] < (cost[r] || 0) && human.res[r] > 0);
  const spare = RES.filter((r) => r !== wanted[0] && me.res[r] > (cost[r] || 0));
  if (!wanted.length || !spare.length) return false;
  spare.sort((a, b) => (me.res[b] - (cost[b] || 0)) - (me.res[a] - (cost[a] || 0)));
  const give = { [spare[0]]: 1 };
  const get = { [wanted[0]]: 1 };
  return game.proposeTrade(p, 0, give, get).ok;
}

function robberOnMine(game, p) {
  return game.board.hexes[game.robber].vertices.some((v) => game.buildings[v]?.owner === p);
}

function opponentPips(game, p, r) {
  let s = 0;
  for (const [v, b] of Object.entries(game.buildings)) {
    if (b.owner === p) continue;
    for (const hid of game.board.vertices[v].hexes) {
      const h = game.board.hexes[hid];
      if (h.res === r && hid !== game.robber) s += PIPS[h.num] * (b.type === 'city' ? 2 : 1);
    }
  }
  return s;
}

function tryPlayDev(game, p) {
  if (game.devPlayed) return false;
  const me = game.players[p];
  if (game.rng() > levelOf(game, p).devPlay) return false;
  if (game.canPlayDev(p, 'knight')) {
    if (levelOf(game, p).smart || robberOnMine(game, p) || (game.armyHolder !== p && me.knights + 1 >= 3) || game.rng() < 0.5) {
      return game.playKnight(p).ok;
    }
  }
  if (game.canPlayDev(p, 'roadBuilding') && me.pieces.road >= 2 && !game.legalSettlements(p).length) {
    if (game.legalRoads(p).length && game.playRoadBuilding(p).ok) return true;
  }
  if (game.canPlayDev(p, 'yearOfPlenty')) {
    const goal = chooseGoal(game, p);
    const miss = [];
    for (const r of RES) for (let i = 0; i < Math.max(0, (goal.cost[r] || 0) - me.res[r]); i++) miss.push(r);
    if (miss.length >= 1 && miss.length <= 2) {
      while (miss.length < 2) miss.push(argmax(RES, (r) => (game.bank[r] > 1 ? RES_W[r] : -1)));
      if (game.playYearOfPlenty(p, miss[0], miss[1]).ok) return true;
    }
  }
  if (game.canPlayDev(p, 'monopoly')) {
    if (levelOf(game, p).smart) {
      const held = (x) => game.players.reduce((n, pl, i) => n + (i === p ? 0 : pl.res[x]), 0);
      const r = argmax(RES, held);
      if (held(r) >= 3 && game.playMonopoly(p, r).ok) return true;
    } else {
      const r = argmax(RES, (x) => opponentPips(game, p, x) * RES_W[x]);
      if (game.playMonopoly(p, r).ok) return true;
    }
  }
  return false;
}

function mainStep(game, p) {
  const me = game.players[p];
  game.actionCount++;
  if (game.actionCount > 40) return game.endTurn(p).ok;
  const attempt = (res) => (res.ok ? true : game.endTurn(p).ok);
  const level = levelOf(game, p);
  if (level.sloppy && game.rng() < level.sloppy) return game.endTurn(p).ok;

  if (tryPlayDev(game, p)) return true;

  if (game.can(p, COSTS.settlement)) {
    const spots = game.legalSettlements(p);
    if (spots.length) return attempt(game.buildSettlement(p, argmax(spots, (v) => vertexValue(game, v, p))));
  }
  if (game.can(p, COSTS.city)) {
    const spots = game.legalCities(p);
    if (spots.length) {
      const pips = (v) => game.board.vertices[v].hexes.reduce((s, h) => s + (game.board.hexes[h].num ? PIPS[game.board.hexes[h].num] : 0), 0);
      return attempt(game.buildCity(p, argmax(spots, pips)));
    }
  }

  const goal = chooseGoal(game, p);
  if (tryHumanTrade(game, p, goal.cost)) return true;
  let plan = planTrade(game, p, goal.cost);
  if (!plan && level.smart) {
    // 어려움: 첫 목표가 막히면 은행 거래로 당장 완성되는 다른 건설을 찾는다.
    for (const cost of [COSTS.city, COSTS.settlement, COSTS.dev]) {
      if (cost === goal.cost) continue;
      if (cost === COSTS.city && !game.legalCities(p).length) continue;
      if (cost === COSTS.settlement && !game.legalSettlements(p).length) continue;
      if (cost === COSTS.dev && !game.devDeck.length) continue;
      plan = planTrade(game, p, cost);
      if (plan) break;
    }
  }
  plan = plan || unloadTrade(game, p);
  if (plan) return attempt(game.bankTrade(p, plan[0], plan[1]));

  if (game.devDeck.length && game.can(p, COSTS.dev)) {
    return attempt(game.buyDev(p));
  }

  const routes = [];
  if (game.can(p, COSTS.road) && me.pieces.road > 0) {
    for (const e of game.legalRoads(p)) routes.push({ kind: 'road', edge: e, score: roadScore(game, p, e) });
  }
  if (game.variant === 'seafarers' && game.can(p, COSTS.ship) && me.pieces.ship > 0) {
    for (const e of game.legalShips(p)) routes.push({ kind: 'ship', edge: e, score: roadScore(game, p, e) + 0.35 });
  }
  if (routes.length && goal.kind !== 'settlement') {
    const best = routes.reduce((a, b) => (b.score > a.score ? b : a));
    if (best.score >= 1.4 || game.cards(p) > 7) {
      return attempt(best.kind === 'ship' ? game.buildShip(p, best.edge) : game.buildRoad(p, best.edge));
    }
  }

  return game.endTurn(p).ok;
}

function aiDiscard(game, p) {
  const need = game.pendingDiscard[p];
  const hand = { ...game.players[p].res };
  const out = {};
  for (let i = 0; i < need; i++) {
    const r = argmax(RES, (x) => hand[x]);
    hand[r]--;
    out[r] = (out[r] || 0) + 1;
  }
  return game.discard(p, out).ok;
}

function aiRobber(game, p) {
  const smart = levelOf(game, p).smart;
  const hexes = game.board.hexes.filter((h) => h.id !== game.robber && h.terrain !== 'sea');
  const score = (h) => {
    let s = 0;
    for (const v of h.vertices) {
      const b = game.buildings[v];
      if (!b) continue;
      const val = (h.num ? PIPS[h.num] : 0) * (b.type === 'city' ? 2 : 1);
      if (b.owner === p) s -= val * 2;
      else s += val * (1 + game.publicVP(b.owner) / (smart ? 3 : 10)) + (game.cards(b.owner) > 0 ? 1 : 0);
    }
    return s + game.rng() * 0.2;
  };
  const hex = argmax(hexes, score);
  const victims = game.robberVictims(p, hex.id);
  const victim = victims.length ? argmax(victims, (q) => game.publicVP(q) * 10 + game.cards(q)) : null;
  return game.moveRobber(p, hex.id, victim).ok;
}

// 사람이 제안한 거래를 AI가 받을지 판단한다. give: 제안자가 줄 것, get: 제안자가 받을 것.
export function aiEvaluateTrade(game, q, from, give, get) {
  const me = game.players[q];
  const n = (o) => RES.reduce((s, r) => s + (o[r] || 0), 0);
  for (const r of RES) if (me.res[r] < (get[r] || 0)) return false;
  if (n(give) < n(get)) return false;
  if (game.publicVP(from) >= 8) return false;
  const cost = chooseGoal(game, q).cost;
  const after = { ...me.res };
  for (const r of RES) after[r] += (give[r] || 0) - (get[r] || 0);
  const miss = (h) => RES.reduce((s, r) => s + Math.max(0, (cost[r] || 0) - h[r]), 0);
  const before = miss(me.res);
  const next = miss(after);
  return next < before || (next === before && n(give) > n(get));
}

// 지금 행동해야 하는 사람이 AI이면 행동 하나를 실행하고 true를 돌려준다.
export function aiStep(game) {
  const p = game.waitingFor();
  if (p < 0 || !game.players[p].isAI) return false;
  switch (game.phase) {
    case 'setupSettlement': {
      const spots = game.legalSetupVertices();
      return game.placeSetupSettlement(p, argmax(spots, (v) => vertexValue(game, v, p) + game.rng() * levelOf(game, p).setupNoise)).ok;
    }
    case 'setupRoad': {
      if (game.variant === 'seafarers') {
        const routes = game.setupRoutes();
        const best = argmax(routes, (x) => roadScore(game, p, x.edge) + (x.kind === 'ship' ? 0.4 : 0));
        return game.placeSetupRoute(p, best.edge).ok;
      }
      const edges = game.setupRoads();
      return game.placeSetupRoad(p, argmax(edges, (e) => roadScore(game, p, e))).ok;
    }
    case 'gold':
      game.autoClaimGold(p, game.pendingGold[p]);
      if (!Object.keys(game.pendingGold).length) game.phase = 'main';
      return true;
    case 'chooseThreat': {
      const sea = game.board.hexes.filter((h) => h.terrain === 'sea' && h.id !== game.pirate);
      const pirateScore = sea.reduce((best, h) => Math.max(best, game.pirateVictims(p, h.id).length), 0);
      return game.chooseThreat(p, pirateScore > 0 ? 'pirate' : 'robber').ok;
    }
    case 'roll':
      if (game.canPlayDev(p, 'knight') && robberOnMine(game, p)) return game.playKnight(p).ok;
      return game.roll(p).ok;
    case 'discard':
      return aiDiscard(game, p);
    case 'moveRobber':
      return aiRobber(game, p);
    case 'movePirate': {
      const seas = game.board.hexes.filter((h) => h.terrain === 'sea' && h.id !== game.pirate);
      const hex = argmax(seas, (h) => game.pirateVictims(p, h.id).reduce((s, q) => s + game.publicVP(q) + game.cards(q), 0) + game.rng());
      const victims = game.pirateVictims(p, hex.id);
      const victim = victims.length ? argmax(victims, (q) => game.publicVP(q) * 10 + game.cards(q)) : null;
      return game.movePirate(p, hex.id, victim).ok;
    }
    case 'roadBuilding': {
      const options = game.legalRoads(p).map((e) => ({ kind: 'road', e, score: roadScore(game, p, e) }));
      if (game.variant === 'seafarers') {
        options.push(...game.legalShips(p).map((e) => ({ kind: 'ship', e, score: roadScore(game, p, e) + 0.35 })));
      }
      const best = argmax(options, (x) => x.score);
      return best.kind === 'ship' ? game.buildShip(p, best.e).ok : game.buildRoad(p, best.e).ok;
    }
    case 'main':
      return mainStep(game, p);
    default:
      return false;
  }
}

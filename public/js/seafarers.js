// 바다 확장: 공식 첫 시나리오 "새로운 해안을 향하여"를 바탕으로 한 변형이다.
import { Game, RES, RES_KO, RES_ICON, COSTS, PIPS, shuffle, fmtHand } from './game.js';

const SQ3 = Math.sqrt(3);
const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
const vkey = (x, y) => `${Math.round(x * 100)},${Math.round(y * 100)}`;
const emptyHand = () => Object.fromEntries(RES.map((r) => [r, 0]));
const sumHand = (h) => RES.reduce((s, r) => s + (h[r] || 0), 0);
const ckey = (q, r) => `${q},${r}`;
const axialDistance = (a, b) => {
  const dq = a.q - b.q;
  const dr = a.r - b.r;
  return Math.max(Math.abs(dq), Math.abs(dr), Math.abs(dq + dr));
};
const ok = () => ({ ok: true });
const fail = (error) => ({ ok: false, error });

function noAdjacentRed(specs) {
  const at = new Map(specs.map((x) => [ckey(x.q, x.r), x]));
  return specs.every((x) => {
    if (x.num !== 6 && x.num !== 8) return true;
    return DIRS.every(([dq, dr]) => {
      const y = at.get(ckey(x.q + dq, x.r + dr));
      return !y || (y.num !== 6 && y.num !== 8);
    });
  });
}

export function buildSeaBoard(rng) {
  const center = { q: -1, r: 0 };
  const coords = [];
  for (let r = -4; r <= 4; r++) {
    for (let q = -4; q <= 4; q++) {
      if (Math.abs(q + r) <= 4) coords.push({ q, r });
    }
  }

  const mainKeys = new Set(coords.filter((c) => axialDistance(c, center) <= 2).map((c) => ckey(c.q, c.r)));
  const islandGroups = [
    [{ q: 1, r: -4 }, { q: 2, r: -4 }, { q: 2, r: -3 }],
    [{ q: 3, r: -1 }, { q: 3, r: 0 }, { q: 4, r: -1 }],
    [{ q: -1, r: 4 }, { q: 0, r: 4 }, { q: 0, r: 3 }],
  ];
  const islandByKey = new Map();
  islandGroups.forEach((group, i) => group.forEach((c) => islandByKey.set(ckey(c.q, c.r), i + 1)));

  let specs;
  for (let attempt = 0; attempt < 2000; attempt++) {
    const mainTerrain = shuffle([
      ...Array(4).fill('lumber'),
      ...Array(4).fill('wool'),
      ...Array(4).fill('grain'),
      ...Array(3).fill('brick'),
      ...Array(3).fill('ore'),
      'desert',
    ], rng);
    const mainNums = shuffle([2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12], rng);
    const islandTerrain = shuffle(['gold', 'gold', 'grain', 'brick', 'brick', 'ore', 'ore', 'wool', 'lumber'], rng);
    const islandNums = shuffle([3, 4, 5, 6, 8, 9, 10, 11, 12], rng);
    let mt = 0;
    let mn = 0;
    let it = 0;
    let inn = 0;
    specs = coords.map((c) => {
      const key = ckey(c.q, c.r);
      if (mainKeys.has(key)) {
        const terrain = mainTerrain[mt++];
        return { ...c, terrain, island: 0, num: terrain === 'desert' ? null : mainNums[mn++] };
      }
      const island = islandByKey.get(key);
      if (island) return { ...c, terrain: islandTerrain[it++], island, num: islandNums[inn++] };
      return { ...c, terrain: 'sea', island: null, num: null };
    });
    if (noAdjacentRed(specs)) break;
  }

  const hexes = specs.map((x, id) => ({
    id,
    q: x.q,
    r: x.r,
    terrain: x.terrain,
    island: x.island,
    res: RES.includes(x.terrain) ? x.terrain : null,
    num: x.num,
    x: SQ3 * (x.q + x.r / 2),
    y: 1.5 * x.r,
    vertices: [],
  }));
  const vertices = {};
  const edges = {};
  for (const hex of hexes) {
    const corners = [];
    for (let i = 0; i < 6; i++) {
      const ang = ((60 * i - 30) * Math.PI) / 180;
      corners.push([hex.x + Math.cos(ang), hex.y + Math.sin(ang)]);
    }
    const keys = corners.map(([x, y]) => vkey(x, y));
    keys.forEach((key, i) => {
      if (!vertices[key]) vertices[key] = { id: key, x: corners[i][0], y: corners[i][1], hexes: [], nbrs: [], edges: [], port: null };
      vertices[key].hexes.push(hex.id);
      hex.vertices.push(key);
    });
    for (let i = 0; i < 6; i++) {
      const a = keys[i];
      const b = keys[(i + 1) % 6];
      const ek = a < b ? `${a}|${b}` : `${b}|${a}`;
      if (!edges[ek]) edges[ek] = { id: ek, a: a < b ? a : b, b: a < b ? b : a, hexes: [] };
      edges[ek].hexes.push(hex.id);
    }
  }
  for (const e of Object.values(edges)) {
    vertices[e.a].edges.push(e.id);
    vertices[e.b].edges.push(e.id);
    vertices[e.a].nbrs.push(e.b);
    vertices[e.b].nbrs.push(e.a);
  }

  const mainCenter = { x: SQ3 * center.q, y: 0 };
  const coast = Object.values(edges)
    .filter((e) => {
      const hs = e.hexes.map((id) => hexes[id]);
      return hs.some((x) => x.island === 0) && hs.some((x) => x.terrain === 'sea');
    })
    .map((e) => {
      const mx = (vertices[e.a].x + vertices[e.b].x) / 2;
      const my = (vertices[e.a].y + vertices[e.b].y) / 2;
      return { e, mx, my, ang: Math.atan2(my - mainCenter.y, mx - mainCenter.x) };
    })
    .sort((a, b) => a.ang - b.ang);
  const types = shuffle(['any', 'any', 'any', 'any', 'brick', 'lumber', 'wool', 'grain', 'ore'], rng);
  const offset = Math.floor(rng() * coast.length);
  const ports = types.map((type, i) => {
    const o = coast[(offset + Math.floor((i * coast.length) / 9)) % coast.length];
    vertices[o.e.a].port = type;
    vertices[o.e.b].port = type;
    return { edge: o.e.id, type, x: o.mx, y: o.my, a: o.e.a, b: o.e.b };
  });

  const desertId = hexes.findIndex((h) => h.terrain === 'desert');
  const pirateStartId = hexes
    .filter((h) => h.terrain === 'sea')
    .sort((a, b) => (b.x - a.x) || (a.y - b.y))[0].id;
  return { hexes, vertices, edges, ports, desertId, pirateStartId, mainCenter };
}

export class SeafarersGame extends Game {
  constructor(options = {}) {
    super(options);
    this.variant = 'seafarers';
    this.targetVP = 14;
    this.board = buildSeaBoard(this.rng);
    this.robber = this.board.desertId;
    this.pirate = this.board.pirateStartId;
    this.ships = {};
    this.shipBuiltOn = {};
    this.shipMoved = false;
    this.pendingGold = {};
    this.pendingThreat = null;
    this.players.forEach((p) => {
      p.pieces.ship = 15;
      p.specialVP = 0;
      p.settledIslands = [];
    });
    this.log = [];
    this.say(`바다 확장 시작! ${this.name(this.current)}부터 큰 섬에 마을을 놓습니다.`);
  }

  vertexIslands(v) {
    return [...new Set(this.board.vertices[v].hexes.map((id) => this.board.hexes[id].island).filter((x) => x !== null))];
  }
  vertexHasLand(v) { return this.vertexIslands(v).length > 0; }
  edgeHasSea(e) { return this.board.edges[e].hexes.some((id) => this.board.hexes[id].terrain === 'sea'); }
  edgeHasLand(e) { return this.board.edges[e].hexes.some((id) => this.board.hexes[id].terrain !== 'sea'); }
  edgeAtPirate(e) { return this.board.edges[e].hexes.includes(this.pirate); }

  waitingFor() {
    if (this.phase === 'gold') return Math.min(...Object.keys(this.pendingGold).map(Number));
    return super.waitingFor();
  }
  publicVP(p) { return super.publicVP(p) + this.players[p].specialVP; }

  legalSetupVertices() {
    return Object.keys(this.board.vertices).filter((v) => this.vertexFree(v) && this.vertexIslands(v).includes(0));
  }
  placeSetupSettlement(p, v) {
    if (!this.legalSetupVertices().includes(v)) return fail('첫 마을은 큰 섬에 놓아야 합니다.');
    return super.placeSetupSettlement(p, v);
  }
  setupRoutes() {
    if (!this.lastSetupVertex) return [];
    return this.board.vertices[this.lastSetupVertex].edges
      .filter((e) => this.roads[e] === undefined && this.ships[e] === undefined)
      .map((edge) => ({ edge, kind: this.edgeHasSea(edge) ? 'ship' : 'road' }))
      .filter((x) => x.kind === 'road' ? this.edgeHasLand(x.edge) : !this.edgeAtPirate(x.edge));
  }
  setupRoads() { return this.setupRoutes().filter((x) => x.kind === 'road').map((x) => x.edge); }
  placeSetupRoute(p, e) {
    if (this.phase !== 'setupRoad' || this.current !== p) return fail('지금은 길을 놓을 차례가 아닙니다.');
    const choice = this.setupRoutes().find((x) => x.edge === e);
    if (!choice) return fail('방금 놓은 마을에 이어진 길만 놓을 수 있습니다.');
    if (choice.kind === 'ship') {
      this.ships[e] = p;
      this.shipBuiltOn[e] = this.turnNo;
      this.players[p].pieces.ship--;
      this.say(`${this.name(p)}: 시작 배를 놓았습니다.`);
    } else {
      this.roads[e] = p;
      this.players[p].pieces.road--;
      this.say(`${this.name(p)}: 시작 도로를 놓았습니다.`);
    }
    this.setupIdx++;
    this.updateLongest();
    if (this.setupIdx >= this.n * 2) {
      this.current = this.start;
      this.phase = 'roll';
      this.turnNo = 1;
      this.say(`준비 끝. ${this.name(this.current)}의 차례입니다.`);
    } else {
      this.current = this.setupOrder[this.setupIdx];
      this.phase = 'setupSettlement';
    }
    return ok();
  }

  routeConnects(p, v, kind) {
    const b = this.buildings[v];
    if (b) return b.owner === p;
    const map = kind === 'road' ? this.roads : this.ships;
    return this.board.vertices[v].edges.some((e) => map[e] === p);
  }
  roadOk(p, e) {
    if (this.roads[e] !== undefined || this.ships[e] !== undefined || !this.board.edges[e] || !this.edgeHasLand(e)) return false;
    const E = this.board.edges[e];
    return [E.a, E.b].some((v) => this.routeConnects(p, v, 'road'));
  }
  shipOk(p, e) {
    if (this.roads[e] !== undefined || this.ships[e] !== undefined || !this.board.edges[e] || !this.edgeHasSea(e) || this.edgeAtPirate(e)) return false;
    const E = this.board.edges[e];
    return [E.a, E.b].some((v) => this.routeConnects(p, v, 'ship'));
  }
  legalRoads(p) {
    if (this.players[p].pieces.road <= 0) return [];
    return Object.keys(this.board.edges).filter((e) => this.roadOk(p, e));
  }
  legalShips(p) {
    if (this.players[p].pieces.ship <= 0) return [];
    return Object.keys(this.board.edges).filter((e) => this.shipOk(p, e));
  }
  legalSettlements(p) {
    if (this.players[p].pieces.settlement <= 0) return [];
    return Object.keys(this.board.vertices).filter((v) =>
      this.vertexHasLand(v) && this.vertexFree(v) && this.board.vertices[v].edges.some((e) => this.roads[e] === p || this.ships[e] === p),
    );
  }
  buildShip(p, e) {
    const free = this.phase === 'roadBuilding';
    if (!(this.phase === 'main' || free) || this.current !== p) return fail('지금은 배를 만들 수 없습니다.');
    if (this.players[p].pieces.ship <= 0) return fail('배 말이 없습니다.');
    if (!free && !this.can(p, COSTS.ship)) return fail('자원이 부족합니다. (목재 1, 양모 1)');
    if (!this.shipOk(p, e)) return fail('그 위치에는 배를 놓을 수 없습니다.');
    if (!free) this.pay(p, COSTS.ship);
    this.ships[e] = p;
    this.shipBuiltOn[e] = this.turnNo;
    this.players[p].pieces.ship--;
    this.say(`${this.name(p)}: 배를 만들었습니다.`);
    if (free) {
      this.rbLeft--;
      if (this.rbLeft <= 0 || (!this.legalRoads(p).length && !this.legalShips(p).length)) this.phase = this.rbReturn;
    }
    this.updateLongest();
    this.checkWin();
    return ok();
  }
  playRoadBuilding(p) {
    if (!this.canPlayDev(p, 'roadBuilding')) return fail('도로 건설 카드를 쓸 수 없습니다.');
    if (!this.legalRoads(p).length && !this.legalShips(p).length) return fail('지금은 도로나 배를 놓을 곳이 없습니다.');
    this.takeDev(p, 'roadBuilding');
    this.say(`${this.name(p)}: 도로 건설 카드로 길 2개를 놓습니다.`);
    this.rbReturn = this.phase;
    this.rbLeft = Math.min(2, this.players[p].pieces.road + this.players[p].pieces.ship);
    this.phase = 'roadBuilding';
    return ok();
  }

  buildSettlement(p, v) {
    const result = super.buildSettlement(p, v);
    if (!result.ok) return result;
    const islands = this.vertexIslands(v).filter((id) => id > 0);
    for (const island of islands) {
      if (!this.players[p].settledIslands.includes(island)) {
        this.players[p].settledIslands.push(island);
        this.players[p].specialVP += 2;
        this.say(`🏝️ ${this.name(p)}: 새 섬 첫 정착! 특별 승점 2점`);
      }
    }
    this.checkWin();
    return result;
  }

  produce(t) {
    const logBefore = this.log.length;
    super.produce(t);
    this.pendingGold = {};
    for (const hex of this.board.hexes) {
      if (hex.terrain !== 'gold' || hex.num !== t || hex.id === this.robber) continue;
      for (const v of hex.vertices) {
        const b = this.buildings[v];
        if (b) this.pendingGold[b.owner] = (this.pendingGold[b.owner] || 0) + (b.type === 'city' ? 2 : 1);
      }
    }
    if (Object.keys(this.pendingGold).length && this.log[this.log.length - 1] === '  이번에는 아무도 자원을 받지 못했습니다.') this.log.pop();
    for (const [pid, count] of Object.entries({ ...this.pendingGold })) {
      const p = Number(pid);
      if (this.players[p].isAI) this.autoClaimGold(p, count);
    }
    if (this.log.length === logBefore) this.say('  이번에는 아무도 자원을 받지 못했습니다.');
  }
  autoClaimGold(p, count) {
    const picks = emptyHand();
    for (let i = 0; i < count; i++) {
      const available = RES.filter((r) => this.bank[r] - picks[r] > 0);
      if (!available.length) break;
      available.sort((a, b) => (this.players[p].res[a] + picks[a]) - (this.players[p].res[b] + picks[b]));
      picks[available[0]]++;
    }
    this.claimGold(p, picks);
  }
  claimGold(p, cards) {
    const need = this.pendingGold[p];
    if (need === undefined) return fail('받을 금광 자원이 없습니다.');
    const total = RES.reduce((s, r) => s + (cards[r] || 0), 0);
    if (total !== need) return fail(`금광 자원을 정확히 ${need}장 골라야 합니다.`);
    for (const r of RES) {
      const c = cards[r] || 0;
      if (!Number.isInteger(c) || c < 0 || this.bank[r] < c) return fail('은행에 그 자원이 모자랍니다.');
    }
    for (const r of RES) {
      const c = cards[r] || 0;
      this.bank[r] -= c;
      this.players[p].res[r] += c;
    }
    delete this.pendingGold[p];
    this.say(`  ${this.name(p)} 금광 +${fmtHand(cards)}`);
    if (this.phase === 'gold' && !Object.keys(this.pendingGold).length) this.phase = 'main';
    return ok();
  }
  roll(p, forced = null) {
    const result = super.roll(p, forced);
    if (result.ok && this.phase === 'main' && Object.keys(this.pendingGold).length) this.phase = 'gold';
    if (result.ok && this.dice[0] + this.dice[1] === 7 && this.phase === 'moveRobber') this.phase = 'chooseThreat';
    return result;
  }
  discard(p, cards) {
    const result = super.discard(p, cards);
    if (result.ok && this.phase === 'moveRobber') this.phase = 'chooseThreat';
    return result;
  }
  playKnight(p) {
    const result = super.playKnight(p);
    if (result.ok) this.phase = 'chooseThreat';
    return result;
  }
  chooseThreat(p, kind) {
    if (this.phase !== 'chooseThreat' || this.current !== p) return fail('지금은 도둑이나 해적을 고를 수 없습니다.');
    if (!['robber', 'pirate'].includes(kind)) return fail('도둑 또는 해적을 고르세요.');
    this.phase = kind === 'robber' ? 'moveRobber' : 'movePirate';
    return ok();
  }
  moveRobber(p, hexId, victim = null) {
    if (this.board.hexes[hexId]?.terrain === 'sea') return fail('도둑은 땅 타일에만 놓을 수 있습니다.');
    return super.moveRobber(p, hexId, victim);
  }
  pirateVictims(p, hexId) {
    const set = new Set();
    for (const e of Object.values(this.board.edges)) {
      if (!e.hexes.includes(hexId)) continue;
      const owner = this.ships[e.id];
      if (owner !== undefined && owner !== p && this.cards(owner) > 0) set.add(owner);
    }
    return [...set];
  }
  movePirate(p, hexId, victim = null) {
    if (this.phase !== 'movePirate' || this.current !== p) return fail('지금은 해적을 옮길 수 없습니다.');
    const hex = this.board.hexes[hexId];
    if (!hex || hex.terrain !== 'sea') return fail('해적은 바다 타일에만 놓을 수 있습니다.');
    if (hexId === this.pirate) return fail('해적은 다른 바다로 옮겨야 합니다.');
    const victims = this.pirateVictims(p, hexId);
    if (victims.length && !victims.includes(victim)) return fail('카드를 빼앗을 상대를 고르세요.');
    this.pirate = hexId;
    this.phase = this.robberReturn;
    this.say(`${this.name(p)}: 해적을 옮겼습니다.`);
    if (victims.length) {
      const pool = [];
      for (const r of RES) for (let i = 0; i < this.players[victim].res[r]; i++) pool.push(r);
      const r = pool[Math.floor(this.rng() * pool.length)];
      this.players[victim].res[r]--;
      this.players[p].res[r]++;
      this.say(`  ${this.name(p)}이(가) ${this.name(victim)}에게서 카드 1장을 가져갔습니다.`);
    }
    return ok();
  }

  shipOpenAt(p, e, v) {
    if (this.buildings[v]?.owner === p) return false;
    return !this.board.vertices[v].edges.some((x) => x !== e && this.ships[x] === p);
  }
  movableShips(p) {
    if (this.phase !== 'main' || this.current !== p || this.shipMoved) return [];
    return Object.keys(this.ships).filter((e) => {
      if (this.ships[e] !== p || this.shipBuiltOn[e] >= this.turnNo || this.edgeAtPirate(e)) return false;
      const E = this.board.edges[e];
      return this.shipOpenAt(p, e, E.a) || this.shipOpenAt(p, e, E.b);
    });
  }
  legalShipDestinations(p, from) {
    if (!this.movableShips(p).includes(from)) return [];
    const built = this.shipBuiltOn[from];
    delete this.ships[from];
    delete this.shipBuiltOn[from];
    const out = Object.keys(this.board.edges).filter((e) => this.shipOk(p, e));
    this.ships[from] = p;
    this.shipBuiltOn[from] = built;
    return out;
  }
  moveShip(p, from, to) {
    if (!this.movableShips(p).includes(from)) return fail('그 배는 이동할 수 없습니다. 열린 항로 끝의 오래된 배만 가능합니다.');
    const choices = this.legalShipDestinations(p, from);
    if (!choices.includes(to)) return fail('그 위치로 배를 옮길 수 없습니다.');
    delete this.ships[from];
    delete this.shipBuiltOn[from];
    this.ships[to] = p;
    this.shipBuiltOn[to] = this.turnNo;
    this.shipMoved = true;
    this.say(`${this.name(p)}: 배를 이동했습니다.`);
    this.updateLongest();
    this.checkWin();
    return ok();
  }

  roadLength(p) {
    const items = [
      ...Object.keys(this.roads).filter((e) => this.roads[e] === p).map((e) => ({ e, kind: 'road' })),
      ...Object.keys(this.ships).filter((e) => this.ships[e] === p).map((e) => ({ e, kind: 'ship' })),
    ];
    if (!items.length) return 0;
    const adj = {};
    for (const item of items) {
      const E = this.board.edges[item.e];
      (adj[E.a] ||= []).push(item);
      (adj[E.b] ||= []).push(item);
    }
    let best = 0;
    const used = new Set();
    const dfs = (v, len, lastKind) => {
      best = Math.max(best, len);
      const b = this.buildings[v];
      if (b && b.owner !== p && len > 0) return;
      for (const item of adj[v] || []) {
        if (used.has(item.e)) continue;
        if (lastKind && lastKind !== item.kind && b?.owner !== p) continue;
        used.add(item.e);
        const E = this.board.edges[item.e];
        dfs(E.a === v ? E.b : E.a, len + 1, item.kind);
        used.delete(item.e);
      }
    };
    Object.keys(adj).forEach((v) => dfs(v, 0, null));
    return best;
  }
  updateLongest() {
    const before = this.longestHolder;
    super.updateLongest();
    if (this.longestHolder !== before && this.longestHolder !== -1) {
      this.say(`⛵ 바다 확장에서는 도로와 배를 합쳐 가장 긴 교역로를 계산합니다.`);
    }
  }
  endTurn(p) {
    const result = super.endTurn(p);
    if (result.ok) this.shipMoved = false;
    return result;
  }
  invariants() {
    const errs = super.invariants();
    this.players.forEach((pl, i) => {
      const ships = Object.values(this.ships).filter((owner) => owner === i).length;
      if (ships + pl.pieces.ship !== 15) errs.push(`${pl.name} 배 말 불일치`);
    });
    return errs;
  }
}

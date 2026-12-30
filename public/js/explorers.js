// CATAN 탐험가와 해적 (Explorers & Pirates) 시나리오 1 "육지다!" (Land Ho!)
// 공식 규칙서(2015년판) 1~5쪽을 옮겼다. 시작 섬과 시작 말 자리는 규칙서 그림 그대로다.
//   - 도시, 발전 카드, 도둑, 가장 긴 도로, 최대 기사단, 항구가 없다.
//   - 배는 바닷길(바다 타일의 변)을 따라 한 턴에 4칸 움직이고, 개척자를 실어 새 땅에 마을을 세운다.
//   - 가려진 타일은 배 끝이 그 타일의 꼭짓점을 가리키면 뒤집힌다.
//   - 주사위로 자원을 못 받은 사람은 금화 1개를 받는다.
import { Game, RES, RES_KO, RES_ICON, COSTS, shuffle, fmtHand } from './game.js';

const SQ3 = Math.sqrt(3);
const vkey = (x, y) => `${Math.round(x * 100)},${Math.round(y * 100)}`;
const ok = () => ({ ok: true });
const fail = (error) => ({ ok: false, error });

export const EP_COSTS = {
  road: COSTS.road,
  settlement: COSTS.settlement,
  settler: COSTS.settlement,
  ship: { lumber: 1, wool: 1 },
  harbor: { grain: 2, ore: 2 },
};
export const EP_TARGET = 8;
export const EP_MOVE = 4; // 배 한 척이 한 턴에 쓰는 이동력
export const EP_BOOST = 2; // 양모 1장으로 더 얻는 이동력

// 틀 안의 칸: 줄마다 [처음 k, 마지막 k] (k는 2씩 늘어난다). 칸 이름은 'k,줄'.
const ROWS = [[4, 14], [3, 15], [2, 16], [1, 17], [2, 16], [3, 15], [4, 14]];
// 시작 섬 (규칙서 2쪽 그림)
const START_ISLAND = {
  '4,0': ['ore', 11], '6,0': ['lumber', 9],
  '3,1': ['grain', 3], '5,1': ['wool', 8],
  '2,2': ['brick', 4], '4,2': ['wool', 10],
  '1,3': ['wool', 6], '3,3': ['ore', 12], '5,3': ['lumber', 8],
  '2,4': ['grain', 10], '4,4': ['wool', 4],
  '3,5': ['lumber', 11], '5,5': ['brick', 6],
  '4,6': ['ore', 3], '6,6': ['lumber', 5],
};
// 가려진 칸: 북쪽(초록 달)과 남쪽(주황 해)
const UNKNOWN = {
  north: ['12,0', '14,0', '11,1', '13,1', '15,1', '10,2', '14,2', '16,2'],
  south: ['10,4', '14,4', '16,4', '11,5', '13,5', '15,5', '12,6', '14,6'],
};
// 더미: 구역마다 땅 6칸과 바다 2칸, 숫자 토큰 6개.
// 땅의 종류는 규칙서의 타일 판(12번, 13번) 그림에서 옮겼다.
// 숫자 12개(3, 4, 4, 5, 5, 6, 8, 9, 9, 10, 10, 11)를 두 더미로 나누는 법은 규칙서에 적혀 있지 않아, 고르게 나눴다.
const STACKS = {
  north: { terrain: ['ore', 'ore', 'wool', 'brick', 'grain', 'lumber', 'sea', 'sea'], nums: [3, 4, 5, 8, 9, 10] },
  south: { terrain: ['grain', 'grain', 'ore', 'brick', 'lumber', 'wool', 'sea', 'sea'], nums: [4, 5, 6, 9, 10, 11] },
};
// 시작 말 자리: 칸과 그 칸의 꼭짓점 번호 (0 오른쪽 위, 1 오른쪽 아래, 2 아래, 3 왼쪽 아래, 4 왼쪽 위, 5 위)
const STARTS = [
  { harbor: ['6,6', 5], ship: ['6,6', 5, 0], settlement: ['4,0', 2], road: ['4,0', 2, 1] },
  { harbor: ['6,0', 2], ship: ['6,0', 2, 1], settlement: ['4,6', 5], road: ['4,6', 5, 0] },
  { harbor: ['5,3', 5], ship: ['5,3', 5, 0], settlement: ['1,3', 5], road: ['1,3', 5, 0] },
  { harbor: ['5,3', 2], ship: ['5,3', 2, 1], settlement: ['1,3', 1], road: ['3,3', 3, 2] },
];

export function buildExplorersBoard() {
  const hexes = [];
  const areaOf = new Map();
  for (const area of Object.keys(UNKNOWN)) for (const cell of UNKNOWN[area]) areaOf.set(cell, area);
  ROWS.forEach(([from, to], row) => {
    for (let k = from; k <= to; k += 2) {
      const cell = `${k},${row}`;
      const land = START_ISLAND[cell];
      const area = areaOf.get(cell) || null;
      const terrain = land ? land[0] : area ? 'unknown' : 'sea';
      hexes.push({
        id: hexes.length, q: (k - row) / 2, r: row, cell, terrain, area,
        island: land ? 0 : null,
        res: land ? land[0] : null,
        num: land ? land[1] : null,
        x: (SQ3 / 2) * (k - 9), y: 1.5 * (row - 3),
        vertices: [],
      });
    }
  });
  const vertices = {};
  const edges = {};
  for (const hex of hexes) {
    const corners = [];
    for (let i = 0; i < 6; i++) {
      const angle = ((60 * i - 30) * Math.PI) / 180;
      corners.push([hex.x + Math.cos(angle), hex.y + Math.sin(angle)]);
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
      const edge = a < b ? `${a}|${b}` : `${b}|${a}`;
      if (!edges[edge]) edges[edge] = { id: edge, a: a < b ? a : b, b: a < b ? b : a, hexes: [] };
      edges[edge].hexes.push(hex.id);
    }
  }
  for (const edge of Object.values(edges)) {
    vertices[edge.a].edges.push(edge.id);
    vertices[edge.b].edges.push(edge.id);
    vertices[edge.a].nbrs.push(edge.b);
    vertices[edge.b].nbrs.push(edge.a);
  }
  const main = hexes.filter((hx) => hx.island === 0);
  return {
    hexes, vertices, edges, ports: [], desertId: -1,
    mainCenter: { x: main.reduce((s, hx) => s + hx.x, 0) / main.length, y: main.reduce((s, hx) => s + hx.y, 0) / main.length },
  };
}

export class ExplorersGame extends Game {
  constructor(opts = {}) {
    super(opts);
    const rng = this.rng;
    this.variant = 'ep';
    this.scenario = 'landho';
    this.targetVP = EP_TARGET;
    this.board = buildExplorersBoard();
    this.robber = -1; // 도둑이 없다
    this.devDeck = [];
    this.buildings = {};
    this.roads = {};
    this.fleet = []; // { id, owner, edge, cargo, used, boosted }
    this.shipSeq = 0;
    this.goldBuys = 0;
    // 가려진 더미는 판이 아니라 게임에 둔다 (방에서 가려 보내기 쉽게)
    this.epStacks = { north: shuffle(STACKS.north.terrain, rng), south: shuffle(STACKS.south.terrain, rng) };
    this.epNumbers = { north: shuffle(STACKS.north.nums, rng), south: shuffle(STACKS.south.nums, rng) };
    this.log = [];
    this.say(`탐험가와 해적 「육지다!」 시작! 승점 ${EP_TARGET}점을 먼저 모으면 이깁니다.`);

    const cellHex = (cell) => this.board.hexes.find((hx) => hx.cell === cell);
    const corner = ([cell, i]) => cellHex(cell).vertices[i];
    const edgeOf = ([cell, i, j]) => {
      const a = cellHex(cell).vertices[i];
      const b = cellHex(cell).vertices[j];
      return a < b ? `${a}|${b}` : `${b}|${a}`;
    };
    // 시작 자리 넷 가운데 누가 어디에 앉을지는 판마다 섞는다 (규칙서: 색을 고르면 자리가 정해진다)
    const seats = shuffle([0, 1, 2, 3], rng).slice(0, this.n);
    this.players.forEach((pl, p) => {
      pl.pieces = { road: 15, settlement: 5, harbor: 4, ship: 3, settler: 2, city: 0 };
      pl.gold = 2;
      const at = STARTS[seats[p]];
      this.buildings[corner(at.harbor)] = { owner: p, type: 'harbor', basin: null };
      pl.pieces.harbor--;
      this.fleet.push({ id: ++this.shipSeq, owner: p, edge: edgeOf(at.ship), cargo: 'settler', used: 0, boosted: false });
      pl.pieces.ship--;
      pl.pieces.settler--;
      const home = corner(at.settlement);
      this.buildings[home] = { owner: p, type: 'settlement' };
      pl.pieces.settlement--;
      this.roads[edgeOf(at.road)] = p;
      pl.pieces.road--;
      const got = { brick: 0, lumber: 0, wool: 0, grain: 0, ore: 0 };
      for (const hid of this.board.vertices[home].hexes) {
        const res = this.board.hexes[hid].res;
        if (res) {
          pl.res[res]++;
          this.bank[res]--;
          got[res]++;
        }
      }
      this.say(`${this.name(p)}: 시작 자원 ${fmtHand(got)}, 금화 2개`);
    });
    this.setupIdx = this.n * 2;
    this.current = this.start;
    this.phase = 'roll';
    this.turnNo = 1;
    this.say(`${this.name(this.current)}의 차례입니다.`);
  }

  // ----- 판 읽기
  isLand(hex) { return RES.includes(hex.terrain); }
  vertexUnknown(v) { return this.board.vertices[v].hexes.some((id) => this.board.hexes[id].terrain === 'unknown'); }
  vertexLand(v) { return this.board.vertices[v].hexes.some((id) => this.isLand(this.board.hexes[id])); }
  // 바닷길: 바다 타일의 변, 그리고 틀에 닿은 변. 가려진 타일의 변은 아니다.
  seaRoute(e) {
    const E = this.board.edges[e];
    if (!E) return false;
    const around = E.hexes.map((id) => this.board.hexes[id]);
    if (around.some((hx) => hx.terrain === 'unknown')) return false;
    return around.length === 1 || around.some((hx) => hx.terrain === 'sea');
  }
  landPath(e) {
    const around = this.board.edges[e].hexes.map((id) => this.board.hexes[id]);
    return around.some((hx) => this.isLand(hx)) && !around.some((hx) => hx.terrain === 'unknown');
  }
  coastal(v) {
    const V = this.board.vertices[v];
    return V.hexes.length < 3 || V.hexes.some((id) => this.board.hexes[id].terrain === 'sea');
  }
  shipsAt(e) { return this.fleet.filter((s) => s.edge === e); }
  ship(id) { return this.fleet.find((s) => s.id === id) || null; }
  ownShips(p) { return this.fleet.filter((s) => s.owner === p); }
  shipEnds(s) { const E = this.board.edges[s.edge]; return [E.a, E.b]; }
  movesLeft(s) { return EP_MOVE + (s.boosted ? EP_BOOST : 0) - s.used; }
  myTurn(p, ...phases) { return this.current === p && phases.includes(this.phase); }

  // ----- 점수
  publicVP(p) {
    let v = 0;
    for (const b of Object.values(this.buildings)) if (b.owner === p) v += b.type === 'harbor' ? 2 : 1;
    return v;
  }
  updateLongest() { /* 가장 긴 도로 점수가 없다 */ }
  tradeRatio() { return 3; }

  // ----- 주사위
  roll(p, forced = null) {
    const r = super.roll(p, forced);
    if (!r.ok) return r;
    if (this.dice[0] + this.dice[1] === 7) {
      if (this.phase === 'moveRobber') this.phase = 'main'; // 도둑이 없어서 옮길 것이 없다
      return r;
    }
    const got = new Set(this.lastProduction.gains.map((g) => g.player));
    const comp = this.players.map((_, i) => i).filter((i) => !got.has(i));
    for (const i of comp) this.players[i].gold++;
    this.lastProduction.gold = comp;
    if (comp.length) this.say(`  🪙 자원을 못 받은 ${comp.map((i) => this.name(i)).join(', ')}: 금화 +1`);
    return r;
  }
  discard(p, cards) {
    const r = super.discard(p, cards);
    if (r.ok && this.phase === 'moveRobber') this.phase = 'main';
    return r;
  }

  // ----- 건설
  roadOk(p, e) { return super.roadOk(p, e) && this.landPath(e); }
  legalSettlements(p) { return super.legalSettlements(p).filter((v) => this.vertexLand(v) && !this.vertexUnknown(v)); }
  legalCities() { return []; }
  buildCity() { return fail('이 게임에는 도시가 없습니다. 항구 마을을 지으세요.'); }
  buyDev() { return fail('이 게임에는 발전 카드가 없습니다.'); }

  legalHarbors(p) {
    if (this.players[p].pieces.harbor <= 0) return [];
    return this.ownVertices(p, 'settlement').filter((v) => this.coastal(v));
  }
  buildHarbor(p, v) {
    if (!this.myTurn(p, 'main')) return fail('지금은 항구 마을을 지을 수 없습니다.');
    if (this.players[p].pieces.harbor <= 0) return fail('항구 마을 말이 없습니다.');
    if (!this.can(p, EP_COSTS.harbor)) return fail('자원이 부족합니다. (곡물 2, 광석 2)');
    if (!this.legalHarbors(p).includes(v)) return fail('바다에 닿은 내 마을만 항구 마을로 바꿀 수 있습니다.');
    this.pay(p, EP_COSTS.harbor);
    this.buildings[v] = { owner: p, type: 'harbor', basin: null };
    this.players[p].pieces.harbor--;
    this.players[p].pieces.settlement++;
    this.say(`${this.name(p)}: 항구 마을로 바꿨습니다. (승점 2점)`);
    this.checkWin();
    return ok();
  }

  // 배를 놓을 수 있는 바닷길: 내 항구 마을에 바로 붙은 곳
  legalShipSpots(p) {
    const out = new Set();
    for (const v of this.ownVertices(p, 'harbor')) {
      for (const e of this.board.vertices[v].edges) {
        const E = this.board.edges[e];
        if (this.seaRoute(e) && this.shipsAt(e).length < 2 && !this.vertexUnknown(E.a) && !this.vertexUnknown(E.b)) out.add(e);
      }
    }
    return [...out];
  }
  // replace: 배 말이 다 나가 있을 때, 거둬들일 내 배의 번호
  buildShip(p, e, replace = null) {
    if (!this.myTurn(p, 'main')) return fail('지금은 배를 지을 수 없습니다.');
    if (!this.can(p, EP_COSTS.ship)) return fail('자원이 부족합니다. (목재 1, 양모 1)');
    const pl = this.players[p];
    const old = pl.pieces.ship <= 0 ? this.ship(replace) : null;
    if (pl.pieces.ship <= 0 && (!old || old.owner !== p)) return fail('배 말이 없습니다. 거둬들일 내 배를 고르세요.');
    if (old) this.removeShip(old);
    if (!this.legalShipSpots(p).includes(e)) {
      if (old) { this.fleet.push(old); pl.pieces.ship--; if (old.cargo === 'settler') pl.pieces.settler--; }
      return fail('내 항구 마을에 붙은 바닷길에만 배를 놓을 수 있습니다.');
    }
    this.pay(p, EP_COSTS.ship);
    this.fleet.push({ id: ++this.shipSeq, owner: p, edge: e, cargo: null, used: 0, boosted: false });
    pl.pieces.ship--;
    this.say(`${this.name(p)}: 배를 지었습니다.${old ? ' (다른 배 한 척을 거둬들였습니다)' : ''}`);
    return ok();
  }
  removeShip(s) {
    this.fleet = this.fleet.filter((x) => x !== s);
    this.players[s.owner].pieces.ship++;
    if (s.cargo === 'settler') this.players[s.owner].pieces.settler++;
  }

  // 개척자를 둘 수 있는 곳: 내 항구 마을의 빈 정박지, 또는 내 항구 마을에 붙어 있는 내 빈 배
  settlerSpots(p) {
    if (this.players[p].pieces.settler <= 0) return { harbors: [], ships: [] };
    const mine = this.ownVertices(p, 'harbor');
    return {
      harbors: mine.filter((v) => !this.buildings[v].basin),
      ships: this.ownShips(p).filter((s) => !s.cargo && this.shipEnds(s).some((v) => mine.includes(v))).map((s) => s.id),
    };
  }
  // target: 항구 마을의 꼭짓점, 또는 배 번호
  buildSettler(p, target) {
    if (!this.myTurn(p, 'main')) return fail('지금은 개척자를 만들 수 없습니다.');
    if (this.players[p].pieces.settler <= 0) return fail('개척자 말이 없습니다.');
    if (!this.can(p, EP_COSTS.settler)) return fail('자원이 부족합니다. (벽돌, 목재, 양모, 곡물 각 1)');
    const spots = this.settlerSpots(p);
    if (typeof target === 'number' && spots.ships.includes(target)) this.ship(target).cargo = 'settler';
    else if (typeof target === 'string' && spots.harbors.includes(target)) this.buildings[target].basin = 'settler';
    else return fail('내 항구 마을의 빈 자리나, 항구 마을에 붙어 있는 내 빈 배에만 둘 수 있습니다.');
    this.pay(p, EP_COSTS.settler);
    this.players[p].pieces.settler--;
    this.say(`${this.name(p)}: 개척자를 만들었습니다.`);
    return ok();
  }

  // ----- 거래
  buyGold(p, res) {
    if (!this.myTurn(p, 'main')) return fail('지금은 거래할 수 없습니다.');
    if (!RES.includes(res) || this.players[p].res[res] < 3) return fail('같은 자원 3장이 필요합니다.');
    this.players[p].res[res] -= 3;
    this.bank[res] += 3;
    this.players[p].gold++;
    this.say(`${this.name(p)}: ${RES_ICON[res]}3 → 🪙1`);
    return ok();
  }
  goldTrade(p, res) {
    if (!this.myTurn(p, 'main')) return fail('지금은 거래할 수 없습니다.');
    if (!RES.includes(res)) return fail('자원을 고르세요.');
    if (this.goldBuys >= 2) return fail('금화로 사는 것은 한 턴에 두 번까지입니다.');
    if (this.players[p].gold < 2) return fail('금화 2개가 필요합니다.');
    if (this.bank[res] < 1) return fail('은행에 그 자원이 없습니다.');
    this.players[p].gold -= 2;
    this.bank[res]--;
    this.players[p].res[res]++;
    this.goldBuys++;
    this.say(`${this.name(p)}: 🪙2 → ${RES_ICON[res]}1`);
    return ok();
  }

  // ----- 이동 단계
  // 배가 갈 수 있는 바닷길과 드는 이동력. 가려진 타일을 발견하는 자리에서는 더 나아가지 못한다.
  shipMoves(id) {
    const s = this.ship(id);
    const out = new Map();
    if (!s) return out;
    const left = this.movesLeft(s);
    const dist = new Map([[s.edge, 0]]);
    let frontier = [s.edge];
    while (frontier.length) {
      const next = [];
      for (const e of frontier) {
        const d = dist.get(e);
        if (d >= left) continue;
        const E = this.board.edges[e];
        if (e !== s.edge && (this.vertexUnknown(E.a) || this.vertexUnknown(E.b))) continue;
        for (const v of [E.a, E.b]) {
          for (const e2 of this.board.vertices[v].edges) {
            if (dist.has(e2) || !this.seaRoute(e2)) continue;
            dist.set(e2, d + 1);
            next.push(e2);
          }
        }
      }
      frontier = next;
    }
    for (const [e, d] of dist) {
      if (e !== s.edge && this.shipsAt(e).length < 2) out.set(e, d);
    }
    return out;
  }
  movableShips(p) {
    if (!this.myTurn(p, 'main', 'move')) return [];
    return this.ownShips(p).filter((s) => this.shipMoves(s.id).size > 0 || this.landSpots(s.id).length > 0 || this.canLoad(s.id) || this.canUnload(s.id).length > 0).map((s) => s.id);
  }
  moveShip(p, id, e) {
    if (!this.myTurn(p, 'main', 'move')) return fail('지금은 배를 움직일 수 없습니다.');
    const s = this.ship(id);
    if (!s || s.owner !== p) return fail('내 배가 아닙니다.');
    const cost = this.shipMoves(id).get(e);
    if (cost === undefined) return fail('그 자리까지는 갈 수 없습니다.');
    s.edge = e;
    s.used += cost;
    this.phase = 'move';
    const found = [];
    for (const v of this.shipEnds(s)) {
      for (const hid of this.board.vertices[v].hexes) {
        const hex = this.board.hexes[hid];
        if (hex.terrain === 'unknown') found.push(this.discover(p, hex));
      }
    }
    if (found.length) s.used = EP_MOVE + (s.boosted ? EP_BOOST : 0); // 발견하면 그 배는 더 못 움직인다
    else this.say(`${this.name(p)}: 배를 ${cost}칸 움직였습니다.`);
    return ok();
  }
  discover(p, hex) {
    const terrain = this.epStacks[hex.area].pop();
    hex.terrain = terrain;
    const pl = this.players[p];
    if (terrain === 'sea') {
      pl.gold += 2;
      this.say(`🔭 ${this.name(p)}: 바다를 발견했습니다. 금화 +2`);
    } else {
      hex.res = terrain;
      hex.num = this.epNumbers[hex.area].pop();
      hex.island = hex.area === 'north' ? 1 : 2;
      const paid = this.bank[terrain] > 0;
      if (paid) {
        this.bank[terrain]--;
        pl.res[terrain]++;
      }
      this.say(`🔭 ${this.name(p)}: ${RES_KO[terrain]} 땅(${hex.num})을 발견했습니다.${paid ? ` ${RES_ICON[terrain]}+1` : ''}`);
    }
    this.lastDiscovery = { seq: (this.lastDiscovery?.seq || 0) + 1, hex: hex.id, by: p, terrain };
    return hex.id;
  }
  boostShip(p, id) {
    if (!this.myTurn(p, 'main', 'move')) return fail('지금은 쓸 수 없습니다.');
    const s = this.ship(id);
    if (!s || s.owner !== p) return fail('내 배가 아닙니다.');
    if (s.boosted) return fail('한 척에 한 턴 한 번만 쓸 수 있습니다.');
    if (this.players[p].res.wool < 1) return fail('양모 1장이 필요합니다.');
    this.players[p].res.wool--;
    this.bank.wool++;
    s.boosted = true;
    this.say(`${this.name(p)}: 양모 1장으로 배를 2칸 더 움직입니다.`);
    return ok();
  }
  // 빈 배의 끝이 개척자가 있는 내 항구 마을을 가리키면 태울 수 있다
  canLoad(id) {
    const s = this.ship(id);
    if (!s || s.cargo) return null;
    return this.shipEnds(s).find((v) => this.buildings[v]?.owner === s.owner && this.buildings[v].type === 'harbor' && this.buildings[v].basin === 'settler') || null;
  }
  loadSettler(p, id) {
    if (!this.myTurn(p, 'main', 'move')) return fail('지금은 태울 수 없습니다.');
    const s = this.ship(id);
    const v = s && s.owner === p ? this.canLoad(id) : null;
    if (!v) return fail('개척자가 있는 내 항구 마을 옆의 빈 배만 태울 수 있습니다.');
    this.buildings[v].basin = null;
    s.cargo = 'settler';
    this.phase = 'move';
    this.say(`${this.name(p)}: 개척자를 배에 태웠습니다.`);
    return ok();
  }
  canUnload(id) {
    const s = this.ship(id);
    if (!s || s.cargo !== 'settler') return [];
    return this.shipEnds(s).filter((v) => this.buildings[v]?.owner === s.owner && this.buildings[v].type === 'harbor' && !this.buildings[v].basin);
  }
  unloadSettler(p, id, v) {
    if (!this.myTurn(p, 'main', 'move')) return fail('지금은 내릴 수 없습니다.');
    const s = this.ship(id);
    if (!s || s.owner !== p || !this.canUnload(id).includes(v)) return fail('자리가 빈 내 항구 마을에만 내릴 수 있습니다.');
    s.cargo = null;
    this.buildings[v].basin = 'settler';
    this.phase = 'move';
    this.say(`${this.name(p)}: 개척자를 항구 마을에 내렸습니다.`);
    return ok();
  }
  // 개척자를 실은 배의 끝이 가리키는 땅 꼭짓점 (거리 규칙을 지켜야 한다)
  landSpots(id) {
    const s = this.ship(id);
    if (!s || s.cargo !== 'settler' || this.players[s.owner].pieces.settlement <= 0) return [];
    return this.shipEnds(s).filter((v) => this.vertexLand(v) && !this.vertexUnknown(v) && this.vertexFree(v));
  }
  landSettler(p, id, v) {
    if (!this.myTurn(p, 'main', 'move')) return fail('지금은 마을을 세울 수 없습니다.');
    const s = this.ship(id);
    if (!s || s.owner !== p || !this.landSpots(id).includes(v)) return fail('개척자를 실은 내 배의 끝이 가리키는 땅에만 마을을 세울 수 있습니다. (이웃 마을과 붙을 수 없음)');
    this.removeShip(s);
    this.buildings[v] = { owner: p, type: 'settlement' };
    this.players[p].pieces.settlement--;
    this.phase = 'move';
    this.say(`⛵ ${this.name(p)}: 개척자가 내려 마을을 세웠습니다.`);
    this.checkWin();
    return ok();
  }

  endTurn(p) {
    if (!this.myTurn(p, 'main', 'move')) return fail('지금은 턴을 끝낼 수 없습니다.');
    this.phase = 'main';
    for (const s of this.fleet) {
      s.used = 0;
      s.boosted = false;
    }
    this.goldBuys = 0;
    return super.endTurn(p);
  }

  // ----- 점검용
  invariants() {
    const errs = [];
    for (const r of RES) {
      let t = this.bank[r];
      if (this.bank[r] < 0) errs.push(`은행 ${r} 음수`);
      for (const pl of this.players) {
        t += pl.res[r];
        if (pl.res[r] < 0) errs.push(`${pl.name} ${r} 음수`);
      }
      if (t !== 19) errs.push(`${r} 총량 ${t} != 19`);
    }
    this.players.forEach((pl, i) => {
      const count = (type) => Object.values(this.buildings).filter((b) => b.owner === i && b.type === type).length;
      const ships = this.ownShips(i);
      const settlers = ships.filter((s) => s.cargo === 'settler').length + Object.values(this.buildings).filter((b) => b.owner === i && b.basin === 'settler').length;
      if (count('settlement') + pl.pieces.settlement !== 5) errs.push(`${pl.name} 마을 말 불일치`);
      if (count('harbor') + pl.pieces.harbor !== 4) errs.push(`${pl.name} 항구 마을 말 불일치`);
      if (ships.length + pl.pieces.ship !== 3) errs.push(`${pl.name} 배 말 불일치`);
      if (settlers + pl.pieces.settler !== 2) errs.push(`${pl.name} 개척자 말 불일치`);
      if (Object.values(this.roads).filter((o) => o === i).length + pl.pieces.road !== 15) errs.push(`${pl.name} 도로 말 불일치`);
      if (pl.gold < 0) errs.push(`${pl.name} 금화 음수`);
    });
    for (const e of new Set(this.fleet.map((s) => s.edge))) {
      if (this.shipsAt(e).length > 2) errs.push('한 바닷길에 배가 셋 이상');
      if (!this.seaRoute(e)) errs.push('배가 바닷길 밖에 있음');
    }
    for (const area of ['north', 'south']) {
      const hidden = this.board.hexes.filter((hx) => hx.area === area && hx.terrain === 'unknown').length;
      if (hidden !== this.epStacks[area].length) errs.push(`${area} 더미와 가려진 칸 수가 다름`);
    }
    return errs;
  }
}

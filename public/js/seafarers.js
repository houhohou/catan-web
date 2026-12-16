// 바다 확장: 공식 첫 시나리오 "새로운 해안을 향하여" 규칙 엔진.
import { Game, RES, COSTS, fmtHand, iga } from './game.js';
import { buildOfficialSeaBoard } from './official-seafarers-board.js';
import { buildScenarioBoard, SCENARIOS, SCENARIO_KO, SCENARIO_VP } from './seafarers-scenarios.js';

export { SCENARIOS, SCENARIO_KO };

export { buildOfficialSeaBoard as buildSeaBoard };

const emptyHand = () => Object.fromEntries(RES.map((r) => [r, 0]));
const sumHand = (h) => RES.reduce((s, r) => s + (h[r] || 0), 0);
const ok = () => ({ ok: true });
const fail = (error) => ({ ok: false, error });

export class SeafarersGame extends Game {
  constructor(options = {}) {
    super(options);
    this.variant = 'seafarers';
    // 시나리오: shores(새로운 해안으로), four(네 개의 섬), fog(안개 섬), desert(사막을 건너)
    this.scenario = SCENARIOS.includes(options.scenario) ? options.scenario : 'shores';
    this.targetVP = SCENARIO_VP[this.scenario];
    this.board = this.scenario === 'shores' ? buildOfficialSeaBoard(this.rng, this.n) : buildScenarioBoard(this.scenario, this.rng, this.n);
    // 안개 섬의 가려진 더미는 판이 아니라 게임에 둔다 (남에게 보내는 화면 정보에서 가리기 쉽게)
    this.fogTerrain = this.board.fogTerrain || null;
    this.fogNumbers = this.board.fogNumbers || null;
    delete this.board.fogTerrain;
    delete this.board.fogNumbers;
    this.goldReturn = null;
    this.robber = this.board.robberStartId;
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
    const where = { shores: '큰 섬에', four: '원하는 섬에', fog: '위쪽이나 아래쪽 섬에', desert: '사막 아래 본섬에' }[this.scenario];
    this.say(`항해사 확장 「${SCENARIO_KO[this.scenario]}」 시작! ${this.name(this.current)}부터 ${where} 마을을 놓습니다.`);
  }

  vertexIslands(v) {
    return [...new Set(this.board.vertices[v].hexes.map((id) => this.board.hexes[id].island).filter((x) => x !== null))];
  }
  vertexHasLand(v) { return this.vertexIslands(v).length > 0; }
  edgeHasSea(e) { return this.board.edges[e].hexes.some((id) => this.board.hexes[id].terrain === 'sea'); }
  edgeHasLand(e) { return this.board.edges[e].hexes.some((id) => this.board.hexes[id].island !== null); }
  edgeAtPirate(e) { return this.board.edges[e].hexes.includes(this.pirate); }

  waitingFor() {
    if (this.phase === 'gold') return Math.min(...Object.keys(this.pendingGold).map(Number));
    return super.waitingFor();
  }
  publicVP(p) { return super.publicVP(p) + this.players[p].specialVP; }

  // 시작 마을을 놓을 수 있는 곳. 네 개의 섬은 어느 섬이든, 나머지는 본섬(구역 0)에만. 사막 너머 땅에 닿은 자리는 안 된다.
  legalSetupVertices() {
    return Object.keys(this.board.vertices).filter((v) => {
      if (!this.vertexFree(v)) return false;
      const islands = this.vertexIslands(v);
      if (this.scenario === 'four') return islands.length > 0;
      return islands.includes(0) && islands.every((id) => id === 0);
    });
  }
  placeSetupSettlement(p, v) {
    if (!this.legalSetupVertices().includes(v)) return fail(this.scenario === 'four' ? '시작 마을은 땅에 놓아야 합니다.' : '시작 마을은 본섬에 놓아야 합니다.');
    const result = super.placeSetupSettlement(p, v);
    if (result.ok) {
      // 네 개의 섬: 시작 마을을 놓은 섬이 내 고향 섬이다. 고향 섬에서는 특별 승점이 없다.
      for (const id of this.vertexIslands(v)) if (id > 0 && !this.players[p].settledIslands.includes(id)) this.players[p].settledIslands.push(id);
      this.explore(p, [v]);
    }
    return result;
  }

  // 안개 섬: 내 길이나 마을이 가려진 타일의 꼭짓점에 닿으면 그 타일을 뒤집는다.
  // 땅이면 숫자를 올리고 그 자원 1장을 받는다. 금광이면 원하는 자원 1장을 고른다.
  explore(p, verts) {
    if (!this.fogTerrain) return;
    const found = new Set();
    for (const v of verts) for (const id of this.board.vertices[v].hexes) if (this.board.hexes[id].terrain === 'fog') found.add(id);
    for (const id of found) {
      const hex = this.board.hexes[id];
      const terrain = this.fogTerrain.pop() || 'sea';
      hex.terrain = terrain;
      if (terrain === 'sea') {
        this.say(`🌫 ${this.name(p)}: 안개를 걷어 보니 바다였습니다.`);
        continue;
      }
      hex.island = 0;
      hex.res = RES.includes(terrain) ? terrain : null;
      hex.num = this.fogNumbers.pop() || null;
      if (hex.res) {
        const got = emptyHand();
        if (this.bank[hex.res] > 0) {
          this.bank[hex.res]--;
          this.players[p].res[hex.res]++;
          this.stats.gained[p]++;
          got[hex.res] = 1;
        }
        this.say(`🌫 ${this.name(p)}: 안개 속에서 새 땅을 발견했습니다. (숫자 ${hex.num}) +${fmtHand(got)}`);
      } else {
        this.say(`🌫 ${this.name(p)}: 안개 속에서 금광을 발견했습니다. (숫자 ${hex.num})`);
        this.goldFrom = { ...(this.goldFrom || {}), [p]: [...(this.goldFrom?.[p] || []), id] };
        this.pendingGold[p] = (this.pendingGold[p] || 0) + 1;
      }
    }
    if (this.pendingGold[p] === undefined) return;
    if (this.players[p].isAI) this.autoClaimGold(p, this.pendingGold[p]);
    else if (this.phase !== 'gold') {
      this.goldReturn = this.phase;
      this.phase = 'gold';
    }
  }
  edgeEnds(e) { return [this.board.edges[e].a, this.board.edges[e].b]; }
  buildRoad(p, e) {
    const result = super.buildRoad(p, e);
    if (result.ok) this.explore(p, this.edgeEnds(e));
    return result;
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
    this.explore(p, this.edgeEnds(e));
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
    this.explore(p, this.edgeEnds(e));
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
    this.goldFrom = {}; // 플레이어 -> 금광 타일 번호 목록 (카드 1장마다 하나, 화면 연출용)
    for (const hex of this.board.hexes) {
      if (hex.terrain !== 'gold' || hex.num !== t || hex.id === this.robber) continue;
      let any = false;
      for (const v of hex.vertices) {
        const b = this.buildings[v];
        if (b) {
          const count = b.type === 'city' ? 2 : 1;
          (this.goldFrom[b.owner] ||= []).push(...Array(count).fill(hex.id));
          this.pendingGold[b.owner] = (this.pendingGold[b.owner] || 0) + count;
          any = true;
        }
      }
      if (any && this.lastProduction) this.lastProduction.hexes.push(hex.id);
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
    // 고른 자원을 금광 타일에 하나씩 짝지어 연출 기록에 더한다
    const from = this.goldFrom?.[p] || [];
    let k = 0;
    for (const r of RES) {
      for (let i = 0; i < (cards[r] || 0); i++) {
        const hex = from[Math.min(k++, from.length - 1)];
        if (hex !== undefined && this.lastProduction) this.lastProduction.gains.push({ hex, player: p, res: r, n: 1 });
      }
    }
    delete this.pendingGold[p];
    this.stats.gained[p] += need;
    this.say(`  ${this.name(p)} 금광 +${fmtHand(cards)}`);
    if (this.phase === 'gold' && !Object.keys(this.pendingGold).length) {
      this.phase = this.goldReturn || 'main'; // 안개 속 금광은 발견한 때의 단계로 돌아간다
      this.goldReturn = null;
    }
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
    if (['sea', 'fog'].includes(this.board.hexes[hexId]?.terrain)) return fail('도둑은 땅 타일에만 놓을 수 있습니다.');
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
      this.stats.stolen[p]++;
      this.say(`  ${iga(this.name(p))} ${this.name(victim)}에게서 카드 1장을 가져갔습니다.`);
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
    this.explore(p, this.edgeEnds(to));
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
    super.updateLongest();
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

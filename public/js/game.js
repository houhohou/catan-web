// 카탄 오리지널 규칙 엔진 (3~4인). 브라우저와 Node 양쪽에서 동작한다.

export const RES = ['brick', 'lumber', 'wool', 'grain', 'ore'];
export const RES_KO = { brick: '벽돌', lumber: '목재', wool: '양모', grain: '곡물', ore: '광석' };
export const RES_ICON = { brick: '🧱', lumber: '🪵', wool: '🐑', grain: '🌾', ore: '⛏️' };
export const DEV_KO = {
  knight: '기사',
  victory: '승점',
  roadBuilding: '도로 건설',
  yearOfPlenty: '풍년',
  monopoly: '독점',
};
export const DEV_HELP = {
  knight: '도둑을 옮기고 인접한 상대에게서 자원 1장을 가져옵니다. 기사 3장부터 최대 기사단 승점 2점을 노릴 수 있습니다.',
  roadBuilding: '자원을 내지 않고 도로 2개를 놓습니다. 바다 확장에서는 도로나 배를 합쳐 2개 놓습니다.',
  yearOfPlenty: '은행에서 원하는 자원 2장을 가져옵니다. 서로 다른 자원도 고를 수 있습니다.',
  monopoly: '자원 한 종류를 고릅니다. 다른 모든 플레이어가 가진 그 자원을 전부 가져옵니다.',
  victory: '공개하지 않는 승점 1점입니다. 손에 있는 동안 점수에 자동으로 더해집니다.',
};
export const COSTS = {
  road: { brick: 1, lumber: 1 },
  ship: { lumber: 1, wool: 1 },
  settlement: { brick: 1, lumber: 1, wool: 1, grain: 1 },
  city: { grain: 2, ore: 3 },
  dev: { wool: 1, grain: 1, ore: 1 },
};
export const PIPS = { 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 8: 5, 9: 4, 10: 3, 11: 2, 12: 1 };

// 주격 조사: 받침이 있으면 '이', 없으면 '가'. '나'는 '내가'.
export function iga(name) {
  if (name === '나') return '내가';
  const code = name.charCodeAt(name.length - 1);
  const batchim = code >= 0xac00 && code <= 0xd7a3 && (code - 0xac00) % 28 !== 0;
  return name + (batchim ? '이' : '가');
}

export const AI_PERSONAS = [
  { name: 'AI', avatar: '🤖' },
  { name: '루나', avatar: '🦊' },
  { name: '카이', avatar: '🐻' },
  { name: '모모', avatar: '🐰' },
];

const SQ3 = Math.sqrt(3);
const ok = () => ({ ok: true });
const fail = (error) => ({ ok: false, error });

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle(arr, rng) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const emptyHand = () => ({ brick: 0, lumber: 0, wool: 0, grain: 0, ore: 0 });
const sumHand = (h) => RES.reduce((s, r) => s + h[r], 0);
export const fmtHand = (h) =>
  RES.filter((r) => h[r] > 0)
    .map((r) => `${RES_ICON[r]}${h[r]}`)
    .join(' ') || '없음';

// ---------------------------------------------------------------- 보드

const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
const vkey = (x, y) => `${Math.round(x * 100)},${Math.round(y * 100)}`;

function noAdjacentRed(coords, nums) {
  const at = new Map(coords.map((c, i) => [`${c.q},${c.r}`, i]));
  return coords.every((c, i) => {
    if (nums[i] !== 6 && nums[i] !== 8) return true;
    return DIRS.every(([dq, dr]) => {
      const j = at.get(`${c.q + dq},${c.r + dr}`);
      return j === undefined || (nums[j] !== 6 && nums[j] !== 8);
    });
  });
}

export function buildBoard(rng) {
  const coords = [];
  for (let r = -2; r <= 2; r++) for (let q = -2; q <= 2; q++) if (Math.abs(q + r) <= 2) coords.push({ q, r });

  let terrains;
  let numbers;
  for (let attempt = 0; attempt < 2000; attempt++) {
    terrains = shuffle(
      [
        ...Array(4).fill('lumber'),
        ...Array(4).fill('wool'),
        ...Array(4).fill('grain'),
        ...Array(3).fill('brick'),
        ...Array(3).fill('ore'),
        'desert',
      ],
      rng,
    );
    const pool = shuffle([2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12], rng);
    let k = 0;
    numbers = terrains.map((t) => (t === 'desert' ? null : pool[k++]));
    if (noAdjacentRed(coords, numbers)) break;
  }

  const hexes = coords.map((c, i) => ({
    id: i,
    q: c.q,
    r: c.r,
    terrain: terrains[i],
    res: terrains[i] === 'desert' ? null : terrains[i],
    num: numbers[i],
    x: SQ3 * (c.q + c.r / 2),
    y: 1.5 * c.r,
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
    keys.forEach((k, i) => {
      if (!vertices[k]) vertices[k] = { id: k, x: corners[i][0], y: corners[i][1], hexes: [], nbrs: [], edges: [], port: null };
      vertices[k].hexes.push(hex.id);
      hex.vertices.push(k);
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

  // 항구: 바깥 테두리 30변 중 9곳을 일정 간격으로 고른다.
  const outer = Object.values(edges)
    .filter((e) => e.hexes.length === 1)
    .map((e) => {
      const mx = (vertices[e.a].x + vertices[e.b].x) / 2;
      const my = (vertices[e.a].y + vertices[e.b].y) / 2;
      return { e, mx, my, ang: Math.atan2(my, mx) };
    })
    .sort((p, q) => p.ang - q.ang);
  const N = outer.length;
  const offset = Math.floor(rng() * N);
  const types = shuffle(['any', 'any', 'any', 'any', 'brick', 'lumber', 'wool', 'grain', 'ore'], rng);
  const ports = types.map((type, i) => {
    const o = outer[(offset + Math.floor((i * N) / 9)) % N];
    vertices[o.e.a].port = type;
    vertices[o.e.b].port = type;
    return { edge: o.e.id, type, x: o.mx, y: o.my, a: o.e.a, b: o.e.b };
  });

  return { hexes, vertices, edges, ports, desertId: hexes.findIndex((h) => h.terrain === 'desert') };
}

// ---------------------------------------------------------------- 게임

export class Game {
  constructor({ numPlayers = 4, rng = Math.random, humans = [0], aiLevel = 'normal' } = {}) {
    if (numPlayers < 3 || numPlayers > 4) throw new Error('3~4인만 지원합니다.');
    this.rng = rng;
    this.n = numPlayers;
    this.board = buildBoard(rng);
    const colors = ['#1e88e5', '#e53935', '#fb8c00', '#f5f5f5'];
    this.players = Array.from({ length: numPlayers }, (_, i) => ({
      id: i,
      name: humans.includes(i) ? '나' : AI_PERSONAS[i].name,
      avatar: humans.includes(i) ? '🙂' : AI_PERSONAS[i].avatar,
      color: colors[i],
      isAI: !humans.includes(i),
      level: aiLevel,
      res: emptyHand(),
      dev: [],
      knights: 0,
      pieces: { road: 15, settlement: 5, city: 4 },
      longestRoad: 0,
    }));
    this.bank = { brick: 19, lumber: 19, wool: 19, grain: 19, ore: 19 };
    this.devDeck = shuffle(
      [
        ...Array(14).fill('knight'),
        ...Array(5).fill('victory'),
        ...Array(2).fill('roadBuilding'),
        ...Array(2).fill('yearOfPlenty'),
        ...Array(2).fill('monopoly'),
      ],
      rng,
    );
    this.buildings = {}; // 꼭짓점 -> {owner,type}
    this.roads = {}; // 변 -> owner
    this.robber = this.board.desertId;
    this.start = Math.floor(rng() * numPlayers);
    const fwd = Array.from({ length: numPlayers }, (_, i) => (this.start + i) % numPlayers);
    this.setupOrder = [...fwd, ...fwd.slice().reverse()];
    this.setupIdx = 0;
    this.current = this.setupOrder[0];
    this.phase = 'setupSettlement';
    this.turnNo = 0;
    this.dice = null;
    this.devPlayed = false;
    this.pendingDiscard = {};
    this.robberReturn = 'main';
    this.rbLeft = 0;
    this.rbReturn = 'main';
    this.lastSetupVertex = null;
    this.longestHolder = -1;
    this.armyHolder = -1;
    this.winner = -1;
    this.actionCount = 0;
    this.pendingTrade = null;
    this.variant = 'base';
    this.targetVP = 10;
    this.rollCount = 0;
    this.lastProduction = null; // { roll, hexes, gains } 가장 최근 주사위로 자원을 낸 타일과 받은 사람
    this.stats = {
      dice: Object.fromEntries([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => [n, 0])),
      gained: Array(numPlayers).fill(0),
      stolen: Array(numPlayers).fill(0),
    };
    this.log = [];
    this.say(`게임 시작! ${this.name(this.current)}부터 마을을 놓습니다.`);
  }

  // ----- 기본 도우미
  say(t) { this.log.push(t); }
  name(p) { return this.players[p].name; }
  // 방금 일어난 교환을 적어 둔다 (화면에서 자원이 오가는 모습을 보여 주는 데 쓴다). 최근 6개만 남긴다.
  noteTrade(ev) {
    this.tradeSeq = (this.tradeSeq || 0) + 1;
    this.trades = [...(this.trades || []).slice(-5), { seq: this.tradeSeq, ...ev }];
  }
  // 확장판이 손패 종류(상품 등)와 길 막는 말(기사 등)을 바꿀 수 있게 둔 갈고리
  handKeys() { return RES; }
  fmt(h) { return fmtHand(h); }
  blocksRoad(v, p) {
    const b = this.buildings[v];
    return !!b && b.owner !== p;
  }
  cards(p) { return sumHand(this.players[p].res); }
  can(p, cost) {
    const h = this.players[p].res;
    return Object.keys(cost).every((r) => h[r] >= cost[r]);
  }
  pay(p, cost) {
    for (const r of Object.keys(cost)) {
      this.players[p].res[r] -= cost[r];
      this.bank[r] += cost[r];
    }
  }
  waitingFor() {
    if (this.phase === 'gameOver') return -1;
    if (this.phase === 'discard') return Math.min(...Object.keys(this.pendingDiscard).map(Number));
    if (this.phase === 'tradeResponse') return this.pendingTrade?.to ?? -1;
    return this.current;
  }
  ownVertices(p, type) {
    return Object.keys(this.buildings).filter((v) => this.buildings[v].owner === p && (!type || this.buildings[v].type === type));
  }

  // ----- 점수
  publicVP(p) {
    let v = 0;
    for (const b of Object.values(this.buildings)) if (b.owner === p) v += b.type === 'city' ? 2 : 1;
    if (this.longestHolder === p) v += 2;
    if (this.armyHolder === p) v += 2;
    return v;
  }
  vpCards(p) { return this.players[p].dev.filter((c) => c.type === 'victory').length; }
  totalVP(p) { return this.publicVP(p) + this.vpCards(p); }
  checkWin() {
    if (this.phase === 'gameOver') return;
    const p = this.current;
    if (this.totalVP(p) >= this.targetVP) {
      this.phase = 'gameOver';
      this.winner = p;
      this.say(`🏆 ${this.name(p)} 승리! (승점 ${this.totalVP(p)})`);
    }
  }

  // ----- 합법 위치
  vertexFree(v) {
    if (this.buildings[v]) return false;
    return this.board.vertices[v].nbrs.every((n) => !this.buildings[n]);
  }
  legalSetupVertices() { return Object.keys(this.board.vertices).filter((v) => this.vertexFree(v)); }
  legalSettlements(p) {
    if (this.players[p].pieces.settlement <= 0) return [];
    return Object.keys(this.board.vertices).filter(
      (v) => this.vertexFree(v) && this.board.vertices[v].edges.some((e) => this.roads[e] === p),
    );
  }
  legalCities(p) {
    if (this.players[p].pieces.city <= 0) return [];
    return this.ownVertices(p, 'settlement');
  }
  roadOk(p, e) {
    if (this.roads[e] !== undefined) return false;
    const E = this.board.edges[e];
    if (!E) return false;
    for (const v of [E.a, E.b]) {
      const b = this.buildings[v];
      if (b) {
        if (b.owner === p) return true;
        continue; // 상대 건물이 길을 막는다
      }
      if (this.board.vertices[v].edges.some((e2) => this.roads[e2] === p)) return true;
    }
    return false;
  }
  legalRoads(p) {
    if (this.players[p].pieces.road <= 0) return [];
    return Object.keys(this.board.edges).filter((e) => this.roadOk(p, e));
  }
  setupRoads() {
    if (!this.lastSetupVertex) return [];
    return this.board.vertices[this.lastSetupVertex].edges.filter((e) => this.roads[e] === undefined);
  }

  // ----- 준비 단계
  placeSetupSettlement(p, v) {
    if (this.phase !== 'setupSettlement' || this.current !== p) return fail('지금은 마을을 놓을 차례가 아닙니다.');
    if (!this.board.vertices[v] || !this.vertexFree(v)) return fail('그 자리에는 마을을 놓을 수 없습니다. (이웃한 마을과 붙을 수 없음)');
    this.buildings[v] = { owner: p, type: 'settlement' };
    this.players[p].pieces.settlement--;
    this.lastSetupVertex = v;
    this.phase = 'setupRoad';
    if (this.setupIdx >= this.n) {
      const got = emptyHand();
      for (const hid of this.board.vertices[v].hexes) {
        const r = this.board.hexes[hid].res;
        if (r && this.bank[r] > 0) {
          this.players[p].res[r]++;
          this.bank[r]--;
          got[r]++;
        }
      }
      this.say(`${this.name(p)}: 두 번째 마을. 시작 자원 ${fmtHand(got)}`);
    } else {
      this.say(`${this.name(p)}: 첫 번째 마을을 놓았습니다.`);
    }
    return ok();
  }
  placeSetupRoad(p, e) {
    if (this.phase !== 'setupRoad' || this.current !== p) return fail('지금은 도로를 놓을 차례가 아닙니다.');
    if (!this.setupRoads().includes(e)) return fail('방금 놓은 마을에 이어진 도로만 놓을 수 있습니다.');
    this.roads[e] = p;
    this.players[p].pieces.road--;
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

  // ----- 주사위와 자원
  roll(p, forced = null) {
    if (this.phase !== 'roll' || this.current !== p) return fail('지금은 주사위를 굴릴 수 없습니다.');
    const d1 = forced ? forced[0] : 1 + Math.floor(this.rng() * 6);
    const d2 = forced ? forced[1] : 1 + Math.floor(this.rng() * 6);
    const t = d1 + d2;
    this.dice = [d1, d2];
    this.rollCount++;
    this.stats.dice[t]++;
    this.lastProduction = { roll: t, hexes: [], gains: [] };
    this.say(`🎲 ${this.name(p)}: ${d1} + ${d2} = ${t}`);
    if (t === 7) {
      this.pendingDiscard = {};
      this.players.forEach((pl, i) => {
        const c = this.cards(i);
        if (c > 7) this.pendingDiscard[i] = Math.floor(c / 2);
      });
      this.robberReturn = 'main';
      this.phase = Object.keys(this.pendingDiscard).length ? 'discard' : 'moveRobber';
    } else {
      this.produce(t);
      this.phase = 'main';
    }
    return ok();
  }
  produce(t) {
    const gains = this.players.map(() => emptyHand());
    const from = []; // 어느 타일에서 누가 무엇을 몇 장 받는지 (화면 연출용)
    for (const hex of this.board.hexes) {
      if (hex.num !== t || hex.id === this.robber || !hex.res) continue;
      let any = false;
      for (const v of hex.vertices) {
        const b = this.buildings[v];
        if (b) {
          const count = b.type === 'city' ? 2 : 1;
          gains[b.owner][hex.res] += count;
          from.push({ hex: hex.id, player: b.owner, res: hex.res, n: count });
          any = true;
        }
      }
      if (any && this.lastProduction) this.lastProduction.hexes.push(hex.id);
    }
    for (const r of RES) {
      const demand = gains.reduce((s, g) => s + g[r], 0);
      if (!demand) continue;
      if (this.bank[r] >= demand) {
        gains.forEach((g, i) => {
          this.players[i].res[r] += g[r];
          this.bank[r] -= g[r];
        });
      } else {
        const who = gains.map((g, i) => (g[r] > 0 ? i : -1)).filter((i) => i >= 0);
        if (who.length === 1) {
          const give = Math.min(gains[who[0]][r], this.bank[r]);
          this.players[who[0]].res[r] += give;
          this.bank[r] -= give;
          gains[who[0]][r] = give;
        } else {
          gains.forEach((g) => (g[r] = 0));
          this.say(`은행에 ${iga(RES_KO[r])} 모자라 아무도 받지 못했습니다.`);
        }
      }
    }
    // 은행이 모자라 못 받은 자원은 연출에서도 뺀다
    if (this.lastProduction) this.lastProduction.gains = from.filter((f) => gains[f.player][f.res] > 0);
    let any = false;
    gains.forEach((g, i) => {
      if (sumHand(g)) {
        any = true;
        this.stats.gained[i] += sumHand(g);
        this.say(`  ${this.name(i)} +${fmtHand(g)}`);
      }
    });
    if (!any) this.say('  이번에는 아무도 자원을 받지 못했습니다.');
  }

  // ----- 7: 버리기, 도둑
  discard(p, cards) {
    const need = this.pendingDiscard[p];
    if (this.phase !== 'discard' || need === undefined) return fail('버릴 차례가 아닙니다.');
    let total = 0;
    for (const r of RES) {
      const c = cards[r] || 0;
      if (!Number.isInteger(c) || c < 0 || c > this.players[p].res[r]) return fail('가진 것보다 많이 버릴 수 없습니다.');
      total += c;
    }
    if (total !== need) return fail(`정확히 ${need}장을 버려야 합니다.`);
    for (const r of RES) {
      const c = cards[r] || 0;
      this.players[p].res[r] -= c;
      this.bank[r] += c;
    }
    delete this.pendingDiscard[p];
    this.say(`${this.name(p)}: ${need}장을 버렸습니다.`);
    if (!Object.keys(this.pendingDiscard).length) this.phase = 'moveRobber';
    return ok();
  }
  robberVictims(p, hexId) {
    const set = new Set();
    for (const v of this.board.hexes[hexId].vertices) {
      const b = this.buildings[v];
      if (b && b.owner !== p && this.cards(b.owner) > 0) set.add(b.owner);
    }
    return [...set];
  }
  moveRobber(p, hexId, victim = null) {
    if (this.phase !== 'moveRobber' || this.current !== p) return fail('지금은 도둑을 옮길 수 없습니다.');
    if (!this.board.hexes[hexId]) return fail('잘못된 타일입니다.');
    if (hexId === this.robber) return fail('도둑은 반드시 다른 타일로 옮겨야 합니다.');
    const victims = this.robberVictims(p, hexId);
    if (victims.length && !victims.includes(victim)) return fail('카드를 빼앗을 상대를 고르세요.');
    this.robber = hexId;
    this.phase = this.robberReturn;
    this.say(`${this.name(p)}: 도둑을 옮겼습니다.`);
    if (victims.length) {
      const pool = [];
      for (const r of this.handKeys()) for (let i = 0; i < this.players[victim].res[r]; i++) pool.push(r);
      const r = pool[Math.floor(this.rng() * pool.length)];
      this.players[victim].res[r]--;
      this.players[p].res[r]++;
      this.stats.stolen[p]++;
      this.say(`  ${iga(this.name(p))} ${this.name(victim)}에게서 카드 1장을 가져갔습니다.`);
      this.lastSteal = { from: victim, to: p, res: r };
    }
    return ok();
  }

  // ----- 건설
  buildRoad(p, e) {
    const free = this.phase === 'roadBuilding';
    if (!(this.phase === 'main' || free) || this.current !== p) return fail('지금은 도로를 지을 수 없습니다.');
    if (this.players[p].pieces.road <= 0) return fail('도로 말이 없습니다.');
    if (!free && !this.can(p, COSTS.road)) return fail('자원이 부족합니다. (벽돌 1, 목재 1)');
    if (!this.roadOk(p, e)) return fail('그 위치에는 도로를 지을 수 없습니다.');
    if (!free) this.pay(p, COSTS.road);
    this.roads[e] = p;
    this.players[p].pieces.road--;
    this.say(`${this.name(p)}: 도로를 지었습니다.`);
    if (free) {
      this.rbLeft--;
      if (this.rbLeft <= 0 || !this.legalRoads(p).length) this.phase = this.rbReturn;
    }
    this.updateLongest();
    this.checkWin();
    return ok();
  }
  buildSettlement(p, v) {
    if (this.phase !== 'main' || this.current !== p) return fail('지금은 마을을 지을 수 없습니다.');
    if (this.players[p].pieces.settlement <= 0) return fail('마을 말이 없습니다.');
    if (!this.can(p, COSTS.settlement)) return fail('자원이 부족합니다. (벽돌, 목재, 양모, 곡물 각 1)');
    if (!this.legalSettlements(p).includes(v)) return fail('그 위치에는 마을을 지을 수 없습니다. (내 도로에 이어져야 하고 이웃 마을과 붙을 수 없음)');
    this.pay(p, COSTS.settlement);
    this.buildings[v] = { owner: p, type: 'settlement' };
    this.players[p].pieces.settlement--;
    this.say(`${this.name(p)}: 마을을 지었습니다.`);
    this.updateLongest();
    this.checkWin();
    return ok();
  }
  buildCity(p, v) {
    if (this.phase !== 'main' || this.current !== p) return fail('지금은 도시를 지을 수 없습니다.');
    if (this.players[p].pieces.city <= 0) return fail('도시 말이 없습니다.');
    if (!this.can(p, COSTS.city)) return fail('자원이 부족합니다. (곡물 2, 광석 3)');
    if (!this.legalCities(p).includes(v)) return fail('내 마을 위에만 도시를 지을 수 있습니다.');
    this.pay(p, COSTS.city);
    this.buildings[v] = { owner: p, type: 'city' };
    this.players[p].pieces.city--;
    this.players[p].pieces.settlement++;
    this.say(`${this.name(p)}: 도시로 업그레이드했습니다.`);
    this.checkWin();
    return ok();
  }

  // ----- 가장 긴 도로 / 최대 기사단
  roadLength(p) {
    const mine = Object.keys(this.roads).filter((e) => this.roads[e] === p);
    if (!mine.length) return 0;
    const adj = {};
    for (const e of mine) {
      const E = this.board.edges[e];
      (adj[E.a] ||= []).push(e);
      (adj[E.b] ||= []).push(e);
    }
    let best = 0;
    const used = new Set();
    const dfs = (v, len) => {
      if (len > best) best = len;
      if (len > 0 && this.blocksRoad(v, p)) return; // 상대 건물에서 끊김
      for (const e of adj[v] || []) {
        if (used.has(e)) continue;
        used.add(e);
        const E = this.board.edges[e];
        dfs(E.a === v ? E.b : E.a, len + 1);
        used.delete(e);
      }
    };
    for (const v of Object.keys(adj)) dfs(v, 0);
    return best;
  }
  updateLongest() {
    const lens = this.players.map((_, i) => this.roadLength(i));
    lens.forEach((l, i) => (this.players[i].longestRoad = l));
    const best = Math.max(...lens);
    const before = this.longestHolder;
    let holder = before;
    if (holder !== -1 && best >= 5 && lens[holder] === best) {
      // 기존 보유자는 공동 1위가 되어도 카드를 지킨다.
    } else if (best >= 5) {
      const leaders = lens.map((l, i) => (l === best ? i : -1)).filter((i) => i >= 0);
      holder = leaders.length === 1 ? leaders[0] : -1;
    } else {
      holder = -1;
    }
    this.longestHolder = holder;
    if (holder === before) return;

    const label = this.variant === 'seafarers' ? '가장 긴 교역로' : '가장 긴 도로';
    if (before !== -1) this.say(`↩️ ${iga(this.name(before))} ${label} 점수 카드(+2)를 잃었습니다.`);
    if (holder !== -1) this.say(`🛣️ ${this.name(holder)}에게 ${label} 점수 카드(+2)가 넘어갔습니다. (${lens[holder]}칸)`);
    else if (best >= 5) this.say(`${label}가 동점이라 점수 카드(+2)를 아무도 갖지 않습니다.`);
  }
  updateArmy(p) {
    const k = this.players[p].knights;
    const cur = this.armyHolder === -1 ? 2 : this.players[this.armyHolder].knights;
    if (k >= 3 && k > cur && this.armyHolder !== p) {
      this.armyHolder = p;
      this.say(`⚔️ ${iga(this.name(p))} 최대 기사단을 차지했습니다.`);
    }
  }

  // ----- 발전 카드
  buyDev(p) {
    if (this.phase !== 'main' || this.current !== p) return fail('지금은 발전 카드를 살 수 없습니다.');
    if (!this.devDeck.length) return fail('발전 카드가 모두 소진되었습니다.');
    if (!this.can(p, COSTS.dev)) return fail('자원이 부족합니다. (양모, 곡물, 광석 각 1)');
    this.pay(p, COSTS.dev);
    const type = this.devDeck.pop();
    this.players[p].dev.push({ type, boughtOn: this.turnNo });
    this.say(`${this.name(p)}: 발전 카드를 샀습니다.`);
    this.checkWin();
    return { ok: true, card: type };
  }
  canPlayDev(p, type) {
    if (this.current !== p || !(this.phase === 'main' || this.phase === 'roll')) return false;
    if (this.devPlayed) return false;
    return this.players[p].dev.some((c) => c.type === type && c.boughtOn < this.turnNo);
  }
  takeDev(p, type) {
    const i = this.players[p].dev.findIndex((c) => c.type === type && c.boughtOn < this.turnNo);
    this.players[p].dev.splice(i, 1);
    this.devPlayed = true;
  }
  playKnight(p) {
    if (!this.canPlayDev(p, 'knight')) return fail('기사 카드를 쓸 수 없습니다.');
    this.takeDev(p, 'knight');
    this.players[p].knights++;
    this.say(`⚔️ ${this.name(p)}: 기사 카드를 사용했습니다.`);
    this.updateArmy(p);
    this.robberReturn = this.phase;
    this.phase = 'moveRobber';
    this.checkWin();
    return ok();
  }
  playRoadBuilding(p) {
    if (!this.canPlayDev(p, 'roadBuilding')) return fail('도로 건설 카드를 쓸 수 없습니다.');
    if (!this.legalRoads(p).length) return fail('지금은 도로를 놓을 곳이 없습니다.');
    this.takeDev(p, 'roadBuilding');
    this.say(`${this.name(p)}: 도로 건설 카드를 사용했습니다.`);
    this.rbReturn = this.phase;
    this.rbLeft = Math.min(2, this.players[p].pieces.road);
    this.phase = 'roadBuilding';
    return ok();
  }
  playYearOfPlenty(p, r1, r2) {
    if (!this.canPlayDev(p, 'yearOfPlenty')) return fail('풍년 카드를 쓸 수 없습니다.');
    if (!RES.includes(r1) || !RES.includes(r2)) return fail('자원을 2개 고르세요.');
    const need = r1 === r2 ? { [r1]: 2 } : { [r1]: 1, [r2]: 1 };
    if (Object.keys(need).some((r) => this.bank[r] < need[r])) return fail('은행에 그 자원이 모자랍니다.');
    this.takeDev(p, 'yearOfPlenty');
    for (const r of Object.keys(need)) {
      this.bank[r] -= need[r];
      this.players[p].res[r] += need[r];
    }
    this.say(`${this.name(p)}: 풍년 카드로 ${fmtHand(need)} 을(를) 받았습니다.`);
    return ok();
  }
  playMonopoly(p, r) {
    if (!this.canPlayDev(p, 'monopoly')) return fail('독점 카드를 쓸 수 없습니다.');
    if (!RES.includes(r)) return fail('자원을 고르세요.');
    this.takeDev(p, 'monopoly');
    let total = 0;
    this.players.forEach((pl, i) => {
      if (i === p) return;
      total += pl.res[r];
      this.players[p].res[r] += pl.res[r];
      pl.res[r] = 0;
    });
    this.say(`${this.name(p)}: 독점 카드로 ${RES_ICON[r]}${RES_KO[r]} ${total}장을 모았습니다.`);
    return ok();
  }

  // ----- 거래
  tradeRatio(p, r) {
    let ratio = 4;
    for (const v of this.ownVertices(p)) {
      const port = this.board.vertices[v].port;
      if (port === 'any') ratio = Math.min(ratio, 3);
      else if (port === r) ratio = 2;
    }
    return ratio;
  }
  bankTrade(p, give, get) {
    if (this.phase !== 'main' || this.current !== p) return fail('지금은 거래할 수 없습니다.');
    if (!RES.includes(give) || !RES.includes(get) || give === get) return fail('서로 다른 자원을 고르세요.');
    const ratio = this.tradeRatio(p, give);
    if (this.players[p].res[give] < ratio) return fail(`${RES_KO[give]} ${ratio}장이 필요합니다.`);
    if (this.bank[get] < 1) return fail('은행에 그 자원이 없습니다.');
    this.players[p].res[give] -= ratio;
    this.bank[give] += ratio;
    this.bank[get]--;
    this.players[p].res[get]++;
    this.noteTrade({ kind: 'bank', p, give: { [give]: ratio }, get: { [get]: 1 } });
    this.say(`${this.name(p)}: ${RES_ICON[give]}${ratio} → ${RES_ICON[get]}1 (은행 ${ratio}:1)`);
    return ok();
  }
  proposeTrade(p, q, give, get) {
    if (this.phase !== 'main' || this.current !== p) return fail('지금은 거래를 제안할 수 없습니다.');
    if (p === q || !this.players[q]) return fail('거래 상대가 올바르지 않습니다.');
    const check = this.validateTrade(p, q, give, get);
    if (!check.ok) return check;
    this.pendingTrade = {
      from: p,
      to: q,
      give: Object.fromEntries(this.handKeys().map((r) => [r, give[r] || 0])),
      get: Object.fromEntries(this.handKeys().map((r) => [r, get[r] || 0])),
    };
    this.phase = 'tradeResponse';
    this.say(`🤝 ${iga(this.name(p))} ${this.name(q)}에게 거래를 제안했습니다.`);
    return ok();
  }
  respondTrade(q, accept) {
    const offer = this.pendingTrade;
    if (this.phase !== 'tradeResponse' || !offer || offer.to !== q) return fail('응답할 거래 제안이 없습니다.');
    if (accept) {
      const check = this.validateTrade(offer.from, offer.to, offer.give, offer.get);
      if (!check.ok) return check;
    }
    this.pendingTrade = null;
    this.phase = 'main';
    if (!accept) {
      this.say(`${iga(this.name(q))} ${this.name(offer.from)}의 거래를 거절했습니다.`);
      return ok();
    }
    return this.exchangeTrade(offer.from, offer.to, offer.give, offer.get);
  }
  respondCounterTrade(q, give, get, accept) {
    const offer = this.pendingTrade;
    if (this.phase !== 'tradeResponse' || !offer || offer.to !== q) return fail('역제안할 거래가 없습니다.');
    if (accept) {
      const check = this.validateTrade(q, offer.from, give, get);
      if (!check.ok) return check;
    }
    this.pendingTrade = null;
    this.phase = 'main';
    if (!accept) {
      this.say(`${iga(this.name(offer.from))} ${this.name(q)}의 역제안을 거절했습니다.`);
      return ok();
    }
    this.say(`${iga(this.name(offer.from))} ${this.name(q)}의 역제안을 승낙했습니다.`);
    return this.exchangeTrade(q, offer.from, give, get);
  }
  validateTrade(p, q, give, get) {
    let g = 0;
    let t = 0;
    for (const r of this.handKeys()) {
      const a = give[r] || 0;
      const b = get[r] || 0;
      if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0) return fail('수량이 올바르지 않습니다.');
      if (this.players[p].res[r] < a) return fail(`${this.name(p)}의 자원이 모자랍니다.`);
      if (this.players[q].res[r] < b) return fail(`${this.name(q)}의 자원이 모자랍니다.`);
      g += a;
      t += b;
    }
    if (!g || !t) return fail('줄 것과 받을 것을 모두 정하세요.');
    return ok();
  }
  exchangeTrade(p, q, give, get) {
    for (const r of this.handKeys()) {
      const a = give[r] || 0;
      const b = get[r] || 0;
      this.players[p].res[r] += b - a;
      this.players[q].res[r] += a - b;
    }
    const some = (o) => Object.fromEntries(this.handKeys().filter((r) => o[r] > 0).map((r) => [r, o[r]]));
    this.noteTrade({ kind: 'player', p, q, give: some(give), get: some(get) });
    this.say(`🤝 ${this.name(p)} ↔ ${this.name(q)}: ${this.fmt(give)} ⇄ ${this.fmt(get)}`);
    return ok();
  }
  playerTrade(p, q, give, get) {
    if (this.phase !== 'main' || this.current !== p) return fail('지금은 거래할 수 없습니다.');
    if (p === q || !this.players[q]) return fail('거래 상대가 올바르지 않습니다.');
    const check = this.validateTrade(p, q, give, get);
    if (!check.ok) return check;
    return this.exchangeTrade(p, q, give, get);
  }

  endTurn(p) {
    if (this.phase !== 'main' || this.current !== p) return fail('지금은 턴을 끝낼 수 없습니다.');
    this.current = (this.current + 1) % this.n;
    this.turnNo++;
    this.phase = 'roll';
    this.dice = null;
    this.devPlayed = false;
    this.actionCount = 0;
    return ok();
  }

  // ----- 저장 / 불러오기 (rng 함수는 저장하지 않는다)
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
      let s = 0;
      let c = 0;
      let rd = 0;
      for (const b of Object.values(this.buildings)) if (b.owner === i) b.type === 'city' ? c++ : s++;
      for (const o of Object.values(this.roads)) if (o === i) rd++;
      if (s + pl.pieces.settlement !== 5) errs.push(`${pl.name} 마을 말 불일치`);
      if (c + pl.pieces.city !== 4) errs.push(`${pl.name} 도시 말 불일치`);
      if (rd + pl.pieces.road !== 15) errs.push(`${pl.name} 도로 말 불일치`);
    });
    return errs;
  }
}

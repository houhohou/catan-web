// 도시와 기사 확장 규칙 엔진 (공식 규칙, 3~4인, 기본 섬).
import { Game, RES, RES_KO, RES_ICON, shuffle, iga } from './game.js';

export const COM = ['paper', 'cloth', 'coin'];
export const ALL = [...RES, ...COM];
export const COM_KO = { paper: '종이', cloth: '옷감', coin: '주화' };
export const COM_ICON = { paper: '📃', cloth: '🧵', coin: '🪙' };
export const CARD_KO = { ...RES_KO, ...COM_KO };
export const CARD_ICON = { ...RES_ICON, ...COM_ICON };
export const COM_OF = { lumber: 'paper', wool: 'cloth', ore: 'coin' }; // 도시가 이 지형에서 함께 받는 상품

export const TRACKS = ['trade', 'politics', 'science'];
export const TRACK_KO = { trade: '교역', politics: '정치', science: '과학' };
export const TRACK_COM = { trade: 'cloth', politics: 'coin', science: 'paper' };
export const TRACK_COLOR = { trade: '#d9a514', politics: '#3a78c9', science: '#3f9a4f' };
export const TRACK_LEVELS = {
  trade: ['시장', '교역소', '상인 조합', '은행', '대거래소'],
  politics: ['시청', '교회', '요새', '대성당', '의회'],
  science: ['수도원', '도서관', '수도교', '극장', '대학'],
};
export const TRACK_BONUS = {
  trade: '3단계 상인 조합: 상품을 2:1로 바꿉니다.',
  politics: '3단계 요새: 기사를 가장 센 3단계로 올릴 수 있습니다.',
  science: '3단계 수도교: 주사위로 아무것도 못 받으면 자원 1장을 고릅니다.',
};
export const CK_COSTS = {
  knight: { wool: 1, ore: 1 },
  activate: { grain: 1 },
  promote: { wool: 1, ore: 1 },
  wall: { brick: 2 },
  medicine: { ore: 2, grain: 1 },
};
export const KNIGHT_KO = { 1: '기사', 2: '센 기사', 3: '가장 센 기사' };
export const EVENT_KO = { ship: '⛵ 야만인 배', trade: '🟡 교역 성문', politics: '🔵 정치 성문', science: '🟢 과학 성문' };
export const BARBARIAN_STEPS = 7;

export const PROGRESS = {
  // 과학 (초록, 종이)
  alchemist: { track: 'science', n: 2, ko: '연금술사', help: '주사위를 굴리기 전에 씁니다. 숫자 주사위 2개의 눈을 내가 정합니다. 사건 주사위는 그대로 굴립니다.' },
  crane: { track: 'science', n: 2, ko: '기중기', help: '이번 턴 도시 발전 1번을 상품 1장 적게 내고 합니다.' },
  engineer: { track: 'science', n: 1, ko: '기술자', help: '내 도시 하나에 성벽을 공짜로 짓습니다.' },
  inventor: { track: 'science', n: 2, ko: '발명가', help: '숫자 토큰 2개를 서로 바꿉니다. 2, 6, 8, 12는 바꿀 수 없습니다.' },
  irrigation: { track: 'science', n: 2, ko: '관개', help: '내 마을·도시가 닿은 밭 타일마다 곡물 2장을 받습니다.' },
  medicine: { track: 'science', n: 2, ko: '의학', help: '광석 2장과 곡물 1장으로 마을을 도시로 올립니다.' },
  mining: { track: 'science', n: 2, ko: '채광', help: '내 마을·도시가 닿은 산 타일마다 광석 2장을 받습니다.' },
  printer: { track: 'science', n: 1, ko: '인쇄술', vp: true, help: '승점 1점. 뽑는 즉시 공개됩니다.' },
  roadBuilding: { track: 'science', n: 2, ko: '도로 건설', help: '도로 2개를 공짜로 놓습니다.' },
  smith: { track: 'science', n: 2, ko: '대장장이', help: '내 기사 2명까지 한 단계씩 공짜로 올립니다.' },
  // 정치 (파랑, 주화)
  bishop: { track: 'politics', n: 2, ko: '주교', help: '도둑을 옮기고, 그 타일에 닿은 모든 상대에게서 카드 1장씩 가져옵니다. 첫 야만인 습격 뒤에만 쓸 수 있습니다.' },
  constitution: { track: 'politics', n: 1, ko: '헌법', vp: true, help: '승점 1점. 뽑는 즉시 공개됩니다.' },
  deserter: { track: 'politics', n: 2, ko: '탈영병', help: '상대 한 명이 자기 기사 1명을 내보냅니다. 나는 같은 단계의 내 기사를 놓을 수 있습니다.' },
  diplomat: { track: 'politics', n: 2, ko: '외교관', help: '끝이 열린 도로 1개를 치웁니다. 내 도로를 치우면 다른 곳에 다시 놓습니다.' },
  intrigue: { track: 'politics', n: 2, ko: '음모', help: '내 도로에 닿아 있는 상대 기사 1명을 밀어냅니다.' },
  saboteur: { track: 'politics', n: 2, ko: '파괴 공작원', help: '나와 승점이 같거나 높은 모든 상대가 손패 절반을 버립니다.' },
  spy: { track: 'politics', n: 3, ko: '첩자', help: '상대 한 명의 진보 카드를 보고 1장을 가져옵니다.' },
  warlord: { track: 'politics', n: 2, ko: '장군', help: '내 기사를 모두 공짜로 깨웁니다.' },
  wedding: { track: 'politics', n: 2, ko: '결혼식', help: '나보다 승점이 높은 모든 상대가 카드 2장씩 나에게 줍니다.' },
  // 교역 (노랑, 옷감)
  commercialHarbor: { track: 'trade', n: 2, ko: '무역항', help: '상대마다 자원 1장을 주고, 상대가 고른 상품 1장을 받습니다. 상품이 없는 상대와는 바꾸지 않습니다.' },
  masterMerchant: { track: 'trade', n: 2, ko: '거상', help: '나보다 승점이 높은 상대 한 명의 손패를 보고 2장을 가져옵니다.' },
  merchant: { track: 'trade', n: 6, ko: '상인', help: '내 건물이 닿은 타일에 상인을 놓습니다. 그 자원을 2:1로 바꾸고, 상인이 있는 동안 승점 1점입니다.' },
  merchantFleet: { track: 'trade', n: 2, ko: '상선단', help: '이번 턴 동안 고른 자원이나 상품 한 종류를 2:1로 바꿉니다.' },
  resourceMonopoly: { track: 'trade', n: 4, ko: '자원 독점', help: '자원 한 종류를 고릅니다. 모든 상대가 그 자원을 2장씩 줍니다.' },
  tradeMonopoly: { track: 'trade', n: 2, ko: '상품 독점', help: '상품 한 종류를 고릅니다. 모든 상대가 그 상품을 1장씩 줍니다.' },
};

const ok = () => ({ ok: true });
const fail = (error) => ({ ok: false, error });
const zero = () => Object.fromEntries(ALL.map((r) => [r, 0]));
const total = (h) => ALL.reduce((s, r) => s + (h[r] || 0), 0);
const INVENTOR_BANNED = [2, 6, 8, 12];

export class CitiesKnightsGame extends Game {
  constructor(options = {}) {
    super(options);
    this.variant = 'ck';
    this.targetVP = 13;
    this.devDeck = []; // 발전 카드는 쓰지 않는다 (진보 카드로 대체)
    for (const c of COM) this.bank[c] = 12;
    this.players.forEach((pl) => {
      for (const c of COM) pl.res[c] = 0;
      Object.assign(pl.pieces, { k1: 2, k2: 2, k3: 2, wall: 3 });
      pl.imp = { trade: 0, politics: 0, science: 0 };
      pl.progress = [];
      pl.vp = []; // 공개된 승점 진보 카드
      pl.defender = 0; // 카탄의 수호자 승점
    });
    this.knights = {}; // 꼭짓점 -> { owner, level, active, activatedOn, promotedOn }
    this.walls = {}; // 꼭짓점 -> true
    this.metro = { trade: null, politics: null, science: null }; // { owner, v }
    this.barbarian = 0;
    this.attacks = 0; // 야만인 습격 횟수. 첫 습격 전에는 도둑이 움직이지 않는다.
    this.eventDie = null;
    this.decks = {};
    for (const t of TRACKS) {
      const cards = [];
      for (const [name, c] of Object.entries(PROGRESS)) if (c.track === t) for (let i = 0; i < c.n; i++) cards.push(name);
      this.decks[t] = shuffle(cards, this.rng);
    }
    this.merchant = null; // { owner, hex }
    this.fleet = []; // 이번 턴 2:1로 바꿀 수 있는 카드 종류 (상선단)
    this.crane = false;
    this.bishop = false;
    this.pending = []; // 누군가 골라야 끝나는 일들
    this.flow = []; // 주사위 뒤에 차례로 처리할 단계
    this.pendReturn = 'main';
    this.afterDiscard = 'main';
    this.gotNothing = [];
    this.log = [];
    this.say(`도시와 기사 시작! ${this.name(this.current)}부터 마을을 놓습니다. 두 번째에는 도시를 놓습니다.`);
  }

  // ----- 기본 도우미
  handKeys() { return ALL; }
  fmt(h) { return ALL.filter((r) => h[r] > 0).map((r) => `${CARD_ICON[r]}${h[r]}`).join(' ') || '없음'; }
  cards(p) { return total(this.players[p].res); }
  handLimit(p) { return 7 + 2 * this.ownVertices(p, 'city').filter((v) => this.walls[v]).length; }
  order(from = this.current) { return Array.from({ length: this.n }, (_, i) => (from + i) % this.n); }
  blocksRoad(v, p) { return super.blocksRoad(v, p) || (!!this.knights[v] && this.knights[v].owner !== p); }
  waitingFor() {
    if (this.phase === 'pending') return this.pending.length ? this.pending[0].p : this.current;
    return super.waitingFor();
  }
  metroVertices() { return TRACKS.map((t) => this.metro[t]?.v).filter(Boolean); }
  metroAt(v) { return TRACKS.find((t) => this.metro[t]?.v === v) || null; }
  freeCities(p) {
    const taken = this.metroVertices();
    return this.ownVertices(p, 'city').filter((v) => !taken.includes(v));
  }
  ownKnights(p) { return Object.keys(this.knights).filter((v) => this.knights[v].owner === p); }
  activeStrength(p) { return this.ownKnights(p).reduce((s, v) => s + (this.knights[v].active ? this.knights[v].level : 0), 0); }
  barbarianStrength() { return Object.values(this.buildings).filter((b) => b.type === 'city').length; }
  defenseStrength() { return this.players.reduce((s, _, i) => s + this.activeStrength(i), 0); }

  // ----- 점수
  publicVP(p) {
    const pl = this.players[p];
    return super.publicVP(p)
      + 2 * TRACKS.filter((t) => this.metro[t]?.owner === p).length
      + pl.defender + pl.vp.length + (this.merchant?.owner === p ? 1 : 0);
  }

  // ----- 준비: 두 번째에는 도시를 놓는다
  placeSetupSettlement(p, v) {
    const second = this.setupIdx >= this.n;
    const result = super.placeSetupSettlement(p, v);
    if (result.ok && second) {
      this.buildings[v].type = 'city';
      this.players[p].pieces.settlement++;
      this.players[p].pieces.city--;
      this.log[this.log.length - 1] = this.log[this.log.length - 1].replace('두 번째 마을', '도시를 놓았습니다');
    }
    return result;
  }

  // ----- 합법 위치 (기사가 선 곳에는 마을을 못 짓고, 상대 기사는 도로를 막는다)
  legalSettlements(p) { return super.legalSettlements(p).filter((v) => !this.knights[v]); }
  roadOk(p, e) {
    if (this.roads[e] !== undefined) return false;
    const E = this.board.edges[e];
    if (!E) return false;
    return [E.a, E.b].some((v) => {
      const b = this.buildings[v];
      if (b) return b.owner === p;
      if (this.knights[v] && this.knights[v].owner !== p) return false;
      return this.board.vertices[v].edges.some((e2) => this.roads[e2] === p);
    });
  }

  // ----- 고르기 대기열
  addPending(item, front = false) {
    if (front) this.pending.unshift(item);
    else this.pending.push(item);
  }
  pendingInfo() {
    const it = this.pending[0];
    if (!it) return null;
    const p = it.p;
    const pl = this.players[p];
    switch (it.kind) {
      case 'loseCity': return { ...it, type: 'vertex', options: this.freeCities(p), text: '야만인에게 내줄 도시를 고르세요. 마을로 내려갑니다.' };
      case 'metro': return { ...it, type: 'vertex', options: this.freeCities(p), text: `${TRACK_KO[it.track]} 대도시를 세울 도시를 고르세요.` };
      case 'relocate': return { ...it, type: 'vertex', options: this.relocateSpots(p, it.from), text: '밀려난 내 기사를 옮길 곳을 고르세요.' };
      case 'desert': return { ...it, type: 'vertex', options: this.ownKnights(p), text: '탈영병: 내보낼 내 기사를 고르세요.' };
      case 'placeKnight': return { ...it, type: 'vertex', options: this.knightSpots(p), optional: true, text: `탈영한 ${KNIGHT_KO[it.level]}를 놓을 곳을 고르세요.` };
      case 'pickDeck': return { ...it, type: 'choice', options: TRACKS.filter((t) => this.decks[t].length), text: '야만인을 막았습니다! 진보 카드를 뽑을 더미를 고르세요.' };
      case 'aqueduct': return { ...it, type: 'choice', options: RES.filter((r) => this.bank[r] > 0), text: '수도교: 받을 자원 1장을 고르세요.' };
      case 'harbor': return { ...it, type: 'choice', options: COM.filter((c) => pl.res[c] > 0), text: `무역항: ${this.name(it.to)}에게 줄 상품을 고르세요.` };
      case 'discardProgress': return { ...it, type: 'card', options: pl.progress.map((_, i) => i), text: '진보 카드는 4장까지 가질 수 있습니다. 버릴 카드를 고르세요.' };
      case 'give': return { ...it, type: 'cards', n: Math.min(it.n, this.cards(p)), options: [], text: `결혼식: ${this.name(it.to)}에게 줄 카드를 고르세요.` };
      default: return { ...it, type: 'choice', options: [] };
    }
  }
  // 고를 것이 없으면 건너뛰고, 하나뿐이면 대신 고른다.
  prune() {
    while (this.pending.length) {
      const info = this.pendingInfo();
      if (info.type === 'cards') {
        if (info.n > 0) return;
        this.pending.shift();
        continue;
      }
      if (!info.options.length) {
        const it = this.pending.shift();
        if (it.kind === 'relocate') this.returnKnight(it.knight, '갈 곳이 없어 판에서 내려갔습니다.');
        continue;
      }
      if (info.options.length === 1 && !info.optional && info.type !== 'card') {
        this.applyChoice(this.pending.shift(), info.options[0]);
        continue;
      }
      return;
    }
  }
  settle() {
    if (this.phase === 'gameOver') return;
    for (;;) {
      this.prune();
      if (this.pending.length) {
        if (this.phase !== 'pending') {
          this.pendReturn = this.phase;
          this.phase = 'pending';
        }
        return;
      }
      if (!this.flow.length) break;
      this.runStep(this.flow.shift());
      if (this.phase === 'gameOver') return;
    }
    if (this.phase === 'pending') this.phase = this.pendReturn;
    if (this.phase === 'main') this.checkWin();
  }
  resolve(p, choice) {
    const info = this.pendingInfo();
    if (this.phase !== 'pending' || !info || info.p !== p) return fail('지금은 고를 것이 없습니다.');
    if (info.type === 'cards') {
      let sum = 0;
      for (const r of ALL) {
        const c = choice?.[r] || 0;
        if (!Number.isInteger(c) || c < 0 || c > this.players[p].res[r]) return fail('가진 것보다 많이 줄 수 없습니다.');
        sum += c;
      }
      if (sum !== info.n) return fail(`정확히 ${info.n}장을 골라야 합니다.`);
    } else if (choice === null || choice === undefined) {
      if (!info.optional) return fail('하나를 골라야 합니다.');
    } else if (!info.options.includes(choice)) {
      return fail('고를 수 없는 것입니다.');
    }
    this.applyChoice(this.pending.shift(), choice ?? null);
    this.settle();
    return ok();
  }
  applyChoice(it, choice) {
    const p = it.p;
    const pl = this.players[p];
    switch (it.kind) {
      case 'loseCity':
        this.pillage(p, choice);
        break;
      case 'metro':
        this.metro[it.track] = { owner: p, v: choice };
        this.say(`🏛️ ${this.name(p)}: ${TRACK_KO[it.track]} 대도시를 세웠습니다. (승점 +2)`);
        break;
      case 'relocate':
        this.knights[choice] = it.knight;
        this.say(`  ${this.name(p)}의 기사가 자리를 옮겼습니다.`);
        this.updateLongest();
        break;
      case 'desert': {
        const k = this.knights[choice];
        this.returnKnight(k, '탈영했습니다.');
        delete this.knights[choice];
        this.updateLongest();
        const by = this.players[it.by];
        const level = [3, 2, 1].find((l) => l <= k.level && by.pieces[`k${l}`] > 0);
        if (level) this.addPending({ kind: 'placeKnight', p: it.by, level, active: k.active }, true);
        break;
      }
      case 'placeKnight':
        if (choice !== null) {
          this.knights[choice] = { owner: p, level: it.level, active: it.active, activatedOn: this.turnNo, promotedOn: -1 };
          pl.pieces[`k${it.level}`]--;
          this.say(`  ${this.name(p)}: 탈영한 ${KNIGHT_KO[it.level]}를 받아들였습니다.`);
          this.updateLongest();
        }
        break;
      case 'pickDeck':
        this.drawProgress(p, choice);
        break;
      case 'aqueduct':
        this.bank[choice]--;
        pl.res[choice]++;
        this.stats.gained[p]++;
        this.say(`  ${this.name(p)} 수도교 +${RES_ICON[choice]}1`);
        break;
      case 'harbor':
        pl.res[choice]--;
        this.players[it.to].res[choice]++;
        this.say(`  ${this.name(p)} → ${this.name(it.to)}: ${COM_ICON[choice]}1`);
        break;
      case 'discardProgress': {
        const [card] = pl.progress.splice(choice, 1);
        this.decks[PROGRESS[card].track].unshift(card);
        this.say(`${this.name(p)}: 진보 카드 1장을 버렸습니다.`);
        break;
      }
      case 'give':
        for (const r of ALL) {
          const c = choice[r] || 0;
          pl.res[r] -= c;
          this.players[it.to].res[r] += c;
        }
        this.say(`  ${this.name(p)} → ${this.name(it.to)}: 카드 ${total(choice)}장`);
        break;
      default:
        break;
    }
  }

  // ----- 주사위
  roll(p, forced = null, forcedEvent = null) {
    if (this.phase !== 'roll' || this.current !== p) return fail('지금은 주사위를 굴릴 수 없습니다.');
    const d1 = forced ? forced[0] : 1 + Math.floor(this.rng() * 6); // 빨간 주사위
    const d2 = forced ? forced[1] : 1 + Math.floor(this.rng() * 6);
    const faces = ['ship', 'ship', 'ship', 'trade', 'politics', 'science'];
    this.eventDie = forcedEvent || faces[Math.floor(this.rng() * 6)];
    const t = d1 + d2;
    this.dice = [d1, d2];
    this.rollCount++;
    this.stats.dice[t]++;
    this.lastProduction = { roll: t, hexes: [], gains: [] };
    this.say(`🎲 ${this.name(p)}: ${d1} + ${d2} = ${t} · ${EVENT_KO[this.eventDie]}`);
    this.flow = ['barbarian', 'produce', 'aqueduct', 'progress', 'finish'];
    this.phase = 'pending';
    this.pendReturn = 'main';
    this.settle();
    return ok();
  }
  runStep(step) {
    const t = this.dice[0] + this.dice[1];
    if (step === 'barbarian') {
      if (this.eventDie !== 'ship') return;
      this.barbarian++;
      if (this.barbarian >= BARBARIAN_STEPS) this.barbarianAttack();
      else this.say(`  ⛵ 야만인 배가 다가옵니다. (${this.barbarian}/${BARBARIAN_STEPS})`);
    } else if (step === 'produce') {
      this.gotNothing = this.players.map(() => false);
      if (t !== 7) this.produce(t);
    } else if (step === 'aqueduct') {
      if (t === 7) return;
      for (const i of this.order()) {
        if (this.players[i].imp.science >= 3 && this.gotNothing[i]) this.addPending({ kind: 'aqueduct', p: i });
      }
    } else if (step === 'progress') {
      const track = this.eventDie;
      if (!TRACKS.includes(track)) return;
      for (const i of this.order()) {
        const level = this.players[i].imp[track];
        if (level >= 1 && this.dice[0] <= level + 1) this.drawProgress(i, track);
      }
    } else if (step === 'finish') {
      if (t === 7) {
        this.pendingDiscard = {};
        this.players.forEach((_, i) => {
          const c = this.cards(i);
          if (c > this.handLimit(i)) this.pendingDiscard[i] = Math.floor(c / 2);
        });
        this.robberReturn = 'main';
        this.afterDiscard = this.attacks > 0 ? 'moveRobber' : 'main';
        if (!this.attacks) this.say('  야만인이 아직 오지 않아 도둑은 움직이지 않습니다.');
        this.phase = Object.keys(this.pendingDiscard).length ? 'discard' : this.afterDiscard;
      } else {
        this.phase = 'main';
      }
    }
  }
  produce(t) {
    const gains = this.players.map(() => zero());
    const from = [];
    for (const hex of this.board.hexes) {
      if (hex.num !== t || hex.id === this.robber || !hex.res) continue;
      let any = false;
      for (const v of hex.vertices) {
        const b = this.buildings[v];
        if (!b) continue;
        any = true;
        const com = COM_OF[hex.res];
        if (b.type === 'city' && com) {
          gains[b.owner][hex.res]++;
          gains[b.owner][com]++;
          from.push({ hex: hex.id, player: b.owner, res: hex.res, n: 1 }, { hex: hex.id, player: b.owner, res: com, n: 1 });
        } else {
          const count = b.type === 'city' ? 2 : 1;
          gains[b.owner][hex.res] += count;
          from.push({ hex: hex.id, player: b.owner, res: hex.res, n: count });
        }
      }
      if (any) this.lastProduction.hexes.push(hex.id);
    }
    for (const r of ALL) {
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
          this.say(`  은행에 ${iga(CARD_KO[r])} 모자라 아무도 받지 못했습니다.`);
        }
      }
    }
    this.lastProduction.gains = from.filter((f) => gains[f.player][f.res] > 0);
    let any = false;
    gains.forEach((g, i) => {
      const n = total(g);
      this.gotNothing[i] = n === 0;
      if (n) {
        any = true;
        this.stats.gained[i] += n;
        this.say(`  ${this.name(i)} +${this.fmt(g)}`);
      }
    });
    if (!any) this.say('  이번에는 아무도 자원을 받지 못했습니다.');
  }

  // ----- 야만인
  barbarianAttack() {
    const enemy = this.barbarianStrength();
    const each = this.players.map((_, i) => this.activeStrength(i));
    const defense = each.reduce((a, b) => a + b, 0);
    this.say(`⚔️ 야만인 습격! 야만인 ${enemy} 대 기사 ${defense}`);
    if (enemy > defense) {
      const exposed = this.order().filter((i) => this.freeCities(i).length > 0);
      const min = Math.min(...exposed.map((i) => each[i]));
      const losers = exposed.filter((i) => each[i] === min);
      this.say(`  야만인이 이겼습니다. 기사가 가장 약한 ${losers.map((i) => this.name(i)).join(', ')}의 도시 1곳이 마을이 됩니다.`);
      for (const i of losers) this.addPending({ kind: 'loseCity', p: i });
    } else {
      const max = Math.max(...each);
      const best = this.order().filter((i) => each[i] === max);
      if (best.length === 1) {
        this.players[best[0]].defender++;
        this.say(`  🛡️ 카탄이 이겼습니다. ${iga(this.name(best[0]))} 카탄의 수호자가 되었습니다. (승점 +1)`);
      } else {
        this.say(`  🛡️ 카탄이 이겼습니다. ${best.map((i) => this.name(i)).join(', ')}가 진보 카드를 1장씩 받습니다.`);
        for (const i of best) this.addPending({ kind: 'pickDeck', p: i });
      }
    }
    for (const k of Object.values(this.knights)) k.active = false;
    this.barbarian = 0;
    this.attacks++;
    if (this.attacks === 1) this.say('  이제부터 7이 나오면 도둑이 움직입니다.');
  }
  pillage(p, v) {
    const pl = this.players[p];
    if (this.walls[v]) {
      delete this.walls[v];
      pl.pieces.wall++;
    }
    pl.pieces.city++;
    if (pl.pieces.settlement > 0) {
      this.buildings[v].type = 'settlement';
      pl.pieces.settlement--;
      this.say(`  🔥 ${this.name(p)}의 도시가 마을이 되었습니다.`);
    } else {
      delete this.buildings[v];
      this.say(`  🔥 ${this.name(p)}의 도시가 무너졌습니다. (남은 마을 말이 없음)`);
      this.updateLongest();
    }
  }

  // ----- 진보 카드 뽑기
  drawProgress(p, track) {
    const card = this.decks[track].pop();
    if (!card) return;
    const pl = this.players[p];
    if (PROGRESS[card].vp) {
      pl.vp.push(card);
      this.say(`  📜 ${this.name(p)}: 진보 카드 「${PROGRESS[card].ko}」 승점 +1`);
      return;
    }
    pl.progress.push(card);
    this.say(`  📜 ${this.name(p)}: ${TRACK_KO[track]} 진보 카드 1장`);
    // 자기 차례인 사람은 턴을 끝내기 전까지만 4장으로 줄이면 된다.
    if (pl.progress.length > 4 && p !== this.current) this.addPending({ kind: 'discardProgress', p });
  }
  discardProgress(p, i) {
    const pl = this.players[p];
    if (this.current !== p || this.phase !== 'main' || pl.progress.length <= 4) return fail('지금은 진보 카드를 버릴 수 없습니다.');
    if (!Number.isInteger(i) || i < 0 || i >= pl.progress.length) return fail('그 카드를 갖고 있지 않습니다.');
    this.applyChoice({ kind: 'discardProgress', p }, i);
    return ok();
  }

  // ----- 7: 버리기 (상품도 센다), 도둑
  discard(p, cards) {
    const need = this.pendingDiscard[p];
    if (this.phase !== 'discard' || need === undefined) return fail('버릴 차례가 아닙니다.');
    let sum = 0;
    for (const r of ALL) {
      const c = cards[r] || 0;
      if (!Number.isInteger(c) || c < 0 || c > this.players[p].res[r]) return fail('가진 것보다 많이 버릴 수 없습니다.');
      sum += c;
    }
    if (sum !== need) return fail(`정확히 ${need}장을 버려야 합니다.`);
    for (const r of ALL) {
      const c = cards[r] || 0;
      this.players[p].res[r] -= c;
      this.bank[r] += c;
    }
    delete this.pendingDiscard[p];
    this.say(`${this.name(p)}: ${need}장을 버렸습니다.`);
    if (!Object.keys(this.pendingDiscard).length) this.phase = this.afterDiscard;
    return ok();
  }
  moveRobber(p, hexId, victim = null) {
    if (this.attacks === 0) return fail('첫 야만인 습격 전에는 도둑이 움직이지 않습니다.');
    if (!this.bishop) return super.moveRobber(p, hexId, victim);
    if (this.phase !== 'moveRobber' || this.current !== p) return fail('지금은 도둑을 옮길 수 없습니다.');
    if (!this.board.hexes[hexId]) return fail('잘못된 타일입니다.');
    if (hexId === this.robber) return fail('도둑은 반드시 다른 타일로 옮겨야 합니다.');
    this.robber = hexId;
    this.bishop = false;
    this.phase = this.robberReturn;
    this.say(`${this.name(p)}: 주교가 도둑을 옮겼습니다.`);
    for (const q of this.robberVictims(p, hexId)) {
      const pool = [];
      for (const r of ALL) for (let i = 0; i < this.players[q].res[r]; i++) pool.push(r);
      const r = pool[Math.floor(this.rng() * pool.length)];
      this.players[q].res[r]--;
      this.players[p].res[r]++;
      this.stats.stolen[p]++;
      this.say(`  ${iga(this.name(p))} ${this.name(q)}에게서 카드 1장을 가져갔습니다.`);
    }
    return ok();
  }

  // ----- 건설
  buildCity(p, v) {
    const result = super.buildCity(p, v);
    if (result.ok) this.updateLongest();
    return result;
  }
  wallSpots(p) {
    if (this.players[p].pieces.wall <= 0) return [];
    return this.ownVertices(p, 'city').filter((v) => !this.walls[v]);
  }
  buildWall(p, v) {
    if (this.phase !== 'main' || this.current !== p) return fail('지금은 성벽을 지을 수 없습니다.');
    if (!this.wallSpots(p).includes(v)) return fail('성벽은 성벽이 없는 내 도시에만 짓습니다. (최대 3개)');
    if (!this.can(p, CK_COSTS.wall)) return fail('자원이 부족합니다. (벽돌 2)');
    this.pay(p, CK_COSTS.wall);
    this.walls[v] = true;
    this.players[p].pieces.wall--;
    this.say(`${this.name(p)}: 성벽을 지었습니다. (손패 한도 +2)`);
    return ok();
  }

  // ----- 도시 발전
  improveCost(p, track) { return Math.max(0, this.players[p].imp[track] + 1 - (this.crane ? 1 : 0)); }
  // 이 단계에 오르면 대도시를 얻거나 빼앗는가
  metroChange(p, track, level) {
    const m = this.metro[track];
    if (level === 4 && !m) return true;
    if (level === 5 && m && m.owner !== p && this.players[m.owner].imp[track] < 5) return true;
    if (level === 5 && !m) return true;
    return false;
  }
  improveError(p, track) {
    const pl = this.players[p];
    if (this.phase !== 'main' || this.current !== p) return '지금은 도시를 발전시킬 수 없습니다.';
    if (!TRACKS.includes(track)) return '발전 종류가 올바르지 않습니다.';
    const level = pl.imp[track] + 1;
    if (level > 5) return '이미 끝까지 발전했습니다.';
    if (!this.ownVertices(p, 'city').length) return '도시가 있어야 발전시킬 수 있습니다.';
    if (this.metroChange(p, track, level) && !this.freeCities(p).length) return '대도시를 세울 도시가 없습니다.';
    const com = TRACK_COM[track];
    const cost = this.improveCost(p, track);
    if (pl.res[com] < cost) return `${COM_KO[com]} ${cost}장이 필요합니다.`;
    return null;
  }
  improve(p, track) {
    const error = this.improveError(p, track);
    if (error) return fail(error);
    const pl = this.players[p];
    const com = TRACK_COM[track];
    const cost = this.improveCost(p, track);
    pl.res[com] -= cost;
    this.bank[com] += cost;
    this.crane = false;
    pl.imp[track]++;
    const level = pl.imp[track];
    this.say(`🏗️ ${this.name(p)}: ${TRACK_KO[track]} ${level}단계 「${TRACK_LEVELS[track][level - 1]}」`);
    if (this.metroChange(p, track, level)) {
      const old = this.metro[track];
      if (old) this.say(`  ${this.name(old.owner)}의 ${TRACK_KO[track]} 대도시를 빼앗았습니다.`);
      this.metro[track] = null;
      this.addPending({ kind: 'metro', p, track });
    }
    this.settle();
    return ok();
  }

  // ----- 기사
  knightSpots(p) {
    return Object.keys(this.board.vertices).filter(
      (v) => !this.buildings[v] && !this.knights[v] && this.board.vertices[v].edges.some((e) => this.roads[e] === p),
    );
  }
  returnKnight(k, why) {
    this.players[k.owner].pieces[`k${k.level}`]++;
    this.say(`  ${this.name(k.owner)}의 ${KNIGHT_KO[k.level]}가 ${why}`);
  }
  buildKnight(p, v) {
    if (this.phase !== 'main' || this.current !== p) return fail('지금은 기사를 모집할 수 없습니다.');
    if (this.players[p].pieces.k1 <= 0) return fail('남은 기사 말이 없습니다.');
    if (!this.can(p, CK_COSTS.knight)) return fail('자원이 부족합니다. (양모 1, 광석 1)');
    if (!this.knightSpots(p).includes(v)) return fail('기사는 내 도로가 닿은 빈 교차점에만 놓습니다.');
    this.pay(p, CK_COSTS.knight);
    this.knights[v] = { owner: p, level: 1, active: false, activatedOn: -1, promotedOn: -1 };
    this.players[p].pieces.k1--;
    this.say(`${this.name(p)}: 기사를 모집했습니다.`);
    this.updateLongest();
    this.checkWin();
    return ok();
  }
  activateKnight(p, v) {
    const k = this.knights[v];
    if (this.phase !== 'main' || this.current !== p) return fail('지금은 기사를 깨울 수 없습니다.');
    if (!k || k.owner !== p || k.active) return fail('잠든 내 기사만 깨울 수 있습니다.');
    if (!this.can(p, CK_COSTS.activate)) return fail('자원이 부족합니다. (곡물 1)');
    this.pay(p, CK_COSTS.activate);
    k.active = true;
    k.activatedOn = this.turnNo;
    this.say(`${this.name(p)}: 기사를 깨웠습니다.`);
    return ok();
  }
  canPromote(p, v) {
    const k = this.knights[v];
    if (!k || k.owner !== p || k.level >= 3 || k.promotedOn === this.turnNo) return false;
    if (this.players[p].pieces[`k${k.level + 1}`] <= 0) return false;
    return k.level < 2 || this.players[p].imp.politics >= 3;
  }
  doPromote(v) {
    const k = this.knights[v];
    const pieces = this.players[k.owner].pieces;
    pieces[`k${k.level}`]++;
    k.level++;
    pieces[`k${k.level}`]--;
    k.promotedOn = this.turnNo;
  }
  promoteKnight(p, v) {
    if (this.phase !== 'main' || this.current !== p) return fail('지금은 기사를 올릴 수 없습니다.');
    if (!this.canPromote(p, v)) return fail('이 기사는 올릴 수 없습니다. (한 턴에 한 번, 3단계는 요새 필요)');
    if (!this.can(p, CK_COSTS.promote)) return fail('자원이 부족합니다. (양모 1, 광석 1)');
    this.pay(p, CK_COSTS.promote);
    this.doPromote(v);
    this.say(`${this.name(p)}: 기사를 ${KNIGHT_KO[this.knights[v].level]}로 올렸습니다.`);
    return ok();
  }
  // 깨어 있고, 이번 턴에 깨운 것이 아닌 기사만 움직일 수 있다
  knightReady(p, v) {
    const k = this.knights[v];
    return !!k && k.owner === p && k.active && k.activatedOn < this.turnNo && this.phase === 'main' && this.current === p;
  }
  // from에서 p의 도로를 따라 갈 수 있는 교차점 (상대 건물·기사는 지나갈 수 없다)
  reach(p, from) {
    const seen = new Set([from]);
    const queue = [from];
    const out = [];
    while (queue.length) {
      const u = queue.shift();
      for (const e of this.board.vertices[u].edges) {
        if (this.roads[e] !== p) continue;
        const E = this.board.edges[e];
        const w = E.a === u ? E.b : E.a;
        if (seen.has(w)) continue;
        seen.add(w);
        out.push(w);
        const blocked = (this.buildings[w] && this.buildings[w].owner !== p) || (this.knights[w] && this.knights[w].owner !== p);
        if (!blocked) queue.push(w);
      }
    }
    return out;
  }
  relocateSpots(p, from) { return this.reach(p, from).filter((w) => !this.buildings[w] && !this.knights[w]); }
  knightMoves(p, from) {
    if (!this.knightReady(p, from)) return [];
    const k = this.knights[from];
    return this.reach(p, from).filter((w) => {
      if (this.buildings[w]) return false;
      const other = this.knights[w];
      return !other || (other.owner !== p && other.level < k.level);
    });
  }
  displace(v) {
    const k = this.knights[v];
    delete this.knights[v];
    this.addPending({ kind: 'relocate', p: k.owner, knight: k, from: v });
  }
  moveKnight(p, from, to) {
    if (!this.knightMoves(p, from).includes(to)) return fail('그곳으로는 기사를 옮길 수 없습니다.');
    const k = this.knights[from];
    delete this.knights[from];
    const pushed = !!this.knights[to];
    if (pushed) this.displace(to);
    this.knights[to] = k;
    k.active = false;
    this.say(pushed ? `${this.name(p)}: 기사가 상대 기사를 밀어냈습니다.` : `${this.name(p)}: 기사를 옮겼습니다.`);
    this.updateLongest();
    this.settle();
    return ok();
  }
  chaseSpots(p) {
    if (this.attacks === 0) return [];
    return this.board.hexes[this.robber].vertices.filter((v) => this.knightReady(p, v));
  }
  chaseRobber(p, v) {
    if (!this.chaseSpots(p).includes(v)) return fail('도둑 옆에 있는 깨어 있는 기사만 도둑을 쫓을 수 있습니다. (첫 습격 뒤)');
    this.knights[v].active = false;
    this.robberReturn = 'main';
    this.phase = 'moveRobber';
    this.say(`${this.name(p)}: 기사가 도둑을 쫓아냈습니다.`);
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
    if (COM.includes(r) && this.players[p].imp.trade >= 3) ratio = 2;
    if (this.merchant?.owner === p && this.board.hexes[this.merchant.hex].res === r) ratio = 2;
    if (this.current === p && this.fleet.includes(r)) ratio = 2;
    return ratio;
  }
  bankTrade(p, give, get) {
    if (this.phase !== 'main' || this.current !== p) return fail('지금은 거래할 수 없습니다.');
    if (!ALL.includes(give) || !ALL.includes(get) || give === get) return fail('서로 다른 카드를 고르세요.');
    const ratio = this.tradeRatio(p, give);
    if (this.players[p].res[give] < ratio) return fail(`${CARD_KO[give]} ${ratio}장이 필요합니다.`);
    if (this.bank[get] < 1) return fail('은행에 그 카드가 없습니다.');
    this.players[p].res[give] -= ratio;
    this.bank[give] += ratio;
    this.bank[get]--;
    this.players[p].res[get]++;
    this.noteTrade({ kind: 'bank', p, give: { [give]: ratio }, get: { [get]: 1 } });
    this.say(`${this.name(p)}: ${CARD_ICON[give]}${ratio} → ${CARD_ICON[get]}1 (은행 ${ratio}:1)`);
    return ok();
  }

  // ----- 진보 카드
  roadOpen(e) {
    const o = this.roads[e];
    if (o === undefined) return false;
    const E = this.board.edges[e];
    return [E.a, E.b].some((v) =>
      this.buildings[v]?.owner !== o && this.knights[v]?.owner !== o
      && !this.board.vertices[v].edges.some((x) => x !== e && this.roads[x] === o));
  }
  touching(p, terrain) {
    const set = new Set();
    for (const v of this.ownVertices(p)) {
      for (const id of this.board.vertices[v].hexes) {
        const hex = this.board.hexes[id];
        if (terrain ? hex.terrain === terrain : !!hex.res) set.add(id);
      }
    }
    return [...set];
  }
  // 카드마다 고를 수 있는 대상 (화면과 AI가 함께 쓴다)
  cardTargets(p, card) {
    const others = this.order(p).slice(1);
    switch (card) {
      case 'engineer': return this.wallSpots(p);
      case 'medicine': return this.legalCities(p);
      case 'smith': return this.ownKnights(p).filter((v) => this.canPromote(p, v));
      case 'intrigue':
        return Object.keys(this.knights).filter(
          (v) => this.knights[v].owner !== p && this.board.vertices[v].edges.some((e) => this.roads[e] === p));
      case 'inventor': return this.board.hexes.filter((h) => h.num && !INVENTOR_BANNED.includes(h.num)).map((h) => h.id);
      case 'diplomat': return Object.keys(this.roads).filter((e) => this.roadOpen(e));
      case 'merchant': return this.touching(p, null);
      case 'deserter': return others.filter((q) => this.ownKnights(q).length > 0);
      case 'spy': return others.filter((q) => this.players[q].progress.length > 0);
      case 'masterMerchant': return others.filter((q) => this.publicVP(q) > this.publicVP(p) && this.cards(q) > 0);
      case 'commercialHarbor': return others.filter((q) => COM.some((c) => this.players[q].res[c] > 0));
      case 'saboteur': return others.filter((q) => this.publicVP(q) >= this.publicVP(p) && this.cards(q) >= 2);
      case 'wedding': return others.filter((q) => this.publicVP(q) > this.publicVP(p) && this.cards(q) > 0);
      default: return [];
    }
  }
  playProgress(p, card, args = {}) {
    const pl = this.players[p];
    if (this.current !== p || this.pending.length) return fail('지금은 진보 카드를 쓸 수 없습니다.');
    if (!pl.progress.includes(card)) return fail('그 카드를 갖고 있지 않습니다.');
    if (card === 'alchemist' ? this.phase !== 'roll' : this.phase !== 'main') {
      return fail(card === 'alchemist' ? '연금술사는 주사위를 굴리기 전에만 씁니다.' : '진보 카드는 주사위를 굴린 뒤에 씁니다.');
    }
    const at = this.log.length;
    const result = this.cardEffect(p, card, args || {});
    if (!result.ok) return result;
    pl.progress.splice(pl.progress.indexOf(card), 1);
    this.decks[PROGRESS[card].track].unshift(card);
    this.log.splice(at, 0, `📜 ${this.name(p)}: 진보 카드 「${PROGRESS[card].ko}」`);
    this.settle();
    return ok();
  }
  // 조건을 먼저 모두 확인하고, 통과한 뒤에만 판을 바꾼다.
  cardEffect(p, card, a) {
    const pl = this.players[p];
    const targets = this.cardTargets(p, card);
    const take = (q, r, n) => {
      const c = Math.min(n, this.players[q].res[r]);
      this.players[q].res[r] -= c;
      pl.res[r] += c;
      return c;
    };
    switch (card) {
      case 'alchemist': {
        const good = (d) => Number.isInteger(d) && d >= 1 && d <= 6;
        if (!good(a.d1) || !good(a.d2)) return fail('주사위 눈을 1~6으로 정하세요.');
        return this.roll(p, [a.d1, a.d2]);
      }
      case 'crane':
        if (this.crane) return fail('기중기는 이미 준비되어 있습니다.');
        if (!this.ownVertices(p, 'city').length) return fail('도시가 있어야 합니다.');
        this.crane = true;
        return ok();
      case 'engineer':
        if (!targets.includes(a.v)) return fail('성벽을 지을 내 도시를 고르세요.');
        this.walls[a.v] = true;
        pl.pieces.wall--;
        return ok();
      case 'inventor': {
        if (!targets.includes(a.a) || !targets.includes(a.b) || a.a === a.b) return fail('숫자 토큰 2개를 고르세요. (2, 6, 8, 12 제외)');
        const A = this.board.hexes[a.a];
        const B = this.board.hexes[a.b];
        [A.num, B.num] = [B.num, A.num];
        return ok();
      }
      case 'irrigation':
      case 'mining': {
        const r = card === 'irrigation' ? 'grain' : 'ore';
        const n = Math.min(this.bank[r], 2 * this.touching(p, r).length);
        if (!n) return fail(card === 'irrigation' ? '내 건물이 닿은 밭이 없습니다.' : '내 건물이 닿은 산이 없습니다.');
        this.bank[r] -= n;
        pl.res[r] += n;
        this.stats.gained[p] += n;
        this.say(`  ${this.name(p)} +${RES_ICON[r]}${n}`);
        return ok();
      }
      case 'medicine':
        if (!targets.includes(a.v)) return fail('도시로 올릴 내 마을을 고르세요.');
        if (!this.can(p, CK_COSTS.medicine)) return fail('자원이 부족합니다. (광석 2, 곡물 1)');
        this.pay(p, CK_COSTS.medicine);
        this.buildings[a.v] = { owner: p, type: 'city' };
        pl.pieces.city--;
        pl.pieces.settlement++;
        return ok();
      case 'roadBuilding':
        if (!this.legalRoads(p).length) return fail('지금은 도로를 놓을 곳이 없습니다.');
        this.rbReturn = 'main';
        this.rbLeft = Math.min(2, pl.pieces.road);
        this.phase = 'roadBuilding';
        return ok();
      case 'smith': {
        const vs = [...new Set(a.vs || [])];
        if (!vs.length || vs.length > 2 || !vs.every((v) => targets.includes(v))) return fail('올릴 내 기사를 1~2명 고르세요.');
        vs.forEach((v) => this.doPromote(v));
        return ok();
      }
      case 'bishop':
        if (this.attacks === 0) return fail('첫 야만인 습격 전에는 도둑이 움직이지 않습니다.');
        this.bishop = true;
        this.robberReturn = 'main';
        this.phase = 'moveRobber';
        return ok();
      case 'deserter':
        if (!targets.includes(a.q)) return fail('기사가 있는 상대를 고르세요.');
        this.addPending({ kind: 'desert', p: a.q, by: p });
        return ok();
      case 'diplomat': {
        if (!targets.includes(a.e)) return fail('끝이 열린 도로를 고르세요.');
        const owner = this.roads[a.e];
        delete this.roads[a.e];
        this.players[owner].pieces.road++;
        this.say(`  ${this.name(owner)}의 도로 1개가 치워졌습니다.`);
        this.updateLongest();
        if (owner === p && this.legalRoads(p).length) {
          this.rbReturn = 'main';
          this.rbLeft = 1;
          this.phase = 'roadBuilding';
        }
        return ok();
      }
      case 'intrigue':
        if (!targets.includes(a.v)) return fail('내 도로에 닿은 상대 기사를 고르세요.');
        this.displace(a.v);
        this.updateLongest();
        return ok();
      case 'saboteur':
        if (!targets.length) return fail('손패를 버릴 상대가 없습니다.');
        this.pendingDiscard = {};
        for (const q of targets) this.pendingDiscard[q] = Math.floor(this.cards(q) / 2);
        this.afterDiscard = 'main';
        this.phase = 'discard';
        return ok();
      case 'spy': {
        if (!targets.includes(a.q)) return fail('진보 카드가 있는 상대를 고르세요.');
        const hand = this.players[a.q].progress;
        if (!Number.isInteger(a.i) || a.i < 0 || a.i >= hand.length) return fail('가져올 카드를 고르세요.');
        pl.progress.push(hand.splice(a.i, 1)[0]);
        this.say(`  ${this.name(a.q)}의 진보 카드 1장을 가져왔습니다.`);
        return ok();
      }
      case 'warlord': {
        const asleep = this.ownKnights(p).filter((v) => !this.knights[v].active);
        if (!asleep.length) return fail('잠든 기사가 없습니다.');
        for (const v of asleep) Object.assign(this.knights[v], { active: true, activatedOn: this.turnNo });
        return ok();
      }
      case 'wedding':
        if (!targets.length) return fail('나보다 승점이 높은 상대가 없습니다.');
        for (const q of targets) this.addPending({ kind: 'give', p: q, to: p, n: 2 });
        return ok();
      case 'commercialHarbor': {
        const offers = Object.entries(a.offers || {}).map(([q, r]) => [Number(q), r]);
        if (!offers.length) return fail('자원을 줄 상대를 한 명 이상 고르세요.');
        const need = zero();
        for (const [q, r] of offers) {
          if (!targets.includes(q) || !RES.includes(r)) return fail('상품이 있는 상대와 줄 자원을 고르세요.');
          need[r]++;
        }
        if (RES.some((r) => pl.res[r] < need[r])) return fail('줄 자원이 모자랍니다.');
        for (const [q, r] of offers) {
          pl.res[r]--;
          this.players[q].res[r]++;
          this.say(`  ${this.name(p)} → ${this.name(q)}: ${RES_ICON[r]}1`);
          this.addPending({ kind: 'harbor', p: q, to: p });
        }
        return ok();
      }
      case 'masterMerchant': {
        if (!targets.includes(a.q)) return fail('나보다 승점이 높은 상대를 고르세요.');
        const picks = a.cards || [];
        const want = Math.min(2, this.cards(a.q));
        const count = zero();
        for (const r of picks) {
          if (!ALL.includes(r)) return fail('가져올 카드를 고르세요.');
          count[r]++;
        }
        if (picks.length !== want || ALL.some((r) => count[r] > this.players[a.q].res[r])) return fail(`가져올 카드 ${want}장을 고르세요.`);
        for (const r of picks) take(a.q, r, 1);
        this.say(`  ${this.name(a.q)}에게서 카드 ${want}장을 가져왔습니다.`);
        return ok();
      }
      case 'merchant':
        if (!targets.includes(a.hex)) return fail('내 건물이 닿은 타일을 고르세요.');
        this.merchant = { owner: p, hex: a.hex };
        return ok();
      case 'merchantFleet':
        if (!ALL.includes(a.r)) return fail('2:1로 바꿀 카드 종류를 고르세요.');
        this.fleet.push(a.r);
        return ok();
      case 'resourceMonopoly':
      case 'tradeMonopoly': {
        const list = card === 'resourceMonopoly' ? RES : COM;
        if (!list.includes(a.r)) return fail(card === 'resourceMonopoly' ? '자원을 고르세요.' : '상품을 고르세요.');
        let n = 0;
        for (const q of this.order(p).slice(1)) n += take(q, a.r, card === 'resourceMonopoly' ? 2 : 1);
        this.say(`  ${CARD_ICON[a.r]}${CARD_KO[a.r]} ${n}장을 모았습니다.`);
        return ok();
      }
      default:
        return fail('쓸 수 없는 카드입니다.');
    }
  }

  endTurn(p) {
    if (this.phase === 'main' && this.current === p && this.players[p].progress.length > 4) {
      return fail('진보 카드는 4장까지입니다. 1장을 쓰거나 버린 뒤 턴을 끝내세요.');
    }
    const result = super.endTurn(p);
    if (result.ok) {
      this.fleet = [];
      this.crane = false;
    }
    return result;
  }

  // ----- 점검용
  invariants() {
    const errs = [];
    for (const r of ALL) {
      const cap = RES.includes(r) ? 19 : 12;
      let t = this.bank[r];
      if (this.bank[r] < 0) errs.push(`은행 ${r} 음수`);
      for (const pl of this.players) {
        t += pl.res[r];
        if (pl.res[r] < 0) errs.push(`${pl.name} ${r} 음수`);
      }
      if (t !== cap) errs.push(`${r} 총량 ${t} != ${cap}`);
    }
    const waiting = this.pending.filter((it) => it.kind === 'relocate').map((it) => it.knight);
    this.players.forEach((pl, i) => {
      let s = 0;
      let c = 0;
      let rd = 0;
      for (const b of Object.values(this.buildings)) if (b.owner === i) b.type === 'city' ? c++ : s++;
      for (const o of Object.values(this.roads)) if (o === i) rd++;
      if (s + pl.pieces.settlement !== 5) errs.push(`${pl.name} 마을 말 불일치`);
      if (c + pl.pieces.city !== 4) errs.push(`${pl.name} 도시 말 불일치`);
      if (rd + pl.pieces.road !== 15) errs.push(`${pl.name} 도로 말 불일치`);
      for (const level of [1, 2, 3]) {
        const on = [...Object.values(this.knights), ...waiting].filter((k) => k.owner === i && k.level === level).length;
        if (on + pl.pieces[`k${level}`] !== 2) errs.push(`${pl.name} ${level}단계 기사 말 불일치`);
      }
      const walls = this.ownVertices(i, 'city').filter((v) => this.walls[v]).length;
      if (walls + pl.pieces.wall !== 3) errs.push(`${pl.name} 성벽 말 불일치`);
      const owed = this.pending.filter((it) => it.kind === 'discardProgress' && it.p === i).length;
      if (pl.progress.length - owed > 4 && i !== this.current) errs.push(`${pl.name} 진보 카드 4장 초과`);
    });
    for (const v of Object.keys(this.walls)) if (this.buildings[v]?.type !== 'city') errs.push('도시 없는 성벽');
    for (const v of Object.keys(this.knights)) if (this.buildings[v]) errs.push('건물 위에 기사');
    for (const t of TRACKS) {
      const m = this.metro[t];
      if (m && (this.buildings[m.v]?.type !== 'city' || this.buildings[m.v].owner !== m.owner)) errs.push(`${t} 대도시 위치 불일치`);
    }
    const cards = TRACKS.reduce((n, t) => n + this.decks[t].length, 0) + this.players.reduce((n, pl) => n + pl.progress.length + pl.vp.length, 0);
    if (cards !== 54) errs.push(`진보 카드 총 ${cards}장 != 54`);
    return errs;
  }
}

// 숫자 타일 게임 규칙 엔진 (2~4인). 브라우저와 Node 양쪽에서 돈다.
// 타일 106개: 숫자 1~13, 네 가지 색, 같은 타일 2개씩(104개) + 조커 2개.
// 타일은 번호(0~105)로만 다룬다. 색과 숫자는 번호에서 바로 나온다.
import { mulberry32, shuffle, iga, AI_PERSONAS } from '../game.js';

export { mulberry32 };
export const COLORS = ['red', 'blue', 'orange', 'black'];
export const COLOR_KO = { red: '빨강', blue: '파랑', orange: '주황', black: '검정' };
export const TILE_COUNT = 106;
export const JOKERS = [104, 105];
export const FIRST_MELD = 30; // 첫 등록에 필요한 점수
export const JOKER_PENALTY = 30; // 끝났을 때 손에 남은 조커 1개의 벌점
export const HAND_SIZE = 14;

export const isJoker = (id) => id >= 104;
export const colorOf = (id) => (isJoker(id) ? -1 : Math.floor(id / 26));
export const numOf = (id) => (isJoker(id) ? 0 : (id % 13) + 1);
export const tileOf = (id) => ({ id, joker: isJoker(id), color: colorOf(id), num: numOf(id) });
export const validId = (id) => Number.isInteger(id) && id >= 0 && id < TILE_COUNT;

const ok = (extra = {}) => ({ ok: true, ...extra });
const fail = (error) => ({ ok: false, error });

// 한 묶음이 규칙에 맞는지 본다. 맞으면 종류, 점수, 보기 좋게 정리한 순서를 돌려준다.
//   모둠(group): 같은 숫자, 서로 다른 색 3~4개
//   이음(run):   같은 색, 이어지는 숫자 3개 이상 (13 다음에 1은 안 됨)
// 조커는 빈자리를 채운다. 점수는 조커가 대신한 타일의 숫자로 센다.
export function checkSet(ids) {
  if (!Array.isArray(ids) || ids.length < 3) return { ok: false, error: '한 묶음은 3개 이상이어야 합니다.' };
  if (ids.length > 13) return { ok: false, error: '한 묶음이 너무 깁니다.' };
  const jokers = ids.filter(isJoker);
  const plain = ids.filter((id) => !isJoker(id));
  if (!plain.length) return { ok: false, error: '조커만으로는 묶음을 만들 수 없습니다.' };

  // 모둠
  const nums = new Set(plain.map(numOf));
  const colors = new Set(plain.map(colorOf));
  if (nums.size === 1 && colors.size === plain.length && ids.length <= 4) {
    const num = numOf(plain[0]);
    return { ok: true, kind: 'group', points: num * ids.length, order: [...plain.sort((a, b) => colorOf(a) - colorOf(b)), ...jokers] };
  }

  // 이음
  if (colors.size === 1) {
    const sorted = [...plain].sort((a, b) => numOf(a) - numOf(b));
    const ns = sorted.map(numOf);
    if (new Set(ns).size === ns.length) {
      let gaps = 0;
      for (let i = 1; i < ns.length; i++) gaps += ns[i] - ns[i - 1] - 1;
      const len = ids.length;
      // 시작 숫자 s: 모든 타일이 1~13 안에 들고, 가진 숫자를 모두 덮어야 한다. 남는 조커는 높은 쪽에 붙인다.
      const lo = Math.max(1, ns[ns.length - 1] - len + 1);
      const hi = Math.min(ns[0], 14 - len);
      if (gaps <= jokers.length && lo <= hi) {
        const start = hi;
        const spare = [...jokers];
        const order = [];
        let points = 0;
        for (let n = start; n < start + len; n++) {
          const at = ns.indexOf(n);
          order.push(at >= 0 ? sorted[at] : spare.pop());
          points += n;
        }
        return { ok: true, kind: 'run', points, order };
      }
    }
  }
  return { ok: false, error: '같은 숫자·다른 색 3~4개, 또는 같은 색·이어지는 숫자 3개 이상이어야 합니다.' };
}

// 이음에 같은 숫자를 더 넣으면 둘로 가른다. 예: 7-8-9-10-11 에 9를 넣으면 7-8-9 와 9-10-11.
// 가를 수 없으면 null.
export function trySplit(ids) {
  if (ids.some(isJoker) || new Set(ids.map(colorOf)).size !== 1) return null;
  const byNum = new Map();
  for (const id of ids) byNum.set(numOf(id), [...(byNum.get(numOf(id)) || []), id]);
  const dups = [...byNum.keys()].filter((n) => byNum.get(n).length === 2).sort((x, y) => x - y);
  if (!dups.length || [...byNum.values()].some((list) => list.length > 2)) return null;
  const [d1, d2] = [dups[0], dups[dups.length - 1]];
  if (d2 - d1 + 1 !== dups.length) return null; // 겹치는 숫자는 이어져 있어야 한다
  const left = [];
  const right = [];
  for (const [n, list] of byNum) {
    if (n <= d2) left.push(list[0]);
    if (n >= d1) right.push(list[list.length - 1]);
  }
  return checkSet(left).ok && checkSet(right).ok ? [checkSet(left).order, checkSet(right).order] : null;
}

export const rackPoints = (rack) => rack.reduce((s, id) => s + (isJoker(id) ? JOKER_PENALTY : numOf(id)), 0);
const setKey = (ids) => [...ids].sort((a, b) => a - b).join(',');

export class TilesGame {
  constructor({ numPlayers = 4, rng = Math.random, humans = [0], aiLevel = 'normal' } = {}) {
    if (numPlayers < 2 || numPlayers > 4) throw new Error('2~4인만 지원합니다.');
    this.rng = rng;
    this.variant = 'tiles';
    this.n = numPlayers;
    this.pool = shuffle(Array.from({ length: TILE_COUNT }, (_, i) => i), rng);
    this.players = Array.from({ length: numPlayers }, (_, i) => ({
      id: i,
      name: humans.includes(i) ? '나' : AI_PERSONAS[i].name,
      avatar: humans.includes(i) ? '🙂' : AI_PERSONAS[i].avatar,
      isAI: !humans.includes(i),
      level: aiLevel,
      rack: this.pool.splice(0, HAND_SIZE),
      melded: false, // 첫 등록(30점)을 했는가
    }));
    this.table = []; // 묶음들. 묶음은 타일 번호 배열.
    this.current = Math.floor(rng() * numPlayers);
    this.phase = 'play';
    this.winner = -1;
    this.passes = 0; // 더미가 비었을 때 연달아 넘긴 사람 수
    this.turnNo = 1;
    this.lastMove = null; // { p, added: [타일], drew: 참/거짓 } 방금 한 일 (화면 표시용)
    this.draft = null; // { p, table } 지금 차례인 사람이 짜고 있는 판. 다른 사람이 지켜볼 수 있다.
    this.log = [];
    this.say(`게임 시작! ${this.name(this.current)}부터 시작합니다.`);
  }

  say(t) { this.log.push(t); }
  name(p) { return this.players[p].name; }
  waitingFor() { return this.phase === 'gameOver' ? -1 : this.current; }
  tableIds() { return this.table.flat(); }

  // 내려고 하는 새 판(newTable)이 규칙에 맞는지 본다. 판은 바꾸지 않는다.
  checkTurn(p, newTable) {
    if (this.phase !== 'play' || this.current !== p) return fail('지금은 내 차례가 아닙니다.');
    if (!Array.isArray(newTable) || newTable.length > 40) return fail('판 모양이 올바르지 않습니다.');
    const seen = new Set();
    for (const set of newTable) {
      if (!Array.isArray(set) || set.length > 13) return fail('판 모양이 올바르지 않습니다.');
      for (const id of set) {
        if (!validId(id) || seen.has(id)) return fail('타일이 올바르지 않습니다.');
        seen.add(id);
      }
    }
    const me = this.players[p];
    const old = new Set(this.tableIds());
    for (const id of old) if (!seen.has(id)) return fail('판에 있던 타일은 가져갈 수 없습니다. 모두 판에 남겨야 합니다.');
    const added = [...seen].filter((id) => !old.has(id));
    if (!added.length) return fail('손에서 타일을 1개 이상 내야 합니다. 낼 것이 없으면 타일을 뽑으세요.');
    const mine = new Set(me.rack);
    if (!added.every((id) => mine.has(id))) return fail('내 손에 없는 타일입니다.');

    const checked = [];
    for (const set of newTable) {
      const c = checkSet(set);
      if (!c.ok) return fail(`맞지 않는 묶음이 있습니다. ${c.error}`);
      checked.push(c);
    }
    if (!me.melded) {
      // 첫 등록: 판에 있던 묶음은 건드리지 않고, 내 손 타일만으로 만든 묶음이 30점 이상
      const before = new Set(this.table.map(setKey));
      let points = 0;
      newTable.forEach((set, i) => {
        if (before.delete(setKey(set))) return;
        if (!set.every((id) => mine.has(id))) points = -Infinity;
        else points += checked[i].points;
      });
      if (before.size || points === -Infinity) return fail('첫 등록 전에는 판에 있는 묶음을 건드릴 수 없습니다. 내 손 타일만으로 묶음을 만드세요.');
      if (points < FIRST_MELD) return fail(`첫 등록은 ${FIRST_MELD}점 이상이어야 합니다. (지금 ${points}점)`);
    }
    return ok({ added, sets: checked.map((c) => c.order) });
  }

  // 짜는 중인 판을 알린다. 규칙에 맞는지는 보지 않는다 (아직 짜는 중이라서).
  // 다만 타일은 판에 있던 것과 내 손의 것만 쓸 수 있고, 판에 있던 타일은 모두 남아 있어야 한다.
  draftTurn(p, table) {
    if (this.phase !== 'play' || this.current !== p) return fail('지금은 내 차례가 아닙니다.');
    if (!Array.isArray(table) || table.length > 60) return fail('판 모양이 올바르지 않습니다.');
    const seen = new Set();
    for (const set of table) {
      if (!Array.isArray(set) || !set.length || set.length > 30) return fail('판 모양이 올바르지 않습니다.');
      for (const id of set) {
        if (!validId(id) || seen.has(id)) return fail('타일이 올바르지 않습니다.');
        seen.add(id);
      }
    }
    const old = new Set(this.tableIds());
    const mine = new Set(this.players[p].rack);
    for (const id of old) if (!seen.has(id)) return fail('판에 있던 타일은 가져갈 수 없습니다.');
    const added = [...seen].filter((id) => !old.has(id));
    if (!added.every((id) => mine.has(id))) return fail('내 손에 없는 타일입니다.');
    this.draft = added.length || JSON.stringify(table) !== JSON.stringify(this.table) ? { p, table: table.map((s) => [...s]), added } : null;
    return ok();
  }

  // 한 턴에 낼 것을 한꺼번에 낸다. newTable은 내고 난 뒤의 판 전체.
  playTurn(p, newTable) {
    const check = this.checkTurn(p, newTable);
    if (!check.ok) return check;
    const me = this.players[p];
    const added = new Set(check.added);
    me.rack = me.rack.filter((id) => !added.has(id));
    this.table = check.sets;
    this.draft = null;
    const first = !me.melded;
    me.melded = true;
    this.passes = 0;
    this.lastMove = { p, added: check.added, drew: false };
    this.say(`${this.name(p)}: 타일 ${check.added.length}개를 냈습니다.${first ? ' (첫 등록)' : ''}`);
    if (!me.rack.length) return this.finish(p, `🏆 ${this.name(p)} 승리! 손의 타일을 모두 냈습니다.`);
    this.next();
    return ok();
  }

  // 낼 것이 없으면 타일 1개를 뽑고 턴을 넘긴다. 더미가 비었으면 그냥 넘긴다.
  drawTile(p) {
    if (this.phase !== 'play' || this.current !== p) return fail('지금은 내 차례가 아닙니다.');
    this.lastMove = { p, added: [], drew: true };
    this.draft = null;
    if (this.pool.length) {
      this.players[p].rack.push(this.pool.pop());
      this.passes = 0;
      this.say(`${this.name(p)}: 타일 1개를 뽑았습니다.`);
    } else {
      this.passes++;
      this.say(`${this.name(p)}: 낼 것이 없어 넘겼습니다.`);
      if (this.passes >= this.n) {
        // 아무도 못 내면 끝. 손에 남은 점수가 가장 적은 사람이 이긴다.
        const scores = this.players.map((pl) => rackPoints(pl.rack));
        const best = Math.min(...scores);
        const w = scores.indexOf(best);
        return this.finish(w, `🏆 더 낼 수 없어 끝났습니다. 남은 점수가 가장 적은 ${iga(this.name(w))} 이겼습니다.`);
      }
    }
    this.next();
    return ok();
  }

  next() {
    this.current = (this.current + 1) % this.n;
    this.turnNo++;
  }
  finish(w, text) {
    this.phase = 'gameOver';
    this.winner = w;
    this.say(text);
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

  // 멀티플레이: 한 자리에서 보이는 판. 남의 손과 더미는 개수만 남긴다. 끝나면 모두 공개한다.
  viewFor(seat) {
    const data = JSON.parse(this.serialize());
    if (this.phase === 'gameOver') return data;
    data.players.forEach((pl, i) => {
      if (i !== seat) pl.rack = pl.rack.map(() => -1);
    });
    data.pool = data.pool.map(() => -1);
    return data;
  }

  // ----- 점검용
  invariants() {
    const errs = [];
    const all = [...this.pool, ...this.tableIds(), ...this.players.flatMap((pl) => pl.rack)];
    if (all.length !== TILE_COUNT) errs.push(`타일 수 ${all.length} != ${TILE_COUNT}`);
    if (new Set(all).size !== all.length) errs.push('같은 타일이 두 곳에 있음');
    if (!all.every(validId)) errs.push('잘못된 타일 번호');
    this.table.forEach((set, i) => { if (!checkSet(set).ok) errs.push(`판의 ${i + 1}번째 묶음이 규칙에 맞지 않음`); });
    return errs;
  }
}

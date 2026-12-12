// 난이도, 저장/이어하기, 통계가 실제로 동작하는지 확인한다.
import assert from 'node:assert/strict';
import { Game, mulberry32 } from '../public/js/game.js';
import { SeafarersGame } from '../public/js/seafarers.js';
import { aiStep } from '../public/js/ai.js';

const t = (name, fn) => { fn(); console.log('ok  ', name); };

function finish(g, limit = 40000) {
  let steps = 0;
  while (g.phase !== 'gameOver' && g.turnNo < 800) {
    assert.ok(aiStep(g), `AI 멈춤: phase=${g.phase}`);
    assert.ok(++steps < limit, '행동이 너무 많음');
  }
  assert.deepEqual(g.invariants(), []);
  return g;
}

function winRate(level, games) {
  let wins = 0;
  for (let s = 1; s <= games; s++) {
    const g = new Game({ numPlayers: 4, rng: mulberry32(s * 977 + 5), humans: [] });
    const seat = s % 4; // 자리 유불리를 없애려고 돌아가며 앉힌다
    g.players[seat].level = level;
    if (finish(g).winner === seat) wins++;
  }
  return wins / games;
}

t('난이도: 쉬움 < 보통(25%) < 어려움 순으로 승률이 갈린다', () => {
  const easy = winRate('easy', 160);
  const hard = winRate('hard', 160);
  console.log(`     쉬움 ${(easy * 100).toFixed(1)}% · 어려움 ${(hard * 100).toFixed(1)}% (보통 3명 상대, 기준 25%)`);
  assert.ok(easy < 0.22, `쉬움이 너무 강함: ${easy}`);
  assert.ok(hard > 0.28, `어려움이 보통보다 강하지 않음: ${hard}`);
});

for (const [Type, label] of [[Game, '오리지널'], [SeafarersGame, '항해사']]) {
  t(`${label}: 저장했다가 불러와도 같은 게임이 끝까지 진행된다`, () => {
    const g = new Type({ numPlayers: 4, rng: mulberry32(42), humans: [] });
    for (let i = 0; i < 400 && g.phase !== 'gameOver'; i++) aiStep(g);
    const json = g.serialize();
    assert.ok(!json.includes('"rng"'));

    const copy = new Type({ numPlayers: 4, rng: mulberry32(7), humans: [] }).restore(json);
    assert.equal(copy.turnNo, g.turnNo);
    assert.equal(copy.phase, g.phase);
    assert.deepEqual(copy.players, g.players);
    assert.deepEqual(copy.roads, g.roads);
    assert.deepEqual(copy.buildings, g.buildings);
    assert.deepEqual(copy.invariants(), []);
    assert.equal(finish(copy).phase, 'gameOver');
  });
}

t('통계: 주사위 횟수와 생산 타일이 기록된다', () => {
  const g = finish(new Game({ numPlayers: 3, rng: mulberry32(9), humans: [] }));
  const rolls = Object.values(g.stats.dice).reduce((a, b) => a + b, 0);
  assert.equal(rolls, g.rollCount);
  assert.ok(g.stats.gained.every((n) => n > 0));
  assert.ok(g.lastProduction && Array.isArray(g.lastProduction.hexes));
});

console.log('난이도·저장·통계 테스트 통과');

// 생산 연출용 기록: 어느 타일에서 누가 무엇을 받았는지
{
  const g = new Game({ numPlayers: 3, rng: mulberry32(5), humans: [] });
  let checked = 0;
  for (let i = 0; i < 4000 && g.phase !== 'gameOver' && checked < 20; i++) {
    const before = g.rollCount;
    const hands = g.players.map((p) => ({ ...p.res }));
    aiStep(g, g.waitingFor());
    if (g.rollCount === before || !g.dice || g.dice[0] + g.dice[1] === 7) continue;
    const lp = g.lastProduction;
    assert.ok(Array.isArray(lp.gains));
    for (const f of lp.gains) {
      assert.ok(lp.hexes.includes(f.hex));
      assert.equal(g.board.hexes[f.hex].res, f.res);
      assert.ok(g.players[f.player].res[f.res] > hands[f.player][f.res]);
    }
    if (lp.gains.length) checked++;
  }
  assert.ok(checked > 0);
  console.log('ok   생산 기록: 타일별로 받은 사람과 자원이 남는다');
}

// 가장 긴 도로: 개수가 아니라 끊기지 않고 이어진 길이로 센다
{
  const g = new Game({ numPlayers: 3, rng: mulberry32(21), humans: [] });
  const edges = Object.values(g.board.edges);
  const edgesAt = (v) => edges.filter((E) => E.a === v || E.b === v);
  // 한 번 지난 교차점을 다시 밟지 않는 n칸짜리 길을 찾는다
  const findPath = (n, banned) => {
    const walk = (v, seen, path) => {
      if (path.length === n) return path;
      for (const E of edgesAt(v)) {
        const next = E.a === v ? E.b : E.a;
        if (seen.has(next) || banned.has(next)) continue;
        const found = walk(next, new Set([...seen, next]), [...path, E]);
        if (found) return found;
      }
      return null;
    };
    for (const v of Object.keys(g.board.vertices)) {
      if (banned.has(v)) continue;
      const found = walk(v, new Set([v]), []);
      if (found) return found;
    }
    return null;
  };
  const touched = (list) => new Set(list.flatMap((E) => [E.a, E.b]));

  // 서로 떨어진 도로 5개: 길이는 1, 카드는 없다
  const apart = [];
  for (const E of edges) {
    if (apart.length === 5) break;
    const used = touched(apart);
    if (!used.has(E.a) && !used.has(E.b)) apart.push(E);
  }
  assert.equal(apart.length, 5);
  apart.forEach((E) => (g.roads[E.id] = 0));
  g.updateLongest();
  assert.equal(g.players[0].longestRoad, 1);
  assert.equal(g.longestHolder, -1, '떨어진 도로 5개로는 카드를 받지 못한다');

  // 이어진 도로 4개: 아직 카드는 없다
  apart.forEach((E) => delete g.roads[E.id]);
  const five = findPath(5, new Set());
  assert.ok(five);
  five.slice(0, 4).forEach((E) => (g.roads[E.id] = 0));
  g.updateLongest();
  assert.equal(g.players[0].longestRoad, 4);
  assert.equal(g.longestHolder, -1);

  // 이어진 도로 5개: 카드를 받는다
  g.roads[five[4].id] = 0;
  g.updateLongest();
  assert.equal(g.players[0].longestRoad, 5);
  assert.equal(g.longestHolder, 0);

  // 다른 사람이 이어진 도로 5개: 동점이라 카드는 그대로
  const six = findPath(6, touched(five));
  assert.ok(six);
  six.slice(0, 5).forEach((E) => (g.roads[E.id] = 1));
  g.updateLongest();
  assert.equal(g.players[1].longestRoad, 5);
  assert.equal(g.longestHolder, 0, '동점이면 먼저 가진 사람이 지킨다');

  // 다른 사람이 이어진 도로 6개: 카드가 넘어간다
  g.roads[six[5].id] = 1;
  g.updateLongest();
  assert.equal(g.players[1].longestRoad, 6);
  assert.equal(g.longestHolder, 1);

  // 길 중간에 상대 마을이 서면 길이 끊긴다
  const mid = six[2].a === six[3].a || six[2].a === six[3].b ? six[2].a : six[2].b;
  g.buildings[mid] = { owner: 2, type: 'settlement' };
  g.updateLongest();
  assert.equal(g.players[1].longestRoad, 3);
  assert.equal(g.longestHolder, 0, '끊기면 5칸인 사람에게 카드가 돌아간다');
  console.log('ok   가장 긴 도로: 이어진 길이로 세고, 6칸이 5칸을 넘으면 넘어간다');
}

// 항해사: 금광에서 받은 자원도 어느 타일에서 왔는지 남는다
{
  const g = new SeafarersGame({ numPlayers: 3, rng: mulberry32(4), humans: [] });
  while (g.phase.startsWith('setup')) aiStep(g);
  const p = g.current;
  const gold = g.board.hexes.find((h) => h.terrain === 'gold' && h.id !== g.robber);
  const v = gold.vertices.find((x) => !g.buildings[x]);
  g.buildings[v] = { owner: p, type: 'city' };
  const num = gold.num;
  assert.ok(g.roll(p, num <= 7 ? [1, num - 1] : [6, num - 6]).ok);
  const fromGold = g.lastProduction.gains.filter((f) => f.hex === gold.id && f.player === p);
  assert.equal(fromGold.reduce((n, f) => n + f.n, 0), 2, '도시는 금광에서 2장을 받는다');
  assert.ok(g.lastProduction.hexes.includes(gold.id));
  console.log('ok   금광 기록: 금광에서 받은 자원에 타일이 남는다');
}

// 교환 기록: 은행 교환과 플레이어 교환이 순서 번호와 함께 남는다 (화면 연출용)
{
  const g = new Game({ numPlayers: 3, rng: mulberry32(2), humans: [] });
  while (g.phase.startsWith('setup')) aiStep(g);
  const p = g.current;
  const q = (p + 1) % 3;
  g.phase = 'main';
  for (const pl of g.players) for (const r of Object.keys(pl.res)) { g.bank[r] += pl.res[r]; pl.res[r] = 0; }
  g.players[p].res.brick = 5; g.bank.brick -= 5;
  g.players[q].res.ore = 1; g.bank.ore -= 1;
  const ratio = g.tradeRatio(p, 'brick');
  assert.ok(g.bankTrade(p, 'brick', 'wool').ok);
  assert.deepEqual(g.trades.at(-1), { seq: 1, kind: 'bank', p, give: { brick: ratio }, get: { wool: 1 } });
  assert.ok(g.playerTrade(p, q, { brick: 1 }, { ore: 1 }).ok);
  assert.deepEqual(g.trades.at(-1), { seq: 2, kind: 'player', p, q, give: { brick: 1 }, get: { ore: 1 } });
  assert.equal(g.tradeSeq, 2);
  assert.equal(g.bankTrade(p, 'grain', 'wool').ok, false);
  assert.equal(g.tradeSeq, 2, '실패한 교환은 적지 않는다');
  const copy = new Game({ numPlayers: 3, rng: mulberry32(9), humans: [] }).restore(g.serialize());
  assert.equal(copy.trades.length, 2);
  for (let i = 0; i < 9; i++) g.noteTrade({ kind: 'bank', p, give: {}, get: {} });
  assert.equal(g.trades.length, 6, '최근 6개만 남긴다');
  assert.deepEqual(g.invariants(), []);
  console.log('ok   교환 기록: 은행·플레이어 교환이 순서 번호와 함께 남는다');
}

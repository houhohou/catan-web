// 숫자 타일 게임 테스트: 묶음 규칙, 턴 규칙, AI 끼리 끝까지 두기
import assert from 'node:assert/strict';
import { TilesGame, checkSet, mulberry32, rackPoints, TILE_COUNT, JOKERS } from '../public/js/tiles/engine.js';
import { tilesAiStep, planTurn } from '../public/js/tiles/ai.js';

const t = (name, fn) => { fn(); console.log(`ok   ${name}`); };
// 색(0 빨강, 1 파랑, 2 주황, 3 검정)과 숫자로 타일 번호를 만든다. copy는 같은 타일 두 개 중 몇 번째인지.
const T = (color, num, copy = 0) => color * 26 + copy * 13 + (num - 1);
const J = JOKERS[0];
const J2 = JOKERS[1];
// 손과 판을 원하는 대로 차려 놓은 게임 (나머지 타일은 더미로)
function setup({ rack = [], table = [], melded = false, n = 2 } = {}) {
  const g = new TilesGame({ numPlayers: n, rng: mulberry32(1), humans: [] });
  const used = new Set([...rack, ...table.flat()]);
  const rest = Array.from({ length: TILE_COUNT }, (_, i) => i).filter((i) => !used.has(i));
  g.current = 0;
  g.players.forEach((pl, i) => { pl.rack = i === 0 ? [...rack] : rest.splice(0, 14); pl.melded = i === 0 ? melded : true; });
  g.table = table.map((s) => [...s]);
  g.pool = rest;
  assert.deepEqual(g.invariants(), []);
  return g;
}

t('타일 106개: 숫자 1~13 × 4색 × 2개 + 조커 2개, 처음에 14개씩', () => {
  const g = new TilesGame({ numPlayers: 4, rng: mulberry32(3), humans: [] });
  assert.equal(TILE_COUNT, 106);
  assert.ok(g.players.every((p) => p.rack.length === 14));
  assert.equal(g.pool.length, 106 - 56);
  assert.deepEqual(g.invariants(), []);
  assert.throws(() => new TilesGame({ numPlayers: 5 }));
});

t('모둠: 같은 숫자, 서로 다른 색 3~4개', () => {
  assert.equal(checkSet([T(0, 7), T(1, 7), T(2, 7)]).kind, 'group');
  assert.equal(checkSet([T(0, 7), T(1, 7), T(2, 7), T(3, 7)]).points, 28);
  assert.equal(checkSet([T(0, 7), T(0, 7, 1), T(2, 7)]).ok, false, '같은 색 두 개는 안 된다');
  assert.equal(checkSet([T(0, 7), T(1, 7)]).ok, false, '2개는 안 된다');
  assert.equal(checkSet([T(0, 7), T(1, 7), T(2, 8)]).ok, false);
});

t('이음: 같은 색, 이어지는 숫자 3개 이상. 13 다음에 1은 안 된다', () => {
  const run = checkSet([T(1, 5), T(1, 3), T(1, 4)]);
  assert.equal(run.kind, 'run');
  assert.equal(run.points, 12);
  assert.deepEqual(run.order, [T(1, 3), T(1, 4), T(1, 5)], '숫자 순서로 정리된다');
  assert.equal(checkSet([T(1, 12), T(1, 13), T(1, 1)]).ok, false);
  assert.equal(checkSet([T(1, 3), T(1, 4), T(2, 5)]).ok, false, '색이 섞이면 안 된다');
  assert.equal(checkSet([T(1, 3), T(1, 4), T(1, 6)]).ok, false, '빈 숫자가 있으면 안 된다');
  assert.equal(checkSet(Array.from({ length: 13 }, (_, i) => T(3, i + 1))).points, 91);
});

t('조커는 빈자리를 채우고, 대신한 숫자만큼 점수가 된다', () => {
  assert.equal(checkSet([T(1, 3), J, T(1, 5)]).points, 12, '3-조커-5 는 3+4+5');
  assert.deepEqual(checkSet([T(1, 3), J, T(1, 5)]).order, [T(1, 3), J, T(1, 5)]);
  assert.equal(checkSet([T(0, 12), T(0, 13), J]).points, 36, '12-13 뒤에는 못 붙으니 11 자리로 간다');
  assert.equal(checkSet([T(0, 9), T(1, 9), J]).points, 27);
  assert.equal(checkSet([T(0, 9), J, J2]).ok, true);
  assert.equal(checkSet([J, J2, J]).ok, false);
  assert.equal(checkSet([T(1, 3), J, T(1, 7)]).ok, false, '빈자리가 조커보다 많으면 안 된다');
});

t('첫 등록: 내 손 타일만으로 30점 이상이어야 한다', () => {
  const low = [T(0, 1), T(0, 2), T(0, 3)]; // 6점
  const high = [T(1, 10), T(2, 10), T(3, 10)]; // 30점
  const g = setup({ rack: [...low, ...high, T(0, 9)], table: [[T(3, 4), T(3, 5), T(3, 6)]] });
  assert.equal(g.playTurn(0, [...g.table, low]).ok, false, '6점으로는 안 된다');
  assert.match(g.playTurn(0, [...g.table, low]).error, /30점/);
  assert.equal(g.playTurn(0, [[T(3, 4), T(3, 5), T(3, 6), T(0, 9)], high]).ok, false, '맞지 않는 묶음');
  assert.ok(g.playTurn(0, [...g.table, high]).ok);
  assert.equal(g.players[0].melded, true);
  assert.equal(g.players[0].rack.length, 4);
  assert.equal(g.current, 1);
  assert.deepEqual(g.invariants(), []);
});

t('첫 등록 전에는 판의 묶음에 붙이거나 판을 다시 짤 수 없다', () => {
  const g = setup({ rack: [T(3, 7), T(1, 10), T(2, 10), T(3, 10)], table: [[T(3, 4), T(3, 5), T(3, 6)]] });
  const r = g.playTurn(0, [[T(3, 4), T(3, 5), T(3, 6), T(3, 7)], [T(1, 10), T(2, 10), T(3, 10)]]);
  assert.equal(r.ok, false);
  assert.match(r.error, /첫 등록/);
});

t('등록한 뒤: 판에 붙이고, 판을 다시 짤 수 있다. 판의 타일은 모두 판에 남아야 한다', () => {
  const run = [T(0, 3), T(0, 4), T(0, 5), T(0, 6), T(0, 7)];
  const g = setup({ rack: [T(0, 5, 1), T(2, 2)], table: [run], melded: true, n: 3 });
  assert.equal(g.playTurn(0, [[T(0, 3), T(0, 4)], [T(0, 5), T(0, 6), T(0, 7), T(0, 5, 1)]]).ok, false, '맞지 않는 묶음');
  assert.equal(g.playTurn(0, [[T(0, 3), T(0, 4), T(0, 5)], [T(0, 5, 1), T(0, 6)]]).ok, false, '판의 타일(7)이 사라지면 안 된다');
  assert.equal(g.playTurn(0, [run]).ok, false, '아무것도 안 내면 안 된다');
  assert.equal(g.playTurn(0, [run, [T(0, 5, 1), T(1, 5), T(2, 5)]]).ok, false, '내 손에 없는 타일');
  assert.equal(g.playTurn(1, [[T(0, 3), T(0, 4), T(0, 5)], [T(0, 5, 1), T(0, 6), T(0, 7)]]).ok, false, '남의 차례');
  assert.ok(g.playTurn(0, [[T(0, 3), T(0, 4), T(0, 5)], [T(0, 5, 1), T(0, 6), T(0, 7)]]).ok);
  assert.equal(g.table.length, 2);
  assert.deepEqual(g.invariants(), []);
});

t('같은 타일을 두 번 쓰거나 없는 번호를 보내면 거절한다', () => {
  const g = setup({ rack: [T(1, 10), T(2, 10), T(3, 10)], melded: true });
  const before = g.serialize();
  for (const bad of [[[T(1, 10), T(2, 10), T(3, 10), T(1, 10)]], [[T(1, 10), T(2, 10), 999]], [[T(1, 10), T(2, 10), -1]], [[T(1, 10), T(2, 10), 1.5]], 'x', null, [[]], [null], [Array(20).fill(1)]]) {
    assert.equal(g.playTurn(0, bad).ok, false);
  }
  assert.equal(g.serialize(), before);
});

t('손을 다 내면 이긴다', () => {
  const g = setup({ rack: [T(1, 10), T(2, 10), T(3, 10)] });
  assert.ok(g.playTurn(0, [[T(1, 10), T(2, 10), T(3, 10)]]).ok);
  assert.equal(g.phase, 'gameOver');
  assert.equal(g.winner, 0);
  assert.equal(g.drawTile(1).ok, false);
});

t('뽑기: 타일 1개를 받고 턴이 넘어간다. 더미가 비고 모두 넘기면 남은 점수가 적은 사람이 이긴다', () => {
  const g = setup({ rack: [T(0, 1), T(1, 2)] });
  const had = g.pool.length;
  assert.ok(g.drawTile(0).ok);
  assert.equal(g.players[0].rack.length, 3);
  assert.equal(g.pool.length, had - 1);
  assert.equal(g.current, 1);
  g.pool = [];
  g.players[0].rack = [T(0, 1), J];
  g.players[1].rack = [T(0, 13), T(1, 13), T(2, 12)];
  assert.equal(rackPoints(g.players[0].rack), 31, '조커는 30점');
  assert.ok(g.drawTile(1).ok);
  assert.equal(g.phase, 'play');
  assert.ok(g.drawTile(0).ok);
  assert.equal(g.phase, 'gameOver');
  assert.equal(g.winner, 0);
});

t('가려진 정보: 남의 손과 더미는 개수만 보인다', () => {
  const g = new TilesGame({ numPlayers: 3, rng: mulberry32(8), humans: [] });
  const v = g.viewFor(1);
  assert.deepEqual(v.players[1].rack, g.players[1].rack);
  assert.ok(v.players[0].rack.every((x) => x === -1) && v.players[0].rack.length === 14);
  assert.ok(v.pool.every((x) => x === -1) && v.pool.length === g.pool.length);
  g.phase = 'gameOver';
  assert.deepEqual(g.viewFor(1).players[0].rack, g.players[0].rack);
});

t('AI: 갈라 끼우기와 빌려 오기를 한다 (보통), 쉬움은 하지 않는다', () => {
  const run = [T(0, 3), T(0, 4), T(0, 5), T(0, 6), T(0, 7)];
  const g = setup({ rack: [T(0, 5, 1), T(3, 1)], table: [run], melded: true });
  g.players[0].level = 'normal';
  const plan = planTurn(g, 0);
  assert.ok(plan && plan.length === 2, '3-4-5 와 5-6-7 로 가른다');
  g.players[0].level = 'easy';
  assert.equal(planTurn(g, 0), null);
  const g2 = setup({ rack: [T(1, 9), T(2, 9), T(3, 1)], table: [[T(0, 6), T(0, 7), T(0, 8), T(0, 9)]], melded: true });
  g2.players[0].level = 'normal';
  const plan2 = planTurn(g2, 0);
  assert.ok(plan2 && plan2.some((s) => s.length === 3 && s.includes(T(0, 9)) && s.includes(T(1, 9))), '판의 9를 빌려 9 모둠을 만든다');
  assert.ok(g2.playTurn(0, plan2).ok);
});

t('저장했다가 불러와도 이어진다', () => {
  const a = new TilesGame({ numPlayers: 3, rng: mulberry32(5), humans: [] });
  for (let i = 0; i < 40; i++) tilesAiStep(a);
  const b = new TilesGame({ numPlayers: 3, rng: mulberry32(9), humans: [] }).restore(a.serialize());
  assert.equal(b.serialize(), a.serialize());
  for (let i = 0; i < 3000 && b.phase !== 'gameOver'; i++) tilesAiStep(b);
  assert.equal(b.phase, 'gameOver');
});

for (const level of ['easy', 'normal']) {
  for (const n of [2, 3, 4]) {
    const GAMES = 60;
    let done = 0;
    let turns = 0;
    let emptied = 0;
    const wins = Array(n).fill(0);
    for (let seed = 1; seed <= GAMES; seed++) {
      const g = new TilesGame({ numPlayers: n, rng: mulberry32(seed * 977 + n), humans: [], aiLevel: level });
      let steps = 0;
      while (g.phase !== 'gameOver' && steps++ < 5000) {
        assert.ok(tilesAiStep(g));
        const errs = g.invariants();
        assert.deepEqual(errs, [], `seed ${seed}: ${errs.join(', ')}`);
      }
      if (g.phase === 'gameOver') {
        done++;
        turns += g.turnNo / n;
        wins[g.winner]++;
        if (!g.players[g.winner].rack.length) emptied++;
      }
    }
    assert.equal(done, GAMES);
    console.log(`숫자 타일 ${level} ${n}인: ${done}/${GAMES}판 종료, 평균 ${(turns / done).toFixed(1)}바퀴, 손을 다 내고 끝난 판 ${emptied}, 승수 ${wins.join('/')}`);
  }
}
// 보통이 쉬움보다 잘한다 (보통 1명 대 쉬움 1명)
{
  let normalWins = 0;
  const GAMES = 200;
  for (let seed = 1; seed <= GAMES; seed++) {
    const g = new TilesGame({ numPlayers: 2, rng: mulberry32(seed * 31), humans: [] });
    const strong = seed % 2;
    g.players[strong].level = 'normal';
    g.players[1 - strong].level = 'easy';
    for (let i = 0; i < 5000 && g.phase !== 'gameOver'; i++) tilesAiStep(g);
    if (g.winner === strong) normalWins++;
  }
  console.log(`     보통 대 쉬움: 보통이 ${GAMES}판 중 ${normalWins}판 승 (${((100 * normalWins) / GAMES).toFixed(0)}%)`);
  assert.ok(normalWins > GAMES * 0.5);
}
console.log('숫자 타일 게임 테스트 통과');

// 짜는 중인 판(초안): 다른 사람이 볼 수 있고, 내면 사라진다
{
  const set = [T(1, 10), T(2, 10), T(3, 10)];
  const g = setup({ rack: [...set, T(0, 1)], table: [[T(3, 4), T(3, 5), T(3, 6)]] });
  assert.equal(g.draftTurn(1, [...g.table]).ok, false, '남의 차례에는 못 한다');
  assert.equal(g.draftTurn(0, [set]).ok, false, '판에 있던 타일이 빠지면 안 된다');
  assert.equal(g.draftTurn(0, [...g.table, [T(1, 10), T(0, 13)]]).ok, false, '내 손에 없는 타일');
  assert.ok(g.draftTurn(0, [...g.table, [T(1, 10), T(2, 10)]]).ok, '아직 안 맞는 묶음도 짜는 중에는 된다');
  assert.deepEqual(g.draft.added.sort(), [T(1, 10), T(2, 10)].sort());
  assert.deepEqual(g.viewFor(1).draft.table.at(-1), [T(1, 10), T(2, 10)]);
  assert.equal(g.players[0].rack.length, 4, '초안은 손을 바꾸지 않는다');
  assert.ok(g.draftTurn(0, [...g.table]).ok);
  assert.equal(g.draft, null, '처음으로 돌리면 초안이 없어진다');
  g.draftTurn(0, [...g.table, set]);
  assert.ok(g.playTurn(0, [...g.table, set]).ok);
  assert.equal(g.draft, null);
  assert.deepEqual(g.invariants(), []);
  console.log('ok   초안: 짜는 중인 판을 남이 볼 수 있고, 내거나 뽑으면 사라진다');
}

// 이음에 같은 숫자를 넣으면 둘로 갈라진다
{
  const { trySplit } = await import('../public/js/tiles/engine.js');
  const run = [T(0, 7), T(0, 8), T(0, 9), T(0, 10), T(0, 11)];
  const parts = trySplit([...run, T(0, 9, 1)]);
  assert.deepEqual(parts.map((p) => p.map((id) => (id % 13) + 1)), [[7, 8, 9], [9, 10, 11]]);
  assert.equal(new Set(parts.flat()).size, 6, '타일 6개가 그대로 다 있다');
  const two = trySplit([...run, T(0, 9, 1), T(0, 10, 1)]);
  assert.deepEqual(two.map((p) => p.map((id) => (id % 13) + 1)), [[7, 8, 9, 10], [9, 10, 11]]);
  assert.equal(trySplit([...run, T(0, 7, 1)]), null, '끝 숫자를 넣으면 가를 수 없다 (한쪽이 3개가 안 된다)');
  assert.equal(trySplit([...run, T(1, 9)]), null, '다른 색은 안 된다');
  assert.equal(trySplit([T(0, 7), T(0, 8), T(0, 9), T(0, 8, 1)]), null);
  console.log('ok   가르기: 7-8-9-10-11 에 9를 넣으면 7-8-9 와 9-10-11');
}

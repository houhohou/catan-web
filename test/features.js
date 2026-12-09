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

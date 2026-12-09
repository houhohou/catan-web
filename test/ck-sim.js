// 도시와 기사: AI끼리 끝까지 두게 하고, 매 행동마다 판이 깨지지 않았는지 본다.
import assert from 'node:assert/strict';
import { mulberry32 } from '../public/js/game.js';
import { CitiesKnightsGame } from '../public/js/cities-knights.js';
import { aiStep } from '../public/js/ai.js';

for (const n of [3, 4]) {
  const GAMES = 30;
  let done = 0;
  let rounds = 0;
  let attacks = 0;
  let metros = 0;
  const wins = Array(n).fill(0);
  const vps = [];
  for (let seed = 1; seed <= GAMES; seed++) {
    const g = new CitiesKnightsGame({ numPlayers: n, rng: mulberry32(seed * 131 + n), humans: [] });
    let steps = 0;
    while (g.phase !== 'gameOver' && steps < 40000) {
      const before = `${g.phase}/${g.waitingFor()}`;
      assert.ok(aiStep(g), `AI가 멈췄습니다: ${before} (seed ${seed})`);
      const errs = g.invariants();
      assert.deepEqual(errs, [], `seed ${seed}, ${before} 뒤: ${errs.join(', ')}`);
      steps++;
    }
    if (g.phase === 'gameOver') {
      done++;
      wins[g.winner]++;
      vps.push(g.totalVP(g.winner));
      rounds += g.turnNo / n;
      attacks += g.attacks;
      metros += Object.values(g.metro).filter(Boolean).length;
    }
  }
  console.log(`도시와 기사 ${n}인: ${done}/${GAMES}판 종료, 평균 ${(rounds / done).toFixed(1)}라운드, 승수 ${wins.join('/')}, 승자 승점 ${Math.min(...vps)}~${Math.max(...vps)}, 판당 습격 ${(attacks / done).toFixed(1)}회 · 대도시 ${(metros / done).toFixed(1)}개`);
  assert.equal(done, GAMES);
}
console.log('도시와 기사 AI 시뮬레이션 OK');

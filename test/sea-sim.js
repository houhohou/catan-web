import { mulberry32 } from '../public/js/game.js';
import { SeafarersGame } from '../public/js/seafarers.js';
import { aiStep } from '../public/js/ai.js';

const GAMES = Number(process.env.SEA_GAMES || 20);
let failed = 0;
for (const n of [3, 4]) {
  let rounds = 0;
  const wins = Array(n).fill(0);
  for (let seed = 1; seed <= GAMES; seed++) {
    const g = new SeafarersGame({ numPlayers: n, rng: mulberry32(seed * 3571 + n), humans: [] });
    let steps = 0;
    while (g.phase !== 'gameOver' && g.turnNo <= 700) {
      if (!aiStep(g)) throw new Error(`AI 멈춤: ${n}인 seed=${seed}, phase=${g.phase}`);
      if (++steps > 30000) throw new Error(`행동 과다: ${n}인 seed=${seed}`);
      const errors = g.invariants();
      if (errors.length) throw new Error(`불변식 위반: ${errors.join(', ')}`);
    }
    if (g.phase !== 'gameOver') {
      failed++;
      console.log(`[실패] ${n}인 seed=${seed}: 700턴 안에 종료 안 됨`);
      continue;
    }
    rounds += Math.ceil(g.turnNo / n);
    wins[g.winner]++;
  }
  console.log(`바다 ${n}인: ${GAMES - failed}/${GAMES}판 종료, 평균 ${(rounds / Math.max(1, GAMES - failed)).toFixed(1)}라운드, 승수 ${wins.join('/')}`);
}
if (failed) process.exit(1);
console.log('바다 확장 AI 시뮬레이션 OK');

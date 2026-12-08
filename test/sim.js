// AI끼리 끝까지 두어 규칙 엔진이 멈추거나 깨지지 않는지 확인한다.
import { Game, mulberry32 } from '../public/js/game.js';
import { aiStep } from '../public/js/ai.js';

function play(n, seed) {
  const g = new Game({ numPlayers: n, rng: mulberry32(seed), humans: [] });
  let steps = 0;
  while (g.phase !== 'gameOver') {
    if (!aiStep(g)) throw new Error(`AI가 멈췄습니다: seed=${seed} phase=${g.phase} cur=${g.current}`);
    steps++;
    if (steps % 10 === 0 || steps < 200) {
      const errs = g.invariants();
      if (errs.length) throw new Error(`불변식 위반 seed=${seed}: ${errs.join(', ')}`);
    }
    if (g.turnNo > 600) return { g, stalled: true };
  }
  const errs = g.invariants();
  if (errs.length) throw new Error(`불변식 위반 seed=${seed}: ${errs.join(', ')}`);
  return { g, stalled: false };
}

const GAMES = Number(process.env.GAMES || 40);
let bad = 0;
for (const n of [3, 4]) {
  let turns = 0;
  let done = 0;
  const wins = Array(n).fill(0);
  const vps = [];
  for (let s = 1; s <= GAMES; s++) {
    const { g, stalled } = play(n, s * 7919 + n);
    if (stalled) {
      bad++;
      console.log(`  [${n}인] seed ${s}: 600턴 안에 안 끝남`);
      continue;
    }
    done++;
    turns += Math.ceil(g.turnNo / n);
    wins[g.winner]++;
    vps.push(g.totalVP(g.winner));
  }
  console.log(`${n}인: ${done}/${GAMES}판 종료, 평균 ${(turns / Math.max(done, 1)).toFixed(1)}라운드, 승수 ${wins.join('/')}, 승자 승점 ${Math.min(...vps)}~${Math.max(...vps)}`);
}
if (bad) {
  console.error(`실패: ${bad}판`);
  process.exit(1);
}
console.log('OK');

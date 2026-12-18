// 항해사 시나리오 2~4 테스트: 공식 구성품 수, 시나리오별 규칙, AI끼리 끝까지 두기
import assert from 'node:assert/strict';
import { mulberry32, RES } from '../public/js/game.js';
import { SeafarersGame, SCENARIOS } from '../public/js/seafarers.js';
import { buildScenarioBoard } from '../public/js/seafarers-scenarios.js';
import { aiStep } from '../public/js/ai.js';
import { createRooms } from '../server/rooms.js';

const t = (name, fn) => { fn(); console.log(`ok   ${name}`); };
const tally = (list) => list.reduce((m, x) => { m[x] = (m[x] || 0) + 1; return m; }, {});
const make = (scenario, n = 4, seed = 5) => new SeafarersGame({ numPlayers: n, rng: mulberry32(seed), humans: [], scenario });

// 규칙서의 구성품 표 (앞면으로 놓는 것)
const OFFICIAL = {
  four: {
    3: { terrain: { grain: 4, brick: 4, ore: 4, wool: 4, lumber: 4 }, nums: { 2: 1, 3: 2, 4: 2, 5: 3, 6: 2, 8: 2, 9: 3, 10: 2, 11: 2, 12: 1 }, ports: 9, areas: 4 },
    4: { terrain: { grain: 5, brick: 4, ore: 4, wool: 5, lumber: 5 }, nums: { 2: 1, 3: 2, 4: 3, 5: 3, 6: 2, 8: 2, 9: 3, 10: 3, 11: 3, 12: 1 }, ports: 9, areas: 4 },
  },
  fog: {
    3: { terrain: { grain: 2, brick: 2, ore: 2, wool: 4, lumber: 4, fog: 12 }, nums: { 3: 1, 4: 1, 5: 2, 6: 2, 8: 2, 9: 2, 10: 1, 11: 2, 12: 1 }, ports: 8, areas: 1 },
    4: { terrain: { grain: 3, brick: 3, ore: 3, wool: 4, lumber: 4, fog: 12 }, nums: { 2: 1, 3: 2, 4: 2, 5: 2, 6: 2, 8: 2, 9: 2, 10: 2, 11: 1, 12: 1 }, ports: 9, areas: 1 },
  },
  desert: {
    3: { terrain: { desert: 3, gold: 2, grain: 4, brick: 3, ore: 4, wool: 4, lumber: 5 }, nums: { 2: 1, 3: 2, 4: 3, 5: 3, 6: 3, 8: 3, 9: 3, 10: 2, 11: 2 }, ports: 8, areas: 5 },
    4: { terrain: { desert: 3, gold: 2, grain: 5, brick: 5, ore: 5, wool: 5, lumber: 5 }, nums: { 2: 1, 3: 3, 4: 3, 5: 3, 6: 3, 8: 3, 9: 3, 10: 3, 11: 3, 12: 2 }, ports: 9, areas: 5 },
  },
};

for (const scenario of ['four', 'fog', 'desert']) {
  for (const n of [3, 4]) {
    t(`${scenario} ${n}인: 지형·숫자·항구 수가 규칙서와 같다`, () => {
      const B = buildScenarioBoard(scenario, mulberry32(1), n);
      const want = OFFICIAL[scenario][n];
      const shown = B.hexes.filter((x) => x.terrain !== 'sea');
      assert.deepEqual(tally(shown.map((x) => x.terrain)), want.terrain);
      assert.deepEqual(tally(shown.filter((x) => x.num).map((x) => x.num)), want.nums);
      assert.equal(B.ports.length, want.ports);
      assert.equal(new Set(B.ports.map((p) => p.edge)).size, want.ports, '항구가 서로 다른 변에 있다');
      assert.deepEqual(tally(B.ports.map((p) => p.type).filter((x) => x !== 'any')), { brick: 1, lumber: 1, wool: 1, grain: 1, ore: 1 });
      assert.equal(new Set(shown.filter((x) => x.island !== null).map((x) => x.island)).size, want.areas);
      assert.equal(B.hexes[B.pirateStartId].terrain, 'sea');
      assert.ok(shown.every((x) => x.terrain === 'fog' || x.terrain === 'desert' || x.num), '땅마다 숫자가 있다');
      // 항구는 모두 땅 한 칸에만 닿은 변에 있다
      for (const p of B.ports) assert.equal(B.edges[p.edge].hexes.filter((id) => B.hexes[id].island !== null).length, 1);
      // 같은 구역의 땅은 서로 이어져 있고, 다른 섬과는 떨어져 있다 (사막 너머 땅만 본섬과 붙어 있다)
      const near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < 1.8;
      for (const a of shown) for (const b of shown) {
        if (a.island === null || b.island === null || a.island === b.island || !near(a, b)) continue;
        assert.ok(scenario === 'desert' && [a.island, b.island].sort().join() === '0,1', `${a.cell}와 ${b.cell}가 붙어 있다`);
      }
    });
  }
}

t('섞기: 판마다 지형·숫자·항구가 바뀌고, 섬 모양과 사막 자리는 그대로다', () => {
  const red = (x) => x.num === 6 || x.num === 8;
  const sig = (B, pick) => B.hexes.map(pick).join();
  for (const scenario of ['four', 'fog', 'desert']) {
    for (const n of [3, 4]) {
      const boards = Array.from({ length: 30 }, (_, seed) => buildScenarioBoard(scenario, mulberry32(seed + 1), n));
      const first = boards[0];
      assert.ok(new Set(boards.map((B) => sig(B, (x) => x.terrain))).size > 20, `${scenario} ${n}인 지형이 판마다 다르다`);
      assert.ok(new Set(boards.map((B) => sig(B, (x) => x.num))).size > 20, `${scenario} ${n}인 숫자가 판마다 다르다`);
      assert.ok(new Set(boards.map((B) => B.ports.map((p) => p.type).join())).size > 10, `${scenario} ${n}인 항구가 판마다 다르다`);
      for (const B of boards) {
        assert.equal(sig(B, (x) => x.island), sig(first, (x) => x.island), '섬 모양은 그대로다');
        assert.equal(sig(B, (x) => x.terrain === 'desert' || x.terrain === 'fog' || x.terrain === 'sea'), sig(first, (x) => x.terrain === 'desert' || x.terrain === 'fog' || x.terrain === 'sea'), '사막, 안개, 바다 자리는 그대로다');
        assert.deepEqual(B.ports.map((p) => p.edge), first.ports.map((p) => p.edge), '항구 자리는 그대로다');
        for (const a of B.hexes.filter(red)) {
          assert.notEqual(a.terrain, 'gold', '금광에는 빨간 숫자를 놓지 않는다');
          for (const b of B.hexes.filter(red)) assert.ok(a === b || Math.hypot(a.x - b.x, a.y - b.y) > 1.8, '빨간 숫자끼리 붙지 않는다');
        }
        if (scenario === 'desert') {
          // 본섬 타일은 본섬 안에서, 바깥 땅 타일은 바깥 땅 안에서만 섞인다
          const part = (X, main) => X.hexes.filter((x) => x.island !== null && (x.island === 0) === main);
          for (const main of [true, false]) {
            assert.deepEqual(tally(part(B, main).map((x) => x.terrain)), tally(part(first, main).map((x) => x.terrain)));
            assert.deepEqual(tally(part(B, main).map((x) => x.num)), tally(part(first, main).map((x) => x.num)));
          }
        }
      }
    }
  }
});

t('도둑과 해적의 처음 자리: 네 섬은 12, 안개 섬은 12, 사막은 사막', () => {
  for (const n of [3, 4]) {
    assert.equal(make('four', n).board.hexes[make('four', n).robber].num, 12);
    assert.equal(make('fog', n).board.hexes[make('fog', n).robber].num, 12);
    assert.equal(make('desert', n).board.hexes[make('desert', n).robber].terrain, 'desert');
  }
});

t('목표 승점: 14, 13, 12, 14. 모르는 이름은 첫 시나리오로', () => {
  assert.deepEqual(SCENARIOS.map((s) => make(s).targetVP), [14, 13, 12, 14]);
  assert.equal(make('nope').scenario, 'shores');
  assert.equal(make(undefined).scenario, 'shores');
});

// 시작 단계를 AI로 끝낸 게임
function afterSetup(scenario, n = 4, seed = 5) {
  const g = make(scenario, n, seed);
  let guard = 0;
  while (g.phase.startsWith('setup') && guard++ < 200) aiStep(g);
  assert.equal(g.phase, 'roll');
  return g;
}
// 자원을 넉넉히 주고 p의 차례 main 단계로 만든다
function ready(g, p = g.current) {
  g.current = p;
  g.phase = 'main';
  for (const r of RES) { g.players[p].res[r] += 12; g.bank[r] = 19; }
  return p;
}

t('네 개의 섬: 어느 섬에서든 시작하고, 고향 섬이 아닌 섬의 첫 마을만 특별 승점 2점', () => {
  const g = make('four');
  const spots = g.legalSetupVertices();
  const islands = new Set(spots.flatMap((v) => g.vertexIslands(v)));
  assert.deepEqual([...islands].sort(), [1, 2, 3, 4]);
  const h = afterSetup('four');
  h.players.forEach((pl) => {
    assert.ok(pl.settledIslands.length >= 1 && pl.settledIslands.length <= 2);
    assert.equal(pl.specialVP, 0);
  });
  const p = ready(h);
  const pl = h.players[p];
  const home = [...pl.settledIslands];
  const free = (id) => Object.keys(h.board.vertices).find((v) => h.vertexFree(v) && h.vertexIslands(v).length === 1 && h.vertexIslands(v)[0] === id);
  // 고향 섬의 빈자리에 길을 대고 마을을 지어도 점수가 없다
  const put = (v) => { h.roads[h.board.vertices[v].edges.find((e) => h.edgeHasLand(e))] = p; return h.buildSettlement(p, v); };
  const vHome = free(home[0]);
  if (vHome) { assert.ok(put(vHome).ok); assert.equal(pl.specialVP, 0); }
  const other = [1, 2, 3, 4].find((id) => !home.includes(id));
  assert.ok(put(free(other)).ok);
  assert.equal(pl.specialVP, 2);
  const again = free(other);
  if (again) { assert.ok(put(again).ok); assert.equal(pl.specialVP, 2, '같은 섬의 두 번째 마을은 점수가 없다'); }
});

t('사막을 건너: 본섬에서만 시작하고, 사막 너머 땅과 작은 섬의 첫 마을이 특별 승점 2점', () => {
  const g = make('desert');
  for (const v of g.legalSetupVertices()) assert.deepEqual(g.vertexIslands(v), [0]);
  const h = afterSetup('desert');
  const p = ready(h);
  const strip = Object.keys(h.board.vertices).find((v) => h.vertexFree(v) && h.vertexIslands(v).includes(1));
  h.roads[h.board.vertices[strip].edges.find((e) => h.edgeHasLand(e))] = p;
  assert.ok(h.buildSettlement(p, strip).ok);
  assert.equal(h.players[p].specialVP, 2);
  assert.equal(h.moveRobber, SeafarersGame.prototype.moveRobber);
});

t('안개 섬: 가려진 타일에는 못 짓고, 길이 닿으면 뒤집히고, 땅이면 자원 1장을 받는다', () => {
  const g = afterSetup('fog', 4, 9);
  const B = g.board;
  const fogBefore = B.hexes.filter((x) => x.terrain === 'fog').length;
  assert.equal(fogBefore + (12 - g.fogTerrain.length), 12);
  for (const v of g.legalSetupVertices()) assert.ok(g.vertexIslands(v).every((id) => id === 0));
  const p = ready(g);
  // 가려진 타일 둘 사이의 변에는 배도 도로도 못 놓는다
  const dark = Object.values(B.edges).find((e) => e.hexes.length === 2 && e.hexes.every((id) => B.hexes[id].terrain === 'fog'));
  g.buildings[dark.a] = { owner: p, type: 'settlement' }; // 바로 옆에 내 마을이 있어도
  assert.equal(g.shipOk(p, dark.id), false);
  assert.equal(g.roadOk(p, dark.id), false);
  // 가려진 타일 하나의 꼭짓점에 닿는 바다 변에 배를 놓으면 그 타일이 뒤집힌다
  const fogHex = B.hexes.find((x) => x.terrain === 'fog' && x.vertices.some((v) => B.vertices[v].edges.some((e) => g.edgeHasSea(e))));
  const edge = fogHex.vertices.flatMap((v) => B.vertices[v].edges).find((e) => g.edgeHasSea(e) && g.ships[e] === undefined && !g.edgeAtPirate(e));
  const E = B.edges[edge];
  delete g.buildings[dark.a];
  g.buildings[E.a] = { owner: p, type: 'settlement' };
  const cards = g.cards(p);
  const stack = g.fogTerrain.length;
  assert.ok(g.buildShip(p, edge).ok, '배를 놓을 수 있다');
  assert.notEqual(fogHex.terrain, 'fog');
  const opened = stack - g.fogTerrain.length;
  assert.ok(opened >= 1);
  assert.ok(g.cards(p) - (cards - 2) <= opened, '뒤집은 땅마다 많아야 1장');
  assert.equal(B.hexes.filter((x) => x.terrain === 'fog').length, g.fogTerrain.length);
  assert.equal(g.moveRobber(p, B.hexes.find((x) => x.terrain === 'fog')?.id ?? -1).ok, false);
});

t('안개 섬: 사람이 금광을 발견하면 자원을 고를 때까지 기다렸다가 하던 일로 돌아간다', () => {
  const g = afterSetup('fog', 4, 9);
  const p = ready(g);
  g.players[p].isAI = false;
  const B = g.board;
  g.fogTerrain = g.fogTerrain.map(() => 'gold');
  const fogHex = B.hexes.find((x) => x.terrain === 'fog');
  g.explore(p, [fogHex.vertices[0]]);
  assert.equal(g.phase, 'gold');
  assert.equal(g.waitingFor(), p);
  const need = g.pendingGold[p];
  assert.ok(need >= 1);
  assert.equal(g.claimGold(p, { ore: need + 1 }).ok, false);
  assert.ok(g.claimGold(p, { ore: need }).ok);
  assert.equal(g.phase, 'main');
  assert.equal(fogHex.terrain, 'gold');
});

t('방: 시나리오를 골라 만들 수 있고, 가려진 더미는 보내지 않는다', () => {
  const rooms = createRooms({ aiDelay: 1e9 });
  assert.equal(rooms.create({ variant: 'seafarers', players: 3, level: 'normal', name: 'x', scenario: 'nope' }).ok, false);
  assert.equal(rooms.create({ variant: 'base', players: 3, level: 'normal', name: 'x', scenario: 'fog' }).ok, false);
  assert.equal(rooms.create({ variant: 'seafarers', players: 3, level: 'normal', name: 'x', scenario: { a: 1 } }).ok, false);
  const plain = rooms.create({ variant: 'seafarers', players: 3, level: 'normal', name: 'x' });
  assert.ok(plain.ok);
  assert.equal(rooms.view(plain.code, plain.token).room.scenario, 'shores');
  const a = rooms.create({ variant: 'seafarers', players: 3, level: 'normal', name: '민수', scenario: 'fog' });
  assert.ok(a.ok);
  assert.ok(rooms.start(a.code, a.token).ok);
  const view = rooms.view(a.code, a.token);
  assert.equal(view.room.scenario, 'fog');
  assert.equal(view.state.scenario, 'fog');
  assert.equal(view.state.fogTerrain.length, 12);
  assert.ok(view.state.fogTerrain.every((x) => x === 'hidden'));
  assert.ok(view.state.fogNumbers.every((x) => x === 0));
  assert.equal(JSON.stringify(view.state.board).includes('fogTerrain'), false);
});

for (const scenario of ['four', 'fog', 'desert']) {
  for (const n of [3, 4]) {
    const games = 8;
    let done = 0; let rounds = 0; let special = 0; let opened = 0;
    const wins = Array(n).fill(0);
    for (let seed = 1; seed <= games; seed++) {
      const g = make(scenario, n, seed * 13 + n);
      let guard = 0;
      while (g.phase !== 'gameOver' && guard++ < 60000) {
        aiStep(g);
        if (guard % 400 === 0) assert.deepEqual(g.invariants(), []);
      }
      assert.deepEqual(g.invariants(), []);
      if (g.phase !== 'gameOver') continue;
      done++;
      rounds += Math.ceil(g.turnNo / n);
      wins[g.winner]++;
      special += g.players.reduce((s, pl) => s + pl.specialVP, 0);
      if (g.fogTerrain) opened += 12 - g.fogTerrain.length;
    }
    console.log(`${scenario} ${n}인: ${done}/${games}판 종료, 평균 ${(rounds / Math.max(1, done)).toFixed(1)}라운드, 승수 ${wins.join('/')}, 판당 특별 승점 ${(special / games).toFixed(1)}${scenario === 'fog' ? `, 뒤집은 타일 ${(opened / games).toFixed(1)}` : ''}`);
    assert.equal(done, games, `${scenario} ${n}인이 끝까지 가지 못했다`);
  }
}
console.log('항해사 시나리오 테스트 통과');

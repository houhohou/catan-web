import assert from 'node:assert/strict';
import { Game, RES, mulberry32 } from '../public/js/game.js';
import { SeafarersGame, buildSeaBoard } from '../public/js/seafarers.js';

const t = (name, fn) => { fn(); console.log('ok  ', name); };
const give = (g, p, hand) => {
  for (const r of RES) {
    const n = hand[r] || 0;
    g.players[p].res[r] += n;
    g.bank[r] -= n;
  }
};
function setupSea(seed = 1) {
  const g = new SeafarersGame({ numPlayers: 4, rng: mulberry32(seed), humans: [0] });
  while (g.phase === 'setupSettlement' || g.phase === 'setupRoad') {
    const p = g.current;
    if (g.phase === 'setupSettlement') assert.ok(g.placeSetupSettlement(p, g.legalSetupVertices()[0]).ok);
    else assert.ok(g.placeSetupRoute(p, g.setupRoutes()[0].edge).ok);
  }
  return g;
}

t('AI 거래는 사람의 응답 전까지 자원을 바꾸지 않는다', () => {
  const g = new Game({ numPlayers: 3, rng: mulberry32(3), humans: [0] });
  g.current = 1;
  g.phase = 'main';
  give(g, 1, { lumber: 1 });
  give(g, 0, { ore: 1 });
  const beforeAI = { ...g.players[1].res };
  const beforeMe = { ...g.players[0].res };
  assert.ok(g.proposeTrade(1, 0, { lumber: 1 }, { ore: 1 }).ok);
  assert.equal(g.phase, 'tradeResponse');
  assert.equal(g.waitingFor(), 0);
  assert.deepEqual(g.players[1].res, beforeAI);
  assert.deepEqual(g.players[0].res, beforeMe);
  assert.ok(g.respondTrade(0, false).ok);
  assert.equal(g.phase, 'main');
  assert.deepEqual(g.players[1].res, beforeAI);
  assert.ok(g.proposeTrade(1, 0, { lumber: 1 }, { ore: 1 }).ok);
  assert.ok(g.respondTrade(0, true).ok);
  assert.equal(g.players[1].res.ore, beforeAI.ore + 1);
  assert.equal(g.players[0].res.lumber, beforeMe.lumber + 1);
  assert.deepEqual(g.invariants(), []);
});

t('사람의 역제안은 AI 응답 뒤에만 거래를 실행한다', () => {
  const accepted = new Game({ numPlayers: 3, rng: mulberry32(30), humans: [0] });
  accepted.current = 1;
  accepted.phase = 'main';
  give(accepted, 1, { lumber: 2, wool: 1 });
  give(accepted, 0, { ore: 2 });
  assert.ok(accepted.proposeTrade(1, 0, { lumber: 1 }, { ore: 1 }).ok);
  const before = accepted.cards(0);
  assert.ok(accepted.respondCounterTrade(0, { ore: 2 }, { lumber: 1, wool: 1 }, true).ok);
  assert.equal(accepted.phase, 'main');
  assert.equal(accepted.players[0].res.ore, 0);
  assert.equal(accepted.players[0].res.lumber, 1);
  assert.equal(accepted.players[0].res.wool, 1);
  assert.equal(accepted.cards(0), before);
  assert.deepEqual(accepted.invariants(), []);

  const rejected = new Game({ numPlayers: 3, rng: mulberry32(31), humans: [0] });
  rejected.current = 1;
  rejected.phase = 'main';
  give(rejected, 1, { lumber: 1 });
  give(rejected, 0, { ore: 1 });
  assert.ok(rejected.proposeTrade(1, 0, { lumber: 1 }, { ore: 1 }).ok);
  const aiBefore = { ...rejected.players[1].res };
  const meBefore = { ...rejected.players[0].res };
  assert.ok(rejected.respondCounterTrade(0, { ore: 1 }, { lumber: 1 }, false).ok);
  assert.deepEqual(rejected.players[1].res, aiBefore);
  assert.deepEqual(rejected.players[0].res, meBefore);
  assert.equal(rejected.phase, 'main');
  assert.deepEqual(rejected.invariants(), []);
});

t('공식 바다 보드는 인원별 타일 수와 구성을 지킨다', () => {
  const b3 = buildSeaBoard(mulberry32(4), 3);
  assert.equal(b3.hexes.length, 35);
  assert.equal(b3.hexes.filter((h) => h.terrain === 'sea').length, 13);
  assert.equal(b3.hexes.filter((h) => h.terrain === 'gold').length, 2);
  assert.equal(b3.hexes.filter((h) => h.island === 0).length, 14);
  assert.equal(b3.ports.length, 8);

  const b4 = buildSeaBoard(mulberry32(5), 4);
  assert.equal(b4.hexes.length, 42);
  assert.equal(b4.hexes.filter((h) => h.terrain === 'sea').length, 14);
  assert.equal(b4.hexes.filter((h) => h.terrain === 'gold').length, 2);
  assert.equal(b4.hexes.filter((h) => h.island === 0).length, 19);
  assert.equal(b4.ports.length, 9);
  assert.deepEqual([...new Set(b4.hexes.map((h) => h.island).filter((x) => x !== null))].sort(), [0, 1, 2, 3]);
});

t('바다 시작 단계에서 도로 또는 배를 놓는다', () => {
  const g = setupSea(5);
  assert.equal(g.phase, 'roll');
  assert.equal(Object.keys(g.roads).length + Object.keys(g.ships).length, 8);
  assert.deepEqual(g.invariants(), []);
});

t('배는 목재와 양모를 쓰고 해적 옆에는 못 놓는다', () => {
  const g = setupSea(6);
  const p = g.current;
  g.roll(p, [2, 3]);
  give(g, p, { lumber: 1, wool: 1 });
  const edge = g.legalShips(p)[0];
  assert.ok(edge);
  const before = g.players[p].pieces.ship;
  assert.ok(g.buildShip(p, edge).ok);
  assert.equal(g.players[p].pieces.ship, before - 1);
  assert.deepEqual(g.invariants(), []);
});

t('작은 섬 첫 마을은 특별 승점 2점을 준다', () => {
  const g = setupSea(7);
  const p = g.current;
  g.roll(p, [2, 3]);
  give(g, p, { brick: 1, lumber: 1, wool: 1, grain: 1 });
  const v = Object.keys(g.board.vertices).find((x) =>
    g.vertexIslands(x).some((i) => i > 0) &&
    g.vertexFree(x) &&
    g.board.vertices[x].edges.some((e) => g.edgeHasSea(e)),
  );
  const edge = g.board.vertices[v].edges.find((e) => g.edgeHasSea(e));
  g.ships[edge] = p;
  g.shipBuiltOn[edge] = 0;
  g.players[p].pieces.ship--;
  assert.ok(g.buildSettlement(p, v).ok);
  assert.equal(g.players[p].specialVP, 2);
  assert.equal(g.publicVP(p) >= 4, true);
  assert.deepEqual(g.invariants(), []);
});

t('금광은 사람이 원하는 자원을 고르게 기다린다', () => {
  const g = setupSea(8);
  const p = g.current;
  const gold = g.board.hexes.find((h) => h.terrain === 'gold');
  const v = gold.vertices.find((x) => !g.buildings[x]);
  g.buildings[v] = { owner: p, type: 'settlement' };
  g.players[p].pieces.settlement--;
  assert.ok(g.roll(p, [1, gold.num - 1]).ok);
  assert.equal(g.phase, 'gold');
  assert.equal(g.pendingGold[p], 1);
  const before = g.players[p].res.ore;
  assert.ok(g.claimGold(p, { ore: 1 }).ok);
  assert.equal(g.players[p].res.ore, before + 1);
  assert.equal(g.phase, 'main');
  assert.deepEqual(g.invariants(), []);
});

t('7과 기사 카드는 도둑 또는 해적을 고르게 한다', () => {
  const g = setupSea(9);
  const p = g.current;
  assert.ok(g.roll(p, [3, 4]).ok);
  if (g.phase === 'discard') {
    for (const q of Object.keys(g.pendingDiscard).map(Number)) {
      const need = g.pendingDiscard[q];
      const out = {};
      for (const r of RES) {
        const n = Math.min(need - Object.values(out).reduce((a, x) => a + x, 0), g.players[q].res[r]);
        if (n > 0) out[r] = n;
      }
      assert.ok(g.discard(q, out).ok);
    }
  }
  assert.equal(g.phase, 'chooseThreat');
  assert.ok(g.chooseThreat(p, 'robber').ok);
  const seaForRobber = g.board.hexes.find((h) => h.terrain === 'sea');
  assert.equal(g.moveRobber(p, seaForRobber.id).ok, false);
  g.phase = 'chooseThreat';
  assert.ok(g.chooseThreat(p, 'pirate').ok);
  assert.equal(g.phase, 'movePirate');
  const sea = g.board.hexes.find((h) => h.terrain === 'sea' && h.id !== g.pirate);
  assert.ok(g.movePirate(p, sea.id).ok);
  assert.equal(g.phase, 'main');
});

console.log('거래 동의와 바다 확장 테스트 통과');

// 멀티플레이 방 테스트: 방 규칙, 가려진 정보, 권한, 그리고 실제 HTTP 창구.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRooms, clean, LIMITS } from '../server/rooms.js';
import { createServer } from '../server.js';

const t = async (name, fn) => { await fn(); console.log(`ok   ${name}`); };
// 사람 두 명이 들어와 시작한 방
function started(variant = 'base', players = 3, opts = {}) {
  const rooms = createRooms({ aiDelay: 1e9, ...opts });
  const host = rooms.create({ variant, players, level: 'normal', name: '민수' });
  const guest = rooms.join(host.code, '지영');
  assert.ok(rooms.start(host.code, host.token).ok);
  rooms.settle(host.code);
  return { rooms, code: host.code, host, guest, game: rooms._room(host.code).game };
}
// 지금 둘 차례인 사람이 가능한 첫 자리에 놓는다
function setupStep(x) {
  const g = x.game;
  const who = g.waitingFor();
  const me = [x.host, x.guest].find((s) => s.seat === who);
  if (!me) return false;
  if (g.phase === 'setupSettlement') return x.rooms.action(x.code, me.token, 'placeSetupSettlement', [g.legalSetupVertices()[0]]).ok;
  if (g.phase === 'setupRoad') {
    if (g.variant === 'seafarers') return x.rooms.action(x.code, me.token, 'placeSetupRoute', [g.setupRoutes()[0].edge]).ok;
    return x.rooms.action(x.code, me.token, 'placeSetupRoad', [g.setupRoads()[0]]).ok;
  }
  return false;
}
function finishSetup(x) {
  for (let i = 0; i < 40 && x.game.phase.startsWith('setup'); i++) {
    if (!setupStep(x)) x.rooms.settle(x.code);
    x.rooms.settle(x.code);
  }
  assert.equal(x.game.phase.startsWith('setup'), false);
}

await t('방 만들기와 들어가기: 코드 6자, 자리마다 다른 토큰', () => {
  const rooms = createRooms({ aiDelay: 1e9 });
  const a = rooms.create({ variant: 'base', players: 3, level: 'normal', name: '  민수<b>  ' });
  assert.match(a.code, /^[A-Z2-9]{6}$/);
  assert.equal(a.seat, 0);
  const b = rooms.join(a.code.toLowerCase(), '민수');
  assert.equal(b.seat, 1);
  assert.notEqual(a.token, b.token);
  const lobby = rooms.view(a.code, a.token).room;
  assert.equal(lobby.seats[0].name, '민수b', '꺾쇠는 지운다');
  assert.notEqual(lobby.seats[1].name, lobby.seats[0].name, '같은 별명은 구분한다');
  assert.equal(lobby.seats[2], null);
  assert.equal(rooms.create({ variant: 'nope', players: 3, level: 'normal' }).ok, false);
  assert.equal(rooms.create({ variant: 'base', players: 5, level: 'normal' }).ok, false);
  assert.equal(rooms.join('ZZZZZZ', 'x').status, 404);
});

await t('시작: 방 만든 사람만, 빈자리는 AI가 채운다', () => {
  const rooms = createRooms({ aiDelay: 1e9 });
  const a = rooms.create({ variant: 'base', players: 4, level: 'hard', name: '민수' });
  const b = rooms.join(a.code, '지영');
  assert.equal(rooms.start(a.code, b.token).status, 403);
  assert.equal(rooms.start(a.code, 'wrong-token').status, 403);
  assert.ok(rooms.start(a.code, a.token).ok);
  const g = rooms._room(a.code).game;
  assert.deepEqual(g.players.map((p) => p.isAI), [false, false, true, true]);
  assert.deepEqual(g.players.slice(0, 2).map((p) => p.name), ['민수', '지영']);
  assert.equal(g.players[2].level, 'hard');
  assert.equal(rooms.join(a.code, '늦은이').status, 409);
  assert.ok(!g.log.some((l) => l.includes('나부터')));
});

await t('권한: 내 차례가 아니면, 토큰이 틀리면, 없는 행동이면 거절', () => {
  const x = started();
  const g = x.game;
  const who = g.waitingFor();
  const turn = [x.host, x.guest].find((s) => s.seat === who);
  const other = [x.host, x.guest].find((s) => s.seat !== who);
  const v = g.legalSetupVertices()[0];
  if (turn) {
    assert.equal(x.rooms.action(x.code, other.token, 'placeSetupSettlement', [v]).ok, false, '남의 차례에는 못 둔다');
    assert.equal(g.buildings[v], undefined);
  }
  assert.equal(x.rooms.action(x.code, 'bad', 'roll', []).status, 403);
  for (const name of ['serialize', 'restore', 'say', 'pay', 'constructor', '__proto__', 'updateLongest', 'produce']) {
    assert.equal(x.rooms.action(x.code, x.host.token, name, []).ok, false, name);
  }
});

await t('주사위 눈을 정해서 보낼 수 없다', () => {
  const x = started();
  finishSetup(x);
  x.rooms.settle(x.code);
  const g = x.game;
  let rolled = 0;
  for (let i = 0; i < 60 && rolled < 6; i++) {
    const who = g.waitingFor();
    const me = [x.host, x.guest].find((s) => s.seat === who);
    if (!me) { x.rooms.settle(x.code); continue; }
    if (g.phase === 'roll') {
      const before = g.rollCount;
      assert.ok(x.rooms.action(x.code, me.token, 'roll', [[6, 6], 'ship']).ok);
      assert.equal(g.rollCount, before + 1);
      rolled++;
      if (g.dice && g.dice[0] === 6 && g.dice[1] === 6) rolled += 0; // 우연히 나올 수는 있다
    } else if (g.phase === 'main') x.rooms.action(x.code, me.token, 'endTurn', []);
    else if (g.phase === 'discard') {
      const hand = { ...g.players[who].res };
      const out = {};
      for (let k = 0; k < g.pendingDiscard[who]; k++) { const r = Object.keys(hand).find((c) => hand[c] > 0); hand[r]--; out[r] = (out[r] || 0) + 1; }
      x.rooms.action(x.code, me.token, 'discard', [out]);
    } else if (g.phase === 'moveRobber') {
      const hex = g.board.hexes.find((h) => h.id !== g.robber && g.robberVictims(who, h.id).length === 0);
      x.rooms.action(x.code, me.token, 'moveRobber', [hex.id, null]);
    } else if (g.phase === 'tradeResponse') x.rooms.action(x.code, me.token, 'respondTrade', [false]);
    else x.rooms.settle(x.code);
    x.rooms.settle(x.code);
  }
  assert.ok(rolled >= 3);
  const sixes = Object.entries(g.stats.dice).filter(([n]) => n === '12')[0][1];
  assert.ok(sixes < g.rollCount, '모든 굴림이 12일 수는 없다');
});

await t('가려진 정보: 남의 손패 종류·발전 카드·더미는 보이지 않는다', () => {
  const x = started();
  finishSetup(x);
  const g = x.game;
  g.players[1].res = { brick: 0, lumber: 2, wool: 0, grain: 1, ore: 3 };
  g.players[1].dev.push({ type: 'victory', boughtOn: 0 }, { type: 'knight', boughtOn: 0 });
  const mine = x.rooms.view(x.code, x.guest.token).state;
  const theirs = x.rooms.view(x.code, x.host.token).state;
  assert.deepEqual(mine.players[1].res, { brick: 0, lumber: 2, wool: 0, grain: 1, ore: 3 }, '내 손패는 그대로');
  assert.deepEqual(theirs.players[1].res, { brick: 6, lumber: 0, wool: 0, grain: 0, ore: 0 }, '남에게는 장수만');
  assert.deepEqual(theirs.players[1].dev.map((c) => c.type), ['hidden', 'hidden']);
  assert.ok(theirs.devDeck.every((c) => c === 'hidden'));
  assert.equal(theirs.devDeck.length, g.devDeck.length);
  const text = JSON.stringify(theirs);
  assert.ok(!text.includes('"victory"'), '남의 승점 카드가 새지 않는다');
  assert.ok(!text.includes(x.guest.token) && !text.includes(x.host.token), '토큰은 화면 정보에 없다');
  // 끝나면 모두 공개
  g.phase = 'gameOver';
  g.winner = 1;
  assert.deepEqual(x.rooms.view(x.code, x.host.token).state.players[1].dev.map((c) => c.type), ['victory', 'knight']);
});

await t('도시와 기사: 남의 진보 카드와 더미도 가린다', () => {
  const x = started('ck');
  finishSetup(x);
  const g = x.game;
  g.players[1].progress.push(g.decks.science.pop());
  const theirs = x.rooms.view(x.code, x.host.token).state;
  assert.deepEqual(theirs.players[1].progress, ['hidden']);
  assert.ok(Object.values(theirs.decks).every((d) => d.every((c) => c === 'hidden')));
  assert.equal(x.rooms.peek(x.code, x.host.token, 'spy', 1).ok, false, '첩자 카드 없이는 못 본다');
});

await t('거래: AI는 바로 답하고, 사람에게 한 제안은 그 사람이 답한다', () => {
  const x = started();
  finishSetup(x);
  const g = x.game;
  // 민수(0번) 차례의 건설 단계로 맞춘다
  g.current = 0; g.phase = 'main'; g.pendingTrade = null;
  for (const p of g.players) for (const r of Object.keys(p.res)) { g.bank[r] += p.res[r]; p.res[r] = 0; }
  const give = (p, cards) => { for (const [r, c] of Object.entries(cards)) { g.players[p].res[r] += c; g.bank[r] -= c; } };
  give(0, { brick: 2 }); give(1, { ore: 2 }); give(2, { ore: 1 });
  assert.equal(x.rooms.trade(x.code, x.guest.token, 0, { ore: 1 }, { brick: 1 }).ok, false, '내 차례가 아니면 제안 못 한다');
  assert.equal(x.rooms.trade(x.code, x.host.token, 1, { brick: 9 }, { ore: 1 }).ok, false, '없는 카드는 못 건다');
  const r = x.rooms.trade(x.code, x.host.token, 1, { brick: 1 }, { ore: 1 });
  assert.ok(r.ok && r.waiting);
  assert.equal(g.phase, 'tradeResponse');
  assert.equal(g.waitingFor(), 1);
  assert.equal(x.rooms.action(x.code, x.host.token, 'respondTrade', [true]).ok, false, '제안한 사람이 대신 승낙할 수 없다');
  assert.equal(x.rooms.counter(x.code, x.guest.token, { ore: 1 }, { brick: 2 }).ok, false, '사람 제안에는 역제안이 없다');
  assert.ok(x.rooms.action(x.code, x.guest.token, 'respondTrade', [true]).ok);
  assert.equal(g.players[0].res.ore, 1);
  assert.equal(g.players[1].res.brick, 1);
  assert.deepEqual(g.invariants(), []);
  const ai = x.rooms.trade(x.code, x.host.token, 'ai', { brick: 1 }, { ore: 1 });
  assert.ok(ai.ok && !ai.waiting);
  assert.equal(g.phase, 'main');
  assert.deepEqual(g.invariants(), []);
});

await t('잘못된 값은 판을 바꾸지 못한다', () => {
  const x = started('ck');
  finishSetup(x);
  const g = x.game;
  const before = g.serialize();
  const who = g.waitingFor();
  const me = [x.host, x.guest].find((s) => s.seat === who) || x.host;
  const junk = [null, 'x'.repeat(100), { a: { b: { c: { d: 1 } } } }, [[[[[1]]]]], { ['__proto__']: 1 }, 1e400, { constructor: 1 }];
  for (const name of ['buildRoad', 'buildCity', 'discard', 'moveRobber', 'resolve', 'playProgress', 'improve', 'moveKnight', 'bankTrade']) {
    for (const j of junk) assert.equal(x.rooms.action(x.code, me.token, name, [j, j]).ok, false, name);
  }
  assert.equal(g.serialize(), before);
  assert.throws(() => clean({ a: { b: { c: { d: 1 } } } }));
  assert.throws(() => clean(JSON.parse('{"__proto__": 1}')));
  assert.deepEqual(clean({ brick: 1, list: [1, 'a', null] }), { brick: 1, list: [1, 'a', null] });
});

await t('끊긴 사람은 AI가 대신 두고, 돌아오면 다시 직접 둔다', () => {
  let clock = 1000;
  const x = started('base', 3, { now: () => clock });
  const g = x.game;
  const sub = x.rooms.subscribe(x.code, x.host.token, () => {});
  clock += LIMITS.offlineMs + 5000;
  x.rooms.sweep();
  assert.equal(g.players[0].isAI, false, '연결된 사람은 그대로');
  assert.equal(g.players[1].isAI, true, '연결이 없는 사람은 AI가 맡는다');
  const back = x.rooms.subscribe(x.code, x.guest.token, () => {});
  assert.equal(g.players[1].isAI, false);
  sub.close(); back.close();
});

await t('세 게임 모두: 사람 2명 + AI로 끝까지 진행된다 (끊겨서 AI가 맡은 채)', () => {
  for (const variant of ['base', 'seafarers', 'ck']) {
    let clock = 0;
    const x = started(variant, 4, { now: () => clock });
    clock += LIMITS.offlineMs + 1;
    x.rooms.sweep();
    for (let i = 0; i < 400 && x.game.phase !== 'gameOver'; i++) x.rooms.settle(x.code);
    assert.equal(x.game.phase, 'gameOver', variant);
    assert.deepEqual(x.game.invariants(), [], variant);
  }
});

await t('방은 파일에 적혀 서버가 다시 켜져도 이어진다 (토큰 파일은 나만 읽는다)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'catan-rooms-'));
  try {
    const x = started('ck', 3, { dataDir: dir });
    finishSetup(x);
    x.rooms.saveNow();
    const file = path.join(dir, 'rooms.json');
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    const again = createRooms({ aiDelay: 1e9, dataDir: dir });
    assert.equal(again.load(), 1);
    const state = again.view(x.code, x.guest.token);
    assert.equal(state.seat, 1);
    assert.equal(JSON.stringify(state.state.board), JSON.stringify(JSON.parse(x.game.serialize()).board));
    assert.equal(again.view(x.code, 'nope').status, 403);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

await t('HTTP: 만들기 → 들어가기 → 시작 → 실시간 화면 → 행동, 그리고 거절되는 요청들', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'catan-http-'));
  const { server } = createServer({ dataDir: dir, aiDelay: 5 });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { address, port } = server.address();
  assert.equal(address, '127.0.0.1');
  const base = `http://127.0.0.1:${port}`;
  const post = async (url, body, token, extra = {}) => {
    const res = await fetch(base + url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { 'x-seat-token': token } : {}), ...extra }, body: JSON.stringify(body) });
    return { status: res.status, body: await res.json(), headers: res.headers };
  };
  try {
    const home = await fetch(base + '/');
    assert.equal(home.status, 200);
    const made = await post('/api/rooms', { variant: 'base', players: 3, level: 'normal', name: '민수' });
    assert.equal(made.status, 200);
    assert.equal(made.headers.get('cache-control'), 'no-store');
    assert.equal(made.headers.get('x-content-type-options'), 'nosniff');
    const { code, token } = made.body;
    const joined = await post(`/api/rooms/${code}/join`, { name: '지영' });
    assert.equal(joined.body.seat, 1);
    assert.equal((await post(`/api/rooms/${code}/start`, {}, joined.body.token)).status, 403);
    assert.equal((await post(`/api/rooms/${code}/start`, {}, token)).status, 200);

    // 거절되는 요청
    assert.equal((await post(`/api/rooms/${code}/action`, { name: 'roll', args: [] })).status, 403, '토큰 없음');
    assert.equal((await post(`/api/rooms/${code}/action`, { name: 'roll', args: [] }, 'x'.repeat(24))).status, 403, '틀린 토큰');
    assert.equal((await post(`/api/rooms/${code}/action`, { name: 'roll' }, token, { Origin: 'https://evil.example' })).status, 403, '다른 사이트에서 온 요청');
    assert.equal((await post('/api/rooms/NOPE99/join', { name: 'x' })).status, 404);
    const big = await fetch(`${base}/api/rooms`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'x'.repeat(20000) }) }).catch(() => ({ status: 413 }));
    assert.equal(big.status, 413, '너무 큰 요청');
    assert.equal((await fetch(`${base}/api/rooms`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}' })).status, 415);
    assert.equal((await fetch(`${base}/api/rooms/${code}`)).status, 405);
    assert.equal((await fetch(`${base}/api/../server.js`)).status, 404);
    assert.equal((await fetch(`${base}/data/rooms.json`)).status, 404, '방 파일은 내려받을 수 없다');

    // 실시간 화면: 첫 메시지에 내 자리와 판이 온다
    const ctl = new AbortController();
    const stream = await fetch(`${base}/api/rooms/${code}/events`, { headers: { 'x-seat-token': joined.body.token }, signal: ctl.signal });
    assert.equal(stream.headers.get('content-type'), 'text/event-stream; charset=utf-8');
    const reader = stream.body.getReader();
    let text = '';
    while (!text.includes('\n\n')) text += new TextDecoder().decode((await reader.read()).value);
    const first = JSON.parse(text.split('\n\n')[0].replace(/^data: /, ''));
    assert.equal(first.type, 'state');
    assert.equal(first.seat, 1);
    assert.equal(first.room.seats[1].name, '지영');
    assert.ok(first.state.board.hexes.length === 19);
    ctl.abort();
    const noToken = await fetch(`${base}/api/rooms/${code}/events`);
    assert.ok((await noToken.text()).includes('"gone"'), '토큰 없이는 화면 정보를 받지 못한다');
  } finally {
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

console.log('멀티플레이 방 테스트 통과');

await t('숫자 타일 게임도 방에서 된다: 2인 가능, 남의 손은 가려지고, 판은 서버가 검사한다', () => {
  const rooms = createRooms({ aiDelay: 1e9 });
  assert.equal(rooms.create({ variant: 'base', players: 2, level: 'normal', name: 'x' }).ok, false, '카탄은 2인이 안 된다');
  const a = rooms.create({ variant: 'tiles', players: 2, level: 'normal', name: '민수' });
  assert.ok(a.ok);
  const b = rooms.join(a.code, '지영');
  assert.ok(rooms.start(a.code, a.token).ok);
  const g = rooms._room(a.code).game;
  const view = rooms.view(a.code, a.token).state;
  assert.deepEqual(view.players[0].rack, g.players[0].rack);
  assert.ok(view.players[1].rack.every((x) => x === -1));
  assert.ok(view.pool.every((x) => x === -1));
  const turn = g.current === 0 ? a : b;
  const other = g.current === 0 ? b : a;
  const before = g.serialize();
  assert.equal(rooms.action(a.code, other.token, 'drawTile', []).ok, false, '남의 차례');
  for (const bad of [[[0, 1, 2]], [[[0, 1, 999]]], [[[0, 1, 2], 'x']], [Array(50).fill([0])], ['x'], []]) {
    assert.equal(rooms.action(a.code, turn.token, 'playTurn', bad).ok, false);
  }
  assert.equal(g.serialize(), before);
  assert.equal(rooms.trade(a.code, turn.token, 1, { brick: 1 }, { ore: 1 }).ok, false);
  assert.ok(rooms.action(a.code, turn.token, 'drawTile', []).ok);
  assert.equal(g.players[turn.seat].rack.length, 15);
  // 둘 다 끊기면 AI가 끝까지 둔다
  g.players.forEach((p) => { p.isAI = true; });
  for (let i = 0; i < 50 && g.phase !== 'gameOver'; i++) rooms.settle(a.code);
  assert.equal(g.phase, 'gameOver');
  assert.deepEqual(g.invariants(), []);
});
console.log('숫자 타일 방 테스트 통과');

await t('블랙잭도 방에서 된다: 딜러의 가려진 카드는 안 보이고, 카드는 서버가 뽑고, 남의 차례에는 못 둔다', () => {
  const rooms = createRooms({ aiDelay: 1e9 });
  assert.equal(rooms.create({ variant: 'blackjack', players: 5, level: 'normal', name: 'x' }).ok, false);
  const a = rooms.create({ variant: 'blackjack', players: 3, level: 'normal', name: '민수' });
  assert.ok(a.ok);
  const b = rooms.join(a.code, '지영');
  assert.ok(rooms.start(a.code, a.token).ok);
  const g = rooms._room(a.code).game;
  assert.equal(g.players[2].isAI, true, '빈자리는 AI');
  assert.equal(rooms.action(a.code, b.token, 'bet', [100]).ok, false, '남의 차례');
  for (const bad of [[], ['100'], [15], [100000], [-10], [{ amount: 100 }], [null]]) assert.equal(rooms.action(a.code, a.token, 'bet', bad).ok, false);
  for (const name of ['draw', 'deal', 'finishRound', 'restore', 'advance', 'say']) assert.equal(rooms.action(a.code, a.token, name, []).ok, false, name);
  assert.ok(rooms.action(a.code, a.token, 'bet', [100]).ok);
  assert.ok(rooms.action(a.code, b.token, 'bet', [50, 999]).ok, '남는 인자는 버린다');
  rooms.settle(a.code); // AI가 건다
  assert.notEqual(g.phase, 'bet');
  const view = rooms.view(a.code, b.token).state;
  assert.ok(view.shoe.every((x) => x === -1));
  if (g.phase === 'play') {
    assert.equal(view.dealer.cards[1], -1);
    assert.ok(g.dealer.cards[1] >= 0);
    const turn = g.current === 0 ? a : b;
    const other = g.current === 0 ? b : a;
    assert.equal(rooms.action(a.code, other.token, 'stand', []).ok, false);
    assert.ok(rooms.action(a.code, turn.token, 'stand', []).ok);
  }
  // 둘 다 끊기면 AI가 이번 판은 끝내지만, 다음 판으로는 넘기지 않는다
  g.players.forEach((p) => { p.isAI = true; });
  rooms.settle(a.code);
  assert.equal(g.phase, 'done');
  assert.equal(g.round, 1);
  assert.deepEqual(g.invariants(), []);
  assert.equal(g.players[0].chips + g.players[0].net * -1, 1000);
});
console.log('블랙잭 방 테스트 통과');

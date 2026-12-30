// 멀티플레이 방. 게임은 서버에서만 돌고, 브라우저에는 자리마다 가려진 화면 정보만 보낸다.
// 초대 코드는 방을 찾는 번호이고, 자리 토큰은 그 자리에서만 행동하게 하는 열쇠다.
// 계정이 없는 공개 게임이라 개인 정보는 받지 않는다 (별명만).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Game, iga } from '../public/js/game.js';
import { SeafarersGame, SCENARIOS } from '../public/js/seafarers.js';
import { CitiesKnightsGame } from '../public/js/cities-knights.js';
import { ExplorersGame } from '../public/js/explorers.js';
import { aiStep, aiEvaluateTrade } from '../public/js/ai.js';
import { TilesGame, validId } from '../public/js/tiles/engine.js';
import { tilesAiStep } from '../public/js/tiles/ai.js';
import { BlackjackGame } from '../public/js/blackjack/engine.js';
import { blackjackAiStep } from '../public/js/blackjack/ai.js';

const TYPES = { base: Game, seafarers: SeafarersGame, ck: CitiesKnightsGame, ep: ExplorersGame, tiles: TilesGame, blackjack: BlackjackGame };
const SEATS = { base: [3, 4], seafarers: [3, 4], ck: [3, 4], ep: [3, 4], tiles: [2, 3, 4], blackjack: [2, 3, 4] }; // 게임마다 가능한 인원
const LEVELS = ['easy', 'normal', 'hard'];
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // 헷갈리는 글자(I, L, O, 0, 1)는 뺀다
const AVATARS = ['🙂', '😎', '🤠', '🧐'];

// 브라우저가 부를 수 있는 행동과, 자리 번호 뒤에 받을 수 있는 인자 수.
// roll은 인자를 받지 않는다 (주사위 눈을 정해 보내는 것을 막는다).
const ACTIONS = {
  placeSetupSettlement: 1, placeSetupRoad: 1, placeSetupRoute: 1, roll: 0, discard: 1, moveRobber: 2, movePirate: 2, chooseThreat: 1,
  buildRoad: 1, buildShip: 2, moveShip: 2, buildSettlement: 1, buildCity: 1, buyDev: 0,
  playKnight: 0, playRoadBuilding: 0, playYearOfPlenty: 2, playMonopoly: 1, bankTrade: 2, respondTrade: 1, claimGold: 1, endTurn: 0,
  buildHarbor: 1, buildSettler: 1, boostShip: 1, loadSettler: 1, unloadSettler: 2, landSettler: 2, buyGold: 1, goldTrade: 1, // 탐험가와 해적
  playTurn: 1, drawTile: 0, draftTurn: 1, // 숫자 타일 게임
  bet: 1, hit: 0, stand: 0, double: 0, split: 0, nextRound: 0, // 블랙잭 (카드는 서버가 뽑는다)
  resolve: 1, improve: 1, buildKnight: 1, activateKnight: 1, promoteKnight: 1, moveKnight: 2, chaseRobber: 1, buildWall: 1, playProgress: 2, discardProgress: 1,
};

export const LIMITS = {
  rooms: 60, // 동시에 열 수 있는 방
  idleMs: 3 * 60 * 60 * 1000, // 아무도 움직이지 않으면 방을 지운다
  overMs: 30 * 60 * 1000, // 끝난 게임은 30분 뒤 지운다
  offlineMs: 60 * 1000, // 이만큼 끊겨 있으면 AI가 대신 둔다
  streams: 3, // 한 자리에서 동시에 여는 연결
  name: 10,
};

const fail = (error, status = 400) => ({ ok: false, error, status });
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

// 브라우저가 보낸 값은 믿지 않는다: 단순한 값만, 얕고 작게.
export function clean(v, depth = 0) {
  if (v === null || typeof v === 'boolean') return v;
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) throw new Error('bad number');
    return v;
  }
  if (typeof v === 'string') {
    if (v.length > 64) throw new Error('long string');
    return v;
  }
  if (depth >= 3 || typeof v !== 'object') throw new Error('bad value');
  if (Array.isArray(v)) {
    if (v.length > 12) throw new Error('long array');
    return v.map((x) => clean(x, depth + 1));
  }
  const keys = Object.keys(v);
  if (keys.length > 12) throw new Error('big object');
  const out = {};
  for (const k of keys) {
    if (k.length > 24 || BAD_KEYS.has(k)) throw new Error('bad key');
    out[k] = clean(v[k], depth + 1);
  }
  return out;
}

function cleanName(raw) {
  const name = String(raw ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, LIMITS.name);
  return name || '손님';
}

function sameToken(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

export function createRooms({ aiDelay = 650, dataDir = null, now = () => Date.now() } = {}) {
  const rooms = new Map();
  let saveTimer = null;

  const newCode = () => {
    for (let tries = 0; tries < 50; tries++) {
      let code = '';
      for (let i = 0; i < 6; i++) code += CODE_CHARS[crypto.randomInt(CODE_CHARS.length)];
      if (!rooms.has(code)) return code;
    }
    throw new Error('no free code');
  };
  const newSeat = (name) => ({ name, token: crypto.randomBytes(18).toString('base64url'), human: true, streams: new Set(), lastSeen: now() });

  // 방만 찾는다 (들어가기 전, 토큰이 아직 없을 때)
  function findRoom(code) {
    const room = rooms.get(String(code || '').toUpperCase());
    return room ? { room } : { error: fail('방을 찾을 수 없습니다. 코드를 확인하세요.', 404) };
  }
  // 방과 자리를 찾는다. 토큰이 없거나 틀리면 언제나 거절한다.
  function find(code, token) {
    const { room, error } = findRoom(code);
    if (error) return { error };
    const seat = room.seats.findIndex((s) => s && sameToken(s.token, token));
    if (seat < 0) return { error: fail('이 방에 들어올 수 없습니다. 다시 들어와 주세요.', 403) };
    return { room, seat };
  }

  function lobby(room) {
    return {
      code: room.code, variant: room.variant, scenario: room.scenario || null, n: room.n, level: room.level, started: !!room.game,
      seats: room.seats.map((s) => (s ? { name: s.name, online: s.streams.size > 0 } : null)),
    };
  }

  // 자리마다 보이는 화면 정보. 남의 손패·카드 종류·더미 순서는 가린다. 끝난 게임은 모두 공개한다.
  function view(room, seat) {
    const g = room.game;
    const msg = { type: 'state', v: room.version, seat, room: lobby(room), state: null, targets: {} };
    if (!g) return msg;
    const own = typeof g.viewFor === 'function';
    const data = own ? g.viewFor(seat) : JSON.parse(g.serialize());
    if (!own && g.phase !== 'gameOver') {
      data.players.forEach((pl, i) => {
        if (i === seat) return;
        const total = Object.values(pl.res).reduce((a, b) => a + b, 0);
        for (const r of Object.keys(pl.res)) pl.res[r] = 0;
        pl.res.brick = total; // 장수만 남긴다
        pl.dev = pl.dev.map((c) => ({ type: 'hidden', boughtOn: c.boughtOn }));
        if (pl.progress) pl.progress = pl.progress.map(() => 'hidden');
      });
      data.devDeck = data.devDeck.map(() => 'hidden');
      if (data.decks) for (const t of Object.keys(data.decks)) data.decks[t] = data.decks[t].map(() => 'hidden');
      // 안개 섬: 아직 뒤집지 않은 타일과 숫자는 아무에게도 보내지 않는다
      if (data.fogTerrain) data.fogTerrain = data.fogTerrain.map(() => 'hidden');
      if (data.fogNumbers) data.fogNumbers = data.fogNumbers.map(() => 0);
      // 탐험가와 해적: 가려진 더미도 마찬가지
      for (const area of Object.keys(data.epStacks || {})) data.epStacks[area] = data.epStacks[area].map(() => 'hidden');
      for (const area of Object.keys(data.epNumbers || {})) data.epNumbers[area] = data.epNumbers[area].map(() => 0);
      if (data.lastSteal && data.lastSteal.from !== seat && data.lastSteal.to !== seat) delete data.lastSteal;
    }
    msg.state = data;
    // 도시와 기사: 내 진보 카드의 대상은 서버가 알려 준다 (남의 손패가 가려져 있어서)
    if (g.variant === 'ck' && g.current === seat && g.phase !== 'gameOver') {
      for (const card of new Set(g.players[seat].progress)) msg.targets[card] = g.cardTargets(seat, card);
    }
    return msg;
  }

  function bump(room) {
    room.version++;
    room.touched = now();
    room.seats.forEach((s, i) => {
      if (!s) return;
      for (const send of s.streams) send(view(room, i));
    });
    scheduleSave();
    kick(room);
  }

  // 판을 바꾸는 일은 여기로만 지나간다. 도중에 오류가 나면 판을 되돌린다.
  function guarded(room, fn) {
    const g = room.game;
    const snap = g.serialize();
    try {
      return fn();
    } catch (err) {
      g.restore(snap);
      console.error('room action failed:', err?.message);
      return fail('처리하지 못한 행동입니다.');
    }
  }

  // AI 차례(또는 끊긴 사람 대신)면 한 수 둔다
  function aiMove(room) {
    const g = room.game;
    if (!g || g.phase === 'gameOver') return false;
    const w = g.waitingFor();
    if (w < 0 || !g.players[w].isAI) return false;
    const moved = guarded(room, () => {
      if (g.phase === 'tradeResponse') {
        const offer = g.pendingTrade; // 끊긴 사람에게 온 제안은 AI 기준으로 답한다
        return g.respondTrade(w, aiEvaluateTrade(g, w, offer.from, offer.give, offer.get)).ok;
      }
      return g.variant === 'tiles' ? tilesAiStep(g) : g.variant === 'blackjack' ? blackjackAiStep(g) : aiStep(g);
    });
    return moved === true;
  }
  function kick(room) {
    if (room.aiTimer || !room.game) return;
    const g = room.game;
    const w = g.phase === 'gameOver' ? -1 : g.waitingFor();
    if (w < 0 || !g.players[w].isAI) return;
    room.aiTimer = setTimeout(() => {
      room.aiTimer = null;
      if (aiMove(room)) bump(room);
    }, aiDelay);
    room.aiTimer.unref?.();
  }
  // 테스트용: AI 차례를 기다리지 않고 한꺼번에 진행한다
  function settle(code) {
    const { room } = findRoom(code);
    if (!room) return;
    clearTimeout(room.aiTimer);
    room.aiTimer = null;
    let guard = 0;
    while (guard++ < 5000 && aiMove(room)) room.version++;
    bump(room);
  }

  function create({ variant, players, level, name, scenario } = {}) {
    if (!TYPES[variant]) return fail('게임 종류가 올바르지 않습니다.');
    if (!SEATS[variant].includes(players)) return fail(`인원은 ${SEATS[variant].join(', ')}명 중에서 고르세요.`);
    if (!LEVELS.includes(level)) return fail('난이도가 올바르지 않습니다.');
    // 시나리오는 항해사에만 있다. 허용 목록에 있는 이름만 받는다.
    if (scenario !== undefined && scenario !== null && !(variant === 'seafarers' && SCENARIOS.includes(scenario))) return fail('시나리오가 올바르지 않습니다.');
    const scen = variant === 'seafarers' ? scenario || 'shores' : null;
    if (rooms.size >= LIMITS.rooms) return fail('지금은 방이 너무 많습니다. 잠시 뒤에 다시 해 주세요.', 503);
    const room = { code: newCode(), variant, scenario: scen, n: players, level, seats: Array(players).fill(null), game: null, version: 1, touched: now(), aiTimer: null };
    room.seats[0] = newSeat(cleanName(name));
    rooms.set(room.code, room);
    scheduleSave();
    return { ok: true, code: room.code, seat: 0, token: room.seats[0].token };
  }

  function join(code, name) {
    const { room, error } = findRoom(code);
    if (error) return error;
    if (room.game) return fail('이미 시작한 방입니다.', 409);
    const seat = room.seats.findIndex((s) => !s);
    if (seat < 0) return fail('방이 가득 찼습니다.', 409);
    let nick = cleanName(name);
    if (room.seats.some((s) => s && s.name === nick)) nick = `${nick.slice(0, LIMITS.name - 1)}${seat + 1}`;
    room.seats[seat] = newSeat(nick);
    bump(room);
    return { ok: true, code: room.code, seat, token: room.seats[seat].token };
  }

  function start(code, token) {
    const { room, seat, error } = find(code, token);
    if (error) return error;
    if (seat !== 0) return fail('방을 만든 사람만 시작할 수 있습니다.', 403);
    if (room.game) return fail('이미 시작했습니다.', 409);
    const humans = room.seats.map((s, i) => (s ? i : -1)).filter((i) => i >= 0);
    const g = new TYPES[room.variant]({ numPlayers: room.n, humans, aiLevel: room.level, scenario: room.scenario });
    for (const i of humans) {
      g.players[i].name = room.seats[i].name;
      g.players[i].avatar = AVATARS[i];
      room.seats[i].lastSeen = now();
    }
    if (humans.includes(g.current)) g.log[g.log.length - 1] = g.log[g.log.length - 1].replace('나부터', `${g.name(g.current)}부터`);
    room.game = g;
    bump(room);
    return { ok: true, v: room.version };
  }

  function playing(code, token) {
    const found = find(code, token);
    if (found.error) return found;
    if (!found.room.game) return { error: fail('아직 시작하지 않았습니다.', 409) };
    return found;
  }

  function action(code, token, name, args) {
    const { room, seat, error } = playing(code, token);
    if (error) return error;
    const g = room.game;
    if (typeof name !== 'string' || !Object.hasOwn(ACTIONS, name) || typeof g[name] !== 'function') return fail('할 수 없는 행동입니다.');
    let list;
    if (name === 'playTurn' || name === 'draftTurn') {
      const table = Array.isArray(args) ? args[0] : null;
      const [maxSets, maxLen] = name === 'playTurn' ? [40, 13] : [60, 30]; // 짜는 중에는 아직 안 맞는 긴 묶음도 있다
      const good = Array.isArray(table) && table.length <= maxSets && table.every((set) => Array.isArray(set) && set.length <= maxLen && set.every(validId));
      if (!good) return fail('잘못된 값입니다.');
      list = [table.map((set) => [...set])];
    } else {
      try {
        list = clean(Array.isArray(args) ? args : []).slice(0, ACTIONS[name]);
      } catch {
        return fail('잘못된 값입니다.');
      }
    }
    const result = guarded(room, () => g[name](seat, ...list)); // 자리 번호는 토큰으로 정한다. 보낸 값은 쓰지 않는다.
    if (!result || !result.ok) return fail(result?.error || '할 수 없는 행동입니다.');
    bump(room);
    return { ok: true, v: room.version };
  }

  const cards = (g, raw) => {
    const out = {};
    for (const r of g.handKeys()) {
      const c = raw?.[r] ?? 0;
      if (!Number.isInteger(c) || c < 0 || c > 19) throw new Error('bad count');
      out[r] = c;
    }
    return out;
  };

  // 거래 제안. AI에게는 바로 답을 받고, 사람에게는 그 사람이 답할 때까지 기다린다.
  function trade(code, token, q, rawGive, rawGet) {
    const { room, seat, error } = playing(code, token);
    if (error) return error;
    const g = room.game;
    if (typeof g.validateTrade !== 'function') return fail('이 게임에는 거래가 없습니다.');
    let give;
    let get;
    try {
      give = cards(g, rawGive);
      get = cards(g, rawGet);
    } catch {
      return fail('수량이 올바르지 않습니다.');
    }
    if (g.phase !== 'main' || g.current !== seat) return fail('지금은 거래할 수 없습니다.');
    const targets = q === 'ai' ? g.players.map((pl, i) => (pl.isAI && i !== seat ? i : -1)).filter((i) => i >= 0) : [q];
    if (!targets.length || !targets.every((i) => Number.isInteger(i) && i !== seat && g.players[i])) return fail('거래 상대가 올바르지 않습니다.');
    const result = guarded(room, () => {
      for (const i of targets) {
        if (!g.players[i].isAI) return { ...g.proposeTrade(seat, i, give, get), waiting: true };
        const check = g.validateTrade(seat, i, give, get);
        if (check.ok && aiEvaluateTrade(g, i, seat, give, get)) return { ...g.playerTrade(seat, i, give, get), accepted: true };
        g.say(`${iga(g.name(i))} 거래를 거절했습니다.`);
      }
      return { ok: true, accepted: false };
    });
    if (!result.ok) return fail(result.error || '거래할 수 없습니다.');
    bump(room);
    return { ok: true, v: room.version, accepted: !!result.accepted, waiting: !!result.waiting };
  }

  // AI가 한 제안에 조건을 바꿔 되묻는다
  function counter(code, token, rawGive, rawGet) {
    const { room, seat, error } = playing(code, token);
    if (error) return error;
    const g = room.game;
    if (typeof g.validateTrade !== 'function') return fail('이 게임에는 거래가 없습니다.');
    const offer = g.pendingTrade;
    if (g.phase !== 'tradeResponse' || !offer || offer.to !== seat) return fail('역제안할 거래가 없습니다.');
    if (!g.players[offer.from].isAI) return fail('사람이 한 제안에는 승낙이나 거절만 할 수 있습니다.');
    let give;
    let get;
    try {
      give = cards(g, rawGive);
      get = cards(g, rawGet);
    } catch {
      return fail('수량이 올바르지 않습니다.');
    }
    const result = guarded(room, () => {
      const accepted = g.validateTrade(seat, offer.from, give, get).ok && aiEvaluateTrade(g, offer.from, seat, give, get);
      return { ...g.respondCounterTrade(seat, give, get, accepted), accepted };
    });
    if (!result.ok) return fail(result.error || '역제안할 수 없습니다.');
    bump(room);
    return { ok: true, v: room.version, accepted: result.accepted };
  }

  // 첩자·거상 카드: 카드를 가진 사람만, 고를 수 있는 상대의 패를 본다
  function peek(code, token, card, q) {
    const { room, seat, error } = playing(code, token);
    if (error) return error;
    const g = room.game;
    if (g.variant !== 'ck' || g.phase !== 'main' || g.current !== seat) return fail('지금은 볼 수 없습니다.');
    if (!['spy', 'masterMerchant'].includes(card) || !g.players[seat].progress.includes(card)) return fail('그 카드를 갖고 있지 않습니다.');
    if (!g.cardTargets(seat, card).includes(q)) return fail('그 상대는 고를 수 없습니다.');
    return card === 'spy' ? { ok: true, progress: [...g.players[q].progress] } : { ok: true, hand: { ...g.players[q].res } };
  }

  // 실시간 연결. send(메시지)를 등록하고, 끊을 때 부를 함수를 돌려준다.
  function subscribe(code, token, send) {
    const { room, seat, error } = find(code, token);
    if (error) return error;
    const s = room.seats[seat];
    if (s.streams.size >= LIMITS.streams) {
      const oldest = s.streams.values().next().value;
      s.streams.delete(oldest);
      oldest({ type: 'closed' });
    }
    s.streams.add(send);
    s.lastSeen = now();
    if (room.game && room.game.players[seat].isAI) room.game.players[seat].isAI = false; // 돌아오면 다시 직접 둔다
    send(view(room, seat));
    bump(room);
    return {
      ok: true,
      close() {
        s.streams.delete(send);
        s.lastSeen = now();
      },
    };
  }

  // 주기적으로: 끊긴 사람은 AI가 대신 두게 하고, 오래된 방은 지운다
  function sweep() {
    const t = now();
    for (const room of rooms.values()) {
      const g = room.game;
      if ((g?.phase === 'gameOver' && t - room.touched > LIMITS.overMs) || t - room.touched > LIMITS.idleMs) {
        clearTimeout(room.aiTimer);
        room.seats.forEach((s) => s?.streams.forEach((send) => send({ type: 'closed' })));
        rooms.delete(room.code);
        scheduleSave();
        continue;
      }
      if (!g || g.phase === 'gameOver') continue;
      let changed = false;
      room.seats.forEach((s, i) => {
        if (!s) return;
        if (s.streams.size > 0) s.lastSeen = t;
        else if (!g.players[i].isAI && t - s.lastSeen > LIMITS.offlineMs) {
          g.players[i].isAI = true;
          changed = true;
        }
      });
      if (changed) bump(room);
      else kick(room);
    }
  }

  // 서버가 다시 켜져도 방이 남도록 파일에 적어 둔다. 못 쓰면 메모리로만 돈다.
  function scheduleSave() {
    if (!dataDir || saveTimer) return;
    saveTimer = setTimeout(() => {
      saveTimer = null;
      saveNow();
    }, 1500);
    saveTimer.unref?.();
  }
  function saveNow() {
    if (!dataDir) return;
    try {
      const list = [...rooms.values()].map((r) => ({
        code: r.code, variant: r.variant, scenario: r.scenario || null, n: r.n, level: r.level, touched: r.touched,
        seats: r.seats.map((s) => (s ? { name: s.name, token: s.token } : null)),
        state: r.game ? r.game.serialize() : null,
      }));
      fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
      const file = path.join(dataDir, 'rooms.json');
      fs.writeFileSync(`${file}.tmp`, JSON.stringify(list), { mode: 0o600 });
      fs.renameSync(`${file}.tmp`, file);
    } catch (err) {
      console.error('room save failed:', err?.message);
      dataDir = null;
    }
  }
  function load() {
    if (!dataDir) return 0;
    try {
      const list = JSON.parse(fs.readFileSync(path.join(dataDir, 'rooms.json'), 'utf8'));
      for (const r of list) {
        if (!TYPES[r.variant] || rooms.size >= LIMITS.rooms) continue;
        const room = { code: r.code, variant: r.variant, scenario: SCENARIOS.includes(r.scenario) ? r.scenario : null, n: r.n, level: r.level, version: 1, touched: r.touched || now(), aiTimer: null, game: null };
        room.seats = r.seats.map((s) => (s ? { name: s.name, token: s.token, human: true, streams: new Set(), lastSeen: now() } : null));
        if (r.state) room.game = new TYPES[r.variant]({ numPlayers: r.n, humans: [] }).restore(r.state);
        rooms.set(room.code, room);
        kick(room);
      }
    } catch (err) {
      if (err.code !== 'ENOENT') console.error('room load failed:', err?.message);
    }
    return rooms.size;
  }

  return { create, join, start, action, trade, counter, peek, subscribe, sweep, settle, load, saveNow, view: (code, token) => {
    const { room, seat, error } = find(code, token);
    return error || view(room, seat);
  }, size: () => rooms.size, _room: (code) => rooms.get(code) };
}

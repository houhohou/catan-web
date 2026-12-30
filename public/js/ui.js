import { Game, RES, RES_KO, RES_ICON, COSTS, PIPS, DEV_KO, DEV_HELP, mulberry32, fmtHand, iga } from './game.js';
import { SeafarersGame, SCENARIOS, SCENARIO_KO } from './seafarers.js';
import { ExplorersGame, EP_COSTS, EP_MOVE, EP_BOOST } from './explorers.js';
import { aiStep, aiEvaluateTrade } from './ai.js';
import { CitiesKnightsGame, COM, ALL, COM_KO, COM_ICON, CARD_KO, CARD_ICON, TRACKS, TRACK_KO, TRACK_COM, TRACK_COLOR, TRACK_LEVELS, TRACK_BONUS, CK_COSTS, KNIGHT_KO, PROGRESS, BARBARIAN_STEPS } from './cities-knights.js';
import { artDefs, tileFill, drawRoad, drawSettlement, drawCity } from './art.js';
import { rich, iconAt } from './icons.js';
import { api, openStream } from './net.js';

let ME = 0; // 내 자리. 혼자 할 때는 늘 0번, 방에서는 서버가 정해 준다.
const S = 62; // 타일 크기(px)
const SVGNS = 'http://www.w3.org/2000/svg';

const $ = (sel) => document.querySelector(sel);

function make(ns, tag, attrs, kids) {
  const el = ns ? document.createElementNS(SVGNS, tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'title' && !ns && !attrs.disabled) el.setAttribute('data-tip', String(v));
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const kid of kids.flat()) {
    if (kid === null || kid === undefined || kid === false) continue;
    if (kid instanceof Node) el.append(kid);
    else if (ns) el.append(document.createTextNode(String(kid)));
    else el.append(...rich(String(kid)));
  }
  return el;
}
const h = (tag, attrs, ...kids) => make(false, tag, attrs, kids);
const s = (tag, attrs, ...kids) => make(true, tag, attrs, kids);

const PLAYER_PALETTES = [
  { fill: '#2f90d0', dark: '#155982', light: '#85c9f1' },
  { fill: '#d94b47', dark: '#8b2825', light: '#f08b83' },
  { fill: '#ec8b24', dark: '#9c5312', light: '#ffc36c' },
  { fill: '#ece8df', dark: '#8c969c', light: '#ffffff' },
];

let game = null;
let mode = null; // 'road' | 'settlement' | 'city' (내 차례에 짓기 위해 고른 것)
let aiTimer = null;
let modalKind = null;
let spectate = false;
let selectedShip = null;
let epShip = null; // 탐험가와 해적: 움직이려고 고른 배 번호
let selectedKnight = null;
let picker = null; // 진보 카드 대상 고르기: { v | e | hx: [...], text, on(choice) }
let seen = null; // 직전 화면 상태. 바뀐 부분에만 효과(주사위, 소리, 말풍선)를 낸다.
let built = null; // 직전 화면의 말 목록. 새로 놓인 말을 찾는 데 쓴다.
let recent = { edges: [], verts: [] }; // 가장 최근에 놓인 말 (보드에 고리로 표시)
// 주사위 강조: 굴린 직후 잠깐만 크게 보여 주고, 그 뒤에는 작은 고리만 남긴다 (건설할 때 보드를 가리지 않게)
const LIT_MS = 2600;
const DICE_THROW_MS = 900; // 주사위가 굴러가 멈출 때까지
let litFrom = 0; // 이때부터 타일을 밝힌다 (주사위가 멈춘 뒤)
let litStart = null;
let litPop = false;
let diceBusyUntil = 0; // 이때까지 AI는 다음 행동을 기다린다
let litRoll = null; // 강조를 시작한 굴림 번호
let litUntil = 0;
let litTimer = null;
let chat = null; // { who, text, until }

const SAVE_KEY = 'catan-save-v1';
const SETTINGS_KEY = 'catan-settings-v1';
const SPEEDS = {
  slow: { label: '🐢 느리게', k: 1.7 },
  normal: { label: '▶ 보통', k: 1 },
  fast: { label: '⏩ 빠르게', k: 0.35 },
};
const LEVEL_KO = { easy: '쉬움', normal: '보통', hard: '어려움' };
const VARIANT_KO = { base: '오리지널', seafarers: '항해사 확장', ck: '도시와 기사', ep: '탐험가와 해적' };
const GAME_TYPES = { base: Game, seafarers: SeafarersGame, ck: CitiesKnightsGame, ep: ExplorersGame };

// localStorage 값은 믿지 않는다. 읽은 뒤 허용된 값인지 다시 확인한다.
function loadJSON(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
function saveJSON(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* 저장소를 못 쓰면 저장 없이 진행한다 */ }
}
const settings = { variant: 'base', scenario: 'shores', players: 4, level: 'normal', speed: 'normal', sound: true };
{
  const stored = loadJSON(SETTINGS_KEY) || {};
  if (VARIANT_KO[stored.variant]) settings.variant = stored.variant;
  if (SCENARIOS.includes(stored.scenario)) settings.scenario = stored.scenario;
  if (stored.players === 3 || stored.players === 4) settings.players = stored.players;
  if (LEVEL_KO[stored.level]) settings.level = stored.level;
  if (SPEEDS[stored.speed]) settings.speed = stored.speed;
  settings.sound = stored.sound !== false;
  settings.autoRoll = stored.autoRoll === true;
  if (typeof stored.nick === 'string') settings.nick = stored.nick.slice(0, 10);
}
const validSave = (save) =>
  !!save && !!VARIANT_KO[save.variant] && (save.players === 3 || save.players === 4) && !!LEVEL_KO[save.level] && typeof save.data === 'string';

// ------------------------------------------------------------ 멀티플레이 (초대 코드 방)
// 방에 들어가 있으면 게임은 서버에서 돈다. 이 화면은 서버가 보낸 판을 그대로 그리고,
// 내가 누른 행동은 서버로 보낸다. 남의 손패는 서버가 가려서 보내 준다.

const ROOM_KEY = 'catan-room-v1';
// 서버로 보낼 행동들. 방에 있을 때는 이 함수들이 판을 바꾸지 않고 보낼 목록에 쌓인다.
const REMOTE = [
  'placeSetupSettlement', 'placeSetupRoad', 'placeSetupRoute', 'roll', 'discard', 'moveRobber', 'movePirate', 'chooseThreat',
  'buildRoad', 'buildShip', 'moveShip', 'buildSettlement', 'buildCity', 'buyDev',
  'playKnight', 'playRoadBuilding', 'playYearOfPlenty', 'playMonopoly', 'bankTrade', 'respondTrade', 'claimGold', 'endTurn',
  'buildHarbor', 'buildSettler', 'boostShip', 'loadSettler', 'unloadSettler', 'landSettler', 'buyGold', 'goldTrade', // 탐험가와 해적
  'resolve', 'improve', 'buildKnight', 'activateKnight', 'promoteKnight', 'moveKnight', 'chaseRobber', 'buildWall', 'playProgress', 'discardProgress',
];
let net = null; // { code, token, seat, room, targets, busy, sending, calls, needV, lastV, status, stop }
let outbox = [];
let joinCode = (new URLSearchParams(location.search).get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);

function savedRoom() {
  const r = loadJSON(ROOM_KEY);
  return r && typeof r.code === 'string' && /^[A-Z0-9]{6}$/.test(r.code) && typeof r.token === 'string' && Number.isInteger(r.seat) ? r : null;
}

// 방 화면에서 빠진다. forget이면 이 브라우저에 적어 둔 방 정보도 지운다.
function leaveNet(forget = false) {
  if (net) {
    net.stop?.();
    net = null;
  }
  outbox = [];
  ME = 0;
  if (forget) {
    try { localStorage.removeItem(ROOM_KEY); } catch { /* 무시 */ }
  }
}

function enterRoom({ code, token, seat }) {
  leaveNet();
  clearTimeout(aiTimer);
  game = null;
  closeModal();
  saveJSON(ROOM_KEY, { code, token, seat });
  net = { code, token, seat, room: null, targets: {}, busy: false, sending: false, calls: 0, needV: 0, lastV: 0, status: 'connecting', stop: null };
  net.stop = openStream(code, token, onRoomMessage, onRoomStatus);
  $('#game').hidden = true;
  $('#start').hidden = false;
  renderStart();
}

function onRoomStatus(status, error) {
  if (!net) return;
  net.status = status;
  if (status === 'gone' || status === 'closed') {
    leaveNet(true);
    showStart();
    toast(error || '방이 닫혔습니다.');
    return;
  }
  if (game) renderBanner();
  else renderStart();
}

function onRoomMessage(msg) {
  if (!net || msg.type !== 'state') return;
  // 다른 게임의 방이면 자리를 그 게임 화면으로 넘겨 준다
  const elsewhere = { tiles: ['tiles-room-v1', 'tiles.html'], blackjack: ['bj-room-v1', 'blackjack.html'] }[msg.room.variant];
  if (elsewhere) {
    const { code, token, seat } = net;
    leaveNet(true);
    saveJSON(elsewhere[0], { code, token, seat });
    location.href = `${elsewhere[1]}?room=${code}`;
    return;
  }
  net.room = msg.room;
  net.targets = msg.targets || {};
  net.lastV = msg.v;
  net.seat = msg.seat;
  if (!net.sending && !net.calls && net.lastV >= net.needV) net.busy = false;
  if (!msg.state) return renderStart(); // 아직 대기실
  const first = !game;
  const shell = new (GAME_TYPES[msg.room.variant] || Game)({ numPlayers: msg.room.n, humans: [] });
  shell.restore(JSON.stringify(msg.state));
  for (const name of REMOTE) {
    if (typeof shell[name] === 'function') shell[name] = (_seat, ...args) => { outbox.push({ name, args }); return { ok: true }; };
  }
  game = shell;
  ME = msg.seat;
  spectate = false;
  if (first) enterGame();
  else render();
}

// 서버에 한 번 묻는다. 답이 오고 그 결과가 화면에 올 때까지는 다른 행동을 막는다.
async function netCall(path, body) {
  const me = net;
  me.busy = true;
  me.calls++;
  const r = await api(`rooms/${me.code}/${path}`, body, me.token);
  if (net !== me) return r;
  me.calls--;
  if (r.ok) me.needV = Math.max(me.needV, r.v || 0);
  else toast(r.error || '서버 오류');
  if (!me.sending && !me.calls && (!r.ok || me.lastV >= me.needV)) {
    me.busy = false;
    render();
  }
  return r;
}

// 쌓인 행동을 순서대로 서버에 보낸다
async function flushRemote() {
  if (!net || net.sending || !outbox.length) return;
  const me = net;
  me.sending = true;
  me.busy = true;
  let failed = false;
  while (outbox.length && net === me && !failed) {
    const r = await netCall('action', outbox.shift());
    if (!r.ok) {
      outbox = [];
      failed = true;
    }
  }
  if (net !== me) return;
  me.sending = false;
  if (failed || me.lastV >= me.needV) {
    me.busy = false;
    render();
  }
}

// 첩자·거상 카드: 상대의 패를 본다 (방에서는 서버에 물어본다)
function peekThen(card, q, then) {
  if (!net) return then({ progress: game.players[q].progress, hand: game.players[q].res });
  api(`rooms/${net.code}/peek`, { card, q }, net.token).then((r) => (r.ok ? then(r) : toast(r.error)));
  return undefined;
}

// 방에서의 거래: AI에게는 바로 답을 받고, 사람에게는 그 사람이 답한다
function netTradeButtons(give, get, sum, close) {
  const ready = !!(sum(give) && sum(get));
  const send = async (q) => {
    close();
    const r = await netCall('trade', { q, give, get });
    if (r.ok) toast(r.waiting ? '제안을 보냈습니다. 답을 기다립니다.' : r.accepted ? '거래가 이루어졌습니다.' : '거절했습니다. 조건을 바꿔 보세요.');
  };
  const others = game.players.map((_, i) => i).filter((i) => i !== ME);
  return [
    others.some((i) => game.players[i].isAI) ? h('button', { class: 'primary', disabled: !ready, onclick: () => send('ai') }, 'AI에게 제안') : null,
    ...others.filter((i) => !game.players[i].isAI).map((i) => h('button', { class: 'primary', disabled: !ready, onclick: () => send(i) }, `${game.name(i)}에게 제안`)),
  ];
}

async function createRoom() {
  const r = await api('rooms', { variant: settings.variant, scenario: settings.variant === 'seafarers' ? settings.scenario : undefined, players: settings.players, level: settings.level, name: settings.nick || '' });
  if (!r.ok) return toast(r.error);
  enterRoom(r);
  return undefined;
}
async function joinRoom() {
  if (joinCode.length !== 6) return toast('초대 코드 6자를 넣어 주세요.');
  const r = await api(`rooms/${joinCode}/join`, { name: settings.nick || '' });
  if (!r.ok) return toast(r.error);
  enterRoom(r);
  return undefined;
}

// 시작 화면의 "친구와 함께" 칸
function multiSection() {
  const saved = savedRoom();
  const nick = h('input', { class: 'txt', maxlength: 10, placeholder: '내 별명', value: settings.nick || '', 'aria-label': '내 별명',
    oninput: (ev) => { settings.nick = ev.target.value.slice(0, 10); saveJSON(SETTINGS_KEY, settings); } });
  const code = h('input', { class: 'txt code', maxlength: 6, placeholder: '초대 코드', value: joinCode, 'aria-label': '초대 코드', autocapitalize: 'characters', autocomplete: 'off',
    oninput: (ev) => { joinCode = ev.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); ev.target.value = joinCode; } });
  return h('div', { class: 'opt multi' },
    h('h3', {}, '친구와 함께 (초대 코드)'),
    saved ? h('button', { class: 'resume', onclick: () => enterRoom(saved) }, h('b', {}, '▶ 방으로 돌아가기'), h('small', {}, `초대 코드 ${saved.code}`)) : null,
    h('div', { class: 'row' }, nick, h('button', { onclick: createRoom }, '방 만들기')),
    h('div', { class: 'row' }, code, h('button', { onclick: joinRoom }, '코드로 들어가기')),
    h('p', { class: 'sub hint' }, '방은 위에서 고른 게임·인원·난이도로 만들어집니다. 빈자리는 AI가 채웁니다.'),
  );
}

// 대기실: 초대 코드를 보여 주고 친구를 기다린다
function renderLobby() {
  const room = net.room;
  const link = `${location.origin}/?room=${net.code}`;
  const copy = () => {
    const done = () => toast('주소를 복사했습니다.');
    const failed = () => toast('복사하지 못했습니다. 주소를 직접 골라 복사하세요.');
    if (navigator.clipboard) navigator.clipboard.writeText(link).then(done, failed);
    else failed();
  };
  $('#start-panel').replaceChildren(...[
    h('div', { class: 'lobby-code' }, h('small', {}, '초대 코드'), h('b', {}, net.code)),
    h('div', { class: 'row' },
      h('input', { class: 'txt', readonly: true, value: link, 'aria-label': '초대 주소', onclick: (ev) => ev.target.select() }),
      h('button', { onclick: copy }, '주소 복사')),
    h('p', { class: 'sub' }, room ? `${VARIANT_KO[room.variant]}${room.scenario ? ` 「${SCENARIO_KO[room.scenario] || ''}」` : ''} · ${room.n}인 · AI ${LEVEL_KO[room.level]}` : net.status === 'offline' ? '연결이 끊겼습니다. 다시 잇는 중…' : '연결하는 중…'),
    room ? h('div', { class: 'seats' }, room.seats.map((s, i) =>
      h('div', { class: 'seat' + (s ? '' : ' empty') },
        h('i', { style: `background:${PLAYER_PALETTES[i].fill}` }),
        s ? `${s.name}${i === net.seat ? ' (나)' : ''}${i === 0 ? ' · 방장' : ''}` : '빈자리 (시작하면 AI)'))) : null,
    room && net.seat === 0
      ? h('button', { class: 'primary start-go', onclick: async () => { const r = await api(`rooms/${net.code}/start`, {}, net.token); if (!r.ok) toast(r.error); } }, '게임 시작')
      : h('p', { class: 'sub' }, '방장이 시작하기를 기다리는 중…'),
    h('button', { onclick: () => { leaveNet(true); renderStart(); } }, '방에서 나가기'),
  ].filter(Boolean));
}

// ------------------------------------------------------------ 시작

function newGame(variant, n, level, seed, scenario = 'shores') {
  const GameType = GAME_TYPES[variant] || Game;
  return new GameType({ numPlayers: n, rng: seed ? mulberry32(seed) : Math.random, humans: spectate ? [] : [ME], aiLevel: level, scenario });
}

function enterGame() {
  mode = null;
  picker = null;
  selectedShip = null;
  epShip = null;
  selectedKnight = null;
  seen = null;
  built = null;
  recent = { edges: [], verts: [] };
  litRoll = null;
  litUntil = 0;
  litFrom = 0;
  diceBusyUntil = 0;
  clearTimeout(litTimer);
  clearTimeout(litStart);
  chat = null;
  closeModal();
  $('#start').hidden = true;
  $('#game').hidden = false;
  $('#dice-tray').hidden = true;
  updateTools();
  render();
  pump();
}

function startGame(n, seed, variant = 'base', level = 'normal', scenario = 'shores') {
  leaveNet();
  spectate = new URLSearchParams(location.search).has('spectate');
  game = newGame(VARIANT_KO[variant] ? variant : 'base', n, LEVEL_KO[level] ? level : 'normal', seed, SCENARIOS.includes(scenario) ? scenario : 'shores');
  enterGame();
}

function resumeGame() {
  const save = loadJSON(SAVE_KEY);
  if (!validSave(save)) return renderStart();
  leaveNet();
  spectate = false;
  try {
    game = newGame(save.variant, save.players, save.level, 0).restore(save.data);
    enterGame();
  } catch {
    game = null;
    try { localStorage.removeItem(SAVE_KEY); } catch { /* 무시 */ }
    showStart();
    toast('저장된 게임을 불러오지 못해 지웠습니다.');
  }
}

function autosave() {
  if (spectate || net) return; // 방의 게임은 서버가 보관한다
  if (game.phase === 'gameOver') {
    try { localStorage.removeItem(SAVE_KEY); } catch { /* 무시 */ }
    return;
  }
  if (game.waitingFor() !== ME) return; // 내 입력을 기다릴 때만 저장한다
  const level = game.players.find((p) => p.isAI)?.level;
  saveJSON(SAVE_KEY, { variant: game.variant, players: game.n, level: LEVEL_KO[level] ? level : 'normal', turn: game.turnNo, data: game.serialize() });
}

function showStart() {
  leaveNet(); // 방 정보는 남겨 두어 다시 들어올 수 있다
  clearTimeout(aiTimer);
  game = null;
  closeModal();
  $('#game').hidden = true;
  $('#start').hidden = false;
  renderStart();
}

function renderStart() {
  // 위쪽 게임 목록에서 지금 고른 게임을 표시한다
  document.querySelectorAll('.games a[data-variant]').forEach((a) => a.classList.toggle('here', a.dataset.variant === settings.variant));
  if (net && !game) return renderLobby();
  const seg = (key, options) =>
    h('div', { class: 'seg' }, options.map(([value, label, sub]) =>
      h('button', {
        class: settings[key] === value ? 'sel' : '',
        onclick: () => { settings[key] = value; saveJSON(SETTINGS_KEY, settings); renderStart(); },
      }, h('b', {}, label), h('small', {}, sub)),
    ));
  const save = loadJSON(SAVE_KEY);
  $('#start-panel').replaceChildren(...[
    validSave(save)
      ? h('button', { class: 'resume', onclick: resumeGame },
          h('b', {}, '▶ 이어하기'),
          h('small', {}, `${VARIANT_KO[save.variant]} · ${save.players}인 · ${LEVEL_KO[save.level]} · ${Number(save.turn) || 0}턴째`))
      : null,
    h('div', { class: 'opt' }, h('h3', {}, '게임'), h('div', { class: 'scen' }, seg('variant', [
      ['base', '🏝️ 오리지널', '기본 섬 · 승점 10점'],
      ['seafarers', '⛵ 항해사 확장', '배·해적·금광 · 승점 14점'],
      ['ck', '🏰 도시와 기사', '기사·야만인·대도시 · 승점 13점'],
      ['ep', '🧭 탐험가와 해적', '배로 새 땅 발견 · 승점 8점'],
    ]))),
    settings.variant === 'seafarers' ? h('div', { class: 'opt' }, h('h3', {}, '항해사 시나리오 (공식 지도)'), h('div', { class: 'scen' }, seg('scenario', [
      ['shores', '1. 새로운 해안으로', '큰 섬에서 작은 섬으로 · 14점'],
      ['four', '2. 네 개의 섬', '어느 섬에서든 시작 · 13점'],
      ['fog', '3. 안개 섬', '가려진 타일을 배로 발견 · 12점'],
      ['desert', '4. 사막을 건너', '사막 너머와 작은 섬 · 14점'],
    ]))) : null,
    h('div', { class: 'opt' }, h('h3', {}, '인원'), seg('players', [
      [3, '3인', '나 + AI 2명'],
      [4, '4인', '나 + AI 3명'],
    ])),
    h('div', { class: 'opt' }, h('h3', {}, 'AI 난이도'), seg('level', [
      ['easy', '쉬움', '실수가 잦음'],
      ['normal', '보통', '기본 실력'],
      ['hard', '어려움', '빈틈없는 운영'],
    ])),
    h('button', { class: 'primary start-go', onclick: () => startGame(settings.players, 0, settings.variant, settings.level, settings.scenario) }, '혼자 시작 (나 vs AI)'),
    multiSection(),
  ].filter(Boolean));
}

function updateTools() {
  $('#btn-speed').textContent = SPEEDS[settings.speed].label;
  $('#btn-sound').textContent = settings.sound ? '🔊 소리' : '🔇 소리';
}
$('#btn-speed').addEventListener('click', () => {
  const order = Object.keys(SPEEDS);
  settings.speed = order[(order.indexOf(settings.speed) + 1) % order.length];
  saveJSON(SETTINGS_KEY, settings);
  updateTools();
});
$('#btn-sound').addEventListener('click', () => {
  settings.sound = !settings.sound;
  saveJSON(SETTINGS_KEY, settings);
  updateTools();
});
$('#btn-stats').addEventListener('click', () => { if (game) openStats(); });
$('#btn-home').addEventListener('click', showStart);
$('#bank').append(...rich('🏦'), h('small', {}, '은행'));
$('#bank').addEventListener('click', () => {
  if (game && !spectate && game.phase === 'main' && game.waitingFor() === ME && !net?.busy) openBankTrade();
  else toast('내 차례에 주사위를 굴린 뒤 은행과 바꿀 수 있습니다.');
});

// ------------------------------------------------------------ 휴대폰 화면
// 좁은 화면에서는 플레이어 정보·내 손패와 건설·기록·설정을 판 귀퉁이 버튼으로 열고 닫는다.

function setSheet(name) {
  const next = document.body.dataset.sheet === name ? '' : name || '';
  if (next) document.body.dataset.sheet = next;
  else delete document.body.dataset.sheet;
  $('#m-shade').hidden = !next;
  if (next === 'log') { const list = $('#live-log-list'); if (list) list.scrollTop = list.scrollHeight; }
  hideTip();
}
$('#m-gear').addEventListener('click', () => setSheet('tools'));
$('#m-seats').append('👥', h('small', {}, '유저'));
$('#m-seats').addEventListener('click', () => setSheet('seats'));
$('#m-side').addEventListener('click', () => setSheet('side'));
$('#m-log').append('📜', h('small', {}, '기록'));
$('#m-log').addEventListener('click', () => setSheet('log'));
$('#m-shade').addEventListener('click', () => setSheet(''));
$('#btn-stats').addEventListener('click', () => setSheet(''));
$('#btn-home').addEventListener('click', () => setSheet(''));
// 건설·거래 버튼을 누르면 판이 보이게 창을 닫는다
$('#side').addEventListener('click', (ev) => {
  if (document.body.dataset.sheet === 'side' && ev.target.closest('.actions button, .dev button:not(.info)')) setSheet('');
});
document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && document.body.dataset.sheet) setSheet(''); });

// 판 아래 한 줄: 내 카드 수와 지금 누를 큰 버튼 하나
function renderMobileBar() {
  const g = game;
  const me = g.players[ME];
  const myTurn = !spectate && g.waitingFor() === ME;
  const inMain = myTurn && (g.phase === 'main' || (g.variant === 'ep' && g.phase === 'move'));
  const keys = g.variant === 'ck' ? [...RES, ...COM] : RES;
  const iconOf = (k) => RES_ICON[k] || COM_ICON[k];
  const pend = g.variant === 'ck' && myTurn && g.phase === 'pending' ? g.pendingInfo() : null;
  const main = pend?.optional
    ? h('button', { class: 'primary', onclick: () => act(() => g.resolve(ME, null)) }, '기사 안 놓기')
    : myTurn && g.phase === 'roll'
      ? h('button', { class: 'primary', onclick: () => act(() => g.roll(ME)) }, '🎲 굴리기')
      : h('button', { class: inMain ? 'primary' : '', disabled: !inMain, onclick: () => act(() => g.endTurn(ME)) }, inMain ? '⏭ 턴 종료' : spectate ? '관전 중' : '기다리는 중');
  $('#m-bar').replaceChildren(
    h('div', { class: 'm-hand', onclick: () => setSheet('side') }, keys.map((k) => h('span', { class: 'm-res' + (me.res[k] ? '' : ' zero') }, iconOf(k), h('b', {}, me.res[k])))),
    main,
    spectate ? null : autoRollButton(true),
  );
  const total = g.cards(ME);
  $('#m-side').replaceChildren(...rich('🃏'), h('small', {}, '내 패'), h('b', { class: 'n' + (total >= (g.handLimit ? g.handLimit(ME) : 7) ? ' warn' : '') }, total));
  $('#m-side').classList.toggle('go', inMain);
}

// ------------------------------------------------------------ AI 진행

function pump() {
  clearTimeout(aiTimer);
  if (net || !game || game.phase === 'gameOver') return; // 방에서는 서버가 AI를 움직인다
  const w = game.waitingFor();
  if (w < 0 || !game.players[w].isAI) return;
  const delay = (game.phase === 'roll' ? 700 : game.phase.startsWith('setup') ? 350 : 450) * SPEEDS[settings.speed].k + Math.max(0, diceBusyUntil - Date.now());
  aiTimer = setTimeout(() => {
    aiStep(game);
    render();
    pump();
  }, delay);
}

// ------------------------------------------------------------ 자동 굴리기

let autoRollTimer = null;
// 굴리기 전에 쓸 카드(기사, 연금술사)가 있으면 자동으로 굴리지 않는다.
function holdAutoRoll() {
  const g = game;
  if (g.variant === 'ck') return !!g.players[ME].progress?.includes('alchemist');
  try { return !!g.canPlayDev?.(ME, 'knight'); } catch { return false; }
}
const autoRollReady = () =>
  settings.autoRoll && !!game && !spectate && !modalKind && !net?.busy && game.phase === 'roll' && game.waitingFor() === ME && !holdAutoRoll();
function checkAutoRoll() {
  if (!autoRollReady()) {
    clearTimeout(autoRollTimer);
    autoRollTimer = null;
    return;
  }
  if (autoRollTimer) return;
  autoRollTimer = setTimeout(() => {
    autoRollTimer = null;
    if (autoRollReady()) act(() => game.roll(ME));
  }, 900 + Math.max(0, diceBusyUntil - Date.now()));
}
function toggleAutoRoll() {
  settings.autoRoll = !settings.autoRoll;
  saveJSON(SETTINGS_KEY, settings);
  toast(settings.autoRoll ? '내 차례가 되면 주사위를 자동으로 굴립니다.' : '자동 굴리기를 껐습니다.');
  render();
}
const autoRollButton = (compact) =>
  h('button', { class: 'auto-roll' + (settings.autoRoll ? ' on' : ''), 'aria-pressed': String(!!settings.autoRoll), title: '켜 두면 내 차례에 주사위를 자동으로 굴립니다.\n굴리기 전에 쓸 카드(기사, 연금술사)가 있으면 기다립니다.', onclick: toggleAutoRoll }, compact ? '자동' : settings.autoRoll ? '자동 켬' : '자동');
function rollRow(myTurn) {
  return h('div', { class: 'wide roll-row' },
    h('button', { class: 'primary', disabled: !(myTurn && game.phase === 'roll'), onclick: () => act(() => game.roll(ME)) }, '🎲 주사위 굴리기', h('small', { class: 'key' }, '스페이스')),
    spectate ? null : autoRollButton());
}

function act(fn) {
  if (net?.busy) return; // 앞선 행동의 결과를 기다리는 중
  const r = fn();
  if (!r.ok) toast(r.error);
  else {
    mode = null;
    picker = null;
    selectedShip = null;
  }
  render();
  pump();
}

// ------------------------------------------------------------ 그리기

function render() {
  if (!game) return;
  if (net) flushRemote();
  if (mode && (!(game.phase === 'main' || (game.variant === 'ep' && game.phase === 'move')) || game.waitingFor() !== ME)) mode = null;
  if (mode !== 'pick') picker = null;
  trackRecent();
  // 새로 굴렸을 때만 큰 강조를 켠다. 이어하기로 들어온 첫 화면에서는 켜지 않는다.
  let litFresh = litPop;
  litPop = false;
  if (litRoll === null) litRoll = game.rollCount;
  else if (game.rollCount !== litRoll) {
    litRoll = game.rollCount;
    const wait = still() ? 0 : DICE_THROW_MS; // 주사위가 멈춘 뒤에 나온 타일을 밝힌다
    litFrom = Date.now() + wait;
    litUntil = litFrom + LIT_MS;
    litFresh = !wait;
    clearTimeout(litTimer);
    clearTimeout(litStart);
    if (wait) litStart = setTimeout(() => { litPop = true; render(); }, wait + 20);
    litTimer = setTimeout(render, wait + LIT_MS + 50);
  }
  renderBoard(litFresh);
  effects();
  renderSide();
  renderMobileBar();
  renderSeats();
  placeBank();
  refreshTip();
  renderBanner();
  renderCkHud();
  renderLiveLog();
  autosave();
  checkAutoRoll();
  if (net?.busy) return; // 서버 답을 기다리는 동안에는 창을 새로 열지 않는다
  if (!spectate && game.phase === 'discard' && game.pendingDiscard[ME] !== undefined && !modalKind) openDiscard();
  if (!spectate && game.phase === 'gold' && game.pendingGold?.[ME] !== undefined && !modalKind) openGoldChoice();
  if (!spectate && game.phase === 'chooseThreat' && game.current === ME && !modalKind) openThreatChoice();
  if (!spectate && game.phase === 'tradeResponse' && game.pendingTrade?.to === ME && !modalKind) openAITrade();
  if (!spectate && game.variant === 'ck' && game.phase === 'pending' && game.waitingFor() === ME && !modalKind) {
    const info = game.pendingInfo();
    if (info && info.type !== 'vertex') openPending(info);
  }
  if (game.phase === 'gameOver' && modalKind !== 'over') openGameOver();
}

// 방금 놓인 도로·배·마을·도시를 찾아 둔다. 다음 말이 놓이거나 주사위를 굴리면 바뀐다.
function trackRecent() {
  const now = {
    edges: new Set([...Object.keys(game.roads), ...Object.keys(game.ships || {})]),
    verts: new Map([
      ...Object.entries(game.buildings).map(([k, b]) => [k, b.type]),
      ...Object.entries(game.knights || {}).map(([k, kn]) => [k, `knight${kn.owner}-${kn.level}`]),
    ]),
    roll: game.rollCount,
  };
  if (built) {
    const edges = [...now.edges].filter((k) => !built.edges.has(k));
    const verts = [...now.verts.keys()].filter((k) => built.verts.get(k) !== now.verts.get(k));
    if (edges.length || verts.length) recent = { edges, verts };
    else if (now.roll !== built.roll) recent = { edges: [], verts: [] };
  }
  built = now;
}

// 교차점의 추천 점수: 맞닿은 타일 숫자의 확률 점(●) 합계
function vertexPips(vk) {
  return game.board.vertices[vk].hexes.reduce((sum, id) => {
    const hex = game.board.hexes[id];
    return sum + (hex.num && hex.terrain !== 'sea' && hex.terrain !== 'desert' ? PIPS[hex.num] : 0);
  }, 0);
}

function hotspots() {
  if (!game || game.phase === 'gameOver' || spectate || game.waitingFor() !== ME || net?.busy) return {};
  if (game.variant === 'ck') {
    const ck = ckHotspots();
    if (ck) return ck;
  }
  if (game.variant === 'ep') {
    const ep = epHotspots();
    if (ep) return ep;
  }
  switch (game.phase) {
    case 'setupSettlement':
      return { v: game.legalSetupVertices(), onV: (v) => act(() => game.placeSetupSettlement(ME, v)) };
    case 'setupRoad':
      if (game.variant === 'seafarers') return { routes: game.setupRoutes(), onRoute: (x) => act(() => game.placeSetupRoute(ME, x.edge)) };
      return { e: game.setupRoads(), onE: (e) => act(() => game.placeSetupRoad(ME, e)) };
    case 'moveRobber':
      return { hx: game.board.hexes.filter((x) => x.id !== game.robber && x.terrain !== 'sea' && x.terrain !== 'fog').map((x) => x.id), onH: onRobberHex };
    case 'movePirate':
      return { hx: game.board.hexes.filter((x) => x.terrain === 'sea' && x.id !== game.pirate).map((x) => x.id), onH: onPirateHex };
    case 'roadBuilding':
      if (game.variant === 'seafarers') {
        const routes = [
          ...game.legalRoads(ME).map((edge) => ({ edge, kind: 'road' })),
          ...game.legalShips(ME).map((edge) => ({ edge, kind: 'ship' })),
        ];
        return { routes, onRoute: (x) => act(() => x.kind === 'ship' ? game.buildShip(ME, x.edge) : game.buildRoad(ME, x.edge)) };
      }
      return { e: game.legalRoads(ME), onE: (e) => act(() => game.buildRoad(ME, e)) };
    case 'main':
      if (mode === 'road') return { e: game.legalRoads(ME), onE: (e) => act(() => game.buildRoad(ME, e)) };
      if (mode === 'ship') return { routes: game.legalShips(ME).map((edge) => ({ edge, kind: 'ship' })), onRoute: (x) => act(() => game.buildShip(ME, x.edge)) };
      if (mode === 'moveShipSource') return { routes: game.movableShips(ME).map((edge) => ({ edge, kind: 'move' })), onRoute: (x) => { selectedShip = x.edge; mode = 'moveShipTarget'; render(); } };
      if (mode === 'moveShipTarget') return { routes: game.legalShipDestinations(ME, selectedShip).map((edge) => ({ edge, kind: 'ship' })), onRoute: (x) => act(() => game.moveShip(ME, selectedShip, x.edge)) };
      if (mode === 'settlement') return { v: game.legalSettlements(ME), onV: (v) => act(() => game.buildSettlement(ME, v)) };
      if (mode === 'city') return { v: game.legalCities(ME), onV: (v) => act(() => game.buildCity(ME, v)) };
      return {};
    default:
      return {};
  }
}

// 탐험가와 해적: 누를 수 있는 곳
function epHotspots() {
  const g = game;
  if (g.phase !== 'main' && g.phase !== 'move') return null;
  const main = g.phase === 'main';
  if (main && mode === 'road') return { e: g.legalRoads(ME), onE: (e) => act(() => g.buildRoad(ME, e)) };
  if (main && mode === 'settlement') return { v: g.legalSettlements(ME), onV: (v) => act(() => g.buildSettlement(ME, v)) };
  if (main && mode === 'harbor') return { v: g.legalHarbors(ME), onV: (v) => act(() => g.buildHarbor(ME, v)) };
  if (main && mode === 'epShip') return { routes: g.legalShipSpots(ME).map((edge) => ({ edge, kind: 'ship' })), onRoute: (x) => act(() => g.buildShip(ME, x.edge)) };
  if (main && mode === 'settler') {
    const spots = g.settlerSpots(ME);
    return {
      v: spots.harbors, onV: (v) => act(() => g.buildSettler(ME, v)),
      routes: spots.ships.map((id) => ({ edge: g.ship(id).edge, kind: 'move', id })), onRoute: (x) => act(() => g.buildSettler(ME, x.id)),
    };
  }
  if (mode !== 'epMove') return {};
  const ship = g.ship(epShip);
  if (!ship || ship.owner !== ME) {
    return { routes: g.movableShips(ME).map((id) => ({ edge: g.ship(id).edge, kind: 'move', id })), onRoute: (x) => { epShip = x.id; render(); } };
  }
  const land = g.landSpots(ship.id);
  const load = g.canLoad(ship.id);
  const unload = g.canUnload(ship.id);
  return {
    routes: [...g.shipMoves(ship.id).keys()].map((edge) => ({ edge, kind: 'ship' })),
    onRoute: (x) => epAct(() => g.moveShip(ME, ship.id, x.edge)),
    v: [...land, ...(load ? [load] : []), ...unload],
    onV: (v) => epAct(() => (land.includes(v) ? g.landSettler(ME, ship.id, v) : v === load ? g.loadSettler(ME, ship.id) : g.unloadSettler(ME, ship.id, v))),
  };
}
// 배를 움직인 뒤에도 그 배가 더 할 일이 있으면 계속 고른 채로 둔다
function epAct(fn) {
  const keep = epShip;
  act(fn);
  if (game && game.variant === 'ep' && game.waitingFor() === ME && game.movableShips(ME).includes(keep)) {
    mode = 'epMove';
    epShip = keep;
    render();
  } else {
    epShip = null;
  }
}

// 도시와 기사: 누를 수 있는 곳
function ckHotspots() {
  const g = game;
  if (g.phase === 'pending') {
    const info = g.pendingInfo();
    return info?.type === 'vertex' ? { v: info.options, onV: (v) => act(() => g.resolve(ME, v)) } : {};
  }
  if (g.phase !== 'main') return null;
  if (mode === 'pick' && picker) return { v: picker.v, e: picker.e, hx: picker.hx, onV: picker.on, onE: picker.on, onH: picker.on };
  switch (mode) {
    case 'knight': return { v: g.knightSpots(ME), onV: (v) => act(() => g.buildKnight(ME, v)) };
    case 'activate': return { v: g.ownKnights(ME).filter((v) => !g.knights[v].active), onV: (v) => act(() => g.activateKnight(ME, v)) };
    case 'promote': return { v: g.ownKnights(ME).filter((v) => g.canPromote(ME, v)), onV: (v) => act(() => g.promoteKnight(ME, v)) };
    case 'wall': return { v: g.wallSpots(ME), onV: (v) => act(() => g.buildWall(ME, v)) };
    case 'chase': return { v: g.chaseSpots(ME), onV: (v) => act(() => g.chaseRobber(ME, v)) };
    case 'knightFrom': return { v: g.ownKnights(ME).filter((v) => g.knightMoves(ME, v).length), onV: (v) => { selectedKnight = v; mode = 'knightTo'; render(); } };
    case 'knightTo': return { v: g.knightMoves(ME, selectedKnight), onV: (v) => act(() => g.moveKnight(ME, selectedKnight, v)) };
    default: return null;
  }
}

function renderBoard(litFresh = false) {
  const svg = $('#board');
  svg.replaceChildren();
  const B = game.board;
  const hot = hotspots();
  const seaMap = game.variant === 'seafarers' || game.variant === 'ep'; // 바다까지 타일로 깔린 큰 지도
  if (seaMap) {
    const xs = B.hexes.map((hex) => hex.x * S);
    const ys = B.hexes.map((hex) => hex.y * S);
    const pad = S * 2.15;
    const minX = Math.min(...xs) - pad;
    const minY = Math.min(...ys) - pad;
    svg.setAttribute('viewBox', `${minX} ${minY} ${Math.max(...xs) - Math.min(...xs) + pad * 2} ${Math.max(...ys) - Math.min(...ys) + pad * 2}`);
  } else {
    svg.setAttribute('viewBox', '-425 -384 850 768');
  }
  const P = (v) => [v.x * S, v.y * S];

  // 타일 그림이 육각형 밖으로 삐져나오지 않게 자르는 틀
  const hexAt = (cx, cy, radius) => [0, 1, 2, 3, 4, 5].map((i) => {
    const a = ((60 * i - 30) * Math.PI) / 180;
    return `${cx + Math.cos(a) * radius},${cy + Math.sin(a) * radius}`;
  }).join(' ');
  svg.append(s('defs', {}, s('clipPath', { id: 'hexclip' }, s('polygon', { points: hexAt(0, 0, S - 1.5) })), artDefs()));
  // 그림은 defs에 한 번만 그려 두고 타일마다 찍는다. 옆 타일과 달라 보이게 번갈아 좌우를 뒤집는다.
  const drawArt = (terrain, cx, cy, flip = false) => {
    const art = s('g', { transform: `translate(${cx},${cy})${flip ? ' scale(-1,1)' : ''}`, 'clip-path': 'url(#hexclip)', 'pointer-events': 'none', class: 'terrain-art' });
    art.append(s('use', { href: `#art-${terrain}` }));
    svg.append(art);
  };

  // 오리지널: 실제 보드처럼 섬 둘레를 바다 타일로 두른다 (장식용, 규칙과 무관)
  if (!seaMap) {
    for (let q = -3; q <= 3; q++) {
      for (let r = -3; r <= 3; r++) {
        if (Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) !== 3) continue;
        const cx = Math.sqrt(3) * (q + r / 2) * S;
        const cy = 1.5 * r * S;
        svg.append(s('polygon', { points: hexAt(cx, cy, S), fill: tileFill('sea'), stroke: '#2a7ea2', 'stroke-width': 2, 'stroke-linejoin': 'round', 'pointer-events': 'none' }));
        drawArt('sea', cx, cy, (q + r) % 2 !== 0);
      }
    }
  }

  // 타일
  for (const hex of B.hexes) {
    const pts = hex.vertices.map((key) => P(B.vertices[key]).join(',')).join(' ');
    const cx = hex.x * S;
    const cy = hex.y * S;
    svg.append(s('polygon', {
      points: pts,
      fill: hex.terrain === 'fog' ? '#f3efe2' : hex.terrain === 'unknown' ? '#bfe0ea' : tileFill(hex.terrain),
      stroke: '#f1e2b6',
      'stroke-width': 2.6,
      'stroke-linejoin': 'round',
      class: 'board-tile',
    }));
    if (hex.terrain === 'fog') {
      svg.append(s('text', { x: cx, y: cy + 14, 'text-anchor': 'middle', 'font-size': 40, 'font-weight': 800, fill: '#8d8672', 'data-tip': '가려진 타일\n내 배나 도로가 이 타일의 꼭짓점에 닿으면 뒤집힙니다.\n땅이면 그 자원 1장을 받습니다. 바다일 수도 있습니다.' }, '?'));
      continue;
    }
    if (hex.terrain === 'unknown') {
      // 탐험가와 해적: 가려진 타일. 북쪽은 초록 달, 남쪽은 주황 해.
      const north = hex.area === 'north';
      svg.append(
        s('circle', { cx, cy, r: 19, fill: north ? '#3f9b4b' : '#e58a1f', stroke: north ? '#22602b' : '#9a5208', 'stroke-width': 2.2, 'data-tip': `가려진 타일 (${north ? '북쪽' : '남쪽'})\n내 배의 끝이 이 타일의 꼭짓점을 가리키면 뒤집힙니다.\n땅이면 그 자원 1장을, 바다면 금화 2개를 받습니다.\n발견한 배는 그 턴에 더 움직이지 못합니다.` }),
        s('text', { x: cx, y: cy + 7, 'text-anchor': 'middle', 'font-size': 20, 'pointer-events': 'none' }, north ? '🌙' : '☀'),
      );
      continue;
    }
    drawArt(hex.terrain, cx, cy, hex.id % 2 === 1);
    if (hex.num) {
      const red = hex.num === 6 || hex.num === 8;
      svg.append(
        s('circle', { cx, cy: cy + 4, r: 18, fill: '#f8e9bd', stroke: '#4d3820', 'stroke-width': 2.2, 'data-tip': `숫자 ${hex.num}\n주사위 합이 ${hex.num}이면 이 타일에 닿은 마을·도시가 ${hex.terrain === 'gold' ? '원하는 자원' : RES_KO[hex.res] || '자원'}을 받습니다.\n36번에 ${PIPS[hex.num]}번꼴로 나옵니다. 아래 점이 많을수록 자주 나옵니다.` }),
        s('circle', { cx, cy: cy + 4, r: 14.5, fill: 'none', stroke: '#b79b62', 'stroke-width': 1, 'stroke-dasharray': '2 3' }),
        s('text', { x: cx, y: cy + 9, 'text-anchor': 'middle', 'font-size': 17, 'font-weight': 800, fill: red ? '#c62828' : '#21170d' }, hex.num),
        s('text', { x: cx, y: cy + 18, 'text-anchor': 'middle', 'font-size': 7, 'font-weight': 700, fill: red ? '#c62828' : '#4b371d' }, '•'.repeat(PIPS[hex.num])),
      );
    }
  }

  // 항구 (모든 타일 위에 그린다. 바다 타일이 항구를 덮지 않게)
  for (const port of B.ports) {
    const mx = port.x * S;
    const my = port.y * S;
    const center = B.mainCenter || { x: 0, y: 0 };
    // 섬이 여럿인 지도는 항구마다 바다 쪽 방향이 적혀 있다
    const dx = port.dx ?? port.x - center.x;
    const dy = port.dy ?? port.y - center.y;
    const len = Math.hypot(dx, dy) || 1;
    const lx = mx + (dx / len) * S * 0.62;
    const ly = my + (dy / len) * S * 0.62;
    const [ax, ay] = P(B.vertices[port.a]);
    const [bx, by] = P(B.vertices[port.b]);
    svg.append(
      s('line', { x1: ax, y1: ay, x2: lx, y2: ly, stroke: '#f0dfaa', 'stroke-width': 3, 'stroke-linecap': 'round' }),
      s('line', { x1: bx, y1: by, x2: lx, y2: ly, stroke: '#f0dfaa', 'stroke-width': 3, 'stroke-linecap': 'round' }),
      s('circle', { cx: lx, cy: ly, r: 18, fill: '#f7e8b8', stroke: '#5e4425', 'stroke-width': 2.3, 'data-tip': port.type === 'any' ? '항구 3:1\n줄로 이어진 두 자리에 마을이나 도시를 지으면, 같은 자원 3장을 다른 자원 1장으로 바꿀 수 있습니다.' : `${RES_KO[port.type]} 항구 2:1\n줄로 이어진 두 자리에 마을이나 도시를 지으면, ${RES_KO[port.type]} 2장을 다른 자원 1장으로 바꿀 수 있습니다.` }),
      s('path', { d: `M${lx - 11} ${ly - 7} Q${lx} ${ly - 15} ${lx + 11} ${ly - 7}`, fill: 'none', stroke: '#fff8df', 'stroke-width': 2, 'stroke-linecap': 'round' }),
    );
    if (port.type === 'any') {
      svg.append(s('text', { x: lx, y: ly + 4, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, fill: '#333' }, '3:1'));
    } else {
      svg.append(
        s('text', { x: lx, y: ly - 1, 'text-anchor': 'middle', 'font-size': 10, 'font-weight': 700, fill: '#333' }, '2:1'),
        iconAt(port.type, lx - 7.5, ly + 1, 15),
      );
    }
  }

  // 방금 주사위로 자원을 낸 타일 표시 (다음 굴림 전까지)
  if (game.dice && game.lastProduction && Date.now() >= litFrom) {
    const lit = new Set(game.lastProduction.hexes);
    const ptsOf = (hex) => hex.vertices.map((key) => P(B.vertices[key]).join(',')).join(' ');
    // 굴린 직후에만 크게 강조한다. 건설·이동 자리를 고르는 중에는 바로 끈다.
    const strong = Date.now() < litUntil && !mode && !Object.keys(hot).length;
    if (!strong) {
      for (const id of lit) {
        const hex = B.hexes[id];
        if (hex) svg.append(s('circle', { cx: hex.x * S, cy: hex.y * S + 4, r: 21, fill: 'none', stroke: '#ff7a1a', 'stroke-width': 3, 'pointer-events': 'none' }));
      }
    }
    // 나머지 타일은 어둡게 눌러서, 자원을 낸 타일만 밝게 남긴다
    if (strong && lit.size) {
      for (const hex of B.hexes) {
        if (!lit.has(hex.id)) svg.append(s('polygon', { points: ptsOf(hex), fill: 'rgba(18, 12, 6, 0.42)', 'pointer-events': 'none' }));
      }
    }
    for (const id of strong ? lit : []) {
      const hex = B.hexes[id];
      if (!hex) continue;
      const cx = hex.x * S;
      const cy = hex.y * S + 4;
      const red = hex.num === 6 || hex.num === 8;
      svg.append(
        // 짙은 테두리 위에 흰 테두리: 밝은 타일에서도 어두운 타일에서도 보인다
        s('polygon', { points: ptsOf(hex), fill: 'none', stroke: '#1b120a', 'stroke-width': 10, 'stroke-linejoin': 'round', 'pointer-events': 'none' }),
        s('polygon', { points: ptsOf(hex), fill: 'none', stroke: '#ffffff', 'stroke-width': 5, 'stroke-linejoin': 'round', 'pointer-events': 'none', class: 'lit-edge' }),
        // 숫자 토큰을 크게 다시 그린다
        s('g', { class: litFresh ? 'lit-token' : null, 'pointer-events': 'none', style: `transform-origin:${cx}px ${cy}px` },
          s('circle', { cx, cy, r: 27, fill: '#1b120a' }),
          s('circle', { cx, cy, r: 24, fill: '#ff7a1a' }),
          s('circle', { cx, cy, r: 19.5, fill: '#fffbe8', stroke: '#1b120a', 'stroke-width': 1.5 }),
          s('text', { x: cx, y: cy + 7.5, 'text-anchor': 'middle', 'font-size': 22, 'font-weight': 900, fill: red ? '#c62828' : '#1b120a' }, hex.num),
        ),
      );
    }
  }

  // 도둑이 막은 타일: 숫자 토큰을 흐리게 하고 빗금을 긋는다
  if (B.hexes[game.robber]) {
    const hex = B.hexes[game.robber];
    if (hex.num) {
      const cx = hex.x * S;
      const cy = hex.y * S + 4;
      svg.append(
        s('circle', { cx, cy, r: 19, fill: 'rgba(40, 30, 22, 0.62)', 'pointer-events': 'none' }),
        s('line', { x1: cx - 12, y1: cy + 12, x2: cx + 12, y2: cy - 12, stroke: '#e5392f', 'stroke-width': 4, 'stroke-linecap': 'round', 'pointer-events': 'none' }),
      );
    }
  }

  // 방금 놓인 도로·배 아래에 밝은 띠
  for (const ek of recent.edges) {
    const E = B.edges[ek];
    if (!E) continue;
    const [ax, ay] = P(B.vertices[E.a]);
    const [bx, by] = P(B.vertices[E.b]);
    svg.append(
      s('line', { x1: ax, y1: ay, x2: bx, y2: by, stroke: '#1b120a', 'stroke-width': 21, 'stroke-linecap': 'round', opacity: 0.55, 'pointer-events': 'none' }),
      s('line', { x1: ax, y1: ay, x2: bx, y2: by, stroke: '#ffffff', 'stroke-width': 17, 'stroke-linecap': 'round', class: 'recent-mark', 'pointer-events': 'none' }),
    );
  }

  // 도둑
  if (B.hexes[game.robber]) {
    const hex = B.hexes[game.robber];
    const rx = hex.x * S - 25;
    const ry = hex.y * S + 20;
    svg.append(s('g', { class: 'robber-piece', 'data-tip': '도둑\n도둑이 선 타일은 자원을 내지 못합니다.\n7이 나오거나 기사를 쓰면 다른 타일로 옮기고, 그 타일에 닿은 상대의 카드 1장을 가져옵니다.' },
      s('circle', { cx: rx, cy: ry - 9, r: 6, fill: '#30343a', stroke: '#111', 'stroke-width': 1.5 }),
      s('path', { d: `M${rx - 9} ${ry + 13} Q${rx - 7} ${ry - 4} ${rx} ${ry - 4} Q${rx + 7} ${ry - 4} ${rx + 9} ${ry + 13} Z`, fill: '#42474f', stroke: '#111', 'stroke-width': 2, 'stroke-linejoin': 'round' }),
      s('circle', { cx: rx + 9, cy: ry + 4, r: 5, fill: '#8c693e', stroke: '#432f1b', 'stroke-width': 1.3 }),
    ));
  }

  // 해적
  if (game.variant === 'seafarers') {
    const hex = B.hexes[game.pirate];
    const px = hex.x * S;
    const py = hex.y * S;
    svg.append(s('g', { class: 'pirate-piece', 'data-tip': '해적\n해적이 있는 바다 둘레에는 배를 놓거나 옮길 수 없습니다.\n옮길 때 그 바다에 배가 있는 상대의 카드 1장을 가져옵니다.' },
      s('path', { d: `M${px - 19} ${py + 7} Q${px} ${py + 17} ${px + 19} ${py + 7} L${px + 14} ${py + 15} Q${px} ${py + 22} ${px - 14} ${py + 15} Z`, fill: '#28343c', stroke: '#101820', 'stroke-width': 2 }),
      s('line', { x1: px, y1: py + 8, x2: px, y2: py - 18, stroke: '#172027', 'stroke-width': 2.5 }),
      s('path', { d: `M${px + 1} ${py - 17} L${px + 16} ${py - 8} L${px + 1} ${py - 4} Z`, fill: '#f0e1b6', stroke: '#172027', 'stroke-width': 1.5 }),
      s('text', { x: px + 7, y: py - 7, 'text-anchor': 'middle', 'font-size': 8 }, '☠'),
    ));
  }

  // 도로
  for (const [ek, owner] of Object.entries(game.roads)) {
    const E = B.edges[ek];
    const [ax, ay] = P(B.vertices[E.a]);
    const [bx, by] = P(B.vertices[E.b]);
    const x1 = ax + (bx - ax) * 0.12;
    const y1 = ay + (by - ay) * 0.12;
    const x2 = ax + (bx - ax) * 0.88;
    const y2 = ay + (by - ay) * 0.88;
    drawRoad(svg, x1, y1, x2, y2, PLAYER_PALETTES[owner]);
  }

  // 배
  for (const [ek, owner] of Object.entries(game.ships || {})) {
    const E = B.edges[ek];
    const [ax, ay] = P(B.vertices[E.a]);
    const [bx, by] = P(B.vertices[E.b]);
    const x1 = ax + (bx - ax) * 0.2;
    const y1 = ay + (by - ay) * 0.2;
    const x2 = ax + (bx - ax) * 0.8;
    const y2 = ay + (by - ay) * 0.8;
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    const angle = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
    const palette = PLAYER_PALETTES[owner];
    svg.append(
      s('line', { x1, y1, x2, y2, stroke: palette.dark, 'stroke-width': 2, 'stroke-dasharray': '3 4', opacity: 0.65 }),
      s('g', { transform: `translate(${mx},${my}) rotate(${angle})`, class: 'ship-piece', 'pointer-events': 'none' },
        s('path', { d: 'M-22 5 Q0 14 22 5 L16 12 Q0 20 -16 12 Z', fill: palette.dark, stroke: '#172027', 'stroke-width': 1.8, 'stroke-linejoin': 'round' }),
        s('line', { x1: 0, y1: 7, x2: 0, y2: -19, stroke: '#3b2b20', 'stroke-width': 2.5, 'stroke-linecap': 'round' }),
        s('path', { d: 'M1 -18 L17 -6 L1 -2 Z', fill: palette.fill, stroke: palette.dark, 'stroke-width': 1.5, 'stroke-linejoin': 'round' }),
        s('path', { d: 'M-1 -15 L-12 -7 L-1 -4 Z', fill: palette.light, stroke: palette.dark, 'stroke-width': 1.2, 'stroke-linejoin': 'round' }),
      ),
    );
  }

  // 탐험가와 해적: 배 (한 바닷길에 두 척까지. 두 척이면 나란히 둔다)
  for (const ship of game.fleet || []) {
    const E = B.edges[ship.edge];
    const [ax, ay] = P(B.vertices[E.a]);
    const [bx, by] = P(B.vertices[E.b]);
    const same = game.fleet.filter((x) => x.edge === ship.edge);
    const side = same.length > 1 ? (same.indexOf(ship) === 0 ? -1 : 1) : 0;
    const len = Math.hypot(bx - ax, by - ay) || 1;
    const mx = (ax + bx) / 2 + (-(by - ay) / len) * 13 * side;
    const my = (ay + by) / 2 + ((bx - ax) / len) * 13 * side;
    let angle = (Math.atan2(by - ay, bx - ax) * 180) / Math.PI;
    if (angle > 90 || angle < -90) angle += 180; // 돛이 아래로 뒤집히지 않게
    const palette = PLAYER_PALETTES[ship.owner];
    const left = EP_MOVE + (ship.boosted ? EP_BOOST : 0) - ship.used;
    const tip = `${game.name(ship.owner)}의 배${ship.cargo === 'settler' ? ' (개척자를 실음)' : ' (빈 배)'}\n한 턴에 바닷길 ${EP_MOVE}칸을 움직입니다. 양모 1장으로 ${EP_BOOST}칸 더 갑니다.${ship.owner === game.current ? `\n이번 턴 남은 이동 ${Math.max(0, left)}칸` : ''}${ship.cargo === 'settler' ? '\n배 끝이 땅을 가리키면 개척자를 내려 마을을 세웁니다.' : ''}`;
    const piece = s('g', { transform: `translate(${mx},${my}) rotate(${angle})`, class: 'ship-piece ep-ship', 'data-tip': tip },
      ship.id === epShip && mode === 'epMove' ? s('ellipse', { cx: 0, cy: 0, rx: 30, ry: 24, fill: 'rgba(255,235,59,0.35)', stroke: '#ffeb3b', 'stroke-width': 3 }) : null,
      s('path', { d: 'M-22 5 Q0 14 22 5 L16 12 Q0 20 -16 12 Z', fill: palette.dark, stroke: '#172027', 'stroke-width': 1.8, 'stroke-linejoin': 'round' }),
      s('line', { x1: 0, y1: 7, x2: 0, y2: -19, stroke: '#3b2b20', 'stroke-width': 2.5, 'stroke-linecap': 'round' }),
      s('path', { d: 'M1 -18 L17 -6 L1 -2 Z', fill: palette.fill, stroke: palette.dark, 'stroke-width': 1.5, 'stroke-linejoin': 'round' }),
      s('path', { d: 'M-1 -15 L-12 -7 L-1 -4 Z', fill: palette.light, stroke: palette.dark, 'stroke-width': 1.2, 'stroke-linejoin': 'round' }),
    );
    if (ship.cargo === 'settler') {
      // 개척자: 배 위의 작은 사람
      piece.append(
        s('circle', { cx: -9, cy: -1, r: 4.2, fill: '#fff3d6', stroke: '#2a1f16', 'stroke-width': 1.3 }),
        s('path', { d: 'M-14 9 Q-14 3 -9 3 Q-4 3 -4 9 Z', fill: palette.fill, stroke: '#2a1f16', 'stroke-width': 1.3, 'stroke-linejoin': 'round' }),
      );
    }
    svg.append(piece);
  }

  // 도시와 기사: 상인
  if (game.merchant) {
    const hex = B.hexes[game.merchant.hex];
    const mx = hex.x * S + 27;
    const my = hex.y * S + 22;
    svg.append(s('g', { 'pointer-events': 'none' },
      s('circle', { cx: mx, cy: my, r: 11, fill: '#fff3c4', stroke: PLAYER_PALETTES[game.merchant.owner].fill, 'stroke-width': 3.5 }),
      s('circle', { cx: mx, cy: my, r: 12.8, fill: 'none', stroke: '#2a1f16', 'stroke-width': 1.2 }),
      s('text', { x: mx, y: my + 4.5, 'text-anchor': 'middle', 'font-size': 12 }, '💰'),
    ));
  }

  // 마을, 도시
  for (const [vk, b] of Object.entries(game.buildings)) {
    const [x, y] = P(B.vertices[vk]);
    const palette = PLAYER_PALETTES[b.owner];
    const metro = game.metroAt ? game.metroAt(vk) : null;
    if (metro) {
      // 대도시: 발전 색 받침
      svg.append(s('g', { transform: `translate(${x},${y})`, 'pointer-events': 'none' },
        s('path', { d: 'M-27 15 V-10 Q-27 -30 0 -32 Q27 -30 27 -10 V15 Z', fill: TRACK_COLOR[metro], stroke: '#2a1f16', 'stroke-width': 1.6, 'stroke-linejoin': 'round' }),
        s('path', { d: 'M-23 12 V-9 Q-23 -26 0 -28 Q23 -26 23 -9 V12 Z', fill: '#fff6d8', opacity: 0.55 }),
      ));
    }
    if (game.walls?.[vk]) {
      // 성벽: 도시 발치의 돌담
      svg.append(s('g', { transform: `translate(${x},${y})`, 'pointer-events': 'none' },
        s('path', { d: 'M-26 17 V7 h6 v3 h5 v-3 h6 v3 h5 v-3 h8 v3 h5 v-3 h6 v3 h5 v-3 h6 V17 Z', fill: '#a9a297', stroke: '#2a1f16', 'stroke-width': 1.3, 'stroke-linejoin': 'round' }),
        s('path', { d: 'M-26 13 H26 M-14 13 V17 M0 13 V17 M14 13 V17', fill: 'none', stroke: '#2a1f16', 'stroke-width': 0.7, opacity: 0.6 }),
      ));
    }
    const piece = s('g', { transform: `translate(${x},${y})`, class: `building-piece ${b.type}`, 'pointer-events': 'none' });
    if (b.type === 'harbor') {
      // 항구 마을: 물 위의 부두에 선 마을
      svg.append(s('g', { transform: `translate(${x},${y})`, 'data-tip': `${game.name(b.owner)}의 항구 마을 (승점 2점)\n자원은 마을처럼 1장만 받습니다.\n옆 바닷길에 배를 짓고, 개척자를 이곳에 두었다가 배에 태웁니다.${b.basin === 'settler' ? '\n지금 개척자 1명이 기다립니다.' : ''}` },
        s('ellipse', { cx: 0, cy: 12, rx: 25, ry: 9, fill: '#7fc4dc', stroke: '#1f5f7a', 'stroke-width': 1.6 }),
        s('path', { d: 'M-23 9 H23 V15 H-23 Z', fill: '#9a6b3c', stroke: '#2a1f16', 'stroke-width': 1.3, 'stroke-linejoin': 'round' }),
        s('path', { d: 'M-15 15 V20 M0 15 V20 M15 15 V20', stroke: '#2a1f16', 'stroke-width': 2, 'stroke-linecap': 'round' }),
      ));
    }
    if (b.type === 'city') drawCity(piece, palette);
    else drawSettlement(piece, palette);
    svg.append(piece);
    if (b.type === 'harbor') {
      svg.append(s('text', { x: x + 19, y: y - 12, 'text-anchor': 'middle', 'font-size': 15, 'pointer-events': 'none' }, '⚓'));
      if (b.basin === 'settler') {
        svg.append(s('g', { transform: `translate(${x - 21},${y - 6})`, 'pointer-events': 'none' },
          s('circle', { cx: 0, cy: -6, r: 4.6, fill: '#fff3d6', stroke: '#2a1f16', 'stroke-width': 1.4 }),
          s('path', { d: 'M-6 6 Q-6 -1 0 -1 Q6 -1 6 6 Z', fill: palette.fill, stroke: '#2a1f16', 'stroke-width': 1.4, 'stroke-linejoin': 'round' }),
        ));
      }
    }
    if (metro) {
      svg.append(s('path', { transform: `translate(${x},${y - 46})`, d: 'M-8 5 L-9 -4 L-4 0 L0 -6 L4 0 L9 -4 L8 5 Z', fill: '#ffd23f', stroke: '#2a1f16', 'stroke-width': 1.2, 'stroke-linejoin': 'round', 'pointer-events': 'none' }));
    }
  }

  // 도시와 기사: 기사 (깨어 있으면 제 색, 잠들면 어두운 색)
  for (const [vk, k] of Object.entries(game.knights || {})) {
    const [x, y] = P(B.vertices[vk]);
    const pal = PLAYER_PALETTES[k.owner];
    const piece = s('g', { transform: `translate(${x},${y})`, class: 'knight-piece', 'data-tip': `${game.name(k.owner)}의 ${KNIGHT_KO[k.level]} (힘 ${k.level})\n${k.active ? '깨어 있습니다. 야만인을 막는 힘에 들어갑니다.' : '잠들어 있습니다. 곡물 1장으로 깨워야 힘을 씁니다.'}\n위의 노란 점이 단계입니다.` },
      s('ellipse', { cx: 1, cy: 11, rx: 12, ry: 3.2, fill: '#000', opacity: 0.3 }),
      k.active ? s('circle', { cx: 0, cy: 0, r: 15.5, fill: 'none', stroke: '#ffd23f', 'stroke-width': 3 }) : null,
      s('circle', { cx: 0, cy: 0, r: 12, fill: k.active ? pal.fill : '#5d554b', stroke: '#2a1f16', 'stroke-width': 1.5 }),
      k.active ? null : s('circle', { cx: 0, cy: 0, r: 9.6, fill: 'none', stroke: pal.fill, 'stroke-width': 2.4 }),
      s('text', { x: 0, y: 5.5, 'text-anchor': 'middle', 'font-size': 15, 'font-weight': 700, fill: k.active ? '#1b120a' : '#e9e2d4' }, '♞'),
    );
    for (let i = 0; i < k.level; i++) {
      piece.append(s('circle', { cx: (i - (k.level - 1) / 2) * 7.5, cy: -15.5, r: 3.2, fill: '#ffd23f', stroke: '#2a1f16', 'stroke-width': 1 }));
    }
    svg.append(piece);
  }

  // 방금 놓인 마을·도시 둘레에 고리
  for (const vk of recent.verts) {
    if (!game.buildings[vk] && !game.knights?.[vk]) continue;
    const [x, y] = P(B.vertices[vk]);
    svg.append(
      s('circle', { cx: x, cy: y - 3, r: 27, fill: 'none', stroke: '#1b120a', 'stroke-width': 6.5, 'pointer-events': 'none' }),
      s('circle', { cx: x, cy: y - 3, r: 27, fill: 'none', stroke: '#ffffff', 'stroke-width': 3.5, class: 'recent-mark', 'pointer-events': 'none' }),
    );
  }

  // 누를 수 있는 곳
  for (const hid of hot.hx || []) {
    const hex = B.hexes[hid];
    const pts = hex.vertices.map((k) => P(B.vertices[k]).join(',')).join(' ');
    svg.append(s('polygon', { points: pts, fill: 'rgba(255,235,59,0.28)', stroke: '#ffeb3b', 'stroke-width': 2, class: 'hot', onclick: () => hot.onH(hid) }));
  }
  for (const route of hot.routes || []) {
    const E = B.edges[route.edge];
    const [ax, ay] = P(B.vertices[E.a]);
    const [bx, by] = P(B.vertices[E.b]);
    const color = route.kind === 'road' ? '#ffb300' : route.kind === 'move' ? '#e040fb' : '#4dd0e1';
    svg.append(
      s('line', { x1: ax, y1: ay, x2: bx, y2: by, stroke: color, 'stroke-width': 9, 'stroke-linecap': 'round', opacity: 0.85, 'pointer-events': 'none' }),
      s('line', { x1: ax, y1: ay, x2: bx, y2: by, stroke: 'transparent', 'stroke-width': 24, 'stroke-linecap': 'round', class: 'hot', onclick: () => hot.onRoute(route) }),
    );
  }
  for (const ek of hot.e || []) {
    const E = B.edges[ek];
    const [ax, ay] = P(B.vertices[E.a]);
    const [bx, by] = P(B.vertices[E.b]);
    svg.append(
      s('line', { x1: ax, y1: ay, x2: bx, y2: by, stroke: '#ffeb3b', 'stroke-width': 8, 'stroke-linecap': 'round', opacity: 0.75, 'pointer-events': 'none' }),
      s('line', { x1: ax, y1: ay, x2: bx, y2: by, stroke: 'transparent', 'stroke-width': 22, 'stroke-linecap': 'round', class: 'hot', onclick: () => hot.onE(ek) }),
    );
  }
  // 시작할 때 마을 자리에는 추천 점수(확률 점 합계)를 적는다. 가장 좋은 자리는 주황 테두리.
  const showPips = game.phase === 'setupSettlement';
  const bestPips = showPips ? Math.max(0, ...(hot.v || []).map(vertexPips)) : 0;
  for (const vk of hot.v || []) {
    const [x, y] = P(B.vertices[vk]);
    const pips = showPips ? vertexPips(vk) : 0;
    const best = showPips && pips === bestPips;
    svg.append(s('circle', { cx: x, cy: y, r: showPips ? 13 : 12, fill: showPips ? '#fff6c2' : 'rgba(255,235,59,0.6)', stroke: best ? '#ff6a00' : showPips ? '#1b120a' : '#fff', 'stroke-width': best ? 3.5 : 2, 'stroke-dasharray': showPips ? null : '4 3', class: 'hot', onclick: () => hot.onV(vk), 'data-tip': showPips ? `추천 점수 ${pips}${best ? ' (가장 높음)' : ''}\n맞닿은 타일 숫자가 36번 중 몇 번 나오는지 더한 값입니다.\n높을수록 자원을 자주 받습니다.` : null }));
    if (showPips) svg.append(s('text', { x, y: y + 4.5, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 800, fill: best ? '#c2410c' : '#1b120a', 'pointer-events': 'none' }, pips));
  }
}

function bannerText() {
  const g = game;
  if (g.phase === 'gameOver') return `🏆 ${g.name(g.winner)} 승리!`;
  const w = g.waitingFor();
  const mine = w === ME && !spectate;
  const who = g.name(w);
  switch (g.phase) {
    case 'setupSettlement':
      return mine ? '📍 마을을 놓을 곳을 누르세요. (노란 점)' : `${iga(who)} 마을을 놓는 중…`;
    case 'setupRoad':
      return mine ? (g.variant === 'seafarers' ? '🛣️⛵ 주황 도로 또는 하늘색 배를 누르세요.' : '🛣️ 방금 놓은 마을에 이어지는 도로를 누르세요.') : `${iga(who)} 길을 놓는 중…`;
    case 'roll':
      if (g.variant === 'ck' || g.variant === 'ep') return mine ? '🎲 주사위를 굴리세요.' : `${who}의 차례…`;
      return mine ? '🎲 주사위를 굴리세요. (기사 카드는 굴리기 전에도 쓸 수 있어요)' : `${who}의 차례…`;
    case 'pending':
      return mine ? `👉 ${g.pendingInfo()?.text || '고르세요.'}` : `${iga(who)} 고르는 중…`;
    case 'discard':
      return mine ? '🃏 7이 나왔습니다. 카드를 버려야 합니다.' : `${iga(who)} 카드를 버리는 중…`;
    case 'gold':
      return mine ? '✨ 금광에서 받을 자원을 고르세요.' : `${iga(who)} 금광 자원을 고르는 중…`;
    case 'chooseThreat':
      return mine ? '⚔️ 도둑 또는 해적을 고르세요.' : `${iga(who)} 도둑이나 해적을 고르는 중…`;
    case 'tradeResponse':
      return mine ? `🤝 ${game.name(game.pendingTrade.from)}의 거래 제안에 답하세요.` : `${iga(who)} 거래를 검토하는 중…`;
    case 'moveRobber':
      return mine ? '🥷 도둑을 옮길 땅 타일을 누르세요.' : `${iga(who)} 도둑을 옮기는 중…`;
    case 'movePirate':
      return mine ? '☠️ 해적을 옮길 바다 타일을 누르세요.' : `${iga(who)} 해적을 옮기는 중…`;
    case 'roadBuilding':
      return mine ? `🛣️ 공짜 길 ${g.rbLeft}개를 놓으세요.` : `${iga(who)} 길을 놓는 중…`;
    case 'move':
      if (!mine) return `${iga(who)} 배를 움직이는 중…`;
      if (mode === 'epMove') return g.ship(epShip) ? '🧭 갈 바닷길(하늘색)을 누르세요. 노란 점은 태우기·내리기·마을 세우기입니다.' : '🧭 움직일 내 배(보라색)를 누르세요.';
      return '🧭 이동 단계입니다. 배를 더 움직이거나 "턴 종료"를 누르세요. (건설·거래는 끝났습니다)';
    case 'main':
      if (!mine) return `${who}의 차례…`;
      if (mode === 'harbor') return '⚓ 항구 마을로 바꿀 내 마을을 누르세요. (바다에 닿은 마을)';
      if (mode === 'epShip') return '⛵ 배를 놓을 바닷길을 누르세요. (내 항구 마을 옆)';
      if (mode === 'settler') return '🧍 개척자를 둘 내 항구 마을(노란 점)이나 그 옆의 빈 배(보라색)를 누르세요.';
      if (mode === 'epMove') return g.ship(epShip) ? '🧭 갈 바닷길(하늘색)을 누르세요. 움직이면 건설·거래는 끝납니다.' : '🧭 움직일 내 배(보라색)를 누르세요.';
      if (mode === 'road') return '🛣️ 도로를 지을 곳을 누르세요. (취소: 같은 버튼 다시)';
      if (mode === 'ship') return '⛵ 배를 놓을 바닷길을 누르세요.';
      if (mode === 'moveShipSource') return '⛵ 옮길 배를 누르세요. (보라색 길)';
      if (mode === 'moveShipTarget') return '⛵ 배를 옮길 새 위치를 누르세요.';
      if (mode === 'settlement') return '🏠 마을을 지을 곳을 누르세요.';
      if (mode === 'city') return '🏙️ 도시로 올릴 내 마을을 누르세요.';

      if (mode === 'pick' && picker) return `📜 ${picker.text} (취소: Esc)`;
      if (mode === 'knight') return '♞ 기사를 놓을 곳을 누르세요. 내 도로가 닿은 빈 교차점입니다.';
      if (mode === 'activate') return '🔔 깨울 기사를 누르세요. (곡물 1)';
      if (mode === 'promote') return '⬆ 올릴 기사를 누르세요. (양모 1, 광석 1)';
      if (mode === 'wall') return '🧱 성벽을 지을 내 도시를 누르세요.';
      if (mode === 'chase') return '🥷 도둑을 쫓을 기사를 누르세요.';
      if (mode === 'knightFrom') return '♞ 옮길 기사를 누르세요. (깨어 있는 기사만)';
      if (mode === 'knightTo') return '♞ 기사를 옮길 곳을 누르세요. 약한 상대 기사는 밀어냅니다.';
      if (g.variant === 'ep') return '내 차례입니다. 건설·거래를 먼저 하고, 그다음 배를 움직이세요.';
      return '내 차례입니다. 건설하거나 거래하고, 끝나면 "턴 종료"를 누르세요.';
    default:
      return '';
  }
}
function renderBanner() {
  const banner = $('#banner');
  banner.replaceChildren(...rich((net?.status === 'offline' ? '⚠ 연결이 끊겼습니다. 다시 잇는 중… ' : '') + bannerText()));
  banner.classList.toggle('mine', !spectate && game.phase !== 'gameOver' && game.waitingFor() === ME);
}

function logKind(text) {
  if (text.includes('승리') || text.includes('점수 카드') || text.includes('특별 승점') || text.includes('최대 기사단') || text.includes('대도시') || text.includes('수호자')) return 'score';
  if (text.includes('야만인')) return 'danger';
  if (text.startsWith('🎲')) return 'dice';
  if (text.includes('거래') || text.startsWith('🤝')) return 'trade';
  if (text.includes('지었습니다') || text.includes('업그레이드') || text.includes('배를 만들') || text.includes('배를 이동') || text.includes('모집') || text.includes('단계 「')) return 'build';
  if (text.includes('도둑') || text.includes('해적') || text.includes('버렸습니다')) return 'danger';
  return text.startsWith('  ') ? 'resource' : 'event';
}

function renderLiveLog() {
  const panel = $('#live-log');
  const start = Math.max(0, game.log.length - 100);
  const entries = game.log.slice(start);
  const list = h(
    'div',
    { id: 'live-log-list', 'aria-live': 'polite' },
    entries.length
      ? entries.map((text, i) => h(
          'div',
          { class: `log-entry ${logKind(text)}${i === entries.length - 1 ? ' newest' : ''}` },
          h('span', { class: 'log-number' }, String(start + i + 1).padStart(2, '0')),
          h('span', { class: 'log-text' }, text.trimStart()),
        ))
      : h('div', { class: 'log-empty' }, '게임이 시작되면 기록이 표시됩니다.'),
  );
  panel.replaceChildren(
    h('div', { class: 'log-header' },
      h('div', {}, h('span', { class: 'live-dot' }), h('b', {}, '실시간 기록')),
      h('span', { class: 'log-count' }, `${game.log.length}개`),
    ),
    list,
  );
  list.scrollTop = list.scrollHeight;
  // 휴대폰: 새 기록을 판 위쪽 가운데에 잠깐 띄운다
  if (feedSeen === null || game.log.length < feedSeen) feedSeen = game.log.length;
  else if (game.log.length > feedSeen) {
    const fresh = game.log.slice(Math.max(feedSeen, game.log.length - 2));
    feedSeen = game.log.length;
    const feed = $('#m-feed');
    feed.replaceChildren(...fresh.map((text) => h('div', { class: logKind(text) }, text.trimStart())));
    feed.classList.add('show');
    clearTimeout(feedTimer);
    feedTimer = setTimeout(() => feed.classList.remove('show'), 3200);
  }
}
let feedSeen = null;
let feedTimer = null;

// 점수 카드 설명 (마우스를 올리거나 누르면 보인다)
const ROAD_TIP = '최장도로 (승점 +2)\n끊기지 않고 이어진 도로가 5칸 이상이고, 가장 긴 사람이 갖습니다.\n더 긴 길을 만든 사람이 나오면 카드가 넘어갑니다. 동점이면 먼저 가진 사람이 지킵니다.\n길 중간에 상대 마을·도시가 서면 거기서 끊깁니다.\n숫자는 지금 가장 길게 이어진 칸 수입니다.';
const ROUTE_TIP = '최장교역로 (승점 +2)\n도로와 배를 합쳐 끊기지 않고 5칸 이상 이어지고, 가장 긴 사람이 갖습니다.\n도로와 배는 내 마을·도시가 있는 곳에서만 이어집니다.\n더 긴 길을 만든 사람이 나오면 카드가 넘어갑니다. 동점이면 먼저 가진 사람이 지킵니다.\n길 중간에 상대 마을·도시가 서면 거기서 끊깁니다.\n숫자는 지금 가장 길게 이어진 칸 수입니다.';
const ARMY_TIP = '최대기사단 (승점 +2)\n기사 카드를 3장 이상 쓰고, 가장 많이 쓴 사람이 갖습니다.\n더 많이 쓴 사람이 나오면 카드가 넘어갑니다. 동점이면 먼저 가진 사람이 지킵니다.\n숫자는 지금까지 쓴 기사 카드 수입니다.';

// ------------------------------------------------------------ 설명 말풍선
// data-tip이 달린 것에 마우스를 올리거나 초점을 주면 그 옆에 설명을 띄운다.

const tipBox = h('div', { id: 'tip', hidden: true, role: 'tooltip' });
document.body.append(tipBox);
let tipFor = null;
let lastMouse = null;
function showTip(el) {
  const text = el.getAttribute('data-tip');
  if (!text) return hideTip();
  tipFor = el;
  tipBox.replaceChildren(...rich(text));
  tipBox.hidden = false;
  const r = el.getBoundingClientRect();
  const w = tipBox.offsetWidth;
  const hh = tipBox.offsetHeight;
  const x = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2));
  const below = r.bottom + 8;
  const y = below + hh > window.innerHeight - 8 ? Math.max(8, r.top - hh - 8) : below;
  tipBox.style.left = `${Math.round(x)}px`;
  tipBox.style.top = `${Math.round(y)}px`;
  return undefined;
}
function hideTip() {
  tipFor = null;
  tipBox.hidden = true;
}
const tipTarget = (node) => (node instanceof Element ? node.closest('[data-tip]') : null);
document.addEventListener('mouseover', (ev) => {
  lastMouse = { x: ev.clientX, y: ev.clientY };
  const el = tipTarget(ev.target);
  if (!el) hideTip();
  else if (el !== tipFor) showTip(el);
});
document.addEventListener('mousemove', (ev) => { lastMouse = { x: ev.clientX, y: ev.clientY }; }, { passive: true });
document.addEventListener('mouseleave', hideTip);
document.addEventListener('focusin', (ev) => { const el = tipTarget(ev.target); if (el) showTip(el); });
document.addEventListener('focusout', hideTip);
document.addEventListener('scroll', hideTip, { capture: true, passive: true });
// 화면을 다시 그리면 가리키던 것이 새것으로 바뀐다. 마우스 자리에 있는 것으로 다시 띄운다.
function refreshTip() {
  if (!tipFor || tipFor.isConnected) return;
  const el = lastMouse ? tipTarget(document.elementFromPoint(lastMouse.x, lastMouse.y)) : null;
  if (el) showTip(el);
  else hideTip();
}

// ------------------------------------------------------------ 플레이어 표시 (보드 네 귀퉁이)

// 나는 왼쪽 아래. 그다음 사람부터 시계 방향으로 왼쪽 위, 오른쪽 위, 오른쪽 아래.
const CORNERS = ['bl', 'tl', 'tr', 'br'];

function renderSeats() {
  const g = game;
  const roadTip = g.variant === 'seafarers' ? ROUTE_TIP : ROAD_TIP;
  $('#seats').replaceChildren(...g.players.map((pl, i) => {
    const corner = CORNERS[(i - ME + g.n) % g.n];
    const live = g.phase !== 'gameOver' && g.waitingFor() === i;
    const mine = i === ME && !spectate;
    const vp = mine ? g.totalVP(i) : g.publicVP(i);
    const hand = g.cards(i);
    const limit = g.handLimit ? g.handLimit(i) : 7;
    const full = hand >= limit; // 한도에 닿으면 빨갛게 알린다
    const says = chat && chat.who === i && Date.now() < chat.until ? chat.text : null;
    const offline = net?.room?.seats[i] && !net.room.seats[i].online;
    const ck = g.variant === 'ck';
    const extras = [
      g.longestHolder === i ? h('span', { class: 'award tip', tabindex: 0, 'data-tip': roadTip }, g.variant === 'seafarers' ? '⛵ 최장교역로 +2' : '🛣 최장도로 +2') : null,
      g.armyHolder === i ? h('span', { class: 'award tip', tabindex: 0, 'data-tip': ARMY_TIP }, '⚔ 최대기사단 +2') : null,
      ...(ck ? ckBadges(i) : []),
      g.variant === 'seafarers' && pl.specialVP ? h('span', { class: 'award', title: '새 섬에 처음 정착한 점수' }, `🏝 섬 +${pl.specialVP}`) : null,
    ].filter(Boolean);
    return h('div', { class: `seat-badge ${corner}` + (live ? ' cur' : '') + (mine ? ' me' : ''), 'data-player': i, style: `--pc:${PLAYER_PALETTES[i].fill}` },
      h('div', { class: 'face', tabindex: 0, 'data-tip': `${pl.name}${mine ? ' (나)' : pl.isAI ? ` · AI ${LEVEL_KO[pl.level] || ''}` : ''}${live ? '\n지금 이 사람 차례입니다.' : ''}${offline ? '\n연결이 끊겨 AI가 대신 둘 수 있습니다.' : ''}` }, pl.avatar || '🙂'),
      h('div', { class: 'who' },
        h('div', { class: 'name' },
          h('b', {}, pl.name),
          mine && pl.name !== '나' ? h('span', { class: 'lv me' }, '나') : null,
          pl.isAI ? h('span', { class: 'lv' }, `AI ${LEVEL_KO[pl.level] || ''}`) : null,
          offline ? h('span', { class: 'lv', title: '연결이 끊겨 AI가 대신 둘 수 있습니다' }, '끊김') : null),
        h('div', { class: 'counts' }, ...(g.variant === 'ep' ? [
          h('span', { class: 'cnt', tabindex: 0, 'data-tip': `금화 ${pl.gold}개\n금화 2개로 자원 1장을 삽니다. 주사위로 자원을 못 받으면 1개를 받습니다.` }, '🪙', pl.gold),
          h('span', { class: 'cnt', tabindex: 0, 'data-tip': `판 위의 배 ${g.ownShips(i).length}척 (최대 3척)` }, '⛵', g.ownShips(i).length),
          h('span', { class: 'cnt', tabindex: 0, 'data-tip': `항구 마을 ${g.ownVertices(i, 'harbor').length}곳 (하나에 승점 2점)` }, '⚓', g.ownVertices(i, 'harbor').length),
        ] : [
          ck
            ? h('span', { class: 'cnt', tabindex: 0, 'data-tip': `진보 카드 ${pl.progress.length}장\n아직 쓰지 않은 진보 카드입니다. 종류는 본인만 봅니다.\n4장까지 가질 수 있습니다.` }, '📜', pl.progress.length)
            : h('span', { class: 'cnt', tabindex: 0, 'data-tip': `발전 카드 ${pl.dev.length}장\n아직 쓰지 않은 발전 카드입니다. 종류는 본인만 봅니다.\n승점 카드가 섞여 있을 수 있습니다.` }, '🃏', pl.dev.length),
          ck
            ? h('span', { class: 'cnt', tabindex: 0, 'data-tip': `기사력 ${g.activeStrength(i)}\n${CK_KNIGHT_TIP.split('\n').slice(1).join('\n')}` }, '♞', g.activeStrength(i))
            : h('span', { class: 'cnt', tabindex: 0, 'data-tip': `쓴 기사 카드 ${pl.knights}장\n${ARMY_TIP}` }, '♞', pl.knights),
          h('span', { class: 'cnt', tabindex: 0, 'data-tip': `가장 길게 이어진 ${g.variant === 'seafarers' ? '교역로' : '도로'} ${pl.longestRoad}칸\n${roadTip}` }, g.variant === 'seafarers' ? '⛵' : '🛣', pl.longestRoad)]))),
      h('div', { class: 'score', tabindex: 0, 'data-tip': `승점 ${vp}점 (목표 ${g.targetVP}점)\n${mine ? '내 승점 카드까지 더한 점수입니다.' : '공개된 점수입니다. 숨긴 승점 카드는 빠져 있습니다.'}\n마을 1점, 도시 2점, 점수 카드 2점씩.` }, h('b', {}, vp)),
      extras.length ? h('div', { class: 'extras' }, extras) : null,
      says ? h('div', { class: 'bubble' }, says) : null,
      // 손에 든 카드 수만큼 카드 그림을 늘어놓는다. 위쪽 자리는 표시 아래에, 아래쪽 자리는 표시 위에 둔다.
      h('div', { class: 'handrow' + (full ? ' warn' : ''), tabindex: 0, 'data-tip': `손패 ${hand}장\n손에 든 자원 카드입니다. 종류는 본인만 봅니다.\n${hand > limit ? `${limit}장을 넘었습니다. 7이 나오면 절반을 버립니다.` : full ? `${limit}장입니다. 1장만 더 받으면 7이 나올 때 절반을 버립니다.` : `${limit}장을 넘으면 7이 나올 때 절반을 버립니다.`}` },
        h('b', { class: 'hn' }, hand), // 카드 그림 왼쪽에 장수를 숫자로도 적는다
        Array.from({ length: hand }, (_, k) => h('i', { class: 'hc', style: k && hand > 11 ? `margin-left:${Math.round(180 / (hand - 1) - 17)}px` : null }))),
    );
  }));
}

function renderSide() {
  const g = game;
  const side = $('#side');
  const me = g.players[ME];
  const myTurn = !spectate && g.waitingFor() === ME;
  const inMain = myTurn && g.phase === 'main';
  const canDev = (t) => !spectate && g.canPlayDev(ME, t);
  const toggle = (m) => () => {
    mode = mode === m ? null : m;
    render();
  };

  // 내 손패
  const devTypes = ['knight', 'roadBuilding', 'yearOfPlenty', 'monopoly', 'victory'];
  const devRows = devTypes
    .map((t) => {
      const cards = me.dev.filter((c) => c.type === t);
      if (!cards.length) return null;
      const fresh = cards.filter((c) => c.boughtOn >= g.turnNo).length;
      const act2 = { knight: () => act(() => g.playKnight(ME)), roadBuilding: () => act(() => g.playRoadBuilding(ME)), yearOfPlenty: openYearOfPlenty, monopoly: openMonopoly }[t];
      return h(
        'div',
        { class: 'dev' },
        h('span', {}, `🃏 ${DEV_KO[t]} ×${cards.length}${fresh ? ` (이번 턴 구입 ${fresh})` : ''}`),
        h('button', { class: 'info', onclick: () => openDevHelp(t), title: `${DEV_KO[t]} 설명` }, '?'),
        t === 'victory' ? h('span', { class: 'sub' }, '자동 반영') : h('button', { disabled: !canDev(t), onclick: act2 }, '사용'),
      );
    })
    .filter(Boolean);
  const hand = h(
    'div',
    { class: 'card' },
    h('div', { class: 'card-title' },
      h('h4', {}, spectate ? '관전 모드' : '내 손패'),
      h('span', { class: 'goal' }, `${g.variant === 'seafarers' ? SCENARIO_KO[g.scenario] || VARIANT_KO[g.variant] : VARIANT_KO[g.variant] || ''} · 목표 ${g.targetVP}점`),
      g.variant === 'ck'
        ? h('button', { class: 'info', onclick: openCkHelp }, '규칙 설명')
        : g.variant === 'ep' ? h('button', { class: 'info', onclick: openEpHelp }, '규칙 설명')
        : h('button', { class: 'info', onclick: () => openDevHelp() }, '발전 카드 설명'),
    ),
    h('div', { class: 'hand' }, RES.map((r) =>
      h('div', { class: `rcard r-${r}` + (me.res[r] ? '' : ' zero'), title: `${RES_KO[r]} ${me.res[r]}장\n은행·항구에서 ${RES_KO[r]} ${g.tradeRatio(ME, r)}장을 다른 카드 1장으로 바꿀 수 있습니다.` },
        h('b', {}, me.res[r]), h('span', { class: 'ico' }, RES_ICON[r]), h('small', {}, RES_KO[r]),
        h('em', { class: g.tradeRatio(ME, r) < 4 ? 'good' : '' }, `${g.tradeRatio(ME, r)}:1`)),
    )),
    g.variant === 'ck' ? h('div', { class: 'coms' }, COM.map((c) =>
      h('span', { class: 'com' + (me.res[c] ? '' : ' zero'), title: `${COM_KO[c]} ${me.res[c]}장 (상품)\n도시 발전에 씁니다. 은행에서는 ${g.tradeRatio(ME, c)}장을 다른 카드 1장으로 바꿉니다.` }, `${COM_ICON[c]} ${COM_KO[c]}`, h('b', {}, me.res[c]),
        h('em', { class: g.tradeRatio(ME, c) < 4 ? 'good' : '' }, `${g.tradeRatio(ME, c)}:1`)))) : null,
    myNumbers(),
    // 남은 말 수는 아래 버튼에 적는다. 도시와 기사는 버튼에 없는 것만 여기 남긴다.
    g.variant === 'ck' ? h('div', { class: 'pieces' }, `센 기사 말 ${me.pieces.k2} · 가장 센 기사 말 ${me.pieces.k3} · 손패 한도 ${g.handLimit(ME)}`) : null,
    g.variant === 'ck' ? ckPanel(myTurn)
      : g.variant === 'ep' ? h('div', { class: 'pieces ep-purse', title: '금화 2개로 자원 1장을 삽니다 (한 턴에 두 번).\n주사위로 자원을 못 받으면 금화 1개를 받습니다.' }, h('b', {}, `🪙 금화 ${me.gold}개`), ` · 개척자 말 ${me.pieces.settler} · 배 말 ${me.pieces.ship}`)
      : h('div', { class: 'devs' }, devRows.length ? devRows : h('span', { class: 'sub' }, '발전 카드 없음')),
  );

  // 행동
  const cost = (c) => h('small', { class: 'cost' }, Object.entries(c).map(([r, n]) => RES_ICON[r].repeat(n)).join(''));
  // 말을 놓는 버튼에는 그 말이 몇 개 남았는지 이름 옆 괄호 안에 적는다
  const piecesLeft = { road: me.pieces.road, settlement: me.pieces.settlement, city: me.pieces.city, ship: me.pieces.ship, knight: me.pieces.k1, wall: me.pieces.wall, harbor: me.pieces.harbor, epShip: me.pieces.ship, settler: me.pieces.settler };
  const build = (label, m, c, enabled) => {
    const left = piecesLeft[m];
    const counted = Number.isInteger(left);
    return h('button', { class: [mode === m ? 'on' : '', enabled ? 'afford' : '', left === 0 ? 'none-left' : ''].join(' ').trim(), disabled: !enabled, onclick: toggle(m), title: `값: ${Object.entries(c).map(([r, n]) => `${RES_KO[r]} ${n}`).join(', ')}${counted ? `\n남은 말 ${left}개${left === 0 ? ' (더 놓을 수 없습니다)' : ''}` : ''}${enabled ? '\n누른 뒤 보드에서 자리를 고르세요.' : ''}` }, h('span', {}, counted ? `${label} (${left})` : label), cost(c));
  };
  const canBuyDev = inMain && g.can(ME, COSTS.dev) && g.devDeck.length > 0;
  const pend = g.variant === 'ck' && myTurn && g.phase === 'pending' ? g.pendingInfo() : null;
  const ckActions = () => {
    const mine = g.ownKnights(ME);
    return h(
      'div',
      { class: 'actions ck' },
      pend?.optional
        ? h('button', { class: 'primary wide', onclick: () => act(() => g.resolve(ME, null)) }, '기사를 놓지 않기')
        : rollRow(myTurn),
      build('🛣 도로', 'road', COSTS.road, inMain && g.can(ME, COSTS.road) && g.legalRoads(ME).length > 0),
      build('🏠 마을', 'settlement', COSTS.settlement, inMain && g.can(ME, COSTS.settlement) && g.legalSettlements(ME).length > 0),
      build('🏙 도시', 'city', COSTS.city, inMain && g.can(ME, COSTS.city) && g.legalCities(ME).length > 0),
      build('♞ 기사 모집', 'knight', CK_COSTS.knight, inMain && g.can(ME, CK_COSTS.knight) && me.pieces.k1 > 0 && g.knightSpots(ME).length > 0),
      build('🔔 깨우기', 'activate', CK_COSTS.activate, inMain && g.can(ME, CK_COSTS.activate) && mine.some((v) => !g.knights[v].active)),
      build('⬆ 승급', 'promote', CK_COSTS.promote, inMain && g.can(ME, CK_COSTS.promote) && mine.some((v) => g.canPromote(ME, v))),
      build('🧱 성벽', 'wall', CK_COSTS.wall, inMain && g.can(ME, CK_COSTS.wall) && g.wallSpots(ME).length > 0),
      h('button', { class: mode === 'knightFrom' || mode === 'knightTo' ? 'on' : '', disabled: !(inMain && mine.some((v) => g.knightMoves(ME, v).length)), onclick: toggle('knightFrom') }, h('span', {}, '♞ 기사 이동'), h('small', { class: 'cost' }, '깨어 있는 기사')),
      h('button', { class: mode === 'chase' ? 'on' : '', disabled: !(inMain && g.chaseSpots(ME).length), onclick: toggle('chase') }, h('span', {}, '🥷 도둑 쫓기'), h('small', { class: 'cost' }, '도둑 옆 기사')),
      h('button', { disabled: !inMain, onclick: openBankTrade }, '🏦 은행/항구'),
      h('button', { disabled: !inMain, onclick: openPlayerTrade }, '🤝 거래'),
      h('button', { class: 'end', disabled: !inMain, onclick: () => act(() => g.endTurn(ME)) }, '⏭ 턴 종료'),
    );
  };
  const epActions = () => {
    const canAct = myTurn && (g.phase === 'main' || g.phase === 'move');
    const spots = g.settlerSpots(ME);
    const picked = mode === 'epMove' ? g.ship(epShip) : null;
    return h(
      'div',
      { class: 'actions' },
      rollRow(myTurn),
      build('🛣 도로', 'road', EP_COSTS.road, inMain && g.can(ME, EP_COSTS.road) && g.legalRoads(ME).length > 0),
      build('🏠 마을', 'settlement', EP_COSTS.settlement, inMain && g.can(ME, EP_COSTS.settlement) && g.legalSettlements(ME).length > 0),
      build('⚓ 항구 마을', 'harbor', EP_COSTS.harbor, inMain && g.can(ME, EP_COSTS.harbor) && g.legalHarbors(ME).length > 0),
      build('⛵ 배', 'epShip', EP_COSTS.ship, inMain && me.pieces.ship > 0 && g.can(ME, EP_COSTS.ship) && g.legalShipSpots(ME).length > 0),
      build('🧍 개척자', 'settler', EP_COSTS.settler, inMain && g.can(ME, EP_COSTS.settler) && spots.harbors.length + spots.ships.length > 0),
      h('button', { class: mode === 'epMove' ? 'on' : '', disabled: !(canAct && g.movableShips(ME).length), title: `배를 바닷길 따라 한 턴에 ${EP_MOVE}칸 움직입니다.\n배를 움직이기 시작하면 그 턴에는 건설·거래를 못 합니다.`, onclick: () => { epShip = null; mode = mode === 'epMove' ? null : 'epMove'; render(); } }, h('span', {}, '🧭 배 이동'), h('small', { class: 'cost' }, '건설·거래 뒤에')),
      picked && picked.owner === ME && !picked.boosted
        ? h('button', { class: 'wide', disabled: me.res.wool < 1, onclick: () => epAct(() => g.boostShip(ME, picked.id)) }, `💨 고른 배 ${EP_BOOST}칸 더 가기 (양모 1장)`)
        : null,
      h('button', { disabled: !inMain, onclick: openBankTrade }, '🏦 은행 3:1'),
      h('button', { disabled: !inMain, onclick: openGoldTrade }, `🪙 금화 거래 (${me.gold})`),
      h('button', { class: 'wide', disabled: !inMain, onclick: openPlayerTrade }, '🤝 플레이어 거래'),
      h('button', { class: 'wide end', disabled: !canAct, onclick: () => act(() => g.endTurn(ME)) }, '⏭ 턴 종료'),
    );
  };
  const actions = g.variant === 'ck' ? h('div', { class: 'card' }, ckActions()) : g.variant === 'ep' ? h('div', { class: 'card' }, epActions()) : h(
    'div',
    { class: 'card' },
    h(
      'div',
      { class: 'actions' },
      rollRow(myTurn),
      build('🛣️ 도로', 'road', COSTS.road, inMain && g.can(ME, COSTS.road) && g.legalRoads(ME).length > 0),
      g.variant === 'seafarers' ? build('⛵ 배', 'ship', COSTS.ship, inMain && g.can(ME, COSTS.ship) && g.legalShips(ME).length > 0) : null,
      build('🏠 마을', 'settlement', COSTS.settlement, inMain && g.can(ME, COSTS.settlement) && g.legalSettlements(ME).length > 0),
      build('🏙️ 도시', 'city', COSTS.city, inMain && g.can(ME, COSTS.city) && g.legalCities(ME).length > 0),
      h('button', { class: canBuyDev ? 'afford' : '', disabled: !canBuyDev, onclick: () => act(() => g.buyDev(ME)) }, h('span', {}, `🃏 발전카드 (${g.devDeck.length})`), cost(COSTS.dev)),
      g.variant === 'seafarers' ? h('button', { class: mode?.startsWith('moveShip') ? 'on' : '', disabled: !(inMain && g.movableShips(ME).length), onclick: toggle('moveShipSource') }, '↔️ 배 이동') : null,
      h('button', { disabled: !inMain, onclick: openBankTrade }, '🏦 은행/항구'),
      h('button', { disabled: !inMain, onclick: openPlayerTrade }, '🤝 플레이어 거래'),
      h('button', { class: 'wide end', disabled: !inMain, onclick: () => act(() => g.endTurn(ME)) }, '⏭ 턴 종료'),
    ),
  );

  side.replaceChildren(hand, actions);
}

// 내 마을·도시가 어떤 숫자에서 무엇을 받는지 한 줄로 보여 준다
function myNumbers() {
  const g = game;
  const byNum = new Map();
  for (const [vk, b] of Object.entries(g.buildings)) {
    if (b.owner !== ME) continue;
    for (const id of g.board.vertices[vk].hexes) {
      const hex = g.board.hexes[id];
      if (!hex.num || hex.terrain === 'sea' || hex.terrain === 'desert') continue;
      const icon = hex.res ? RES_ICON[hex.res] : '💰';
      const slot = byNum.get(hex.num) || { icons: '', blocked: true };
      slot.icons += icon.repeat(b.type === 'city' ? 2 : 1);
      if (id !== g.robber) slot.blocked = false;
      byNum.set(hex.num, slot);
    }
  }
  if (!byNum.size || spectate) return null;
  return h('div', { class: 'mynums' },
    h('span', { class: 'sub' }, '내 숫자'),
    [...byNum.entries()].sort((a, b) => a[0] - b[0]).map(([num, slot]) =>
      h('span', { class: 'mynum' + (slot.blocked ? ' blocked' : '') + (g.dice && g.dice[0] + g.dice[1] === num ? ' hit' : ''), title: `주사위 ${num}이 나오면 받는 것${slot.blocked ? '\n지금은 도둑이 막고 있습니다.' : ''}` },
        h('b', { class: num === 6 || num === 8 ? 'red' : '' }, num), slot.icons)),
  );
}

// ------------------------------------------------------------ 도시와 기사

const CK_KNIGHT_TIP = '기사력\n깨어 있는 내 기사 단계의 합입니다.\n야만인이 오면 모든 사람의 기사력 합과 판 위 도시 수를 견줍니다.\n지면 기사력이 가장 낮은 사람의 도시 1곳이 마을이 됩니다.\n막으면 기사력이 가장 높은 한 사람이 승점 1점을 받습니다.\n습격이 끝나면 모든 기사가 잠듭니다.';

function ckBadges(i) {
  const g = game;
  const pl = g.players[i];
  const metros = TRACKS.filter((t) => g.metro[t]?.owner === i);
  return [
    h('span', { class: 'imps' }, TRACKS.map((t) => h('i', { style: `background:${TRACK_COLOR[t]}`, title: `${TRACK_KO[t]} 발전 ${pl.imp[t]}단계${pl.imp[t] ? ` 「${TRACK_LEVELS[t][pl.imp[t] - 1]}」` : ''}\n${TRACK_BONUS[t]}` }, pl.imp[t]))),
    metros.length ? h('span', { class: 'award', title: metros.map((t) => `${TRACK_KO[t]} 대도시`).join(', ') }, `🏛 대도시 +${metros.length * 2}`) : null,
    pl.defender ? h('span', { class: 'award', title: '카탄의 수호자' }, `🛡 수호자 +${pl.defender}`) : null,
    g.merchant?.owner === i ? h('span', { class: 'award', title: '상인이 있는 동안 승점 1점' }, '💰 상인 +1') : null,
    pl.vp.length ? h('span', { class: 'award', title: pl.vp.map((c) => PROGRESS[c].ko).join(', ') }, `📜 +${pl.vp.length}`) : null,
  ];
}

// 내 도시 발전과 진보 카드
function ckPanel(myTurn) {
  const g = game;
  const me = g.players[ME];
  const inMain = myTurn && g.phase === 'main';
  const tracks = TRACKS.map((t) => {
    const level = me.imp[t];
    const com = TRACK_COM[t];
    const error = spectate ? '관전 중' : g.improveError(ME, t);
    const tip = `${TRACK_KO[t]} 발전 (${COM_KO[com]}으로 올립니다)\n${TRACK_LEVELS[t].map((name, i) => `${i + 1} ${name}`).join(' → ')}\n${TRACK_BONUS[t]}\n4단계에 처음 오르면 대도시(승점 +2). 5단계에 먼저 오르면 빼앗습니다.\n${TRACK_KO[t]} 성문이 나오고 빨간 주사위가 (단계+1) 이하면 진보 카드를 뽑습니다.`;
    return h('div', { class: 'ck-imp' },
      h('span', { class: 'tip name', tabindex: 0, 'data-tip': tip, style: `border-color:${TRACK_COLOR[t]}` }, `${COM_ICON[com]} ${TRACK_KO[t]}`),
      h('span', { class: 'lv5' }, [1, 2, 3, 4, 5].map((i) => h('i', { style: i <= level ? `background:${TRACK_COLOR[t]}` : '' }))),
      h('span', { class: 'sub lvname' }, level ? TRACK_LEVELS[t][level - 1] : '-'),
      level >= 5
        ? h('span', { class: 'sub' }, '완성')
        : h('button', { class: error ? '' : 'afford', disabled: !!error, title: error || '', onclick: () => act(() => g.improve(ME, t)) }, `발전 ${COM_ICON[com]}×${g.improveCost(ME, t)}`),
    );
  });
  const over = me.progress.length > 4;
  const cards = me.progress.map((card, i) => {
    const usable = myTurn && (card === 'alchemist' ? g.phase === 'roll' : g.phase === 'main');
    return h('div', { class: 'dev', style: `border-left-color:${TRACK_COLOR[PROGRESS[card].track]}` },
      h('span', {}, `📜 ${PROGRESS[card].ko}`),
      h('button', { class: 'info', onclick: () => openCardHelp(card), title: '설명' }, '?'),
      over && inMain ? h('button', { onclick: () => act(() => g.discardProgress(ME, i)) }, '버리기') : null,
      h('button', { disabled: !usable, onclick: () => playCard(card) }, '사용'),
    );
  });
  return h('div', { class: 'devs' },
    h('div', { class: 'ck-imps' }, tracks),
    over ? h('span', { class: 'warn' }, '진보 카드는 4장까지입니다. 1장을 쓰거나 버리세요.') : null,
    cards.length ? cards : h('span', { class: 'sub' }, '진보 카드 없음'),
    g.crane ? h('span', { class: 'sub' }, '🏗 기중기: 다음 발전이 상품 1장 쌉니다.') : null,
    g.fleet.length ? h('span', { class: 'sub' }, `⛵ 상선단: ${g.fleet.map((r) => CARD_KO[r]).join(', ')} 2:1`) : null,
  );
}

function renderCkHud() {
  const hud = $('#ck-hud');
  const g = game;
  if (g.variant !== 'ck') {
    hud.hidden = true;
    return;
  }
  hud.hidden = false;
  const enemy = g.barbarianStrength();
  const defense = g.defenseStrength();
  const safe = defense >= enemy;
  hud.replaceChildren(...[
    h('div', { class: 'hud-row' },
      h('b', {}, '⛵ 야만인'),
      h('span', { class: 'steps' }, Array.from({ length: BARBARIAN_STEPS }, (_, i) => h('i', { class: i < g.barbarian ? 'on' : '' }))),
      h('span', {}, `${g.barbarian}/${BARBARIAN_STEPS}`)),
    h('div', { class: 'hud-row ' + (safe ? 'safe' : 'risk') }, `도시 ${enemy} · 기사력 ${defense}`, h('b', {}, safe ? '막을 수 있음' : '위험')),
    g.attacks === 0 ? h('div', { class: 'hud-row quiet' }, '첫 습격 전에는 도둑이 멈춰 있습니다') : null,
  ].filter(Boolean));
  hud.dataset.tip = '야만인\n배 그림이 나올 때마다 한 칸 옵니다. 7칸째에 습격합니다.\n판 위 도시 수가 깨어 있는 기사력 합보다 크면 집니다.\n지면 기사력이 가장 낮은 사람의 도시 1곳이 마을이 됩니다.';
}

function openCardHelp(card) {
  const c = PROGRESS[card];
  openModal('ck-help', `📜 ${c.ko}`, (close) => h('div', {},
    h('p', { class: 'sub' }, `${TRACK_KO[c.track]} 진보 카드`),
    h('p', {}, c.help),
    h('button', { onclick: close }, '닫기')));
}

function openEpHelp() {
  const rules = [
    ['목표', '먼저 승점 8점을 모으면 이깁니다. 마을은 1점, 항구 마을은 2점입니다. 시작할 때 3점입니다.'],
    ['없는 것', '도시, 발전 카드, 도둑, 항구 토큰, 가장 긴 도로와 최대 기사단 점수가 없습니다. 7이 나오면 7장을 넘게 든 사람만 절반을 버립니다.'],
    ['금화', '주사위로 자원을 하나도 못 받은 사람은 금화 1개를 받습니다 (7은 빼고). 금화 2개로 자원 1장을 살 수 있고, 한 턴에 두 번까지입니다. 같은 자원 3장을 금화 1개로 바꿀 수도 있습니다.'],
    ['은행', '항구가 없습니다. 언제나 같은 자원 3장을 다른 자원 1장으로 바꿉니다.'],
    ['턴의 순서', '주사위 → 건설과 거래 → 배 이동. 배를 움직이기 시작하면 그 턴에는 건설과 거래를 더 못 합니다.'],
    ['항구 마을', '곡물 2, 광석 2로 바다에 닿은 내 마을을 항구 마을로 바꿉니다. 자원은 마을처럼 1장만 받습니다. 배를 짓고 개척자를 두는 곳입니다.'],
    ['배', '목재 1, 양모 1. 내 항구 마을 옆 바닷길에 놓습니다. 한 턴에 4칸 움직이고, 양모 1장을 내면 그 배만 2칸 더 갑니다. 한 바닷길에는 두 척까지 설 수 있습니다. 사람마다 3척까지입니다.'],
    ['개척자', '마을과 같은 값(벽돌·목재·양모·곡물)입니다. 내 항구 마을에 두거나, 항구 마을 옆에 있는 내 빈 배에 바로 태웁니다. 개척자를 실은 배의 끝이 땅의 꼭짓점을 가리키면, 배와 개척자를 돌려놓고 그 자리에 마을을 공짜로 세웁니다. 이웃한 자리에 마을이 있으면 안 됩니다.'],
    ['발견', '배를 움직인 뒤 배 끝이 가려진 타일의 꼭짓점을 가리키면 그 타일을 뒤집습니다. 땅이면 숫자 토큰을 놓고 그 자원 1장을 받습니다. 바다면 금화 2개를 받습니다. 발견한 배는 그 턴에 더 움직이지 못합니다.'],
    ['새 땅의 도로와 마을', '가려진 타일 옆에는 도로도 마을도 못 짓습니다. 새 땅의 첫 마을은 개척자 배로만 세웁니다. 그 뒤로는 도로를 이어 마을을 지어도 됩니다.'],
  ];
  openModal('ep-help', '🧭 탐험가와 해적 「육지다!」 규칙', (close) => h('div', {},
    h('div', { class: 'help-list' }, rules.map(([title, text]) => h('section', { class: 'help-item' }, h('h4', {}, title), h('p', {}, text)))),
    h('button', { onclick: close }, '닫기')));
}

function openGoldTrade() {
  openModal('gold-trade', '🪙 금화 거래', (close) => {
    const me = game.players[ME];
    const run = (fn) => () => {
      const r = fn();
      if (!r.ok) return toast(r.error);
      finish(close);
      return undefined;
    };
    return h('div', {},
      h('p', { class: 'sub' }, `내 금화 ${me.gold}개 · 이번 턴에 금화로 산 횟수 ${game.goldBuys}/2`),
      h('b', {}, '금화 2개 → 자원 1장'),
      h('div', { class: 'row' }, RES.map((r) => h('button', { class: 'res-btn', disabled: me.gold < 2 || game.goldBuys >= 2 || game.bank[r] < 1, onclick: run(() => game.goldTrade(ME, r)) }, `${RES_ICON[r]} ${RES_KO[r]}`))),
      h('b', {}, '같은 자원 3장 → 금화 1개'),
      h('div', { class: 'row' }, RES.map((r) => h('button', { class: 'res-btn', disabled: me.res[r] < 3, onclick: run(() => game.buyGold(ME, r)) }, `${RES_ICON[r]} ${RES_KO[r]} (${me.res[r]}장)`))),
      h('button', { onclick: close }, '닫기'));
  });
}

function openCkHelp() {
  const rules = [
    ['목표', '먼저 승점 13점을 모으면 이깁니다. 시작할 때 마을 1개와 도시 1개를 놓습니다.'],
    ['도시와 상품', '도시는 숲·목장·산에서 자원 1장과 상품 1장을 받습니다. 숲은 종이, 목장은 옷감, 산은 주화입니다. 밭과 언덕에서는 자원 2장을 받습니다.'],
    ['도시 발전', '상품으로 교역(옷감)·정치(주화)·과학(종이)을 올립니다. 값은 올라갈 단계 수만큼입니다. 4단계에 처음 오르면 대도시(승점 +2)를 세우고, 5단계에 먼저 오르면 빼앗습니다. 대도시는 야만인에게 무너지지 않습니다.'],
    ['진보 카드', '주사위는 3개입니다. 성문(노랑·파랑·초록)이 나오고 빨간 주사위가 (그 색 발전 단계+1) 이하면 그 색 카드를 뽑습니다. 주사위를 굴린 뒤 몇 장이든 쓸 수 있고, 4장까지 가질 수 있습니다.'],
    ['기사', '양모 1·광석 1로 모집해 내 도로가 닿은 빈 교차점에 놓습니다. 곡물 1로 깨워야 힘을 씁니다. 양모 1·광석 1로 한 단계 올립니다(3단계는 정치 3단계 필요). 깨어 있는 기사는 내 도로를 따라 이동하고, 약한 상대 기사를 밀어내고, 옆에 있는 도둑을 쫓습니다. 그러면 잠듭니다. 이번 턴에 깨운 기사는 다음 턴부터 움직입니다. 상대 기사는 내 도로를 끊습니다.'],
    ['야만인', '배 그림이 나오면 야만인이 한 칸 옵니다. 7칸째에 습격합니다. 판 위 도시 수가 깨어 있는 기사력 합보다 크면 집니다. 지면 기사력이 가장 낮은 사람의 도시 1곳이 마을이 됩니다. 막으면 기사력이 가장 높은 한 사람이 승점 1점을 받고, 동점이면 진보 카드를 1장씩 받습니다. 그 뒤 모든 기사가 잠듭니다.'],
    ['도둑과 7', '첫 습격 전에는 도둑이 움직이지 않습니다. 7이 나오면 손패 한도를 넘는 사람은 절반을 버립니다. 상품도 손패로 셉니다.'],
    ['성벽', '벽돌 2로 내 도시에 짓습니다. 하나마다 손패 한도가 2장 늘어납니다. 최대 3개입니다.'],
    ['거래', '자원과 상품 모두 다른 플레이어나 은행·항구와 바꿀 수 있습니다.'],
  ];
  openModal('ck-help', '🏰 도시와 기사 규칙', (close) => h('div', {},
    h('div', { class: 'help-list' },
      rules.map(([title, text]) => h('section', { class: 'help-item' }, h('h4', {}, title), h('p', {}, text))),
      TRACKS.map((t) => h('section', { class: 'help-item' },
        h('h4', {}, `📜 ${TRACK_KO[t]} 진보 카드`),
        Object.values(PROGRESS).filter((c) => c.track === t).map((c) => h('p', {}, h('b', {}, `${c.ko} ×${c.n} `), c.help)))),
    ),
    h('button', { onclick: close }, '닫기')));
}

// 야만인·진보 카드 때문에 내가 골라야 하는 일
function openPending(info) {
  const g = game;
  const send = (close, choice) => {
    const r = g.resolve(ME, choice);
    if (!r.ok) return toast(r.error);
    finish(close);
  };
  if (info.type === 'cards') {
    const keys = ALL.filter((r) => g.players[ME].res[r] > 0);
    const pick = Object.fromEntries(ALL.map((r) => [r, 0]));
    return openModal('ck-pending', info.text, (close, redraw) => {
      const total = ALL.reduce((a, r) => a + pick[r], 0);
      return h('div', {},
        keys.map((r) => stepper(`${CARD_ICON[r]} ${CARD_KO[r]} (${g.players[ME].res[r]})`, pick[r], Math.min(g.players[ME].res[r], info.n - total + pick[r]), (v) => { pick[r] = v; redraw(); })),
        h('p', {}, `선택 ${total} / ${info.n}`),
        h('button', { class: 'primary', disabled: total !== info.n, onclick: () => send(close, pick) }, '주기'));
    }, false);
  }
  const label = (o) => {
    if (info.kind === 'pickDeck') return `📜 ${TRACK_KO[o]} (${COM_KO[TRACK_COM[o]]})`;
    if (info.type === 'card') return `📜 ${PROGRESS[g.players[ME].progress[o]].ko}`;
    return `${CARD_ICON[o]} ${CARD_KO[o]}`;
  };
  openModal('ck-pending', info.text, (close) => h('div', {},
    h('div', { class: 'row' }, info.options.map((o) => h('button', { class: 'res-btn', onclick: () => send(close, o) }, label(o))))), false);
}

// 진보 카드 쓰기: 필요한 대상을 먼저 고르게 한다
function playCard(card) {
  const g = game;
  const targets = net ? net.targets[card] || [] : g.cardTargets(ME, card);
  const title = `📜 ${PROGRESS[card].ko}`;
  const go = (args) => {
    picker = null;
    mode = null;
    act(() => g.playProgress(ME, card, args));
  };
  const pickOn = (kind, options, text, on) => {
    if (!options.length) return toast('지금은 고를 대상이 없습니다.');
    picker = { [kind]: options, text, on };
    mode = 'pick';
    render();
  };
  const pickPlayer = (then) => {
    if (!targets.length) return toast('지금은 고를 상대가 없습니다.');
    openModal('ck-card', title, (close) => h('div', {},
      h('p', { class: 'sub' }, PROGRESS[card].help),
      h('div', { class: 'row' }, targets.map((q) => h('button', { class: 'res-btn', onclick: () => { close(); then(q); } }, `${g.players[q].avatar} ${g.name(q)} (${g.publicVP(q)}점)`))),
      h('button', { onclick: close }, '취소')));
  };
  const pickKind = (keys) => openModal('ck-card', title, (close) => h('div', {},
    h('p', { class: 'sub' }, PROGRESS[card].help),
    h('div', { class: 'row' }, keys.map((r) => h('button', { class: 'res-btn', onclick: () => { close(); go({ r }); } }, `${CARD_ICON[r]} ${CARD_KO[r]}`))),
    h('button', { onclick: close }, '취소')));

  switch (card) {
    case 'alchemist': {
      let d1 = 3;
      let d2 = 3;
      const dieRow = (name, value, set) => h('div', { class: 'row' }, h('span', { class: 'label' }, name), [1, 2, 3, 4, 5, 6].map((n) => h('button', { class: 'res-btn' + (value === n ? ' sel' : ''), onclick: () => set(n) }, n)));
      return openModal('ck-card', title, (close, redraw) => h('div', {},
        h('p', { class: 'sub' }, PROGRESS[card].help),
        dieRow('빨간 주사위', d1, (n) => { d1 = n; redraw(); }),
        dieRow('노란 주사위', d2, (n) => { d2 = n; redraw(); }),
        h('p', {}, `합계 ${d1 + d2}`),
        h('div', { class: 'row' }, h('button', { class: 'primary', onclick: () => { close(); go({ d1, d2 }); } }, '이 눈으로 굴리기'), h('button', { onclick: close }, '취소'))));
    }
    case 'engineer': return pickOn('v', targets, '기술자: 성벽을 지을 내 도시를 누르세요.', (v) => go({ v }));
    case 'medicine': return pickOn('v', targets, '의학: 도시로 올릴 내 마을을 누르세요. (광석 2, 곡물 1)', (v) => go({ v }));
    case 'intrigue': return pickOn('v', targets, '음모: 밀어낼 상대 기사를 누르세요.', (v) => go({ v }));
    case 'smith':
      if (targets.length <= 2) return go({ vs: targets });
      return pickOn('v', targets, '대장장이: 올릴 기사를 누르세요. (1/2)', (v1) =>
        pickOn('v', targets.filter((x) => x !== v1), '대장장이: 올릴 기사를 누르세요. (2/2)', (v2) => go({ vs: [v1, v2] })));
    case 'inventor':
      return pickOn('hx', targets, '발명가: 바꿀 숫자 토큰의 타일을 누르세요. (1/2)', (a) =>
        pickOn('hx', targets.filter((x) => x !== a), '발명가: 바꿀 숫자 토큰의 타일을 누르세요. (2/2)', (b) => go({ a, b })));
    case 'diplomat': return pickOn('e', targets, '외교관: 치울 도로를 누르세요. (끝이 열린 도로)', (e) => go({ e }));
    case 'merchant': return pickOn('hx', targets, '상인: 상인을 놓을 타일을 누르세요.', (hex) => go({ hex }));
    case 'deserter': return pickPlayer((q) => go({ q }));
    case 'spy':
      return pickPlayer((q) => peekThen('spy', q, (seen) => openModal('ck-card', `${title}: ${g.name(q)}의 진보 카드`, (close) => h('div', {},
        h('div', { class: 'help-list' }, seen.progress.map((c, i) => h('section', { class: 'help-item' },
          h('h4', {}, `📜 ${PROGRESS[c].ko}`), h('p', {}, PROGRESS[c].help),
          h('button', { onclick: () => { close(); go({ q, i }); } }, '가져오기')))),
        h('button', { onclick: close }, '취소')))));
    case 'masterMerchant':
      return pickPlayer((q) => peekThen('masterMerchant', q, (seen) => {
        const hand = seen.hand;
        const need = Math.min(2, ALL.reduce((a, r) => a + (hand[r] || 0), 0));
        const pick = Object.fromEntries(ALL.map((r) => [r, 0]));
        openModal('ck-card', `${title}: ${g.name(q)}의 손패`, (close, redraw) => {
          const total = ALL.reduce((a, r) => a + pick[r], 0);
          return h('div', {},
            ALL.filter((r) => hand[r] > 0).map((r) => stepper(`${CARD_ICON[r]} ${CARD_KO[r]} (${hand[r]})`, pick[r], Math.min(hand[r], need - total + pick[r]), (v) => { pick[r] = v; redraw(); })),
            h('p', {}, `선택 ${total} / ${need}`),
            h('div', { class: 'row' },
              h('button', { class: 'primary', disabled: total !== need, onclick: () => { close(); go({ q, cards: ALL.flatMap((r) => Array(pick[r]).fill(r)) }); } }, '가져오기'),
              h('button', { onclick: close }, '취소')));
        });
      }));
    case 'commercialHarbor': {
      if (!targets.length) return toast('상품을 가진 상대가 없습니다.');
      const offers = {};
      return openModal('ck-card', title, (close, redraw) => {
        const used = (r) => Object.values(offers).filter((x) => x === r).length;
        return h('div', {},
          h('p', { class: 'sub' }, PROGRESS[card].help),
          targets.map((q) => h('div', {},
            h('div', {}, `${g.players[q].avatar} ${g.name(q)}에게 줄 자원`),
            h('div', { class: 'row' },
              h('button', { class: 'res-btn' + (offers[q] ? '' : ' sel'), onclick: () => { delete offers[q]; redraw(); } }, '안 줌'),
              RES.map((r) => h('button', { class: 'res-btn' + (offers[q] === r ? ' sel' : ''), disabled: offers[q] !== r && g.players[ME].res[r] - used(r) < 1, onclick: () => { offers[q] = r; redraw(); } }, `${RES_ICON[r]} ${RES_KO[r]}`))))),
          h('div', { class: 'row' },
            h('button', { class: 'primary', disabled: !Object.keys(offers).length, onclick: () => { close(); go({ offers: { ...offers } }); } }, '바꾸기'),
            h('button', { onclick: close }, '취소')));
      });
    }
    case 'merchantFleet': return pickKind(ALL);
    case 'resourceMonopoly': return pickKind(RES);
    case 'tradeMonopoly': return pickKind(COM);
    default: return go({});
  }
}

// ------------------------------------------------------------ 도둑

function onRobberHex(hexId) {
  if (game.bishop) return act(() => game.moveRobber(ME, hexId)); // 주교: 닿은 모든 상대에게서 가져온다
  const victims = game.robberVictims(ME, hexId);
  if (victims.length > 1) {
    openModal(
      'victim',
      '누구의 카드를 가져올까요?',
      (close) =>
        h(
          'div',
          { class: 'row' },
          victims.map((q) =>
            h('button', { onclick: () => { close(); act(() => game.moveRobber(ME, hexId, q)); } }, `${game.name(q)} (손패 ${game.cards(q)}장)`),
          ),
        ),
      false,
    );
  } else {
    act(() => game.moveRobber(ME, hexId, victims.length ? victims[0] : null));
  }
}

function onPirateHex(hexId) {
  const victims = game.pirateVictims(ME, hexId);
  if (victims.length > 1) {
    openModal(
      'pirate-victim',
      '누구의 카드를 가져올까요?',
      (close) => h('div', { class: 'row' }, victims.map((q) =>
        h('button', { onclick: () => { close(); act(() => game.movePirate(ME, hexId, q)); } }, `${game.name(q)} (손패 ${game.cards(q)}장)`),
      )),
      false,
    );
  } else {
    act(() => game.movePirate(ME, hexId, victims.length ? victims[0] : null));
  }
}

// ------------------------------------------------------------ 모달

function openModal(kind, title, build, dismissable = true) {
  const overlay = $('#modal');
  closeModal();
  modalKind = kind;
  overlay.hidden = false;
  const box = h('div', { class: 'box' });
  overlay.append(box);
  const close = () => closeModal();
  const redraw = () => box.replaceChildren(h('h3', {}, title), build(close, redraw));
  if (dismissable) overlay.onclick = (ev) => { if (ev.target === overlay) close(); };
  else overlay.onclick = null;
  redraw();
}
function closeModal() {
  const overlay = $('#modal');
  overlay.hidden = true;
  overlay.replaceChildren();
  overlay.onclick = null;
  modalKind = null;
}
function finish(close) {
  close();
  render();
  pump();
}

function stepper(label, value, max, onChange) {
  return h(
    'div',
    { class: 'stepper' },
    h('span', { class: 'label' }, label),
    h('button', { disabled: value <= 0, onclick: () => onChange(value - 1) }, '−'),
    h('span', { class: 'n' }, value),
    h('button', { disabled: value >= max, onclick: () => onChange(value + 1) }, '+'),
  );
}

// ------------------------------------------------------------ 거래 창

const cardSum = (o) => Object.values(o).reduce((a, b) => a + b, 0);

// 누구인지 보여 주는 이름표 (얼굴 + 이름, 테두리는 그 사람 색)
function whoChip(i) {
  const pl = game.players[i];
  return h('span', { class: 'whochip', style: `border-color:${PLAYER_PALETTES[i].fill}` }, `${pl.avatar || '🙂'} ${pl.name}`);
}

// 카드 고르기 판: 카드를 누르면 1장 더하고, − 를 누르면 1장 뺀다
function tiles(keys, counts, maxOf, onChange, noteOf = null) {
  return h('div', { class: 'tiles' }, keys.map((r) => {
    const n = counts[r] || 0;
    const max = maxOf(r);
    return h('div', { class: 'tile' + (n ? ' on' : '') + (max <= 0 && !n ? ' off' : '') },
      h('button', { class: 'tile-main', disabled: n >= max, onclick: () => onChange(r, n + 1), title: `${CARD_KO[r]} 1장 더하기` },
        h('span', { class: 'ico' }, CARD_ICON[r]), h('small', {}, CARD_KO[r]), noteOf ? h('em', {}, noteOf(r)) : null),
      n ? h('b', { class: 'tile-n' }, n) : null,
      n ? h('button', { class: 'tile-minus', onclick: () => onChange(r, n - 1), title: `${CARD_KO[r]} 1장 빼기` }, '−') : null);
  }));
}

// 하나만 고르는 판 (은행 거래)
function choiceTiles(keys, selected, disabledOf, noteOf, onPick) {
  return h('div', { class: 'tiles' }, keys.map((r) =>
    h('div', { class: 'tile' + (selected === r ? ' on' : '') + (disabledOf(r) ? ' off' : '') },
      h('button', { class: 'tile-main', disabled: disabledOf(r), onclick: () => onPick(r) },
        h('span', { class: 'ico' }, CARD_ICON[r]), h('small', {}, CARD_KO[r]), noteOf ? h('em', {}, noteOf(r)) : null))));
}

// 정해진 카드 묶음을 보여 주기만 한다
function shownCards(cards) {
  const keys = game.handKeys().filter((r) => cards[r] > 0);
  if (!keys.length) return h('p', { class: 'sub' }, '없음');
  return h('div', { class: 'tiles show' }, keys.map((r) =>
    h('div', { class: 'tile on' },
      h('div', { class: 'tile-main' }, h('span', { class: 'ico' }, CARD_ICON[r]), h('small', {}, CARD_KO[r])),
      h('b', { class: 'tile-n' }, cards[r]))));
}

// 거래 그림: 내 얼굴 ─ 주는 것 → 상대 얼굴, 내 얼굴 ← 받는 것 ─ 상대 얼굴
// partner: 플레이어 번호, 'all'(모두), 'bank'(은행)
function tradeFace(who) {
  if (who === 'all') return h('div', { class: 'flow-face' }, h('span', { class: 'flow-av' }, '👥'), h('small', {}, '모두'));
  if (who === 'bank') return h('div', { class: 'flow-face' }, h('span', { class: 'flow-av' }, '🏦'), h('small', {}, '은행'));
  const pl = game.players[who];
  return h('div', { class: 'flow-face' + (who === ME ? ' me' : '') },
    h('span', { class: 'flow-av', style: `border-color:${PLAYER_PALETTES[who].fill}` }, pl.avatar || '🙂'),
    h('small', {}, who === ME ? '나' : pl.name));
}
function tradeLane(kind, label, cards) {
  const keys = game.handKeys().filter((r) => cards[r] > 0);
  return h('div', { class: `flow-lane ${kind}` + (keys.length ? '' : ' empty') },
    h('b', {}, label),
    h('div', { class: 'flow-cards' }, keys.length
      ? keys.map((r) => h('span', { class: 'flow-card', title: CARD_KO[r] }, CARD_ICON[r], h('i', {}, `×${cards[r]}`)))
      : h('span', { class: 'flow-none' }, '고르세요')));
}
function tradeFlow(give, get, partner) {
  return h('div', { class: 'trade-flow' },
    tradeFace(ME),
    h('div', { class: 'flow-lanes' }, tradeLane('give', '내가 주는 것', give), tradeLane('get', '내가 받는 것', get)),
    tradeFace(partner));
}
const tradeSummary = (give, get, partner = 'all') => tradeFlow(give, get, partner);

function openAITrade() {
  const offer = game.pendingTrade;
  const mine = game.players[ME].res;
  const can = game.handKeys().every((r) => mine[r] >= (offer.get[r] || 0));
  openModal('ai-trade', `${game.name(offer.from)}의 거래 제안`, (close) =>
    h(
      'div',
      {},
      h('p', { class: 'trade-from' }, whoChip(offer.from), ' 의 거래 제안입니다.'),
      tradeFlow(offer.get, offer.give, offer.from),
      can ? h('p', { class: 'sub' }, '승낙하기 전에는 어떤 카드도 움직이지 않습니다.') : h('p', { class: 'warn' }, '내 손패가 모자라 이대로는 승낙할 수 없습니다.'),
      h('div', { class: 'row' },
        h('button', { class: 'primary', disabled: !can, onclick: () => {
          const r = game.respondTrade(ME, true);
          if (!r.ok) toast(r.error);
          finish(close);
        } }, '승낙'),
        net && !game.players[offer.from].isAI ? null : h('button', { onclick: () => { close(); openCounterTrade(offer); } }, '역제안'),
        h('button', { onclick: () => { game.respondTrade(ME, false); finish(close); } }, '거절'),
      ),
    ),
  false);
}

function openCounterTrade(offer) {
  const keys = game.handKeys();
  const give = Object.fromEntries(keys.map((r) => [r, offer.get[r] || 0]));
  const get = Object.fromEntries(keys.map((r) => [r, offer.give[r] || 0]));
  openModal('counter-trade', `${game.name(offer.from)}에게 역제안`, (close, redraw) => {
    const myHand = game.players[ME].res;
    const theirs = game.players[offer.from].res;
    const set = (o) => (r, v) => { o[r] = v; redraw(); };
    return h(
      'div',
      {},
      h('p', { class: 'trade-from' }, whoChip(offer.from), ' 에게 조건을 바꿔 다시 제안합니다.'),
      h('b', {}, '내가 주는 것'),
      tiles(keys, give, (r) => myHand[r], set(give), (r) => `보유 ${myHand[r]}`),
      h('b', {}, '내가 받는 것'),
      tiles(keys, get, (r) => (net ? 9 : theirs[r]), set(get)),
      tradeSummary(give, get, offer.from),
      h('div', { class: 'row' },
        h('button', { class: 'primary', disabled: !(cardSum(give) && cardSum(get)), onclick: () => {
          if (net) {
            const from = game.name(offer.from);
            close();
            netCall('counter', { give, get }).then((r) => { if (r.ok) toast(r.accepted ? `${iga(from)} 역제안을 승낙했습니다.` : `${iga(from)} 역제안을 거절했습니다.`); });
            return undefined;
          }
          const accepted = aiEvaluateTrade(game, offer.from, ME, give, get);
          const result = game.respondCounterTrade(ME, give, get, accepted);
          if (!result.ok) return toast(result.error);
          toast(accepted ? `${iga(game.name(offer.from))} 역제안을 승낙했습니다.` : `${iga(game.name(offer.from))} 역제안을 거절했습니다.`);
          finish(close);
          return undefined;
        } }, '역제안 보내기'),
        h('button', { onclick: () => { close(); openAITrade(); } }, '원래 제안'),
        h('button', { onclick: () => { game.respondTrade(ME, false); finish(close); } }, '거래 종료'),
      ),
    );
  }, false);
}

function openBankTrade() {
  let give = null;
  let get = null;
  openModal('bank', '은행 / 항구 거래', (close, redraw) => {
    const hand = game.players[ME].res;
    const keys = game.handKeys();
    const ratio = (r) => game.tradeRatio(ME, r);
    return h(
      'div',
      {},
      h('b', {}, '내가 주는 것'),
      choiceTiles(keys, give, (r) => hand[r] < ratio(r), (r) => `${ratio(r)}:1 · 보유 ${hand[r]}`, (r) => { give = r; if (get === r) get = null; redraw(); }),
      h('b', {}, '내가 받는 것'),
      choiceTiles(keys.filter((r) => r !== give), get, (r) => !give || game.bank[r] < 1, null, (r) => { get = r; redraw(); }),
      tradeFlow(give ? { [give]: ratio(give) } : {}, get ? { [get]: 1 } : {}, 'bank'),
      h('div', { class: 'row' },
        h('button', { class: 'primary', disabled: !(give && get), onclick: () => {
          const r = game.bankTrade(ME, give, get);
          if (!r.ok) return toast(r.error);
          finish(close);
          return undefined;
        } }, '거래'),
        h('button', { onclick: close }, '닫기'),
      ),
    );
  });
}

function openPlayerTrade() {
  const keys = game.handKeys();
  const give = Object.fromEntries(keys.map((r) => [r, 0]));
  const get = Object.fromEntries(keys.map((r) => [r, 0]));
  openModal('trade', '플레이어 거래 제안', (close, redraw) => {
    const hand = game.players[ME].res;
    const sum = cardSum;
    const set = (o) => (r, v) => { o[r] = v; redraw(); };
    return h(
      'div',
      {},
      h('b', {}, '내가 주는 것'),
      tiles(keys, give, (r) => hand[r], set(give), (r) => `보유 ${hand[r]}`),
      h('b', {}, '내가 받는 것'),
      tiles(keys, get, () => 9, set(get)),
      tradeSummary(give, get),
      h('div', { class: 'row' },
        ...(net ? netTradeButtons(give, get, sum, close) : [
          h('button', { class: 'primary', disabled: !(sum(give) && sum(get)), onclick: () => {
            const others = game.players.map((_, i) => i).filter((i) => i !== ME);
            for (const q of others) {
              if (aiEvaluateTrade(game, q, ME, give, get) && game.playerTrade(ME, q, give, get).ok) return finish(close);
              game.say(`${iga(game.name(q))} 거래를 거절했습니다.`);
            }
            toast('모두 거절했습니다. 조건을 바꿔 보세요.');
            render();
            return undefined;
          } }, '모두에게 제안'),
        ]),
        h('button', { onclick: close }, '닫기'),
      ),
    );
  });
}

function openDevHelp(selected = null) {
  const types = selected ? [selected] : ['knight', 'roadBuilding', 'yearOfPlenty', 'monopoly', 'victory'];
  openModal('dev-help', selected ? `${DEV_KO[selected]} 카드` : '발전 카드 설명', (close) =>
    h(
      'div',
      {},
      h('p', { class: 'sub' }, '구입한 턴에는 사용할 수 없습니다. 승점 외 카드는 턴마다 1장만 씁니다.'),
      h('div', { class: 'help-list' }, types.map((t) =>
        h('section', { class: 'help-item' }, h('h4', {}, `🃏 ${DEV_KO[t]}`), h('p', {}, DEV_HELP[t])),
      )),
      h('button', { onclick: close }, '닫기'),
    ),
  );
}

function openThreatChoice() {
  openModal('threat', '무엇을 옮길까요?', (close) =>
    h('div', { class: 'row' },
      h('button', { onclick: () => { close(); act(() => game.chooseThreat(ME, 'robber')); } }, '🥷 도둑 · 땅 생산 차단'),
      h('button', { onclick: () => { close(); act(() => game.chooseThreat(ME, 'pirate')); } }, '☠️ 해적 · 배 건설 차단'),
    ),
  false);
}

function openGoldChoice() {
  const need = game.pendingGold[ME];
  const pick = Object.fromEntries(RES.map((r) => [r, 0]));
  openModal('gold', `금광 자원 ${need}장을 고르세요`, (close, redraw) => {
    const total = RES.reduce((a, r) => a + pick[r], 0);
    return h(
      'div',
      {},
      RES.map((r) => stepper(`${RES_ICON[r]} ${RES_KO[r]} (은행 ${game.bank[r]})`, pick[r], Math.min(game.bank[r], need - total + pick[r]), (v) => {
        pick[r] = v;
        redraw();
      })),
      h('p', {}, `선택 ${total} / ${need}`),
      h('button', { class: 'primary', disabled: total !== need, onclick: () => {
        const before = game.lastProduction?.gains.length || 0;
        const result = game.claimGold(ME, pick);
        if (!result.ok) return toast(result.error);
        const fresh = (game.lastProduction?.gains || []).slice(before);
        finish(close);
        requestAnimationFrame(() => flyGains(fresh, 0));
      } }, '받기'),
    );
  }, false);
}

function openDiscard() {
  const need = game.pendingDiscard[ME];
  const keys = game.handKeys();
  const pick = Object.fromEntries(keys.map((r) => [r, 0]));
  openModal('discard', `카드 ${need}장을 버리세요`, (close, redraw) => {
    const total = keys.reduce((a, r) => a + pick[r], 0);
    return h(
      'div',
      {},
      keys.filter((r) => game.players[ME].res[r] > 0).map((r) =>
        stepper(`${CARD_ICON[r]} ${CARD_KO[r]} (${game.players[ME].res[r]})`, pick[r], Math.min(game.players[ME].res[r], need - total + pick[r]), (v) => {
          pick[r] = v;
          redraw();
        }),
      ),
      h('p', {}, `선택 ${total} / ${need}`),
      h('button', { class: 'primary', disabled: total !== need, onclick: () => {
        const r = game.discard(ME, pick);
        if (!r.ok) return toast(r.error);
        finish(close);
      } }, '버리기'),
    );
  }, false);
}

function openYearOfPlenty() {
  const picks = [];
  openModal('yop', '풍년: 은행에서 자원 2개 받기', (close, redraw) =>
    h(
      'div',
      {},
      h('div', { class: 'row' }, RES.map((r) =>
        h('button', { class: 'res-btn', disabled: picks.length >= 2 || game.bank[r] < picks.filter((x) => x === r).length + 1, onclick: () => { picks.push(r); redraw(); } }, `${RES_ICON[r]} ${RES_KO[r]}`),
      )),
      h('p', {}, `고른 자원: ${picks.map((r) => RES_ICON[r]).join(' ') || '없음'}`),
      h('div', { class: 'row' },
        h('button', { class: 'primary', disabled: picks.length !== 2, onclick: () => {
          const r = game.playYearOfPlenty(ME, picks[0], picks[1]);
          if (!r.ok) return toast(r.error);
          finish(close);
        } }, '받기'),
        h('button', { onclick: () => { picks.length = 0; redraw(); } }, '다시 고르기'),
        h('button', { onclick: close }, '닫기'),
      ),
    ),
  );
}

function openMonopoly() {
  openModal('mono', '독점: 한 자원을 모두 가져옵니다', (close) =>
    h(
      'div',
      {},
      h('div', { class: 'row' }, RES.map((r) =>
        h('button', { class: 'res-btn', onclick: () => {
          const res = game.playMonopoly(ME, r);
          if (!res.ok) return toast(res.error);
          finish(close);
        } }, `${RES_ICON[r]} ${RES_KO[r]}`),
      )),
      h('button', { onclick: close }, '닫기'),
    ),
  );
}

function statsView() {
  const g = game;
  const over = g.phase === 'gameOver';
  const max = Math.max(1, ...Object.values(g.stats.dice));
  return h(
    'div',
    {},
    h('h4', { class: 'stat-title' }, `주사위 ${g.rollCount}번`),
    h('div', { class: 'histo' }, Object.keys(g.stats.dice).map((n) => {
      const count = g.stats.dice[n];
      return h('div', { class: 'bar' + (n === '7' ? ' seven' : '') },
        h('span', { class: 'cnt' }, count),
        h('i', { style: `height:${Math.round((count / max) * 100)}%` }),
        h('b', {}, n));
    })),
    h('table', { class: 'score' },
      h('tr', {}, ['플레이어', '승점', '받은 자원', '뺏은 카드'].map((x) => h('th', {}, x))),
      g.players.map((pl, i) => h('tr', {},
        h('td', {}, `${pl.avatar || ''} ${pl.name}`),
        h('td', {}, over || (i === ME && !spectate) ? g.totalVP(i) : g.publicVP(i)),
        h('td', {}, g.stats.gained[i]),
        h('td', {}, g.stats.stolen[i]))),
    ),
  );
}

function openStats() {
  openModal('stats', '📊 통계', (close) => h('div', {}, statsView(), h('button', { onclick: close }, '닫기')));
}

// 끝났을 때: 사람마다 승점이 어디서 나왔는지 표로 보여 준다. 아무도 못 받은 칸은 뺀다.
function scoreTable() {
  const g = game;
  const ck = g.variant === 'ck';
  const count = (p, type) => Object.values(g.buildings).filter((b) => b.owner === p && b.type === type).length;
  const cols = [
    ['마을', (p) => count(p, 'settlement')],
    ['도시', (p) => count(p, 'city') * 2],
    ['항구 마을', (p) => count(p, 'harbor') * 2],
    [g.variant === 'seafarers' ? '최장교역로' : '최장도로', (p) => (g.longestHolder === p ? 2 : 0)],
    ['최대기사단', (p) => (g.armyHolder === p ? 2 : 0)],
    ['점수 카드', (p) => g.vpCards(p) + (ck ? g.players[p].vp.length : 0)],
    ['새 섬', (p) => g.players[p].specialVP || 0],
    ['대도시', (p) => (ck ? 2 * TRACKS.filter((t) => g.metro[t]?.owner === p).length : 0)],
    ['수호자', (p) => (ck ? g.players[p].defender : 0)],
    ['상인', (p) => (ck && g.merchant?.owner === p ? 1 : 0)],
  ];
  const rows = g.players.map((pl, p) => {
    const parts = cols.map(([, fn]) => fn(p));
    const total = g.totalVP(p);
    return { pl, p, parts, total, rest: total - parts.reduce((a, b) => a + b, 0) };
  }).sort((a, b) => (b.p === g.winner) - (a.p === g.winner) || b.total - a.total);
  const shown = cols.map((_, i) => rows.some((r) => r.parts[i] > 0));
  const hasRest = rows.some((r) => r.rest !== 0);
  return h('div', { class: 'vp-wrap' },
    h('p', { class: 'stat-title' }, `승점 계산 (목표 ${g.targetVP}점)`),
    h('table', { class: 'score vp' },
      h('tr', {}, h('th', {}, '사람'), cols.map(([name], i) => (shown[i] ? h('th', {}, name) : null)), hasRest ? h('th', {}, '기타') : null, h('th', {}, '합계')),
      rows.map((r) => h('tr', { class: r.p === g.winner ? 'win' : '' },
        h('td', {}, h('i', { class: 'dot', style: `background:${PLAYER_PALETTES[r.p].fill}` }), r.pl.name),
        r.parts.map((n, i) => (shown[i] ? h('td', {}, n || '·') : null)),
        hasRest ? h('td', {}, r.rest || '·') : null,
        h('td', {}, h('b', {}, r.total))))));
}

function openGameOver() {
  const g = game;
  const won = g.winner === ME && !spectate;
  const level = g.players.find((p) => p.isAI)?.level || 'normal';
  openModal('over', won ? '🎉 승리!' : `🏆 ${g.name(g.winner)} 승리`, () =>
    h(
      'div',
      {},
      h('p', { class: 'sub' }, `${VARIANT_KO[g.variant] || ''} · ${g.n}인 · ${Math.ceil(g.turnNo / g.n)}라운드`),
      scoreTable(),
      statsView(),
      h('div', { class: 'row' },
        net ? null : h('button', { class: 'primary', onclick: () => startGame(g.n, 0, g.variant, level) }, '같은 설정으로 다시'),
        h('button', { onclick: () => { if (net) leaveNet(true); showStart(); } }, '처음 화면'),
        h('button', { onclick: () => { closeModal(); modalKind = 'over'; } }, '보드 보기'),
      ),
    ),
  false);
}

// ------------------------------------------------------------ 효과: 주사위, 소리, 말풍선

const PIP_CELLS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
function setDie(el, value) {
  el.replaceChildren(...Array.from({ length: 9 }, (_, i) => h('span', { class: PIP_CELLS[value]?.includes(i) ? 'pip on' : 'pip' })));
}
function showDice(animate) {
  const tray = $('#dice-tray');
  if (!game.dice) {
    tray.classList.add('stale'); // 다음 굴림 전까지 지난 눈을 흐리게 둔다
    return;
  }
  const total = game.dice[0] + game.dice[1];
  setDie($('#die1'), game.dice[0]);
  setDie($('#die2'), game.dice[1]);
  $('#dice-sum').textContent = String(total);
  const ck = game.variant === 'ck';
  const ev = $('#event-die');
  ev.hidden = !ck || !game.eventDie;
  ev.replaceChildren(...rich({ ship: '⛵', trade: '🟡', politics: '🔵', science: '🟢' }[game.eventDie] || ''));
  ev.dataset.tip = ck && game.eventDie ? (game.eventDie === 'ship' ? '사건 주사위: 배\n야만인 배가 한 칸 다가옵니다.' : `사건 주사위: ${TRACK_KO[game.eventDie]} 성문\n빨간 주사위 눈이 (${TRACK_KO[game.eventDie]} 발전 단계+1) 이하인 사람은 진보 카드를 뽑습니다.`) : '';
  tray.dataset.tip = `주사위 합 ${total}${total === 7 ? '\n7이 나오면 자원이 나오지 않고, 손패가 많은 사람은 절반을 버립니다.' : `\n숫자 ${total}이 적힌 타일에서 자원이 나옵니다.`}${ck ? '\n빨간 주사위는 진보 카드를 뽑을 때도 씁니다.' : ''}`;
  $('#die1').classList.toggle('red', ck);
  tray.hidden = false;
  tray.classList.remove('stale');
  tray.classList.toggle('seven', total === 7);
  if (animate) {
    tray.classList.remove('rolling');
    void tray.offsetWidth; // 애니메이션을 처음부터 다시 재생
    tray.classList.add('rolling');
  }
}

function popGain(text) {
  const el = $('#gain-pop');
  el.replaceChildren(...rich(text));
  el.hidden = false;
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
}

let actx = null;
function audioReady() {
  if (!settings.sound) return false;
  try {
    actx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
  } catch {
    actx = null;
  }
  return !!actx && actx.state === 'running';
}
// 브라우저는 사용자가 한 번 누른 뒤에만 소리를 허용한다.
document.addEventListener('pointerdown', () => { audioReady(); }, { passive: true });
// 단축키: 스페이스 = 주사위 굴리기, Esc = 건설 고르기 취소
document.addEventListener('keydown', (ev) => {
  if (!game || spectate || modalKind || ev.repeat) return;
  if (ev.target instanceof HTMLElement && ['BUTTON', 'INPUT', 'SELECT', 'TEXTAREA'].includes(ev.target.tagName)) return;
  if (ev.code === 'Space' && game.phase === 'roll' && game.waitingFor() === ME) {
    ev.preventDefault();
    act(() => game.roll(ME));
  } else if (ev.key === 'Escape' && mode) {
    mode = null;
    picker = null;
    selectedShip = null;
    render();
  }
});

function tone(freq, at, dur, type = 'sine', vol = 0.07) {
  const osc = actx.createOscillator();
  const gain = actx.createGain();
  const t0 = actx.currentTime + at;
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(actx.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.03);
}
const SFX = {
  dice: () => [0, 0.06, 0.13, 0.21].forEach((at) => tone(220 + Math.random() * 260, at, 0.05, 'square', 0.035)),
  build: () => { tone(392, 0, 0.09, 'triangle'); tone(523, 0.08, 0.14, 'triangle'); },
  trade: () => { tone(880, 0, 0.1); tone(1175, 0.09, 0.16); },
  danger: () => { tone(196, 0, 0.16, 'sawtooth', 0.05); tone(147, 0.13, 0.24, 'sawtooth', 0.05); },
  score: () => [523, 659, 784].forEach((f, i) => tone(f, i * 0.09, 0.16, 'triangle')),
  turn: () => { tone(659, 0, 0.1); tone(880, 0.1, 0.2); },
  win: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.12, 0.26, 'triangle', 0.09)),
  lose: () => [440, 370, 311, 262].forEach((f, i) => tone(f, i * 0.16, 0.28, 'sine', 0.06)),
};
function sfx(name) {
  if (audioReady() && SFX[name]) SFX[name]();
}

const CHAT = {
  steal: ['미안, 잘 쓸게요 😏', '이건 제가 가져갈게요!', '카드 고마워요~'],
  robbed: ['앗, 내 카드…', '두고 봐요!', '그건 아끼던 건데 😢'],
  brag: ['이제 제가 앞서가네요 ✨', '점수 카드 접수!', '따라올 수 있겠어요?'],
  city: ['도시 완성! 🏙️', '생산량 두 배~'],
  refuse: ['그 조건은 좀… 🙅', '다른 걸로 해봐요.'],
  win: ['좋은 승부였어요! 🏆', '제가 이겼네요 😎'],
  lose: ['축하해요, 졌네요 👏', '다음엔 안 져요!'],
};
function say(who, kind) {
  const lines = CHAT[kind];
  chat = { who, text: lines[Math.floor(Math.random() * lines.length)], until: Date.now() + 3600 };
  setTimeout(() => { if (game && chat && Date.now() >= chat.until) { chat = null; renderSide(); } }, 3700);
}
function chatFor(line) {
  game.players.forEach((pl, i) => {
    if (!pl.isAI) return;
    const nm = pl.name;
    if (line.includes(`${iga(nm)} 나에게서 카드 1장`)) say(i, 'steal');
    else if (line.includes(`내가 ${nm}에게서 카드 1장`)) say(i, 'robbed');
    else if (line.includes(`${nm}에게`) && line.includes('점수 카드(+2)가 넘어갔습니다')) say(i, 'brag');
    else if (line.includes(`${iga(nm)} 최대 기사단을 차지`)) say(i, 'brag');
    else if (line.includes(`${iga(nm)} 나의 역제안을 거절`) || line.includes(`${iga(nm)} 거래를 거절`)) say(i, 'refuse');
    else if (line.trimStart().startsWith(`${nm}: 도시로`) && Math.random() < 0.5) say(i, 'city');
  });
}

// 직전 화면과 비교해 새로 일어난 일에만 효과를 낸다.
// ------------------------------------------------------------ 날아가는 자원, 굴러가는 주사위

function still() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
function flyLayer() {
  let layer = $('#fly-layer');
  if (!layer) {
    layer = h('div', { id: 'fly-layer' });
    document.body.append(layer);
  }
  return layer;
}
// 화면 위의 자리 세 가지: 플레이어 표시, 은행, 타일
function seatPoint(p) {
  const el = document.querySelector(`.seat-badge[data-player="${Number(p)}"]`);
  if (!el) return null;
  const box = el.getBoundingClientRect();
  if (!box.width) { // 휴대폰에서 플레이어 표시가 접혀 있으면 귀퉁이 버튼으로 보낸다
    const b = $(Number(p) === ME && !spectate ? '#m-side' : '#m-seats').getBoundingClientRect();
    return b.width ? { x: b.left + b.width / 2, y: b.top + b.height / 2 } : null;
  }
  return { x: box.left + 36, y: box.top + box.height / 2 };
}
function bankPoint() {
  const box = $('#bank').getBoundingClientRect();
  return box.width ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : null;
}
// 은행 버튼이 땅(마을 자리)이나 항구를 가리지 않게, 판 왼쪽·오른쪽 가장자리에서 가장 빈 바다를 찾아 옮긴다.
// 휴대폰에서는 귀퉁이에 고정이라 건드리지 않는다.
function placeBank() {
  const bank = $('#bank');
  bank.style.left = '';
  bank.style.top = '';
  if (!game || window.matchMedia('(max-width: 700px)').matches) return;
  const ctm = $('#board').getScreenCTM();
  const box = $('#board-box').getBoundingClientRect();
  if (!ctm || !box.width) return;
  const B = game.board;
  const land = new Set(B.hexes.filter((x) => x.terrain !== 'sea' && x.terrain !== 'fog' && x.terrain !== 'unknown').map((x) => x.id));
  const at = (x, y) => new DOMPoint(x * S, y * S).matrixTransform(ctm);
  const pts = [
    ...Object.values(B.vertices).filter((v) => v.hexes.some((id) => land.has(id))).map((v) => at(v.x, v.y)),
    ...B.ports.map((p) => at(p.x, p.y)),
  ];
  const blocks = [...document.querySelectorAll('.seat-badge, .handrow, #dice-tray:not([hidden]), #ck-hud:not([hidden])')].map((el) => el.getBoundingClientRect());
  const w = bank.offsetWidth;
  const ht = bank.offsetHeight;
  const gap = (x, y) => { // 이 자리에 두었을 때 가장 가까운 땅·항구까지의 거리
    if (blocks.some((r) => x < r.right + 8 && x + w > r.left - 8 && y < r.bottom + 8 && y + ht > r.top - 8)) return -1;
    let best = Infinity;
    for (const p of pts) best = Math.min(best, Math.hypot(Math.max(x - p.x, 0, p.x - (x + w)), Math.max(y - p.y, 0, p.y - (y + ht))));
    return best;
  };
  const mid = box.top + box.height / 2 - ht / 2;
  // 왼쪽 가운데부터 위아래로, 그다음 오른쪽을 본다. 충분히 빈 첫 자리를 쓰고, 없으면 가장 빈 자리를 쓴다.
  const spots = [];
  for (const x of [box.left + 14, box.right - 14 - w]) {
    for (let dy = 0; dy <= box.height / 2 - ht / 2 - 14; dy += 12) spots.push(...(dy ? [[x, mid - dy], [x, mid + dy]] : [[x, mid]]));
  }
  let pick = null;
  for (const [x, y] of spots) {
    const g = gap(x, y);
    if (g >= 26) { pick = { x, y, g }; break; }
    if (g > (pick?.g ?? 0)) pick = { x, y, g };
  }
  if (!pick) return;
  bank.style.left = `${Math.round(pick.x - box.left)}px`;
  bank.style.top = `${Math.round(pick.y - box.top)}px`;
}
window.addEventListener('resize', placeBank);

function hexPoint(id) {
  const hex = game.board.hexes[id];
  const ctm = $('#board').getScreenCTM();
  if (!hex || !ctm) return null;
  const pt = new DOMPoint(hex.x * S, hex.y * S + 4).matrixTransform(ctm);
  return { x: pt.x, y: pt.y };
}
// 도착한 곳을 잠깐 반짝인다
function flash(selector) {
  const el = document.querySelector(selector);
  if (!el) return;
  el.classList.remove('got');
  void el.offsetWidth;
  el.classList.add('got');
}
const flashSeat = (p) => flash(`.seat-badge[data-player="${Number(p)}"]`);

// 자원 그림 하나가 from에서 to로 포물선을 그리며 날아간다
function flyChip(from, to, res, color, delay, kind, done) {
  if (!from || !to) return;
  const chip = h('div', { class: `fly-chip r-${res}`, 'data-kind': kind, style: `border-color:${color}` }, CARD_ICON[res] || RES_ICON[res] || '');
  flyLayer().append(chip);
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const lift = Math.min(90, Math.abs(dx) * 0.25 + 30);
  const at = (x, y, scale) => `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${scale})`;
  const anim = chip.animate(
    [
      { transform: at(from.x, from.y, 0.4), opacity: 0 },
      { transform: at(from.x, from.y - 26, 1.25), opacity: 1, offset: 0.22 },
      { transform: at(from.x + dx * 0.55, from.y + dy * 0.55 - lift, 1.1), opacity: 1, offset: 0.62 },
      { transform: at(to.x, to.y, 0.55), opacity: 0.9 },
    ],
    { duration: 1150, delay, easing: 'ease-in-out', fill: 'both' },
  );
  anim.onfinish = () => {
    chip.remove();
    if (done) done();
  };
}

// 주사위로 받은 자원이 타일에서 그 플레이어 표시로 날아간다. wait: 주사위가 멈출 때까지 기다리는 시간.
function flyGains(list = null, wait = 0) {
  const gains = Array.isArray(list) ? list : game?.lastProduction?.gains;
  if (!gains || !gains.length || still()) return;
  let order = 0;
  for (const gain of gains) {
    if (!PLAYER_PALETTES[gain.player]) continue;
    const from = hexPoint(gain.hex);
    const to = seatPoint(gain.player);
    for (let k = 0; k < gain.n; k++) flyChip(from, to, gain.res, PLAYER_PALETTES[gain.player].fill, wait + order++ * 140, 'gain', () => flashSeat(gain.player));
  }
}

// 교환: 준 자원이 상대(은행 또는 다른 사람)에게 가고, 받은 자원이 돌아온다
function flyTrades(list) {
  if (still()) return;
  let order = 0;
  for (const tr of list) {
    const bank = tr.kind === 'bank';
    if (!PLAYER_PALETTES[tr.p] || (!bank && !PLAYER_PALETTES[tr.q])) continue;
    const mine = seatPoint(tr.p);
    const other = bank ? bankPoint() : seatPoint(tr.q);
    const myColor = PLAYER_PALETTES[tr.p].fill;
    const otherColor = bank ? '#6a4a2f' : PLAYER_PALETTES[tr.q].fill;
    const arrived = bank ? () => flash('#bank') : () => flashSeat(tr.q);
    for (const [r, n] of Object.entries(tr.give || {})) for (let k = 0; k < Math.min(n, 12); k++) flyChip(mine, other, r, myColor, order++ * 120, 'trade', arrived);
    order += 3; // 준 것이 먼저 떠나고, 조금 뒤에 받을 것이 온다
    for (const [r, n] of Object.entries(tr.get || {})) for (let k = 0; k < Math.min(n, 12); k++) flyChip(other, mine, r, otherColor, order++ * 120, 'trade', () => flashSeat(tr.p));
    order += 2;
  }
}

// 주사위를 굴린 사람 자리에서 주사위가 판 가운데로 굴러 나온다. 멈출 때까지 걸리는 시간을 돌려준다.
let diceTimers = [];
function rollDiceAnim() {
  const tray = $('#dice-tray');
  diceTimers.forEach(clearInterval);
  diceTimers = [];
  document.querySelectorAll('.dice-roll').forEach((el) => el.remove());
  tray.classList.remove('pending');
  if (still() || !game.dice) return 0;
  const box = $('#board-box').getBoundingClientRect();
  const from = seatPoint(game.current) || { x: box.left + box.width / 2, y: box.top + 40 };
  const trayBox = tray.getBoundingClientRect();
  const home = { x: trayBox.left + trayBox.width / 2, y: trayBox.top + trayBox.height / 2 };
  const cx = box.left + box.width / 2;
  const cy = box.top + box.height / 2;
  const ck = game.variant === 'ck';
  const faces = [{ value: game.dice[0], red: ck }, { value: game.dice[1] }];
  if (ck && game.eventDie) faces.push({ event: { ship: '⛵', trade: '🟡', politics: '🔵', science: '🟢' }[game.eventDie] || '' });
  const at = (x, y, turn, scale) => `translate(${x}px, ${y}px) translate(-50%, -50%) rotate(${turn}deg) scale(${scale})`;
  tray.classList.add('pending'); // 굴러가는 동안 작은 주사위판의 눈은 가린다
  faces.forEach((face, i) => {
    const die = h('div', { class: 'die big dice-roll' + (face.red ? ' red' : '') + (face.event !== undefined ? ' event' : '') });
    flyLayer().append(die);
    const shuffleFace = () => { if (face.event === undefined) setDie(die, 1 + Math.floor(Math.random() * 6)); };
    shuffleFace();
    const flick = setInterval(shuffleFace, 75);
    diceTimers.push(flick);
    const tx = cx + (i - (faces.length - 1) / 2) * 84 + (Math.random() - 0.5) * 22;
    const ty = cy + (Math.random() - 0.5) * 36;
    const dir = i % 2 ? -1 : 1;
    const end = dir * 720 + (Math.random() - 0.5) * 26; // 두 바퀴 돌고 살짝 비뚤게 멈춘다
    const thrown = die.animate(
      [
        { transform: at(from.x, from.y, 0, 0.45), opacity: 0.3 },
        { transform: at(from.x + (tx - from.x) * 0.6, from.y + (ty - from.y) * 0.6 - 70, end * 0.62, 1.25), opacity: 1, offset: 0.55 },
        { transform: at(tx, ty, end * 0.93, 1), offset: 0.84 },
        { transform: at(tx, ty - 13, end * 0.97, 1.05), offset: 0.92 },
        { transform: at(tx, ty, end, 1) },
      ],
      { duration: DICE_THROW_MS, delay: i * 40, easing: 'cubic-bezier(0.3, 0.6, 0.4, 1)', fill: 'both' },
    );
    thrown.onfinish = () => {
      clearInterval(flick);
      if (face.event === undefined) setDie(die, face.value);
      else die.replaceChildren(...rich(face.event));
      die.classList.add('landed');
      // 잠깐 보여 준 뒤 위쪽 주사위판으로 들어간다
      const out = die.animate(
        [{ transform: at(tx, ty, end, 1), opacity: 1 }, { transform: at(home.x, home.y, 0, 0.5), opacity: 0.2 }],
        { duration: 320, delay: 650, easing: 'ease-in', fill: 'forwards' },
      );
      out.onfinish = () => {
        die.remove();
        if (!document.querySelector('.dice-roll')) tray.classList.remove('pending');
      };
    };
  });
  return DICE_THROW_MS + 80;
}

function effects() {
  const g = game;
  const now = {
    roll: g.rollCount,
    log: g.log.length,
    turn: g.phase === 'roll' && g.waitingFor() === ME && !spectate,
    trade: g.tradeSeq || 0,
    res: { ...g.players[ME].res },
    over: g.phase === 'gameOver',
  };
  if (!seen) {
    showDice(false);
    seen = now;
    return;
  }
  const rolled = now.roll !== seen.roll;
  showDice(rolled);
  if (rolled) {
    const wait = rollDiceAnim();
    diceBusyUntil = Date.now() + wait + (wait ? 300 : 0);
    requestAnimationFrame(() => flyGains(null, wait)); // 옆 패널이 다시 그려진 뒤, 주사위가 멈추면 날린다
  }
  const trades = (g.trades || []).filter((tr) => tr.seq > seen.trade);
  if (trades.length) requestAnimationFrame(() => flyTrades(trades));
  const fresh = g.log.slice(seen.log);
  const kinds = new Set(fresh.map(logKind));
  if (now.over && !seen.over) {
    sfx(g.winner === ME && !spectate ? 'win' : 'lose');
    const ais = g.players.map((p, i) => (p.isAI ? i : -1)).filter((i) => i >= 0);
    if (g.players[g.winner].isAI) say(g.winner, 'win');
    else if (ais.length) say(ais[Math.floor(Math.random() * ais.length)], 'lose');
  } else {
    if (rolled) sfx('dice');
    else if (kinds.has('score')) sfx('score');
    else if (kinds.has('danger')) sfx('danger');
    else if (kinds.has('build')) sfx('build');
    else if (fresh.some((line) => line.includes('↔'))) sfx('trade');
    else if (now.turn && !seen.turn) sfx('turn');
    fresh.forEach(chatFor);
  }
  if (!spectate) {
    const gains = g.handKeys().filter((r) => now.res[r] > (seen.res[r] || 0)).map((r) => `${CARD_ICON[r]} +${now.res[r] - (seen.res[r] || 0)}`);
    if (gains.length) popGain(gains.join('   '));
  }
  seen = now;
}

// ------------------------------------------------------------ 안내 메시지

let toastTimer = null;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
}

{
  const q = new URLSearchParams(location.search);
  const n = Number(q.get('players'));
  if (n === 3 || n === 4) startGame(n, Number(q.get('seed')) || 0, q.get('variant') || 'base', q.get('level') || 'normal', q.get('scenario') || 'shores');
  else {
    // 다른 게임 화면에서 넘어온 링크(?variant=...)면 그 게임을 골라 둔다
    if (VARIANT_KO[q.get('variant')]) {
      settings.variant = q.get('variant');
      saveJSON(SETTINGS_KEY, settings);
    }
    renderStart();
  }
}

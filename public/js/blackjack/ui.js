// 블랙잭 화면. 혼자 할 때는 규칙이 이 브라우저에서 돌고, 방에서는 서버에서 돈다.
import { BlackjackGame, handValue, isNatural, rankOf, suitOf, mulberry32, RANK_LABEL, SUIT_KO, MIN_BET, MAX_BET, START_CHIPS } from './engine.js';
import { blackjackAiStep } from './ai.js';
import { api, openStream } from '../net.js';

const $ = (sel) => document.querySelector(sel);
const SVGNS = 'http://www.w3.org/2000/svg';
// 글자는 모두 텍스트로만 넣는다 (innerHTML을 쓰지 않는다)
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const kid of kids.flat()) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}
// 카드 무늬 (직접 그린 그림)
const SUIT_PATH = [
  'M12 2C8 7 3 10 3 14.5A4.5 4.5 0 0 0 11 16.5C10.8 19 10 20.5 8.5 22H15.5C14 20.5 13.2 19 13 16.5A4.5 4.5 0 0 0 21 14.5C21 10 16 7 12 2Z',
  'M12 21C5 15 2 11 2 7.5A5 5 0 0 1 12 6A5 5 0 0 1 22 7.5C22 11 19 15 12 21Z',
  'M12 2L20 12L12 22L4 12Z',
  'M12 2.5a4.5 4.5 0 1 1-.01 0ZM6.5 10a4.5 4.5 0 1 1-.01 0ZM17.5 10a4.5 4.5 0 1 1-.01 0ZM11 13h2c0 4 1 7 2.5 9h-7c1.5-2 2.5-5 2.5-9Z',
];
function suitSvg(suit) {
  const svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'suit');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVGNS, 'path');
  path.setAttribute('d', SUIT_PATH[suit]);
  svg.append(path);
  return svg;
}

const PALETTE = ['#2f90d0', '#d94b47', '#ec8b24', '#ece8df'];
const LEVEL_KO = { easy: '감으로', normal: '정석대로' };
const SAVE_KEY = 'bj-save-v1';
const SETTINGS_KEY = 'bj-settings-v1';
const ROOM_KEY = 'bj-room-v1';
const OTHER_ROOMS = { tiles: ['tiles-room-v1', 'tiles.html'], base: ['catan-room-v1', './'], seafarers: ['catan-room-v1', './'], ck: ['catan-room-v1', './'] };
const AI_DELAY = 800;
const CHIP_STEPS = [10, 50, 100, 500];

let game = null;
let ME = 0;
let spectate = false;
let aiTimer = null;
let net = null; // { code, token, seat, room, busy, needV, lastV, status, stop }
let draft = 0; // 걸려고 고른 칩
let draftFor = ''; // 어느 판의 칩인지
let seen = new Map(); // 이미 그린 카드 → { t, k } (새 카드만 날아오게 한다)
let primed = false;
let overShown = false;
const query = new URLSearchParams(location.search);
let joinCode = (query.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);

// localStorage 값은 믿지 않는다. 읽은 뒤 허용된 값인지 다시 확인한다.
function loadJSON(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
function saveJSON(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* 저장소를 못 쓰면 저장 없이 진행한다 */ }
}
function dropKey(key) {
  try { localStorage.removeItem(key); } catch { /* 무시 */ }
}
const settings = { players: 1, level: 'normal', nick: '' };
{
  const stored = loadJSON(SETTINGS_KEY) || {};
  if ([1, 2, 3, 4].includes(stored.players)) settings.players = stored.players;
  if (LEVEL_KO[stored.level]) settings.level = stored.level;
  if (typeof stored.nick === 'string') settings.nick = stored.nick.slice(0, 10);
}
const validSave = (s) => !!s && [1, 2, 3, 4].includes(s.players) && !!LEVEL_KO[s.level] && typeof s.data === 'string';
function savedRoom() {
  const r = loadJSON(ROOM_KEY);
  return r && typeof r.code === 'string' && /^[A-Z0-9]{6}$/.test(r.code) && typeof r.token === 'string' && Number.isInteger(r.seat) ? r : null;
}

// ------------------------------------------------------------ 알림, 창

let toastTimer = null;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2800);
}
function openModal(title, build, dismissable = true) {
  const overlay = $('#modal');
  closeModal();
  overlay.hidden = false;
  const box = h('div', { class: 'box' });
  overlay.append(box);
  box.replaceChildren(h('h3', {}, title), build(closeModal));
  overlay.onclick = dismissable ? (ev) => { if (ev.target === overlay) closeModal(); } : null;
}
function closeModal() {
  const overlay = $('#modal');
  overlay.hidden = true;
  overlay.replaceChildren();
  overlay.onclick = null;
}

// ------------------------------------------------------------ 시작 화면

function renderStart() {
  if (net && !game) return renderLobby();
  const seg = (key, options) =>
    h('div', { class: 'seg' }, options.map(([value, label, sub]) =>
      h('button', { class: settings[key] === value ? 'sel' : '', onclick: () => { settings[key] = value; saveJSON(SETTINGS_KEY, settings); renderStart(); } }, h('b', {}, label), h('small', {}, sub))));
  const save = loadJSON(SAVE_KEY);
  const room = savedRoom();
  const nick = h('input', { class: 'txt', maxlength: 10, placeholder: '내 별명', value: settings.nick, 'aria-label': '내 별명',
    oninput: (ev) => { settings.nick = ev.target.value.slice(0, 10); saveJSON(SETTINGS_KEY, settings); } });
  const code = h('input', { class: 'txt code', maxlength: 6, placeholder: '초대 코드', value: joinCode, 'aria-label': '초대 코드', autocapitalize: 'characters', autocomplete: 'off',
    oninput: (ev) => { joinCode = ev.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); ev.target.value = joinCode; } });
  $('#start-panel').replaceChildren(...[
    validSave(save) ? h('button', { class: 'resume', onclick: resumeGame }, h('b', {}, '▶ 이어하기'), h('small', {}, save.players > 1 ? `AI 손님 ${save.players - 1}명과` : '나 혼자')) : null,
    h('div', { class: 'opt' }, h('h3', {}, '탁자에 앉는 사람'), seg('players', [[1, '나 혼자', '딜러와 둘이'], [2, '2명', '나 + AI 1명'], [3, '3명', '나 + AI 2명'], [4, '4명', '나 + AI 3명']])),
    h('div', { class: 'opt' }, h('h3', {}, 'AI 손님이 두는 법'), seg('level', [['easy', '감으로', '17 미만이면 받음'], ['normal', '정석대로', '기본 전략표대로']])),
    h('button', { class: 'primary start-go', onclick: () => startGame(settings.players, settings.level, 0) }, '혼자 시작 (나 vs 딜러)'),
    h('div', { class: 'opt multi' },
      h('h3', {}, '친구와 함께 (초대 코드)'),
      room ? h('button', { class: 'resume', onclick: () => enterRoom(room) }, h('b', {}, '▶ 방으로 돌아가기'), h('small', {}, `초대 코드 ${room.code}`)) : null,
      h('div', { class: 'row' }, nick, h('button', { onclick: createRoom }, '방 만들기')),
      h('div', { class: 'row' }, code, h('button', { onclick: joinRoom }, '코드로 들어가기')),
      h('p', { class: 'sub hint' }, `방은 ${Math.max(2, settings.players)}자리로 만들어집니다. 빈자리는 AI가 채웁니다. 모두 같은 딜러와 겨룹니다.`)),
    h('button', { onclick: openRules }, '📖 규칙 보기'),
  ].filter(Boolean));
  return undefined;
}

function renderLobby() {
  const room = net.room;
  const link = `${location.origin}/blackjack.html?room=${net.code}`;
  const copy = () => {
    const failed = () => toast('복사하지 못했습니다. 주소를 직접 골라 복사하세요.');
    if (navigator.clipboard) navigator.clipboard.writeText(link).then(() => toast('주소를 복사했습니다.'), failed);
    else failed();
  };
  $('#start-panel').replaceChildren(...[
    h('div', { class: 'lobby-code' }, h('small', {}, '초대 코드'), h('b', {}, net.code)),
    h('div', { class: 'row' }, h('input', { class: 'txt', readonly: true, value: link, 'aria-label': '초대 주소', onclick: (ev) => ev.target.select() }), h('button', { onclick: copy }, '주소 복사')),
    h('p', { class: 'sub' }, room ? `블랙잭 · ${room.n}자리` : net.status === 'offline' ? '연결이 끊겼습니다. 다시 잇는 중…' : '연결하는 중…'),
    room ? h('div', { class: 'seats' }, room.seats.map((s, i) =>
      h('div', { class: 'seat' + (s ? '' : ' empty') }, h('i', { style: `background:${PALETTE[i]}` }),
        s ? `${s.name}${i === net.seat ? ' (나)' : ''}${i === 0 ? ' · 방장' : ''}` : '빈자리 (시작하면 AI)'))) : null,
    room && net.seat === 0
      ? h('button', { class: 'primary start-go', onclick: async () => { const r = await api(`rooms/${net.code}/start`, {}, net.token); if (!r.ok) toast(r.error); } }, '게임 시작')
      : h('p', { class: 'sub' }, '방장이 시작하기를 기다리는 중…'),
    h('button', { onclick: () => { leaveNet(true); renderStart(); } }, '방에서 나가기'),
  ].filter(Boolean));
}

function showStart() {
  leaveNet();
  clearTimeout(aiTimer);
  game = null;
  closeModal();
  $('#bgame').hidden = true;
  $('#start').hidden = false;
  renderStart();
}

function enterGame() {
  draft = 0;
  draftFor = '';
  seen = new Map();
  primed = false;
  overShown = false;
  closeModal();
  $('#start').hidden = true;
  $('#bgame').hidden = false;
  render();
  pump();
}

function startGame(n, level, seed) {
  leaveNet();
  spectate = query.has('spectate');
  game = new BlackjackGame({ numPlayers: n, rng: seed ? mulberry32(seed) : Math.random, humans: spectate ? [] : [0], aiLevel: LEVEL_KO[level] ? level : 'normal' });
  enterGame();
}

function resumeGame() {
  const save = loadJSON(SAVE_KEY);
  if (!validSave(save)) return renderStart();
  leaveNet();
  spectate = false;
  try {
    game = new BlackjackGame({ numPlayers: save.players, humans: [0], aiLevel: save.level }).restore(save.data);
    if (game.invariants().length || game.players.length !== save.players) throw new Error('bad save');
    enterGame();
  } catch {
    game = null;
    dropKey(SAVE_KEY);
    showStart();
    toast('저장된 게임을 불러오지 못해 지웠습니다.');
  }
  return undefined;
}

function autosave() {
  if (net || spectate) return undefined;
  if (game.phase === 'gameOver') return dropKey(SAVE_KEY);
  if (game.waitingFor() !== ME) return undefined; // 내가 누를 차례일 때만 저장한다
  saveJSON(SAVE_KEY, { players: game.n, level: game.players[0].level, data: game.serialize() });
  return undefined;
}

// ------------------------------------------------------------ 멀티플레이 (초대 코드 방)

function leaveNet(forget = false) {
  if (net) {
    net.stop?.();
    net = null;
  }
  ME = 0;
  if (forget) dropKey(ROOM_KEY);
}
function enterRoom({ code, token, seat }) {
  leaveNet();
  clearTimeout(aiTimer);
  game = null;
  closeModal();
  saveJSON(ROOM_KEY, { code, token, seat });
  net = { code, token, seat, room: null, busy: false, needV: 0, lastV: 0, status: 'connecting', stop: null };
  net.stop = openStream(code, token, onRoomMessage, onRoomStatus);
  $('#bgame').hidden = true;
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
  if (game) render();
  else renderStart();
}
function onRoomMessage(msg) {
  if (!net || msg.type !== 'state') return undefined;
  if (msg.room.variant !== 'blackjack') {
    // 다른 게임의 방이다. 자리를 그 게임 화면으로 넘겨 준다.
    const [key, page] = OTHER_ROOMS[msg.room.variant] || [];
    const { code, token, seat } = net;
    leaveNet(true);
    if (key) {
      saveJSON(key, { code, token, seat });
      location.href = `${page}?room=${code}`;
    } else {
      showStart();
      toast('이 초대 코드는 다른 게임의 방입니다.');
    }
    return undefined;
  }
  net.room = msg.room;
  net.lastV = msg.v;
  net.seat = msg.seat;
  if (net.lastV >= net.needV) net.busy = false;
  if (!msg.state) return renderStart(); // 아직 대기실
  const first = !game;
  game = new BlackjackGame({ numPlayers: msg.room.n, humans: [] }).restore(JSON.stringify(msg.state));
  ME = msg.seat;
  spectate = false;
  if (first) enterGame();
  else render();
  return undefined;
}
async function createRoom() {
  const r = await api('rooms', { variant: 'blackjack', players: Math.max(2, settings.players), level: settings.level, name: settings.nick });
  if (!r.ok) return toast(r.error);
  return enterRoom(r);
}
async function joinRoom() {
  if (joinCode.length !== 6) return toast('초대 코드 6자를 넣어 주세요.');
  const r = await api(`rooms/${joinCode}/join`, { name: settings.nick });
  if (!r.ok) return toast(r.error);
  return enterRoom(r);
}

// ------------------------------------------------------------ 진행

function pump() {
  clearTimeout(aiTimer);
  if (net || !game || game.phase === 'gameOver') return; // 방에서는 서버가 AI를 움직인다
  const w = game.waitingFor();
  if (w < 0 || !game.players[w].isAI) return;
  aiTimer = setTimeout(() => {
    blackjackAiStep(game);
    render();
    pump();
  }, game.phase === 'done' ? AI_DELAY * 3 : AI_DELAY);
}

// 내 행동 하나를 실행한다 (혼자: 바로, 방: 서버로 보낸다)
async function act(name, args = []) {
  if (net) {
    if (net.busy) return;
    const me = net;
    me.busy = true;
    me.needV = Infinity;
    render();
    const r = await api(`rooms/${me.code}/action`, { name, args }, me.token);
    if (net !== me) return;
    me.needV = r.ok ? r.v || 0 : 0;
    if (!r.ok) toast(r.error || '서버 오류');
    if (me.lastV >= me.needV) me.busy = false;
    render();
    return;
  }
  const r = game[name](ME, ...args);
  if (!r.ok) toast(r.error);
  render();
  pump();
}

// ------------------------------------------------------------ 그리기

const busy = () => !!net?.busy;
const DEAL_GAP = 140; // 카드가 한 장씩 놓이는 간격 (ms)
let freshCount = 0;
let revealUntil = 0; // 딜러 카드가 다 놓인 뒤에 결과를 보여 준다

const shownDealer = () => game.dealer.cards.map((id, ci) => (game.dealer.hidden && ci === 1 ? -1 : id));
const cardKey = (owner, hi, ci, id) => `${game.round}|${owner}|${hi}|${ci}|${id}`;
function allKeys() {
  const keys = shownDealer().map((id, ci) => cardKey('d', 0, ci, id));
  game.players.forEach((pl, i) => pl.hands.forEach((hd, hi) => hd.cards.forEach((id, ci) => keys.push(cardKey(i, hi, ci, id)))));
  return keys;
}

function cardEl(id, key) {
  const now = Date.now();
  let rec = seen.get(key);
  if (!rec) {
    rec = primed ? { t: now, k: freshCount++ } : { t: 0, k: 0 };
    seen.set(key, rec);
  }
  const moving = now - rec.t < rec.k * DEAL_GAP + 400;
  const red = id >= 0 && (suitOf(id) === 1 || suitOf(id) === 2);
  return h('div', {
    class: (id < 0 ? 'pc back' : `pc${red ? ' red' : ''}`) + (moving ? ' deal' : ''),
    style: moving ? `animation-delay:${rec.k * DEAL_GAP - (now - rec.t)}ms` : null,
    role: 'img',
    'aria-label': id < 0 ? '가려진 카드' : `${SUIT_KO[suitOf(id)]} ${RANK_LABEL[rankOf(id)]}`,
  }, id < 0 ? null : [h('b', {}, RANK_LABEL[rankOf(id)]), suitSvg(suitOf(id))]);
}

function totalLabel(cards, hand = null) {
  if (!cards.length) return '';
  const { total } = handValue(cards);
  if (cards.some((id) => id < 0)) return `${total} + ?`;
  if (hand ? isNatural(hand) : cards.length === 2 && total === 21) return '블랙잭';
  return total > 21 ? `${total} 버스트` : String(total);
}
const chipTier = (n) => (n >= 500 ? 'c500' : n >= 100 ? 'c100' : n >= 50 ? 'c50' : 'c10');
const chipEl = (n) => h('span', { class: 'bet' }, h('i', { class: `chip ${chipTier(n)}` }), n);
// 결과는 딜러 카드가 다 놓인 뒤에 나타난다
function late(cls, ...kids) {
  const wait = revealUntil - Date.now();
  return h('span', { class: cls + (wait > 0 ? ' late' : ''), style: wait > 0 ? `animation-delay:${wait}ms` : null }, kids);
}
function resultEl(hd) {
  const text = {
    blackjack: `블랙잭 +${hd.pay - hd.bet}`, win: `승 +${hd.bet}`, push: '무승부', lose: `패 −${hd.bet}`, bust: `버스트 −${hd.bet}`,
  }[hd.result];
  return late(`res ${hd.result}`, text);
}

function spotEl(i, big) {
  const g = game;
  const pl = g.players[i];
  const waiting = g.waitingFor() === i && g.phase !== 'done';
  const offline = net?.room?.seats[i] && !net.room.seats[i].online;
  let body;
  if (pl.out) body = h('div', { class: 'note' }, '칩이 떨어졌습니다');
  else if (pl.hands.length) {
    body = h('div', { class: 'hands' }, pl.hands.map((hd, hi) =>
      h('div', { class: 'hand' + (g.phase === 'play' && g.current === i && pl.hand === hi && !hd.done ? ' active' : '') },
        h('div', { class: 'cards' }, hd.cards.map((id, ci) => cardEl(id, cardKey(i, hi, ci, id)))),
        h('div', { class: 'hinfo' }, h('span', { class: 'tot' }, totalLabel(hd.cards, hd)), chipEl(hd.bet), hd.result ? resultEl(hd) : null))));
  } else {
    body = h('div', { class: 'note' }, pl.bet ? ['건 칩 ', chipEl(pl.bet)] : g.phase === 'bet' ? (g.current === i ? '칩을 거는 중…' : '기다리는 중') : '');
  }
  return h('div', { class: `spot${big ? ' big' : ''}${waiting ? ' cur' : ''}${pl.out ? ' out' : ''}`, style: `--pc:${PALETTE[i]}` },
    h('div', { class: 'who' },
      h('span', { class: 'face' }, pl.avatar || '🙂'),
      h('b', {}, pl.name),
      offline ? h('span', { class: 'lv' }, '끊김') : null,
      h('span', { class: 'chips' }, h('i', { class: 'chip c100' }), pl.chips)),
    body);
}

function bannerText() {
  const g = game;
  const w = g.waitingFor();
  const who = w >= 0 ? g.name(w) : '';
  const mine = !spectate && w === ME;
  if (g.phase === 'gameOver') return '게임이 끝났습니다.';
  if (g.phase === 'bet') return `${g.round}번째 판 · ${mine ? '칩을 걸어 주세요.' : `${who} 님이 칩을 거는 중…`}`;
  if (g.phase === 'play') return mine ? '내 차례입니다. 한 장 더 받을까요, 멈출까요?' : `${who} 님이 두는 중…`;
  return `${g.round}번째 판이 끝났습니다.`;
}

function renderBar() {
  const g = game;
  const bar = $('#bar');
  const msg = (text, cls = '') => bar.replaceChildren(h('p', { class: `msg ${cls}` }, text));
  if (spectate) return msg('관전 중입니다.');
  const me = g.players[ME];
  if (g.phase === 'bet') {
    if (me.out) return msg('칩이 떨어져 구경만 합니다.');
    if (g.current !== ME) return msg(me.bet ? `${me.bet}칩을 걸었습니다. 다른 사람을 기다리는 중…` : '내 차례를 기다리는 중…');
    const cap = Math.min(MAX_BET, Math.floor(me.chips / 10) * 10);
    if (draftFor !== String(g.round)) {
      draftFor = String(g.round);
      draft = me.lastBet || 50;
    }
    draft = Math.min(draft, cap);
    return bar.replaceChildren(
      h('div', { class: 'betline' }, h('span', {}, '걸 칩'), h('b', { class: 'draft' }, draft), h('span', { class: 'have' }, `가진 칩 ${me.chips}`)),
      h('div', { class: 'chipsrow' },
        CHIP_STEPS.map((n) => h('button', { class: `chipbtn ${chipTier(n)}`, disabled: draft + n > cap || busy(), onclick: () => { draft += n; render(); } }, `+${n}`)),
        h('button', { class: 'small', disabled: !draft || busy(), onclick: () => { draft = 0; render(); } }, '지우기')),
      h('button', { class: 'primary go', disabled: draft < MIN_BET || busy(), onclick: () => act('bet', [draft]) }, `${draft}칩 걸고 카드 받기`));
  }
  if (g.phase === 'play') {
    const hd = g.activeHand(ME);
    if (!hd) return msg('다른 사람이 두는 중…');
    const can = g.options(ME);
    const btn = (name, label, sub, on, cls = '') => h('button', { class: cls, disabled: !on || busy(), onclick: () => act(name) }, h('b', {}, label), h('small', {}, sub));
    return bar.replaceChildren(h('div', { class: 'acts' },
      btn('hit', '히트', '한 장 더', can.hit, 'primary'),
      btn('stand', '스탠드', '여기서 멈춤', can.stand),
      btn('double', '더블', `+${hd.bet}칩, 한 장만`, can.double),
      btn('split', '스플릿', `+${hd.bet}칩, 두 손으로`, can.split)));
  }
  if (g.phase === 'done') {
    const sum = me.out || !me.hands.length ? '구경했습니다' : me.net > 0 ? `이번 판 +${me.net}칩` : me.net < 0 ? `이번 판 −${-me.net}칩` : '이번 판 본전';
    return bar.replaceChildren(
      h('p', { class: 'msg' }, late(me.net > 0 ? 'up' : me.net < 0 ? 'down' : '', sum), ` · 가진 칩 ${me.chips}`),
      h('button', { class: 'primary go', disabled: busy(), onclick: () => act('nextRound') }, me.chips < MIN_BET && !me.out ? '끝내기' : '다음 판'));
  }
  return msg('');
}

function render() {
  if (!game) return;
  const g = game;
  // 새 카드가 몇 장인지 먼저 세어, 결과를 그만큼 늦게 보여 준다
  if (primed && g.phase === 'done') {
    const fresh = allKeys().filter((k) => !seen.has(k)).length;
    if (fresh) revealUntil = Date.now() + fresh * DEAL_GAP + 250;
  }
  freshCount = 0;
  const banner = $('#banner');
  banner.textContent = bannerText() + (net?.status === 'offline' ? ' · 연결이 끊겨 다시 잇는 중…' : '');
  banner.classList.toggle('mine', !spectate && g.waitingFor() === ME && g.phase !== 'gameOver');
  const dealerCards = shownDealer();
  $('#dealer').replaceChildren(
    h('div', { class: 'dlabel' }, h('b', {}, '딜러'), h('span', { class: 'tot' }, totalLabel(dealerCards)), h('span', { class: 'shoe' }, `남은 카드 ${g.shoe.length}장`)),
    h('div', { class: 'cards' }, dealerCards.length ? dealerCards.map((id, ci) => cardEl(id, cardKey('d', 0, ci, id))) : h('div', { class: 'pc ghost' })));
  const others = g.players.map((_, i) => i).filter((i) => spectate || i !== ME);
  $('#others').replaceChildren(...others.map((i) => spotEl(i, false)));
  $('#others').hidden = !others.length;
  $('#others').className = `n${others.length}`;
  $('#mine').replaceChildren(...(spectate ? [] : [spotEl(ME, true)]));
  $('#mine').hidden = spectate;
  primed = true;
  if (seen.size > 600) seen = new Map([...seen].filter(([k]) => k.startsWith(`${g.round}|`)));
  renderBar();
  autosave();
  if (g.phase === 'gameOver' && !overShown) {
    overShown = true;
    openOver();
  }
}

// ------------------------------------------------------------ 창들

function openOver() {
  const g = game;
  const rows = g.players.map((pl, i) => ({ pl, i })).sort((a, b) => b.pl.chips - a.pl.chips);
  const broke = !spectate && g.players[ME].chips < MIN_BET;
  openModal(broke ? '칩이 다 떨어졌습니다' : `🏆 ${g.name(g.winner)} 님이 칩 1등`, (close) => h('div', {},
    h('table', { class: 'rank' },
      h('tr', {}, ['사람', '남은 칩', '처음보다'].map((x) => h('th', {}, x))),
      rows.map(({ pl, i }) => h('tr', { class: i === g.winner ? 'win' : '' },
        h('td', {}, `${pl.avatar || ''} ${pl.name}`),
        h('td', {}, pl.chips),
        h('td', {}, pl.chips >= START_CHIPS ? `+${pl.chips - START_CHIPS}` : `−${START_CHIPS - pl.chips}`)))),
    h('p', { class: 'sub' }, `${g.round - 1}판을 했습니다. 모두 ${START_CHIPS}칩으로 시작했습니다.`),
    h('div', { class: 'row' },
      net ? null : h('button', { class: 'primary', onclick: () => startGame(g.n, g.players[0].level, 0) }, `다시 ${START_CHIPS}칩으로`),
      h('button', { onclick: () => { if (net) leaveNet(true); showStart(); } }, '처음 화면'),
      h('button', { onclick: close }, '탁자 보기'))), false);
}
function openLog() {
  openModal('🧾 기록', (close) => h('div', {},
    h('div', { class: 'tlog' }, game.log.map((line) => h('div', {}, line))),
    h('button', { onclick: close }, '닫기')));
  const log = $('#modal .tlog');
  log.scrollTop = log.scrollHeight;
}
function openRules() {
  const rules = [
    ['목표', '카드 숫자의 합을 21에 가깝게 만들어 딜러보다 높으면 이깁니다. 21을 넘으면(버스트) 바로 집니다.'],
    ['카드 값', '2~10은 그 숫자, J·Q·K는 10, A는 11 또는 1 중 유리한 쪽으로 셉니다.'],
    ['한 판', `칩을 겁니다(${MIN_BET}~${MAX_BET}, 10 단위). 모두 두 장씩 받고, 딜러는 한 장만 보여 줍니다. 차례대로 더 받거나 멈춥니다. 마지막에 딜러가 둡니다.`],
    ['히트 / 스탠드', '히트는 한 장 더 받기, 스탠드는 여기서 멈추기입니다.'],
    ['더블', '처음 두 장일 때만 됩니다. 건 칩을 두 배로 올리고, 카드를 딱 한 장만 더 받습니다.'],
    ['스플릿', '처음 두 장의 값이 같으면 두 손으로 가를 수 있습니다. 같은 칩을 한 번 더 겁니다. A를 가르면 한 장씩만 받습니다. 네 손까지 됩니다.'],
    ['딜러', '딜러는 합이 17이 될 때까지 받고, 17 이상이면 멈춥니다.'],
    ['블랙잭', '처음 두 장이 A와 10짜리면 블랙잭입니다. 건 칩의 1.5배를 땁니다. 딜러도 블랙잭이면 비깁니다.'],
    ['정산', '이기면 건 만큼 땁니다. 비기면 돌려받습니다. 지면 잃습니다.'],
    ['끝', `모두 ${START_CHIPS}칩으로 시작합니다. 칩이 ${MIN_BET} 아래로 떨어지면 끝납니다. 진짜 돈은 쓰지 않습니다.`],
  ];
  openModal('📖 블랙잭 규칙', (close) => h('div', {},
    h('div', { class: 'help-list' }, rules.map(([title, text]) => h('section', { class: 'help-item' }, h('h4', {}, title), h('p', {}, text)))),
    h('button', { onclick: close }, '닫기')));
}

// ------------------------------------------------------------ 시작

// 휴대폰: 톱니를 누르면 기록·규칙·처음 버튼이 뜬다
function setMenu(open) {
  if (open) document.body.dataset.sheet = 'tools';
  else delete document.body.dataset.sheet;
  $('#m-shade').hidden = !open;
}
$('#m-gear').addEventListener('click', () => setMenu(document.body.dataset.sheet !== 'tools'));
$('#m-shade').addEventListener('click', () => setMenu(false));
$('#tools').addEventListener('click', () => setMenu(false));
$('#btn-home').addEventListener('click', showStart);
$('#btn-rules').addEventListener('click', openRules);
$('#btn-log').addEventListener('click', () => { if (game) openLog(); });

{
  const room = savedRoom();
  const players = Number(query.get('players'));
  if (joinCode && room && room.code === joinCode) enterRoom(room); // 다른 게임 화면에서 넘어온 자리
  else if ([1, 2, 3, 4].includes(players)) startGame(players, query.get('level') || settings.level, Number(query.get('seed')) || 0);
  else showStart();
}

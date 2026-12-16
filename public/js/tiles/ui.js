// 숫자 타일 게임 화면. 혼자 할 때는 규칙이 이 브라우저에서 돌고, 방에서는 서버에서 돈다.
import { TilesGame, checkSet, trySplit, isJoker, colorOf, numOf, rackPoints, mulberry32, FIRST_MELD } from './engine.js';
import { tilesAiStep } from './ai.js';
import { api, openStream } from '../net.js';

const $ = (sel) => document.querySelector(sel);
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

const PALETTE = ['#2f90d0', '#d94b47', '#ec8b24', '#ece8df'];
const LEVEL_KO = { easy: '쉬움', normal: '보통' };
const SAVE_KEY = 'tiles-save-v1';
const SETTINGS_KEY = 'tiles-settings-v1';
const ROOM_KEY = 'tiles-room-v1';
const AI_DELAY = 950;

let game = null;
let ME = 0;
let spectate = false;
let aiTimer = null;
let net = null; // { code, token, seat, room, busy, needV, lastV, status, stop }
let work = null; // 내 차례에 짜 보는 판: { key, table, rack, history }
let sel = new Set(); // 고른 타일
let rackOrder = []; // 내 손 타일을 늘어놓은 순서
let overShown = false;
let joinCode = (new URLSearchParams(location.search).get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);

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
const settings = { players: 4, level: 'normal', nick: '' };
{
  const stored = loadJSON(SETTINGS_KEY) || {};
  if ([2, 3, 4].includes(stored.players)) settings.players = stored.players;
  if (LEVEL_KO[stored.level]) settings.level = stored.level;
  if (typeof stored.nick === 'string') settings.nick = stored.nick.slice(0, 10);
}
const validSave = (s) => !!s && [2, 3, 4].includes(s.players) && !!LEVEL_KO[s.level] && typeof s.data === 'string';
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
    validSave(save) ? h('button', { class: 'resume', onclick: resumeGame }, h('b', {}, '▶ 이어하기'), h('small', {}, `${save.players}인 · AI ${LEVEL_KO[save.level]}`)) : null,
    h('div', { class: 'opt' }, h('h3', {}, '인원'), seg('players', [[2, '2인', '나 + AI 1명'], [3, '3인', '나 + AI 2명'], [4, '4인', '나 + AI 3명']])),
    h('div', { class: 'opt' }, h('h3', {}, 'AI 난이도'), seg('level', [['easy', '쉬움', '손에 있는 것만 냄'], ['normal', '보통', '판을 다시 짜서 냄']])),
    h('button', { class: 'primary start-go', onclick: () => startGame(settings.players, settings.level, 0) }, '혼자 시작 (나 vs AI)'),
    h('div', { class: 'opt multi' },
      h('h3', {}, '친구와 함께 (초대 코드)'),
      room ? h('button', { class: 'resume', onclick: () => enterRoom(room) }, h('b', {}, '▶ 방으로 돌아가기'), h('small', {}, `초대 코드 ${room.code}`)) : null,
      h('div', { class: 'row' }, nick, h('button', { onclick: createRoom }, '방 만들기')),
      h('div', { class: 'row' }, code, h('button', { onclick: joinRoom }, '코드로 들어가기')),
      h('p', { class: 'sub hint' }, '방은 위에서 고른 인원·난이도로 만들어집니다. 빈자리는 AI가 채웁니다.')),
    h('button', { onclick: openRules }, '📖 규칙 보기'),
  ].filter(Boolean));
  return undefined;
}

function renderLobby() {
  const room = net.room;
  const link = `${location.origin}/tiles.html?room=${net.code}`;
  const copy = () => {
    const failed = () => toast('복사하지 못했습니다. 주소를 직접 골라 복사하세요.');
    if (navigator.clipboard) navigator.clipboard.writeText(link).then(() => toast('주소를 복사했습니다.'), failed);
    else failed();
  };
  $('#start-panel').replaceChildren(...[
    h('div', { class: 'lobby-code' }, h('small', {}, '초대 코드'), h('b', {}, net.code)),
    h('div', { class: 'row' }, h('input', { class: 'txt', readonly: true, value: link, 'aria-label': '초대 주소', onclick: (ev) => ev.target.select() }), h('button', { onclick: copy }, '주소 복사')),
    h('p', { class: 'sub' }, room ? `숫자 타일 · ${room.n}인 · AI ${LEVEL_KO[room.level] || ''}` : net.status === 'offline' ? '연결이 끊겼습니다. 다시 잇는 중…' : '연결하는 중…'),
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
  $('#tgame').hidden = true;
  $('#start').hidden = false;
  renderStart();
}

function enterGame() {
  work = null;
  sel = new Set();
  rackOrder = [];
  overShown = false;
  closeModal();
  $('#start').hidden = true;
  $('#tgame').hidden = false;
  render();
  pump();
}

function startGame(n, level, seed) {
  leaveNet();
  spectate = new URLSearchParams(location.search).has('spectate');
  game = new TilesGame({ numPlayers: n, rng: seed ? mulberry32(seed) : Math.random, humans: spectate ? [] : [0], aiLevel: LEVEL_KO[level] ? level : 'normal' });
  enterGame();
}

function resumeGame() {
  const save = loadJSON(SAVE_KEY);
  if (!validSave(save)) return renderStart();
  leaveNet();
  spectate = false;
  try {
    game = new TilesGame({ numPlayers: save.players, humans: [0], aiLevel: save.level }).restore(save.data);
    if (game.invariants().length) throw new Error('bad save');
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
  if (net || spectate) return;
  if (game.phase === 'gameOver') return dropKey(SAVE_KEY);
  if (game.current !== ME) return undefined; // 내 차례일 때만 저장한다
  saveJSON(SAVE_KEY, { players: game.n, level: game.players.find((p) => p.isAI)?.level || 'normal', data: game.serialize() });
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
  $('#tgame').hidden = true;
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
  if (!net || msg.type !== 'state') return;
  if (msg.room.variant !== 'tiles') {
    const { code, token, seat } = net;
    leaveNet(true);
    if (msg.room.variant === 'blackjack') { // 블랙잭 방이면 자리를 그 화면으로 넘겨 준다
      saveJSON('bj-room-v1', { code, token, seat });
      location.href = `blackjack.html?room=${code}`;
      return;
    }
    showStart();
    toast('이 초대 코드는 카탄 방입니다. 카탄 화면에서 들어가세요.');
    return;
  }
  net.room = msg.room;
  net.lastV = msg.v;
  net.seat = msg.seat;
  if (net.lastV >= net.needV) net.busy = false;
  if (!msg.state) return renderStart(); // 아직 대기실
  const first = !game;
  game = new TilesGame({ numPlayers: msg.room.n, humans: [] }).restore(JSON.stringify(msg.state));
  ME = msg.seat;
  spectate = false;
  if (first) enterGame();
  else render();
  return undefined;
}
async function createRoom() {
  const r = await api('rooms', { variant: 'tiles', players: settings.players, level: settings.level, name: settings.nick });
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
  if (!game.players[game.current].isAI) return;
  aiTimer = setTimeout(() => {
    tilesAiStep(game);
    render();
    pump();
  }, AI_DELAY);
}

// 내 행동 하나를 실행한다 (혼자: 바로, 방: 서버로 보낸다)
async function act(name, args) {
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
  else work = null;
  render();
  pump();
}

// ------------------------------------------------------------ 그리기

const myTurn = () => !!game && !spectate && game.phase === 'play' && game.current === ME && !net?.busy;

function syncWork() {
  if (!myTurn()) {
    work = null;
    sel.clear();
  } else if (!work || work.key !== game.turnNo) {
    work = { key: game.turnNo, table: game.table.map((s) => [...s]), rack: [...game.players[ME].rack], history: [] };
    sel.clear();
  }
  const rack = spectate ? [] : game.players[ME].rack;
  rackOrder = rackOrder.filter((id) => rack.includes(id));
  for (const id of rack) if (!rackOrder.includes(id)) rackOrder.push(id);
}
// 이번 턴에 내 손에서 판으로 올린 타일
const placed = () => (work ? game.players[ME].rack.filter((id) => !work.rack.includes(id)) : []);

function tileEl(id, { movable = false, mark = '' } = {}) {
  const joker = isJoker(id);
  return h('button', {
    class: `t ${joker ? 'joker' : `c${colorOf(id)}`}` + (sel.has(id) ? ' sel' : '') + (mark ? ` ${mark}` : ''),
    disabled: !movable,
    draggable: movable ? 'true' : null,
    'aria-label': joker ? '조커' : `${['빨강', '파랑', '주황', '검정'][colorOf(id)]} ${numOf(id)}`,
    onclick: (ev) => {
      ev.stopPropagation();
      if (!movable) return;
      if (sel.has(id)) sel.delete(id);
      else sel.add(id);
      render();
    },
    ondragstart: (ev) => {
      if (!sel.has(id)) {
        sel.clear();
        sel.add(id);
      }
      ev.dataTransfer.setData('text/plain', 'tile');
      ev.dataTransfer.effectAllowed = 'move';
    },
    ondragend: () => render(),
  }, joker ? '☻' : numOf(id), joker ? null : h('i', {}));
}

// 지금 모습을 기억해 둔다 (한 번 되돌리기용)
function remember() {
  work.history.push({ table: work.table.map((s) => [...s]), rack: [...work.rack] });
  if (work.history.length > 200) work.history.shift();
}
function undoOne() {
  const prev = work?.history.pop();
  if (!prev) return;
  work.table = prev.table;
  work.rack = prev.rack;
  sel.clear();
  render();
  sendDraft();
}
function undoAll() {
  openModal('이번 차례를 처음으로 되돌릴까요?', (close) => h('div', {},
    h('p', {}, '이번 차례에 옮긴 타일이 모두 처음 자리로 돌아갑니다.'),
    h('div', { class: 'row' },
      h('button', { class: 'primary', onclick: () => { close(); work = null; sel.clear(); render(); sendDraft(); } }, '전체 되돌리기'),
      h('button', { onclick: close }, '취소'))));
}

// 방에서는 내가 짜는 판을 다른 사람도 보게 서버에 알린다 (잠깐 모았다가 보낸다)
let draftTimer = null;
function sendDraft() {
  if (!net) return;
  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => {
    if (!net || !game || game.phase !== 'play' || game.current !== ME) return;
    api(`rooms/${net.code}/action`, { name: 'draftTurn', args: [work ? work.table : game.table] }, net.token);
  }, 160);
}

// 고른 타일을 옮긴다. target: { set: 번호 } | 'new' | 'rack'
function moveSel(target) {
  if (!work || !sel.size) return;
  const ids = [...sel];
  const mine = new Set(game.players[ME].rack);
  if (target === 'rack' && ids.some((id) => !mine.has(id))) {
    toast('판에 있던 타일은 손으로 가져올 수 없습니다.');
    return;
  }
  if (target.set !== undefined && work.table[target.set].every((id) => sel.has(id))) {
    sel.clear(); // 제자리에 놓은 것
    render();
    return;
  }
  remember();
  work.table = work.table.map((s) => s.filter((id) => !sel.has(id)));
  work.rack = work.rack.filter((id) => !sel.has(id));
  if (target === 'rack') work.rack.push(...ids);
  else if (target === 'new') work.table.push(ids);
  else {
    const merged = [...work.table[target.set], ...ids];
    const parts = checkSet(merged).ok ? null : trySplit(merged);
    work.table.splice(target.set, 1, ...(parts || [merged]));
    if (parts) toast('둘로 갈랐습니다.');
  }
  work.table = work.table.filter((s) => s.length);
  sel.clear();
  render();
  sendDraft();
}
// 끌어다 놓기를 받는 자리
const dropZone = (target) => ({
  ondragover: (ev) => { if (work) ev.preventDefault(); },
  ondrop: (ev) => { ev.preventDefault(); ev.stopPropagation(); moveSel(target); },
});

function renderTable() {
  const box = $('#ttable');
  // 내 차례면 내가 짜는 판, 남의 차례면 그 사람이 짜는 판(있으면), 아니면 놓인 그대로
  const watching = !work && game.phase === 'play' && game.draft && game.draft.p === game.current ? game.draft : null;
  const sets = work ? work.table : watching ? watching.table : game.table;
  const mine = new Set(placed());
  const fresh = new Set(watching ? watching.added : !work && game.lastMove ? game.lastMove.added : []);
  const pile = Math.min(6, Math.ceil(game.pool.length / 12));
  const pool = h('div', { class: 'poolpile', title: '아직 아무도 뽑지 않은 타일입니다. 낼 것이 없으면 여기서 1개를 뽑습니다.' },
    h('div', { class: 'stack' }, Array.from({ length: pile }, (_, k) => h('span', { class: 't back', style: `left:${k * 5}px;top:${-k * 3}px` }))),
    h('div', { class: 'num' }, h('b', {}, game.pool.length), h('small', {}, '남은 타일')),
    watching ? h('div', { class: 'watching' }, `👀 ${game.name(watching.p)}이(가) 판을 짜는 중…`) : null);
  let k = 0;
  const kids = sets.map((set, i) => {
    const c = checkSet(set);
    const order = c.ok ? c.order : [...set].sort((a, b) => (isJoker(a) - isJoker(b)) || numOf(a) - numOf(b) || colorOf(a) - colorOf(b));
    const all = set.every((id) => sel.has(id));
    const judged = !!work || !!watching;
    return h('div', {
      class: 'tset' + (judged ? (c.ok ? ' good' : ' bad') : '') + (work && sel.size ? ' drop' : ''),
      title: c.ok ? `${c.kind === 'group' ? '같은 숫자 묶음' : '이어지는 숫자 묶음'} · ${c.points}점` : c.error,
      onclick: () => moveSel({ set: i }),
      ...dropZone({ set: i }),
    },
    work ? h('button', {
      class: 'grip' + (all ? ' on' : ''),
      draggable: 'true',
      title: '묶음 전체를 고릅니다. 끌어서 다른 묶음에 합칠 수도 있습니다.',
      'aria-label': '묶음 전체 고르기',
      onclick: (ev) => {
        ev.stopPropagation();
        if (all) set.forEach((id) => sel.delete(id));
        else set.forEach((id) => sel.add(id));
        render();
      },
      ondragstart: (ev) => {
        sel.clear();
        set.forEach((id) => sel.add(id));
        ev.dataTransfer.setData('text/plain', 'set');
        ev.dataTransfer.effectAllowed = 'move';
      },
      ondragend: () => render(),
    }, '⠿') : null,
    order.map((id) => {
      const el = tileEl(id, { movable: !!work, mark: mine.has(id) ? 'mine' : fresh.has(id) ? 'fresh' : '' });
      if (fresh.has(id)) el.style.setProperty('--k', String(k++));
      return el;
    }),
    judged ? h('span', { class: 'pts' }, c.ok ? `${c.points}점` : '✕ 안 맞음') : null);
  });
  if (work) {
    kids.push(h('div', { class: 'newset' + (sel.size ? ' drop' : ''), onclick: () => moveSel('new'), ...dropZone('new') },
      sel.size ? `＋ 고른 타일 ${sel.size}개로 새 묶음` : '＋ 새 묶음 (타일을 고른 뒤 누르거나, 여기로 끌어 놓기)'));
  } else if (!sets.length) {
    kids.push(h('div', { class: 'empty-note' }, '아직 판에 놓인 타일이 없습니다.'));
  }
  box.replaceChildren(pool, ...kids);
}

function renderRack() {
  const bar = $('#rackbar');
  if (spectate) return bar.replaceChildren(h('div', { class: 'rack-row' }, seatPanel(0), h('div', { class: 'rack-main' }, h('div', { class: 'rack-top' }, h('span', { class: 'hint' }, '관전 중입니다.')), h('div', { id: 'rack' }, game.players[0].rack.map(() => h('span', { class: 't back' }))))));
  const me = game.players[ME];
  const put = placed();
  let hint = '';
  let tone = '';
  let canPlay = false;
  if (game.phase === 'gameOver') hint = '게임이 끝났습니다.';
  else if (net?.busy) hint = '보내는 중…';
  else if (!work) hint = `${game.name(game.current)}의 차례입니다. 기다리는 동안 손을 정리해 두세요.`;
  else if (!put.length) hint = me.melded ? '타일을 눌러 고른 뒤 판의 묶음이나 "새 묶음"을 누르세요. 낼 것이 없으면 타일을 뽑으세요.' : `첫 등록: 내 손 타일만으로 ${FIRST_MELD}점 이상의 묶음을 내야 합니다. 못 내면 타일을 뽑으세요.`;
  else {
    const check = game.checkTurn(ME, work.table);
    canPlay = check.ok;
    tone = check.ok ? 'good' : 'bad';
    hint = check.ok ? `낼 수 있습니다. 타일 ${put.length}개를 냅니다.` : check.error;
  }
  const sortBy = (fn) => () => { rackOrder.sort(fn); render(); };
  const shown = rackOrder.filter((id) => (work ? work.rack.includes(id) : true));
  bar.replaceChildren(h('div', { class: 'rack-row' }, seatPanel(ME), h('div', { class: 'rack-main' },
    h('div', { class: 'rack-top' },
      h('span', { class: `hint ${tone}` }, hint),
      h('button', { class: 'small', onclick: sortBy((a, b) => (isJoker(a) - isJoker(b)) || colorOf(a) - colorOf(b) || numOf(a) - numOf(b)) }, '색깔순'),
      h('button', { class: 'small', onclick: sortBy((a, b) => (isJoker(a) - isJoker(b)) || numOf(a) - numOf(b) || colorOf(a) - colorOf(b)) }, '숫자순'),
      h('button', { class: 'small', disabled: !work || !work.history.length, onclick: undoOne, title: '방금 옮긴 것 하나만 되돌립니다' }, '↶ 한 번 되돌리기'),
      h('button', { class: 'small', disabled: !work || !work.history.length, onclick: undoAll, title: '이번 차례에 한 것을 모두 되돌립니다' }, '⟲ 전체 되돌리기'),
      h('button', { class: 'small', disabled: !work, onclick: () => act('drawTile', []) }, game.pool.length ? '타일 1개 뽑기' : '넘기기'),
      h('button', { class: 'primary', disabled: !canPlay, onclick: () => act('playTurn', [work.table]) }, '내기 확정')),
    h('div', { id: 'rack', class: work && sel.size ? 'drop' : '', onclick: () => moveSel('rack'), ...dropZone('rack') },
      shown.map((id) => tileEl(id, { movable: !!work }))),
  )));
  return undefined;
}

// 내 자리는 남쪽(아래). 다음 사람부터 시계 방향으로 서(왼쪽) · 북(위) · 동(오른쪽)에 앉는다.
const SEAT_DIRS = { 2: ['s', 'n'], 3: ['s', 'w', 'e'], 4: ['s', 'w', 'n', 'e'] };
const dirOf = (i) => SEAT_DIRS[game.n][(i - ME + game.n) % game.n];

// 한 사람의 자리: 얼굴, 이름, 남은 타일 수(큰 숫자), 그리고 그 수만큼 뒤집어 놓은 타일
function seatPanel(i) {
  const g = game;
  const pl = g.players[i];
  const mine = i === ME && !spectate;
  const offline = net?.room?.seats[i] && !net.room.seats[i].online;
  const drafting = game.phase === 'play' && game.draft && game.draft.p === i && i !== ME ? game.draft.added.length : 0;
  const count = mine && work ? work.rack.length : pl.rack.length - drafting;
  return h('div', { class: 'seat-in' + (g.phase === 'play' && g.current === i ? ' cur' : ''), style: `--pc:${PALETTE[i]}`, title: `${pl.name}: 손에 타일 ${count}개` },
    h('div', { class: 'who' },
      h('div', { class: 'face' }, pl.avatar || '🙂'),
      h('div', { class: 'id' },
        h('div', { class: 'name' },
          h('b', {}, pl.name),
          mine && pl.name !== '나' ? h('span', { class: 'lv me' }, '나') : null,
          pl.isAI ? h('span', { class: 'lv' }, `AI ${LEVEL_KO[pl.level] || ''}`) : null,
          offline ? h('span', { class: 'lv' }, '끊김') : null),
        h('div', { class: 'state' + (pl.melded ? ' done' : '') }, pl.melded ? '✔ 첫 등록 함' : '첫 등록 전'))),
    h('div', { class: 'count' }, h('b', {}, count), h('small', {}, '개')),
    mine ? null : h('div', { class: 'backs', 'aria-hidden': 'true' }, Array.from({ length: count }, () => h('span', { class: 't back' }))));
}

function renderSeats() {
  for (const dir of ['w', 'n', 'e']) {
    const box = $(`#seat-${dir}`);
    const i = game.players.findIndex((_, k) => dirOf(k) === dir);
    box.hidden = i < 0;
    box.replaceChildren(...(i < 0 ? [] : [seatPanel(i)]));
  }
}

function openLog() {
  openModal('🧾 기록', (close) => h('div', {},
    h('div', { class: 'tlog' }, game.log.map((line) => h('div', {}, line))),
    h('button', { onclick: close }, '닫기')));
  const log = $('#modal .tlog');
  log.scrollTop = log.scrollHeight;
}

function bannerText() {
  const g = game;
  if (g.phase === 'gameOver') return `🏆 ${g.name(g.winner)} 승리!`;
  const lost = net?.status === 'offline' ? '⚠ 연결이 끊겼습니다. 다시 잇는 중… ' : '';
  const last = g.log.length > 1 ? `  ·  방금: ${g.log[g.log.length - 1]}` : '';
  if (g.current === ME && !spectate) return `${lost}내 차례입니다. 타일을 내거나, 낼 것이 없으면 1개를 뽑으세요.${last}`;
  return `${lost}${g.name(g.current)}의 차례…${last}`;
}

function render() {
  if (!game) return;
  syncWork();
  const banner = $('#banner');
  banner.textContent = bannerText();
  banner.classList.toggle('mine', myTurn());
  renderSeats();
  renderTable();
  renderRack();
  autosave();
  if (game.phase === 'gameOver' && !overShown) {
    overShown = true;
    openOver();
  }
}

// ------------------------------------------------------------ 창: 끝, 규칙

function openOver() {
  const g = game;
  const rows = g.players.map((pl, i) => ({ pl, i, points: rackPoints(pl.rack) })).sort((a, b) => (b.i === g.winner) - (a.i === g.winner) || a.points - b.points);
  openModal(g.winner === ME && !spectate ? '🎉 승리!' : `🏆 ${g.name(g.winner)} 승리`, (close) => h('div', {},
    h('table', { class: 'rank' },
      h('tr', {}, ['사람', '남은 타일', '남은 점수'].map((x) => h('th', {}, x))),
      rows.map(({ pl, i, points }) => h('tr', { class: i === g.winner ? 'win' : '' },
        h('td', {}, `${pl.avatar || ''} ${pl.name}`),
        h('td', {}, h('div', { class: 'minis' }, pl.rack.length ? pl.rack.filter((id) => id >= 0).map((id) => tileEl(id)) : '없음')),
        h('td', {}, `${points}점`)))),
    h('p', { class: 'sub' }, '남은 점수가 적을수록 좋습니다. 조커는 30점으로 셉니다.'),
    h('div', { class: 'row' },
      net ? null : h('button', { class: 'primary', onclick: () => startGame(g.n, g.players.find((p) => p.isAI)?.level || 'normal', 0) }, '같은 설정으로 다시'),
      h('button', { onclick: () => { if (net) leaveNet(true); showStart(); } }, '처음 화면'),
      h('button', { onclick: close }, '판 보기'))), false);
}

function openRules() {
  const rules = [
    ['목표', '손에 든 타일을 먼저 다 내면 이깁니다. 처음에 14개씩 받습니다.'],
    ['묶음 두 가지', '같은 숫자 묶음: 같은 숫자, 서로 다른 색 3~4개. 이어지는 숫자 묶음: 같은 색, 이어지는 숫자 3개 이상. 13 다음에 1은 올 수 없습니다.'],
    ['내 차례', '손에서 타일을 1개 이상 판에 내거나, 낼 것이 없으면 타일 1개를 뽑습니다. 둘 중 하나만 합니다.'],
    ['첫 등록', '처음 낼 때는 내 손 타일만으로 만든 묶음의 숫자 합이 30점 이상이어야 합니다. 그 전에는 판의 묶음을 건드릴 수 없습니다.'],
    ['판 다시 짜기', '첫 등록 뒤에는 판의 타일을 마음대로 다시 묶을 수 있습니다. 차례가 끝날 때 판의 모든 묶음이 규칙에 맞아야 하고, 판에 있던 타일은 손으로 가져올 수 없습니다.'],
    ['조커', '조커 2개는 어떤 타일 대신으로도 씁니다. 점수는 대신한 숫자로 셉니다. 끝났을 때 손에 남으면 30점 벌점입니다.'],
    ['끝', '누가 손을 다 내면 끝납니다. 뽑을 타일이 없고 모두 낼 것이 없으면, 손에 남은 숫자 합이 가장 적은 사람이 이깁니다.'],
    ['쓰는 법', '타일을 눌러 고르고(여러 개 가능), 넣을 묶음이나 "새 묶음"을 누릅니다. 끌어다 놓아도 됩니다. 묶음 왼쪽의 손잡이(⠿)를 누르면 묶음 전체가 골라지고, 끌면 다른 묶음에 합칠 수 있습니다. 이어지는 묶음에 같은 숫자를 넣으면 둘로 갈라집니다. 다 짰으면 "내기 확정"을 누릅니다.'],
    ['되돌리기', '"한 번 되돌리기"는 방금 옮긴 것 하나만 되돌립니다(Ctrl+Z). "전체 되돌리기"는 이번 차례를 처음으로 돌립니다.'],
  ];
  openModal('📖 숫자 타일 규칙', (close) => h('div', {},
    h('div', { class: 'help-list' }, rules.map(([title, text]) => h('section', { class: 'help-item' }, h('h4', {}, title), h('p', {}, text)))),
    h('button', { onclick: close }, '닫기')));
}

// ------------------------------------------------------------ 시작

$('#btn-home').addEventListener('click', showStart);
// 휴대폰: 톱니를 누르면 기록·규칙·처음 버튼이 뜬다
function setMenu(open) {
  if (open) document.body.dataset.sheet = 'tools';
  else delete document.body.dataset.sheet;
  $('#m-shade').hidden = !open;
}
$('#m-gear').addEventListener('click', () => setMenu(document.body.dataset.sheet !== 'tools'));
$('#m-shade').addEventListener('click', () => setMenu(false));
$('#tools').addEventListener('click', () => setMenu(false));
$('#btn-rules').addEventListener('click', openRules);
$('#btn-log').addEventListener('click', () => { if (game) openLog(); });
document.addEventListener('keydown', (ev) => {
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z' && work) {
    ev.preventDefault();
    undoOne();
  } else if (ev.key === 'Escape' && sel.size) {
    sel.clear();
    render();
  }
});
{
  const q = new URLSearchParams(location.search);
  const n = Number(q.get('players'));
  if ([2, 3, 4].includes(n)) startGame(n, q.get('level') || 'normal', Number(q.get('seed')) || 0);
  else renderStart();
}

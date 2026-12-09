import { Game, RES, RES_KO, RES_ICON, COSTS, PIPS, DEV_KO, DEV_HELP, mulberry32, fmtHand, iga } from './game.js';
import { SeafarersGame } from './seafarers.js';
import { aiStep, aiEvaluateTrade } from './ai.js';

const ME = 0;
const S = 62; // 타일 크기(px)
const SVGNS = 'http://www.w3.org/2000/svg';
const TERRAIN = {
  lumber: { color: '#4f8f48', ink: '#1f5a2b', accent: '#79b85f' },
  wool: { color: '#a8cf6a', ink: '#547d34', accent: '#d9ec9a' },
  grain: { color: '#edc94d', ink: '#9b7417', accent: '#ffe888' },
  brick: { color: '#bd6545', ink: '#76351f', accent: '#df9270' },
  ore: { color: '#8797a2', ink: '#4d5d68', accent: '#c2ccd2' },
  desert: { color: '#e1cf98', ink: '#a38b52', accent: '#f5e8bd' },
  sea: { color: '#3189ad', ink: '#176481', accent: '#77c6db' },
  gold: { color: '#ddb540', ink: '#8f6814', accent: '#ffe37b' },
};

const $ = (sel) => document.querySelector(sel);

function make(ns, tag, attrs, kids) {
  const el = ns ? document.createElementNS(SVGNS, tag) : document.createElement(tag);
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
const h = (tag, attrs, ...kids) => make(false, tag, attrs, kids);
const s = (tag, attrs, ...kids) => make(true, tag, attrs, kids);

const PLAYER_PALETTES = [
  { fill: '#2f90d0', dark: '#155982', light: '#85c9f1' },
  { fill: '#d94b47', dark: '#8b2825', light: '#f08b83' },
  { fill: '#ec8b24', dark: '#9c5312', light: '#ffc36c' },
  { fill: '#ece8df', dark: '#8c969c', light: '#ffffff' },
];

function drawTerrainArt(svg, terrain, cx, cy) {
  const t = TERRAIN[terrain];
  const g = s('g', { class: `terrain-art terrain-${terrain}`, 'pointer-events': 'none' });
  const path = (d, fill = 'none', stroke = t.ink, width = 1.7, attrs = {}) => s('path', { d, fill, stroke, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...attrs });
  const tuft = (x, y, color = t.ink) => path(`M${x} ${y} q-4 -8 -7 -9 M${x} ${y} q0 -10 3 -13 M${x} ${y} q4 -7 8 -8`, 'none', color, 1.4, { opacity: 0.75 });

  if (terrain === 'lumber') {
    g.append(
      path(`M${cx - 57} ${cy + 23} Q${cx - 30} ${cy + 5} ${cx - 3} ${cy + 22} T${cx + 57} ${cy + 17} L${cx + 57} ${cy + 38} L${cx - 57} ${cy + 38} Z`, '#3f7e43', 'none'),
      path(`M${cx - 53} ${cy + 28} Q${cx - 20} ${cy + 12} ${cx + 4} ${cy + 29} T${cx + 54} ${cy + 25}`, 'none', '#86bd72', 2, { opacity: 0.8 }),
    );
    const tree = (x, y, scale, canopy) => {
      g.append(
        path(`M${x - 3 * scale} ${y + 4 * scale} L${x - 4 * scale} ${y + 28 * scale} L${x + 5 * scale} ${y + 28 * scale} L${x + 3 * scale} ${y + 3 * scale} Z`, '#70482d', '#46301f', 1.2),
        path(`M${x} ${y + 10 * scale} L${x - 12 * scale} ${y - 3 * scale} M${x} ${y + 7 * scale} L${x + 11 * scale} ${y - 7 * scale}`, 'none', '#46301f', 1.3),
        s('circle', { cx: x - 9 * scale, cy: y - 5 * scale, r: 12 * scale, fill: canopy, stroke: '#245d31', 'stroke-width': 1.5 }),
        s('circle', { cx: x + 8 * scale, cy: y - 8 * scale, r: 13 * scale, fill: canopy, stroke: '#245d31', 'stroke-width': 1.5 }),
        s('circle', { cx: x, cy: y - 17 * scale, r: 15 * scale, fill: canopy === '#5ca857' ? '#72ba64' : '#4f9a4b', stroke: '#245d31', 'stroke-width': 1.5 }),
        path(`M${x - 8 * scale} ${y - 18 * scale} q8 -6 16 0`, 'none', '#9bd083', 1.4, { opacity: 0.8 }),
      );
    };
    tree(cx - 31, cy - 10, 0.8, '#5ca857');
    tree(cx + 29, cy - 8, 0.74, '#438d43');
    tree(cx, cy - 20, 0.95, '#5ca857');
    g.append(tuft(cx - 47, cy + 30), tuft(cx + 45, cy + 31));
  } else if (terrain === 'wool') {
    g.append(
      path(`M${cx - 58} ${cy + 17} Q${cx - 28} ${cy - 2} ${cx + 2} ${cy + 17} T${cx + 58} ${cy + 8} L${cx + 58} ${cy + 39} L${cx - 58} ${cy + 39} Z`, '#8fbe58', 'none'),
      path(`M${cx - 52} ${cy + 25} Q${cx - 16} ${cy + 7} ${cx + 15} ${cy + 26} T${cx + 55} ${cy + 18}`, 'none', '#c7df84', 2),
    );
    [-45, -14, 17, 48].forEach((x) => g.append(
      s('line', { x1: cx + x, y1: cy - 28, x2: cx + x, y2: cy + 1, stroke: '#8b6a3e', 'stroke-width': 2.3 }),
    ));
    g.append(
      s('line', { x1: cx - 49, y1: cy - 20, x2: cx + 52, y2: cy - 20, stroke: '#aa8652', 'stroke-width': 2 }),
      s('line', { x1: cx - 49, y1: cy - 8, x2: cx + 52, y2: cy - 8, stroke: '#aa8652', 'stroke-width': 2 }),
    );
    const sheep = (x, y, scale, facing = 1) => {
      const headX = x + 17 * scale * facing;
      g.append(
        s('circle', { cx: x - 10 * scale, cy: y, r: 10 * scale, fill: '#fff8e5', stroke: '#655c4c', 'stroke-width': 1.4 }),
        s('circle', { cx: x, cy: y - 3 * scale, r: 12 * scale, fill: '#fff8e5', stroke: '#655c4c', 'stroke-width': 1.4 }),
        s('circle', { cx: x + 10 * scale, cy: y, r: 10 * scale, fill: '#fff8e5', stroke: '#655c4c', 'stroke-width': 1.4 }),
        s('ellipse', { cx: headX, cy: y + 1, rx: 7 * scale, ry: 8 * scale, fill: '#514b43', stroke: '#332f2a', 'stroke-width': 1 }),
        s('path', { d: `M${headX - 4 * facing * scale} ${y - 6 * scale} l${-7 * facing * scale} -4 l${3 * facing * scale} 7`, fill: '#514b43', stroke: '#332f2a', 'stroke-width': 1 }),
        s('circle', { cx: headX + 2.5 * facing * scale, cy: y - 1.5 * scale, r: 1.2 * scale, fill: '#fff' }),
        s('line', { x1: x - 7 * scale, y1: y + 8 * scale, x2: x - 8 * scale, y2: y + 17 * scale, stroke: '#514b43', 'stroke-width': 2 }),
        s('line', { x1: x + 7 * scale, y1: y + 8 * scale, x2: x + 8 * scale, y2: y + 17 * scale, stroke: '#514b43', 'stroke-width': 2 }),
      );
    };
    sheep(cx - 27, cy + 14, 0.73, 1);
    sheep(cx + 28, cy + 8, 0.68, -1);
    g.append(tuft(cx, cy + 34), tuft(cx + 49, cy + 30));
  } else if (terrain === 'grain') {
    g.append(
      path(`M${cx - 58} ${cy + 29} Q${cx - 25} ${cy + 5} ${cx + 8} ${cy + 25} T${cx + 58} ${cy + 16} L${cx + 58} ${cy + 40} L${cx - 58} ${cy + 40} Z`, '#d9a92e', 'none'),
      path(`M${cx - 55} ${cy + 27} Q${cx - 20} ${cy + 8} ${cx + 12} ${cy + 27} T${cx + 55} ${cy + 19}`, 'none', '#fff09a', 1.8, { opacity: 0.75 }),
    );
    const wheat = (x, base, scale, lean = 0) => {
      g.append(path(`M${x} ${base} Q${x + lean} ${base - 27 * scale} ${x + lean} ${base - 54 * scale}`, 'none', '#8e6517', 1.8));
      for (let n = 0; n < 5; n++) {
        const yy = base - (17 + n * 7) * scale;
        const xx = x + lean * ((base - yy) / (54 * scale));
        g.append(
          s('ellipse', { cx: xx - 4.5 * scale, cy: yy, rx: 5 * scale, ry: 2.4 * scale, transform: `rotate(32 ${xx - 4.5 * scale} ${yy})`, fill: '#ffe58a', stroke: '#9b7417', 'stroke-width': 0.9 }),
          s('ellipse', { cx: xx + 4.5 * scale, cy: yy + 2 * scale, rx: 5 * scale, ry: 2.4 * scale, transform: `rotate(-32 ${xx + 4.5 * scale} ${yy + 2 * scale})`, fill: '#f4c64f', stroke: '#9b7417', 'stroke-width': 0.9 }),
        );
      }
    };
    wheat(cx - 34, cy + 33, 0.8, 4);
    wheat(cx - 12, cy + 36, 1, -2);
    wheat(cx + 13, cy + 36, 0.95, 2);
    wheat(cx + 36, cy + 33, 0.78, -4);
    g.append(path(`M${cx - 43} ${cy + 31} Q${cx} ${cy + 19} ${cx + 45} ${cy + 31}`, 'none', '#9b7417', 1.6));
  } else if (terrain === 'brick') {
    g.append(
      path(`M${cx - 56} ${cy - 3} L${cx - 39} ${cy - 28} L${cx - 7} ${cy - 20} L${cx + 12} ${cy - 33} L${cx + 50} ${cy - 16} L${cx + 57} ${cy + 37} L${cx - 57} ${cy + 37} Z`, '#a84f38', '#743522', 2),
      path(`M${cx - 45} ${cy + 11} Q${cx - 19} ${cy - 5} ${cx + 3} ${cy + 7} T${cx + 48} ${cy + 1}`, 'none', '#e49a78', 2, { opacity: 0.8 }),
    );
    [[-38, -13, 28, 15], [-6, -10, 34, 17], [25, -4, 25, 15], [-47, 9, 31, 17], [-12, 12, 36, 18], [29, 15, 22, 16]].forEach(([x, y, w, h]) => {
      g.append(
        s('path', { d: `M${cx + x} ${cy + y + 3} Q${cx + x + 2} ${cy + y} ${cx + x + 6} ${cy + y} H${cx + x + w - 5} Q${cx + x + w} ${cy + y} ${cx + x + w} ${cy + y + 5} V${cy + y + h - 3} Q${cx + x + w - 2} ${cy + y + h} ${cx + x + w - 6} ${cy + y + h} H${cx + x + 4} Q${cx + x} ${cy + y + h} ${cx + x} ${cy + y + h - 4} Z`, fill: '#cf7555', stroke: '#70331f', 'stroke-width': 1.4 }),
        path(`M${cx + x + 5} ${cy + y + 5} h${Math.max(8, w - 12)}`, 'none', '#efa98c', 1, { opacity: 0.8 }),
      );
    });
  } else if (terrain === 'ore') {
    g.append(
      path(`M${cx - 59} ${cy + 36} L${cx - 25} ${cy - 28} L${cx - 4} ${cy + 2} L${cx + 20} ${cy - 39} L${cx + 58} ${cy + 36} Z`, '#65747e', '#40505a', 2.2),
      path(`M${cx - 25} ${cy - 28} L${cx - 36} ${cy - 7} L${cx - 24} ${cy - 13} L${cx - 13} ${cy + 1}`, '#e9eef0', 'none'),
      path(`M${cx + 20} ${cy - 39} L${cx + 7} ${cy - 14} L${cx + 21} ${cy - 21} L${cx + 33} ${cy - 4}`, '#f4f7f8', 'none'),
      path(`M${cx - 58} ${cy + 36} Q${cx - 12} ${cy + 13} ${cx + 58} ${cy + 36}`, 'none', '#9eabb2', 2),
      path(`M${cx - 14} ${cy + 35} Q${cx} ${cy + 10} ${cx + 14} ${cy + 35} Z`, '#29343b', '#1a2227', 1.5),
      s('line', { x1: cx - 8, y1: cy + 27, x2: cx + 8, y2: cy + 27, stroke: '#b78b4f', 'stroke-width': 2 }),
      s('circle', { cx: cx - 38, cy: cy + 25, r: 4, fill: '#bfc9ce', stroke: '#4d5d68', 'stroke-width': 1 }),
      s('circle', { cx: cx + 41, cy: cy + 24, r: 5, fill: '#4d5d68', stroke: '#c2ccd2', 'stroke-width': 1 }),
    );
  } else if (terrain === 'desert') {
    g.append(
      s('circle', { cx: cx + 34, cy: cy - 28, r: 10, fill: '#f4c759', stroke: '#b4872c', 'stroke-width': 1.5 }),
      path(`M${cx - 60} ${cy + 4} Q${cx - 25} ${cy - 25} ${cx + 9} ${cy + 2} T${cx + 62} ${cy - 4} L${cx + 62} ${cy + 40} L${cx - 62} ${cy + 40} Z`, '#d2b96f', '#a38b52', 1.8),
      path(`M${cx - 58} ${cy + 27} Q${cx - 19} ${cy + 3} ${cx + 15} ${cy + 28} T${cx + 59} ${cy + 18}`, 'none', '#f5e8bd', 5, { opacity: 0.9 }),
      path(`M${cx + 18} ${cy + 18} V${cy - 15} M${cx + 18} ${cy - 4} q-13 0 -13 -12 M${cx + 18} ${cy + 4} q12 0 12 -11`, 'none', '#4d7f45', 4, { 'stroke-linecap': 'round' }),
      path(`M${cx - 40} ${cy + 21} q8 -5 16 0`, 'none', '#9f884f', 1.4),
    );
  } else if (terrain === 'gold') {
    g.append(
      path(`M${cx - 58} ${cy + 36} L${cx - 29} ${cy - 27} L${cx - 6} ${cy + 5} L${cx + 23} ${cy - 35} L${cx + 58} ${cy + 36} Z`, '#9d7420', '#6f4d0e', 2),
      path(`M${cx - 13} ${cy + 36} Q${cx} ${cy + 8} ${cx + 15} ${cy + 36} Z`, '#3f321f', '#241c12', 1.5),
      path(`M${cx - 39} ${cy + 15} L${cx - 28} ${cy + 4} L${cx - 18} ${cy + 12} L${cx - 7} ${cy - 1}`, 'none', '#ffd95e', 3),
      path(`M${cx + 17} ${cy - 17} L${cx + 26} ${cy - 8} L${cx + 37} ${cy - 15}`, 'none', '#fff09a', 3),
    );
    [[-38, 27, 4], [31, 18, 5], [-17, -10, 3], [43, 31, 3]].forEach(([x, y, r]) => g.append(s('circle', { cx: cx + x, cy: cy + y, r, fill: '#ffd44f', stroke: '#8f6814', 'stroke-width': 1 })));
    [[-45, -11], [3, -25], [43, -3]].forEach(([x, y]) => g.append(path(`M${cx + x} ${cy + y - 5} v10 M${cx + x - 5} ${cy + y} h10`, 'none', '#fff3a9', 2.2)));
  } else if (terrain === 'sea') {
    [-28, -8, 12, 32].forEach((y, i) => g.append(path(`M${cx - 50} ${cy + y} q10 -8 20 0 t20 0 t20 0 t20 0 t20 0`, 'none', i % 2 ? '#9fddeb' : '#63b6ce', i % 2 ? 2.4 : 1.7, { opacity: i % 2 ? 0.9 : 0.75 })));
    g.append(
      path(`M${cx - 38} ${cy - 22} q6 -6 12 0 q6 -6 12 0`, 'none', '#d5f2f5', 1.5, { opacity: 0.8 }),
      path(`M${cx + 26} ${cy + 21} q8 -5 16 0 q-8 7 -16 0 Z`, '#1c6682', 'none'),
      s('circle', { cx: cx + 38, cy: cy + 20, r: 1.2, fill: '#d5f2f5' }),
    );
  }

  svg.append(g);
}

let game = null;
let mode = null; // 'road' | 'settlement' | 'city' (내 차례에 짓기 위해 고른 것)
let aiTimer = null;
let modalKind = null;
let spectate = false;
let selectedShip = null;
let seen = null; // 직전 화면 상태. 바뀐 부분에만 효과(주사위, 소리, 말풍선)를 낸다.
let chat = null; // { who, text, until }

const SAVE_KEY = 'catan-save-v1';
const SETTINGS_KEY = 'catan-settings-v1';
const SPEEDS = {
  slow: { label: '🐢 느리게', k: 1.7 },
  normal: { label: '▶ 보통', k: 1 },
  fast: { label: '⏩ 빠르게', k: 0.35 },
};
const LEVEL_KO = { easy: '쉬움', normal: '보통', hard: '어려움' };
const VARIANT_KO = { base: '오리지널', seafarers: '항해사 확장' };

// localStorage 값은 믿지 않는다. 읽은 뒤 허용된 값인지 다시 확인한다.
function loadJSON(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
function saveJSON(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* 저장소를 못 쓰면 저장 없이 진행한다 */ }
}
const settings = { variant: 'base', players: 4, level: 'normal', speed: 'normal', sound: true };
{
  const stored = loadJSON(SETTINGS_KEY) || {};
  if (VARIANT_KO[stored.variant]) settings.variant = stored.variant;
  if (stored.players === 3 || stored.players === 4) settings.players = stored.players;
  if (LEVEL_KO[stored.level]) settings.level = stored.level;
  if (SPEEDS[stored.speed]) settings.speed = stored.speed;
  settings.sound = stored.sound !== false;
}
const validSave = (save) =>
  !!save && !!VARIANT_KO[save.variant] && (save.players === 3 || save.players === 4) && !!LEVEL_KO[save.level] && typeof save.data === 'string';

// ------------------------------------------------------------ 시작

function newGame(variant, n, level, seed) {
  const GameType = variant === 'seafarers' ? SeafarersGame : Game;
  return new GameType({ numPlayers: n, rng: seed ? mulberry32(seed) : Math.random, humans: spectate ? [] : [ME], aiLevel: level });
}

function enterGame() {
  mode = null;
  selectedShip = null;
  seen = null;
  chat = null;
  closeModal();
  $('#start').hidden = true;
  $('#game').hidden = false;
  $('#dice-tray').hidden = true;
  updateTools();
  render();
  pump();
}

function startGame(n, seed, variant = 'base', level = 'normal') {
  spectate = new URLSearchParams(location.search).has('spectate');
  game = newGame(VARIANT_KO[variant] ? variant : 'base', n, LEVEL_KO[level] ? level : 'normal', seed);
  enterGame();
}

function resumeGame() {
  const save = loadJSON(SAVE_KEY);
  if (!validSave(save)) return renderStart();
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
  if (spectate) return;
  if (game.phase === 'gameOver') {
    try { localStorage.removeItem(SAVE_KEY); } catch { /* 무시 */ }
    return;
  }
  if (game.waitingFor() !== ME) return; // 내 입력을 기다릴 때만 저장한다
  const level = game.players.find((p) => p.isAI)?.level;
  saveJSON(SAVE_KEY, { variant: game.variant, players: game.n, level: LEVEL_KO[level] ? level : 'normal', turn: game.turnNo, data: game.serialize() });
}

function showStart() {
  clearTimeout(aiTimer);
  game = null;
  closeModal();
  $('#game').hidden = true;
  $('#start').hidden = false;
  renderStart();
}

function renderStart() {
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
    h('div', { class: 'opt' }, h('h3', {}, '게임'), seg('variant', [
      ['base', '🏝️ 오리지널', '기본 섬 · 승점 10점'],
      ['seafarers', '⛵ 항해사 확장', '배·해적·금광 · 승점 14점'],
    ])),
    h('div', { class: 'opt' }, h('h3', {}, '인원'), seg('players', [
      [3, '3인', '나 + AI 2명'],
      [4, '4인', '나 + AI 3명'],
    ])),
    h('div', { class: 'opt' }, h('h3', {}, 'AI 난이도'), seg('level', [
      ['easy', '쉬움', '실수가 잦음'],
      ['normal', '보통', '기본 실력'],
      ['hard', '어려움', '빈틈없는 운영'],
    ])),
    h('button', { class: 'primary start-go', onclick: () => startGame(settings.players, 0, settings.variant, settings.level) }, '게임 시작'),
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

// ------------------------------------------------------------ AI 진행

function pump() {
  clearTimeout(aiTimer);
  if (!game || game.phase === 'gameOver') return;
  const w = game.waitingFor();
  if (w < 0 || !game.players[w].isAI) return;
  const delay = (game.phase === 'roll' ? 700 : game.phase.startsWith('setup') ? 350 : 450) * SPEEDS[settings.speed].k;
  aiTimer = setTimeout(() => {
    aiStep(game);
    render();
    pump();
  }, delay);
}

function act(fn) {
  const r = fn();
  if (!r.ok) toast(r.error);
  else {
    mode = null;
    selectedShip = null;
  }
  render();
  pump();
}

// ------------------------------------------------------------ 그리기

function render() {
  if (!game) return;
  if (mode && (game.phase !== 'main' || game.waitingFor() !== ME)) mode = null;
  renderBoard();
  effects();
  renderSide();
  renderBanner();
  renderLiveLog();
  autosave();
  if (!spectate && game.phase === 'discard' && game.pendingDiscard[ME] !== undefined && !modalKind) openDiscard();
  if (!spectate && game.phase === 'gold' && game.pendingGold?.[ME] !== undefined && !modalKind) openGoldChoice();
  if (!spectate && game.phase === 'chooseThreat' && game.current === ME && !modalKind) openThreatChoice();
  if (!spectate && game.phase === 'tradeResponse' && game.pendingTrade?.to === ME && !modalKind) openAITrade();
  if (game.phase === 'gameOver' && modalKind !== 'over') openGameOver();
}

function hotspots() {
  if (!game || game.phase === 'gameOver' || spectate || game.waitingFor() !== ME) return {};
  switch (game.phase) {
    case 'setupSettlement':
      return { v: game.legalSetupVertices(), onV: (v) => act(() => game.placeSetupSettlement(ME, v)) };
    case 'setupRoad':
      if (game.variant === 'seafarers') return { routes: game.setupRoutes(), onRoute: (x) => act(() => game.placeSetupRoute(ME, x.edge)) };
      return { e: game.setupRoads(), onE: (e) => act(() => game.placeSetupRoad(ME, e)) };
    case 'moveRobber':
      return { hx: game.board.hexes.filter((x) => x.id !== game.robber && x.terrain !== 'sea').map((x) => x.id), onH: onRobberHex };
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

function renderBoard() {
  const svg = $('#board');
  svg.replaceChildren();
  const B = game.board;
  const hot = hotspots();
  if (game.variant === 'seafarers') {
    const xs = B.hexes.map((hex) => hex.x * S);
    const ys = B.hexes.map((hex) => hex.y * S);
    const pad = S * 1.7;
    const minX = Math.min(...xs) - pad;
    const minY = Math.min(...ys) - pad;
    svg.setAttribute('viewBox', `${minX} ${minY} ${Math.max(...xs) - Math.min(...xs) + pad * 2} ${Math.max(...ys) - Math.min(...ys) + pad * 2}`);
  } else {
    svg.setAttribute('viewBox', '-390 -352 780 704');
  }
  const P = (v) => [v.x * S, v.y * S];

  // 타일 그림이 육각형 밖으로 삐져나오지 않게 자르는 틀
  const hexAt = (cx, cy, radius) => [0, 1, 2, 3, 4, 5].map((i) => {
    const a = ((60 * i - 30) * Math.PI) / 180;
    return `${cx + Math.cos(a) * radius},${cy + Math.sin(a) * radius}`;
  }).join(' ');
  svg.append(s('defs', {}, s('clipPath', { id: 'hexclip' }, s('polygon', { points: hexAt(0, 0, S - 1.5) }))));
  const drawArt = (terrain, cx, cy) => {
    const art = s('g', { transform: `translate(${cx},${cy})`, 'clip-path': 'url(#hexclip)', 'pointer-events': 'none' });
    drawTerrainArt(art, terrain, 0, 0);
    svg.append(art);
  };

  // 오리지널: 실제 보드처럼 섬 둘레를 바다 타일로 두른다 (장식용, 규칙과 무관)
  if (game.variant !== 'seafarers') {
    for (let q = -3; q <= 3; q++) {
      for (let r = -3; r <= 3; r++) {
        if (Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) !== 3) continue;
        const cx = Math.sqrt(3) * (q + r / 2) * S;
        const cy = 1.5 * r * S;
        svg.append(s('polygon', { points: hexAt(cx, cy, S), fill: TERRAIN.sea.color, stroke: '#2a7ea2', 'stroke-width': 2, 'stroke-linejoin': 'round', 'pointer-events': 'none' }));
        drawArt('sea', cx, cy);
      }
    }
  }

  // 항구
  for (const port of B.ports) {
    const mx = port.x * S;
    const my = port.y * S;
    const center = B.mainCenter || { x: 0, y: 0 };
    const dx = port.x - center.x;
    const dy = port.y - center.y;
    const len = Math.hypot(dx, dy) || 1;
    const lx = mx + (dx / len) * S * 0.62;
    const ly = my + (dy / len) * S * 0.62;
    const [ax, ay] = P(B.vertices[port.a]);
    const [bx, by] = P(B.vertices[port.b]);
    svg.append(
      s('line', { x1: ax, y1: ay, x2: lx, y2: ly, stroke: '#f0dfaa', 'stroke-width': 3, 'stroke-linecap': 'round' }),
      s('line', { x1: bx, y1: by, x2: lx, y2: ly, stroke: '#f0dfaa', 'stroke-width': 3, 'stroke-linecap': 'round' }),
      s('circle', { cx: lx, cy: ly, r: 18, fill: '#f7e8b8', stroke: '#5e4425', 'stroke-width': 2.3 }),
      s('path', { d: `M${lx - 11} ${ly - 7} Q${lx} ${ly - 15} ${lx + 11} ${ly - 7}`, fill: 'none', stroke: '#fff8df', 'stroke-width': 2, 'stroke-linecap': 'round' }),
    );
    if (port.type === 'any') {
      svg.append(s('text', { x: lx, y: ly + 4, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, fill: '#333' }, '3:1'));
    } else {
      svg.append(
        s('text', { x: lx, y: ly - 1, 'text-anchor': 'middle', 'font-size': 10, 'font-weight': 700, fill: '#333' }, '2:1'),
        s('text', { x: lx, y: ly + 12, 'text-anchor': 'middle', 'font-size': 12 }, RES_ICON[port.type]),
      );
    }
  }

  // 타일
  for (const hex of B.hexes) {
    const t = TERRAIN[hex.terrain];
    const pts = hex.vertices.map((key) => P(B.vertices[key]).join(',')).join(' ');
    const cx = hex.x * S;
    const cy = hex.y * S;
    svg.append(s('polygon', {
      points: pts,
      fill: t.color,
      stroke: '#f3e5bf',
      'stroke-width': 3,
      'stroke-linejoin': 'round',
      class: 'board-tile',
    }));
    drawArt(hex.terrain, cx, cy);
    if (hex.num) {
      const red = hex.num === 6 || hex.num === 8;
      svg.append(
        s('circle', { cx, cy: cy + 4, r: 18, fill: '#f8e9bd', stroke: '#4d3820', 'stroke-width': 2.2 }),
        s('circle', { cx, cy: cy + 4, r: 14.5, fill: 'none', stroke: '#b79b62', 'stroke-width': 1, 'stroke-dasharray': '2 3' }),
        s('text', { x: cx, y: cy + 9, 'text-anchor': 'middle', 'font-size': 17, 'font-weight': 800, fill: red ? '#c62828' : '#21170d' }, hex.num),
        s('text', { x: cx, y: cy + 18, 'text-anchor': 'middle', 'font-size': 7, 'font-weight': 700, fill: red ? '#c62828' : '#4b371d' }, '•'.repeat(PIPS[hex.num])),
      );
    }
  }

  // 방금 주사위로 자원을 낸 타일 표시 (다음 굴림 전까지)
  if (game.dice && game.lastProduction) {
    for (const id of game.lastProduction.hexes) {
      const hex = B.hexes[id];
      if (!hex) continue;
      const pts = hex.vertices.map((key) => P(B.vertices[key]).join(',')).join(' ');
      svg.append(
        s('polygon', { points: pts, fill: 'rgba(255, 243, 160, 0.14)', stroke: '#fff2a0', 'stroke-width': 5, 'stroke-linejoin': 'round', 'pointer-events': 'none' }),
        s('circle', { cx: hex.x * S, cy: hex.y * S + 4, r: 21.5, fill: 'none', stroke: '#ffd84a', 'stroke-width': 3.5, 'pointer-events': 'none' }),
      );
    }
  }

  // 도둑
  {
    const hex = B.hexes[game.robber];
    const rx = hex.x * S - 25;
    const ry = hex.y * S + 20;
    svg.append(s('g', { class: 'robber-piece', 'pointer-events': 'none' },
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
    svg.append(s('g', { class: 'pirate-piece', 'pointer-events': 'none' },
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
    const palette = PLAYER_PALETTES[owner];
    const length = Math.hypot(x2 - x1, y2 - y1) || 1;
    const nx = (-(y2 - y1) / length) * 4;
    const ny = ((x2 - x1) / length) * 4;
    svg.append(
      s('line', { x1, y1, x2, y2, stroke: '#2c241c', 'stroke-width': 11, 'stroke-linecap': 'round' }),
      s('line', { x1, y1, x2, y2, stroke: palette.fill, 'stroke-width': 7, 'stroke-linecap': 'round' }),
    );
    [0.28, 0.5, 0.72].forEach((t) => {
      const x = x1 + (x2 - x1) * t;
      const y = y1 + (y2 - y1) * t;
      svg.append(s('line', { x1: x - nx, y1: y - ny, x2: x + nx, y2: y + ny, stroke: palette.dark, 'stroke-width': 1.6, 'stroke-linecap': 'round', opacity: 0.8 }));
    });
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

  // 마을, 도시
  for (const [vk, b] of Object.entries(game.buildings)) {
    const [x, y] = P(B.vertices[vk]);
    const palette = PLAYER_PALETTES[b.owner];
    const piece = s('g', { transform: `translate(${x},${y})`, class: `building-piece ${b.type}`, 'pointer-events': 'none' });
    if (b.type === 'city') {
      piece.append(
        s('rect', { x: -15, y: -4, width: 29, height: 15, rx: 2, fill: palette.fill, stroke: palette.dark, 'stroke-width': 2 }),
        s('polygon', { points: '-18,-4 -6,-15 7,-4', fill: palette.light, stroke: palette.dark, 'stroke-width': 2, 'stroke-linejoin': 'round' }),
        s('rect', { x: 2, y: -17, width: 13, height: 28, rx: 2, fill: palette.fill, stroke: palette.dark, 'stroke-width': 2 }),
        s('polygon', { points: '0,-17 8.5,-25 17,-17', fill: palette.light, stroke: palette.dark, 'stroke-width': 2, 'stroke-linejoin': 'round' }),
        s('rect', { x: -10, y: 2, width: 6, height: 9, fill: '#5b3c28', stroke: palette.dark, 'stroke-width': 1 }),
        s('rect', { x: 6, y: -10, width: 5, height: 6, fill: '#d8f1f4', stroke: palette.dark, 'stroke-width': 1 }),
      );
    } else {
      piece.append(
        s('rect', { x: -10, y: -3, width: 20, height: 14, rx: 2, fill: palette.fill, stroke: palette.dark, 'stroke-width': 2 }),
        s('polygon', { points: '-13,-3 0,-15 13,-3', fill: palette.light, stroke: palette.dark, 'stroke-width': 2, 'stroke-linejoin': 'round' }),
        s('rect', { x: -3, y: 3, width: 6, height: 8, fill: '#5b3c28', stroke: palette.dark, 'stroke-width': 1 }),
        s('rect', { x: 5, y: 0, width: 4, height: 4, fill: '#d8f1f4', stroke: palette.dark, 'stroke-width': 0.9 }),
      );
    }
    svg.append(piece);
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
  for (const vk of hot.v || []) {
    const [x, y] = P(B.vertices[vk]);
    svg.append(s('circle', { cx: x, cy: y, r: 12, fill: 'rgba(255,235,59,0.6)', stroke: '#fff', 'stroke-width': 2, 'stroke-dasharray': '4 3', class: 'hot', onclick: () => hot.onV(vk) }));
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
      return mine ? '🎲 주사위를 굴리세요. (기사 카드는 굴리기 전에도 쓸 수 있어요)' : `${who}의 차례…`;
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
    case 'main':
      if (!mine) return `${who}의 차례…`;
      if (mode === 'road') return '🛣️ 도로를 지을 곳을 누르세요. (취소: 같은 버튼 다시)';
      if (mode === 'ship') return '⛵ 배를 놓을 바닷길을 누르세요.';
      if (mode === 'moveShipSource') return '⛵ 옮길 배를 누르세요. (보라색 길)';
      if (mode === 'moveShipTarget') return '⛵ 배를 옮길 새 위치를 누르세요.';
      if (mode === 'settlement') return '🏠 마을을 지을 곳을 누르세요.';
      if (mode === 'city') return '🏙️ 도시로 올릴 내 마을을 누르세요.';
      return '내 차례입니다. 건설하거나 거래하고, 끝나면 "턴 종료"를 누르세요.';
    default:
      return '';
  }
}
function renderBanner() {
  const banner = $('#banner');
  banner.textContent = bannerText();
  banner.classList.toggle('mine', !spectate && game.phase !== 'gameOver' && game.waitingFor() === ME);
}

function logKind(text) {
  if (text.includes('승리') || text.includes('점수 카드') || text.includes('특별 승점') || text.includes('최대 기사단')) return 'score';
  if (text.startsWith('🎲')) return 'dice';
  if (text.includes('거래') || text.startsWith('🤝')) return 'trade';
  if (text.includes('지었습니다') || text.includes('업그레이드') || text.includes('배를 만들') || text.includes('배를 이동')) return 'build';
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

  // 플레이어
  const players = h(
    'div',
    { class: 'card' },
    h('div', { class: 'card-title' },
      h('h4', {}, `플레이어 · ${VARIANT_KO[g.variant] || ''}`),
      h('span', { class: 'goal' }, `목표 ${g.targetVP}점`),
    ),
    g.players.map((pl, i) => {
      const live = g.phase !== 'gameOver' && g.waitingFor() === i;
      const vp = i === ME && !spectate ? g.totalVP(i) : g.publicVP(i);
      const color = PLAYER_PALETTES[i].fill;
      const says = chat && chat.who === i && Date.now() < chat.until ? chat.text : null;
      return h(
        'div',
        { class: 'pl' + (live ? ' cur' : '') },
        h('span', { class: 'avatar', style: `border-color:${color}` }, pl.avatar || '🙂'),
        h('b', {}, pl.name),
        pl.isAI ? h('span', { class: 'lv' }, LEVEL_KO[pl.level] || '') : null,
        g.longestHolder === i ? h('span', { class: 'award', title: '점수 카드 2점' }, g.variant === 'seafarers' ? '⛵ 최장교역로 +2' : '🛣️ 최장도로 +2') : null,
        g.armyHolder === i ? h('span', { class: 'award', title: '점수 카드 2점' }, '⚔️ 최대기사단 +2') : null,
        h('span', { class: 'vp', title: i === ME && !spectate ? '승점 카드 포함' : '공개 승점' }, `${vp}점`),
        h('div', { class: 'vpbar' }, h('i', { style: `width:${Math.min(100, (vp / g.targetVP) * 100)}%;background:${color}` })),
        h('span', { class: 'sub' }, `손패 ${g.cards(i)} · 발전카드 ${pl.dev.length} · 기사 ${pl.knights} · ${g.variant === 'seafarers' ? `교역로 ${pl.longestRoad} · 섬 점수 ${pl.specialVP}` : `도로 ${pl.longestRoad}`}`),
        says ? h('div', { class: 'bubble' }, says) : null,
      );
    }),
  );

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
      h('button', { class: 'info', onclick: () => openDevHelp() }, '발전 카드 설명'),
    ),
    h('div', { class: 'hand' }, RES.map((r) =>
      h('div', { class: `rcard r-${r}` + (me.res[r] ? '' : ' zero'), title: `${RES_KO[r]} · 은행 ${g.tradeRatio(ME, r)}:1` },
        h('b', {}, me.res[r]), h('span', { class: 'ico' }, RES_ICON[r]), h('small', {}, RES_KO[r])),
    )),
    h('div', { class: 'pieces' }, `남은 말 · 도로 ${me.pieces.road} · 마을 ${me.pieces.settlement} · 도시 ${me.pieces.city}${g.variant === 'seafarers' ? ` · 배 ${me.pieces.ship}` : ''}`),
    h('div', { class: 'devs' }, devRows.length ? devRows : h('span', { class: 'sub' }, '발전 카드 없음')),
  );

  // 행동
  const cost = (c) => h('small', { class: 'cost' }, Object.entries(c).map(([r, n]) => RES_ICON[r].repeat(n)).join(''));
  const build = (label, m, c, enabled) =>
    h('button', { class: [mode === m ? 'on' : '', enabled ? 'afford' : ''].join(' ').trim(), disabled: !enabled, onclick: toggle(m) }, h('span', {}, label), cost(c));
  const canBuyDev = inMain && g.can(ME, COSTS.dev) && g.devDeck.length > 0;
  const actions = h(
    'div',
    { class: 'card' },
    h(
      'div',
      { class: 'actions' },
      h('button', { class: 'primary wide', disabled: !(myTurn && g.phase === 'roll'), onclick: () => act(() => g.roll(ME)) }, '🎲 주사위 굴리기'),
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

  side.replaceChildren(players, hand, actions);
}

// ------------------------------------------------------------ 도둑

function onRobberHex(hexId) {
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

function openAITrade() {
  const offer = game.pendingTrade;
  openModal('ai-trade', `${game.name(offer.from)}의 거래 제안`, (close) =>
    h(
      'div',
      {},
      h('div', { class: 'trade-offer' },
        h('div', {}, h('b', {}, 'AI가 주는 것'), h('p', {}, fmtHand(offer.give))),
        h('div', { class: 'trade-arrow' }, '⇄'),
        h('div', {}, h('b', {}, 'AI가 원하는 것'), h('p', {}, fmtHand(offer.get))),
      ),
      h('p', { class: 'sub' }, '승낙하기 전에는 어떤 자원도 움직이지 않습니다.'),
      h('div', { class: 'row' },
        h('button', { class: 'primary', onclick: () => {
          const r = game.respondTrade(ME, true);
          if (!r.ok) toast(r.error);
          finish(close);
        } }, '승낙'),
        h('button', { onclick: () => { close(); openCounterTrade(offer); } }, '역제안'),
        h('button', { onclick: () => { game.respondTrade(ME, false); finish(close); } }, '거절'),
      ),
    ),
  false);
}

function openCounterTrade(offer) {
  const give = Object.fromEntries(RES.map((r) => [r, offer.get[r] || 0]));
  const get = Object.fromEntries(RES.map((r) => [r, offer.give[r] || 0]));
  openModal('counter-trade', `${game.name(offer.from)}에게 역제안`, (close, redraw) => {
    const myHand = game.players[ME].res;
    const aiHand = game.players[offer.from].res;
    const sum = (cards) => RES.reduce((total, r) => total + cards[r], 0);
    return h(
      'div',
      {},
      h('p', { class: 'sub' }, '수량을 바꿔 AI에게 새 조건을 제안합니다.'),
      h('div', {}, '내가 줄 것'),
      RES.map((r) => stepper(`${RES_ICON[r]} ${RES_KO[r]}`, give[r], myHand[r], (value) => { give[r] = value; redraw(); })),
      h('div', { style: 'margin-top:8px' }, '내가 받을 것'),
      RES.map((r) => stepper(`${RES_ICON[r]} ${RES_KO[r]}`, get[r], aiHand[r], (value) => { get[r] = value; redraw(); })),
      h('div', { class: 'row', style: 'margin-top:12px' },
        h('button', { class: 'primary', disabled: !(sum(give) && sum(get)), onclick: () => {
          const accepted = aiEvaluateTrade(game, offer.from, ME, give, get);
          const result = game.respondCounterTrade(ME, give, get, accepted);
          if (!result.ok) return toast(result.error);
          toast(accepted ? `${iga(game.name(offer.from))} 역제안을 승낙했습니다.` : `${iga(game.name(offer.from))} 역제안을 거절했습니다.`);
          finish(close);
        } }, '역제안 보내기'),
        h('button', { onclick: () => { close(); openAITrade(); } }, '원래 제안'),
        h('button', { onclick: () => { game.respondTrade(ME, false); finish(close); } }, '거래 종료'),
      ),
    );
  }, false);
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
        const result = game.claimGold(ME, pick);
        if (!result.ok) return toast(result.error);
        finish(close);
      } }, '받기'),
    );
  }, false);
}

function openDiscard() {
  const need = game.pendingDiscard[ME];
  const pick = Object.fromEntries(RES.map((r) => [r, 0]));
  openModal('discard', `카드 ${need}장을 버리세요`, (close, redraw) => {
    const total = RES.reduce((a, r) => a + pick[r], 0);
    return h(
      'div',
      {},
      RES.map((r) =>
        stepper(`${RES_ICON[r]} ${RES_KO[r]} (${game.players[ME].res[r]})`, pick[r], Math.min(game.players[ME].res[r], need - total + pick[r]), (v) => {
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

function openBankTrade() {
  let give = null;
  let get = null;
  openModal('bank', '은행 / 항구 거래', (close, redraw) => {
    const hand = game.players[ME].res;
    return h(
      'div',
      {},
      h('div', {}, '내가 줄 자원'),
      h('div', { class: 'row' }, RES.map((r) => {
        const ratio = game.tradeRatio(ME, r);
        return h('button', { class: 'res-btn' + (give === r ? ' sel' : ''), disabled: hand[r] < ratio, onclick: () => { give = r; if (get === r) get = null; redraw(); } }, `${RES_ICON[r]} ${RES_KO[r]} ${ratio}:1`);
      })),
      h('div', {}, '받을 자원'),
      h('div', { class: 'row' }, RES.filter((r) => r !== give).map((r) =>
        h('button', { class: 'res-btn' + (get === r ? ' sel' : ''), disabled: !give || game.bank[r] < 1, onclick: () => { get = r; redraw(); } }, `${RES_ICON[r]} ${RES_KO[r]}`),
      )),
      h('div', { class: 'row' },
        h('button', { class: 'primary', disabled: !(give && get), onclick: () => {
          const r = game.bankTrade(ME, give, get);
          if (!r.ok) return toast(r.error);
          finish(close);
        } }, '거래'),
        h('button', { onclick: close }, '닫기'),
      ),
    );
  });
}

function openPlayerTrade() {
  const give = Object.fromEntries(RES.map((r) => [r, 0]));
  const get = Object.fromEntries(RES.map((r) => [r, 0]));
  openModal('trade', '플레이어 거래 제안', (close, redraw) => {
    const hand = game.players[ME].res;
    const sum = (o) => RES.reduce((a, r) => a + o[r], 0);
    return h(
      'div',
      {},
      h('div', {}, '내가 줄 것'),
      RES.map((r) => stepper(`${RES_ICON[r]} ${RES_KO[r]}`, give[r], hand[r], (v) => { give[r] = v; redraw(); })),
      h('div', { style: 'margin-top:8px' }, '내가 받을 것'),
      RES.map((r) => stepper(`${RES_ICON[r]} ${RES_KO[r]}`, get[r], 9, (v) => { get[r] = v; redraw(); })),
      h('div', { class: 'row', style: 'margin-top:12px' },
        h('button', { class: 'primary', disabled: !(sum(give) && sum(get)), onclick: () => {
          const others = game.players.map((_, i) => i).filter((i) => i !== ME);
          for (const q of others) {
            if (aiEvaluateTrade(game, q, ME, give, get) && game.playerTrade(ME, q, give, get).ok) return finish(close);
            game.say(`${iga(game.name(q))} 거래를 거절했습니다.`);
          }
          toast('모두 거절했습니다. 조건을 바꿔 보세요.');
          render();
        } }, '모두에게 제안'),
        h('button', { onclick: close }, '닫기'),
      ),
    );
  });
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

function openGameOver() {
  const g = game;
  const won = g.winner === ME && !spectate;
  const level = g.players.find((p) => p.isAI)?.level || 'normal';
  openModal('over', won ? '🎉 승리!' : `🏆 ${g.name(g.winner)} 승리`, () =>
    h(
      'div',
      {},
      h('p', { class: 'sub' }, `${VARIANT_KO[g.variant] || ''} · ${g.n}인 · ${Math.ceil(g.turnNo / g.n)}라운드`),
      statsView(),
      h('div', { class: 'row' },
        h('button', { class: 'primary', onclick: () => startGame(g.n, 0, g.variant, level) }, '같은 설정으로 다시'),
        h('button', { onclick: showStart }, '처음 화면'),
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
  el.textContent = text;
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
function effects() {
  const g = game;
  const now = {
    roll: g.rollCount,
    log: g.log.length,
    turn: g.phase === 'roll' && g.waitingFor() === ME && !spectate,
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
    const gains = RES.filter((r) => now.res[r] > seen.res[r]).map((r) => `${RES_ICON[r]} +${now.res[r] - seen.res[r]}`);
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
  if (n === 3 || n === 4) startGame(n, Number(q.get('seed')) || 0, q.get('variant') || 'base', q.get('level') || 'normal');
  else renderStart();
}

import { Game, RES, RES_KO, RES_ICON, COSTS, PIPS, DEV_KO, DEV_HELP, mulberry32, fmtHand, iga } from './game.js';
import { SeafarersGame } from './seafarers.js';
import { aiStep, aiEvaluateTrade } from './ai.js';
import { artDefs, tileFill, drawRoad, drawSettlement, drawCity } from './art.js';

const ME = 0;
const S = 62; // 타일 크기(px)
const SVGNS = 'http://www.w3.org/2000/svg';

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

let game = null;
let mode = null; // 'road' | 'settlement' | 'city' (내 차례에 짓기 위해 고른 것)
let aiTimer = null;
let modalKind = null;
let spectate = false;
let selectedShip = null;
let seen = null; // 직전 화면 상태. 바뀐 부분에만 효과(주사위, 소리, 말풍선)를 낸다.
let built = null; // 직전 화면의 말 목록. 새로 놓인 말을 찾는 데 쓴다.
let recent = { edges: [], verts: [] }; // 가장 최근에 놓인 말 (보드에 고리로 표시)
// 주사위 강조: 굴린 직후 잠깐만 크게 보여 주고, 그 뒤에는 작은 고리만 남긴다 (건설할 때 보드를 가리지 않게)
const LIT_MS = 2600;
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
  built = null;
  recent = { edges: [], verts: [] };
  litRoll = null;
  litUntil = 0;
  clearTimeout(litTimer);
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
  trackRecent();
  // 새로 굴렸을 때만 큰 강조를 켠다. 이어하기로 들어온 첫 화면에서는 켜지 않는다.
  let litFresh = false;
  if (litRoll === null) litRoll = game.rollCount;
  else if (game.rollCount !== litRoll) {
    litRoll = game.rollCount;
    litUntil = Date.now() + LIT_MS;
    litFresh = true;
    clearTimeout(litTimer);
    litTimer = setTimeout(render, LIT_MS + 50);
  }
  renderBoard(litFresh);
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

// 방금 놓인 도로·배·마을·도시를 찾아 둔다. 다음 말이 놓이거나 주사위를 굴리면 바뀐다.
function trackRecent() {
  const now = {
    edges: new Set([...Object.keys(game.roads), ...Object.keys(game.ships || {})]),
    verts: new Map(Object.entries(game.buildings).map(([k, b]) => [k, b.type])),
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

// 교차점의 생산력: 맞닿은 타일 숫자의 확률 점(●) 합계
function vertexPips(vk) {
  return game.board.vertices[vk].hexes.reduce((sum, id) => {
    const hex = game.board.hexes[id];
    return sum + (hex.num && hex.terrain !== 'sea' && hex.terrain !== 'desert' ? PIPS[hex.num] : 0);
  }, 0);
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

function renderBoard(litFresh = false) {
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
  svg.append(s('defs', {}, s('clipPath', { id: 'hexclip' }, s('polygon', { points: hexAt(0, 0, S - 1.5) })), artDefs()));
  // 그림은 defs에 한 번만 그려 두고 타일마다 찍는다. 옆 타일과 달라 보이게 번갈아 좌우를 뒤집는다.
  const drawArt = (terrain, cx, cy, flip = false) => {
    const art = s('g', { transform: `translate(${cx},${cy})${flip ? ' scale(-1,1)' : ''}`, 'clip-path': 'url(#hexclip)', 'pointer-events': 'none', class: 'terrain-art' });
    art.append(s('use', { href: `#art-${terrain}` }));
    svg.append(art);
  };

  // 오리지널: 실제 보드처럼 섬 둘레를 바다 타일로 두른다 (장식용, 규칙과 무관)
  if (game.variant !== 'seafarers') {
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
    const pts = hex.vertices.map((key) => P(B.vertices[key]).join(',')).join(' ');
    const cx = hex.x * S;
    const cy = hex.y * S;
    svg.append(s('polygon', {
      points: pts,
      fill: tileFill(hex.terrain),
      stroke: '#f1e2b6',
      'stroke-width': 2.6,
      'stroke-linejoin': 'round',
      class: 'board-tile',
    }));
    drawArt(hex.terrain, cx, cy, hex.id % 2 === 1);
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
  {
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

  // 마을, 도시
  for (const [vk, b] of Object.entries(game.buildings)) {
    const [x, y] = P(B.vertices[vk]);
    const palette = PLAYER_PALETTES[b.owner];
    const piece = s('g', { transform: `translate(${x},${y})`, class: `building-piece ${b.type}`, 'pointer-events': 'none' });
    if (b.type === 'city') drawCity(piece, palette);
    else drawSettlement(piece, palette);
    svg.append(piece);
  }

  // 방금 놓인 마을·도시 둘레에 고리
  for (const vk of recent.verts) {
    if (!game.buildings[vk]) continue;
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
  const bestPips = Math.max(0, ...(hot.v || []).map(vertexPips));
  for (const vk of hot.v || []) {
    const [x, y] = P(B.vertices[vk]);
    // 마을 자리에는 생산력(확률 점 합계)을 적는다. 가장 좋은 자리는 주황 테두리.
    const showPips = game.phase === 'setupSettlement' || mode === 'settlement';
    const pips = showPips ? vertexPips(vk) : 0;
    const best = showPips && pips === bestPips;
    svg.append(s('circle', { cx: x, cy: y, r: showPips ? 13 : 12, fill: showPips ? '#fff6c2' : 'rgba(255,235,59,0.6)', stroke: best ? '#ff6a00' : showPips ? '#1b120a' : '#fff', 'stroke-width': best ? 3.5 : 2, 'stroke-dasharray': showPips ? null : '4 3', class: 'hot', onclick: () => hot.onV(vk) }));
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

// 점수 카드 설명 (마우스를 올리거나 누르면 보인다)
const ROAD_TIP = '최장도로 (승점 +2)\n끊기지 않고 이어진 도로가 5칸 이상이고, 가장 긴 사람이 갖습니다.\n더 긴 길을 만든 사람이 나오면 카드가 넘어갑니다. 동점이면 먼저 가진 사람이 지킵니다.\n길 중간에 상대 마을·도시가 서면 거기서 끊깁니다.\n숫자는 지금 가장 길게 이어진 칸 수입니다.';
const ROUTE_TIP = '최장교역로 (승점 +2)\n도로와 배를 합쳐 끊기지 않고 5칸 이상 이어지고, 가장 긴 사람이 갖습니다.\n도로와 배는 내 마을·도시가 있는 곳에서만 이어집니다.\n더 긴 길을 만든 사람이 나오면 카드가 넘어갑니다. 동점이면 먼저 가진 사람이 지킵니다.\n길 중간에 상대 마을·도시가 서면 거기서 끊깁니다.\n숫자는 지금 가장 길게 이어진 칸 수입니다.';
const ARMY_TIP = '최대기사단 (승점 +2)\n기사 카드를 3장 이상 쓰고, 가장 많이 쓴 사람이 갖습니다.\n더 많이 쓴 사람이 나오면 카드가 넘어갑니다. 동점이면 먼저 가진 사람이 지킵니다.\n숫자는 지금까지 쓴 기사 카드 수입니다.';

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
  const roadTip = g.variant === 'seafarers' ? ROUTE_TIP : ROAD_TIP;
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
        { class: 'pl' + (live ? ' cur' : ''), 'data-player': i },
        h('span', { class: 'avatar', style: `border-color:${color}` }, pl.avatar || '🙂'),
        h('b', {}, pl.name),
        pl.isAI ? h('span', { class: 'lv' }, LEVEL_KO[pl.level] || '') : null,
        g.longestHolder === i ? h('span', { class: 'award tip', tabindex: 0, 'data-tip': roadTip }, g.variant === 'seafarers' ? '⛵ 최장교역로 +2' : '🛣️ 최장도로 +2') : null,
        g.armyHolder === i ? h('span', { class: 'award tip', tabindex: 0, 'data-tip': ARMY_TIP }, '⚔️ 최대기사단 +2') : null,
        h('span', { class: 'vp', title: i === ME && !spectate ? '승점 카드 포함' : '공개 승점' }, `${vp}점`),
        h('div', { class: 'vpbar' }, h('i', { style: `width:${Math.min(100, (vp / g.targetVP) * 100)}%;background:${color}` })),
        h('span', { class: 'sub' }, g.cards(i) > 7 ? h('b', { class: 'warn', title: '7이 나오면 절반을 버립니다' }, `⚠ 손패 ${g.cards(i)}`) : `손패 ${g.cards(i)}`, ` · 발전카드 ${pl.dev.length} · `,
          h('span', { class: 'tip', tabindex: 0, 'data-tip': ARMY_TIP }, `기사 ${pl.knights}`), ' · ',
          h('span', { class: 'tip', tabindex: 0, 'data-tip': roadTip }, `${g.variant === 'seafarers' ? '교역로' : '도로'} ${pl.longestRoad}`),
          g.variant === 'seafarers' ? ` · 섬 점수 ${pl.specialVP}` : ''),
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
        h('b', {}, me.res[r]), h('span', { class: 'ico' }, RES_ICON[r]), h('small', {}, RES_KO[r]),
        h('em', { class: g.tradeRatio(ME, r) < 4 ? 'good' : '' }, `${g.tradeRatio(ME, r)}:1`)),
    )),
    myNumbers(),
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
      h('button', { class: 'primary wide', disabled: !(myTurn && g.phase === 'roll'), onclick: () => act(() => g.roll(ME)) }, '🎲 주사위 굴리기', h('small', { class: 'key' }, '스페이스')),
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
      h('span', { class: 'mynum' + (slot.blocked ? ' blocked' : '') + (g.dice && g.dice[0] + g.dice[1] === num ? ' hit' : ''), title: slot.blocked ? '도둑이 막고 있습니다' : '' },
        h('b', { class: num === 6 || num === 8 ? 'red' : '' }, num), slot.icons)),
  );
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
// 단축키: 스페이스 = 주사위 굴리기, Esc = 건설 고르기 취소
document.addEventListener('keydown', (ev) => {
  if (!game || spectate || modalKind || ev.repeat) return;
  if (ev.target instanceof HTMLElement && ['BUTTON', 'INPUT', 'SELECT', 'TEXTAREA'].includes(ev.target.tagName)) return;
  if (ev.code === 'Space' && game.phase === 'roll' && game.waitingFor() === ME) {
    ev.preventDefault();
    act(() => game.roll(ME));
  } else if (ev.key === 'Escape' && mode) {
    mode = null;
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
// 주사위로 받은 자원이 타일에서 그 플레이어 칸으로 날아간다
function flyGains() {
  const gains = game?.lastProduction?.gains;
  if (!gains || !gains.length) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const svg = $('#board');
  const ctm = svg.getScreenCTM();
  if (!ctm) return;
  let layer = $('#fly-layer');
  if (!layer) {
    layer = h('div', { id: 'fly-layer' });
    document.body.append(layer);
  }
  let order = 0;
  for (const gain of gains) {
    const hex = game.board.hexes[gain.hex];
    const target = document.querySelector(`#side .pl[data-player="${Number(gain.player)}"]`);
    if (!hex || !target) continue;
    const pt = new DOMPoint(hex.x * S, hex.y * S + 4).matrixTransform(ctm);
    const box = target.getBoundingClientRect();
    const tx = box.left + 26;
    const ty = box.top + box.height / 2;
    const color = PLAYER_PALETTES[gain.player].fill;
    for (let k = 0; k < gain.n; k++) {
      const chip = h('div', { class: `fly-chip r-${gain.res}`, style: `border-color:${color}` }, RES_ICON[gain.res]);
      layer.append(chip);
      const dx = tx - pt.x;
      const dy = ty - pt.y;
      const lift = Math.min(90, Math.abs(dx) * 0.25 + 30);
      const anim = chip.animate(
        [
          { transform: `translate(${pt.x}px, ${pt.y}px) translate(-50%, -50%) scale(0.4)`, opacity: 0 },
          { transform: `translate(${pt.x}px, ${pt.y - 26}px) translate(-50%, -50%) scale(1.25)`, opacity: 1, offset: 0.22 },
          { transform: `translate(${pt.x + dx * 0.55}px, ${pt.y + dy * 0.55 - lift}px) translate(-50%, -50%) scale(1.1)`, opacity: 1, offset: 0.62 },
          { transform: `translate(${tx}px, ${ty}px) translate(-50%, -50%) scale(0.55)`, opacity: 0.9 },
        ],
        { duration: 1150, delay: order * 140, easing: 'ease-in-out', fill: 'both' },
      );
      anim.onfinish = () => {
        chip.remove();
        const now = document.querySelector(`#side .pl[data-player="${Number(gain.player)}"]`);
        if (now) {
          now.classList.remove('got');
          void now.offsetWidth;
          now.classList.add('got');
        }
      };
      order++;
    }
  }
}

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
  if (rolled) requestAnimationFrame(flyGains); // 옆 패널이 다시 그려진 뒤에 날린다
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

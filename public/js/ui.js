import { Game, RES, RES_KO, RES_ICON, COSTS, PIPS, DEV_KO, DEV_HELP, mulberry32, fmtHand } from './game.js';
import { SeafarersGame } from './seafarers.js';
import { aiStep, aiEvaluateTrade } from './ai.js';

const ME = 0;
const S = 62; // 타일 크기(px)
const SVGNS = 'http://www.w3.org/2000/svg';
const TERRAIN = {
  lumber: { color: '#2f7d3a', light: '#65a85d', dark: '#174c27', icon: '🌲' },
  wool: { color: '#98c95a', light: '#c7e58c', dark: '#5f9234', icon: '🐑' },
  grain: { color: '#e9c43a', light: '#ffe57a', dark: '#b18716', icon: '🌾' },
  brick: { color: '#b95a3a', light: '#dd8a61', dark: '#78331f', icon: '🧱' },
  ore: { color: '#7d8c99', light: '#b4c0c9', dark: '#46515c', icon: '⛰️' },
  desert: { color: '#e3d29c', light: '#fff0bd', dark: '#a9925a', icon: '🏜️' },
  sea: { color: '#287fa8', light: '#55b5d4', dark: '#10516f', icon: '≈' },
  gold: { color: '#d9a92e', light: '#ffe277', dark: '#936612', icon: '✨' },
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

const PLAYER_TONES = [
  ['#75c5ff', '#1e88e5', '#0b4f91'],
  ['#ff8a80', '#e53935', '#8e1717'],
  ['#ffd180', '#fb8c00', '#9a4d00'],
  ['#ffffff', '#e0e0e0', '#8d99a1'],
];

function addBoardDefs(svg) {
  const defs = s('defs', {});
  for (const [name, terrain] of Object.entries(TERRAIN)) {
    defs.append(s('linearGradient', { id: `terrain-${name}`, x1: '0%', y1: '0%', x2: '0%', y2: '100%' },
      s('stop', { offset: '0%', 'stop-color': terrain.light }),
      s('stop', { offset: '48%', 'stop-color': terrain.color }),
      s('stop', { offset: '100%', 'stop-color': terrain.dark }),
    ));
  }
  PLAYER_TONES.forEach((tones, i) => {
    defs.append(s('linearGradient', { id: `player-${i}`, x1: '0%', y1: '0%', x2: '0%', y2: '100%' },
      s('stop', { offset: '0%', 'stop-color': tones[0] }),
      s('stop', { offset: '48%', 'stop-color': tones[1] }),
      s('stop', { offset: '100%', 'stop-color': tones[2] }),
    ));
  });
  defs.append(
    s('radialGradient', { id: 'number-face', cx: '35%', cy: '25%', r: '72%' },
      s('stop', { offset: '0%', 'stop-color': '#fffdf2' }),
      s('stop', { offset: '72%', 'stop-color': '#f3e5bd' }),
      s('stop', { offset: '100%', 'stop-color': '#c9ad72' }),
    ),
    s('linearGradient', { id: 'port-face', x1: '0%', y1: '0%', x2: '0%', y2: '100%' },
      s('stop', { offset: '0%', 'stop-color': '#fffdf1' }),
      s('stop', { offset: '100%', 'stop-color': '#d6b971' }),
    ),
    s('pattern', { id: 'sea-waves', width: 28, height: 16, patternUnits: 'userSpaceOnUse' },
      s('path', { d: 'M-7 11 Q0 5 7 11 T21 11 T35 11', fill: 'none', stroke: '#b9efff', 'stroke-width': 1.4, opacity: 0.28 }),
    ),
    s('filter', { id: 'token-shadow', x: '-40%', y: '-40%', width: '180%', height: '190%' },
      s('feDropShadow', { dx: 0, dy: 3, stdDeviation: 2, 'flood-color': '#001018', 'flood-opacity': 0.55 }),
    ),
    s('filter', { id: 'piece-shadow', x: '-50%', y: '-60%', width: '210%', height: '230%' },
      s('feDropShadow', { dx: 0, dy: 4, stdDeviation: 2.3, 'flood-color': '#001018', 'flood-opacity': 0.7 }),
    ),
    s('filter', { id: 'icon-shadow', x: '-40%', y: '-40%', width: '180%', height: '190%' },
      s('feDropShadow', { dx: 0, dy: 2, stdDeviation: 1, 'flood-color': '#001018', 'flood-opacity': 0.55 }),
    ),
  );
  svg.append(defs);
}

function insetPoints(points, cx, cy, factor) {
  return points.map(([x, y]) => `${cx + (x - cx) * factor},${cy + (y - cy) * factor}`).join(' ');
}

let game = null;
let mode = null; // 'road' | 'settlement' | 'city' (내 차례에 짓기 위해 고른 것)
let aiTimer = null;
let modalKind = null;
let logShown = 0;
let spectate = false;
let selectedShip = null;

// ------------------------------------------------------------ 시작

function startGame(n, seed, variant = 'base') {
  spectate = new URLSearchParams(location.search).has('spectate');
  const rng = seed ? mulberry32(seed) : Math.random;
  const GameType = variant === 'seafarers' ? SeafarersGame : Game;
  game = new GameType({ numPlayers: n, rng, humans: spectate ? [] : [ME] });
  mode = null;
  selectedShip = null;
  logShown = 0;
  closeModal();
  $('#start').hidden = true;
  $('#game').hidden = false;
  render();
  pump();
}

function showStart() {
  clearTimeout(aiTimer);
  game = null;
  closeModal();
  $('#game').hidden = true;
  $('#start').hidden = false;
}

for (const b of document.querySelectorAll('#start button[data-n]')) {
  b.addEventListener('click', () => startGame(Number(b.dataset.n), 0, b.dataset.variant || 'base'));
}
{
  const q = new URLSearchParams(location.search);
  const n = Number(q.get('players'));
  if (n === 3 || n === 4) startGame(n, Number(q.get('seed')) || 0, q.get('variant') || 'base');
}

// ------------------------------------------------------------ AI 진행

function pump() {
  clearTimeout(aiTimer);
  if (!game || game.phase === 'gameOver') return;
  const w = game.waitingFor();
  if (w < 0 || !game.players[w].isAI) return;
  const delay = game.phase === 'roll' ? 700 : game.phase.startsWith('setup') ? 350 : 450;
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
  renderSide();
  renderBanner();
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
  addBoardDefs(svg);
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
    svg.setAttribute('viewBox', '-335 -300 670 600');
  }
  const P = (v) => [v.x * S, v.y * S];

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
      s('line', { x1: ax, y1: ay + 3, x2: lx, y2: ly + 3, stroke: '#4b3519', 'stroke-width': 5, opacity: 0.65 }),
      s('line', { x1: bx, y1: by + 3, x2: lx, y2: ly + 3, stroke: '#4b3519', 'stroke-width': 5, opacity: 0.65 }),
      s('line', { x1: ax, y1: ay, x2: lx, y2: ly, stroke: '#f4e4b0', 'stroke-width': 3 }),
      s('line', { x1: bx, y1: by, x2: lx, y2: ly, stroke: '#f4e4b0', 'stroke-width': 3 }),
      s('circle', { cx: lx, cy: ly + 4, r: 18, fill: '#2b1b0d', opacity: 0.48 }),
      s('circle', { cx: lx, cy: ly, r: 17, fill: 'url(#port-face)', stroke: '#5a3a18', 'stroke-width': 2, filter: 'url(#token-shadow)' }),
      s('ellipse', { cx: lx - 4, cy: ly - 7, rx: 8, ry: 4, fill: '#fff', opacity: 0.34 }),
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
    const corners = hex.vertices.map((key) => P(B.vertices[key]));
    const pts = corners.map(([x, y]) => `${x},${y}`).join(' ');
    const cx = hex.x * S;
    const cy = hex.y * S;
    const inner = insetPoints(corners, cx, cy, 0.93);
    svg.append(
      s('polygon', { points: pts, transform: 'translate(0 6)', fill: '#001823', opacity: 0.58, 'stroke-linejoin': 'round' }),
      s('polygon', { points: pts, fill: `url(#terrain-${hex.terrain})`, stroke: '#eadfbe', 'stroke-width': 2.6, 'stroke-linejoin': 'round', class: 'board-tile' }),
    );
    if (hex.terrain === 'sea') svg.append(s('polygon', { points: inner, fill: 'url(#sea-waves)', opacity: 0.9, 'pointer-events': 'none' }));
    svg.append(s('polygon', { points: inner, fill: 'none', stroke: '#fff', 'stroke-width': 1.25, opacity: 0.24, 'stroke-linejoin': 'round', 'pointer-events': 'none' }));
    if (hex.num) {
      const red = hex.num === 6 || hex.num === 8;
      svg.append(
        s('text', { x: cx, y: cy - 22, 'text-anchor': 'middle', 'font-size': 19, filter: 'url(#icon-shadow)' }, t.icon),
        s('g', { filter: 'url(#token-shadow)' },
          s('circle', { cx, cy: cy + 4, r: 18, fill: 'url(#number-face)', stroke: '#4a3215', 'stroke-width': 2 }),
          s('ellipse', { cx: cx - 5, cy: cy - 5, rx: 7, ry: 4, fill: '#fff', opacity: 0.38 }),
          s('text', { x: cx, y: cy + 9, 'text-anchor': 'middle', 'font-size': 17, 'font-weight': 800, fill: red ? '#c62828' : '#19130a' }, hex.num),
          s('text', { x: cx, y: cy + 18, 'text-anchor': 'middle', 'font-size': 7, 'font-weight': 700, fill: red ? '#c62828' : '#3b2d17' }, '•'.repeat(PIPS[hex.num])),
        ),
      );
    } else if (hex.terrain !== 'sea') {
      svg.append(s('text', { x: cx, y: cy + 8, 'text-anchor': 'middle', 'font-size': 28, filter: 'url(#icon-shadow)' }, t.icon));
    }
  }

  // 도둑
  {
    const hex = B.hexes[game.robber];
    const rx = hex.x * S - 25;
    const ry = hex.y * S + 20;
    svg.append(s('g', { filter: 'url(#piece-shadow)' },
      s('circle', { cx: rx, cy: ry, r: 13, fill: 'url(#player-3)', stroke: '#050505', 'stroke-width': 2.5 }),
      s('ellipse', { cx: rx - 4, cy: ry - 5, rx: 5, ry: 3, fill: '#fff', opacity: 0.32 }),
      s('text', { x: rx, y: ry + 5, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 800, fill: '#111' }, '도'),
    ));
  }

  // 해적
  if (game.variant === 'seafarers') {
    const hex = B.hexes[game.pirate];
    const px = hex.x * S;
    const py = hex.y * S;
    svg.append(s('g', { filter: 'url(#piece-shadow)' },
      s('circle', { cx: px, cy: py, r: 15, fill: '#263238', stroke: '#ffca28', 'stroke-width': 2.5 }),
      s('ellipse', { cx: px - 5, cy: py - 6, rx: 6, ry: 3, fill: '#fff', opacity: 0.2 }),
      s('text', { x: px, y: py + 6, 'text-anchor': 'middle', 'font-size': 17 }, '☠️'),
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
    svg.append(
      s('line', { x1, y1: y1 + 4, x2, y2: y2 + 4, stroke: '#001018', 'stroke-width': 13, 'stroke-linecap': 'round', opacity: 0.7 }),
      s('line', { x1, y1, x2, y2, stroke: '#101010', 'stroke-width': 11, 'stroke-linecap': 'round' }),
      s('line', { x1, y1, x2, y2, stroke: `url(#player-${owner})`, 'stroke-width': 7.5, 'stroke-linecap': 'round' }),
      s('line', { x1, y1: y1 - 1.4, x2, y2: y2 - 1.4, stroke: '#fff', 'stroke-width': 1.5, 'stroke-linecap': 'round', opacity: 0.38 }),
    );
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
    svg.append(
      s('line', { x1, y1: y1 + 4, x2, y2: y2 + 4, stroke: '#001018', 'stroke-width': 15, 'stroke-linecap': 'round', opacity: 0.72 }),
      s('line', { x1, y1, x2, y2, stroke: '#06161d', 'stroke-width': 13, 'stroke-linecap': 'round' }),
      s('line', { x1, y1, x2, y2, stroke: `url(#player-${owner})`, 'stroke-width': 8, 'stroke-linecap': 'round', 'stroke-dasharray': '14 5' }),
      s('line', { x1, y1: y1 - 1.4, x2, y2: y2 - 1.4, stroke: '#fff', 'stroke-width': 1.4, 'stroke-linecap': 'round', 'stroke-dasharray': '14 5', opacity: 0.34 }),
    );
  }

  // 마을, 도시
  for (const [vk, b] of Object.entries(game.buildings)) {
    const [x, y] = P(B.vertices[vk]);
    const pts = b.type === 'city' ? '-13,9 -13,-3 -4,-3 -4,-11 4,-17 12,-11 12,9' : '-9,7 -9,-2 0,-11 9,-2 9,7';
    svg.append(
      s('polygon', {
        points: pts,
        transform: `translate(${x},${y + 5})`,
        fill: '#001018',
        opacity: 0.65,
        'stroke-linejoin': 'round',
      }),
      s('polygon', {
        points: pts,
        transform: `translate(${x},${y + 3})`,
        fill: PLAYER_TONES[b.owner][2],
        stroke: '#101010',
        'stroke-width': 2,
        'stroke-linejoin': 'round',
      }),
      s('polygon', {
        points: pts,
        transform: `translate(${x},${y})`,
        fill: `url(#player-${b.owner})`,
        stroke: '#0a0a0a',
        'stroke-width': 2,
        'stroke-linejoin': 'round',
        filter: 'url(#piece-shadow)',
      }),
      s('polyline', {
        points: b.type === 'city' ? '-11,-2 -4,-2 -4,-10 4,-16 11,-10' : '-7,-1 0,-10 7,-1',
        transform: `translate(${x},${y})`,
        fill: 'none',
        stroke: '#fff',
        'stroke-width': 1.4,
        opacity: 0.5,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      }),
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
      return mine ? '📍 마을을 놓을 곳을 누르세요. (노란 점)' : `${who}이(가) 마을을 놓는 중…`;
    case 'setupRoad':
      return mine ? (g.variant === 'seafarers' ? '🛣️⛵ 주황 도로 또는 하늘색 배를 누르세요.' : '🛣️ 방금 놓은 마을에 이어지는 도로를 누르세요.') : `${who}이(가) 길을 놓는 중…`;
    case 'roll':
      return mine ? '🎲 주사위를 굴리세요. (기사 카드는 굴리기 전에도 쓸 수 있어요)' : `${who}의 차례…`;
    case 'discard':
      return mine ? '🃏 7이 나왔습니다. 카드를 버려야 합니다.' : `${who}이(가) 카드를 버리는 중…`;
    case 'gold':
      return mine ? '✨ 금광에서 받을 자원을 고르세요.' : `${who}이(가) 금광 자원을 고르는 중…`;
    case 'chooseThreat':
      return mine ? '⚔️ 도둑 또는 해적을 고르세요.' : `${who}이(가) 도둑이나 해적을 고르는 중…`;
    case 'tradeResponse':
      return mine ? `🤝 ${game.name(game.pendingTrade.from)}의 거래 제안에 답하세요.` : `${who}이(가) 거래를 검토하는 중…`;
    case 'moveRobber':
      return mine ? '🥷 도둑을 옮길 땅 타일을 누르세요.' : `${who}이(가) 도둑을 옮기는 중…`;
    case 'movePirate':
      return mine ? '☠️ 해적을 옮길 바다 타일을 누르세요.' : `${who}이(가) 해적을 옮기는 중…`;
    case 'roadBuilding':
      return mine ? `🛣️ 공짜 길 ${g.rbLeft}개를 놓으세요.` : `${who}이(가) 길을 놓는 중…`;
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
  $('#banner').textContent = bannerText();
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
    h('h4', {}, '플레이어'),
    g.players.map((pl, i) => {
      const live = g.phase !== 'gameOver' && g.waitingFor() === i;
      return h(
        'div',
        { class: 'pl' + (live ? ' cur' : '') },
        h('span', { class: 'dot', style: `background:${pl.color}` }),
        h('b', {}, (live ? '▶ ' : '') + pl.name),
        g.longestHolder === i ? h('span', { class: 'award', title: '점수 카드 2점' }, g.variant === 'seafarers' ? '⛵ 최장교역로 +2' : '🛣️ 최장도로 +2') : null,
        g.armyHolder === i ? h('span', { class: 'award', title: '점수 카드 2점' }, '⚔️ 최대기사단 +2') : null,
        h('span', { class: 'vp', title: i === ME && !spectate ? '승점 카드 포함' : '공개 승점' }, `승점 ${i === ME && !spectate ? g.totalVP(i) : g.publicVP(i)}`),
        h('span', { class: 'sub' }, `손패 ${g.cards(i)} · 발전카드 ${pl.dev.length} · 기사 ${pl.knights} · ${g.variant === 'seafarers' ? `교역로 ${pl.longestRoad} · 특별점수 ${pl.specialVP}` : `도로길이 ${pl.longestRoad}`}`),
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
      h('h4', {}, spectate ? '관전 모드' : `내 손패 · ${g.variant === 'seafarers' ? '바다 확장' : '오리지널'}`),
      h('button', { class: 'info', onclick: () => openDevHelp() }, '발전 카드 설명'),
    ),
    h('div', { class: 'hand' }, RES.map((r) => h('div', { class: 'chip' + (me.res[r] ? '' : ' zero'), title: RES_KO[r] }, `${RES_ICON[r]} ${me.res[r]}`))),
    h('div', { class: 'devs' }, devRows.length ? devRows : h('span', { class: 'sub' }, '발전 카드 없음')),
  );

  // 행동
  const diceText = g.dice ? `🎲 ${g.dice[0]} + ${g.dice[1]} = ${g.dice[0] + g.dice[1]}` : '🎲 -';
  const actions = h(
    'div',
    { class: 'card' },
    h('div', { class: 'dice' }, diceText),
    h(
      'div',
      { class: 'actions' },
      h('button', { class: 'primary wide', disabled: !(myTurn && g.phase === 'roll'), onclick: () => act(() => g.roll(ME)) }, '🎲 주사위 굴리기'),
      h('button', { class: mode === 'road' ? 'on' : '', title: '벽돌1 목재1', disabled: !(inMain && g.can(ME, COSTS.road) && g.legalRoads(ME).length), onclick: toggle('road') }, '🛣️ 도로'),
      g.variant === 'seafarers' ? h('button', { class: mode === 'ship' ? 'on' : '', title: '목재1 양모1', disabled: !(inMain && g.can(ME, COSTS.ship) && g.legalShips(ME).length), onclick: toggle('ship') }, '⛵ 배') : null,
      g.variant === 'seafarers' ? h('button', { class: mode?.startsWith('moveShip') ? 'on' : '', disabled: !(inMain && g.movableShips(ME).length), onclick: toggle('moveShipSource') }, '↔️ 배 이동') : null,
      h('button', { class: mode === 'settlement' ? 'on' : '', title: '벽돌1 목재1 양모1 곡물1', disabled: !(inMain && g.can(ME, COSTS.settlement) && g.legalSettlements(ME).length), onclick: toggle('settlement') }, '🏠 마을'),
      h('button', { class: mode === 'city' ? 'on' : '', title: '곡물2 광석3', disabled: !(inMain && g.can(ME, COSTS.city) && g.legalCities(ME).length), onclick: toggle('city') }, '🏙️ 도시'),
      h('button', { title: '양모1 곡물1 광석1', disabled: !(inMain && g.can(ME, COSTS.dev) && g.devDeck.length), onclick: () => act(() => g.buyDev(ME)) }, `🃏 발전카드 (${g.devDeck.length})`),
      h('button', { disabled: !inMain, onclick: openBankTrade }, '🏦 은행/항구'),
      h('button', { disabled: !inMain, onclick: openPlayerTrade }, '🤝 플레이어 거래'),
      h('button', { class: 'wide', disabled: !inMain, onclick: () => act(() => g.endTurn(ME)) }, '⏭ 턴 종료'),
    ),
    h('div', { class: 'sub', style: 'margin-top:8px;font-size:11px;color:#9bb4c4' }, `비용 · 도로 🧱🪵${g.variant === 'seafarers' ? ' · 배 🪵🐑' : ''} · 마을 🧱🪵🐑🌾 · 도시 🌾🌾⛏️⛏️⛏️ · 발전카드 🐑🌾⛏️`),
  );

  // 기록
  const logBox = h('div', { id: 'log' }, g.log.slice(-80).map((t) => h('div', {}, t)));
  const logCard = h('div', { class: 'card' }, h('h4', {}, '기록'), logBox);

  side.replaceChildren(players, hand, actions, logCard);
  logBox.scrollTop = logBox.scrollHeight;
  logShown = g.log.length;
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
          toast(accepted ? `${game.name(offer.from)}이(가) 역제안을 승낙했습니다.` : `${game.name(offer.from)}이(가) 역제안을 거절했습니다.`);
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
            game.say(`${game.name(q)}이(가) 거래를 거절했습니다.`);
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

function openGameOver() {
  openModal('over', game.winner === ME && !spectate ? '🎉 승리!' : `🏆 ${game.name(game.winner)} 승리`, () =>
    h(
      'div',
      {},
      h('table', { class: 'score' }, game.players.map((pl, i) =>
        h('tr', {}, h('td', {}, pl.name), h('td', {}, `승점 ${game.totalVP(i)}`), h('td', {}, `🏠${game.ownVertices(i, 'settlement').length} 🏙️${game.ownVertices(i, 'city').length} 🛣️${pl.longestRoad}`)),
      )),
      h('div', { class: 'row' },
        h('button', { class: 'primary', onclick: showStart }, '새 게임'),
        h('button', { onclick: () => { closeModal(); modalKind = 'over'; } }, '보드 보기'),
      ),
    ),
  false);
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

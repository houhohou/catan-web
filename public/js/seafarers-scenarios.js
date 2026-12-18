// CATAN Seafarers 시나리오 2~4의 공식 배치 (2021년판 규칙서 12~19쪽 그림을 옮긴 것).
//   four   : 네 개의 섬 (The Four Islands)
//   fog    : 안개 섬 (The Fog Islands)
//   desert : 사막을 건너 (Through the Desert)
// 섬 모양과 항구 자리는 규칙서 그림 그대로다. 지형, 숫자, 항구 토큰은 판마다 섞는다 (규칙서의 변형 배치).
//
// 규칙서 그림은 육각형의 평평한 변이 위를 보는 모양이라, 칸을 "열 번호 c, 반 칸 단위 높이 y"로 적었다.
// 이 게임의 판은 뾰족한 꼭짓점이 위를 보므로, 만들 때 그림을 90도 돌려 놓는다 (뒤집지는 않는다).
import { RES, shuffle } from './game.js';

const SQ3 = Math.sqrt(3);
const vkey = (x, y) => `${Math.round(x * 100)},${Math.round(y * 100)}`;
const TERRAIN = { F: 'grain', H: 'brick', M: 'ore', P: 'wool', W: 'lumber', G: 'gold', D: 'desert' };

// 틀 안의 칸: 열마다 [처음 y, 마지막 y] (y는 2씩 늘어난다)
const FRAMES = {
  small: [[2, 8], [1, 9], [0, 10], [-1, 11], [0, 10], [1, 9], [2, 8]],
  large: [[2, 10], [1, 11], [0, 12], [-1, 13], [0, 12], [1, 11], [2, 10]],
};

// 그림의 좌표(픽셀)로 적은 항구 토큰 위치를 칸 좌표로 바꾼다. 가장 가까운 해안 변이 그 항구의 자리다.
const px = (type, x, y) => ({ type, c: (x - 187) / 88.67, y: (y - 260) / 51.2 });

// areas: [구역 번호, '열 높이 지형 숫자', ...]. 구역 0은 본섬, 1 이상은 따로 떨어진 섬(또는 사막 너머 땅).
const LAYOUTS = {
  four: {
    3: {
      frame: 'small',
      areas: [
        [1, '0 2 P 12', '1 1 W 5', '1 3 P 9', '2 0 F 11', '2 2 M 8', '2 4 W 3'],
        [2, '1 7 M 2', '1 9 F 5', '2 8 H 10', '2 10 H 6'],
        [3, '4 0 P 6', '4 2 M 10', '5 1 M 4', '5 3 W 9'],
        [4, '4 6 W 8', '4 8 H 11', '5 7 F 9', '5 9 H 5', '6 6 F 4', '6 8 P 3'],
      ],
      pirate: [3, 5],
      robber: [0, 2],
      ports: [
        px('any', 293, 220), px('lumber', 435, 297), px('any', 612, 220), px('wool', 203, 459), px('ore', 557, 459),
        px('any', 347, 578), px('brick', 470, 630), px('any', 702, 765), px('grain', 290, 818),
      ],
    },
    4: {
      frame: 'small',
      areas: [
        [1, '0 2 P 10', '0 4 F 11', '1 1 F 6', '1 3 M 4', '1 5 H 2', '2 0 H 4', '2 2 P 9'],
        [2, '0 8 F 4', '1 9 M 8', '2 8 W 9', '2 10 P 11'],
        [3, '4 0 F 5', '4 2 W 3', '5 1 H 10', '6 2 P 8'],
        [4, '3 5 W 6', '4 6 H 5', '4 8 M 10', '5 5 M 3', '5 7 F 12', '5 9 P 5', '6 6 W 9', '6 8 W 11'],
      ],
      pirate: [3, 11],
      robber: [5, 7],
      ports: [
        px('brick', 293, 220), px('wool', 187, 280), px('any', 470, 300), px('grain', 630, 228), px('any', 347, 452),
        px('any', 523, 470), px('ore', 435, 733), px('lumber', 557, 765), px('any', 293, 818),
      ],
    },
  },
  fog: {
    3: {
      frame: 'large',
      areas: [
        [0, '3 1 W 6', '2 2 H 11', '3 3 P 5', '1 3 M 8', '2 4 W 9', '0 4 P 12', '1 5 F 10'],
        [0, '6 8 H 6', '5 9 W 5', '6 10 W 11', '4 10 P 8', '5 11 F 3', '3 11 M 4', '4 12 P 9'],
      ],
      fog: [[5, 1], [6, 2], [5, 3], [6, 4], [5, 5], [4, 6], [3, 7], [2, 8], [0, 8], [1, 9], [0, 10], [1, 11]],
      fogTerrain: ['sea', 'sea', 'gold', 'gold', 'grain', 'grain', 'brick', 'brick', 'ore', 'ore', 'wool', 'lumber'],
      fogNumbers: [3, 3, 4, 5, 6, 8, 9, 10, 11, 12],
      pirate: [3, -1],
      robber: [0, 4],
      ports: [
        px('ore', 382, 270), px('lumber', 293, 322), px('any', 187, 385), px('brick', 203, 560),
        px('any', 790, 712), px('wool', 719, 852), px('grain', 612, 912), px('any', 453, 910),
      ],
    },
    4: {
      frame: 'large',
      areas: [
        [0, '2 0 F 6', '3 1 M 3', '1 1 H 9', '2 2 W 4', '0 2 P 2', '1 3 P 8', '0 4 W 5'],
        [0, '6 6 H 4', '5 7 P 9', '6 8 F 10', '5 9 W 6', '6 10 M 3', '4 10 P 10', '5 11 H 12', '3 11 F 11', '4 12 M 8', '2 12 W 5'],
      ],
      fog: [[5, 1], [6, 2], [5, 3], [4, 4], [3, 5], [2, 6], [3, 7], [1, 7], [2, 8], [0, 8], [1, 9], [0, 10]],
      fogTerrain: ['sea', 'sea', 'gold', 'gold', 'grain', 'grain', 'brick', 'brick', 'ore', 'ore', 'wool', 'lumber'],
      fogNumbers: [3, 4, 5, 6, 8, 9, 10, 11, 11, 12],
      pirate: [3, -1],
      robber: [5, 11],
      ports: [
        px('ore', 293, 220), px('lumber', 453, 235), px('any', 187, 280), px('any', 115, 405), px('wool', 790, 610),
        px('grain', 790, 733), px('any', 719, 852), px('brick', 612, 915), px('any', 435, 915),
      ],
    },
  },
  desert: {
    3: {
      frame: 'small',
      areas: [
        [0, '2 0 W 11', '1 1 M 10', '0 2 P 8', '2 2 H 6', '1 3 F 9', '3 3 M 3', '0 4 P 4', '2 4 F 2', '1 5 W 8', '3 5 W 10',
          '4 4 H 5', '2 6 H 9', '4 6 P 6', '5 5 W 4', '4 2 D 0', '5 3 D 0', '6 4 D 0'],
        [1, '4 0 F 6', '5 1 W 3', '6 2 G 4'],
        [2, '0 8 M 5', '1 9 F 9'],
        [3, '3 9 G 5'],
        [4, '5 9 P 11', '6 8 M 8'],
      ],
      pirate: [3, 11],
      robber: [5, 3],
      ports: [
        px('wool', 293, 222), px('ore', 187, 280), px('grain', 435, 322), px('brick', 115, 405),
        px('any', 187, 552), px('any', 293, 608), px('any', 435, 608), px('lumber', 702, 560),
      ],
    },
    4: {
      frame: 'large',
      areas: [
        [0, '2 0 H 12', '1 1 P 3', '2 2 H 6', '1 3 P 11', '3 3 W 10', '0 4 W 9', '2 4 F 5', '4 4 M 8', '1 5 M 4', '3 5 H 11',
          '5 5 H 3', '2 6 W 8', '4 6 F 10', '6 6 W 5', '3 7 P 9', '5 7 P 6', '4 8 W 4', '4 2 D 0', '5 3 D 0', '6 4 D 0'],
        [1, '4 0 F 8', '5 1 M 11', '6 2 G 10'],
        [2, '0 8 M 6', '0 10 F 12'],
        [3, '2 10 G 5', '2 12 P 3'],
        [4, '4 12 H 2', '5 11 F 4', '6 10 M 9'],
      ],
      pirate: [3, 13],
      robber: [5, 3],
      ports: [
        px('grain', 275, 232), px('ore', 203, 357), px('wool', 453, 337), px('any', 115, 420), px('lumber', 187, 548),
        px('any', 293, 608), px('any', 470, 712), px('any', 612, 712), px('brick', 719, 650),
      ],
    },
  },
};

export const SCENARIOS = ['shores', 'four', 'fog', 'desert'];
export const SCENARIO_KO = { shores: '새로운 해안으로', four: '네 개의 섬', fog: '안개 섬', desert: '사막을 건너' };
export const SCENARIO_VP = { shores: 14, four: 13, fog: 12, desert: 14 };

// 그림 좌표(열 c, 높이 y) → 이 게임의 판 좌표. 90도 돌린다.
const place = (c, y) => ({ x: -(SQ3 / 2) * y, y: 1.5 * c });

// 규칙서의 "변형 배치(Variable Set-up)": 섬 모양은 그대로 두고 지형과 숫자를 섞는다.
//   four, fog : 섬 윤곽 안에서 지형과 숫자를 자유롭게 섞는다.
//   desert    : 사막 3칸은 제자리. 본섬은 본섬끼리, 사막 너머 땅과 작은 섬은 그들끼리 섞는다.
// 빨간 숫자(6, 8)는 서로 붙지 않고, 금광에도 놓지 않는다.
function shuffleLand(scenario, land, rng) {
  const cells = [...land].map(([key, spec]) => ({ key, spec, c: Number(key.split(',')[0]), y: Number(key.split(',')[1]) }));
  const open = cells.filter((cell) => cell.spec.terrain !== 'desert');
  const groups = scenario === 'desert'
    ? [open.filter((cell) => cell.spec.area === 0), open.filter((cell) => cell.spec.area !== 0)]
    : [open];
  const red = (num) => num === 6 || num === 8;
  const touching = (a, b) => (a.c === b.c && Math.abs(a.y - b.y) === 2) || (Math.abs(a.c - b.c) === 1 && Math.abs(a.y - b.y) === 1);
  for (let attempt = 0; attempt < 5000; attempt++) {
    const next = new Map();
    for (const group of groups) {
      const terrain = shuffle(group.map((cell) => cell.spec.terrain), rng);
      const nums = shuffle(group.map((cell) => cell.spec.num), rng);
      group.forEach((cell, i) => next.set(cell.key, { terrain: terrain[i], num: nums[i] }));
    }
    const ok = open.every((a) => {
      const mine = next.get(a.key);
      if (!red(mine.num)) return true;
      if (mine.terrain === 'gold') return false;
      return open.every((b) => a === b || !touching(a, b) || !red(next.get(b.key).num));
    });
    if (!ok) continue;
    for (const cell of open) Object.assign(cell.spec, next.get(cell.key));
    return;
  }
  throw new Error('시나리오 지도 섞기에 실패했습니다.');
}

export function buildScenarioBoard(scenario, rng, numPlayers = 4) {
  const layout = LAYOUTS[scenario]?.[numPlayers];
  if (!layout) throw new Error('그 시나리오는 3~4인만 지원합니다.');
  const cellKey = (c, y) => `${c},${y}`;
  const land = new Map();
  for (const [area, ...cells] of layout.areas) {
    for (const cell of cells) {
      const [c, y, t, num] = cell.split(' ');
      land.set(cellKey(c, y), { area, terrain: TERRAIN[t], num: Number(num) || null });
    }
  }
  const fog = new Set((layout.fog || []).map(([c, y]) => cellKey(c, y)));
  const robberNum = land.get(cellKey(...layout.robber))?.num ?? null;
  shuffleLand(scenario, land, rng);
  const robberCell = robberNum === null
    ? cellKey(...layout.robber)
    : [...land].find(([, spec]) => spec.num === robberNum)[0];
  // 항구 토큰도 섞는다. 자리는 그림 그대로 둔다.
  const portTypes = shuffle(layout.ports.map((port) => port.type), rng);

  const hexes = [];
  FRAMES[layout.frame].forEach(([from, to], c) => {
    for (let y = from; y <= to; y += 2) {
      const spec = land.get(cellKey(c, y));
      const terrain = spec ? spec.terrain : fog.has(cellKey(c, y)) ? 'fog' : 'sea';
      const at = place(c, y);
      hexes.push({
        id: hexes.length,
        q: (-y - c) / 2,
        r: c,
        cell: cellKey(c, y),
        terrain,
        island: spec ? spec.area : null,
        res: RES.includes(terrain) ? terrain : null,
        num: spec ? spec.num : null,
        x: at.x,
        y: at.y,
        vertices: [],
      });
    }
  });
  if ([...land.keys(), ...fog].some((key) => !hexes.some((hx) => hx.cell === key))) throw new Error('틀 밖에 놓인 칸이 있습니다.');

  const vertices = {};
  const edges = {};
  for (const hex of hexes) {
    const corners = [];
    for (let i = 0; i < 6; i++) {
      const angle = ((60 * i - 30) * Math.PI) / 180;
      corners.push([hex.x + Math.cos(angle), hex.y + Math.sin(angle)]);
    }
    const keys = corners.map(([x, y]) => vkey(x, y));
    keys.forEach((key, i) => {
      if (!vertices[key]) vertices[key] = { id: key, x: corners[i][0], y: corners[i][1], hexes: [], nbrs: [], edges: [], port: null };
      vertices[key].hexes.push(hex.id);
      hex.vertices.push(key);
    });
    for (let i = 0; i < 6; i++) {
      const a = keys[i];
      const b = keys[(i + 1) % 6];
      const edge = a < b ? `${a}|${b}` : `${b}|${a}`;
      if (!edges[edge]) edges[edge] = { id: edge, a: a < b ? a : b, b: a < b ? b : a, hexes: [] };
      edges[edge].hexes.push(hex.id);
    }
  }
  for (const edge of Object.values(edges)) {
    vertices[edge.a].edges.push(edge.id);
    vertices[edge.b].edges.push(edge.id);
    vertices[edge.a].nbrs.push(edge.b);
    vertices[edge.b].nbrs.push(edge.a);
  }

  // 항구: 땅 한 칸에만 닿은 변(해안) 가운데, 그림의 항구 토큰에 가장 가까운 변
  const isLand = (id) => hexes[id].island !== null;
  const coast = Object.values(edges).filter((e) => e.hexes.filter(isLand).length === 1).map((edge) => {
    const mx = (vertices[edge.a].x + vertices[edge.b].x) / 2;
    const my = (vertices[edge.a].y + vertices[edge.b].y) / 2;
    const home = hexes[edge.hexes.find(isLand)];
    const len = Math.hypot(mx - home.x, my - home.y) || 1;
    return { edge, mx, my, dx: (mx - home.x) / len, dy: (my - home.y) / len };
  });
  const taken = new Set();
  const ports = layout.ports.map((spot, i) => {
    const port = { ...spot, type: portTypes[i] };
    const at = place(port.c, port.y);
    const free = coast.filter((x) => !taken.has(x.edge.id));
    const best = free.reduce((a, b) => (Math.hypot(a.mx - at.x, a.my - at.y) <= Math.hypot(b.mx - at.x, b.my - at.y) ? a : b));
    taken.add(best.edge.id);
    vertices[best.edge.a].port = port.type;
    vertices[best.edge.b].port = port.type;
    return { edge: best.edge.id, type: port.type, x: best.mx, y: best.my, a: best.edge.a, b: best.edge.b, dx: best.dx, dy: best.dy };
  });

  const find = ([c, y]) => hexes.find((hx) => hx.cell === cellKey(c, y)).id;
  const mainHexes = hexes.filter((hx) => hx.island !== null);
  const mainCenter = {
    x: mainHexes.reduce((s, hx) => s + hx.x, 0) / mainHexes.length,
    y: mainHexes.reduce((s, hx) => s + hx.y, 0) / mainHexes.length,
  };
  return {
    hexes, vertices, edges, ports, mainCenter,
    desertId: hexes.findIndex((hx) => hx.terrain === 'desert'),
    robberStartId: hexes.find((hx) => hx.cell === robberCell).id,
    pirateStartId: find(layout.pirate),
    officialScenario: scenario,
    // 안개 섬: 가려진 타일 더미와 숫자 더미 (섞어서 엎어 둔다)
    fogTerrain: layout.fogTerrain ? shuffle(layout.fogTerrain, rng) : null,
    fogNumbers: layout.fogNumbers ? shuffle(layout.fogNumbers, rng) : null,
  };
}

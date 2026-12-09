// CATAN Seafarers 시나리오 1 "Heading for New Shores" 공식 3·4인 배치.
import { RES, shuffle } from './game.js';

const SQ3 = Math.sqrt(3);
const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
const ckey = (q, r) => `${q},${r}`;
const vkey = (x, y) => `${Math.round(x * 100)},${Math.round(y * 100)}`;

const LAYOUTS = {
  3: {
    // 공식 도면의 큰 섬: 땅 14칸
    main: [
      [0, 0], [-1, 1], [1, 0],
      [-2, 2], [0, 1], [2, 0],
      [-1, 2], [1, 1],
      [-2, 3], [0, 2], [2, 1],
      [-1, 3], [1, 2], [0, 3],
    ],
    // 작은 섬: 땅 8칸(동쪽 2, 남서 2, 남동 4)
    islands: [
      { id: 1, cells: [[4, -1], [4, 0]] },
      { id: 2, cells: [[-2, 5], [-1, 5]] },
      { id: 3, cells: [[3, 2], [2, 3], [1, 4], [3, 3]] },
    ],
    // 공식 구성품 수: 큰 섬 바다 9 + 작은 섬 구역 바다 4
    sea: [
      [1, -1], [3, -1], [3, 0], [3, 1], [2, 2], [1, 3], [0, 4], [-1, 4], [-2, 4],
      [4, 1], [2, 4], [1, 5], [4, 2],
    ],
    mainTerrain: [
      ...Array(3).fill('grain'), ...Array(2).fill('brick'), ...Array(2).fill('ore'),
      ...Array(4).fill('wool'), ...Array(3).fill('lumber'),
    ],
    mainNumbers: [3, 4, 5, 5, 6, 6, 8, 8, 9, 10, 10, 11, 11, 2],
    islandTerrain: ['gold', 'gold', 'grain', 'brick', 'brick', 'ore', 'ore', 'wool'],
    islandNumbers: [3, 4, 4, 5, 8, 9, 10, 12],
    portTypes: ['any', 'any', 'any', 'brick', 'lumber', 'wool', 'grain', 'ore'],
    pirate: [1, 5],
  },
  4: {
    // 공식 도면의 큰 섬: 기본판과 같은 땅 19칸
    main: [
      [0, 0],
      [-1, 1], [1, 0],
      [-2, 2], [0, 1], [2, 0],
      [-2, 3], [-1, 2], [0, 2], [1, 1], [2, 1],
      [-2, 4], [-1, 3], [0, 3], [1, 2], [2, 2],
      [-1, 4], [0, 4], [1, 3],
    ],
    // 작은 섬: 땅 9칸(동쪽 2, 남서 2, 남동 5)
    islands: [
      { id: 1, cells: [[4, -1], [4, 0]] },
      { id: 2, cells: [[-2, 6], [-1, 6]] },
      { id: 3, cells: [[4, 2], [3, 3], [2, 4], [1, 5], [3, 4]] },
    ],
    // 공식 구성품 수: 큰 섬 바다 10 + 작은 섬 구역 바다 4
    sea: [
      [1, -1], [3, -1], [3, 0], [3, 1], [3, 2], [2, 3], [1, 4], [0, 5], [-1, 5], [-2, 5],
      [4, 1], [4, 3], [2, 5], [0, 6],
    ],
    mainTerrain: [
      ...Array(4).fill('lumber'), ...Array(4).fill('wool'), ...Array(4).fill('grain'),
      ...Array(3).fill('brick'), ...Array(3).fill('ore'), 'desert',
    ],
    mainNumbers: [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12],
    islandTerrain: ['gold', 'gold', 'grain', 'brick', 'brick', 'ore', 'ore', 'wool', 'lumber'],
    islandNumbers: [2, 3, 4, 5, 6, 8, 9, 10, 11],
    portTypes: ['any', 'any', 'any', 'any', 'brick', 'lumber', 'wool', 'grain', 'ore'],
    pirate: [0, 6],
  },
};

function noAdjacentRed(specs) {
  const at = new Map(specs.map((x) => [ckey(x.q, x.r), x]));
  return specs.every((x) => {
    if (x.num !== 6 && x.num !== 8) return true;
    return DIRS.every(([dq, dr]) => {
      const y = at.get(ckey(x.q + dq, x.r + dr));
      return !y || (y.num !== 6 && y.num !== 8);
    });
  });
}

function makeSpecs(layout, rng) {
  const islandByKey = new Map();
  layout.islands.forEach((island) => island.cells.forEach(([q, r]) => islandByKey.set(ckey(q, r), island.id)));
  const mainSet = new Set(layout.main.map(([q, r]) => ckey(q, r)));
  const seaSet = new Set(layout.sea.map(([q, r]) => ckey(q, r)));
  const coords = [
    ...layout.main,
    ...layout.islands.flatMap((x) => x.cells),
    ...layout.sea,
  ];

  for (let attempt = 0; attempt < 2000; attempt++) {
    const mainTerrain = shuffle(layout.mainTerrain, rng);
    const mainNumbers = shuffle(layout.mainNumbers, rng);
    const islandTerrain = shuffle(layout.islandTerrain, rng);
    const islandNumbers = shuffle(layout.islandNumbers, rng);
    let mt = 0;
    let mn = 0;
    let it = 0;
    let inn = 0;
    const specs = coords.map(([q, r]) => {
      const key = ckey(q, r);
      if (mainSet.has(key)) {
        const terrain = mainTerrain[mt++];
        return { q, r, terrain, island: 0, num: terrain === 'desert' ? null : mainNumbers[mn++] };
      }
      if (seaSet.has(key)) return { q, r, terrain: 'sea', island: null, num: null };
      const terrain = islandTerrain[it++];
      return { q, r, terrain, island: islandByKey.get(key), num: islandNumbers[inn++] };
    });
    if (noAdjacentRed(specs)) return specs;
  }
  throw new Error('공식 바다 지도 번호 배치에 실패했습니다.');
}

export function buildOfficialSeaBoard(rng, numPlayers = 4) {
  const layout = LAYOUTS[numPlayers];
  if (!layout) throw new Error('공식 바다 지도는 3~4인만 지원합니다.');
  const specs = makeSpecs(layout, rng);
  const hexes = specs.map((x, id) => ({
    id,
    q: x.q,
    r: x.r,
    terrain: x.terrain,
    island: x.island,
    res: RES.includes(x.terrain) ? x.terrain : null,
    num: x.num,
    x: SQ3 * (x.q + x.r / 2),
    y: 1.5 * x.r,
    vertices: [],
  }));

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

  const mainHexes = hexes.filter((h) => h.island === 0);
  const mainCenter = {
    x: mainHexes.reduce((s, h) => s + h.x, 0) / mainHexes.length,
    y: mainHexes.reduce((s, h) => s + h.y, 0) / mainHexes.length,
  };
  const coast = Object.values(edges)
    .filter((edge) => {
      const around = edge.hexes.map((id) => hexes[id]);
      return around.filter((h) => h.island === 0).length === 1 && around.filter((h) => h.island !== null).length === 1;
    })
    .map((edge) => {
      const mx = (vertices[edge.a].x + vertices[edge.b].x) / 2;
      const my = (vertices[edge.a].y + vertices[edge.b].y) / 2;
      return { edge, mx, my, angle: Math.atan2(my - mainCenter.y, mx - mainCenter.x) };
    })
    .sort((a, b) => a.angle - b.angle);
  const portTypes = shuffle(layout.portTypes, rng);
  const offset = Math.floor(rng() * coast.length);
  const ports = portTypes.map((type, i) => {
    const x = coast[(offset + Math.floor((i * coast.length) / portTypes.length)) % coast.length];
    vertices[x.edge.a].port = type;
    vertices[x.edge.b].port = type;
    return { edge: x.edge.id, type, x: x.mx, y: x.my, a: x.edge.a, b: x.edge.b };
  });

  const desertId = hexes.findIndex((h) => h.terrain === 'desert');
  const robberStartId = desertId >= 0 ? desertId : hexes.find((h) => h.island > 0 && h.num === 12).id;
  const pirateKey = ckey(...layout.pirate);
  const pirateStartId = hexes.find((h) => ckey(h.q, h.r) === pirateKey).id;
  return { hexes, vertices, edges, ports, desertId, robberStartId, pirateStartId, mainCenter, officialScenario: 'Heading for New Shores' };
}

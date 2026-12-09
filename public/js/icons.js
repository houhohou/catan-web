// 직접 그린 아이콘. 글자 속 그림 문자(이모지)를 같은 뜻의 SVG 그림으로 바꿔 준다.
// 외부 이미지는 쓰지 않는다.
const NS = 'http://www.w3.org/2000/svg';
const INK = '#2a1f16';

// [태그, 속성] 목록. 모두 24×24 칸 안에 그린다.
const line = { stroke: INK, 'stroke-width': 1.2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' };
const DRAW = {
  brick: [
    ['rect', { x: 2, y: 13, width: 9.6, height: 7, rx: 1.2, fill: '#cf6a47', ...line }],
    ['rect', { x: 12.4, y: 13, width: 9.6, height: 7, rx: 1.2, fill: '#c25c3b', ...line }],
    ['rect', { x: 7, y: 5, width: 10, height: 7, rx: 1.2, fill: '#d9764f', ...line }],
    ['path', { d: 'M8.6 7 h6.8 M3.6 15 h6.4 M14 15 h6.4', fill: 'none', stroke: '#f3ad8b', 'stroke-width': 1.3, 'stroke-linecap': 'round' }],
  ],
  lumber: [
    ['rect', { x: 2.5, y: 12, width: 17, height: 7.4, rx: 3.7, fill: '#9a6a3c', ...line }],
    ['circle', { cx: 18.3, cy: 15.7, r: 3.7, fill: '#e8c48c', ...line }],
    ['circle', { cx: 18.3, cy: 15.7, r: 1.5, fill: 'none', stroke: '#a9783f', 'stroke-width': 0.9 }],
    ['rect', { x: 5, y: 4.6, width: 14, height: 6.6, rx: 3.3, fill: '#b07a45', ...line }],
    ['circle', { cx: 17.9, cy: 7.9, r: 3.3, fill: '#f0d19c', ...line }],
    ['circle', { cx: 17.9, cy: 7.9, r: 1.3, fill: 'none', stroke: '#a9783f', 'stroke-width': 0.9 }],
    ['path', { d: 'M5 15 h7 M8 8 h5', fill: 'none', stroke: '#6f4a26', 'stroke-width': 0.9, 'stroke-linecap': 'round' }],
  ],
  wool: [
    ['path', { d: 'M8.2 19.6 v-3 M14.6 19.6 v-3', fill: 'none', stroke: INK, 'stroke-width': 1.8, 'stroke-linecap': 'round' }],
    ['path', { d: 'M4.2 13.2 a3.6 3.6 0 0 1 2.4 -5.6 a4.2 4.2 0 0 1 7.6 -1 a3.6 3.6 0 0 1 4.6 3.6 a3.4 3.4 0 0 1 -1.6 6 a4 4 0 0 1 -6 1 a4 4 0 0 1 -5.4 -0.6 a3.2 3.2 0 0 1 -1.6 -3.4 Z', fill: '#fbf6ea', ...line }],
    ['path', { d: 'M8 10 q1.6 -1.6 3.2 0 M11.6 13.6 q1.6 -1.6 3.2 0', fill: 'none', stroke: '#c9bea6', 'stroke-width': 1, 'stroke-linecap': 'round' }],
    ['ellipse', { cx: 19.4, cy: 11.4, rx: 2.9, ry: 3.4, fill: '#40392f', ...line }],
    ['circle', { cx: 20.2, cy: 10.6, r: 0.7, fill: '#fbf6ea' }],
  ],
  grain: [
    ['path', { d: 'M12 22 V7', fill: 'none', stroke: '#9a6f1a', 'stroke-width': 1.5, 'stroke-linecap': 'round' }],
    ...[17, 13, 9].flatMap((y) => [
      ['ellipse', { cx: 8.6, cy: y, rx: 3.6, ry: 1.9, transform: `rotate(38 8.6 ${y})`, fill: '#f6cf4f', stroke: INK, 'stroke-width': 1 }],
      ['ellipse', { cx: 15.4, cy: y, rx: 3.6, ry: 1.9, transform: `rotate(-38 15.4 ${y})`, fill: '#e9b530', stroke: INK, 'stroke-width': 1 }],
    ]),
    ['ellipse', { cx: 12, cy: 4.6, rx: 1.9, ry: 3.2, fill: '#f6cf4f', stroke: INK, 'stroke-width': 1 }],
  ],
  ore: [
    ['path', { d: 'M2.6 19.6 L6 10.4 L12.4 5 L18.6 8.6 L21.4 19.6 Z', fill: '#8793a0', ...line }],
    ['path', { d: 'M6 10.4 L12.4 5 L11 13.4 Z', fill: '#c3ccd4' }],
    ['path', { d: 'M12.4 5 L18.6 8.6 L11 13.4 Z', fill: '#a7b2bc' }],
    ['path', { d: 'M2.6 19.6 L6 10.4 L11 13.4 L8.6 19.6 Z', fill: '#99a5b0' }],
    ['path', { d: 'M2.6 19.6 L6 10.4 L12.4 5 L18.6 8.6 L21.4 19.6 Z M6 10.4 L11 13.4 L18.6 8.6 M11 13.4 L8.6 19.6', fill: 'none', ...line }],
    ['path', { d: 'M15.4 15 l1 -1.8 l1 1.8 l-1 1.8 Z', fill: '#ffe07a', stroke: INK, 'stroke-width': 0.7 }],
  ],
  paper: [
    ['path', { d: 'M6 3 H15 L19 7 V21 H6 Z', fill: '#fbf4de', ...line }],
    ['path', { d: 'M15 3 V7 H19', fill: '#e6d8b0', ...line }],
    ['path', { d: 'M8.6 10.4 h7.6 M8.6 13.4 h7.6 M8.6 16.4 h5', fill: 'none', stroke: '#8a7450', 'stroke-width': 1.1, 'stroke-linecap': 'round' }],
  ],
  cloth: [
    ['path', { d: 'M4 6.6 H20 V16 q-2.7 3 -5.3 0 q-2.7 -3 -5.4 0 q-2.6 3 -5.3 0 Z', fill: '#9a62c4', ...line }],
    ['path', { d: 'M8 6.6 V15 M12 6.6 V16.4 M16 6.6 V15', fill: 'none', stroke: '#d3b2ee', 'stroke-width': 1.2 }],
    ['rect', { x: 3, y: 4.4, width: 18, height: 2.8, rx: 1.4, fill: '#b98452', ...line }],
  ],
  coin: [
    ['circle', { cx: 12, cy: 12, r: 8.6, fill: '#f2c230', ...line }],
    ['circle', { cx: 12, cy: 12, r: 6, fill: 'none', stroke: '#a97a10', 'stroke-width': 1 }],
    ['path', { d: 'M12 8 l1.2 2.6 l2.8 0.3 l-2.1 1.9 l0.6 2.8 l-2.5 -1.4 l-2.5 1.4 l0.6 -2.8 l-2.1 -1.9 l2.8 -0.3 Z', fill: '#fff0a8', stroke: '#a97a10', 'stroke-width': 0.7, 'stroke-linejoin': 'round' }],
  ],
  road: [
    ['rect', { x: 2.5, y: 9.2, width: 19, height: 5.6, rx: 1.6, transform: 'rotate(-28 12 12)', fill: '#b98452', ...line }],
    ['path', { d: 'M8.6 11.4 v3.6 M13.2 9 v3.6', transform: 'rotate(-28 12 12)', fill: 'none', stroke: '#7a5430', 'stroke-width': 1 }],
  ],
  house: [
    ['rect', { x: 5.6, y: 11, width: 12.8, height: 9.4, fill: '#efdfb6', ...line }],
    ['path', { d: 'M3.4 12 L12 3.6 L20.6 12 Z', fill: '#c2553a', ...line }],
    ['rect', { x: 10.4, y: 14.6, width: 3.2, height: 5.8, fill: '#6a4a2c', stroke: INK, 'stroke-width': 0.9 }],
  ],
  city: [
    ['rect', { x: 2.6, y: 13, width: 9.4, height: 7.6, fill: '#e3d7bd', ...line }],
    ['path', { d: 'M1.6 13.4 L7.3 8.4 L13 13.4 Z', fill: '#5b7fb6', ...line }],
    ['rect', { x: 12.4, y: 8, width: 8, height: 12.6, fill: '#efe4cb', ...line }],
    ['path', { d: 'M11.4 8.4 L16.4 3 L21.4 8.4 Z', fill: '#4b6da3', ...line }],
    ['rect', { x: 15.2, y: 11, width: 2.4, height: 3, fill: '#ffe9a0', stroke: INK, 'stroke-width': 0.8 }],
    ['rect', { x: 5.8, y: 16, width: 2.6, height: 4.6, fill: '#6a4a2c', stroke: INK, 'stroke-width': 0.8 }],
  ],
  card: [
    ['rect', { x: 5.6, y: 2.8, width: 12.8, height: 18.4, rx: 2, fill: '#f8f0da', ...line }],
    ['path', { d: 'M12 7.4 L15.4 12 L12 16.6 L8.6 12 Z', fill: '#7a5ea8', stroke: INK, 'stroke-width': 0.9, 'stroke-linejoin': 'round' }],
  ],
  dice: [
    ['rect', { x: 3.6, y: 3.6, width: 16.8, height: 16.8, rx: 3.6, fill: '#fdf7e6', ...line }],
    ...[[8, 8], [16, 8], [12, 12], [8, 16], [16, 16]].map(([cx, cy]) => ['circle', { cx, cy, r: 1.5, fill: INK }]),
  ],
  ship: [
    ['path', { d: 'M12 15 V3.6', fill: 'none', stroke: INK, 'stroke-width': 1.4, 'stroke-linecap': 'round' }],
    ['path', { d: 'M12.9 4.6 L19.4 13.4 H12.9 Z', fill: '#f6ecd2', ...line }],
    ['path', { d: 'M11.1 7 L5.6 13.4 H11.1 Z', fill: '#e2d3ac', ...line }],
    ['path', { d: 'M2.6 15 H21.4 L18.4 20.4 H5.6 Z', fill: '#8a5a33', ...line }],
  ],
  bank: [
    ['path', { d: 'M2.6 9.6 L12 3.4 L21.4 9.6 Z', fill: '#d9d0bd', ...line }],
    ...[4.6, 10.6, 16.6].map((x) => ['rect', { x, y: 10.6, width: 2.8, height: 7.4, fill: '#efe7d6', stroke: INK, 'stroke-width': 1 }]),
    ['rect', { x: 2.6, y: 18, width: 18.8, height: 2.8, rx: 0.6, fill: '#d9d0bd', ...line }],
  ],
  trade: [
    ['path', { d: 'M3 7.4 H14 V4.8 L20.4 9 L14 13.2 V10.6 H3 Z', fill: '#3f9358', ...line }],
    ['path', { d: 'M21 14.6 H10 V12 L3.6 16.2 L10 20.4 V17.8 H21 Z', fill: '#d9764f', ...line }],
  ],
  robber: [
    ['path', { d: 'M5.6 21 Q6.2 10.6 12 10.6 Q17.8 10.6 18.4 21 Z', fill: '#4a5058', ...line }],
    ['circle', { cx: 12, cy: 7, r: 3.6, fill: '#3a3f46', ...line }],
  ],
};

function build(name) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  for (const [tag, attrs] of DRAW[name] || []) {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    svg.append(el);
  }
  return svg;
}

// 글 속에 넣는 아이콘 (글자 크기를 따라간다)
export function icon(name) {
  const svg = build(name);
  svg.setAttribute('class', `ic ic-${name}`);
  return svg;
}

// 보드(SVG) 안에 넣는 아이콘
export function iconAt(name, x, y, size) {
  const svg = build(name);
  svg.setAttribute('x', String(x));
  svg.setAttribute('y', String(y));
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('pointer-events', 'none');
  return svg;
}

const EMOJI = {
  '🧱': 'brick', '🪵': 'lumber', '🐑': 'wool', '🌾': 'grain', '⛏': 'ore',
  '📃': 'paper', '🧵': 'cloth', '🪙': 'coin',
  '🛣': 'road', '🏠': 'house', '🏙': 'city', '🃏': 'card', '🎲': 'dice', '⛵': 'ship', '🏦': 'bank', '🤝': 'trade', '🥷': 'robber',
};
const PATTERN = new RegExp(`(${Object.keys(EMOJI).join('|')})\\uFE0F?`, 'gu');

// 글을 [글자, 아이콘, 글자…]로 나눈다. 아는 그림 문자만 바꾸고 나머지는 그대로 둔다.
export function rich(text) {
  const out = [];
  let last = 0;
  for (const m of text.matchAll(PATTERN)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(icon(EMOJI[m[1]]));
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

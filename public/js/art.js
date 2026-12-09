// 보드 그림: 지형 타일 풍경화와 말(마을·도시·도로).
// 외부 이미지 없이 SVG 도형만 쓴다. 지형 그림은 <defs>에 한 번만 만들고 <use>로 찍는다.
import { mulberry32 } from './game.js';

const SVGNS = 'http://www.w3.org/2000/svg';
function s(tag, attrs, ...kids) {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    el.setAttribute(k, String(v));
  }
  for (const kid of kids.flat()) if (kid) el.append(kid);
  return el;
}
const p = (d, fill, extra = {}) => s('path', { d, fill, ...extra });
const line = (d, stroke, width, extra = {}) => s('path', { d, fill: 'none', stroke, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...extra });
const n = (v) => Math.round(v * 10) / 10;

// 두 색을 섞는다 (#rrggbb, t=0이면 a, 1이면 b)
function mix(a, b, t) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return '#' + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('');
}

// 타일 바탕색: 가운데가 밝고 가장자리가 짙다 (인쇄된 타일 느낌)
export const TILE_BG = {
  lumber: ['#4f8a45', '#2c5a30'],
  wool: ['#b7da76', '#7fb24c'],
  grain: ['#f3d466', '#d09f2c'],
  brick: ['#cf7a54', '#96452b'],
  ore: ['#a3afb7', '#66757f'],
  desert: ['#eedca4', '#cdb06c'],
  sea: ['#46a3c6', '#1c6990'],
  gold: ['#d9b452', '#9a7421'],
};
export const tileFill = (terrain) => `url(#bg-${terrain})`;

// ---------- 그림 부품 ----------
function fir(g, x, y, k, light, dark) {
  g.append(
    s('ellipse', { cx: n(x + 3 * k), cy: n(y), rx: n(7 * k), ry: n(2.2 * k), fill: '#0d2412', opacity: 0.28 }),
    s('rect', { x: n(x - 1.2 * k), y: n(y - 5 * k), width: n(2.4 * k), height: n(5 * k), fill: '#5a3d25' }),
  );
  for (let i = 0; i < 3; i++) {
    const w = (8.5 - 2 * i) * k;
    const yb = y - 3.5 * k - i * 6 * k;
    const ya = yb - 10.5 * k;
    g.append(
      p(`M${n(x - w)} ${n(yb)} L${n(x)} ${n(ya)} L${n(x)} ${n(yb + 1.5 * k)} Z`, light),
      p(`M${n(x)} ${n(ya)} L${n(x + w)} ${n(yb)} L${n(x)} ${n(yb + 1.5 * k)} Z`, dark),
    );
  }
}

function leafy(g, x, y, k, light, dark) {
  g.append(
    s('ellipse', { cx: n(x + 2 * k), cy: n(y), rx: n(8 * k), ry: n(2.4 * k), fill: '#0d2412', opacity: 0.25 }),
    s('rect', { x: n(x - 1.3 * k), y: n(y - 8 * k), width: n(2.6 * k), height: n(8 * k), fill: '#6a4a2c' }),
    s('circle', { cx: n(x + 2.5 * k), cy: n(y - 12 * k), r: n(7.5 * k), fill: dark }),
    s('circle', { cx: n(x - 3 * k), cy: n(y - 11 * k), r: n(6.5 * k), fill: mix(light, dark, 0.5) }),
    s('circle', { cx: n(x - 1 * k), cy: n(y - 16 * k), r: n(6.5 * k), fill: light }),
    s('circle', { cx: n(x - 3 * k), cy: n(y - 18 * k), r: n(2.6 * k), fill: mix(light, '#ffffff', 0.25), opacity: 0.8 }),
  );
}

function sheep(g, x, y, k, face) {
  const f = face;
  g.append(s('ellipse', { cx: n(x), cy: n(y + 7.5 * k), rx: n(10 * k), ry: n(2.4 * k), fill: '#27461b', opacity: 0.3 }));
  [-5, -1.5, 3, 6].forEach((dx) => g.append(s('rect', { x: n(x + dx * k - 0.8 * k), y: n(y + 2 * k), width: n(1.6 * k), height: n(5.5 * k), fill: '#3a332c' })));
  [[-6, 1, 4.6], [0, 2, 5.2], [6, 1, 4.6]].forEach(([dx, dy, r]) => g.append(s('circle', { cx: n(x + dx * k), cy: n(y + dy * k), r: n(r * k), fill: '#cfc4ad' })));
  [[-6, -1.5, 4.6], [-2, -3.5, 4.8], [3, -3.5, 4.8], [6.5, -1.2, 4.4], [0, 0, 5]].forEach(([dx, dy, r]) => g.append(s('circle', { cx: n(x + dx * k), cy: n(y + dy * k), r: n(r * k), fill: '#faf5e8' })));
  g.append(
    s('ellipse', { cx: n(x + 10 * k * f), cy: n(y - 2 * k), rx: n(3.2 * k), ry: n(3.8 * k), fill: '#3e3832' }),
    p(`M${n(x + 8 * k * f)} ${n(y - 4.5 * k)} l${n(-3.5 * k * f)} ${n(-1 * k)} l${n(2 * k * f)} ${n(2.6 * k)} Z`, '#3e3832'),
    s('circle', { cx: n(x + 11 * k * f), cy: n(y - 2.8 * k), r: n(0.7 * k), fill: '#f6efe0' }),
  );
}

function peak(g, x, base, w, hgt, lightC, darkC, snow) {
  const top = base - hgt;
  const rx = x + w * 0.12; // 능선이 살짝 오른쪽으로 흐른다
  g.append(
    p(`M${n(x - w)} ${n(base)} L${n(x)} ${n(top)} L${n(rx)} ${n(base)} Z`, lightC),
    p(`M${n(x)} ${n(top)} L${n(x + w)} ${n(base)} L${n(rx)} ${n(base)} Z`, darkC),
    line(`M${n(x - w * 0.45)} ${n(base - hgt * 0.3)} l${n(w * 0.16)} ${n(hgt * 0.12)} M${n(x - w * 0.25)} ${n(base - hgt * 0.55)} l${n(w * 0.1)} ${n(hgt * 0.15)}`, darkC, 1, { opacity: 0.55 }),
    line(`M${n(x + w * 0.4)} ${n(base - hgt * 0.35)} l${n(-w * 0.12)} ${n(hgt * 0.16)}`, '#1f2a31', 1, { opacity: 0.35 }),
  );
  if (snow) {
    const sy = top + hgt * 0.36;
    const lw = w * 0.36;
    g.append(
      p(`M${n(x)} ${n(top)} L${n(x - lw)} ${n(sy)} l${n(lw * 0.3)} ${n(-hgt * 0.07)} l${n(lw * 0.22)} ${n(hgt * 0.1)} l${n(lw * 0.24)} ${n(-hgt * 0.08)} L${n(x + w * 0.045)} ${n(sy + hgt * 0.04)} Z`, snow[0]),
      p(`M${n(x)} ${n(top)} L${n(x + lw)} ${n(sy)} l${n(-lw * 0.3)} ${n(-hgt * 0.05)} l${n(-lw * 0.25)} ${n(hgt * 0.1)} L${n(x + w * 0.045)} ${n(sy + hgt * 0.04)} Z`, snow[1]),
    );
  }
}

function rock(g, x, y, r, lightC, darkC) {
  g.append(
    s('ellipse', { cx: n(x + r * 0.2), cy: n(y + r * 0.55), rx: n(r * 1.1), ry: n(r * 0.3), fill: '#000', opacity: 0.2 }),
    p(`M${n(x - r)} ${n(y + r * 0.5)} L${n(x - r * 0.6)} ${n(y - r * 0.5)} L${n(x + r * 0.1)} ${n(y - r * 0.8)} L${n(x + r * 0.2)} ${n(y + r * 0.5)} Z`, lightC),
    p(`M${n(x + r * 0.1)} ${n(y - r * 0.8)} L${n(x + r * 0.9)} ${n(y - r * 0.2)} L${n(x + r)} ${n(y + r * 0.5)} L${n(x + r * 0.2)} ${n(y + r * 0.5)} Z`, darkC),
  );
}

function tuft(g, x, y, color, k = 1) {
  g.append(line(`M${n(x)} ${n(y)} l${n(-2.2 * k)} ${n(-4 * k)} M${n(x)} ${n(y)} l${n(0.3 * k)} ${n(-5 * k)} M${n(x)} ${n(y)} l${n(2.4 * k)} ${n(-3.6 * k)}`, color, 0.9));
}

function wheatEar(g, x, base, k, lean) {
  const top = base - 30 * k;
  g.append(line(`M${n(x)} ${n(base)} Q${n(x + lean * 0.4)} ${n(base - 15 * k)} ${n(x + lean)} ${n(top)}`, '#a67a1c', 1.1));
  for (let i = 0; i < 5; i++) {
    const t = 0.45 + i * 0.12;
    const yy = base - 30 * k * t;
    const xx = x + lean * t * t;
    g.append(
      s('ellipse', { cx: n(xx - 2.1 * k), cy: n(yy), rx: n(2.6 * k), ry: n(1.25 * k), transform: `rotate(40 ${n(xx - 2.1 * k)} ${n(yy)})`, fill: '#ffe894' }),
      s('ellipse', { cx: n(xx + 2.1 * k), cy: n(yy + 0.8 * k), rx: n(2.6 * k), ry: n(1.25 * k), transform: `rotate(-40 ${n(xx + 2.1 * k)} ${n(yy + 0.8 * k)})`, fill: '#e3ae35' }),
    );
  }
  g.append(s('ellipse', { cx: n(x + lean), cy: n(top - 1.5 * k), rx: n(1.3 * k), ry: n(2.6 * k), fill: '#f6d568' }));
}

// ---------- 지형별 풍경 ----------
const ART = {
  lumber(g, r) {
    // 숲 바닥의 빛 얼룩
    g.append(
      s('ellipse', { cx: -18, cy: 30, rx: 30, ry: 12, fill: '#6aa552', opacity: 0.35 }),
      s('ellipse', { cx: 26, cy: -6, rx: 24, ry: 9, fill: '#6aa552', opacity: 0.22 }),
    );
    const trees = [];
    for (let row = 0; row < 10; row++) {
      const y = -44 + row * 10.5;
      for (let col = 0; col < 8; col++) {
        const x = -56 + col * 16 + (row % 2 ? 8 : 0) + (r() - 0.5) * 7;
        trees.push([x, y + (r() - 0.5) * 5, r()]);
      }
    }
    trees.sort((a, b) => a[1] - b[1]);
    for (const [x, y, v] of trees) {
      const depth = (y + 46) / 100; // 0 = 멀리, 1 = 가까이
      const k = 0.62 + depth * 0.5 + v * 0.12;
      const light = mix(mix('#5f8f72', '#5aa84c', depth), '#8cc66a', v * 0.25);
      const dark = mix('#345f4c', '#24602f', depth);
      if (v > 0.86 && depth > 0.25) leafy(g, x, y, k * 0.8, mix('#7bbf58', '#a5d36c', v - 0.5), '#3d7d38');
      else fir(g, x, y, k, light, dark);
    }
  },

  wool(g, r) {
    g.append(
      // 먼 언덕과 나무 울타리
      p('M-60 -30 Q-30 -46 0 -34 T60 -38 V-70 H-60 Z', '#9fcf6a'),
      p('M-60 -22 Q-34 -40 -6 -26 T60 -30 V-10 H-60 Z', '#a9d56e'),
    );
    for (let i = 0; i < 9; i++) leafy(g, -52 + i * 13 + (r() - 0.5) * 5, -30 - Math.sin(i * 0.9) * 4, 0.42 + r() * 0.12, '#6fae4f', '#3f7b3a');
    g.append(
      p('M-60 -6 Q-28 -24 4 -8 T60 -14 V70 H-60 Z', '#b9dd7a'),
      p('M-60 18 Q-22 0 12 16 T60 8 V70 H-60 Z', '#a6d268'),
      p('M-60 42 Q-26 26 8 40 T60 34 V70 H-60 Z', '#93c458'),
      line('M-58 -5 Q-28 -22 4 -7 T58 -13', '#d6ee9c', 1.2, { opacity: 0.8 }),
      line('M-58 19 Q-22 2 12 17 T58 9', '#c9e68b', 1.2, { opacity: 0.8 }),
    );
    // 울타리
    const fenceY = (x) => -13 + Math.sin((x + 20) / 26) * 4;
    for (let x = -50; x <= 50; x += 12.5) {
      const y = fenceY(x);
      g.append(
        s('rect', { x: n(x - 1.1), y: n(y - 8), width: 2.2, height: 10, fill: '#8a6338' }),
        s('rect', { x: n(x - 1.1), y: n(y - 8), width: 0.9, height: 10, fill: '#b58a55' }),
      );
    }
    let rail1 = '';
    let rail2 = '';
    for (let x = -52; x <= 52; x += 6.5) {
      rail1 += `${rail1 ? 'L' : 'M'}${x} ${n(fenceY(x) - 5.5)} `;
      rail2 += `${rail2 ? 'L' : 'M'}${x} ${n(fenceY(x) - 1.8)} `;
    }
    g.append(line(rail1, '#a67c48', 1.5), line(rail2, '#a67c48', 1.5));
    // 풀과 들꽃
    for (let i = 0; i < 34; i++) {
      const x = -54 + r() * 108;
      const y = 2 + r() * 54;
      tuft(g, x, y, r() > 0.5 ? '#5f9a3c' : '#78b04a', 0.7 + r() * 0.5);
    }
    for (let i = 0; i < 22; i++) {
      const x = -52 + r() * 104;
      const y = 4 + r() * 52;
      g.append(s('circle', { cx: n(x), cy: n(y), r: 0.9, fill: r() > 0.5 ? '#fff6d8' : '#ffd75e' }));
    }
    sheep(g, -30, 8, 0.95, 1);
    sheep(g, 31, 2, 0.85, -1);
    sheep(g, -14, 40, 1.1, -1);
    sheep(g, 27, 36, 1.0, 1);
    sheep(g, -40, -22, 0.55, 1);
    sheep(g, 14, -26, 0.5, -1);
  },

  grain(g, r) {
    // 밭 이랑: 색이 다른 띠가 멀리서 가까이로 넓어진다
    const bands = ['#f1d568', '#e2b443', '#f5dc74', '#dba93a', '#efcd5c', '#d9a534', '#f3d76a'];
    bands.forEach((c, i) => {
      const y0 = -66 + i * i * 2.6 + i * 6;
      g.append(p(`M-60 ${n(y0)} Q-20 ${n(y0 - 9)} 14 ${n(y0 + 1)} T60 ${n(y0 - 5)} V70 H-60 Z`, c));
      g.append(line(`M-60 ${n(y0)} Q-20 ${n(y0 - 9)} 14 ${n(y0 + 1)} T60 ${n(y0 - 5)}`, '#b98a25', 0.8, { opacity: 0.55 }));
    });
    // 이삭 결
    for (let i = 0; i < 230; i++) {
      const x = -56 + r() * 112;
      const y = -52 + r() * 108;
      const k = 0.5 + (y + 52) / 108;
      g.append(line(`M${n(x)} ${n(y)} l${n((r() - 0.5) * 1.6)} ${n(-3.2 * k)}`, r() > 0.45 ? '#fff0a4' : '#b8851f', 0.7, { opacity: 0.75 }));
    }
    // 헛간
    g.append(
      s('ellipse', { cx: 31, cy: -25, rx: 15, ry: 3, fill: '#6b4a12', opacity: 0.3 }),
      s('rect', { x: 21, y: -38, width: 12, height: 13, fill: '#b5533a' }),
      s('rect', { x: 33, y: -38, width: 8, height: 13, fill: '#8c3a28' }),
      p('M19.5 -38 L27 -46 L34.5 -38 Z', '#6d4630'),
      p('M27 -46 L35 -46 L42.5 -38 L34.5 -38 Z', '#8a5b3d'),
      s('rect', { x: 24.5, y: -32, width: 5, height: 7, fill: '#5a2a1c' }),
      line('M24.5 -32 l5 7 M29.5 -32 l-5 7', '#e7c9a0', 0.6),
    );
    // 건초 더미
    [[-34, -20, 0.8], [-8, 2, 1]].forEach(([x, y, k]) => {
      g.append(
        s('ellipse', { cx: n(x + 2 * k), cy: n(y + 0.5), rx: n(10 * k), ry: n(2.5 * k), fill: '#6b4a12', opacity: 0.3 }),
        p(`M${n(x - 8 * k)} ${n(y)} Q${n(x - 8 * k)} ${n(y - 13 * k)} ${n(x)} ${n(y - 14 * k)} Q${n(x + 8 * k)} ${n(y - 13 * k)} ${n(x + 8 * k)} ${n(y)} Z`, '#e8bd4a'),
        p(`M${n(x)} ${n(y - 14 * k)} Q${n(x + 8 * k)} ${n(y - 13 * k)} ${n(x + 8 * k)} ${n(y)} H${n(x + 1 * k)} Z`, '#c4912a'),
        line(`M${n(x - 4 * k)} ${n(y - 1)} q${n(-0.5 * k)} ${n(-7 * k)} ${n(2 * k)} ${n(-11 * k)} M${n(x + 3 * k)} ${n(y - 1)} q${n(1 * k)} ${n(-7 * k)} ${n(-1 * k)} ${n(-11 * k)}`, '#9a6f1a', 0.7, { opacity: 0.7 }),
      );
    });
    // 앞쪽 밀 이삭
    [[-44, 56, 1.0, -3], [-34, 60, 1.2, 2], [-22, 58, 1.05, -2], [-9, 62, 1.25, 3], [5, 60, 1.15, -3], [18, 62, 1.25, 2], [31, 58, 1.1, -2], [42, 55, 0.95, 3]].forEach(([x, b, k, l]) => wheatEar(g, x, b, k, l));
  },

  brick(g, r) {
    // 붉은 흙 언덕: 밝은 면과 그늘진 면
    const mound = (x, base, w, hgt, lightC, darkC) => {
      g.append(
        p(`M${n(x - w)} ${n(base)} Q${n(x - w * 0.5)} ${n(base - hgt * 1.25)} ${n(x)} ${n(base - hgt)} Q${n(x + w * 0.6)} ${n(base - hgt * 0.85)} ${n(x + w)} ${n(base)} Z`, lightC),
        p(`M${n(x)} ${n(base - hgt)} Q${n(x + w * 0.6)} ${n(base - hgt * 0.85)} ${n(x + w)} ${n(base)} H${n(x + w * 0.15)} Q${n(x + w * 0.3)} ${n(base - hgt * 0.5)} ${n(x)} ${n(base - hgt)} Z`, darkC),
      );
      for (let i = 1; i <= 3; i++) {
        const yy = base - (hgt * i) / 4.2;
        const ww = w * (1 - i / 5.2);
        g.append(line(`M${n(x - ww)} ${n(yy)} Q${n(x - ww * 0.3)} ${n(yy - 3)} ${n(x + ww * 0.1)} ${n(yy)}`, '#8a3d25', 0.8, { opacity: 0.5 }));
      }
    };
    mound(-30, -24, 30, 22, '#d58a63', '#a55537');
    mound(22, -26, 34, 26, '#cd7f59', '#9a4c30');
    mound(-6, -4, 40, 24, '#dc9069', '#a95a3a');
    g.append(p('M-60 -4 Q-20 -14 20 -4 T60 -8 V70 H-60 Z', '#bd6746'));
    // 계단식 채토장
    [['#e1a07a', '#b56845', -52, 2, 46, 9], ['#d58f69', '#a55a3a', -48, 11, 40, 9], ['#c98060', '#964e32', -44, 20, 34, 9]].forEach(([top, face, x, y, w, hh]) => {
      g.append(
        p(`M${x} ${y} h${w} l4 3 h${-w - 4} Z`, top),
        p(`M${x - 0} ${y + 3} h${w + 4} v${hh - 3} h${-w - 4} Z`, face),
        line(`M${x + 6} ${y + 5.5} h${w - 8} M${x + 2} ${y + 8} h${w - 4}`, '#7c3721', 0.6, { opacity: 0.5 }),
      );
    });
    g.append(p('M-40 29 h28 v6 h-28 Z', '#7a3a25'), s('ellipse', { cx: -26, cy: 31, rx: 12, ry: 2.2, fill: '#5e2a1a' }));
    // 가마와 연기
    g.append(
      s('ellipse', { cx: 30, cy: 8, rx: 14, ry: 3, fill: '#4a1f12', opacity: 0.3 }),
      p('M18 8 Q18 -9 29 -10 Q40 -9 40 8 Z', '#b9694a'),
      p('M29 -10 Q40 -9 40 8 H31 Q34 -2 29 -10 Z', '#8d4830'),
      p('M24 8 Q24 0 28 0 Q32 0 32 8 Z', '#2d1710'),
      p('M25.5 8 Q26 3.5 28 3.5 Q30 3.5 30.5 8 Z', '#f09a3e'),
      s('rect', { x: 26.5, y: -15, width: 5, height: 6, fill: '#7d4029' }),
      s('circle', { cx: 29, cy: -19, r: 3, fill: '#f3e7d8', opacity: 0.75 }),
      s('circle', { cx: 32, cy: -25, r: 4, fill: '#f3e7d8', opacity: 0.55 }),
      s('circle', { cx: 30, cy: -33, r: 5, fill: '#f3e7d8', opacity: 0.35 }),
    );
    // 벽돌 더미
    const stack = (x, y, cols, rows) => {
      g.append(s('ellipse', { cx: n(x + cols * 4.5), cy: n(y + 1), rx: n(cols * 5.4), ry: 2.4, fill: '#3d190e', opacity: 0.35 }));
      for (let row = 0; row < rows; row++) {
        const cnt = cols - row;
        for (let c = 0; c < cnt; c++) {
          const bx = x + row * 4.5 + c * 9;
          const by = y - (row + 1) * 5;
          g.append(
            s('rect', { x: n(bx), y: n(by), width: 8.4, height: 4.6, rx: 0.6, fill: (row + c) % 2 ? '#d9764f' : '#c8623f' }),
            s('rect', { x: n(bx), y: n(by), width: 8.4, height: 1.3, rx: 0.6, fill: '#f0a47e' }),
            s('rect', { x: n(bx), y: n(by + 3.6), width: 8.4, height: 1, fill: '#8c3c24' }),
          );
        }
      }
    };
    stack(-8, 50, 4, 3);
    stack(-46, 54, 3, 2);
    stack(30, 44, 2, 2);
    for (let i = 0; i < 26; i++) {
      const x = -54 + r() * 108;
      const y = 10 + r() * 48;
      g.append(s('ellipse', { cx: n(x), cy: n(y), rx: n(1 + r() * 1.6), ry: 0.8, fill: r() > 0.5 ? '#e39a76' : '#8f432a', opacity: 0.7 }));
    }
    tuft(g, 46, 30, '#6d8a3a'); tuft(g, 12, 26, '#6d8a3a'); tuft(g, -54, 44, '#6d8a3a');
  },

  ore(g, r) {
    // 먼 산줄기
    peak(g, -40, -8, 24, 36, '#b9c4cb', '#97a5ae');
    peak(g, 44, -6, 26, 40, '#b4c0c7', '#93a1aa');
    peak(g, 4, -10, 22, 30, '#bcc7ce', '#9aa8b1');
    // 주봉
    peak(g, -22, 24, 36, 64, '#a9b5bd', '#6c7b86', ['#fbfdfe', '#cfdbe3']);
    peak(g, 24, 26, 38, 74, '#a3b0b8', '#63727d', ['#ffffff', '#c9d6df']);
    peak(g, 0, 34, 30, 44, '#98a6af', '#596872', ['#f6fafc', '#c4d1da']);
    // 산기슭
    g.append(
      p('M-60 26 Q-30 14 0 28 T60 22 V70 H-60 Z', '#6f7d86'),
      p('M-60 40 Q-24 28 10 42 T60 36 V70 H-60 Z', '#5d6b74'),
      line('M-58 27 Q-30 15 0 29 T58 23', '#93a1aa', 1, { opacity: 0.7 }),
    );
    // 갱도
    g.append(
      p('M-9 52 Q-9 37 0 37 Q9 37 9 52 Z', '#1b2227'),
      line('M-9.5 52 V40 M9.5 52 V40 M-11 40 H11', '#9a7240', 2.2),
      line('M-9.5 52 V40 M-11 40 H11', '#c59a5c', 0.8),
      line('M-5 56 L-3 52 M5 56 L3 52 M-6 54.5 H6', '#3b3f42', 1),
    );
    [[-40, 46, 6], [-27, 54, 4.5], [38, 44, 6.5], [26, 54, 4], [45, 55, 3.5], [-48, 56, 3.5], [16, 47, 3]].forEach(([x, y, rr]) => rock(g, x, y, rr, '#b7c2c9', '#4f5d66'));
    fir(g, -50, 40, 0.7, '#56875f', '#2f5a43');
    fir(g, 50, 38, 0.65, '#56875f', '#2f5a43');
    fir(g, -18, 46, 0.6, '#56875f', '#2f5a43');
    for (let i = 0; i < 14; i++) g.append(s('circle', { cx: n(-52 + r() * 104), cy: n(34 + r() * 26), r: n(0.6 + r()), fill: r() > 0.5 ? '#aeb9c0' : '#44525b', opacity: 0.8 }));
  },

  desert(g, r) {
    const dune = (y, a, lightC, darkC, shift) => {
      g.append(
        p(`M-62 ${y} Q${-32 + shift} ${y - a} ${shift} ${y - a * 0.2} T62 ${y - a * 0.5} V70 H-62 Z`, lightC),
        p(`M${shift} ${n(y - a * 0.2)} Q${shift + 18} ${n(y + a * 0.3)} ${shift + 44} ${n(y - a * 0.1)} Q${shift + 26} ${n(y + a * 0.9)} ${shift - 6} ${n(y + a * 0.5)} Z`, darkC, { opacity: 0.55 }),
      );
    };
    dune(-34, 16, '#f3e3ad', '#c9a964', -10);
    dune(-12, 18, '#ecd89c', '#c29f58', 14);
    dune(12, 16, '#f2e0a6', '#c7a55e', -18);
    dune(36, 14, '#e6cf90', '#b99550', 8);
    // 모래 물결
    for (let i = 0; i < 16; i++) {
      const x = -50 + r() * 92;
      const y = -40 + r() * 92;
      g.append(line(`M${n(x)} ${n(y)} q4 -2.4 8 0 t8 0`, '#b8985a', 0.7, { opacity: 0.55 }));
    }
    const cactus = (x, y, k) => {
      g.append(
        s('ellipse', { cx: n(x + 4 * k), cy: n(y), rx: n(8 * k), ry: n(2 * k), fill: '#6f5522', opacity: 0.35 }),
        line(`M${n(x)} ${n(y)} V${n(y - 20 * k)}`, '#3f7a44', 5 * k),
        line(`M${n(x - 0.9 * k)} ${n(y)} V${n(y - 20 * k)}`, '#62a35b', 1.8 * k),
        line(`M${n(x)} ${n(y - 7 * k)} h${n(-6 * k)} v${n(-6 * k)}`, '#3f7a44', 3.4 * k),
        line(`M${n(x)} ${n(y - 11 * k)} h${n(6 * k)} v${n(-7 * k)}`, '#356b3c', 3.4 * k),
        line(`M${n(x - 6.6 * k)} ${n(y - 8 * k)} v${n(-5 * k)}`, '#62a35b', 1.1 * k),
        s('circle', { cx: n(x), cy: n(y - 21.5 * k), r: n(1.3 * k), fill: '#f08a9a' }),
      );
    };
    cactus(-30, 4, 1);
    cactus(30, 36, 1.15);
    cactus(34, -18, 0.6);
    rock(g, -14, 40, 5, '#d9c08a', '#9c8048');
    rock(g, -40, 34, 3.5, '#d9c08a', '#9c8048');
    rock(g, 12, -30, 3.5, '#d9c08a', '#9c8048');
    // 마른 덤불
    [[4, 46], [-46, -14], [44, 8]].forEach(([x, y]) => tuft(g, x, y, '#8c7a3c', 1.2));
  },

  gold(g, r) {
    peak(g, -36, -4, 24, 34, '#c8a85c', '#9c7c36');
    peak(g, 40, -2, 24, 36, '#c4a358', '#977732');
    peak(g, -18, 24, 34, 58, '#b88f3e', '#7d5c1c', ['#ffe680', '#e0b23a']);
    peak(g, 24, 26, 36, 66, '#b38a3a', '#765619', ['#fff09a', '#dcae36']);
    g.append(
      p('M-60 26 Q-28 14 2 28 T60 22 V70 H-60 Z', '#8a6a26'),
      p('M-60 42 Q-24 30 10 44 T60 38 V70 H-60 Z', '#77591d'),
      // 금빛 냇물
      p('M-4 26 Q8 34 -4 42 Q-18 52 -6 70 H12 Q2 54 12 44 Q22 34 6 26 Z', '#ffd84f'),
      line('M0 30 Q8 36 0 43 Q-8 52 0 62', '#fff6bf', 1.2, { opacity: 0.9 }),
    );
    for (let i = 0; i < 16; i++) {
      const x = -50 + r() * 100;
      const y = 32 + r() * 26;
      const rr = 1.4 + r() * 2.2;
      g.append(
        s('circle', { cx: n(x), cy: n(y), r: n(rr), fill: '#f2bd2c' }),
        s('circle', { cx: n(x - rr * 0.3), cy: n(y - rr * 0.3), r: n(rr * 0.45), fill: '#fff3a6' }),
      );
    }
    [[-40, 8], [38, 2], [-8, -18], [46, 40], [-30, 46], [20, -30]].forEach(([x, y]) => g.append(line(`M${x} ${y - 3.5} v7 M${x - 3.5} ${y} h7`, '#fff8cf', 1.2)));
  },

  sea(g, r) {
    // 물빛 얼룩
    for (let i = 0; i < 5; i++) g.append(s('ellipse', { cx: n(-34 + r() * 68), cy: n(-40 + r() * 80), rx: n(14 + r() * 12), ry: n(5 + r() * 4), fill: i % 2 ? '#7fd0e6' : '#0f4f73', opacity: 0.16 }));
    // 물결: 어두운 골 위에 밝은 마루
    for (let row = 0; row < 9; row++) {
      for (let col = 0; col < 4; col++) {
        if (r() < 0.18) continue;
        const x = -56 + col * 29 + (row % 2 ? 14 : 0) + (r() - 0.5) * 8;
        const y = -50 + row * 12.5 + (r() - 0.5) * 4;
        const w = 4 + r() * 2.5;
        const d = `M${n(x)} ${n(y)} q${n(w / 2)} ${n(-w * 0.75)} ${n(w)} 0 t${n(w)} 0 t${n(w)} 0`;
        g.append(
          line(`M${n(x)} ${n(y + 1.6)} q${n(w / 2)} ${n(-w * 0.75)} ${n(w)} 0 t${n(w)} 0 t${n(w)} 0`, '#0f5174', 1.3, { opacity: 0.45 }),
          line(d, r() > 0.6 ? '#e6f8fb' : '#a9e0ee', 1.1, { opacity: 0.55 + r() * 0.35 }),
        );
      }
    }
    for (let i = 0; i < 10; i++) g.append(s('circle', { cx: n(-48 + r() * 96), cy: n(-48 + r() * 96), r: 0.8, fill: '#f2fcff', opacity: 0.7 }));
  },
};

// <defs>에 넣을 것: 타일 바탕 그라데이션과 지형 그림
export function artDefs() {
  const out = [];
  for (const [terrain, [inner, outer]] of Object.entries(TILE_BG)) {
    out.push(s('radialGradient', { id: `bg-${terrain}`, cx: '50%', cy: '45%', r: '62%' },
      s('stop', { offset: '0%', 'stop-color': inner }),
      s('stop', { offset: '100%', 'stop-color': outer }),
    ));
  }
  let seed = 11;
  for (const [terrain, draw] of Object.entries(ART)) {
    const g = s('g', { id: `art-${terrain}` });
    draw(g, mulberry32(seed++ * 7919));
    out.push(g);
  }
  return out;
}

// ---------- 말 ----------
const INK = '#2a1f16';

export function drawRoad(svg, x1, y1, x2, y2, pal) {
  const len = Math.hypot(x2 - x1, y2 - y1) || 1;
  const ux = (x2 - x1) / len;
  const uy = (y2 - y1) / len;
  const angle = (Math.atan2(uy, ux) * 180) / Math.PI;
  const flip = angle > 90 || angle <= -90; // 밝은 면이 늘 위를 향하게
  const g = s('g', { transform: `translate(${n((x1 + x2) / 2)},${n((y1 + y2) / 2)}) rotate(${n(flip ? angle + 180 : angle)})`, class: 'road-piece', 'pointer-events': 'none' });
  const hw = len / 2;
  g.append(
    s('rect', { x: n(-hw + 1), y: -2.4, width: n(len), height: 9, rx: 2.5, fill: '#000', opacity: 0.3 }),
    s('rect', { x: n(-hw), y: -4.6, width: n(len), height: 9.2, rx: 2.4, fill: pal.dark, stroke: INK, 'stroke-width': 1.3 }),
    s('rect', { x: n(-hw + 0.9), y: -3.8, width: n(len - 1.8), height: 5.6, rx: 1.6, fill: pal.fill }),
    s('rect', { x: n(-hw + 2), y: -3.3, width: n(len - 4), height: 1.3, rx: 0.6, fill: pal.light, opacity: 0.85 }),
  );
  // 나무결과 널 이음매
  [-0.33, 0, 0.33].forEach((t) => g.append(line(`M${n(len * t)} -3.6 V1.6`, pal.dark, 0.9, { opacity: 0.7 })));
  g.append(line(`M${n(-hw + 4)} -0.6 H${n(-hw + len * 0.3)} M${n(len * 0.08)} 0.5 H${n(hw - 5)}`, pal.dark, 0.5, { opacity: 0.45 }));
  svg.append(g);
}

export function drawSettlement(g, pal) {
  const roofL = mix(pal.dark, pal.fill, 0.45);
  g.append(
    s('ellipse', { cx: 1.5, cy: 12.5, rx: 15, ry: 3.6, fill: '#000', opacity: 0.32 }),
    // 굴뚝
    s('rect', { x: 5, y: -16, width: 4.4, height: 9, fill: '#9a6a52', stroke: INK, 'stroke-width': 1 }),
    s('rect', { x: 4.3, y: -17.2, width: 5.8, height: 2, fill: '#6f4a39', stroke: INK, 'stroke-width': 0.8 }),
    // 벽과 돌 기단
    s('rect', { x: -10.5, y: -4, width: 21, height: 16, fill: pal.fill, stroke: INK, 'stroke-width': 1.3 }),
    s('rect', { x: 3, y: -4, width: 7.5, height: 16, fill: pal.dark, opacity: 0.28 }),
    s('rect', { x: -10.5, y: 9, width: 21, height: 3, fill: '#8f887c', stroke: INK, 'stroke-width': 1 }),
    line('M-5 9 v3 M1 9 v3 M6 9 v3', INK, 0.6, { opacity: 0.6 }),
    // 지붕
    p('M-14 -3 L0 -18 L14 -3 Z', pal.dark, { stroke: INK, 'stroke-width': 1.3, 'stroke-linejoin': 'round' }),
    p('M-12 -4 L0 -16.6 L0 -4 Z', roofL),
    line('M-8.6 -7 H8.6 M-5.4 -10.5 H5.4 M-2.4 -13.8 H2.4', INK, 0.6, { opacity: 0.45 }),
    // 문
    p('M-6.5 12 V4.5 Q-6.5 1.5 -3.5 1.5 Q-0.5 1.5 -0.5 4.5 V12 Z', '#5a3a24', { stroke: INK, 'stroke-width': 1 }),
    s('circle', { cx: -2, cy: 7.4, r: 0.6, fill: '#f1cf6b' }),
    // 창문
    s('rect', { x: 3, y: 0.5, width: 5.2, height: 5.2, fill: '#ffe9a0', stroke: INK, 'stroke-width': 0.9 }),
    line('M5.6 0.5 v5.2 M3 3.1 h5.2', INK, 0.6),
  );
}

export function drawCity(g, pal) {
  const roofL = mix(pal.dark, pal.fill, 0.45);
  const win = (x, y, w = 3, hh = 4.4) => s('rect', { x, y, width: w, height: hh, rx: w / 2, fill: '#ffe9a0', stroke: INK, 'stroke-width': 0.8 });
  g.append(
    s('ellipse', { cx: 2, cy: 13, rx: 23, ry: 4.4, fill: '#000', opacity: 0.32 }),
    // 왼쪽 회당
    s('rect', { x: -19, y: -5, width: 19, height: 17, fill: pal.fill, stroke: INK, 'stroke-width': 1.3 }),
    p('M-21.5 -4.5 L-9.5 -16 L2.5 -4.5 Z', pal.dark, { stroke: INK, 'stroke-width': 1.3, 'stroke-linejoin': 'round' }),
    p('M-19.6 -5.4 L-9.5 -14.8 L-9.5 -5.4 Z', roofL),
    line('M-16 -8 H-3 M-13 -11 H-6', INK, 0.6, { opacity: 0.45 }),
    // 오른쪽 별채
    s('rect', { x: 9, y: 0, width: 11.5, height: 12, fill: pal.fill, stroke: INK, 'stroke-width': 1.3 }),
    s('rect', { x: 15.5, y: 0, width: 5, height: 12, fill: pal.dark, opacity: 0.28 }),
    p('M7.5 0.5 L14.7 -7 L22 0.5 Z', pal.dark, { stroke: INK, 'stroke-width': 1.3, 'stroke-linejoin': 'round' }),
    p('M9.3 -0.3 L14.7 -5.9 L14.7 -0.3 Z', roofL),
    // 가운데 탑
    s('rect', { x: -3.5, y: -19, width: 13, height: 31, fill: pal.fill, stroke: INK, 'stroke-width': 1.3 }),
    s('rect', { x: 4.5, y: -19, width: 5, height: 31, fill: pal.dark, opacity: 0.28 }),
    p('M-5 -19 h16 v-3.4 h-3 v2 h-3.5 v-2 h-3 v2 h-3.5 v-2 h-3 Z', pal.light, { stroke: INK, 'stroke-width': 1, 'stroke-linejoin': 'round' }),
    p('M-4 -22 L3 -33 L10 -22 Z', pal.dark, { stroke: INK, 'stroke-width': 1.3, 'stroke-linejoin': 'round' }),
    p('M-2.4 -22.8 L3 -31.4 L3 -22.8 Z', roofL),
    line('M3 -33 V-39', INK, 1),
    p('M3.4 -39 L9.5 -37 L3.4 -35 Z', pal.light, { stroke: INK, 'stroke-width': 0.8, 'stroke-linejoin': 'round' }),
    // 돌 기단
    s('rect', { x: -19, y: 9, width: 39.5, height: 3, fill: '#8f887c', stroke: INK, 'stroke-width': 1 }),
    line('M-13 9 v3 M-7 9 v3 M-1 9 v3 M5 9 v3 M11 9 v3 M16 9 v3', INK, 0.6, { opacity: 0.6 }),
    // 문과 창
    p('M0 12 V5 Q0 2 3 2 Q6 2 6 5 V12 Z', '#5a3a24', { stroke: INK, 'stroke-width': 1 }),
    win(1.5, -14), win(1.5, -6),
    win(-15.5, 0), win(-10, 0),
    s('rect', { x: 12, y: 4, width: 4, height: 4, fill: '#ffe9a0', stroke: INK, 'stroke-width': 0.8 }),
  );
}

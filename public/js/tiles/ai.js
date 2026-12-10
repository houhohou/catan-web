// 숫자 타일 게임 AI. tilesAiStep(game)을 부르면 지금 차례인 AI가 한 턴을 둔다.
//   쉬움: 손에서 새 묶음을 내고, 판의 묶음 끝에 타일을 붙인다.
//   보통: 거기에 더해 긴 이음을 갈라 끼워 넣고, 판에서 남는 타일을 빌려 새 묶음을 만든다.
import { checkSet, isJoker, colorOf, numOf, FIRST_MELD } from './engine.js';

// 손 타일로 만들 수 있는 묶음을 점수 높은 것부터 고른다. 쓴 타일은 rack에서 뺀다.
function takeSets(rack, useJokers) {
  const sets = [];
  for (;;) {
    const plain = rack.filter((id) => !isJoker(id));
    const candidates = [];
    // 모둠: 같은 숫자, 색마다 하나씩
    const byNum = new Map();
    for (const id of plain) {
      const slot = byNum.get(numOf(id)) || new Map();
      if (!slot.has(colorOf(id))) slot.set(colorOf(id), id);
      byNum.set(numOf(id), slot);
    }
    for (const slot of byNum.values()) if (slot.size >= 3) candidates.push([...slot.values()]);
    // 이음: 같은 색에서 이어지는 숫자
    for (let c = 0; c < 4; c++) {
      const byN = new Map();
      for (const id of plain) if (colorOf(id) === c && !byN.has(numOf(id))) byN.set(numOf(id), id);
      let run = [];
      for (let n = 1; n <= 14; n++) {
        if (byN.has(n)) run.push(byN.get(n));
        else {
          if (run.length >= 3) candidates.push(run);
          run = [];
        }
      }
    }
    if (!candidates.length) break;
    const best = candidates.reduce((a, b) => (checkSet(b).points > checkSet(a).points ? b : a));
    sets.push(best);
    for (const id of best) rack.splice(rack.indexOf(id), 1);
  }
  // 조커: 타일 2개에 조커 1개를 붙여 묶음을 만든다
  while (useJokers && rack.some(isJoker)) {
    const joker = rack.find(isJoker);
    const plain = rack.filter((id) => !isJoker(id));
    let best = null;
    for (let i = 0; i < plain.length; i++) {
      for (let j = i + 1; j < plain.length; j++) {
        const c = checkSet([plain[i], plain[j], joker]);
        if (c.ok && (!best || c.points > best.points)) best = { ids: [plain[i], plain[j], joker], points: c.points };
      }
    }
    if (!best) break;
    sets.push(best.ids);
    for (const id of best.ids) rack.splice(rack.indexOf(id), 1);
  }
  return sets;
}

// 손 타일을 판의 묶음에 붙인다 (이음의 양 끝, 3개짜리 모둠의 네 번째)
function extend(table, rack) {
  let moved = false;
  for (let again = true; again;) {
    again = false;
    for (const id of rack.filter((x) => !isJoker(x))) {
      const at = table.findIndex((set) => checkSet([...set, id]).ok);
      if (at < 0) continue;
      table[at] = [...table[at], id];
      rack.splice(rack.indexOf(id), 1);
      moved = again = true;
    }
  }
  return moved;
}

// 긴 이음 가운데에 같은 타일을 끼워 둘로 가른다. 예: 3-4-5-6-7 에 5를 넣어 3-4-5 와 5-6-7
function split(table, rack) {
  for (const id of rack.filter((x) => !isJoker(x))) {
    for (let s = 0; s < table.length; s++) {
      const c = checkSet(table[s]);
      if (c.kind !== 'run' || c.order.length < 5) continue;
      const i = c.order.findIndex((x) => !isJoker(x) && colorOf(x) === colorOf(id) && numOf(x) === numOf(id));
      if (i < 0) continue;
      const left = c.order.slice(0, i + 1);
      const right = [id, ...c.order.slice(i + 1)];
      if (!checkSet(left).ok || !checkSet(right).ok) continue;
      table.splice(s, 1, left, right);
      rack.splice(rack.indexOf(id), 1);
      return true;
    }
  }
  return false;
}

// 판에서 빼도 되는 타일 하나를 빌려, 손 타일 2개와 새 묶음을 만든다
function borrow(table, rack) {
  const plain = rack.filter((x) => !isJoker(x));
  for (let s = 0; s < table.length; s++) {
    for (const spare of table[s]) {
      if (isJoker(spare)) continue;
      const rest = table[s].filter((x) => x !== spare);
      if (!checkSet(rest).ok) continue;
      for (let i = 0; i < plain.length; i++) {
        for (let j = i + 1; j < plain.length; j++) {
          if (!checkSet([plain[i], plain[j], spare]).ok) continue;
          table[s] = rest;
          table.push([plain[i], plain[j], spare]);
          rack.splice(rack.indexOf(plain[i]), 1);
          rack.splice(rack.indexOf(plain[j]), 1);
          return true;
        }
      }
    }
  }
  return false;
}

// 이번 턴에 낼 판을 정한다. 낼 것이 없으면 null.
export function planTurn(game, p) {
  const me = game.players[p];
  const rack = [...me.rack];
  const table = game.table.map((set) => [...set]);
  const smart = me.level !== 'easy';

  if (!me.melded) {
    const sets = takeSets(rack, true);
    const points = sets.reduce((sum, set) => sum + checkSet(set).points, 0);
    return points >= FIRST_MELD ? [...table, ...sets] : null;
  }
  // 조커는 아껴 두었다가 손이 줄면 쓴다
  table.push(...takeSets(rack, rack.length <= 7));
  for (let round = 0; round < 30; round++) {
    let moved = extend(table, rack);
    if (smart) {
      if (split(table, rack)) moved = true;
      else if (borrow(table, rack)) moved = true;
    }
    const more = takeSets(rack, rack.length <= 7);
    if (more.length) {
      table.push(...more);
      moved = true;
    }
    if (!moved) break;
  }
  return rack.length < me.rack.length ? table : null;
}

// 지금 차례가 AI면 한 턴을 두고 true를 돌려준다
export function tilesAiStep(game) {
  const p = game.waitingFor();
  if (p < 0 || !game.players[p].isAI) return false;
  const plan = planTurn(game, p);
  if (plan && game.playTurn(p, plan).ok) return true;
  return game.drawTile(p).ok;
}

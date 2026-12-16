// 멀티플레이 방의 HTTP 창구. 주소는 모두 /api/ 아래에 있다.
//   POST /api/rooms                방 만들기
//   POST /api/rooms/CODE/join      들어가기
//   POST /api/rooms/CODE/start     시작 (방 만든 사람)
//   POST /api/rooms/CODE/action    게임 행동
//   POST /api/rooms/CODE/trade     거래 제안
//   POST /api/rooms/CODE/counter   역제안
//   POST /api/rooms/CODE/peek      첩자·거상 카드로 패 보기
//   GET  /api/rooms/CODE/events    실시간 화면 정보 (자리 토큰은 x-seat-token 헤더로)
const MAX_BODY = 8 * 1024;

// 주소(IP)마다 일정 시간에 받을 요청 수를 제한한다
function limiter(max, windowMs) {
  const hits = new Map();
  return (key, now = Date.now()) => {
    const list = (hits.get(key) || []).filter((t) => now - t < windowMs);
    if (list.length >= max) {
      hits.set(key, list);
      return false;
    }
    list.push(now);
    hits.set(key, list);
    if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k);
    return true;
  };
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('too large'), { status: 413 }));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        const body = text ? JSON.parse(text) : {};
        if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('not an object');
        resolve(body);
      } catch {
        reject(Object.assign(new Error('bad json'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

export function createApi(rooms, { headers = {}, trustProxy = true } = {}) {
  const allowAny = limiter(900, 60 * 1000);
  const allowCreate = limiter(12, 10 * 60 * 1000);
  const allowJoin = limiter(40, 10 * 60 * 1000);
  // 서버는 127.0.0.1에만 열려 있고 앞에 Caddy가 있다. 그래서 Caddy가 적어 준 주소를 쓴다.
  const ipOf = (req) => (trustProxy && String(req.headers['x-forwarded-for'] || '').split(',').pop().trim()) || req.socket.remoteAddress || 'unknown';

  return async function handle(req, res, pathname) {
    const json = (status, body) => {
      res.writeHead(status, { ...headers, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(body));
    };
    const reply = (r) => {
      const { status, ...body } = r;
      json(r.ok ? 200 : status || 400, body);
    };
    const ip = ipOf(req);
    if (!allowAny(ip)) return json(429, { ok: false, error: '요청이 너무 많습니다. 잠시 뒤에 다시 해 주세요.' });

    const parts = pathname.split('/').filter(Boolean); // ['api', 'rooms', CODE?, 동작?]
    if (parts[1] !== 'rooms' || parts.length > 4) return json(404, { ok: false, error: '없는 주소입니다.' });
    const code = parts[2];
    const verb = parts[3];
    const token = req.headers['x-seat-token'];

    if (req.method === 'GET' && code && verb === 'events') {
      let alive = true;
      const send = (msg) => {
        if (!alive) return;
        res.write(`data: ${JSON.stringify(msg)}\n\n`);
        if (msg.type === 'closed') res.end();
      };
      res.writeHead(200, { ...headers, 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
      const sub = rooms.subscribe(code, token, send);
      if (!sub.ok) {
        res.write(`data: ${JSON.stringify({ type: 'gone', error: sub.error })}\n\n`);
        return res.end();
      }
      const beat = setInterval(() => alive && res.write(': ping\n\n'), 20000);
      const stop = () => {
        if (!alive) return;
        alive = false;
        clearInterval(beat);
        sub.close();
      };
      req.on('close', stop);
      res.on('error', stop);
      return undefined;
    }

    if (req.method !== 'POST') return json(405, { ok: false, error: '쓸 수 없는 방식입니다.' });
    // 다른 사이트가 대신 보내는 요청은 받지 않는다
    const origin = req.headers.origin;
    if (origin) {
      let host = null;
      try { host = new URL(origin).host; } catch { /* 아래에서 거절 */ }
      if (host !== req.headers.host) return json(403, { ok: false, error: '허용되지 않은 요청입니다.' });
    }
    if (!String(req.headers['content-type'] || '').startsWith('application/json')) return json(415, { ok: false, error: 'JSON만 받습니다.' });
    let body;
    try {
      body = await readJson(req);
    } catch (err) {
      return json(err.status || 400, { ok: false, error: '요청을 읽을 수 없습니다.' });
    }

    if (!code) {
      if (!allowCreate(ip)) return json(429, { ok: false, error: '방을 너무 많이 만들었습니다. 잠시 뒤에 다시 해 주세요.' });
      return reply(rooms.create({ variant: body.variant, players: body.players, level: body.level, name: body.name, scenario: body.scenario }));
    }
    switch (verb) {
      case 'join':
        if (!allowJoin(ip)) return json(429, { ok: false, error: '너무 많이 시도했습니다. 잠시 뒤에 다시 해 주세요.' });
        return reply(rooms.join(code, body.name));
      case 'start': return reply(rooms.start(code, token));
      case 'action': return reply(rooms.action(code, token, body.name, body.args));
      case 'trade': return reply(rooms.trade(code, token, body.q, body.give, body.get));
      case 'counter': return reply(rooms.counter(code, token, body.give, body.get));
      case 'peek': return reply(rooms.peek(code, token, body.card, body.q));
      default: return json(404, { ok: false, error: '없는 주소입니다.' });
    }
  };
}

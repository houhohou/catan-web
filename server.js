// 카탄 서버. 화면 파일을 내려주고, /api/ 아래에서 멀티플레이 방을 돌린다.
// 혼자 하는 게임의 규칙은 브라우저에서 돌고, 멀티플레이 게임은 서버에서 돈다.
// 기본은 내 컴퓨터(127.0.0.1)에서만 열린다. 밖에서는 앞단(Caddy)의 HTTPS로만 들어온다.
import http from 'node:http';
import fs from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRooms } from './server/rooms.js';
import { createApi } from './server/api.js';

const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 3000);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, 'public');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy':
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

export function createServer({ dataDir = process.env.ROOM_DIR || path.join(HERE, 'data'), aiDelay } = {}) {
  const rooms = createRooms({ dataDir, aiDelay });
  rooms.load();
  const api = createApi(rooms, { headers: SECURITY_HEADERS });
  const sweeper = setInterval(() => rooms.sweep(), 5000);
  sweeper.unref();

  const server = http.createServer(async (req, res) => {
    const send = (code, body, headers = {}) => {
      res.writeHead(code, { ...SECURITY_HEADERS, ...headers });
      res.end(req.method === 'HEAD' ? undefined : body);
    };
    try {
      let pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      if (pathname.includes('\0')) return send(400, 'Bad Request');
      if (pathname === '/api' || pathname.startsWith('/api/')) return await api(req, res, pathname);
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, 'Method Not Allowed', { Allow: 'GET, HEAD' });
      if (pathname.endsWith('/')) pathname += 'index.html';
      const file = path.normalize(path.join(ROOT, pathname));
      if (!file.startsWith(ROOT + path.sep)) return send(403, 'Forbidden');
      const data = await fs.readFile(file);
      send(200, data, {
        'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
      });
    } catch (err) {
      if (err.code === 'ENOENT' || err.code === 'EISDIR') return send(404, 'Not Found');
      if (err instanceof URIError) return send(400, 'Bad Request');
      console.error(err);
      if (!res.headersSent) send(500, 'Internal Server Error');
      else res.end();
    }
  });
  server.on('close', () => {
    clearInterval(sweeper);
    rooms.saveNow();
  });
  return { server, rooms };
}

// 직접 실행했을 때만 연다 (테스트는 createServer를 가져다 쓴다)
const real = (p) => { try { return realpathSync(p); } catch { return path.resolve(p); } };
if (process.argv[1] && real(process.argv[1]) === real(fileURLToPath(import.meta.url))) {
  const { server, rooms } = createServer();
  server.listen(PORT, HOST, () => {
    console.log(`카탄 서버: http://${HOST}:${PORT}`);
  });
  for (const sig of ['SIGTERM', 'SIGINT']) {
    process.on(sig, () => {
      rooms.saveNow(); // 다시 켜져도 방이 이어지게 적어 둔다
      process.exit(0);
    });
  }
}

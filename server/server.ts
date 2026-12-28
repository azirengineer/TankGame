// Máy chủ online: nối WebSocket vào phần quản lý phòng, và phát luôn trang game nếu đã đóng gói vào dist-web.
// Phòng chỉ nằm trong bộ nhớ.
import { randomInt } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import { Rooms, makeCode } from '../src/rooms.ts';

const MAX_ROOMS = 200;
const MAX_CLIENTS = 500;
// Các ảnh chụp trận đấu liên tiếp gần giống nhau nên nén nhẹ cũng giảm 5 lần trở lên, miễn là nhớ được ảnh trước.
const COMPRESSION = { threshold: 128, zlibDeflateOptions: { level: 1, windowBits: 13, memLevel: 7 }, serverMaxWindowBits: 13 };

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
};

/** Đọc sẵn mọi tệp của trang vào bộ nhớ; chỉ phát đúng những tệp này nên không ai lấy được tệp khác. */
function loadSite(folder: string) {
  const files = new Map<string, { body: Buffer; type: string }>();
  if (existsSync(folder)) for (const entry of readdirSync(folder, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name), url = path.slice(folder.length).replaceAll('\\', '/').replace(/^\/?/, '/');
    files.set(url, { body: readFileSync(path), type: TYPES[extname(path)] ?? 'application/octet-stream' });
  }
  return files;
}

export async function startServer(port: number, folder = fileURLToPath(new URL('../dist-web', import.meta.url))) {
  const site = loadSite(folder);
  const rooms = new Rooms(() => makeCode(randomInt, false), MAX_ROOMS);
  const http = createServer((req, res) => {
    const path = (req.url ?? '/').split('?')[0], file = site.get(path === '/' ? '/index.html' : path);
    if (!file) { res.writeHead(path === '/' ? 200 : 404, { 'content-type': 'text/plain' }).end(path === '/' ? 'ok' : 'not found'); return; }
    // Tệp trong assets có mã băm trong tên nên lưu lâu được; trang chính thì luôn hỏi lại.
    res.writeHead(200, { 'content-type': file.type, 'x-content-type-options': 'nosniff', 'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' });
    res.end(req.method === 'HEAD' ? undefined : file.body);
  });
  const wss = new WebSocketServer({ server: http, maxPayload: 1024, perMessageDeflate: COMPRESSION });
  const alive = new WeakSet<WebSocket>();

  wss.on('connection', (socket) => {
    if (rooms.size >= MAX_CLIENTS) { socket.close(); return; }
    alive.add(socket);
    const guest = rooms.connect({
      send: (text) => { if (socket.readyState === WebSocket.OPEN) socket.send(text); },
      close: () => socket.close(),
    });
    socket.on('message', (data) => guest.receive(data.toString()));
    socket.on('pong', () => alive.add(socket));
    socket.on('error', () => socket.terminate());
    socket.on('close', () => guest.gone());
  });

  const loop = setInterval(() => rooms.tick(), 8);
  const heartbeat = setInterval(() => {
    for (const socket of wss.clients) { if (!alive.has(socket)) socket.terminate(); else { alive.delete(socket); socket.ping(); } }
    rooms.closeIdle();
  }, 15_000);

  await new Promise<void>((resolve, reject) => { http.once('error', reject); wss.once('error', reject); http.listen(port, resolve); });
  return {
    port: (http.address() as AddressInfo).port, lobbies: rooms.lobbies,
    close() { clearInterval(loop); clearInterval(heartbeat); for (const s of wss.clients) s.terminate(); wss.close(); http.close(); },
  };
}

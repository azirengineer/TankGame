// Ba cách nối vào một phòng: tự làm chủ phòng, nối thẳng vào máy chủ phòng, hoặc qua máy chủ riêng.
import type { DataConnection, Peer, PeerError } from 'peerjs';
import { PEER_PREFIX, Rooms, makeCode } from './rooms.ts';
import type { Guest } from './rooms.ts';

/** Đường truyền hai chiều. `closed` nhận lý do để báo cho người chơi. */
export interface Link { send(text: string): void; close(): void }
export interface LinkEvents { opened(): void; message(text: string): void; closed(reason: string): void }
export type OpenLink = (on: LinkEvents) => Link;

const ID = 'tang-gac-dem-'; // tên phòng trên dịch vụ giới thiệu PeerJS là ID + mã phòng
const SILENCE = 20_000; // không nghe gì từ máy bên kia chừng này thì coi như mất kết nối
const CROWDED = 64 * 1024; // số byte còn kẹt trong đường truyền
const NO_INTERNET = 'Không tìm được các máy khác. Hãy kiểm tra Internet rồi thử lại.';

export const isPeerCode = (code: string) => code.trim().toUpperCase().startsWith(PEER_PREFIX);

const random = (n: number) => crypto.getRandomValues(new Uint32Array(1))[0] % n;

export function serverLink(url: string): OpenLink {
  return (on) => {
    const socket = new WebSocket(url);
    socket.onopen = on.opened;
    socket.onmessage = (e) => on.message(String(e.data));
    socket.onclose = () => on.closed('Mất kết nối với máy chủ.');
    return { send: (text) => { if (socket.readyState === WebSocket.OPEN) socket.send(text); }, close: () => socket.close() };
  };
}

/** Nhịp đều cả khi trang bị che, vì trình duyệt hãm bộ đếm giờ của trang nhưng không hãm của worker. */
function startClock(tick: () => void) {
  try {
    const url = URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 8)'], { type: 'text/javascript' }));
    const worker = new Worker(url);
    worker.onmessage = tick;
    return () => { worker.terminate(); URL.revokeObjectURL(url); };
  } catch {
    const timer = setInterval(tick, 8);
    return () => clearInterval(timer);
  }
}

/** Giữ màn hình sáng khi làm chủ phòng; trình duyệt không hỗ trợ thì thôi. */
function keepAwake() {
  let lock: WakeLockSentinel | null = null, over = false;
  const ask = () => {
    if (over || document.hidden) return;
    navigator.wakeLock?.request('screen').then((l) => { if (over) void l.release(); else lock = l; }, () => { /* máy đang tiết kiệm pin */ });
  };
  ask();
  document.addEventListener('visibilitychange', ask);
  return () => { over = true; document.removeEventListener('visibilitychange', ask); void lock?.release(); };
}

/** Chạy phòng ngay trên máy này. Người khác nối thẳng vào đây; chính mình thì nối tắt trong bộ nhớ. */
export const hostLink: OpenLink = (on) => {
  let peer: Peer | null = null, closed = false, code = '';
  const rooms = new Rooms(() => code, 1);
  const me: Guest = rooms.connect({
    send: (text) => queueMicrotask(() => { if (!closed) on.message(text); }),
    close: () => queueMicrotask(() => stop('Phòng đã đóng.')),
  });
  const heard = new Map<DataConnection, number>();
  const stopClock = startClock(() => rooms.tick()), sleep = keepAwake();
  const watch = setInterval(() => {
    rooms.closeIdle();
    for (const [conn, at] of heard) if (performance.now() - at > SILENCE) conn.close();
  }, 2000);

  function stop(reason: string) {
    if (closed) return;
    closed = true;
    clearInterval(watch); stopClock(); sleep(); removeEventListener('pagehide', leave);
    const old = peer;
    setTimeout(() => old?.destroy(), 300); // chờ lời báo đóng phòng gửi đi hết
    on.closed(reason);
  }
  function leave() { rooms.closeAll('Chủ phòng đã đóng phòng.'); stop('Phòng đã đóng.'); }
  addEventListener('pagehide', leave);

  function accept(conn: DataConnection) {
    let guest: Guest | null = null;
    conn.on('open', () => {
      heard.set(conn, performance.now());
      guest = rooms.connect({
        send: (text) => { if (conn.open) void conn.send(text); },
        close: () => setTimeout(() => conn.close(), 300),
        busy: () => (conn.dataChannel?.bufferedAmount ?? 0) > CROWDED,
      });
    });
    conn.on('data', (data) => { heard.set(conn, performance.now()); if (typeof data === 'string') guest?.receive(data); });
    const gone = () => { heard.delete(conn); guest?.gone(); };
    conn.on('close', gone);
    conn.on('error', gone);
  }

  async function open() {
    const { Peer } = await import('peerjs');
    if (closed) return;
    code = makeCode(random, true);
    const current = peer = new Peer(ID + code, { debug: 0 });
    let ready = false;
    current.on('open', () => { if (!ready) { ready = true; if (!closed) on.opened(); } });
    current.on('connection', accept);
    // Mất dịch vụ giới thiệu thì ai đang chơi vẫn chơi; nối lại để người mới vào được.
    current.on('disconnected', () => { if (!closed && ready) setTimeout(() => { if (!closed && !current.destroyed && current.disconnected) current.reconnect(); }, 3000); });
    current.on('error', (error: PeerError<string>) => {
      if (ready || closed) return;
      current.destroy();
      if (error.type === 'unavailable-id') void open(); // trùng mã với phòng khác
      else stop(error.type === 'browser-incompatible' ? 'Trình duyệt này không mở phòng được. Hãy cập nhật hoặc dùng Chrome, Safari.' : NO_INTERNET);
    });
  }
  open().catch(() => stop(NO_INTERNET));

  return { send: (text) => { if (!closed) me.receive(text); }, close: leave };
};

/** Nối thẳng vào máy của chủ phòng. */
export function joinLink(code: string): OpenLink {
  return (on) => {
    let peer: Peer | null = null, conn: DataConnection | null = null, closed = false, heard = performance.now();
    const stop = (reason: string) => {
      if (closed) return;
      closed = true;
      clearInterval(watch);
      peer?.destroy();
      on.closed(reason);
    };
    const watch = setInterval(() => { if (conn?.open && performance.now() - heard > SILENCE) stop('Mất kết nối với chủ phòng.'); }, 2000);
    (async () => {
      const { Peer } = await import('peerjs');
      if (closed) return;
      const current = peer = new Peer({ debug: 0 });
      current.on('open', () => {
        if (conn) return;
        const link = conn = current.connect(ID + code.trim().toUpperCase(), { reliable: true, serialization: 'raw' });
        link.on('open', () => { heard = performance.now(); on.opened(); });
        link.on('data', (data) => { heard = performance.now(); if (!closed && typeof data === 'string') on.message(data); });
        link.on('close', () => stop('Mất kết nối với chủ phòng.'));
        link.on('error', () => stop('Không nối được với máy của chủ phòng. Hãy thử cho hai máy vào cùng Wi-Fi.'));
      });
      current.on('error', (error: PeerError<string>) => {
        if (conn?.open) return; // đã nối thẳng thì không cần dịch vụ giới thiệu nữa
        stop(error.type === 'peer-unavailable' ? 'Không tìm thấy phòng này. Kiểm tra lại mã nhé.' : NO_INTERNET);
      });
    })().catch(() => stop(NO_INTERNET));
    return { send: (text) => { if (conn?.open) void conn.send(text); }, close: () => stop('') };
  };
}

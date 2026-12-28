// Phía người chơi của một phòng online. Máy chủ hoặc máy của chủ phòng tính trận đấu; ở đây chỉ gửi thao tác và vẽ lại, có nội suy cho mượt.
import { Game } from './game.ts';
import type { Input, Shot, Unit } from './game.ts';
import type { Member, Mode } from './modes.ts';
import { angleDiff } from './geometry.ts';
import type { ClientMessage, ServerMessage, Snapshot } from './protocol.ts';
import { decodeRoom } from './room.ts';
import type { Link, OpenLink } from './links.ts';

const DELAY = 80; // vẽ trễ một chút để luôn có hai ảnh chụp mà nội suy
const TRAIL_LENGTH = 9;

export const PEER_PATIENCE = 20_000; // hai máy tìm đường nối thẳng có thể mất hơn chục giây
export const SERVER_PATIENCE = 90_000; // máy chủ miễn phí đang ngủ cần khoảng một phút để dậy

/** Máy chủ phòng; 'same' là cùng địa chỉ với trang này. null nếu bản đóng gói không khai báo VITE_SERVER_URL. */
export const SERVER_URL: string | null =
  import.meta.env.VITE_SERVER_URL === 'same' ? `${location.protocol.replace('http', 'ws')}//${location.host}` : import.meta.env.VITE_SERVER_URL || (import.meta.env.DEV ? `ws://${location.hostname}:8787` : null);

export interface Lobby { code: string; you: number; mode: Mode; settings: string; members: Member[] }
interface Handlers { lobby(l: Lobby): void; start(): void; closed(message: string): void }

export class Online {
  view = new Game();
  you = 0; // số thứ tự xe của mình trong trận
  remaining = 0;
  private link: Link;
  private snaps: Snapshot[] = [];
  private offset = Infinity;
  private trails = new Map<number, Shot['trail']>();
  private solid: Game['walls'] = [];
  private lastSent = '';
  private aimed: number | null = null;
  private sentAt = 0;
  /** Thời gian đi và về tới máy chủ (ms), null khi chưa đo được. */
  ping: number | null = null;
  private pingTimer = 0;
  private pulse = false;
  private fire = false;
  private done = false;
  private handlers: Handlers;

  constructor(open: OpenLink, first: ClientMessage, patience: number, handlers: Handlers) {
    this.handlers = handlers;
    const timer = setTimeout(() => this.close('Không nối được vào phòng. Kiểm tra mạng rồi thử lại nhé.'), patience);
    this.link = open({
      opened: () => {
        clearTimeout(timer);
        if (this.done) return;
        this.send(first);
        const measure = () => this.send({ t: 'ping', at: performance.now() });
        measure(); this.pingTimer = window.setInterval(measure, 1000);
      },
      message: (text) => this.receive(JSON.parse(text) as ServerMessage),
      closed: (reason) => { clearTimeout(timer); this.close(reason); },
    });
  }

  send(message: ClientMessage) { this.link.send(JSON.stringify(message)); }
  leave() { this.done = true; clearInterval(this.pingTimer); this.link.close(); }
  private close(message: string) { if (!this.done) { this.leave(); this.handlers.closed(message); } }

  /** Gửi khi thao tác thay đổi, nhưng không quá 30 lần mỗi giây. */
  sendInput(input: Input, now: number, force = false) {
    this.aimed = input.aim ?? input.angle ?? this.aimed;
    this.pulse ||= input.pulse;
    this.fire ||= input.fire;
    const round = (a: number | null | undefined) => (a == null ? null : Math.round(a * 100) / 100);
    const message: ClientMessage = { t: 'input', angle: round(input.angle), aim: round(input.aim), throttle: Math.round(input.throttle * 20) / 20, fire: this.fire, pulse: this.pulse };
    const text = JSON.stringify(message);
    if (!force && (text === this.lastSent || now - this.sentAt < 33)) return;
    this.send(message);
    this.pulse = this.fire = false; this.sentAt = now;
    this.lastSent = JSON.stringify({ ...message, pulse: false });
  }

  private receive(m: ServerMessage) {
    if (this.done) return;
    if (m.t === 'error') this.close(m.message);
    else if (m.t === 'pong') this.ping = Math.round(performance.now() - m.at);
    else if (m.t === 'lobby') {
      if (m.members) this.handlers.lobby(m); else this.close('Máy chủ đang chạy bản cũ. Hãy tắt cửa sổ chạy game rồi mở lại.');
    }
    else if (m.t === 'start') {
      const room = decodeRoom(m.settings);
      if (!room) { this.close('Phiên bản game không khớp với máy chủ.'); return; }
      this.you = m.you;
      this.view = new Game();
      this.view.startRoom(room, m.members.length, m.mode, m.members.map((o) => o.team));
      this.view.names = m.members.map((o) => o.name);
      this.solid = this.view.walls.filter((w) => w.hp === Infinity);
      this.snaps = []; this.offset = Infinity; this.trails.clear(); this.lastSent = ''; this.aimed = null;
      this.remaining = this.view.remaining;
      this.handlers.start();
    } else {
      // Lấy độ trễ nhỏ nhất từng thấy, cho phép tăng chậm nếu mạng xấu đi.
      this.offset = Math.min(this.offset + 0.5, performance.now() - m.time);
      this.snaps.push(m);
      if (this.snaps.length > 60) this.snaps.shift();
    }
  }

  /** Cập nhật `view` theo thời điểm hiện tại; sự kiện mới nằm trong view.events. */
  frame(now: number) {
    const time = now - this.offset - DELAY;
    while (this.snaps.length > 1 && this.snaps[1].time <= time) this.apply(this.snaps.shift()!);
    const [a, b] = this.snaps;
    if (!a) return;
    const k = b ? Math.max(0, Math.min(1, (time - a.time) / (b.time - a.time || 1))) : 1;
    const v = this.view, mix = (p: number, q: number) => p + (q - p) * k;
    const tanks = (from: Snapshot['players'], to: Snapshot['players'] | undefined, old: Unit[]) => from.map((s): Unit => {
      const n = to?.find((o) => o.id === s.id) ?? s;
      const jump = Math.hypot(n.x - s.x, n.y - s.y) > 1; // hồi sinh: nhảy thẳng, không trượt qua sân
      return {
        ...(old.find((u) => u.id === s.id) ?? v.player), id: s.id, kind: s.kind,
        x: jump ? s.x : mix(s.x, n.x), y: jump ? s.y : mix(s.y, n.y), angle: s.a + angleDiff(s.a, n.a) * k, hull: s.h + angleDiff(s.h, n.h) * k,
        hp: s.hp, maxHp: s.max, moving: s.mv, skid: s.sk, stun: s.st, invulnerable: s.inv, kills: s.k, respawn: s.r, gone: s.r < 0,
        effects: { shield: s.b?.[0] ?? 0, rapid: s.b?.[1] ?? 0, triple: s.b?.[2] ?? 0 },
      };
    });
    const players = tanks(a.players, b?.players, v.players);
    v.enemies = tanks(a.enemies, b?.enemies, v.enemies);
    v.players = players;
    // Súng của mình chỉ ngay theo tay, không đợi máy chủ trả lời.
    if (this.aimed !== null && players[this.you]) players[this.you].angle = this.aimed;
    v.shots = a.shots.map((s): Shot => {
      const n = b?.shots.find((o) => o.id === s.id) ?? s;
      const jump = Math.hypot(n.x - s.x, n.y - s.y) > 1.5; // vừa chui qua cổng
      const x = jump ? s.x : mix(s.x, n.x), y = jump ? s.y : mix(s.y, n.y), trail = this.trails.get(s.id) ?? [];
      const shot: Shot = { id: s.id, owner: s.o, mine: s.o >= 0, x, y, vx: 0, vy: 0, power: 1, dead: false, left: s.l, trail: [...trail] };
      trail.push({ x, y });
      if (trail.length > TRAIL_LENGTH) trail.shift();
      this.trails.set(s.id, trail);
      return shot;
    });
    for (const id of this.trails.keys()) if (!a.shots.some((s) => s.id === id)) this.trails.delete(id);
    v.setClock((b ? mix(a.time, b.time) : a.time) / 1000);
    v.items = a.items ?? []; // máy chủ bản cũ chưa gửi vật phẩm
    v.gadgets.barrels.forEach((o, i) => { o.timer = a.barrels[i]; });
    v.softWalls.forEach((w, i) => { w.hp = Number(a.soft[i]); });
    v.walls = [...this.solid, ...v.softWalls.filter((w) => w.hp > 0)];
    v.beacon.hp = a.beacon; v.charge = a.charge; v.score = a.score; this.remaining = a.left;
    if (a.state !== v.state) { this.apply(a); a.events = []; v.state = a.state; v.winner = a.win; }
  }

  private apply(s: Snapshot) { this.view.events.push(...s.events); }
}

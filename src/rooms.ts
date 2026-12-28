// Quản lý phòng và chạy trận đấu. Máy chủ và điện thoại của chủ phòng dùng chung tệp này,
// nên ở đây không đụng tới mạng: mỗi người chơi chỉ là một cặp hàm gửi và đóng.
import { Game } from './game.ts';
import type { GameEvent, Input } from './game.ts';
import { MAX_PLAYERS, TEAMS, TEAM_SIZE, cleanName, startProblem, toMode } from './modes.ts';
import type { Member, Mode } from './modes.ts';
import { takeSnapshot } from './protocol.ts';
import type { ServerMessage } from './protocol.ts';
import { decodeRoom } from './room.ts';
import type { Room } from './room.ts';

const STEP = 1 / 60;
const MAX_MESSAGES = 90; // mỗi giây, mỗi người
const MAX_LENGTH = 1024;
const IDLE_ROOM = 20 * 60_000;
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // bỏ 0/O, 1/I cho dễ đọc
const CODE_LENGTH = 5;
/** Phòng chạy trên máy chủ phòng có mã bắt đầu bằng P, để biết phải nối vào đâu mà không cần hỏi. */
export const PEER_PREFIX = 'P';

/** random(n): số nguyên ngẫu nhiên từ 0 tới n - 1. */
export function makeCode(random: (n: number) => number, peer: boolean) {
  const letters = peer ? ALPHABET : ALPHABET.replace(PEER_PREFIX, '');
  const first = peer ? PEER_PREFIX : letters[random(letters.length)];
  return first + Array.from({ length: CODE_LENGTH - 1 }, () => ALPHABET[random(ALPHABET.length)]).join('');
}

/** busy: đường truyền đang nghẽn, nên bỏ bớt ảnh chụp trận đấu. */
interface Wire { send(text: string): void; close(): void; busy?(): boolean }
interface Client extends Member { wire: Wire; lobby: Lobby | null; slot: number; input: Input; tapped: boolean; messages: number }
interface Lobby { code: string; room: Room; settings: string; mode: Mode; clients: Client[]; game: Game | null; events: GameEvent[]; time: number; tick: number; touched: number }
export interface Guest { receive(text: string): void; gone(): void }

const noInput = (): Input => ({ angle: null, throttle: 0, fire: false, pulse: false });

export class Rooms {
  lobbies = new Map<string, Lobby>();
  private clients = new Set<Client>();
  private last = performance.now();
  private bank = 0;
  private refill = 0;
  private newCode: () => string;
  private maxRooms: number;

  constructor(newCode: () => string, maxRooms: number) { this.newCode = newCode; this.maxRooms = maxRooms; }

  get size() { return this.clients.size; }

  /** Có người vừa nối vào. Gọi receive khi nhận được tin, gone khi mất kết nối. */
  connect(wire: Wire): Guest {
    const c: Client = { name: '', team: 0, ready: false, wire, lobby: null, slot: 0, input: noInput(), tapped: false, messages: 0 };
    this.clients.add(c);
    return {
      receive: (text) => {
        if (!this.clients.has(c)) return;
        if (++c.messages > MAX_MESSAGES || text.length > MAX_LENGTH) { this.drop(c); wire.close(); return; }
        this.handle(c, text);
      },
      gone: () => this.drop(c),
    };
  }

  private drop(c: Client) { this.clients.delete(c); this.leave(c); }
  private send(c: Client, m: ServerMessage) { c.wire.send(JSON.stringify(m)); }
  private fail(c: Client, message: string) { this.send(c, { t: 'error', message }); this.drop(c); c.wire.close(); }
  private members(l: Lobby): Member[] { return l.clients.map(({ name, team, ready }) => ({ name, team, ready })); }
  private announce(l: Lobby) {
    l.clients.forEach((c, you) => this.send(c, { t: 'lobby', code: l.code, you, mode: l.mode, settings: l.settings, members: this.members(l) }));
  }
  private teamSize(l: Lobby, team: number) { return l.clients.filter((c) => c.team === team).length; }

  private enter(c: Client, l: Lobby, name: unknown) {
    let n = 1;
    while (l.clients.some((o) => o.name === `Người ${n}`)) n++;
    c.name = cleanName(name) || `Người ${n}`;
    c.team = this.teamSize(l, 1) < this.teamSize(l, 0) ? 1 : 0; c.ready = false;
    l.clients.push(c); c.lobby = l; l.touched = Date.now();
    this.announce(l);
  }

  private leave(c: Client) {
    const l = c.lobby;
    if (!l) return;
    c.lobby = null;
    l.clients = l.clients.filter((o) => o !== c);
    if (!l.clients.length) { this.lobbies.delete(l.code); return; }
    if (l.game?.state === 'playing') l.game.leave(c.slot);
    this.announce(l);
  }

  private handle(c: Client, raw: string) {
    let m: Record<string, unknown>;
    try { m = JSON.parse(raw); } catch { return; }
    if (typeof m !== 'object' || m === null) return;
    if (m.t === 'ping') { if (typeof m.at === 'number') this.send(c, { t: 'pong', at: m.at }); return; }
    const l = c.lobby;
    if (m.t === 'input' && l) {
      const direction = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
      const throttle = typeof m.throttle === 'number' && m.throttle > 0 ? Math.min(1, m.throttle) : 0;
      // Giữ lại lệnh bắn và phát xung tới khi trận đấu kịp đọc.
      c.tapped ||= m.fire === true;
      c.input = { angle: direction(m.angle), aim: direction(m.aim), throttle, fire: m.fire === true, pulse: c.input.pulse || m.pulse === true };
    } else if (m.t === 'start' && l && l.clients[0] === c && l.game?.state !== 'playing') {
      if (startProblem(l.mode, l.clients)) return;
      l.game = new Game();
      l.game.startRoom(l.room, l.clients.length, l.mode, l.clients.map((o) => o.team));
      l.events = []; l.time = 0; l.tick = 0;
      for (const o of l.clients) o.ready = false;
      l.clients.forEach((o, you) => {
        o.slot = you; o.input = noInput(); o.tapped = false;
        this.send(o, { t: 'start', you, mode: l.mode, settings: l.settings, members: this.members(l) });
      });
    } else if (m.t === 'me' && l && l.game?.state !== 'playing') {
      if (m.name !== undefined) c.name = cleanName(m.name) || c.name;
      if (typeof m.ready === 'boolean') c.ready = m.ready;
      if (typeof m.team === 'number' && TEAMS[m.team] && m.team !== c.team && this.teamSize(l, m.team) < TEAM_SIZE) c.team = m.team;
      l.touched = Date.now();
      this.announce(l);
    } else if (m.t === 'setup' && l && l.clients[0] === c && l.game?.state !== 'playing') {
      const settings = String(m.settings), room = decodeRoom(settings);
      if (!room) return;
      Object.assign(l, { settings, room, mode: toMode(m.mode), touched: Date.now() });
      for (const o of l.clients) o.ready = false; // luật đổi thì mọi người xác nhận lại
      this.announce(l);
    } else if (m.t === 'create' && !l) {
      const settings = String(m.settings), room = decodeRoom(settings);
      if (!room) return this.fail(c, 'Thiết lập phòng không hợp lệ.');
      if (this.lobbies.size >= this.maxRooms) return this.fail(c, 'Máy chủ đang đầy, thử lại sau nhé.');
      let code: string;
      do code = this.newCode(); while (this.lobbies.has(code));
      const lobby: Lobby = { code, room, settings, mode: toMode(m.mode), clients: [], game: null, events: [], time: 0, tick: 0, touched: Date.now() };
      this.lobbies.set(code, lobby);
      this.enter(c, lobby, m.name);
    } else if (m.t === 'join' && !l) {
      const lobby = this.lobbies.get(String(m.code).trim().toUpperCase());
      if (!lobby) return this.fail(c, 'Không tìm thấy phòng này. Kiểm tra lại mã nhé.');
      if (lobby.game?.state === 'playing') return this.fail(c, 'Phòng đang trong trận, đợi trận xong rồi vào nhé.');
      if (lobby.clients.length >= MAX_PLAYERS) return this.fail(c, `Phòng đã đủ ${MAX_PLAYERS} người.`);
      this.enter(c, lobby, m.name);
    }
  }

  private step(l: Lobby) {
    const g = l.game;
    if (g?.state !== 'playing') return;
    const inputs: Input[] = g.players.map(noInput);
    for (const c of l.clients) { inputs[c.slot] = { ...c.input, fire: c.input.fire || c.tapped }; c.input.pulse = c.tapped = false; }
    g.update(STEP, inputs);
    l.events.push(...g.events); g.events.length = 0;
    l.time += STEP * 1000; l.tick++; l.touched = Date.now();
    if (l.tick % 2 && g.state === 'playing') return;
    const shared = g.versus ? null : takeSnapshot(g, l.time, l.events);
    for (const c of l.clients) if (g.state !== 'playing' || !c.wire.busy?.()) this.send(c, shared ?? takeSnapshot(g, l.time, l.events, c.slot));
    l.events = [];
  }

  /** Gọi đều đặn, khoảng 8 ms một lần. */
  tick() {
    const now = performance.now(), passed = (now - this.last) / 1000;
    this.last = now;
    this.bank = Math.min(0.25, this.bank + passed);
    if ((this.refill += passed) >= 1) { this.refill = 0; for (const c of this.clients) c.messages = 0; }
    while (this.bank >= STEP) {
      this.bank -= STEP;
      for (const l of this.lobbies.values()) {
        try { this.step(l); } catch (error) { // một phòng lỗi không được kéo sập các phòng khác
          console.error('Lỗi trong trận đấu', error); l.game = null;
          for (const c of [...l.clients]) this.fail(c, 'Trận đấu gặp lỗi.');
        }
      }
    }
  }

  closeIdle() {
    for (const l of this.lobbies.values()) if (Date.now() - l.touched > IDLE_ROOM) for (const c of [...l.clients]) this.fail(c, 'Phòng đã đóng vì để trống quá lâu.');
  }

  closeAll(message: string) { for (const c of [...this.clients]) this.fail(c, message); }
}

// Toàn bộ luật chơi, không phụ thuộc trình duyệt nên kiểm thử được bằng Node.
import { levelOf, loadGadgets, loadWalls, place } from './levels.ts';
import type { Gadgets, Wall } from './levels.ts';
import { angleDiff, closestPoint, crosses, lineDistance, pointDistance } from './geometry.ts';
import type { Line } from './geometry.ts';
import { Navigation } from './navigation.ts';
import { inside } from './blueprint.ts';
import type { Room } from './room.ts';
import { canSee } from './vision.ts';
import { isVersus } from './modes.ts';
import type { Mode } from './modes.ts';
import { EFFECTS, EFFECT_TIME, ITEM_LIFE } from './items.ts';
import type { Effect, Item, ItemKind } from './items.ts';

export type Kind = 'player' | 'scout' | 'gunner' | 'brute' | 'boss';
export type UpgradeId = 'rate' | 'speed' | 'power' | 'armor' | 'beacon' | 'pulse';
export type GameEvent = { type: 'shoot' | 'hit' | 'wall' | 'bounce' | 'kill' | 'hurt' | 'beacon' | 'pulse' | 'boom' | 'warp' | 'pickup' | 'charge' | 'win' | 'lose'; x: number; y: number; item?: ItemKind };

export const KILLS_PER_PLAYER = 5; // chia đội: đội 3 người cần 15 lần hạ

export interface Unit {
  team: number; // cùng số là cùng phe; sinh tồn thì mỗi người một số
  id: number; kills: number; respawn: number; gone: boolean; // gone: người chơi đã rời phòng
  kind: Kind; x: number; y: number; hp: number; maxHp: number;
  angle: number; // hướng nòng súng: 0 là sang phải, π/2 là xuống dưới
  hull: number; // hướng thân xe, xoay riêng với nòng súng
  pace: number; slip: number; spin: number; // đà của người chơi: dọc thân (âm là lùi), trượt ngang, xoay
  skid: boolean; // bánh đang trượt, để lại vệt trên sân
  speed: number; turn: number; // tốc độ chạy (ô/giây) và tốc độ xoay thân (radian/giây)
  reload: number; cooldown: number; stun: number; moving: boolean; invulnerable: number;
  // Chỉ dùng cho địch: các điểm còn phải đi, chỗ đứng bắn đèn, giờ tính lại đường, số phát đã bắn tại chỗ.
  path: number[]; spot: number; replan: number; volleys: number; stuck: number; yielding: number;
  warping: boolean; // vừa qua cổng, phải bước ra khỏi cổng mới dùng lại được
  trigger: boolean; tap: number; // nút bắn đang giữ; thời gian còn nhớ cú chạm
  effects: Record<Effect, number>; // số giây còn lại của từng vật phẩm đã nhặt
  hunting: boolean; // phát bắn tới có nhắm người chơi không
}
export interface Shot {
  x: number; y: number; vx: number; vy: number; mine: boolean; power: number; dead: boolean;
  id?: number; owner?: number; // owner: số thứ tự người bắn
  left: number; // quãng đường còn bay được
  trail: { x: number; y: number }[];
}
/** angle: hướng chạy (null là đứng yên); aim: hướng súng khi ngắm riêng, bỏ trống thì súng theo hướng chạy; throttle: ga từ 0 (chỉ quay súng để ngắm) tới 1 (nhanh nhất). */
export interface Input { angle: number | null; aim?: number | null; throttle: number; fire: boolean; pulse: boolean }

const STATS = {
  scout: { hp: 1, speed: 2.4, turn: 5, reload: 2.2, score: 100 },
  gunner: { hp: 2, speed: 1.6, turn: 3.5, reload: 1.5, score: 200 },
  brute: { hp: 5, speed: 1.0, turn: 2.2, reload: 2.1, score: 400 },
  boss: { hp: 1, speed: 1.4, turn: 2.6, reload: 1.9, score: 2000 },
};
const BOSS_HP = { each: 30, less: 10 }; // đi một mình thì boss yếu hơn hẳn
const BOSS_RADIUS = 0.6; // chỉ để trúng đạn; khi chạy vẫn dùng BODY_RADIUS để lọt mọi lối đi
const BOSS_WINDUP = 0.9; // gồng chừng này giây rồi mới toả đạn, để người chơi kịp tránh
const STAND_OFF = 2.8; // săn người: tới gần chừng này mà thấy mục tiêu thì dừng lại bắn
const SEAT_GAP = 1.3; // khoảng cách tối thiểu giữa hai xe lúc xuất phát
export const BODY_RADIUS = 0.42;
const BEACON_RADIUS = 0.45;
export const SHOT_RADIUS = 0.12;
export const SHOT_RANGE = 9; // tổng quãng đường, tính cả sau khi dội
const SHOT_STEP = 0.1; // nhỏ hơn bán kính đạn để không lọt qua tường
const TRAIL_LENGTH = 9;
const BOOST = 1.7;
// Quán tính của thân xe người chơi: ô/giây² khi lấy đà, khi thả cần, và radian/giây² khi xoay.
const SPEED_UP = 13;
const COAST = 8;
const SPIN_UP = 60;
const GRIP = 6; // ô/giây²: bánh bám đường hãm cú trượt ngang; nhỏ hơn thì văng xa hơn
const SKID = 0.8; // trượt nhanh hơn chừng này (ô/giây) thì để lại vệt bánh
const WADE = 0.62; // lội sông chỉ còn chừng này tốc độ
const REVEAL = 0.6; // bắn xong thì còn lộ vị trí chừng này giây
export const HIDE_RANGE = 1.8; // xe trong cỏ chỉ bị thấy khi ở gần hơn khoảng này
const PORTAL_RADIUS = 0.45;
const BARREL_RADIUS = 0.3;
export const BLAST_RADIUS = 1.8;
const BARREL_RETURN = 12; // giây
const PICKUP_RADIUS = BODY_RADIUS + 0.35;
const MAX_ITEMS = 6;
const DROP_CHANCE = { scout: 0.25, gunner: 0.4, brute: 1, boss: 1, player: 1 };
const DROP_PITY = 4; // hạ từng này xe liền mà chưa rơi gì thì chắc chắn rơi
const TRIPLE_SPREAD = 0.18;
const ATTACK_RANGE = 3.4;
const TANK_GAP = 1.15; // khoảng cách tối thiểu giữa hai chỗ đứng bắn
const PULSE_KILLS = 5;
const PULSE_RADIUS = 4;
const PLAYER_RELOAD = 0.26;
const TAP_MEMORY = 0.3; // chạm bắn khi chưa nạp xong thì nhớ lại chừng này giây
const IDLE: Input = { angle: null, throttle: 0, fire: false, pulse: false };

/** Lọc nhanh các tường ở gần một điểm trước khi tính khoảng cách chính xác. */
const nearBox = (w: Wall, x: number, y: number, r: number) =>
  Math.min(w.x1, w.x2) < x + r && Math.max(w.x1, w.x2) > x - r && Math.min(w.y1, w.y2) < y + r && Math.max(w.y1, w.y2) > y - r;

/** Lọc nhanh các tường có thể chạm vào một đoạn thẳng nới rộng thêm r. */
const alongLine = (w: Wall, l: Line, r: number) =>
  Math.min(w.x1, w.x2) < Math.max(l.x1, l.x2) + r && Math.max(w.x1, w.x2) > Math.min(l.x1, l.x2) - r
  && Math.min(w.y1, w.y2) < Math.max(l.y1, l.y2) + r && Math.max(w.y1, w.y2) > Math.min(l.y1, l.y2) - r;
const touches = (w: Wall, l: Line, r: number) => alongLine(w, l, r) && lineDistance(w, l) < r;

export class Game {
  level = 1; // màn thứ mấy, quyết định độ khó
  map = 1; // bản đồ số mấy
  cols = 0;
  rows = 0;
  starts: { x: number; y: number }[] = [];
  score = 0;
  state: 'playing' | 'won' | 'lost' = 'playing';
  walls: Wall[] = [];
  navigation!: Navigation;
  gadgets: Gadgets = { mirrors: [], portals: [], boosts: [], barrels: [], water: [], bushes: [] };
  mirrorWalls: Wall[] = []; // gương ở vị trí hiện tại; chỉ đạn va vào
  clock = 0;
  attackSpots: number[] = []; // các điểm bắn thẳng được tới đèn nếu không tính tường nét đứt
  mode: Mode = 'coop';
  goal = 0; // chia đội: số lần hạ để thắng
  winner = -1; // đấu nhau: đội thắng, -1 là hoà
  names: string[] = []; // tên hiện trên xe khi chơi online
  bossTimer = 0;
  windup = 0;
  raged = false;
  players: Unit[] = [];
  softWalls: Wall[] = []; // danh sách gốc, giữ cả khúc đã vỡ để đồng bộ qua mạng
  nextId = 1;
  enemies: Unit[] = [];
  shots: Shot[] = [];
  items: Item[] = [];
  dryKills = 0;
  events: GameEvent[] = [];
  spawns: { x: number; y: number }[] = [];
  queue: Exclude<Kind, 'player'>[] = [];
  spawnTimer = 0;
  maxAlive = 3;
  enemySpeed = 1;
  shotRange = SHOT_RANGE;
  trailClock = 0;
  beacon = { x: 0, y: 0, hp: 10, maxHp: 10 };
  charge = 0;
  bonus: Record<UpgradeId, number> = { rate: 0, speed: 0, power: 0, armor: 0, beacon: 0, pulse: 0 };
  random: () => number;

  constructor(random: () => number = Math.random) {
    this.random = random;
    this.startLevel(1);
  }

  get player() { return this.players[0]; }
  get units() { return [...this.players, ...this.enemies].filter((u) => u.hp > 0); }
  get pulseCost() { return Math.max(2, PULSE_KILLS - this.bonus.pulse); }
  get versus() { return isVersus(this.mode); }
  get boss() { return this.enemies.find((e) => e.kind === 'boss'); }
  get remaining() { return this.queue.length + this.enemies.length; }

  startLevel(level: number, map = level) {
    const plan = levelOf(map);
    this.level = level; this.map = map;
    this.cols = plan.cols; this.rows = plan.rows;
    this.starts = plan.starts.map(place); this.spawns = plan.spawns.map(place);
    Object.assign(this.beacon, place(plan.lamp));
    this.state = 'playing';
    this.mode = 'coop'; this.winner = -1;
    this.enemies = []; this.shots = []; this.events = []; this.items = []; this.dryKills = 0;
    this.walls = loadWalls(map);
    this.gadgets = loadGadgets(map);
    this.setClock(0);
    this.navigation = this.makeNavigation();
    this.findAttackSpots();
    this.beacon.maxHp = (plan.floor ? 14 : 10) + this.bonus.beacon * 2; // sân lớn khó về kịp nên đèn bền hơn
    this.beacon.hp = this.beacon.maxHp;
    this.players = [this.makePlayer(this.starts[0], 4 + this.bonus.armor)];
    this.softWalls = this.walls.filter((w) => w.hp !== Infinity);
    this.queue = Array.from({ length: Math.min(30, 8 + level * 2) }, () => {
      const roll = this.random();
      const brute = Math.min(0.3, (level - 1) * 0.06);
      const gunner = Math.min(0.45, 0.15 + level * 0.05);
      return roll < brute ? 'brute' : roll < brute + gunner ? 'gunner' : 'scout';
    });
    this.spawnTimer = 1;
    this.maxAlive = Math.min(7, 3 + Math.floor(level / 2));
    this.enemySpeed = 1;
    this.shotRange = SHOT_RANGE;
  }

  /** teams: đội của từng người, chỉ dùng cho kiểu chia đội. */
  startRoom(room: Room, count = 1, mode: Mode = 'coop', teams: number[] = []) {
    this.startLevel(room.map);
    if (room.soft === 1) {
      this.walls = this.walls.filter((w) => w.hp === Infinity);
      this.softWalls = [];
      this.navigation = this.makeNavigation();
    }
    this.mode = mode;
    const seats: { x: number; y: number }[] = [], ends = this.farEnds();
    this.players = Array.from({ length: count }, (_, i) => {
      const team = mode === 'last' ? i : mode === 'team' ? teams[i] ?? i % 2 : 0;
      const at = mode === 'last' ? this.loneliest(seats) : mode === 'team' ? ends[team] : this.starts[i % this.starts.length];
      const seat = i === 0 && !this.versus ? at : this.freeSeat(at, seats);
      seats.push(seat);
      return Object.assign(this.makePlayer(seat, room.hp), { team });
    });
    this.goal = KILLS_PER_PLAYER * Math.max(...ends.map((_, t) => this.players.filter((p) => p.team === t).length));
    this.beacon.hp = this.beacon.maxHp = room.beacon;
    this.maxAlive = room.alive;
    this.enemySpeed = [0.7, 1, 1.4][room.speed - 1];
    this.shotRange = room.range;
    this.queue = (['scout', 'gunner', 'brute'] as const).flatMap((kind) => Array.from({ length: room[kind] }, () => kind));
    if (this.versus) this.queue = [];
    for (let i = this.queue.length - 1; i > 0; i--) { // trộn thứ tự ra quân
      const j = Math.floor(this.random() * (i + 1));
      [this.queue[i], this.queue[j]] = [this.queue[j], this.queue[i]];
    }
    if (mode === 'boss') {
      const me = this.players[0], far = (s: { x: number; y: number }) => Math.hypot(s.x - me.x, s.y - me.y);
      const at = this.freeSeat(this.spawns.reduce((a, b) => (far(b) > far(a) ? b : a)), seats);
      this.enemies = [this.makeUnit('boss', at.x, at.y, { ...STATS.boss, hp: BOSS_HP.each * count - BOSS_HP.less })];
      this.maxAlive = Math.min(room.alive, count + 1) + 1; // ít người thì ít lính; boss không chiếm chỗ của lính
      this.bossTimer = 6; this.windup = 0; this.raged = false;
    }
  }

  /** Hai cổng vào cách xa nhau nhất, làm căn cứ cho hai đội. */
  private farEnds() {
    let best = [this.spawns[0], this.spawns[1]], length = 0;
    for (const a of this.spawns) for (const b of this.spawns) {
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d > length) { length = d; best = [a, b]; }
    }
    return best;
  }

  /** Chỗ xuất phát cách xa những người đã xếp nhất. */
  private loneliest(seats: { x: number; y: number }[]) {
    const room = (s: { x: number; y: number }) => Math.min(99, ...seats.map((o) => Math.hypot(o.x - s.x, o.y - s.y)));
    return [...this.spawns, ...this.starts].reduce((a, b) => (room(b) > room(a) ? b : a));
  }

  /** Điểm trống gần `at` nhất: không đè lên gạch, không sát xe đã xếp. */
  private freeSeat(at: { x: number; y: number }, seats: { x: number; y: number }[]) {
    let best = at, distance = Infinity;
    this.navigation.links.forEach((links, node) => {
      if (!links.length) return;
      const p = this.navigation.position(node), d = Math.hypot(p.x - at.x, p.y - at.y);
      if (d < distance && seats.every((s) => Math.hypot(s.x - p.x, s.y - p.y) >= SEAT_GAP) && this.walls.every((w) => pointDistance(w, p.x, p.y) > BODY_RADIUS)) { distance = d; best = p; }
    });
    return best;
  }

  private makeNavigation() { return new Navigation(this.walls, BODY_RADIUS + 0.02, this.cols, this.rows, this.starts[0]); }

  addUpgrade(id: UpgradeId) { this.bonus[id]++; }

  /** input là một thao tác (chơi đơn) hoặc mảng thao tác theo thứ tự người chơi. */
  update(dt: number, input: Input | Input[]) {
    if (this.state !== 'playing') return;
    this.setClock(this.clock + dt);
    for (const b of this.gadgets.barrels) b.timer = Math.max(0, b.timer - dt);
    const inputs = Array.isArray(input) ? input : [input];
    this.players.forEach((p, i) => this.updatePlayer(p, dt, inputs[i] ?? IDLE));
    this.updateItems(dt);
    this.spawn(dt);
    for (const enemy of this.enemies) this.updateEnemy(enemy, dt);
    this.updateShots(dt);
    this.enemies = this.enemies.filter((e) => e.hp > 0);
    if (this.mode === 'last') {
      const alive = this.players.filter((p) => p.hp > 0);
      if (alive.length <= 1) this.finish('won', alive[0]?.team);
    } else if (this.mode === 'team') {
      const present = new Set(this.players.filter((p) => !p.gone).map((p) => p.team));
      const winner = [0, 1].find((t) => this.teamKills(t) >= this.goal || (present.size === 1 && present.has(t)));
      if (winner !== undefined) this.finish('won', winner);
    } else if (this.players.every((p) => p.hp <= 0) || this.beacon.hp <= 0) {
      this.finish('lost');
    } else if (this.mode === 'boss' ? !this.boss : this.remaining === 0) this.finish('won');
  }

  teamKills(team: number) { return this.players.reduce((n, p) => n + (p.team === team ? p.kills : 0), 0); }

  /** Đặt giờ trận đấu và xoay gương theo giờ đó, nên máy chủ và điện thoại luôn thấy giống nhau. */
  setClock(seconds: number) {
    this.clock = seconds;
    this.mirrorWalls = this.gadgets.mirrors.map((m) => {
      const a = m.angle + m.spin * seconds, dx = Math.cos(a) * m.half, dy = Math.sin(a) * m.half;
      return { x1: m.x - dx, y1: m.y - dy, x2: m.x + dx, y2: m.y + dy, hp: Infinity };
    });
  }

  /** Xe người chơi bước vào cổng thì sang cổng kia, trừ khi bên đó đang có xe. */
  private warpPlayer(p: Unit) {
    const { portals } = this.gadgets;
    const inside = portals.findIndex((o) => Math.hypot(o.x - p.x, o.y - p.y) < PORTAL_RADIUS);
    if (inside < 0) {
      if (portals.every((o) => Math.hypot(o.x - p.x, o.y - p.y) > PORTAL_RADIUS * 1.6)) p.warping = false;
      return;
    }
    const to = portals[1 - inside];
    if (p.warping || this.units.some((u) => u !== p && Math.hypot(u.x - to.x, u.y - to.y) < BODY_RADIUS * 2)) return;
    this.emit('warp', p.x, p.y); this.emit('warp', to.x, to.y);
    p.x = to.x; p.y = to.y; p.warping = true;
  }

  /** Xe bị hạ có thể để lại một vật phẩm, chỉ chọn loại đang có ích. */
  private drop(u: Unit) {
    const lastEnemy = this.mode === 'coop' && !this.queue.length && this.enemies.every((e) => e.hp <= 0);
    if (lastEnemy || this.items.length >= MAX_ITEMS) return;
    if (this.random() >= DROP_CHANCE[u.kind] && ++this.dryKills < DROP_PITY) return;
    this.dryKills = 0;
    const kinds: ItemKind[] = ['shield', 'rapid', 'triple'];
    if (this.players.some((p) => p.hp > 0 && p.hp < p.maxHp)) kinds.push('repair', 'repair');
    if (this.mode === 'coop' && this.beacon.hp < this.beacon.maxHp) kinds.push('lamp', 'lamp');
    this.items.push({ id: this.nextId++, kind: kinds[Math.floor(this.random() * kinds.length)], x: u.x, y: u.y, left: ITEM_LIFE });
  }

  private updateItems(dt: number) {
    for (const item of this.items) {
      item.left -= dt;
      const p = this.players.find((u) => u.hp > 0 && Math.hypot(u.x - item.x, u.y - item.y) < PICKUP_RADIUS);
      if (!p || item.left <= 0) continue;
      item.left = 0;
      if (item.kind === 'repair') p.hp = Math.min(p.maxHp, p.hp + 2);
      else if (item.kind === 'lamp') this.beacon.hp = Math.min(this.beacon.maxHp, this.beacon.hp + 2);
      else p.effects[item.kind] = EFFECT_TIME[item.kind];
      this.events.push({ type: 'pickup', x: item.x, y: item.y, item: item.kind });
    }
    this.items = this.items.filter((item) => item.left > 0);
  }

  hidden(u: { x: number; y: number }) { return this.gadgets.bushes.some((b) => Math.hypot(b.x - u.x, b.y - u.y) < b.r); }

  /** Đạn trúng gạch làm vỡ cả viên kề mép; đạn nặng phá sâu hơn. */
  private hitBricks(x: number, y: number, power: number) {
    for (const w of [...this.walls]) if (w.hp !== Infinity && pointDistance(w, x, y) < 0.05 + power * 0.15) this.damageWall(w, power);
  }

  private damageWall(wall: Wall, power: number) {
    wall.hp -= power;
    if (wall.hp <= 0) this.walls = this.walls.filter((w) => w !== wall);
  }

  /** Bình nổ gây hại cho mọi xe ở gần, phá tường nét đứt và kích nổ bình bên cạnh. */
  private explode(barrel: { x: number; y: number; timer: number }, by?: Unit) {
    if (barrel.timer > 0) return;
    barrel.timer = BARREL_RETURN;
    this.emit('boom', barrel.x, barrel.y);
    const near = (o: { x: number; y: number }) => Math.hypot(o.x - barrel.x, o.y - barrel.y) < BLAST_RADIUS;
    for (const e of this.enemies) if (e.hp > 0 && near(e)) { this.damageEnemy(e, 2); if (e.hp <= 0 && by) by.kills++; }
    for (const p of this.players) if (p.hp > 0 && near(p)) this.hurtPlayer(p, 1, by === p ? undefined : by);
    for (const w of [...this.walls]) if (w.hp !== Infinity && pointDistance(w, barrel.x, barrel.y) < BLAST_RADIUS) this.damageWall(w, 2);
    for (const b of this.gadgets.barrels) if (near(b)) this.explode(b, by);
  }

  private finish(state: 'won' | 'lost', winner = -1) {
    this.state = state; this.winner = winner;
    if (state === 'won' && this.mode === 'coop') this.score += this.beacon.hp * 30;
    this.emit(state === 'won' ? 'win' : 'lose', this.beacon.x, this.beacon.y);
  }

  private emit(type: GameEvent['type'], x: number, y: number) { this.events.push({ type, x, y }); }

  private makePlayer(at: { x: number; y: number }, hp: number) {
    const p = this.makeUnit('player', at.x, at.y, {
      hp, speed: 3.4 + this.bonus.speed * 0.4, turn: 7, reload: PLAYER_RELOAD * 0.82 ** this.bonus.rate,
    });
    p.invulnerable = 2;
    return p;
  }

  leave(index: number) {
    const p = this.players[index];
    if (p) { p.hp = 0; p.gone = true; }
  }

  /** Hồi sinh ở chỗ trống xa các xe khác nhất; chưa có chỗ thì chờ. */
  private revive(p: Unit) {
    const gap = (s: { x: number; y: number }, units: Unit[]) => Math.min(99, ...units.map((u) => Math.hypot(u.x - s.x, u.y - s.y)));
    const foes = this.versus ? this.units.filter((u) => u.team !== p.team) : this.units;
    const spots = (this.versus ? this.spawns : this.starts).map((s) => this.freeSeat(s, [])).filter((s) => gap(s, this.units) >= 1.2);
    if (!spots.length) return;
    const best = spots.reduce((a, b) => (gap(b, foes) > gap(a, foes) ? b : a));
    p.x = best.x; p.y = best.y; p.hp = p.maxHp; p.invulnerable = 2; p.cooldown = p.pace = p.slip = p.spin = 0;
  }

  private hurtPlayer(p: Unit, power: number, by?: Unit) {
    if (p.invulnerable > 0) return;
    if (p.effects.shield > 0) { this.emit('bounce', p.x, p.y); return; }
    p.hp -= power; p.invulnerable = this.versus ? 0.3 : 1;
    this.emit('hurt', p.x, p.y);
    if (p.hp > 0) return;
    p.respawn = this.versus ? 3 : 8;
    p.moving = p.skid = false;
    for (const k of EFFECTS) p.effects[k] = 0;
    this.emit('kill', p.x, p.y);
    if (this.versus) this.drop(p);
    if (by && by.team !== p.team) by.kills++;
  }

  private makeUnit(kind: Kind, x: number, y: number, s: { hp: number; speed: number; turn: number; reload: number }): Unit {
    const angle = kind === 'player' ? -Math.PI / 2 : Math.atan2(this.beacon.y - y, this.beacon.x - x);
    return {
      team: kind === 'player' ? 0 : -1, id: this.nextId++, kills: 0, respawn: 0, gone: false,
      kind, x, y, hp: s.hp, maxHp: s.hp, speed: s.speed, turn: s.turn, reload: s.reload,
      angle, hull: angle, pace: 0, slip: 0, spin: 0, skid: false,
      cooldown: 0, stun: 0, moving: false, invulnerable: 0, path: [], spot: -1, replan: 0, volleys: 0, stuck: 0, yielding: 0, warping: false, trigger: false, tap: 0, effects: { shield: 0, rapid: 0, triple: 0 }, hunting: this.random() < 0.5,
    };
  }

  private updatePlayer(p: Unit, dt: number, input: Input) {
    if (p.hp <= 0) {
      if (!p.gone && this.mode !== 'last' && (p.respawn -= dt) <= 0) this.revive(p);
      return;
    }
    p.cooldown -= dt; p.invulnerable -= dt;
    for (const k of EFFECTS) p.effects[k] = Math.max(0, p.effects[k] - dt);
    p.angle = input.aim ?? input.angle ?? p.angle;
    this.roll(p, input.angle, dt, input.throttle);
    this.warpPlayer(p);
    p.tap = input.fire && !p.trigger ? TAP_MEMORY : p.tap - dt;
    p.trigger = input.fire;
    if ((input.fire || p.tap > 0) && p.cooldown <= 0) { this.shoot(p); p.tap = 0; }
    if (input.pulse && this.charge >= this.pulseCost) {
      this.charge = 0;
      this.emit('pulse', p.x, p.y);
      const inRange = (o: { x: number; y: number }) => Math.hypot(o.x - p.x, o.y - p.y) <= PULSE_RADIUS;
      for (const e of this.enemies) if (inRange(e)) { e.stun = e.kind === 'boss' ? 0.8 : 2.5; this.damageEnemy(e, 1); }
      for (const s of this.shots) if (!s.mine && inRange(s)) s.dead = true;
    }
  }

  private spawn(dt: number) {
    this.spawnTimer -= dt;
    if (this.spawnTimer > 0 || !this.queue.length || this.enemies.length >= this.maxAlive) return;
    const free = this.spawns.filter((s) => this.units.every((u) => Math.hypot(u.x - s.x, u.y - s.y) > 1.2));
    if (!free.length) return;
    const at = free[Math.floor(this.random() * free.length)];
    const kind = this.queue.shift()!;
    const e = this.makeUnit(kind, at.x, at.y, STATS[kind]);
    e.cooldown = 1;
    e.speed *= this.enemySpeed;
    this.enemies.push(e);
    this.spawnTimer = Math.max(1.2, 3 - this.level * 0.15);
  }

  /** Tháp pháo của địch quay có tốc độ; của người chơi thì chỉ ngay theo cần điều khiển. */
  private turnGun(u: Unit, angle: number, dt: number) {
    const diff = angleDiff(u.angle, angle);
    u.angle += Math.sign(diff) * Math.min(Math.abs(diff), u.turn * dt);
  }

  /** Dải tăng tốc thì nhanh hơn, lội sông thì chậm lại. */
  private ground(u: Unit) {
    return this.gadgets.boosts.some((b) => pointDistance(b, u.x, u.y) < 0.5) ? BOOST : this.gadgets.water.some((p) => inside(p, u.x, u.y)) ? WADE : 1;
  }

  /** Xe địch chạy về hướng `angle`: thân xoay dần theo, càng thẳng hướng thì chạy càng nhanh. */
  private drive(u: Unit, angle: number, dt: number) {
    const diff = angleDiff(u.hull, angle);
    u.hull += Math.sign(diff) * Math.min(Math.abs(diff), u.turn * dt);
    const step = u.speed * this.ground(u) * dt * Math.max(0, Math.cos(angleDiff(u.hull, angle))) ** 2;
    this.moveUnit(u, Math.cos(u.hull) * step, Math.sin(u.hull) * step);
    this.turnGun(u, angle, dt); // đang đi thì súng hướng về phía trước
  }

  /** Thân xe của người chơi có quán tính: lấy đà, trôi thêm khi thả cần, xoay cũng có đà. */
  private roll(p: Unit, angle: number | null, dt: number, throttle: number) {
    const push = angle === null ? 0 : Math.min(1, Math.max(0, throttle)), toward = (now: number, goal: number, most: number) => now + Math.max(-most, Math.min(most, goal - now));
    let speed = 0, spin = 0;
    if (angle !== null && push > 0) {
      // Kéo cần ra phía sau thì chạy lùi, khỏi phải quay đầu cả vòng.
      const back = Math.abs(angleDiff(p.hull, angle)) > Math.PI / 2 + 1e-6, diff = angleDiff(p.hull, back ? angle + Math.PI : angle);
      spin = Math.max(-p.turn, Math.min(p.turn, diff * 14));
      speed = (back ? -1 : 1) * p.speed * this.ground(p) * push * Math.max(0, Math.cos(diff)) ** 2;
    }
    p.spin = toward(p.spin, spin, SPIN_UP * dt);
    // Thân đã xoay nhưng xe vẫn lao theo hướng cũ: phần lệch hướng thành trượt ngang.
    const turned = p.spin * dt, along = p.pace * Math.cos(turned) + p.slip * Math.sin(turned), across = p.slip * Math.cos(turned) - p.pace * Math.sin(turned);
    p.hull += turned;
    // Đang bẻ lái thì không tự phanh: đà cũ được giữ lại để thành cú trượt.
    const swinging = push > 0 && along * speed >= 0 && Math.abs(along) > Math.abs(speed) && Math.abs(p.spin) > 1;
    p.pace = toward(along, speed, (swinging ? 1 : push > 0 ? SPEED_UP : COAST) * dt);
    p.slip = toward(across, 0, GRIP * dt);
    const braking = push > 0 && p.pace * speed < 0 && Math.abs(p.pace) > SKID; // đang lao tới mà kéo cần ngược lại
    p.skid = Math.abs(p.slip) > SKID || braking;
    p.moving = Math.abs(p.pace) > 0.1;
    if (!p.moving && push === 0 && Math.abs(p.slip) < 0.1) { p.pace = p.slip = 0; return; }
    const x = p.x, y = p.y, dx = Math.cos(p.hull), dy = Math.sin(p.hull);
    this.moveUnit(p, (dx * p.pace - dy * p.slip) * dt, (dy * p.pace + dx * p.slip) * dt);
    if (Math.hypot(p.x - x, p.y - y) < Math.hypot(p.pace, p.slip) * dt * 0.2) { p.pace *= 0.5; p.slip *= 0.5; } // đâm vào tường thì mất đà
  }

  /** Xe là hình tròn: chạm tường, đèn hay xe khác thì bị đẩy ra, nhờ vậy trượt được dọc tường nghiêng. */
  private moveUnit(u: Unit, dx: number, dy: number) {
    const ox = u.x, oy = u.y;
    u.x += dx; u.y += dy;
    const push = (px: number, py: number, radius: number) => {
      const d = Math.hypot(u.x - px, u.y - py);
      if (d >= radius || d < 1e-9) return;
      u.x = px + ((u.x - px) / d) * radius; u.y = py + ((u.y - py) / d) * radius;
    };
    const walls = this.walls.filter((w) => nearBox(w, u.x, u.y, 1.2)), others = this.units;
    for (let i = 0; i < 4; i++) {
      for (const o of others) if (o !== u) push(o.x, o.y, BODY_RADIUS * 2);
      push(this.beacon.x, this.beacon.y, BODY_RADIUS + BEACON_RADIUS);
      for (const w of walls) { const p = closestPoint(w, u.x, u.y); push(p.x, p.y, BODY_RADIUS); }
      u.x = Math.max(-0.5 + BODY_RADIUS, Math.min(this.cols - 0.5 - BODY_RADIUS, u.x));
      u.y = Math.max(-0.5 + BODY_RADIUS, Math.min(this.rows - 0.5 - BODY_RADIUS, u.y));
    }
    // Kẹt trong góc nhọn hoặc bị đẩy quá xa: giữ nguyên chỗ cũ.
    const squeezed = walls.some((w) => pointDistance(w, u.x, u.y) < BODY_RADIUS - 0.02);
    if (squeezed || Math.hypot(u.x - ox, u.y - oy) > 0.2) { u.x = ox; u.y = oy; }
  }

  private shoot(u: Unit) {
    if (u.cooldown > 0) return;
    u.cooldown = u.reload * (u.effects.rapid > 0 ? 0.55 : u.kind === 'boss' && this.raged ? 0.65 : 1);
    const mine = u.kind === 'player';
    if (!mine) u.hunting = this.random() < 0.5;
    // Địch bắn lệch nhẹ nên đường dội cũng khó đoán hơn.
    const angle = u.angle + (mine ? 0 : (this.random() - 0.5) * 0.16);
    for (const side of u.effects.triple > 0 || u.kind === 'boss' ? [0, -TRIPLE_SPREAD, TRIPLE_SPREAD] : [0]) this.launch(u, angle + side, mine);
    if (mine) this.emit('shoot', u.x, u.y);
  }

  private launch(u: Unit, angle: number, mine: boolean) {
    const speed = mine ? 10 : u.kind === 'gunner' ? 7 : 5.5;
    const shot: Shot = {
      x: u.x, y: u.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, mine, dead: false,
      power: mine ? 1 + this.bonus.power : 1, left: this.shotRange, trail: [],
      id: this.nextId++, owner: this.players.indexOf(u),
    };
    this.shots.push(shot);
    // Đưa đạn từ tâm xe ra đầu nòng, vẫn xét va chạm để nòng không thò qua tường.
    for (let i = 0; i < 5; i++) this.advanceShot(shot, 0.09);
  }

  private sees(e: Unit, target: { x: number; y: number }, range: number) {
    if (Math.hypot(target.x - e.x, target.y - e.y) > range) return false;
    const sight = { x1: e.x, y1: e.y, x2: target.x, y2: target.y };
    return !this.walls.some((w) => touches(w, sight, SHOT_RADIUS));
  }

  private findAttackSpots() {
    const solid = this.walls.filter((w) => w.hp === Infinity), b = this.beacon;
    this.attackSpots = this.navigation.links.flatMap((links, node) => {
      const p = this.navigation.position(node), d = Math.hypot(p.x - b.x, p.y - b.y);
      if (!links.length || d < 1.5 || d > ATTACK_RANGE) return [];
      const sight = { x1: p.x, y1: p.y, x2: b.x, y2: b.y };
      return solid.every((w) => lineDistance(w, sight) > SHOT_RADIUS * 1.5) ? [node] : [];
    });
  }

  /** Quay về mục tiêu rồi bắn; trả về true khi vừa bắn. */
  private aim(e: Unit, target: { x: number; y: number }, dt: number) {
    const angle = Math.atan2(target.y - e.y, target.x - e.x);
    this.turnGun(e, angle, dt);
    if (e.cooldown > 0 || Math.abs(angleDiff(e.angle, angle)) >= 0.08) return false;
    this.shoot(e);
    return true;
  }

  /** Điểm lưới gần xe nhất mà đi thẳng tới được; tường mảnh nên điểm gần nhất có thể ở bên kia tường. */
  private reachableNode(e: Unit) {
    let best = -1, distance = 1.6;
    this.navigation.links.forEach((links, node) => {
      if (!links.length) return;
      const p = this.navigation.position(node), d = Math.hypot(p.x - e.x, p.y - e.y);
      if (d >= distance) return;
      const line = { x1: e.x, y1: e.y, x2: p.x, y2: p.y };
      if (this.walls.some((w) => w.hp === Infinity && touches(w, line, BODY_RADIUS - 0.03))) return;
      best = node; distance = d;
    });
    return best >= 0 ? best : this.navigation.nearest(e.x, e.y);
  }

  /** Chọn chỗ bắn chưa ai nhận và đường tới đó, tránh chỗ đang đông xe. */
  private plan(e: Unit, keepSpot: boolean) {
    const nav = this.navigation, others = this.units.filter((u) => u !== e);
    const crowd = nav.crowd(others.map((u) => ({ x: u.x, y: u.y, weight: u.moving ? 1.5 : 5 })));
    const start = this.reachableNode(e), { dist, prev } = nav.search(start, crowd);
    const prey = this.mode === 'boss' ? this.prey(e) : undefined;
    if (prey) e.spot = nav.nearest(prey.x, prey.y);
    else if (!keepSpot || e.spot < 0 || dist[e.spot] === Infinity) {
      const taken = this.enemies.filter((o) => o !== e && o.spot >= 0).map((o) => nav.position(o.spot));
      let best = -1, bestCost = Infinity;
      for (const node of this.attackSpots) {
        const p = nav.position(node);
        const close = taken.filter((t) => Math.hypot(t.x - p.x, t.y - p.y) < TANK_GAP).length;
        const cost = dist[node] + close * 20 + (node === e.spot ? 6 : 0) + this.random() * 2.5;
        if (cost < bestCost) { best = node; bestCost = cost; }
      }
      e.spot = best; e.volleys = 0;
    }
    e.path = e.spot >= 0 ? [start, ...nav.path(prev, e.spot)] : [];
    e.replan = 1.2 + this.random() * 0.8;
  }

  /** Hướng đi tới đích, lệch dần sang phải để nhường các xe ở phía trước. */
  private steer(e: Unit, goal: { x: number; y: number }) {
    const length = Math.hypot(goal.x - e.x, goal.y - e.y) || 1;
    const fx = (goal.x - e.x) / length, fy = (goal.y - e.y) / length;
    let x = fx, y = fy;
    for (const u of this.units) {
      if (u === e) continue;
      const dx = u.x - e.x, dy = u.y - e.y, d = Math.hypot(dx, dy) || 1;
      if (d > 1.5 || dx * fx + dy * fy < -0.1 * d) continue;
      const near = (1.5 - d) / 0.66; // 1 khi hai xe chạm nhau
      x += (-dx / d) * near * 0.7 - fy * near * 0.8;
      y += (-dy / d) * near * 0.7 + fx * near * 0.8;
    }
    return Math.atan2(y, x);
  }

  private closest(e: Unit): Unit | undefined {
    const near = (u: Unit) => Math.hypot(u.x - e.x, u.y - e.y);
    return this.units.filter((u) => u !== e).sort((a, b) => near(a) - near(b))[0];
  }

  /** Những xe cho người chơi `index` tầm nhìn: xe mình và đồng đội còn sống. */
  eyes(index: number) {
    const me = this.players[index];
    return this.players.filter((p) => p === me || (p.team === me.team && p.hp > 0));
  }

  /** Bị loại ở kiểu sinh tồn, hoặc trận đã xong, thì được xem toàn sân. */
  seesAll(index: number) {
    return !this.versus || this.state !== 'playing' || (this.mode === 'last' && this.players[index].hp <= 0);
  }

  /** Người chơi `index` có thấy xe này không; trốn trong cỏ thì phải ở sát mới thấy. */
  spots(index: number, u: Unit) {
    const range = this.lurking(u) ? HIDE_RANGE : Infinity, size = BODY_RADIUS * 0.8;
    // Xét cả hai chiều để không ai nấp ở góc tường mà thấy người khác trong khi họ không thấy mình.
    return this.eyes(index).some((e) => Math.hypot(e.x - u.x, e.y - u.y) < range && (canSee(this.walls, e, u, size) || canSee(this.walls, u, e, size)));
  }

  /** Người chơi trốn trong cỏ mà không bắn thì chỉ bị thấy khi ở sát bên. */
  private lurking(p: Unit) { return this.hidden(p) && p.cooldown < -REVEAL; }

  /** Săn boss: boss và lính đuổi theo người gần nhất mà chúng thấy được. */
  private prey(e: Unit): Unit | undefined {
    const near = (p: Unit) => Math.hypot(p.x - e.x, p.y - e.y);
    return this.players.filter((p) => p.hp > 0 && (!this.lurking(p) || near(p) < HIDE_RANGE)).sort((a, b) => near(a) - near(b))[0];
  }

  /** Chiêu của boss: gồng rồi toả đạn ra mọi hướng. Còn nửa máu thì nổi giận và gọi thêm lính. */
  private cast(e: Unit, dt: number) {
    if (!this.raged && e.hp <= e.maxHp / 2) {
      this.raged = true;
      for (let i = 0; i < this.players.length + 1; i++) this.queue.push('scout');
    }
    if (this.windup > 0) {
      this.windup -= dt;
      if (this.windup > 0) return true;
      const n = this.raged ? 16 : 10;
      for (let i = 0; i < n; i++) this.launch(e, e.angle + (i * Math.PI * 2) / n, false);
      this.emit('pulse', e.x, e.y);
      return true;
    }
    this.bossTimer -= dt;
    if (this.bossTimer > 0 || !this.players.some((p) => p.hp > 0 && Math.hypot(p.x - e.x, p.y - e.y) < 8)) return false;
    this.windup = BOSS_WINDUP; this.bossTimer = this.raged ? 4.5 : 7;
    this.emit('charge', e.x, e.y);
    return true;
  }

  private updateEnemy(e: Unit, dt: number) {
    if (e.hp <= 0) return;
    e.moving = false;
    if (e.stun > 0) { e.stun -= dt; return; }
    e.cooldown -= dt; e.replan -= dt;
    if (e.kind === 'boss' && this.cast(e, dt)) return;
    const hunt = this.mode === 'boss', sight = e.kind === 'boss' ? 7.5 : hunt || e.hunting ? 5.5 : 1.4;
    // Sắp nạp xong đạn mà thấy người chơi thì quay sang ngắm; đứng sát nhau thì luôn bắn.
    if (e.cooldown < 0.4) {
      const near = (p: Unit) => Math.hypot(p.x - e.x, p.y - e.y);
      const target = this.players.filter((p) => p.hp > 0 && this.sees(e, p, this.lurking(p) ? HIDE_RANGE : sight)).sort((a, b) => near(a) - near(b))[0];
      if (target) { this.aim(e, target, dt); return; }
    }

    if (e.yielding > 0) { // lùi ra nhường đường
      e.yielding -= dt;
      const other = this.closest(e);
      e.moving = true;
      if (other) this.drive(e, Math.atan2(e.y - other.y, e.x - other.x), dt);
      if (e.yielding <= 0) this.plan(e, false);
      return;
    }

    const nav = this.navigation, spot = e.spot >= 0 ? nav.position(e.spot) : null;
    const prey = hunt ? this.prey(e) : undefined;
    if (prey && this.sees(e, prey, STAND_OFF)) { this.turnGun(e, Math.atan2(prey.y - e.y, prey.x - e.x), dt); return; }
    if (spot && Math.hypot(spot.x - e.x, spot.y - e.y) < 0.35) { // tới chỗ bắn; vài phát lại đổi chỗ
      if (hunt) { // còn vướng gạch thì bắn mở đường; không thấy ai thì đi tuần chỗ khác
        if (prey) this.aim(e, prey, dt);
        if (e.replan <= 0) this.plan(e, false);
        return;
      }
      if (this.aim(e, this.beacon, dt) && ++e.volleys >= 4) this.plan(e, false);
      return;
    }
    if (e.spot < 0 || e.replan <= 0 || !e.path.length) this.plan(e, true);
    if (!e.path.length) { if (!hunt) this.aim(e, this.beacon, dt); return; }

    // Đi thẳng tới điểm xa nhất trên đường mà không vướng tường, thay vì bám từng ô lưới.
    while (e.path.length > 1) {
      const p = nav.position(e.path[1]), line = { x1: e.x, y1: e.y, x2: p.x, y2: p.y };
      if (Math.hypot(p.x - e.x, p.y - e.y) > 3 || this.walls.some((w) => touches(w, line, BODY_RADIUS + 0.01))) break;
      e.path.shift();
    }
    const goal = nav.position(e.path[0]);
    if (e.path.length > 1 && Math.hypot(goal.x - e.x, goal.y - e.y) < 0.12) { e.path.shift(); return; }
    const line = { x1: e.x, y1: e.y, x2: goal.x, y2: goal.y };
    const wall = this.walls.find((w) => w.hp !== Infinity && touches(w, line, BODY_RADIUS - 0.03));
    if (wall) { this.aim(e, { x: (wall.x1 + wall.x2) / 2, y: (wall.y1 + wall.y2) / 2 }, dt); return; }

    const x = e.x, y = e.y, angle = this.steer(e, goal);
    e.moving = true;
    this.drive(e, angle, dt);
    const slow = Math.abs(angleDiff(e.hull, angle)) < 0.6 && Math.hypot(e.x - x, e.y - y) < e.speed * dt * 0.25;
    e.stuck = slow ? e.stuck + dt : Math.max(0, e.stuck - dt * 2);
    if (e.stuck <= 0.4) return;
    // Bị chắn: xe vào sân sau thì lùi lại, xe kia đổi chỗ bắn và đi đường khác.
    e.stuck = 0;
    const other = this.closest(e);
    if (other && Math.hypot(other.x - e.x, other.y - e.y) < BODY_RADIUS * 2 + 0.15 && other.id < e.id) e.yielding = 0.7 + this.random() * 0.5;
    else this.plan(e, false);
  }

  private updateShots(dt: number) {
    // Dư ảnh ghi theo thời gian, để màn hình 60 hay 120 Hz đều dài như nhau.
    this.trailClock += dt;
    const mark = this.trailClock >= 1 / 60 - 1e-6;
    if (mark) this.trailClock = 0;
    if (mark) for (const s of this.shots) {
      s.trail.push({ x: s.x, y: s.y });
      if (s.trail.length > TRAIL_LENGTH) s.trail.shift();
    }
    const steps = Math.max(1, Math.ceil((10 * dt) / SHOT_STEP));
    for (let i = 0; i < steps; i++) {
      for (const s of this.shots) this.advanceShot(s, (Math.hypot(s.vx, s.vy) * dt) / steps);
    }
    this.shots = this.shots.filter((s) => !s.dead);
  }

  private advanceShot(s: Shot, distance: number) {
    if (s.dead) return;
    const speed = Math.hypot(s.vx, s.vy), step = Math.min(distance, s.left);
    const x = s.x, y = s.y;
    s.x += (s.vx / speed) * step;
    s.y += (s.vy / speed) * step;
    s.left -= step;
    this.hitWalls(s, x, y);
    if (!s.dead) this.hitTargets(s);
    if (s.left <= 1e-6) s.dead = true;
  }

  /** Phản xạ quanh pháp tuyến (nx, ny): v' = v - 2(v·n)n, tốc độ giữ nguyên. */
  private bounce(s: Shot, nx: number, ny: number) {
    const into = s.vx * nx + s.vy * ny;
    if (into >= 0) return;
    s.vx -= 2 * into * nx;
    s.vy -= 2 * into * ny;
    this.emit('bounce', s.x, s.y);
  }

  private hitWalls(s: Shot, fromX: number, fromY: number) {
    const walls = this.walls.filter((w) => nearBox(w, s.x, s.y, 0.6));
    for (const w of this.mirrorWalls) walls.push(w);
    for (let i = 0; i < 3; i++) { // góc giữa hai tường có thể dội liên tiếp
      let wall: Wall | undefined, nearest = SHOT_RADIUS - 1e-9;
      for (const w of walls) {
        const d = pointDistance(w, s.x, s.y);
        if (d < nearest) { nearest = d; wall = w; }
      }
      if (!wall) break;
      const p = closestPoint(wall, s.x, s.y);
      if (wall.hp !== Infinity) {
        s.dead = true;
        this.hitBricks(p.x, p.y, s.power);
        this.emit('wall', p.x, p.y);
        return;
      }
      const speed = Math.hypot(s.vx, s.vy);
      const nx = nearest > 1e-6 ? (s.x - p.x) / nearest : -s.vx / speed;
      const ny = nearest > 1e-6 ? (s.y - p.y) / nearest : -s.vy / speed;
      s.x = p.x + nx * SHOT_RADIUS; s.y = p.y + ny * SHOT_RADIUS;
      this.bounce(s, nx, ny);
    }
    // Khung sân cũng là tường cứng.
    const min = -0.5 + SHOT_RADIUS, maxX = this.cols - 0.5 - SHOT_RADIUS, maxY = this.rows - 0.5 - SHOT_RADIUS;
    if (s.x < min) { s.x = min; this.bounce(s, 1, 0); }
    if (s.x > maxX) { s.x = maxX; this.bounce(s, -1, 0); }
    if (s.y < min) { s.y = min; this.bounce(s, 0, 1); }
    if (s.y > maxY) { s.y = maxY; this.bounce(s, 0, -1); }
    // Trong góc rất nhọn, nếu bị đẩy xuyên sang bên kia tường thì cho quay đầu.
    const path = { x1: fromX, y1: fromY, x2: s.x, y2: s.y };
    if (walls.some((w) => w.hp === Infinity && !this.mirrorWalls.includes(w) && crosses(w, path))) {
      s.x = fromX; s.y = fromY; s.vx = -s.vx; s.vy = -s.vy;
    }
  }

  private hitTargets(s: Shot) {
    for (const b of this.gadgets.barrels) {
      if (b.timer > 0 || Math.hypot(b.x - s.x, b.y - s.y) >= BARREL_RADIUS + SHOT_RADIUS) continue;
      s.dead = true;
      this.explode(b, s.mine && s.owner !== undefined ? this.players[s.owner] : undefined);
      return;
    }
    const { portals } = this.gadgets;
    const inside = portals.findIndex((o) => Math.hypot(o.x - s.x, o.y - s.y) < PORTAL_RADIUS && (o.x - s.x) * s.vx + (o.y - s.y) * s.vy > 0);
    if (inside >= 0) { // đạn chui vào cổng này, bay ra ở cổng kia theo đúng hướng cũ
      const to = portals[1 - inside], speed = Math.hypot(s.vx, s.vy);
      this.emit('warp', s.x, s.y);
      s.x = to.x + (s.vx / speed) * PORTAL_RADIUS; s.y = to.y + (s.vy / speed) * PORTAL_RADIUS;
      s.trail = [];
      return;
    }
    if (Math.hypot(s.x - this.beacon.x, s.y - this.beacon.y) < BEACON_RADIUS + SHOT_RADIUS) {
      s.dead = true;
      if (!s.mine && this.mode === 'coop') { this.beacon.hp--; this.emit('beacon', this.beacon.x, this.beacon.y); }
      return;
    }
    const team = s.mine ? this.players[s.owner!]?.team : -1; // -1 là phe địch
    for (const o of this.shots) {
      if (!o.dead && (o.mine ? this.players[o.owner!]?.team : -1) !== team && Math.hypot(o.x - s.x, o.y - s.y) < 0.3) {
        o.dead = s.dead = true; this.emit('hit', s.x, s.y); return;
      }
    }
    // Đạn dội lại không gây hại cho phe đã bắn ra nó.
    const hits = (u: Unit) => u.hp > 0 && Math.hypot(u.x - s.x, u.y - s.y) < (u.kind === 'boss' ? BOSS_RADIUS : BODY_RADIUS) + SHOT_RADIUS * 0.5;
    if (s.mine && !this.versus) {
      const e = this.enemies.find(hits);
      if (!e) return;
      s.dead = true; this.emit('hit', s.x, s.y); this.damageEnemy(e, s.power);
      if (e.hp <= 0 && s.owner !== undefined && this.players[s.owner]) this.players[s.owner].kills++;
      return;
    }
    const victim = this.players.find((p) => hits(p) && p.team !== team);
    if (victim) { s.dead = true; this.hurtPlayer(victim, s.power, s.owner === undefined ? undefined : this.players[s.owner]); }
  }

  private damageEnemy(e: Unit, power: number) {
    if (e.hp <= 0) return;
    e.hp -= power;
    if (e.hp > 0) return;
    this.score += STATS[e.kind as keyof typeof STATS].score;
    this.charge = Math.min(this.pulseCost, this.charge + 1);
    this.emit('kill', e.x, e.y);
    this.drop(e);
  }
}

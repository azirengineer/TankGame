// Đồ hoạ nét: mọi thứ chỉ là đường kẻ một màu trên nền sáng, không tô khối.
import { levelOf } from './levels.ts';
import { svgPath } from './blueprint.ts';
import { decorOf } from './decor.ts';
import type { Game, GameEvent, Shot, Unit } from './game.ts';
import { BLAST_RADIUS, HIDE_RANGE, SHOT_RADIUS } from './game.ts';
import { EFFECTS, EFFECT_TIME, ITEMS, ITEM_COLOR } from './items.ts';
import { SHAPES, themeOf } from './themes.ts';
import type { Shape } from './themes.ts';
import { settings } from './settings.ts';
import { isDragging } from './input.ts';
import { TEAMS } from './modes.ts';
import type { Mode } from './modes.ts';
import { VISION, sightArea } from './vision.ts';
import { drawMinimap } from './minimap.ts';

const canvas = document.getElementById('view') as HTMLCanvasElement;
const g = canvas.getContext('2d')!;
const fog = document.createElement('canvas').getContext('2d')!;
const FOG_SCALE = 0.5; // lớp mờ vẽ nhỏ hơn màn hình cho nhẹ máy
const LINE = 0.055;
export const COLORS = {
  wall: '#22283c', softWall: '#0b7d72',
  mirror: '#1187b0', portal: '#7b3fb5', boost: '#9aa1b5', barrel: '#c5361d', water: '#3a9cc4', bush: '#4d9a3c',
  player: '#c06f00', scout: '#b8307f', gunner: '#5a4bd0', brute: '#c5361d', boss: '#8f1230',
};
export const PLAYER_COLORS = ['#c06f00', '#2a8a2e', '#1c6fc9', '#4a4f5e', '#7b3fb5', '#b8307f'];
/** Chia đội thì xe mang màu của đội. */
export const memberColor = (mode: Mode, index: number, team: number) => (mode === 'team' ? TEAMS[team].color : PLAYER_COLORS[index]);
interface Spark { x: number; y: number; vx: number; vy: number; life: number; color: string }
interface Ring { x: number; y: number; age: number; size: number; shrink?: boolean }
interface Label { x: number; y: number; age: number; text: string }
let sparks: Spark[] = [], rings: Ring[] = [], labels: Label[] = [];
interface Mark { x1: number; y1: number; x2: number; y2: number; age: number }
let marks: Mark[] = []; // vệt bánh khi xe trượt
const wheels = new Map<number, [number, number, number, number]>(); // vị trí hai dải xích ở khung hình trước
const MARK_TIME = 2.6, MAX_MARKS = 500;
let intro = { text: '', left: 0 };
const INTRO_TIME = 2.6;
let shake = 0;
let ground = '#fff'; // màu nền của bản đồ đang vẽ
let view = { scale: 1, left: 0, top: 0 }; // khung hình vừa vẽ, tính bằng px của trang
/** Đổi một điểm trên màn hình thành vị trí trên sân. */
export const toField = (x: number, y: number) => ({ x: (x - view.left) / view.scale - 0.5, y: (y - view.top) / view.scale - 0.5 });
let camera: { x: number; y: number } | null = null;

/** Hiện tên bản đồ một lúc khi vào trận. */
export function showIntro(text: string) { intro = { text, left: INTRO_TIME }; }
export function clearEffects() { marks = []; wheels.clear(); sparks = []; rings = []; labels = []; shake = 0; camera = null; }

export function addEffect(e: GameEvent) {
  const [count, color] = ({
    shoot: [0, ''], hit: [3, COLORS.player], wall: [4, COLORS.softWall], bounce: [3, COLORS.wall], kill: [8, COLORS.scout], hurt: [8, COLORS.player],
    beacon: [8, COLORS.player], pulse: [0, ''], charge: [0, ''], boom: [18, COLORS.barrel], warp: [6, COLORS.portal], pickup: [10, ITEM_COLOR], win: [16, COLORS.player], lose: [16, COLORS.brute],
  } as const)[e.type];
  for (let i = 0; i < count; i++) {
    const a = Math.random() * 7, v = 1.5 + Math.random() * 2;
    sparks.push({ x: e.x, y: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.4, color });
  }
  if (e.item) labels.push({ x: e.x, y: e.y, age: 0, text: ITEMS[e.item].name });
  if (e.type === 'boom') rings.push({ x: e.x, y: e.y, age: 0, size: BLAST_RADIUS });
  if (e.type === 'charge') rings.push({ x: e.x, y: e.y, age: 0, size: 2.2, shrink: true }); // boss đang gồng
  if (e.type === 'pulse') rings.push({ x: e.x, y: e.y, age: 0, size: 4 });
  if (settings.shake && (e.type === 'beacon' || e.type === 'hurt' || e.type === 'lose')) shake = 0.2;
}

/** Vẽ một đường gấp khúc qua các điểm [x, y, x, y, ...]. */
function line(points: number[], closed = false) {
  g.beginPath();
  for (let i = 0; i < points.length; i += 2) g.lineTo(points[i], points[i + 1]);
  if (closed) g.closePath();
  g.stroke();
}
function arc(x: number, y: number, r: number, from = 0, to = Math.PI * 2) {
  g.beginPath(); g.arc(x, y, r, from, to); g.stroke();
}

const paths = new Map<string, Path2D>();
/** Vẽ nét theo đường dẫn SVG, độ dày nét không đổi khi phóng to. */
function shape(d: string, x: number, y: number, size: number, turn: number, width: number) {
  let path = paths.get(d);
  if (!path) paths.set(d, path = new Path2D(d));
  g.save(); g.translate(x, y); g.rotate(turn); g.scale(size, size);
  g.lineWidth = width / size; g.stroke(path);
  g.restore();
}

const floors = new Map<number, Path2D | null>();
/** Mặt sân của bản đồ lớn theo toạ độ bản đồ; null với sân nhỏ hình chữ nhật. */
export function floorPath(map: number) {
  let path = floors.get(map);
  if (path === undefined) { const { floor } = levelOf(map); floors.set(map, path = floor ? new Path2D(svgPath(floor)) : null); }
  return path;
}

/** Mặt sân sáng, nhà và phần ngoài sẫm hơn; khu quanh đèn được tô nhẹ và mỗi khu có tên. */
function drawFloor(game: Game, time: number) {
  const floor = floorPath(game.map);
  if (!floor) return;
  const { labels = [], props = [] } = levelOf(game.map), theme = themeOf(game.map);
  g.save(); g.translate(-0.5, -0.5);
  g.fillStyle = theme.background; g.fill(floor, 'evenodd');
  g.clip(floor, 'evenodd');
  g.globalAlpha = 0.09; g.fillStyle = COLORS.player;
  g.fillRect(game.beacon.x + 0.5 - 3, game.beacon.y + 0.5 - 2.5, 6, 5);
  g.globalAlpha = 0.6; g.fillStyle = theme.ink; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.save(); g.scale(0.02, 0.02); g.font = '700 26px system-ui, sans-serif'; // vẽ chữ to rồi thu nhỏ để nét trên mọi máy
  for (const [text, x, y] of labels) g.fillText(text, x * 50, y * 50);
  g.restore();
  g.globalAlpha = 1;
  g.save(); g.translate(0.5, 0.5); drawWater(game, time); g.restore();
  g.fillStyle = theme.outside!;
  for (const p of props) g.fill(new Path2D(svgPath([p])));
  g.restore();
}

/** Xe nấp trong bụi, chỉ thấy rõ khi xe mình ở gần. */
export function isCovered(game: Game, u: Unit, me: Unit | undefined) {
  return game.hidden(u) && (!me || Math.hypot(u.x - me.x, u.y - me.y) > HIDE_RANGE);
}

function drawWater(game: Game, time: number) {
  const { water } = game.gadgets;
  if (!water.length) return;
  g.save();
  const path = new Path2D(water.map((p) => svgPath([p])).join(''));
  g.globalAlpha = 0.2; g.fillStyle = COLORS.water; g.fill(path);
  g.globalAlpha = 0.55; g.strokeStyle = COLORS.water; g.clip(path);
  for (let y = 0.4; y < game.rows; y += 1.1) for (let i = 0; i < game.cols / 2.6 + 1; i++) {
    const x = ((i * 2.6 + y * 1.7 + time * 0.35) % (game.cols + 2.6)) - 1.8;
    shape(SHAPES.wave, x, y, 0.55, 0, 0.04);
  }
  g.restore();
}

/** Cỏ vẽ đè lên xe: nền xanh nhạt và các khóm lá đung đưa, khóm nào cũng nằm yên một chỗ. */
function drawBushes(game: Game, time: number) {
  const { bushes } = game.gadgets;
  if (!bushes.length) return;
  g.save();
  const floor = floorPath(game.map);
  if (floor) { g.translate(-0.5, -0.5); g.clip(floor, 'evenodd'); g.translate(0.5, 0.5); }
  g.strokeStyle = g.fillStyle = COLORS.bush;
  g.globalAlpha = 0.2; g.beginPath();
  for (const b of bushes) { g.moveTo(b.x + b.r, b.y); g.arc(b.x, b.y, b.r, 0, Math.PI * 2); }
  g.fill();
  g.globalAlpha = 0.9; g.lineWidth = 0.045; g.beginPath();
  for (const b of bushes) for (let i = 0; i < 19; i++) {
    // Rải theo góc vàng để khóm cỏ phủ đều hình tròn.
    const a = i * 2.4, r = b.r * Math.sqrt((i + 0.5) / 19) * 0.95, x = b.x + Math.cos(a) * r, y = b.y + Math.sin(a) * r + 0.12;
    const sway = Math.sin(time * 1.6 + x * 1.3 + y) * 0.05;
    for (const lean of [-0.13, 0, 0.13]) { g.moveTo(x + lean * 0.4, y); g.quadraticCurveTo(x + lean * 0.6, y - 0.16, x + lean + sway, y - (lean ? 0.24 : 0.33)); }
  }
  g.stroke();
  g.restore();
}

/** Nét trang trí theo chủ đề: mờ và mảnh hơn tường để không lẫn với vật cản. */
function drawDecor(map: number, time: number) {
  const theme = themeOf(map), { cols, rows } = levelOf(map);
  g.save();
  g.beginPath(); g.rect(-0.5, -0.5, cols, rows); g.clip();
  g.translate(-0.5, -0.5);
  g.strokeStyle = theme.ink;
  const wrap = (v: number, size: number) => ((v % size) + size) % size;
  decorOf(map).forEach(([name, x, y, size, motion, rate = 1], i) => {
    const turn = motion === 'spin' ? time * rate : motion === 'sway' ? Math.sin(time * rate + i) * 0.09 : motion === 'fall' ? time * rate * 0.5 + i : 0;
    const dx = motion === 'drift' ? wrap(x + 1.5 + time * rate, cols + 3) - 1.5 : motion === 'fall' ? x + Math.sin(time * 0.6 + i) * 0.3 : x;
    const dy = motion === 'fall' ? wrap(y + time * rate, rows + 1) - 0.5 : y;
    g.globalAlpha = motion === 'blink' ? 0.3 + 0.25 * Math.sin(time * rate + i * 1.7) : 0.5;
    shape(SHAPES[name as Shape], dx, dy, size, turn, 0.035);
  });
  g.restore();
}

/** Vật phẩm: hộp vuông xanh lá nhấp nhô, chớp khi sắp biến mất. */
function drawItems(game: Game, time: number) {
  g.strokeStyle = ITEM_COLOR;
  for (const item of game.items) {
    if (item.left < 3 && Math.sin(time * 14) > 0.4) continue;
    const y = item.y + Math.sin(time * 3 + item.id) * 0.05;
    g.strokeRect(item.x - 0.3, y - 0.3, 0.6, 0.6);
    shape(ITEMS[item.kind].icon, item.x, y, 1.05, 0, LINE);
  }
}

/** Khiên quanh xe và các vật phẩm còn tác dụng, vòng cung ngắn dần theo thời gian. */
function drawEffects(p: Unit, time: number) {
  if (p.hp <= 0) return;
  g.strokeStyle = ITEM_COLOR;
  if (p.effects.shield > 0 && (p.effects.shield > 1.5 || Math.sin(time * 16) > 0)) for (let i = 0; i < 3; i++) arc(p.x, p.y, 0.62, time * 2 + i * 2.1, time * 2 + i * 2.1 + 1.6);
  const active = EFFECTS.filter((k) => p.effects[k] > 0);
  active.forEach((k, i) => {
    const x = p.x + (i - (active.length - 1) / 2) * 0.5, y = p.y + 0.95;
    shape(ITEMS[k].icon, x, y, 0.7, 0, 0.045);
    arc(x, y, 0.21, -Math.PI / 2, -Math.PI / 2 + (p.effects[k] / EFFECT_TIME[k]) * Math.PI * 2);
  });
}

/** Mép đầu của sân trên một trục: bám theo xe, nhưng không trôi quá `pad` ra ngoài sân. */
function follow(total: number, board: number, center: number, pad: number) {
  if (board <= total) return (total - board) / 2;
  return Math.min(pad, Math.max(total - board - pad, total / 2 - center));
}

/** Phủ mờ những chỗ ngoài tầm nhìn của mình và đồng đội. */
function drawFog(game: Game, you: number, scale: number, x0: number, y0: number) {
  const w = Math.ceil(canvas.width * FOG_SCALE), h = Math.ceil(canvas.height * FOG_SCALE), k = scale * FOG_SCALE;
  if (fog.canvas.width !== w || fog.canvas.height !== h) { fog.canvas.width = w; fog.canvas.height = h; }
  fog.setTransform(1, 0, 0, 1, 0, 0);
  fog.globalCompositeOperation = 'copy';
  fog.fillStyle = '#39415a60'; fog.fillRect(0, 0, w, h);
  fog.globalCompositeOperation = 'destination-out';
  fog.setTransform(k, 0, 0, k, x0 * FOG_SCALE, y0 * FOG_SCALE);
  for (const eye of game.eyes(you)) {
    const area = sightArea(game.walls, eye.x, eye.y), light = fog.createRadialGradient(eye.x, eye.y, VISION * 0.82, eye.x, eye.y, VISION);
    light.addColorStop(0, '#000'); light.addColorStop(1, '#0000');
    fog.fillStyle = light; fog.beginPath();
    for (let i = 0; i < area.length; i += 2) fog.lineTo(area[i], area[i + 1]);
    fog.fill();
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(fog.canvas, 0, 0, canvas.width, canvas.height);
}

/** foggy: chỉ thấy vùng quanh xe mình và đồng đội. you: số thứ tự xe của mình khi chơi online, -1 khi chơi đơn. */
export function draw(game: Game, time: number, dt: number, you = -1, foggy = false) {
  const dpr = Math.min(2, devicePixelRatio || 1);
  const w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  g.setTransform(1, 0, 0, 1, 0, 0);
  const { cols: COLS, rows: ROWS } = game, theme = themeOf(game.map);
  ground = theme.background;
  g.fillStyle = theme.outside ?? theme.background; g.fillRect(0, 0, w, h);
  const portrait = h > w;
  // Màn hình đủ rộng thì chữ nằm hai bên (khớp với @media trong style.css), sân dùng trọn chiều cao.
  const top = (w / h >= 2.05 ? 4 : 44) * dpr;
  let scale = Math.min(w / (COLS + 0.4), (h - top - 6 * dpr) / ROWS);
  let left = (w - COLS * scale) / 2;
  let y0 = portrait ? top + 20 * dpr : top + (h - top - ROWS * scale) / 2;
  if (settings.follow) {
    const me = game.players[Math.max(0, you)] ?? game.player;
    if (!camera || Math.hypot(me.x - camera.x, me.y - camera.y) > 5) camera = { x: me.x, y: me.y }; // qua cổng thì nhảy theo ngay
    const ease = 1 - Math.exp(-8 * dt);
    camera.x += (me.x - camera.x) * ease; camera.y += (me.y - camera.y) * ease;
    scale = Math.min(h / 7.5, w / 9); // thấy khoảng 7,5 ô theo chiều cao, tối thiểu 9 ô theo chiều ngang
    left = follow(w, COLS * scale, (camera.x + 0.5) * scale, 2.2 * scale); // chừa chỗ để ngón tay không che xe ở góc sân
    y0 = ROWS * scale + 140 * dpr <= h ? 140 * dpr : follow(h, ROWS * scale, (camera.y + 0.5) * scale, 0.5 * scale);
  }
  view = { scale: scale / dpr, left: left / dpr, top: y0 / dpr };
  shake = Math.max(0, shake - dt);
  const s = shake * 0.4;
  g.setTransform(scale, 0, 0, scale, left + scale * (0.5 + (Math.random() - 0.5) * s), y0 + scale * (0.5 + (Math.random() - 0.5) * s));
  g.lineWidth = LINE; g.lineCap = g.lineJoin = 'round';

  drawFloor(game, time);
  drawDecor(game.map, time);
  drawMarks(game, dt);
  drawGadgets(game, time);
  drawWalls(game);
  g.strokeStyle = COLORS.scout;
  for (const p of game.spawns) arc(p.x, p.y, 0.3, time, time + 4.5);
  drawBeacon(game);
  drawItems(game, time);
  const me = game.players[Math.max(0, you)];
  const covered = (u: Unit) => !game.versus && u !== me && u.team !== me?.team && isCovered(game, u, me);
  if (me && me.hp > 0 && isDragging()) drawAim(game, me, memberColor(game.mode, game.players.indexOf(me), me.team));
  for (const e of game.enemies) { g.globalAlpha = covered(e) ? 0.12 : 1; drawEnemy(e, time); }
  game.players.forEach((p, i) => { g.globalAlpha = covered(p) ? 0.06 : 1; drawPlayer(p, time, memberColor(game.mode, i, p.team), i === you); });
  g.globalAlpha = 1;
  drawBushes(game, time);
  for (const p of game.players) drawEffects(p, time);
  for (const shot of game.shots) drawShot(shot, shot.mine ? memberColor(game.mode, shot.owner ?? 0, game.players[shot.owner ?? 0].team) : game.mode === 'boss' ? COLORS.boss : COLORS.scout);
  sparks = sparks.filter((p) => (p.life -= dt) > 0);
  for (const p of sparks) {
    p.x += p.vx * dt; p.y += p.vy * dt;
    g.strokeStyle = p.color; line([p.x, p.y, p.x - p.vx * 0.06, p.y - p.vy * 0.06]);
  }
  rings = rings.filter((r) => (r.age += dt) < (r.shrink ? 0.9 : 0.4));
  for (const r of rings) {
    g.strokeStyle = r.shrink ? COLORS.boss : COLORS.player;
    arc(r.x, r.y, r.shrink ? 0.5 + (1 - r.age / 0.9) * r.size : (r.age / 0.4) * r.size);
  }
  if (foggy) drawFog(game, Math.max(0, you), scale, left + scale * 0.5, y0 + scale * 0.5);
  // Chữ vẽ theo điểm ảnh màn hình để luôn sắc nét.
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.font = `600 ${12 * dpr}px system-ui, sans-serif`;
  game.players.forEach((p, i) => {
    if (!game.names[i] || p.hp <= 0 || covered(p)) return;
    g.fillStyle = memberColor(game.mode, i, p.team);
    g.fillText(game.names[i], left + scale * (p.x + 0.5), y0 + scale * (p.y + 0.5 - (i === you ? 0.95 : 0.72)));
  });
  labels = labels.filter((l) => (l.age += dt) < 1.1);
  g.fillStyle = ITEM_COLOR; g.font = `700 ${15 * dpr}px system-ui, sans-serif`;
  for (const l of labels) {
    g.globalAlpha = Math.min(1, (1.1 - l.age) * 3);
    g.fillText(l.text, left + scale * (l.x + 0.5), y0 + scale * (l.y - 0.2 - l.age * 0.5));
  }
  if (intro.left > 0) {
    intro.left -= dt;
    g.globalAlpha = Math.max(0, Math.min(1, intro.left * 2, (INTRO_TIME - intro.left) * 4));
    g.fillStyle = themeOf(game.map).wall; g.font = `800 ${Math.min(34, innerWidth / 14) * dpr}px system-ui, sans-serif`;
    g.fillText(intro.text, w / 2, y0 > 100 * dpr ? y0 - 18 * dpr : h * 0.24);
  }
  g.globalAlpha = 1;
  if (settings.follow) {
    const x1 = Math.max(-0.5, -left / scale - 0.5), y1 = Math.max(-0.5, -y0 / scale - 0.5);
    const x2 = Math.min(COLS - 0.5, (w - left) / scale - 0.5), y2 = Math.min(ROWS - 0.5, (h - y0) / scale - 0.5);
    drawMinimap(game, you, { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }, time);
  }
}

function drawGadgets(game: Game, time: number) {
  const { boosts, portals, barrels, mirrors } = game.gadgets;
  g.strokeStyle = COLORS.boost; // các mũi tên chạy dọc dải tăng tốc
  for (const b of boosts) {
    const length = Math.hypot(b.x2 - b.x1, b.y2 - b.y1), dx = (b.x2 - b.x1) / length, dy = (b.y2 - b.y1) / length;
    for (let d = (time * 1.2) % 0.6; d < length; d += 0.6) {
      const x = b.x1 + dx * d, y = b.y1 + dy * d;
      line([x - dx * 0.16 - dy * 0.25, y - dy * 0.16 + dx * 0.25, x, y, x - dx * 0.16 + dy * 0.25, y - dy * 0.16 - dx * 0.25]);
    }
  }
  g.strokeStyle = COLORS.portal;
  for (const p of portals) for (const [r, turn] of [[0.45, 1.5], [0.3, -2.2], [0.15, 3]]) arc(p.x, p.y, r, time * turn, time * turn + 4.6);
  for (const b of barrels) {
    g.strokeStyle = COLORS.barrel;
    if (b.timer > 0) { g.globalAlpha = 0.3; g.setLineDash([0.08, 0.12]); arc(b.x, b.y, 0.3); g.setLineDash([]); g.globalAlpha = 1; continue; }
    arc(b.x, b.y, 0.3);
    line([b.x + 0.06, b.y - 0.18, b.x - 0.09, b.y + 0.02, b.x + 0.09, b.y - 0.02, b.x - 0.06, b.y + 0.18]);
  }
  g.strokeStyle = COLORS.mirror; // gương: hai nét song song và trục xoay
  game.mirrorWalls.forEach((w, i) => {
    const m = mirrors[i], nx = ((w.y2 - w.y1) / m.half) * 0.03, ny = ((w.x1 - w.x2) / m.half) * 0.03;
    line([w.x1 + nx, w.y1 + ny, w.x2 + nx, w.y2 + ny, w.x2 - nx, w.y2 - ny, w.x1 - nx, w.y1 - ny], true);
    arc(m.x, m.y, 0.12);
  });
}

function drawWalls(game: Game) {
  g.lineWidth = themeOf(game.map).outside ? 0.13 : 0.09;
  g.strokeStyle = themeOf(game.map).wall;
  if (!themeOf(game.map).outside) g.strokeRect(-0.5, -0.5, game.cols, game.rows);
  for (const w of game.walls) if (w.hp === Infinity) line([w.x1, w.y1, w.x2, w.y2]);
  g.strokeStyle = COLORS.softWall; g.lineWidth = 0.05; // từng viên gạch
  g.beginPath();
  for (const w of game.walls) if (w.hp !== Infinity) {
    const length = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) || 1, dx = (w.x2 - w.x1) / length, dy = (w.y2 - w.y1) / length;
    const x1 = w.x1 + dx * 0.045, y1 = w.y1 + dy * 0.045, x2 = w.x2 - dx * 0.045, y2 = w.y2 - dy * 0.045, nx = -dy * 0.1, ny = dx * 0.1;
    g.moveTo(x1 + nx, y1 + ny); g.lineTo(x2 + nx, y2 + ny); g.lineTo(x2 - nx, y2 - ny); g.lineTo(x1 - nx, y1 - ny); g.closePath();
  }
  g.stroke();
  g.lineWidth = LINE;
}

/** Đạn tròn kèm dư ảnh nhỏ và mờ dần; sắp hết tầm thì cả viên mờ đi. */
function drawShot(shot: Shot, color: string) {
  g.fillStyle = color;
  const fade = Math.min(1, shot.left / 1.5);
  const dot = (x: number, y: number, r: number, alpha: number) => {
    g.globalAlpha = alpha * fade;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  };
  if (settings.trail) shot.trail.forEach((p, i) => {
    const k = (i + 1) / (shot.trail.length + 1);
    dot(p.x, p.y, SHOT_RADIUS * (0.35 + 0.6 * k), 0.45 * k);
  });
  dot(shot.x, shot.y, SHOT_RADIUS, 1);
  g.globalAlpha = 1;
}

function drawBeacon(game: Game) {
  const { x, y, hp, maxHp } = game.beacon, life = Math.max(0, hp / maxHp);
  g.strokeStyle = life > 0.35 ? COLORS.player : COLORS.brute;
  arc(x, y - 0.08, 0.18);
  line([x - 0.1, y + 0.08, x - 0.2, y + 0.32, x + 0.2, y + 0.32, x + 0.1, y + 0.08]);
  if (life > 0) arc(x, y, 0.48, -Math.PI / 2, -Math.PI / 2 + life * Math.PI * 2);
}

/** Hai dải xích hai bên thân; các vạch trượt khi xe chạy. */
function tracks(u: Unit, time: number, outer: number, width: number, half: number) {
  const gap = 0.18, shift = u.moving ? (time * u.speed) % gap : 0;
  for (const side of [-1, 1]) {
    const a = side * outer, b = side * (outer - width);
    line([a, -half, b, -half, b, half, a, half], true);
    for (let y = -half + shift; y < half; y += gap) line([a, y, b, y]);
  }
}

/** Vẽ xong thân thì xoay sang hướng súng để vẽ tháp pháo. */
function turret(u: Unit) { g.rotate(u.angle - u.hull); g.fillStyle = ground; }
/** Nòng súng: khung hẹp tô màu nền để che nét của thân xe nằm dưới. */
function barrel(x: number, from: number, to: number, half: number) {
  g.beginPath(); g.rect(x - half, -to, half * 2, to - from); g.fill(); g.stroke();
}
function dome(r: number) { g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill(); g.stroke(); }

/** Đường ngắm từ đầu nòng tới bức tường đầu tiên hoặc hết tầm đạn. */
function drawAim(game: Game, p: Unit, color: string) {
  const dx = Math.cos(p.angle), dy = Math.sin(p.angle);
  let far = game.shotRange;
  for (const w of game.walls) {
    const ex = w.x2 - w.x1, ey = w.y2 - w.y1, det = dx * ey - dy * ex;
    if (Math.abs(det) < 1e-9) continue;
    const ax = w.x1 - p.x, ay = w.y1 - p.y, along = (ax * ey - ay * ex) / det, part = (ax * dy - ay * dx) / det;
    if (along > 0 && along < far && part >= 0 && part <= 1) far = along;
  }
  if (far < 0.8) return;
  g.save(); g.strokeStyle = color; g.globalAlpha = 0.45; g.lineWidth = 0.035; g.setLineDash([0.12, 0.14]);
  line([p.x + dx * 0.8, p.y + dy * 0.8, p.x + dx * far, p.y + dy * far]);
  g.restore();
}

/** Xe đang trượt thì để lại hai vệt xích, mờ dần rồi mất. */
function drawMarks(game: Game, dt: number) {
  for (const p of game.players) {
    if (!p.skid || p.hp <= 0) { wheels.delete(p.id); continue; }
    const nx = -Math.sin(p.hull) * 0.33, ny = Math.cos(p.hull) * 0.33, old = wheels.get(p.id);
    const now: [number, number, number, number] = [p.x + nx, p.y + ny, p.x - nx, p.y - ny];
    const moved = old ? Math.hypot(now[0] - old[0], now[1] - old[1]) + Math.hypot(now[2] - old[2], now[3] - old[3]) : 0;
    if (old && moved < 0.08) continue; // gộp các bước quá ngắn
    wheels.set(p.id, now);
    if (!old || moved > 2) continue; // vừa bắt đầu trượt, hoặc vừa qua cổng
    marks.push({ x1: old[0], y1: old[1], x2: now[0], y2: now[1], age: 0 }, { x1: old[2], y1: old[3], x2: now[2], y2: now[3], age: 0 });
    if (Math.random() < 0.5) sparks.push({ x: p.x + (Math.random() - 0.5) * 0.6, y: p.y + (Math.random() - 0.5) * 0.6, vx: (Math.random() - 0.5) * 1.5, vy: (Math.random() - 0.5) * 1.5, life: 0.35, color: '#8088a0' });
  }
  marks = marks.filter((m) => (m.age += dt) < MARK_TIME).slice(-MAX_MARKS);
  g.strokeStyle = COLORS.wall; g.lineWidth = 0.12; g.lineCap = 'butt';
  for (const m of marks) { g.globalAlpha = 0.34 * (1 - m.age / MARK_TIME); line([m.x1, m.y1, m.x2, m.y2]); }
  g.globalAlpha = 1; g.lineWidth = LINE; g.lineCap = 'round';
}

function drawPlayer(p: Unit, time: number, color: string, self: boolean) {
  if (p.hp <= 0 || (p.invulnerable > 0 && Math.sin(time * 30) > 0.3)) return;
  g.strokeStyle = color;
  g.save(); g.translate(p.x, p.y); g.rotate(p.hull + Math.PI / 2);
  tracks(p, time, 0.4, 0.13, 0.36);
  line([-0.27, -0.2, -0.15, -0.3, 0.15, -0.3, 0.27, -0.2, 0.27, 0.32, -0.27, 0.32], true);
  turret(p);
  barrel(0, 0.1, 0.66, 0.05);
  dome(0.17);
  g.restore();
  if (p.hp < p.maxHp) healthLine(p, 0.6);
  if (self) line([p.x - 0.12, p.y - 0.82, p.x, p.y - 0.68, p.x + 0.12, p.y - 0.82]); // mũi tên chỉ xe của mình
}

/** Vạch máu dưới hoặc trên xe, chỉ hiện khi đã mất máu. */
function healthLine(u: Unit, dy: number) {
  line([u.x - 0.3, u.y + dy, u.x - 0.3 + 0.6 * (u.hp / u.maxHp), u.y + dy]);
}

function drawEnemy(e: Unit, time: number) {
  g.strokeStyle = COLORS[e.kind as Exclude<Unit['kind'], 'player'>];
  g.save(); g.translate(e.x, e.y); g.rotate(e.hull + Math.PI / 2);
  if (e.stun > 0) g.setLineDash([0.08, 0.12]);
  if (e.kind === 'scout') { // trinh sát: nhỏ, mũi nhọn
    tracks(e, time, 0.32, 0.1, 0.27);
    line([0, -0.32, 0.22, -0.08, 0.22, 0.28, -0.22, 0.28, -0.22, -0.08], true);
    turret(e);
    barrel(0, 0.05, 0.54, 0.035);
    dome(0.11);
  } else if (e.kind === 'gunner') { // pháo thủ: tháp hình thoi, hai nòng
    tracks(e, time, 0.38, 0.11, 0.34);
    line([-0.27, -0.24, 0.27, -0.24, 0.27, 0.32, -0.27, 0.32], true);
    turret(e);
    for (const x of [-0.075, 0.075]) barrel(x, 0.05, 0.6, 0.03);
    line([0, -0.18, 0.17, 0, 0, 0.18, -0.17, 0], true); g.fill(); g.stroke();
  } else if (e.kind === 'boss') { // boss: thân tám cạnh, ba nòng, tháp hai vòng
    tracks(e, time, 0.62, 0.17, 0.54);
    line([-0.24, -0.5, 0.24, -0.5, 0.42, -0.3, 0.42, 0.34, 0.24, 0.52, -0.24, 0.52, -0.42, 0.34, -0.42, -0.3], true);
    turret(e);
    for (const side of [-1, 1, 0]) { g.save(); g.rotate(side * 0.18); barrel(side * 0.12, 0.2, side ? 0.82 : 0.95, 0.045); g.restore(); }
    dome(0.3); dome(0.15);
  } else { // hạng nặng: thân to, tháp vuông, nòng dày
    tracks(e, time, 0.45, 0.15, 0.42);
    line([-0.3, -0.32, 0.3, -0.32, 0.3, 0.4, -0.3, 0.4], true);
    turret(e);
    barrel(0, 0.1, 0.64, 0.075);
    line([-0.18, -0.18, 0.18, -0.18, 0.18, 0.18, -0.18, 0.18], true); g.fill(); g.stroke();
  }
  g.restore();
  if (e.hp > 0 && e.hp < e.maxHp) healthLine(e, e.kind === 'boss' ? -0.95 : -0.6);
}

// Bản đồ gồm các đoạn tường mảnh, nghiêng góc nào cũng được.
// Mỗi đoạn là [x1, y1, x2, y2]; sân rộng 17, cao 11, gốc (0, 0) ở góc trên bên trái.
import type { Line } from './geometry.ts';
import { BIG_MAPS } from './bigmaps.ts';
import type { Poly } from './blueprint.ts';

const BRICK = 0.6; // chiều dài một viên gạch
export const LAYER = 0.3; // khoảng cách giữa hai lớp gạch

export const COLS = 17;
export const ROWS = 11;

export type Segment = [number, number, number, number];
/** Vật thể tương tác. Toạ độ giống tường; gương là [x, y, nửa chiều dài, góc đầu (độ), tốc độ xoay (radian/giây)]. */
interface Extras { mirrors?: [number, number, number, number, number][]; portals?: Segment; boosts?: Segment[]; barrels?: [number, number][] }
/** Tường gạch bắn vỡ được; số cuối là số lớp, bỏ trống thì sân nhỏ 2 lớp, bản đồ lớn 3 lớp. */
export type Bricks = [x1: number, y1: number, x2: number, y2: number, layers?: number];
interface Walls extends Extras { solid: Segment[]; soft: Bricks[] }
export interface Level extends Walls {
  cols: number; rows: number;
  lamp: [number, number]; starts: [number, number][]; spawns: [number, number][]; // starts: chỗ các người chơi, quanh ngọn đèn
  floor?: Poly[]; props?: Poly[]; // chỉ có ở bản đồ lớn: ranh giới mặt sân và vật cản nhỏ
  labels?: [string, number, number][]; // tên từng khu
  water?: Poly[]; bushes?: [x: number, y: number, r: number][]; // sông làm xe chậm lại; vùng cỏ để trốn
}
export interface Wall extends Line { hp: number } // tường cứng có hp = Infinity

/** Đường gấp khúc qua các điểm x, y, x, y, ... */
function path(...p: number[]): Segment[] {
  const result: Segment[] = [];
  for (let i = 0; i + 3 < p.length; i += 2) result.push([p[i], p[i + 1], p[i + 2], p[i + 3]]);
  return result;
}
/** Cung tròn quanh ngọn đèn, góc tính bằng độ, ghép từ các đoạn thẳng ngắn. */
function arc(radius: number, from: number, to: number): Segment[] {
  const n = Math.max(1, Math.round((to - from) / 13)), points: number[] = [];
  for (let i = 0; i <= n; i++) {
    const a = ((from + ((to - from) * i) / n) * Math.PI) / 180;
    points.push(8.5 + Math.cos(a) * radius, 5.5 + Math.sin(a) * radius);
  }
  return path(...points);
}

/** Cánh tay xoắn ra xa dần quanh ngọn đèn. */
function spiral(from: number): Segment[] {
  const points: number[] = [];
  for (let i = 0; i <= 8; i++) {
    const a = ((from + (110 * i) / 8) * Math.PI) / 180, r = 2.2 + (2.1 * i) / 8;
    points.push(8.5 + Math.cos(a) * r, 5.5 + Math.sin(a) * r);
  }
  return path(...points);
}

const SMALL_MAPS: Walls[] = [
  { // chữ L, chữ T và hai vách nghiêng
    solid: [...path(3, 1, 3, 4, 5, 4), [10, 5, 10, 7], [9, 7, 15.5, 7], [12, 1.5, 15, 4], [3, 9, 6, 7]],
    soft: [[7, 4, 10, 4], [7, 4, 7, 7]],
    mirrors: [[7.5, 1.7, 0.9, 20, 0.9]],
    barrels: [[5.2, 2.2], [13, 9]],
  },
  { // chong chóng nghiêng
    solid: [[5, 3.2, 7.8, 2.2], [11, 2.2, 12.2, 5], [12.2, 7.4, 10, 9], [5.8, 9, 4.6, 6.2],
      [1.5, 4, 3.5, 2], [13.5, 1.5, 15.5, 3.5], [15.5, 7, 13.5, 9], [1.5, 7, 3, 9.5]],
    soft: [[7, 4.5, 7, 7], [10, 4, 10, 6.5]],
    mirrors: [[3.2, 5.2, 0.9, 0, 1.2], [13.8, 5.8, 0.9, 90, 1.2]],
    barrels: [[8.5, 1], [7.2, 10.3]],
  },
  { // zíc zắc
    solid: [...path(2, 3, 4, 1.8, 6, 3.4, 7.5, 2.4), ...path(10, 2, 12, 3.6, 14.5, 2.2),
      ...path(2, 8, 4, 6.6, 6, 8.2), ...path(11, 8.8, 13, 7, 15, 8.6)],
    soft: [[6.8, 4.2, 6.8, 7], [10.2, 4.2, 10.2, 7]],
    portals: [1.2, 5.5, 15.8, 5.5],
    boosts: [[6.5, 9.8, 10.5, 9.8], [7, 1, 10, 1]],
    barrels: [[4, 5], [13, 5.2]],
  },
  { // pháo đài hình thoi
    solid: [...path(6.5, 2.955, 8.5, 1.5, 10.5, 2.955), ...path(12.2, 4.19, 14, 5.5, 12.2, 6.81),
      ...path(10.5, 8.045, 8.5, 9.5, 6.5, 8.045), ...path(4.8, 6.81, 3, 5.5, 4.8, 4.19),
      [1.5, 2.5, 3, 1.2], [14, 9.8, 15.5, 8.5]],
    soft: [[6.5, 2.955, 4.8, 4.19], [12.2, 6.81, 10.5, 8.045], [9.1, 3.6, 10.9, 5], [7.9, 7.4, 6.1, 6]],
    portals: [2.2, 8.6, 14.8, 2.4],
    barrels: [[4.9, 2.6], [12.1, 8.4]],
  },
  { // bốn dấu X xoay lệch nhau
    solid: [[3, 2, 5, 4], [3, 4, 5, 2], [11.6, 2.5, 14.4, 3.5], [12.5, 4.4, 13.5, 1.6],
      [2.6, 7.5, 5.4, 8.5], [3.5, 9.4, 4.5, 6.6], [12, 7, 14, 9], [12, 9, 14, 7]],
    soft: path(8.5, 3.3, 10.7, 5.5, 8.5, 7.7, 6.3, 5.5, 8.5, 3.3),
    boosts: [[1.5, 5.5, 5, 5.5], [12, 5.5, 15.5, 5.5]],
    barrels: [[8.5, 1.2], [10.2, 10]],
  },
  { // đấu trường vòng cung
    solid: [...arc(4, 20, 70), ...arc(4, 110, 160), ...arc(4, 200, 250), ...arc(4, 290, 340),
      [6.3, 4.3, 5.9, 6.7], [10.7, 4.3, 11.1, 6.7],
      [1.5, 3, 3.2, 1.5], [13.8, 9.5, 15.5, 8], [1.5, 8, 3.2, 9.5], [13.8, 1.5, 15.5, 3]],
    soft: [...arc(4, 70, 110), ...arc(4, 250, 290)],
    mirrors: [[4.5, 5.5, 0.9, 0, 0.8], [12.5, 5.5, 0.9, 90, 0.8]],
    portals: [1.2, 5.5, 15.8, 5.5],
  },
  { // phòng gương
    solid: [[1.5, 5.5, 3, 5.5], [14, 5.5, 15.5, 5.5], [5.6, 4.4, 5.6, 6.6], [11.4, 4.4, 11.4, 6.6]],
    soft: path(7, 4, 10, 4, 10, 7, 7, 7, 7, 4),
    mirrors: [[4, 3, 1.3, 0, 0.8], [13, 3, 1.3, 45, -0.8], [4, 8, 1.3, 90, -0.8], [13, 8, 1.3, 135, 0.8], [8.5, 1.6, 0.9, 0, 1.5]],
  },
  { // đường đua
    solid: [...path(3, 4.5, 3, 2.5, 7, 2.5), ...path(10, 2.5, 14, 2.5, 14, 4.5), ...path(3, 6.5, 3, 8.6, 7, 8.6), ...path(10, 8.6, 14, 8.6, 14, 6.5),
      [5, 4, 6, 5.2], [11, 7, 12, 5.8]],
    soft: [[7, 2.5, 10, 2.5], ...path(7, 4, 10, 4, 10, 7, 7, 7, 7, 4)],
    boosts: [[3, 1.2, 14, 1.2], [3, 9.8, 14, 9.8], [1.2, 3, 1.2, 8], [15.8, 3, 15.8, 8]],
    barrels: [[5, 7], [12, 4]],
  },
  { // kho năng lượng: bình nổ dây chuyền
    solid: [[2, 3.5, 5, 3.5], [12, 7.5, 15, 7.5], [3.5, 7, 5.5, 9], [11.5, 2, 13.5, 4]],
    soft: [[6.5, 3.5, 6.5, 7.5], [10.5, 3.5, 10.5, 7.5]],
    barrels: [[3.5, 2.2], [5.1, 5.2], [3.6, 5.6], [2.2, 6], [11.9, 5.8], [13.4, 5.4], [14.8, 5], [13.5, 8.8]],
  },
  { // tâm bão: ba cánh tay xoắn
    solid: [...spiral(0), ...spiral(120), ...spiral(240)],
    soft: [],
    mirrors: [[3, 2.2, 0.9, 0, 1.3], [14, 8.8, 0.9, 90, 1.3]],
    portals: [2, 8.2, 15, 2.8],
    barrels: [[2.2, 5], [14.8, 6]],
  },
];
export const LEVELS: Level[] = [
  ...SMALL_MAPS.map((l): Level => ({
    ...l, cols: COLS, rows: ROWS, lamp: [8.5, 5.5], starts: [[8.5, 8.5], [8.5, 2.5], [4.5, 5.5], [12.5, 5.5]],
    spawns: [[0.5, 0.5], [16.5, 0.5], [0.5, 10.5], [16.5, 10.5]],
  })),
  ...BIG_MAPS,
];
export const LEVEL_COUNT = LEVELS.length;
/** Mỗi lượt chơi đi lần lượt các bản đồ trong một nhóm; first là số thứ tự của bản đồ đầu nhóm. */
export const GROUPS = [
  { name: 'Bản đồ lớn', first: SMALL_MAPS.length + 1, count: BIG_MAPS.length },
  { name: 'Sân nhỏ', first: 1, count: SMALL_MAPS.length },
];
export const levelOf = (map: number) => LEVELS[(map - 1) % LEVEL_COUNT];
/** Toạ độ trong game lệch 0.5 so với bản đồ: mép sân nằm ở -0.5. */
export const place = ([x, y]: [number, number]) => ({ x: x - 0.5, y: y - 0.5 });

export interface Mirror { x: number; y: number; half: number; angle: number; spin: number }
export interface Gadgets { mirrors: Mirror[]; portals: { x: number; y: number }[]; boosts: Line[]; barrels: { x: number; y: number; timer: number }[]; water: Poly[]; bushes: { x: number; y: number; r: number }[] }

export function loadGadgets(level: number): Gadgets {
  const l = levelOf(level);
  return {
    mirrors: (l.mirrors ?? []).map(([x, y, half, degrees, spin]) => ({ x: x - 0.5, y: y - 0.5, half, angle: (degrees * Math.PI) / 180, spin })),
    portals: l.portals ? [{ x: l.portals[0] - 0.5, y: l.portals[1] - 0.5 }, { x: l.portals[2] - 0.5, y: l.portals[3] - 0.5 }] : [],
    boosts: (l.boosts ?? []).map(([a, b, c, d]) => ({ x1: a - 0.5, y1: b - 0.5, x2: c - 0.5, y2: d - 0.5 })),
    barrels: (l.barrels ?? []).map(([x, y]) => ({ x: x - 0.5, y: y - 0.5, timer: 0 })),
    water: (l.water ?? []).map((p) => p.map((v) => v - 0.5)),
    bushes: (l.bushes ?? []).map(([x, y, r]) => ({ x: x - 0.5, y: y - 0.5, r })),
  };
}

export function loadWalls(level: number): Wall[] {
  const { solid, soft } = levelOf(level);
  const walls: Wall[] = solid.map(([a, b, c, d]) => ({ x1: a - 0.5, y1: b - 0.5, x2: c - 0.5, y2: d - 0.5, hp: Infinity }));
  // Tường phá được là các viên gạch xếp so le thành nhiều lớp song song.
  const { floor } = levelOf(level);
  for (const [a, b, c, d, layers = floor ? 3 : 2] of soft) {
    const length = Math.hypot(c - a, d - b), dx = (c - a) / length, dy = (d - b) / length;
    const n = Math.max(1, Math.round(length / BRICK)), size = length / n;
    for (let k = 0; k < layers; k++) {
      const side = (k - (layers - 1) / 2) * LAYER, x = a - 0.5 - dy * side, y = b - 0.5 + dx * side;
      const cuts = k % 2 ? [0, ...Array.from({ length: n }, (_, i) => (i + 0.5) * size), length] : Array.from({ length: n + 1 }, (_, i) => i * size);
      for (let i = 0; i + 1 < cuts.length; i++) walls.push({ x1: x + dx * cuts[i], y1: y + dy * cuts[i], x2: x + dx * cuts[i + 1], y2: y + dy * cuts[i + 1], hp: 1 });
    }
  }
  return walls;
}

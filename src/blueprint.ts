// Dựng bản đồ lớn từ mặt bằng: khoét phòng và hành lang, chừa lại các toà nhà, rồi lần theo ranh giới để ra tường.
// Đỉnh phải là số nguyên, cạnh chỉ ngang, dọc hoặc chéo 45°. Vật cản góc bất kỳ thì dùng `props`.
export type Poly = number[]; // x, y, x, y, ...

/** Hình chữ nhật có thể vát góc: c là độ vát chung hoặc [trên trái, trên phải, dưới phải, dưới trái]. */
export function rect(x1: number, y1: number, x2: number, y2: number, c: number | [number, number, number, number] = 0): Poly {
  const [a, b, d, e] = typeof c === 'number' ? [c, c, c, c] : c;
  return [x1 + a, y1, x2 - b, y1, x2, y1 + b, x2, y2 - d, x2 - d, y2, x1 + e, y2, x1, y2 - e, x1, y1 + a];
}
/** Hộp xoay góc bất kỳ quanh tâm. */
export function box(x: number, y: number, w: number, h: number, degrees = 0): Poly {
  const a = (degrees * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return [[-w, -h], [w, -h], [w, h], [-w, h]].flatMap(([p, q]) => [x + (p * c - q * s) / 2, y + (p * s + q * c) / 2]);
}
/** Đa giác đều, dùng cho bồn nước, tháp. */
export function ngon(x: number, y: number, r: number, n: number, degrees = 0): Poly {
  return Array.from({ length: n }, (_, i) => ((degrees + (i * 360) / n) * Math.PI) / 180).flatMap((a) => [x + Math.cos(a) * r, y + Math.sin(a) * r]);
}
export function flip(p: Poly, width: number | null, height: number | null): Poly {
  return p.map((v, i) => (i % 2 ? (height === null ? v : height - v) : width === null ? v : width - v));
}

/** Dải cong mềm đi qua các điểm, dày w, hai đầu bo tròn: dùng cho đá và sông. */
export function bend(points: number[], w: number): Poly {
  const n = points.length / 2, at = (i: number) => { const k = Math.max(0, Math.min(n - 1, i)); return [points[k * 2], points[k * 2 + 1]]; };
  const mid: number[][] = [];
  for (let i = 0; i < n - 1; i++) for (const t of i === n - 2 ? [0, 0.5, 1] : [0, 0.5]) { // đường cong Catmull-Rom
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    mid.push([0, 1].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3)));
  }
  const left: number[] = [], right: number[] = [], r = w / 2, last = mid.length - 1;
  mid.forEach(([x, y], i) => {
    const p = mid[Math.max(0, i - 1)], q = mid[Math.min(last, i + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const dx = ((q[0] - p[0]) / l) * r, dy = ((q[1] - p[1]) / l) * r;
    if (i === 0) left.push(x - dx * 0.9 - dy * 0.5, y - dy * 0.9 + dx * 0.5);
    left.push(x - dy, y + dx);
    if (i === last) left.push(x + dx * 0.9 - dy * 0.5, y + dy * 0.9 + dx * 0.5);
    if (i === 0) right.unshift(x - dx * 0.9 + dy * 0.5, y - dy * 0.9 - dx * 0.5);
    right.unshift(x + dy, y - dx);
    if (i === last) right.unshift(x + dx * 0.9 + dy * 0.5, y + dy * 0.9 - dx * 0.5);
  });
  return [...left, ...right];
}
/** Các điểm trên một cung tròn, góc tính bằng độ. */
export function arcPoints(x: number, y: number, r: number, from: number, to: number): number[] {
  return Array.from({ length: 5 }, (_, i) => ((from + ((to - from) * i) / 4) * Math.PI) / 180).flatMap((a) => [x + Math.cos(a) * r, y + Math.sin(a) * r]);
}

export function inside(p: Poly, x: number, y: number) {
  let hit = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    if (p[i + 1] > y !== p[j + 1] > y && x < ((p[j] - p[i]) * (y - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) hit = !hit;
  }
  return hit;
}

/**
 * Mỗi ô vuông được chia làm 4 tam giác bởi hai đường chéo, nên cạnh 45° cũng khớp chính xác.
 * rooms là sàn, blocks là nhà đặt lên sàn, inner là phòng và cửa khoét vào trong nhà.
 * Trả về các vòng kín bao quanh phần sàn.
 */
export function carve(cols: number, rows: number, rooms: Poly[], blocks: Poly[] = [], inner: Poly[] = []): Poly[] {
  const open = (x: number, y: number) => inner.some((p) => inside(p, x, y)) || (rooms.some((p) => inside(p, x, y)) && !blocks.some((p) => inside(p, x, y)));
  // Tâm của 4 tam giác: trên, phải, dưới, trái.
  const centers = [[0.5, 1 / 6], [5 / 6, 0.5], [0.5, 5 / 6], [1 / 6, 0.5]];
  const floor = new Map<number, boolean>();
  const at = (i: number, j: number, k: number) => {
    if (i < 0 || j < 0 || i >= cols || j >= rows) return false;
    const key = (j * cols + i) * 4 + k;
    let v = floor.get(key);
    if (v === undefined) floor.set(key, v = open(i + centers[k][0], j + centers[k][1]));
    return v;
  };
  // Cạnh có hướng, sàn luôn ở bên phải.
  const next = new Map<string, [number, number][]>();
  const edge = (right: boolean, left: boolean, x1: number, y1: number, x2: number, y2: number) => {
    if (right === left) return;
    const [a, b, c, d] = right ? [x1, y1, x2, y2] : [x2, y2, x1, y1], key = `${a},${b}`;
    next.set(key, [...(next.get(key) ?? []), [c, d]]);
  };
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
    edge(at(i, j, 0), at(i, j - 1, 2), i, j, i + 1, j);
    edge(at(i - 1, j, 1), at(i, j, 3), i, j, i, j + 1);
    if (i === cols || j === rows) continue;
    const x = i + 0.5, y = j + 0.5;
    edge(at(i, j, 3), at(i, j, 0), i, j, x, y);
    edge(at(i, j, 0), at(i, j, 1), i + 1, j, x, y);
    edge(at(i, j, 1), at(i, j, 2), i + 1, j + 1, x, y);
    edge(at(i, j, 2), at(i, j, 3), i, j + 1, x, y);
  }
  const loops: Poly[] = [];
  for (const [key] of next) while (next.get(key)?.length) {
    const start = key.split(',').map(Number), points: [number, number][] = [];
    let [x, y] = start, dx = 0, dy = 0;
    do {
      const list = next.get(`${x},${y}`)!;
      // Chỗ hai góc chạm nhau thì rẽ phải gắt nhất để hai vòng không dính vào nhau.
      const turn = ([a, b]: [number, number]) => Math.atan2(dx * (b - y) - dy * (a - x), dx * (a - x) + dy * (b - y));
      const pick = list.reduce((m, p, i) => (turn(p) > turn(list[m]) ? i : m), 0);
      const [to] = list.splice(pick, 1);
      const nx = to[0] - x, ny = to[1] - y;
      if (Math.abs(dx * ny - dy * nx) > 1e-9 || points.length === 0) points.push([x, y]);
      [x, y] = to; dx = nx; dy = ny;
    } while (x !== start[0] || y !== start[1]);
    // Bỏ điểm đầu nếu nó nằm giữa một cạnh thẳng.
    const [p, q, r] = [points[points.length - 1], points[0], points[1]];
    if (Math.abs((q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0])) < 1e-9) points.shift();
    loops.push(points.flat());
  }
  return loops;
}
export function edges(p: Poly): [number, number, number, number][] {
  const result: [number, number, number, number][] = [];
  for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length; result.push([p[i], p[i + 1], p[j], p[j + 1]]); }
  return result;
}
export const svgPath = (loops: Poly[]) => loops.map((p) => { let d = ''; for (let i = 0; i < p.length; i += 2) d += `${i ? 'L' : 'M'}${+p[i].toFixed(3)} ${+p[i + 1].toFixed(3)}`; return d + 'Z'; }).join('');

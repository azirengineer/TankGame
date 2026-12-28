// Lưới điểm cách nhau 0.5 để địch tìm đường quanh các bức tường nghiêng.
import type { Wall } from './levels.ts';
import { lineDistance } from './geometry.ts';

interface Link { to: number; length: number; soft: Wall[] }

export class Navigation {
  links: Link[][];
  private w: number;
  private h: number;

  /** from: một chỗ chắc chắn đi được; điểm nào không tới được từ đó (như trong lòng nhà) thì bỏ. */
  constructor(walls: Wall[], clearance: number, cols: number, rows: number, from: { x: number; y: number }) {
    const W = this.w = cols * 2 - 1, H = this.h = rows * 2 - 1;
    this.links = Array.from({ length: W * H }, () => []);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [-1, 1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || nx >= W || ny >= H) continue;
        const step = { x1: x / 2, y1: y / 2, x2: nx / 2, y2: ny / 2 };
        const near = walls.filter((w) => Math.min(w.x1, w.x2) < Math.max(step.x1, step.x2) + clearance && Math.max(w.x1, w.x2) > Math.min(step.x1, step.x2) - clearance
          && Math.min(w.y1, w.y2) < step.y2 + clearance && Math.max(w.y1, w.y2) > step.y1 - clearance && lineDistance(w, step) < clearance);
        if (near.some((w) => w.hp === Infinity)) continue;
        const a = y * W + x, b = ny * W + nx, length = Math.hypot(dx, dy) / 2;
        this.links[a].push({ to: b, length, soft: near });
        this.links[b].push({ to: a, length, soft: near });
      }
    }
    const { dist } = this.search(this.nearest(from.x, from.y));
    this.links.forEach((links, node) => { if (dist[node] === Infinity) links.length = 0; });
  }

  position(node: number) { return { x: (node % this.w) / 2, y: Math.floor(node / this.w) / 2 }; }

  /** Điểm gần (x, y) nhất mà xe đứng được. */
  nearest(x: number, y: number) {
    let best = 0, distance = Infinity;
    this.links.forEach((links, node) => {
      if (!links.length) return;
      const p = this.position(node), d = Math.hypot(p.x - x, p.y - y);
      if (d < distance) { distance = d; best = node; }
    });
    return best;
  }

  /**
   * Dijkstra từ một điểm ra toàn sân. Phải phá tường nét đứt thì tốn thêm;
   * `crowd` là chi phí cộng thêm của từng điểm, dùng để tránh chỗ đông xe.
   */
  search(start: number, crowd?: Float64Array) {
    const dist = new Array<number>(this.links.length).fill(Infinity), prev = new Array<number>(this.links.length).fill(-1);
    const heap: [number, number][] = [[0, start]]; // đống nhị phân [chi phí, điểm]
    dist[start] = 0;
    while (heap.length) {
      const [cost, node] = heap[0], last = heap.pop()!;
      if (heap.length) {
        let i = 0;
        for (;;) {
          let child = i * 2 + 1;
          if (child >= heap.length) break;
          if (child + 1 < heap.length && heap[child + 1][0] < heap[child][0]) child++;
          if (heap[child][0] >= last[0]) break;
          heap[i] = heap[child]; i = child;
        }
        heap[i] = last;
      }
      if (cost > dist[node]) continue;
      for (const l of this.links[node]) {
        let next = cost + l.length + (crowd ? crowd[l.to] : 0);
        for (const w of l.soft) if (w.hp > 0) next += 0.6;
        if (next >= dist[l.to]) continue;
        dist[l.to] = next; prev[l.to] = node;
        let i = heap.length;
        while (i > 0 && heap[(i - 1) >> 1][0] > next) { heap[i] = heap[(i - 1) >> 1]; i = (i - 1) >> 1; }
        heap[i] = [next, l.to];
      }
    }
    return { dist, prev };
  }

  /** Các điểm từ sau điểm xuất phát tới đích, theo kết quả của search(). */
  path(prev: number[], goal: number) {
    const result: number[] = [];
    for (let node = goal; prev[node] >= 0; node = prev[node]) result.unshift(node);
    return result;
  }

  /** Chi phí đông đúc quanh các vị trí cho trước. */
  crowd(spots: { x: number; y: number; weight: number }[]) {
    const W = this.w, H = this.h, cost = new Float64Array(W * H);
    for (const s of spots) {
      for (let y = Math.max(0, Math.ceil(s.y * 2 - 2)); y <= Math.min(H - 1, s.y * 2 + 2); y++) {
        for (let x = Math.max(0, Math.ceil(s.x * 2 - 2)); x <= Math.min(W - 1, s.x * 2 + 2); x++) {
          const d = Math.hypot(x / 2 - s.x, y / 2 - s.y);
          if (d < 1) cost[y * W + x] += s.weight * (1.2 - d);
        }
      }
    }
    return cost;
  }
}

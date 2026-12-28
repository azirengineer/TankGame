// Tầm nhìn khi đấu nhau: vùng tròn quanh xe, bị tường che khuất.
import type { Line } from './geometry.ts';

export const VISION = 6; // ô

/** Quãng đường từ (x, y) theo hướng (dx, dy) tới tường gần nhất, tối đa là `range`. */
function reach(walls: Line[], x: number, y: number, dx: number, dy: number, range: number) {
  let best = range;
  for (const w of walls) {
    const ex = w.x2 - w.x1, ey = w.y2 - w.y1, cross = dx * ey - dy * ex;
    if (Math.abs(cross) < 1e-9) continue;
    const t = ((w.x1 - x) * ey - (w.y1 - y) * ex) / cross, u = ((w.x1 - x) * dy - (w.y1 - y) * dx) / cross;
    if (t > 0 && t < best && u >= -1e-6 && u <= 1 + 1e-6) best = t;
  }
  return best;
}

const around = (walls: Line[], x: number, y: number, range: number) => walls.filter((w) =>
  Math.min(w.x1, w.x2) < x + range && Math.max(w.x1, w.x2) > x - range && Math.min(w.y1, w.y2) < y + range && Math.max(w.y1, w.y2) > y - range);

/** Từ `eye` có thấy vật tròn bán kính `size` ở `at` không: chỉ cần lộ tâm hoặc một bên mép. */
export function canSee(walls: Line[], eye: { x: number; y: number }, at: { x: number; y: number }, size = 0) {
  const dx = at.x - eye.x, dy = at.y - eye.y, d = Math.hypot(dx, dy);
  if (d > VISION) return false;
  if (d < 1e-6) return true;
  const near = around(walls, eye.x, eye.y, d);
  return (size ? [0, -size, size] : [0]).some((side) => {
    const tx = dx - (dy / d) * side, ty = dy + (dx / d) * side, length = Math.hypot(tx, ty);
    return reach(near, eye.x, eye.y, tx / length, ty / length, length) >= length - 1e-6;
  });
}

/** Đường viền vùng nhìn thấy, dạng [x, y, x, y, ...]. */
export function sightArea(walls: Line[], x: number, y: number): number[] {
  const near = around(walls, x, y, VISION), angles = Array.from({ length: 150 }, (_, i) => (i * Math.PI * 2) / 150 - Math.PI);
  // Thêm tia sát hai bên các đầu tường để mép bóng sắc nét.
  for (const w of near) for (const [px, py] of [[w.x1, w.y1], [w.x2, w.y2]]) {
    if (Math.hypot(px - x, py - y) < VISION) { const a = Math.atan2(py - y, px - x); angles.push(a - 1e-4, a + 1e-4); }
  }
  return angles.sort((a, b) => a - b).flatMap((a) => {
    const dx = Math.cos(a), dy = Math.sin(a), t = Math.min(VISION, reach(near, x, y, dx, dy, VISION) + 0.06); // thấy cả mặt tường
    return [x + dx * t, y + dy * t];
  });
}

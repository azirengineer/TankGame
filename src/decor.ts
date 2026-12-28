// Vị trí các nét trang trí của một bản đồ. Bản đồ lớn thì rải tự động vào chỗ trống, cả trên mái nhà lẫn mặt sân.
import { inside } from './blueprint.ts';
import { pointDistance } from './geometry.ts';
import { levelOf, loadWalls } from './levels.ts';
import { themeOf } from './themes.ts';
import type { Decor } from './themes.ts';

const cache = new Map<number, Decor[]>();
export function decorOf(map: number): Decor[] {
  const theme = themeOf(map);
  if (!theme.scatter?.length) return theme.decor;
  const known = cache.get(map);
  if (known) return known;
  const l = levelOf(map), walls = loadWalls(map), result: Decor[] = [...theme.decor];
  const busy = [l.lamp, ...(l.barrels ?? []), ...(l.labels ?? []).map(([, x, y]) => [x, y])];
  if (l.portals) busy.push([l.portals[0], l.portals[1]], [l.portals[2], l.portals[3]]);
  let seed = map * 7919;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0, n = 0; i < 1500 && n < 46; i++) {
    const x = 0.8 + random() * (l.cols - 1.6), y = 0.8 + random() * (l.rows - 1.6);
    const [shape, size, motion, rate] = theme.scatter[n % theme.scatter.length];
    if (walls.some((w) => pointDistance(w, x - 0.5, y - 0.5) < size * 0.75 + 0.1)) continue;
    if (l.water?.some((p) => inside(p, x, y)) || l.bushes?.some(([a, b, r]) => Math.hypot(a - x, b - y) < r + 0.6)) continue;
    if (busy.some(([a, b]) => Math.hypot(a - x, b - y) < 1.5) || result.some((d) => Math.hypot(d[1] - x, d[2] - y) < 2.1)) continue;
    result.push([shape, x, y, size, motion, rate]); n++;
  }
  cache.set(map, result);
  return result;
}

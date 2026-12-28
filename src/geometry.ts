export interface Point { x: number; y: number }
export interface Line { x1: number; y1: number; x2: number; y2: number }

export function closestPoint(l: Line, x: number, y: number): Point {
  const dx = l.x2 - l.x1, dy = l.y2 - l.y1;
  const t = Math.max(0, Math.min(1, ((x - l.x1) * dx + (y - l.y1) * dy) / (dx * dx + dy * dy || 1)));
  return { x: l.x1 + dx * t, y: l.y1 + dy * t };
}
export function pointDistance(l: Line, x: number, y: number) {
  const p = closestPoint(l, x, y);
  return Math.hypot(x - p.x, y - p.y);
}
export function crosses(a: Line, b: Line) {
  const side = (l: Line, x: number, y: number) => (l.x2 - l.x1) * (y - l.y1) - (l.y2 - l.y1) * (x - l.x1);
  return side(a, b.x1, b.y1) * side(a, b.x2, b.y2) < 0 && side(b, a.x1, a.y1) * side(b, a.x2, a.y2) < 0;
}
export function lineDistance(a: Line, b: Line) {
  if (crosses(a, b)) return 0;
  return Math.min(pointDistance(a, b.x1, b.y1), pointDistance(a, b.x2, b.y2), pointDistance(b, a.x1, a.y1), pointDistance(b, a.x2, a.y2));
}
/** Góc lệch ngắn nhất từ a tới b, trong khoảng [-π, π]. */
export function angleDiff(a: number, b: number) {
  return Math.atan2(Math.sin(b - a), Math.cos(b - a));
}

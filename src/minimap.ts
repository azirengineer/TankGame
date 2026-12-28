// Bản đồ nhỏ: toàn sân, vị trí các xe và khung hình đang nhìn thấy.
import { floorPath, isCovered } from './render.ts';
import { svgPath } from './blueprint.ts';
import type { Game } from './game.ts';
import { ITEM_COLOR } from './items.ts';
import { themeOf } from './themes.ts';
import { COLORS, memberColor } from './render.ts';

const canvas = document.getElementById('minimap') as HTMLCanvasElement;
const g = canvas.getContext('2d')!;

export function drawMinimap(game: Game, you: number, seen: { x: number; y: number; w: number; h: number }, time: number) {
  const dpr = Math.min(2, devicePixelRatio || 1);
  const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
  if (!w) return;
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const k = w / game.cols, grow = Math.max(1, game.cols / 22); // sân lớn thì phóng to các dấu cho dễ thấy
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, w, h);
  g.setTransform(k, 0, 0, k, k / 2, k / 2);
  const floor = floorPath(game.map), theme = themeOf(game.map);
  if (floor) {
    g.fillStyle = theme.outside!; g.fillRect(-0.5, -0.5, game.cols, game.rows);
    g.save(); g.translate(-0.5, -0.5); g.fillStyle = theme.background; g.fill(floor, 'evenodd'); g.restore();
  }
  if (floor && game.gadgets.water.length) {
    g.save(); g.translate(-0.5, -0.5); g.clip(floor, 'evenodd'); g.translate(0.5, 0.5);
    g.fillStyle = COLORS.water + '55'; g.fill(new Path2D(svgPath(game.gadgets.water))); g.restore();
  }
  g.fillStyle = COLORS.bush + '88';
  for (const b of game.gadgets.bushes) { g.beginPath(); g.arc(b.x, b.y, b.r, 0, Math.PI * 2); g.fill(); }
  g.fillStyle = '#8088a030';
  g.fillRect(seen.x, seen.y, seen.w, seen.h);
  g.lineCap = 'round'; g.lineWidth = 1.2 * dpr / k;
  for (const wall of game.walls) {
    g.strokeStyle = wall.hp === Infinity ? themeOf(game.map).wall : COLORS.softWall;
    g.beginPath(); g.moveTo(wall.x1, wall.y1); g.lineTo(wall.x2, wall.y2); g.stroke();
  }
  for (const m of game.mirrorWalls) { g.strokeStyle = COLORS.mirror; g.beginPath(); g.moveTo(m.x1, m.y1); g.lineTo(m.x2, m.y2); g.stroke(); }
  for (const p of game.gadgets.portals) { g.strokeStyle = COLORS.portal; g.beginPath(); g.arc(p.x, p.y, 0.45, 0, Math.PI * 2); g.stroke(); }
  // Ngọn đèn: vòng tròn, nhấp nháy đỏ khi sắp tắt.
  const low = game.beacon.hp / game.beacon.maxHp <= 0.35;
  g.strokeStyle = low && Math.sin(time * 8) > 0 ? COLORS.brute : COLORS.player;
  g.beginPath(); g.arc(game.beacon.x, game.beacon.y, 0.6 * grow, 0, Math.PI * 2); g.stroke();
  const dot = (x: number, y: number, r: number, color: string) => { g.fillStyle = color; g.beginPath(); g.arc(x, y, r * grow, 0, Math.PI * 2); g.fill(); };
  g.fillStyle = ITEM_COLOR;
  for (const i of game.items) g.fillRect(i.x - 0.45 * grow, i.y - 0.45 * grow, 0.9 * grow, 0.9 * grow);
  const me = game.players[Math.max(0, you)];
  for (const e of game.enemies) if (!isCovered(game, e, me)) dot(e.x, e.y, e.kind === 'boss' ? 1 : 0.5, COLORS[e.kind as Exclude<typeof e.kind, 'player'>]);
  game.players.forEach((p, i) => {
    if (p.hp <= 0) return;
    if (i !== Math.max(0, you)) { dot(p.x, p.y, 0.5, memberColor(game.mode, i, p.team)); return; }
    // Xe của mình: mũi tên theo hướng nòng.
    g.save(); g.translate(p.x, p.y); g.rotate(p.angle); g.scale(grow, grow); g.fillStyle = memberColor(game.mode, i, p.team);
    g.beginPath(); g.moveTo(1.1, 0); g.lineTo(-0.7, 0.75); g.lineTo(-0.7, -0.75); g.fill(); g.restore();
  });
}

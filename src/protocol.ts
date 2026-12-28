// Thông điệp giữa máy chủ và điện thoại, dùng chung cho cả hai phía.
import { EFFECTS } from './items.ts';
import type { Item } from './items.ts';
import type { Game, GameEvent, Kind } from './game.ts';
import { canSee } from './vision.ts';
import type { Member, Mode } from './modes.ts';

export type ClientMessage =
  | { t: 'create'; settings: string; mode: Mode; name: string }
  | { t: 'join'; code: string; name: string }
  | { t: 'me'; name?: string; ready?: boolean; team?: number } // sửa ô của mình trong phòng chờ
  | { t: 'setup'; settings: string; mode: Mode } // chủ phòng đổi kiểu chơi hoặc bản đồ
  | { t: 'start' }
  | { t: 'ping'; at: number }
  | { t: 'input'; angle: number | null; aim?: number | null; throttle: number; fire: boolean; pulse: boolean };
export type ServerMessage =
  | { t: 'lobby'; code: string; you: number; mode: Mode; settings: string; members: Member[] }
  | { t: 'start'; you: number; mode: Mode; settings: string; members: Member[] }
  | { t: 'error'; message: string }
  | { t: 'pong'; at: number }
  | Snapshot;

interface Tank { id: number; kind: Kind; x: number; y: number; a: number; h: number; hp: number; max: number; mv: boolean; sk: boolean; st: number; inv: number; k: number; r: number; b: number[] }
interface Ball { id: number; x: number; y: number; o: number; l: number }
export interface Snapshot {
  t: 'snap'; time: number; players: Tank[]; enemies: Tank[]; shots: Ball[]; soft: string; /* mỗi viên gạch một ký tự */ barrels: number[]; items: Item[];
  beacon: number; charge: number; left: number; score: number; state: Game['state']; win: number; events: GameEvent[];
}

const AWAY = -99;
const round = (n: number) => Math.round(n * 100) / 100;

/** viewer: số thứ tự người nhận. Khi đấu nhau, những gì họ không nhìn thấy thì không gửi đi, để không ai xem trộm được. */
export function takeSnapshot(game: Game, time: number, events: GameEvent[], viewer?: number): Snapshot {
  const all = viewer === undefined || game.seesAll(viewer), eyes = all ? [] : game.eyes(viewer);
  const lit = (at: { x: number; y: number }) => all || eyes.some((e) => canSee(game.walls, e, at));
  const team = all ? -1 : game.players[viewer].team;
  const tank = (u: Game['player']): Tank => ({
    id: u.id, kind: u.kind, x: round(u.x), y: round(u.y), a: round(u.angle), h: round(u.hull), hp: u.hp, max: u.maxHp,
    mv: u.moving, sk: u.skid, st: round(Math.max(0, u.stun)), inv: round(Math.max(0, u.invulnerable)), k: u.kills, r: u.gone ? -1 : round(Math.max(0, u.respawn)),
    b: EFFECTS.map((k) => round(u.effects[k])),
  });
  // Xe bị che: chỉ cho biết còn sống và số lần hạ, đặt ở xa ngoài sân.
  const masked = (u: Game['player']): Tank => ({ ...tank(u), x: AWAY, y: AWAY, a: 0, h: 0, hp: u.hp > 0 ? 1 : 0, mv: false, sk: false, st: 0, inv: 0, b: [0, 0, 0] });
  return {
    t: 'snap', time: Math.round(time), players: game.players.map((p) => (all || p.team === team || game.spots(viewer, p) ? tank(p) : masked(p))), enemies: game.enemies.map(tank),
    shots: game.shots.filter((s) => lit(s) || game.players[s.owner!]?.team === team).map((s) => ({ id: s.id!, x: round(s.x), y: round(s.y), o: s.mine ? s.owner! : -1, l: round(s.left) })),
    items: game.items.map((i) => ({ ...i, x: round(i.x), y: round(i.y), left: round(i.left) })),
    barrels: game.gadgets.barrels.map((b) => round(b.timer)),
    soft: game.softWalls.map((w) => (w.hp > 0 ? 1 : 0)).join(''), beacon: game.beacon.hp, charge: game.charge, left: game.remaining,
    score: game.score, state: game.state, win: game.winner, events: events.filter((e) => e.type === 'win' || e.type === 'lose' || lit(e)).map((e) => ({ ...e, x: round(e.x), y: round(e.y) })),
  };
}

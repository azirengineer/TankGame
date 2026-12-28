import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from '../server/server.ts';
import { Game, KILLS_PER_PLAYER } from '../src/game.ts';
import { takeSnapshot } from '../src/protocol.ts';
import { VISION, canSee, sightArea } from '../src/vision.ts';
import { makeCode } from '../src/rooms.ts';
import { cleanName } from '../src/modes.ts';
import type { Input } from '../src/game.ts';
import { MAP_NAMES, defaultRoom, encodeRoom } from '../src/room.ts';

const idle: Input = { angle: null, throttle: 0, fire: false, pulse: false };
type Any = Record<string, any>;

async function player(port: number) {
  const ws = new WebSocket(`ws://localhost:${port}`), inbox: Any[] = [];
  let wake = () => {}, closed = false;
  ws.onmessage = (e) => { inbox.push(JSON.parse(String(e.data))); wake(); };
  ws.onclose = () => { closed = true; };
  await new Promise((r) => { ws.onopen = r; });
  return {
    ws, isClosed: () => closed, send: (m: unknown) => ws.send(typeof m === 'string' ? m : JSON.stringify(m)),
    async next(match: (m: Any) => boolean): Promise<Any> {
      const until = Date.now() + 5000;
      for (;;) {
        const i = inbox.findIndex(match);
        if (i >= 0) return inbox.splice(0, i + 1)[i];
        if (Date.now() > until) throw new Error('hết giờ chờ tin nhắn');
        await new Promise<void>((r) => { wake = r; setTimeout(r, 200); });
      }
    },
  };
}
const is = (t: string) => (m: Any) => m.t === t;
const settings = encodeRoom(defaultRoom());

test('online: tạo phòng, vào phòng, chỉ chủ phòng bắt đầu, xe của ai người đó lái', async () => {
  const server = await startServer(0);
  try {
    const a = await player(server.port), b = await player(server.port);
    a.send({ t: 'create', settings, mode: 'last' });
    const { code } = await a.next(is('lobby'));
    assert.match(code, /^[2-9A-Z]{5}$/);
    a.send({ t: 'start' }); // một mình thì chưa đấu được
    b.send({ t: 'join', code: code.toLowerCase() });
    assert.equal((await b.next(is('lobby'))).you, 1);
    b.send({ t: 'start' }); b.send('rác'); b.send('null'); b.send({ t: 'input', angle: 'x' });
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(server.lobbies.get(code)!.game, null);
    a.send({ t: 'start' });
    assert.equal((await b.next(is('start'))).you, 1);
    const first = await b.next(is('snap'));
    b.send({ t: 'input', angle: Math.PI, aim: 'x', throttle: 1, fire: true, pulse: false }); // aim hỏng thì bỏ qua
    b.send({ t: 'input', angle: Math.PI, aim: 1.5, throttle: 1, fire: true, pulse: false });
    const later = await b.next((m) => m.t === 'snap' && m.time > first.time + 600);
    assert.ok(later.players[1].x < first.players[1].x - 0.5);
    assert.ok(Math.abs(later.players[1].a - 1.5) < 0.02); // súng ngắm riêng, không theo hướng chạy
    assert.deepEqual([later.players[0].x, later.players[0].y], [first.players[0].x, first.players[0].y]);
    const late = await player(server.port);
    late.send({ t: 'join', code });
    assert.match((await late.next(is('error'))).message, /đang trong trận/);
    a.ws.close(); // chủ phòng rời: người còn lại về phòng chờ và thành chủ phòng
    assert.equal((await b.next(is('lobby'))).you, 0);
    assert.equal((await b.next((m) => m.t === 'snap' && m.state === 'won')).win, 1); // người còn lại thắng
    b.ws.close();
    await new Promise((r) => setTimeout(r, 200));
    assert.equal(server.lobbies.size, 0);
  } finally { server.close(); }
});

test('online: từ chối mã sai, phòng đầy, thiết lập hỏng và người gửi dồn dập', async () => {
  const server = await startServer(0);
  try {
    const host = await player(server.port);
    host.send({ t: 'create', settings, mode: 'coop' });
    const { code } = await host.next(is('lobby'));
    for (let i = 0; i < 5; i++) { const p = await player(server.port); p.send({ t: 'join', code }); await p.next(is('lobby')); }
    const expect = async (m: unknown, pattern: RegExp) => { const p = await player(server.port); p.send(m); assert.match((await p.next(is('error'))).message, pattern); };
    await Promise.all([expect({ t: 'join', code }, /đủ 6/), expect({ t: 'join', code: 'ZZZZZ1' }, /Không tìm thấy/), expect({ t: 'create', settings: 'x' }, /không hợp lệ/)]);
    const flood = await player(server.port);
    for (let i = 0; i < 300; i++) flood.send('{}');
    await new Promise((r) => setTimeout(r, 400));
    assert.ok(flood.isClosed());
  } finally { server.close(); }
});

test('online: phòng chờ báo tên, đội, sẵn sàng; chỉ chủ phòng đổi luật', async () => {
  const server = await startServer(0);
  try {
    const a = await player(server.port), b = await player(server.port), c = await player(server.port);
    a.send({ t: 'create', settings, mode: 'team', name: '  Mèo\n Máy  ' });
    a.send({ t: 'ping', at: 123.5 }); a.send({ t: 'ping', at: 'x' });
    const { code, members } = await a.next(is('lobby'));
    assert.equal((await a.next(is('pong'))).at, 123.5);
    assert.deepEqual(members, [{ name: 'Mèo Máy', team: 0, ready: false }]);
    b.send({ t: 'join', code }); await b.next(is('lobby'));
    c.send({ t: 'join', code, name: 'x'.repeat(50) });
    const full = await c.next(is('lobby'));
    assert.deepEqual(full.members.map((m: Any) => m.team), [0, 1, 0]);
    assert.equal(full.members[1].name, 'Người 1'); assert.equal(full.members[2].name.length, 14);
    b.send({ t: 'setup', settings, mode: 'boss' }); // không phải chủ phòng
    b.send({ t: 'me', ready: true, team: 7 });
    const ready = await a.next((m) => m.t === 'lobby' && m.members[1]?.ready);
    assert.equal(ready.mode, 'team'); assert.equal(ready.members[1].team, 1);
    b.send({ t: 'me', team: 0 }); await a.next((m) => m.t === 'lobby' && m.members[1].team === 0);
    a.send({ t: 'start' }); // cả ba cùng một đội thì chưa đấu được
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(server.lobbies.get(code)!.game, null);
    a.send({ t: 'setup', settings: encodeRoom({ ...defaultRoom(), map: 3 }), mode: 'boss' });
    const boss = await c.next((m) => m.t === 'lobby' && m.mode === 'boss');
    assert.ok(boss.members.every((m: Any) => !m.ready));
    a.send({ t: 'start' });
    assert.equal((await c.next(is('start'))).members.length, 3);
    assert.ok((await c.next(is('snap'))).enemies.some((e: Any) => e.kind === 'boss'));
  } finally { server.close(); }
});

test('máy chủ phát trang game đã đóng gói, không phát tệp khác', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'tang-gac-dem-'));
  mkdirSync(join(folder, 'web/assets'), { recursive: true });
  writeFileSync(join(folder, 'web/index.html'), 'trang'); writeFileSync(join(folder, 'web/assets/a.js'), 'mã'); writeFileSync(join(folder, 'mat.txt'), 'mật');
  const server = await startServer(0, join(folder, 'web')), bare = await startServer(0, join(folder, 'khong-co'));
  try {
    const get = (path: string, port = server.port) => fetch(`http://localhost:${port}${path}`);
    const page = await get('/?room=ABCDE'); assert.equal(await page.text(), 'trang'); assert.match(page.headers.get('content-type')!, /html/);
    const code = await get('/assets/a.js'); assert.equal(await code.text(), 'mã'); assert.match(code.headers.get('cache-control')!, /immutable/);
    for (const path of ['/%2e%2e/mat.txt', '/..%2fmat.txt', '/mat.txt', '/assets']) assert.equal((await get(path)).status, 404);
    assert.equal(await (await get('/', bare.port)).text(), 'ok');
  } finally { server.close(); bare.close(); rmSync(folder, { recursive: true }); }
});

test('máy chủ nén dữ liệu trận đấu', async () => {
  const server = await startServer(0);
  try {
    const a = await player(server.port); a.send({ t: 'create', settings, mode: 'boss' }); await a.next(is('lobby'));
    assert.match(a.ws.extensions, /permessage-deflate/);
    a.send({ t: 'start' }); assert.match((await a.next(is('snap'))).soft, /^[01]+$/);
  } finally { server.close(); }
});

test('mã phòng: máy chủ không bao giờ cấp mã bắt đầu bằng P', () => {
  for (let i = 0; i < 31; i++) { const code = makeCode((n) => i % n, false); assert.match(code, /^[2-9A-Z]{5}$/); assert.notEqual(code[0], 'P'); assert.equal(makeCode((n) => i % n, true)[0], 'P'); }
});

test('tên: bỏ ký tự lạ, cắt ngắn', () => {
  assert.equal(cleanName(' a\u0000\u202eb \t c '), 'a b c'); assert.equal(cleanName(5), ''); assert.equal([...cleanName('🐱'.repeat(20))].length, 14);
});

const duel = (game: Game, i: number, j: number) => { // xe i bắn xe j ở khoảng trống
  const a = game.players[i], b = game.players[j];
  a.x = 1; a.y = 9; a.angle = 0; a.cooldown = 0; b.x = 3; b.y = 9; b.invulnerable = 0; game.shots = [];
  for (let k = 0; k < 30 && b.hp > 0 && game.state === 'playing'; k++) game.update(1 / 60, game.players.map((_, n) => ({ ...idle, fire: n === i })));
};

test('chia đội: không bắn trúng đồng đội, đủ điểm thì cả đội thắng', () => {
  const game = new Game(() => 0.5);
  game.startRoom({ ...defaultRoom(), hp: 1 }, 3, 'team', [0, 1, 0]);
  const [a, b, c] = game.players;
  assert.equal(game.goal, KILLS_PER_PLAYER * 2);
  assert.ok(Math.hypot(a.x - c.x, a.y - c.y) < Math.hypot(a.x - b.x, a.y - b.y));
  duel(game, 0, 2); assert.equal(c.hp, 1); c.x = 8; c.y = 9.8;
  for (let k = 1; k <= game.goal; k++) {
    for (let i = 0; i < 400 && b.hp <= 0; i++) game.update(1 / 60, []);
    assert.ok(b.hp > 0);
    duel(game, k % 2 ? 0 : 2, 1); game.players[k % 2 ? 0 : 2].x = k % 2 ? 6 : 8; game.players[k % 2 ? 0 : 2].y = 9.8;
    assert.equal(game.teamKills(0), k);
  }
  assert.equal(game.state, 'won'); assert.equal(game.winner, 0);
});

test('chia đội: một đội bỏ đi hết thì đội kia thắng', () => {
  const game = new Game(() => 0.5);
  game.startRoom(defaultRoom(), 3, 'team', [0, 1, 1]);
  game.leave(1); game.update(1 / 60, []); assert.equal(game.state, 'playing');
  game.leave(2); game.update(1 / 60, []); assert.equal(game.winner, 0);
});

test('sinh tồn: không hồi sinh, người cuối cùng thắng, cùng gục thì hoà', () => {
  const start = () => { const g = new Game(() => 0.5); g.startRoom({ ...defaultRoom(), hp: 1 }, 3, 'last'); return g; };
  const game = start();
  duel(game, 0, 1); assert.ok(game.players[1].hp <= 0); assert.equal(game.state, 'playing');
  for (let i = 0; i < 1200; i++) game.update(1 / 60, []);
  assert.ok(game.players[1].hp <= 0); assert.equal(game.beacon.hp, game.beacon.maxHp);
  duel(game, 2, 0); assert.equal(game.state, 'won'); assert.equal(game.winner, 2);
  const tie = start(); for (const p of tie.players) p.hp = 0;
  tie.update(1 / 60, []); assert.equal(tie.state, 'won'); assert.equal(tie.winner, -1);
});

test('tầm nhìn: xa, sau tường và trong cỏ thì máy chủ không gửi vị trí; đồng đội chia sẻ tầm nhìn', () => {
  const wall = [{ x1: 2, y1: -1, x2: 2, y2: 1 }], eye = { x: 0, y: 0 };
  assert.ok(canSee([], eye, { x: VISION - 0.1, y: 0 })); assert.ok(!canSee([], eye, { x: VISION + 0.1, y: 0 }));
  assert.ok(!canSee(wall, eye, { x: 4, y: 0 }, 0.3)); assert.ok(canSee(wall, eye, { x: 1.5, y: 0 })); assert.ok(canSee(wall, eye, { x: 4, y: 2.1 }, 0.3));
  const area = sightArea(wall, 0, 0);
  for (let i = 0; i < area.length; i += 2) { const d = Math.hypot(area[i], area[i + 1]); assert.ok(d <= VISION + 1e-6 && (d > 1.9)); if (Math.abs(area[i + 1]) < 0.9 && area[i] > 0) assert.ok(area[i] < 2.1); }

  const game = new Game(() => 0.5);
  game.startRoom(defaultRoom(), 3, 'team', [0, 1, 0]);
  game.walls = []; game.gadgets.bushes = [];
  const [a, b, c] = game.players, put = (u: typeof a, x: number, y: number) => { u.x = x; u.y = y; };
  const seen = (viewer: number, i: number) => takeSnapshot(game, 0, [], viewer).players[i].x > -1;
  put(a, 1, 1); put(b, 12, 1); put(c, 1, 9);
  assert.ok(!seen(0, 1) && !seen(1, 0)); assert.ok(seen(0, 2) && seen(0, 0));
  assert.equal(takeSnapshot(game, 0, [], 0).players[1].hp, 1); // chỉ biết là còn sống
  put(c, 12, 5); assert.ok(seen(0, 1)); // nhờ đồng đội
  c.hp = 0; assert.ok(!seen(0, 1)); c.hp = 4; put(c, 1, 9);
  put(b, 5, 1); assert.ok(seen(0, 1));
  game.gadgets.bushes = [{ x: 5, y: 1, r: 1 }]; b.cooldown = -5; assert.ok(!seen(0, 1));
  b.cooldown = 0.2; assert.ok(seen(0, 1)); // vừa bắn xong
  game.gadgets.bushes = []; game.walls = [{ x1: 3, y1: 0, x2: 3, y2: 3, hp: Infinity }]; assert.ok(!seen(0, 1));
  c.hp = 0; // không nhờ đồng đội
  for (let i = 0; i < 400; i++) { // thấy nhau thì thấy cả hai chiều
    const at = (k: number) => ((i * k) % 97) / 14;
    put(a, at(31), at(17)); put(b, at(53), at(71));
    assert.equal(seen(0, 1), seen(1, 0));
  }
  put(a, 1, 1); put(b, 5, 1);
  const events = [{ type: 'shoot' as const, x: 5, y: 1 }, { type: 'shoot' as const, x: 1, y: 2 }, { type: 'win' as const, x: 5, y: 1 }];
  assert.deepEqual(takeSnapshot(game, 0, events, 0).events.map((e) => e.y), [2, 1]);
  assert.equal(takeSnapshot(game, 0, events).events.length, 3);
  game.shots = [{ id: 1, owner: 1, mine: true, x: 5, y: 2, vx: 1, vy: 0, power: 1, dead: false, left: 5, trail: [] }];
  assert.equal(takeSnapshot(game, 0, [], 0).shots.length, 0); assert.equal(takeSnapshot(game, 0, [], 1).shots.length, 1);
  const last = new Game(() => 0.5); last.startRoom({ ...defaultRoom(), map: 11 }, 3, 'last');
  assert.ok(takeSnapshot(last, 0, [], 0).players[1].x < 0); last.player.hp = 0; assert.ok(takeSnapshot(last, 0, [], 0).players[1].x > -1);
});

test('mọi kiểu chơi, mọi bản đồ: 6 xe xuất phát không sát nhau và không kẹt', () => {
  for (let map = 1; map <= MAP_NAMES.length; map++) for (const mode of ['boss', 'coop', 'team', 'last'] as const) {
    const game = new Game(() => 0.5);
    game.startRoom({ ...defaultRoom(), map }, 6, mode, [0, 1, 0, 1, 0, 1]);
    const units = game.units;
    for (const p of units) for (const o of units) assert.ok(p === o || Math.hypot(p.x - o.x, p.y - o.y) > 1.2, `${mode} bản đồ ${map}`);
    for (const p of game.players) {
      const x = p.x, y = p.y; let far = 0;
      for (let k = 0; k < 8; k++) { p.x = x; p.y = y; for (let i = 0; i < 45; i++) game['roll'](p, (k * Math.PI) / 4, 1 / 60, 1); far = Math.max(far, Math.hypot(p.x - x, p.y - y)); }
      assert.ok(far > 0.4, `kẹt ở ${mode} bản đồ ${map}`); p.x = x; p.y = y;
    }
  }
});

test('săn boss: đuổi theo người chơi, gồng rồi toả đạn, nổi giận gọi lính, hạ boss là thắng', () => {
  const game = new Game(() => 0.5);
  game.startRoom({ ...defaultRoom(), map: 11, hp: 10 }, 2, 'boss');
  const boss = game.boss!, near = () => Math.min(...game.players.map((p) => Math.hypot(boss.x - p.x, boss.y - p.y))), first = near(), seen = new Set<string>();
  assert.equal(boss.maxHp, 50);
  let closest = first;
  for (let i = 0; i < 60 * 60; i++) {
    for (const p of game.players) p.hp = p.maxHp;
    game.update(1 / 60, []); closest = Math.min(closest, near());
    for (const e of game.events) seen.add(e.type); game.events = [];
  }
  assert.ok(closest < 5 && closest < first, `boss tới gần ${closest}`);
  assert.ok(seen.has('charge') && seen.has('pulse')); assert.equal(game.beacon.hp, game.beacon.maxHp);
  game.queue = []; boss.hp = boss.maxHp / 2; for (const p of game.players) p.hp = p.maxHp;
  game.update(1 / 60, []); assert.equal(game.raged, true); assert.ok(game.queue.length >= 2);
  boss.hp = 0; game.update(1 / 60, []); assert.equal(game.state, 'won');
  const lost = new Game(() => 0.5); lost.startRoom(defaultRoom(), 1, 'boss'); lost.player.hp = 0; lost.player.respawn = 5; lost.update(1 / 60, []); assert.equal(lost.state, 'lost');
});

test('hợp tác: đạn không hại đồng đội, còn đồng đội thì hồi sinh, hết người thì thua', () => {
  for (let map = 1; map <= MAP_NAMES.length; map++) {
    const game = new Game(() => 0.5);
    game.startRoom({ ...defaultRoom(), map }, 4, 'coop'); game.spawnTimer = 1e9;
    for (const p of game.players) for (const o of game.players) assert.ok(p === o || Math.hypot(p.x - o.x, p.y - o.y) > 1.2, `màn ${map}`);
    const [a, b] = game.players;
    game.leave(2); game.leave(3);
    a.x = 1; a.y = 10; a.angle = 0; b.x = 2.5; b.y = 10; b.invulnerable = 0;
    for (let i = 0; i < 40; i++) game.update(1 / 60, [{ ...idle, fire: true }, idle]);
    assert.equal(b.hp, b.maxHp);
    b.hp = 0; b.respawn = 0.1;
    for (let i = 0; i < 20; i++) game.update(1 / 60, [idle, idle]);
    assert.equal(b.hp, b.maxHp); assert.ok(game.players[2].hp <= 0);
    a.hp = b.hp = 0; a.respawn = b.respawn = 5;
    game.update(1 / 60, [idle, idle]);
    assert.equal(game.state, 'lost');
  }
});

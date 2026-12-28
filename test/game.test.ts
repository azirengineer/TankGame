import test from 'node:test';
import assert from 'node:assert/strict';
import { BODY_RADIUS, Game, SHOT_RADIUS, SHOT_RANGE } from '../src/game.ts';
import type { Input, Shot } from '../src/game.ts';
import { crosses, pointDistance } from '../src/geometry.ts';
import { FIELDS, decodeRoom, defaultRoom, encodeRoom } from '../src/room.ts';
import { THEMES } from '../src/themes.ts';
import { carve, rect } from '../src/blueprint.ts';
import { GROUPS, LEVELS, LEVEL_COUNT } from '../src/levels.ts';

function seeded(seed: number) {
  return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
}
const idle: Input = { angle: null, throttle: 1, fire: false, pulse: false };
function arena(level = 1, gadgets = false) {
  const game = new Game(seeded(3)); game.startLevel(level); game.spawnTimer = 1e9;
  if (!gadgets) { game.gadgets = { mirrors: [], portals: [], boosts: [], barrels: [], water: [], bushes: [] }; game.setClock(0); }
  return game;
}
function addShot(game: Game, x: number, y: number, vx: number, vy: number): Shot {
  const shot: Shot = { x, y, vx, vy, mine: true, power: 1, dead: false, left: SHOT_RANGE, trail: [] };
  game.shots.push(shot); return shot;
}

test('tường nằm trong sân; cổng địch và người chơi tới được đèn', () => {
  for (let level = 1; level <= LEVEL_COUNT; level++) {
    for (const [x1, y1, x2, y2] of [...LEVELS[level - 1].solid, ...LEVELS[level - 1].soft]) {
      assert.ok(Math.min(x1, y1, x2, y2) >= 0 && Math.max(x1, x2) <= LEVELS[level - 1].cols && Math.max(y1, y2) <= LEVELS[level - 1].rows, `màn ${level}`);
    }
    const game = arena(level), toBeacon = game.navigation.search(game.navigation.nearest(game.beacon.x, game.beacon.y)).dist;
    assert.ok(game.attackSpots.length >= 8, `màn ${level}: quá ít chỗ bắn`);
    for (const p of [...game.spawns, game.player]) {
      assert.ok(Number.isFinite(toBeacon[game.navigation.nearest(p.x, p.y)]), `màn ${level}`);
      assert.ok(game.walls.every((w) => pointDistance(w, p.x, p.y) >= BODY_RADIUS), `màn ${level}: xuất phát sát tường`);
    }
  }
});

test('thân xe có quán tính: lấy đà, trôi rồi dừng, kéo ngược thì chạy lùi, đâm tường thì mất đà', () => {
  const game = arena(), p = game.player, run = (n: number, input: Input) => { for (let i = 0; i < n; i++) game.update(1 / 60, input); };
  game.walls = []; game.gadgets = { mirrors: [], portals: [], boosts: [], barrels: [], water: [], bushes: [] };
  p.x = 3; p.y = 9; p.angle = p.hull = 0;
  run(3, { ...idle, angle: 0, throttle: 1 }); assert.ok(p.pace > 0.3 && p.pace < p.speed * 0.5);
  run(40, { ...idle, angle: 0, throttle: 1 }); assert.ok(Math.abs(p.pace - p.speed) < 0.01);
  const x = p.x; run(1, idle); assert.ok(p.x > x); run(60, idle);
  assert.ok(p.x - x > 0.3 && p.x - x < 1, `trôi ${p.x - x}`); assert.equal(p.pace, 0);
  const rest = p.x; run(30, { ...idle, angle: Math.PI, throttle: 1 });
  assert.ok(p.x < rest - 0.5); assert.ok(Math.abs(p.hull) < 0.01); assert.equal(p.angle, Math.PI); // lùi, súng quay ra sau
  run(120, idle); run(20, { ...idle, angle: Math.PI / 4, throttle: 1 });
  assert.equal(p.angle, Math.PI / 4); run(40, { ...idle, angle: Math.PI / 4, throttle: 1 }); assert.ok(Math.abs(p.hull - Math.PI / 4) < 0.05);
  run(120, { ...idle, angle: Math.PI / 2, throttle: 1 }); assert.ok(Math.abs(p.pace) < 1.5, `còn đà ${p.pace}`);
});

test('đang chạy nhanh mà bẻ hướng gấp thì xe trượt theo đà cũ và để lại vệt, chạy chậm thì không', () => {
  const swing = (throttle: number) => {
    const game = arena(), p = game.player; game.walls = []; game.gadgets = { mirrors: [], portals: [], boosts: [], barrels: [], water: [], bushes: [] };
    p.x = 2; p.y = 9; p.angle = p.hull = 0;
    for (let i = 0; i < 50; i++) game.update(1 / 60, { ...idle, angle: 0, throttle });
    assert.equal(p.skid, false); // chạy thẳng không có vệt
    const x = p.x; let skids = 0;
    for (let i = 0; i < 60; i++) { game.update(1 / 60, { ...idle, angle: -Math.PI / 2 + 0.01, throttle }); skids += +p.skid; }
    assert.equal(p.skid, false); assert.ok(Math.abs(p.slip) < 0.05 && Math.abs(p.hull + Math.PI / 2) < 0.05); // bánh bám lại, đi đúng hướng mới
    return { slide: p.x - x, skids };
  };
  const fast = swing(1), slow = swing(0.25);
  assert.ok(fast.slide > 0.4 && fast.slide < 1.5, `văng ${fast.slide}`); assert.ok(fast.skids >= 8, `${fast.skids} khung`);
  assert.equal(slow.skids, 0); assert.ok(slow.slide < 0.25);
});

test('nòng súng chỉ ngay tới góc bất kỳ rồi bắn đúng hướng đó, thân xe đứng yên khi chỉ ngắm', () => {
  const game = arena(), p = game.player;
  p.x = 1; p.y = 8;
  game.update(1 / 60, { ...idle, angle: 0.3, throttle: 0 });
  assert.equal(p.angle, 0.3); assert.equal(p.hull, -Math.PI / 2);
  assert.deepEqual([p.x, p.y], [1, 8]);
  game.update(1 / 60, { ...idle, fire: true });
  assert.ok(Math.abs(Math.atan2(game.shots[0].vy, game.shots[0].vx) - 0.3) < 1e-9);
});

test('ngắm riêng: xe chạy một hướng, súng chỉ và bắn hướng khác, thôi ngắm thì súng lại theo hướng chạy', () => {
  const game = arena(), p = game.player; game.walls = []; p.x = 6; p.y = 9; p.angle = p.hull = 0;
  for (let i = 0; i < 30; i++) game.update(1 / 60, { ...idle, angle: Math.PI, aim: 0.5, fire: i === 29 });
  assert.ok(p.x < 5.2, `x ${p.x}`); assert.equal(p.angle, 0.5);
  const shot = game.shots.at(-1)!; assert.ok(Math.abs(Math.atan2(shot.vy, shot.vx) - 0.5) < 1e-9);
  game.update(1 / 60, { ...idle, aim: null }); assert.equal(p.angle, 0.5); // đứng yên thì giữ hướng
  game.update(1 / 60, { ...idle, angle: Math.PI, aim: null }); assert.equal(p.angle, Math.PI);
});

test('tường cứng không vỡ, tường gạch hai lớp vỡ dần rồi đạn mới lọt qua', () => {
  const game = arena(), count = game.walls.length;
  addShot(game, 1, 2, 10, 0);
  for (let i = 0; i < 90; i++) game.update(1 / 60, idle);
  assert.equal(game.walls.length, count);
  game.beacon.x = 14;
  let left = count;
  for (let layer = 0; layer < 2; layer++) {
    const s = addShot(game, 5.5, 5, 10, 0);
    for (let i = 0; i < 12; i++) game.update(1 / 60, idle);
    assert.ok(s.dead && game.walls.length < left && game.walls.length >= left - 2, `lớp ${layer}`);
    left = game.walls.length;
  }
  const s = addShot(game, 5.5, 5, 10, 0);
  for (let i = 0; i < 12; i++) game.update(1 / 60, idle);
  assert.ok(!s.dead && s.x > 7); assert.equal(game.walls.length, left);
});

test('đạn dội đúng góc với tường thẳng và tường nghiêng, giữ nguyên tốc độ', () => {
  const game = arena();
  game.walls = [{ x1: 2.5, y1: 0, x2: 2.5, y2: 4, hp: Infinity }, { x1: 9, y1: 9, x2: 13, y2: 5, hp: Infinity }];
  const straight = addShot(game, 1, 2, 10, 0), slanted = addShot(game, 9.5, 7, 10, 0);
  for (let i = 0; i < 15; i++) game.update(1 / 60, idle);
  assert.ok(Math.abs(straight.vx + 10) < 1e-6 && Math.abs(straight.vy) < 1e-6);
  assert.ok(Math.abs(slanted.vx) < 1e-6 && Math.abs(slanted.vy + 10) < 1e-6); // gặp tường 45° thì rẽ 90°
});

test('đạn biến mất sau khi bay hết tầm', () => {
  const game = arena(); game.walls = [];
  addShot(game, 0, 9, 10, 0);
  let x = 0;
  for (let i = 0; i < 90 && game.shots.length; i++) { x = game.shots[0].x; game.update(1 / 60, idle); }
  assert.equal(game.shots.length, 0);
  assert.ok(x > SHOT_RANGE - 0.4 && x <= SHOT_RANGE);
});

test('đạn bay mọi góc không xuyên tường cứng, không ra khỏi sân', () => {
  const random = seeded(77);
  for (let level = 1; level <= LEVEL_COUNT; level++) {
    const game = arena(level, true), solid = game.walls.filter((w) => w.hp === Infinity);
    for (let n = 0; n < 500; n++) {
      const x0 = random() * (game.cols - 1), y0 = random() * (game.rows - 1), a = random() * Math.PI * 2;
      if (solid.some((w) => pointDistance(w, x0, y0) < SHOT_RADIUS)) continue;
      game.walls = [...solid]; game.shots = []; game.events = [];
      const s = addShot(game, x0, y0, Math.cos(a) * 10, Math.sin(a) * 10);
      while (!s.dead) {
        const x1 = s.x, y1 = s.y, bounces = game.events.length;
        game.update(1 / 60, idle);
        assert.ok(s.x > -0.5 && s.y > -0.5 && s.x < game.cols - 0.5 && s.y < game.rows - 0.5);
        assert.ok(Math.abs(Math.hypot(s.vx, s.vy) - 10) < 1e-6);
        // Khung có dội thì đường đi gấp khúc, đoạn nối hai đầu có thể cắt mút tường.
        if (game.events.length === bounces) assert.ok(!solid.some((w) => crosses(w, { x1, y1, x2: s.x, y2: s.y })), `màn ${level}`);
        assert.ok(solid.every((w) => pointDistance(w, s.x, s.y) > 0.03), `màn ${level}: đạn lún vào tường`);
      }
    }
  }
});

for (let level = 1; level <= LEVEL_COUNT; level++) {
  test(`màn ${level}: đứng yên thì thua, địch luôn tìm được đường tới đèn`, () => {
    for (let seed = 1; seed <= 3; seed++) {
      const game = new Game(seeded(level * 10 + seed));
      game.startLevel(level); game.player.hp = 1e9;
      for (let i = 0; i < 60 * 120 && game.state === 'playing'; i++) game.update(1 / 60, idle);
      assert.equal(game.state, 'lost');
    }
  });
  test(`màn ${level}: xe chạy ngẫu nhiên mọi góc không xuyên tường`, () => {
    const random = seeded(99 + level), game = new Game(random);
    game.startLevel(level); game.player.hp = game.beacon.hp = 1e9;
    let angle = 0;
    for (let i = 0; i < 60 * 40 && game.state === 'playing'; i++) {
      if (i % 25 === 0) angle = random() * Math.PI * 2;
      const before = [game.player, ...game.enemies].map((u) => ({ u, x1: u.x, y1: u.y }));
      game.update(1 / 60, { angle, throttle: 1, fire: true, pulse: true });
      for (const { u, x1, y1 } of before) for (const w of game.walls) {
        const warped = Math.hypot(u.x - x1, u.y - y1) > 1 && game.gadgets.portals.length > 0;
        assert.ok(warped || !crosses(w, { x1, y1, x2: u.x, y2: u.y }));
        assert.ok(pointDistance(w, u.x, u.y) >= BODY_RADIUS - 0.03);
      }
    }
  });
}

test('hạ hết địch thì thắng, nâng cấp có tác dụng', () => {
  const game = new Game(seeded(5));
  game.queue = ['scout'];
  for (let i = 0; i < 70; i++) game.update(1 / 60, idle);
  assert.equal(game.enemies.length, 1);
  const e = game.enemies[0], p = game.player;
  p.x = 8; p.y = 9; p.angle = p.hull = 0; e.x = 9.5; e.y = 9; e.stun = 9;
  for (let i = 0; i < 60 && game.state === 'playing'; i++) game.update(1 / 60, { ...idle, fire: true });
  assert.equal(game.state, 'won');
  game.addUpgrade('armor'); game.startLevel(2);
  assert.equal(game.player.hp, 5); assert.equal(game.state, 'playing');
});

test('mã phòng giải ra đúng thiết lập, mã sai bị từ chối', () => {
  const random = seeded(4);
  for (let i = 0; i < 500; i++) {
    const room = defaultRoom();
    for (const f of FIELDS) room[f.key] = f.min + Math.floor(random() * (f.max - f.min + 1));
    room.scout ||= 1;
    const code = encodeRoom(room);
    assert.match(code, /^[0-9A-Z]{8}$/);
    assert.deepEqual(decodeRoom(` ${code.toLowerCase()} `), room);
  }
  const none = { ...defaultRoom(), scout: 0, gunner: 0, brute: 0 };
  for (const bad of ['', 'ABC', 'ZZZZZZZZ', '!!!!!!!!', encodeRoom(none)]) assert.equal(decodeRoom(bad), null);
});

test('phòng tuỳ chỉnh áp dụng đúng thiết lập, màn thường trở lại mặc định', () => {
  const game = new Game(seeded(8));
  game.startRoom({ map: 4, scout: 2, gunner: 1, brute: 3, alive: 2, speed: 3, hp: 7, beacon: 20, range: 15, soft: 1 });
  assert.equal(game.remaining, 6); assert.equal(game.player.hp, 7); assert.equal(game.beacon.hp, 20);
  assert.ok(game.walls.every((w) => w.hp === Infinity));
  game.update(1 / 60, { ...idle, fire: true });
  assert.ok(game.shots[0].left > 14);
  for (let i = 0; i < 600 && game.state === 'playing'; i++) { game.update(1 / 60, idle); assert.ok(game.enemies.length <= 2); }
  game.startLevel(1);
  assert.equal(game.shotRange, SHOT_RANGE); assert.equal(game.enemySpeed, 1); assert.equal(game.maxAlive, 3);
});

test('chạm bắn lúc chưa nạp xong vẫn ra đạn, một chạm chỉ một viên', () => {
  const game = arena(); game.walls = [];
  const ids = new Set<number>();
  const run = (n: number, fire: boolean) => { for (let i = 0; i < n; i++) { game.update(1 / 60, { ...idle, fire }); for (const s of game.shots) ids.add(s.id!); } };
  run(3, true); run(5, false); assert.equal(ids.size, 1);
  run(1, true); run(1, false); assert.equal(ids.size, 1); // còn đang nạp
  run(40, false); assert.equal(ids.size, 2);
});

test('ga nhỏ chạy chậm, và tốc độ không phụ thuộc tần số màn hình', () => {
  const travel = (throttle: number, hz: number) => {
    const game = arena(); game.walls = [];
    const p = game.player; p.x = 1; p.y = 9; p.angle = p.hull = 0;
    for (let i = 0; i < hz; i++) game.update(1 / hz, { ...idle, angle: 0, throttle });
    return p.x - 1;
  };
  // Lấy đà mất chưa tới nửa ô.
  assert.ok(travel(1, 60) > 2.9 && travel(1, 60) < 3.4);
  assert.ok(travel(0.5, 60) > 1.5 && travel(0.5, 60) < 1.7);
  for (const throttle of [0.5, 1]) assert.ok(Math.abs(travel(throttle, 120) - travel(throttle, 60)) < 0.03);
  assert.equal(travel(0, 60), 0);
});

for (let level = 1; level <= LEVEL_COUNT; level++) {
  test(`màn ${level}: xe địch không kẹt lẫn nhau`, () => {
    let total = 0, stuck = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const game = new Game(seeded(seed * 57 + level));
      game.startLevel(level); game.maxAlive = 7; game.player.hp = game.beacon.hp = 1e9;
      const last = new Map<number, { x: number; y: number; at: number; cooldown: number }>();
      for (let i = 0; i < 60 * 45; i++) {
        game.update(1 / 60, idle);
        for (const e of game.enemies) {
          total++;
          const o = last.get(e.id);
          // Có đi hoặc có bắn thì không tính là kẹt.
          if (!o || Math.hypot(e.x - o.x, e.y - o.y) > 0.25 || e.cooldown > o.cooldown + 0.5) last.set(e.id, { x: e.x, y: e.y, at: i, cooldown: e.cooldown });
          else { o.cooldown = e.cooldown; if (i - o.at > 150) stuck++; }
        }
      }
    }
    assert.ok(stuck / total < 0.04, `kẹt ${((stuck / total) * 100).toFixed(1)}% thời gian`);
  });
}

test('vật thể đặt ở chỗ thoáng, không sát ngọn đèn hay chỗ xuất phát', () => {
  for (let level = 1; level <= LEVEL_COUNT; level++) {
    const game = arena(level, true), { portals, barrels } = game.gadgets;
    for (const p of portals) {
      assert.ok(game.walls.every((w) => pointDistance(w, p.x, p.y) > 0.6), `màn ${level}: cổng sát tường`);
      assert.ok(Math.min(p.x, p.y) > 0.1 && p.x < game.cols - 1.1 && p.y < game.rows - 1.1, `màn ${level}: cổng sát mép`);
    }
    for (const b of barrels) assert.ok(Math.hypot(b.x - game.player.x, b.y - game.player.y) > 1.9, `màn ${level}: bình sát xe`);
  }
});

test('gương xoay làm đạn đổi hướng nhưng không cản xe', () => {
  const game = arena(); game.walls = [];
  game.gadgets.mirrors = [{ x: 5, y: 9, half: 1, angle: Math.PI / 4, spin: 0 }]; game.setClock(0);
  const s = addShot(game, 3.5, 9, 10, 0);
  for (let i = 0; i < 12; i++) game.update(1 / 60, idle);
  assert.ok(Math.abs(s.vx) < 1e-6 && Math.abs(s.vy - 10) < 1e-6);
  const p = game.player; p.x = 3.5; p.y = 9; p.angle = p.hull = 0;
  for (let i = 0; i < 60; i++) game.update(1 / 60, { ...idle, angle: 0, throttle: 1 });
  assert.ok(p.x > 6);
});

test('cổng đưa đạn và xe người chơi sang bên kia, không nhảy qua lại liên tục', () => {
  const game = arena(); game.walls = [];
  game.gadgets.portals = [{ x: 3, y: 9 }, { x: 13, y: 2 }];
  const s = addShot(game, 2, 9, 10, 0);
  for (let i = 0; i < 8; i++) game.update(1 / 60, idle);
  assert.ok(s.x > 13 && Math.abs(s.y - 2) < 1e-6 && s.vx === 10);
  const p = game.player; p.x = 2; p.y = 9; p.angle = p.hull = 0;
  for (let i = 0; i < 26; i++) game.update(1 / 60, { ...idle, angle: 0, throttle: 1 });
  assert.ok(p.x >= 13 && Math.abs(p.y - 2) < 1e-6);
  for (let i = 0; i < 60; i++) game.update(1 / 60, idle);
  assert.ok(p.x >= 13);
});

test('bình nổ: nổ dây chuyền, phá tường nét đứt, trúng xe ở gần, rồi có lại', () => {
  const game = arena(); const p = game.player;
  game.walls = [{ x1: 4, y1: 9, x2: 4, y2: 10, hp: 2 }]; game.softWalls = [...game.walls];
  game.gadgets.barrels = [{ x: 3, y: 9, timer: 0 }, { x: 4.5, y: 9, timer: 0 }];
  p.x = 5.8; p.y = 9; p.invulnerable = 0;
  addShot(game, 1.5, 9, 10, 0);
  for (let i = 0; i < 12; i++) game.update(1 / 60, idle);
  assert.ok(game.gadgets.barrels.every((b) => b.timer > 0)); assert.equal(game.walls.length, 0);
  assert.equal(p.hp, p.maxHp - 1);
  for (let i = 0; i < 60 * 13; i++) game.update(1 / 60, idle);
  assert.ok(game.gadgets.barrels.every((b) => b.timer === 0));
});

test('dải tăng tốc làm xe chạy nhanh hơn', () => {
  const travel = (boost: boolean) => {
    const game = arena(); game.walls = [];
    if (boost) game.gadgets.boosts = [{ x1: 0, y1: 9, x2: 12, y2: 9 }];
    game.player.x = 1; game.player.y = 9; game.player.angle = game.player.hull = 0;
    for (let i = 0; i < 60; i++) game.update(1 / 60, { ...idle, angle: 0, throttle: 1 });
    return game.player.x - 1;
  };
  assert.ok(travel(true) > travel(false) * 1.5);
});

test('xe địch bị hạ rơi vật phẩm, xe chạy tới thì nhặt và có tác dụng', () => {
  const game = arena(); game.walls = [];
  game.queue = ['scout', 'scout', 'brute']; game.spawnTimer = 0; game.random = () => 0.3;
  game.update(1 / 60, idle);
  const e = game.enemies[0]; e.x = 3; e.y = 9; e.hp = 1; e.stun = 9; game.spawnTimer = 1e9;
  game.dryKills = 9;
  addShot(game, 1.5, 9, 10, 0);
  for (let i = 0; i < 12; i++) game.update(1 / 60, idle);
  assert.equal(game.items.length, 1); assert.ok(Math.hypot(game.items[0].x - 3, game.items[0].y - 9) < 0.01);
  const p = game.player;
  for (const kind of ['repair', 'lamp', 'shield', 'rapid', 'triple'] as const) {
    p.hp = 1; game.beacon.hp = 5; p.x = 5; p.y = 9; p.angle = p.hull = Math.PI;
    game.items = [{ id: 1, kind, x: 3, y: 9, left: 12 }]; game.events = [];
    for (let i = 0; i < 40; i++) game.update(1 / 60, { ...idle, angle: Math.PI, throttle: 1 });
    assert.equal(game.items.length, 0, kind);
    assert.deepEqual(game.events.filter((x) => x.type === 'pickup').map((x) => x.item), [kind]);
    if (kind === 'repair') assert.equal(p.hp, 3);
    else if (kind === 'lamp') assert.equal(game.beacon.hp, 7);
    else assert.ok(p.effects[kind] > 5);
  }
});

test('khiên chặn đạn, ba tia ra ba viên, bắn nhanh nạp nhanh hơn, vật phẩm tự biến mất', () => {
  const game = arena(); game.walls = [];
  const p = game.player; p.x = 5; p.y = 9; p.invulnerable = 0; p.effects.shield = 6;
  const s = addShot(game, 3.5, 9, 10, 0); s.mine = false;
  for (let i = 0; i < 12; i++) game.update(1 / 60, idle);
  assert.ok(s.dead); assert.equal(p.hp, p.maxHp);
  p.effects.triple = 8;
  game.update(1 / 60, { ...idle, fire: true });
  assert.equal(game.shots.length, 3); assert.ok(Math.abs(p.cooldown - p.reload) < 0.02);
  p.cooldown = 0; p.effects.rapid = 8;
  game.update(1 / 60, { ...idle, fire: true });
  assert.ok(p.cooldown < p.reload * 0.6);
  game.items = [{ id: 1, kind: 'lamp', x: 1, y: 1, left: 12 }];
  for (let i = 0; i < 60 * 12 + 2; i++) game.update(1 / 60, idle);
  assert.equal(game.items.length, 0); assert.deepEqual(p.effects, { shield: 0, rapid: 0, triple: 0 });
});

test('mỗi bản đồ có một chủ đề riêng', () => {
  assert.equal(THEMES.length, LEVEL_COUNT);
  for (const key of ['name', 'background', 'wall'] as const) assert.equal(new Set(THEMES.map((t) => t[key])).size, LEVEL_COUNT);
});

test('dựng mặt bằng: phòng dính nhau thành một, nhà để lại lỗ, cạnh chéo và cửa đúng chỗ', () => {
  const area = (p: number[]) => { let a = 0; for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length; a += p[i] * p[j + 1] - p[j] * p[i + 1]; } return a / 2; };
  const total = (loops: number[][]) => Math.abs(loops.reduce((s, p) => s + area(p), 0));
  assert.deepEqual(carve(9, 9, [rect(1, 1, 4, 4), rect(4, 1, 7, 4)]).map((p) => p.length / 2), [4]);
  assert.equal(total(carve(9, 9, [rect(1, 1, 7, 7, 1)])), 34);
  const house = carve(9, 9, [rect(1, 1, 8, 8)], [rect(3, 3, 6, 6)]);
  assert.equal(house.length, 2); assert.equal(total(house), 40);
  assert.equal(total(carve(9, 9, [rect(1, 1, 8, 8)], [rect(3, 3, 6, 6)], [rect(4, 4, 5, 6)])), 42);
});

test('bản đồ lớn: gần như mọi chỗ trên sân đều tới được, có tên khu và bốn lối ra quân', () => {
  for (const { first, count } of GROUPS.slice(0, 1)) for (let map = first; map < first + count; map++) {
    const game = new Game(seeded(1)); game.startLevel(1, map);
    assert.equal(game.level, 1); assert.ok(game.spawns.length >= 4 && game.cols > 30);
    const nav = game.navigation, open = nav.links.filter((l) => l.length).length;
    assert.ok(open > 1500, `bản đồ ${map}: ${open}`);
    for (const p of [...game.spawns, ...game.starts]) { const q = nav.position(nav.nearest(p.x, p.y)); assert.ok(Math.hypot(q.x - p.x, q.y - p.y) < 0.5, `bản đồ ${map}`); }
  }
});

test('trốn trong cỏ: địch ở xa không ngắm được, lại gần hoặc vừa bắn thì lộ', () => {
  const aims = (grass: boolean, distance: number, fire: boolean) => {
    const game = arena(); game.walls = []; game.beacon.x = 15; game.beacon.y = 1;
    const p = game.player; p.x = 3; p.y = 8; p.angle = -Math.PI / 2; p.cooldown = -5; p.invulnerable = 1e9;
    if (grass) game.gadgets.bushes = [{ x: 3, y: 8, r: 1 }];
    game.queue = ['brute']; game.spawnTimer = 0; game.update(1 / 60, idle);
    const e = game.enemies[0]; e.x = 3 + distance; e.y = 8; e.cooldown = 0.3; e.hunting = true; e.angle = -Math.PI / 2; e.replan = 9; e.path = []; game.spawnTimer = 1e9;
    for (let i = 0; i < 50; i++) { e.x = 3 + distance; e.y = 8; e.cooldown = 0.3; game.update(1 / 60, { ...idle, fire }); }
    return Math.abs(Math.cos(e.angle) + 1) < 0.05; // đã quay hẳn về phía người chơi
  };
  assert.ok(aims(false, 4, false)); assert.ok(!aims(true, 4, false)); assert.ok(aims(true, 1.5, false)); assert.ok(aims(true, 4, true));
});

test('lội sông thì xe chạy chậm lại', () => {
  const travel = (river: boolean) => {
    const game = arena(); game.walls = [];
    if (river) game.gadgets.water = [[0, 7, 14, 7, 14, 10.4, 0, 10.4]];
    game.player.x = 1; game.player.y = 9; game.player.angle = game.player.hull = 0;
    for (let i = 0; i < 60; i++) game.update(1 / 60, { ...idle, angle: 0, throttle: 1 });
    return game.player.x - 1;
  };
  assert.ok(travel(true) < travel(false) * 0.7 && travel(true) > 1);
});

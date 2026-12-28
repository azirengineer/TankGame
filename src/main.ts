import './style.css';
import { App } from '@capacitor/app';
import { Game } from './game.ts';
import { MAX_PLAYERS, MODES, TEAMS, cleanName, isVersus, startProblem, toMode } from './modes.ts';
import type { Mode } from './modes.ts';
import type { UpgradeId } from './game.ts';
import { readInput, resetInput, setupInput } from './input.ts';
import { themeOf } from './themes.ts';
import { GROUPS } from './levels.ts';
import { addEffect, clearEffects, draw, showIntro, toField } from './render.ts';
import { playSound, unlockAudio } from './audio.ts';
import { applySettings, settings } from './settings.ts';
import { decodeRoom, defaultRoom, encodeRoom } from './room.ts';
import type { Room } from './room.ts';
import { guidePanel, lobbyPanel, mapPanel, modePanel, resultPanel, roomPanel, settingsPanel } from './panels.ts';
import { Online, PEER_PATIENCE, SERVER_PATIENCE, SERVER_URL } from './online.ts';
import { hostLink, isPeerCode, joinLink, serverLink } from './links.ts';
import type { OpenLink } from './links.ts';
import type { Lobby } from './online.ts';
import type { ClientMessage } from './protocol.ts';
import { Capacitor } from '@capacitor/core';
import { canFullscreen, editLayout, goFullscreen, isFullscreen, needsHomeScreen, onLeaveFullscreen, stopEditing, toggleFullscreen } from './screen.ts';
import { qrBox, takeRoomFromUrl } from './share.ts';

const $ = (id: string) => document.getElementById(id)!;
const UPGRADES: Record<UpgradeId, [string, string]> = {
  rate: ['Bắn nhanh', 'Nạp đạn nhanh hơn 18%'],
  speed: ['Động cơ khoẻ', 'Di chuyển nhanh hơn'],
  power: ['Đạn nặng', 'Mỗi phát bắn +1 sát thương'],
  armor: ['Giáp dày', '+1 máu tối đa'],
  beacon: ['Đèn bền', 'Ngọn đèn +2 độ bền'],
  pulse: ['Xung nhạy', 'Cần ít hạ gục hơn để nạp xung'],
};
const TABS = { play: 'Chơi', room: 'Tạo phòng', settings: 'Cài đặt', guide: 'Hướng dẫn' };
type Tab = keyof typeof TABS;

function newField() { const g = new Game(); g.startLevel(1, GROUPS[0].first); return g; }
let game = newField();
let running = false;
let endDelay = 0;
let best = Number(localStorage.getItem('best')) || 0;
let firstMap = GROUPS[0].first; // bản đồ bắt đầu của lượt chơi, để Chơi lại đúng bản đồ đã chọn
let activeRoom: Room | null = null; // khác null khi đang chơi phòng tuỳ chỉnh
let goBack: (() => void) | null = null; // nút Back của Android khi đang ở menu
let online: Online | null = null;
let lobby: Lobby | null = null;
let hosting = false; // phòng đang chạy ngay trên máy này
let lobbyView: ReturnType<typeof lobbyPanel> | null = null;
const onlineOptions = { mode: toMode(localStorage.getItem('mode')), name: cleanName(localStorage.getItem('name')), join: (code: string) => connect({ t: 'join', code, name: onlineOptions.name }), pickMap: () => roomMapMenu() };
const room: Room = decodeRoom(localStorage.getItem('room') ?? '') ?? { ...defaultRoom(), map: GROUPS[0].first };

interface Choice { title: string; note?: string; disabled?: boolean; main?: boolean; action: () => void }
function showMenu(title: string, text: string, choices: Choice[], back: (() => void) | null, panel?: HTMLElement) {
  running = false; resetInput(); goBack = back; stopEditing();
  $('menu-title').textContent = title;
  $('menu-text').textContent = text;
  $('tabs').replaceChildren();
  $('panel').replaceChildren(...(panel ? [panel] : []));
  $('panel').scrollTop = 0;
  setChoices(choices);
  document.body.classList.add('in-menu');
  document.body.classList.remove('home');
}
function setChoices(choices: Choice[]) {
  $('choices').replaceChildren(...choices.map((c) => {
    const button = document.createElement('button');
    button.append(c.title);
    button.disabled = c.disabled ?? false;
    button.classList.toggle('main', c.main ?? false);
    if (c.note) { const small = document.createElement('small'); small.textContent = c.note; button.append(small); }
    button.addEventListener('click', () => { unlockAudio(); c.action(); if (running || online) void goFullscreen(); });
    return button;
  }));
}

function play() {
  stopEditing();
  document.body.classList.remove('in-menu');
  (document.activeElement as HTMLElement | null)?.blur();
  resetInput(); running = true;
}
function begin() {
  document.body.classList.toggle('versus', isVersus(game.mode));
  clearEffects();
  const { name } = themeOf(game.map);
  showIntro(online || activeRoom ? name : `Màn ${game.level} · ${name}`);
  endDelay = 1; play();
}
/** Chơi từ một bản đồ rồi đi tiếp trong cùng nhóm; bản đồ thứ n của nhóm khó như màn n. */
function newGame(map = GROUPS[0].first) {
  firstMap = map; activeRoom = null; game = new Game();
  const group = GROUPS.find((o) => map >= o.first && map < o.first + o.count)!;
  startLevel(map - group.first + 1);
}
function startLevel(level: number) {
  const group = GROUPS.find((o) => firstMap >= o.first && firstMap < o.first + o.count)!;
  game.startLevel(level, group.first + ((level - 1) % group.count));
  begin();
}
function playRoom(r: Room, mode: Mode) { activeRoom = { ...r }; game = new Game(); game.startRoom(activeRoom, 1, mode); begin(); }

function mapMenu(text: string, current: number, back: () => void, pick: (map: number) => void) {
  showMenu('Chọn bản đồ', text, [{ title: 'Quay lại', action: back }], back, mapPanel(current, pick));
  $('panel').querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
}
function levelMenu() {
  mapMenu('Chơi từ bản đồ này rồi đi tiếp các bản đồ sau trong nhóm.', firstMap, () => home(), (map) => { unlockAudio(); newGame(map); void goFullscreen(); });
}
function roomMapMenu() {
  mapMenu('', room.map, () => home('room'), (map) => { room.map = map; home('room'); });
}
function saveRoom() {
  localStorage.setItem('room', encodeRoom(room)); localStorage.setItem('mode', onlineOptions.mode); localStorage.setItem('name', onlineOptions.name);
}

// Trong app đã cài thì chỉ có link để chia sẻ khi đã khai báo địa chỉ trang web.
const canShare = !Capacitor.isNativePlatform() || Boolean(import.meta.env.VITE_SITE_URL);
function shareMenu() {
  showMenu('Mở trên điện thoại', 'Quét bằng camera. Nếu là địa chỉ 192.168…, điện thoại phải vào cùng Wi-Fi.',
    [{ title: 'Quay lại', action: () => home() }], () => home(), qrBox());
}

// Chỉ Android cho app tự đóng; iPhone thì vuốt lên, trang web thì đóng tab.
const exitChoice: Choice[] = Capacitor.getPlatform() === 'android' ? [{ title: 'Thoát game', action: () => void App.exitApp() }] : [];

function changeLayout(done: () => void) {
  editLayout(done);
  goBack = () => $('layout-done').click();
}
function settingsMenu(back: () => void) {
  showMenu('Cài đặt', '', [{ title: 'Quay lại', action: back }], back, settingsPanel(() => changeLayout(() => settingsMenu(back))));
}

function home(tab: Tab = 'play') {
  if (online) leaveOnline();
  const toPlay = tab === 'play' ? null : () => home('play');
  if (tab === 'play') {
    showMenu('Tăng Gác Đêm', `Lái xe tăng bảo vệ ngọn đèn, bắn hạ mọi xe tăng địch.${best ? ` Kỷ lục: ${best}` : ''}${needsHomeScreen ? ' Muốn toàn màn hình trên iPhone: bấm Chia sẻ, chọn Thêm vào MH chính.' : ''}`,
      [{ title: 'Chơi', action: () => newGame() }, { title: 'Chọn bản đồ', action: levelMenu }, ...(canShare ? [{ title: 'Mở trên điện thoại', action: shareMenu }] : []), ...exitChoice], toPlay);
  } else if (tab === 'room') {
    showMenu('Tăng Gác Đêm', '', [
      { title: 'Tạo phòng online', action: () => connect({ t: 'create', settings: encodeRoom(room), mode: onlineOptions.mode, name: onlineOptions.name }) },
      { title: 'Đấu với máy', action: () => playRoom(room, onlineOptions.mode === 'boss' ? 'boss' : 'coop') },
    ], toPlay, roomPanel(room, onlineOptions, saveRoom));
  } else {
    showMenu('Tăng Gác Đêm', '', [], toPlay, tab === 'settings' ? settingsPanel(() => changeLayout(() => home('settings'))) : guidePanel());
  }
  document.body.classList.add('home');
  const ids = Object.keys(TABS) as Tab[];
  $('tabs').replaceChildren(...ids.map((id, i) => {
    const button = document.createElement('button');
    button.textContent = TABS[id];
    button.setAttribute('role', 'tab');
    button.setAttribute('aria-selected', String(id === tab));
    button.tabIndex = id === tab ? 0 : -1;
    button.addEventListener('click', () => home(id));
    button.addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!step) return;
      home(ids[(i + step + ids.length) % ids.length]);
      $('tabs').querySelector<HTMLElement>('[aria-selected=true]')!.focus();
    });
    return button;
  }));
}

function leaveOnline() {
  online?.leave(); online = null; lobby = null; lobbyView = null; game = newField();
}

function connect(first: ClientMessage) {
  const failed = (message: string) => {
    leaveOnline();
    showMenu('Chưa vào được phòng', message, [{ title: 'Quay lại', action: () => home('room') }], () => home('room'));
  };
  if (first.t === 'join' && !/^[0-9A-Z]{5}$/i.test(first.code.trim())) { failed('Mã phòng online gồm 5 chữ và số.'); return; }
  // Mã phòng cho biết phòng nằm trên máy của chủ phòng hay trên máy chủ riêng.
  const peer = first.t === 'create' ? !SERVER_URL || settings.peer : first.t === 'join' && isPeerCode(first.code);
  const link: OpenLink | null = !peer ? (SERVER_URL ? serverLink(SERVER_URL) : null) : first.t === 'join' ? joinLink(first.code) : hostLink;
  if (!link) { failed('Không tìm thấy phòng này. Kiểm tra lại mã nhé.'); return; }
  hosting = peer && first.t === 'create';
  activeRoom = null;
  showMenu('Đang kết nối…', '', [{ title: 'Huỷ', action: () => home('room') }], () => home('room'));
  const waiting = online = new Online(link, first, peer ? PEER_PATIENCE : SERVER_PATIENCE, {
    lobby(l) {
      const first = !lobby;
      lobby = l;
      if (first) lobbyMenu(); else refreshLobby();
    },
    start() { game = online!.view; begin(); },
    closed: failed,
  });
  if (!peer) setTimeout(() => { if (online === waiting && !lobby) $('menu-text').textContent = 'Máy chủ đang khởi động, có thể mất khoảng một phút. Bạn chờ chút nhé.'; }, 4000);
}

function startChoice(title: string): Choice {
  const l = lobby!;
  if (l.you !== 0) {
    const { ready } = l.members[l.you];
    return { main: !ready, title: ready ? 'Bỏ sẵn sàng' : 'Sẵn sàng', note: ready ? 'Đợi chủ phòng bắt đầu' : '', action: () => online?.send({ t: 'me', ready: !ready }) };
  }
  const problem = startProblem(l.mode, l.members), others = l.members.slice(1);
  return {
    main: true, title: problem ?? title, disabled: problem !== null,
    note: !problem && others.length ? `${others.filter((m) => m.ready).length}/${others.length} người đã sẵn sàng` : '',
    action: () => online?.send({ t: 'start' }),
  };
}
const leaveChoice: Choice = { get title() { return hosting ? 'Đóng phòng' : 'Rời phòng'; }, action: () => home('room') };

function lobbyChoices(): Choice[] {
  return [startChoice('Bắt đầu'), { title: 'Sao chép mã', action: copyCode }, leaveChoice];
}
function copyCode() {
  const { code } = lobby!, say = (text: string) => { $('menu-text').textContent = text; };
  const read = () => say(`Hãy đọc mã cho bạn bè: ${code}`);
  if (navigator.clipboard) navigator.clipboard.writeText(code).then(() => say('Đã sao chép mã phòng.'), read); else read();
}
const lobbyText = () => `${lobby!.members.length}/${MAX_PLAYERS} người. ${hosting ? 'Phòng chạy trên máy bạn: đừng tắt màn hình hay chuyển app.' : 'Gửi mã này hoặc cho bạn bè quét QR.'}`;

function lobbyMenu() {
  const l = lobby!;
  lobbyView ??= lobbyPanel(onlineOptions.name || l.members[l.you].name, qrBox(l.code), {
    join: (team) => online?.send({ t: 'me', team }),
    rename: (name) => { onlineOptions.name = cleanName(name); saveRoom(); online?.send({ t: 'me', name: onlineOptions.name }); },
    pickMode: () => showMenu('Chọn kiểu chơi', '', [{ title: 'Quay lại', action: lobbyMenu }], lobbyMenu,
      modePanel(lobby!.mode, (mode) => { onlineOptions.mode = mode; setup(lobby!.settings, mode); })),
    pickMap: () => mapMenu('', decodeRoom(lobby!.settings)!.map, lobbyMenu, (map) => { room.map = map; setup(encodeRoom({ ...decodeRoom(lobby!.settings)!, map }), lobby!.mode); }),
  });
  lobbyView.update(l);
  showMenu(`Phòng ${l.code}`, lobbyText(), lobbyChoices(), () => home('room'), lobbyView.element);
}
/** Chủ phòng đổi luật; máy chủ báo lại cho cả phòng. */
function setup(settings: string, mode: Mode) { saveRoom(); online?.send({ t: 'setup', settings, mode }); lobbyMenu(); }

/** Có người ra vào hoặc đổi ô: chỉ làm mới đúng phần đang hiện trên màn hình. */
function refreshLobby() {
  if (lobbyView?.element.isConnected) {
    lobbyView.update(lobby!);
    $('menu-text').textContent = lobbyText();
    setChoices(lobbyChoices());
  } else if ($('panel').querySelector('.result')) setChoices(resultChoices());
}

function resultChoices(): Choice[] { return [startChoice('Chơi lại'), { title: 'Về phòng chờ', action: lobbyMenu }, leaveChoice]; }
function resultTitle() {
  const won = game.state === 'won', mine = game.players[online!.you].team === game.winner;
  if (game.mode === 'boss') return won ? 'Đã hạ được boss!' : 'Cả đội đã gục';
  if (game.mode === 'coop') return won ? 'Thắng rồi!' : 'Đèn đã tắt';
  if (game.winner < 0) return 'Hoà, không ai sống sót';
  if (game.mode === 'team') return mine ? 'Đội bạn thắng!' : `${TEAMS[game.winner].name} thắng`;
  return mine ? 'Bạn sống sót cuối cùng!' : `${game.names[game.winner]} thắng`;
}
function onlineEnded() {
  const score = game.mode === 'team' ? TEAMS.map((t, i) => `${t.name} ${game.teamKills(i)}`).join(' · ') : MODES[game.mode].name;
  showMenu(resultTitle(), score, resultChoices(), () => home('room'), resultPanel(game, online!.you));
}

function fullscreenChoice(menu: () => void): Choice[] {
  if (!canFullscreen) return [];
  return [{ title: isFullscreen() ? 'Thoát toàn màn hình' : 'Toàn màn hình', action: () => { void toggleFullscreen().finally(menu); } }];
}

function onlinePause() {
  online!.sendInput({ angle: null, throttle: 0, fire: false, pulse: false }, performance.now(), true);
  showMenu('Trận vẫn đang tiếp tục', 'Chơi online không tạm dừng được.', [
    { title: 'Chơi tiếp', action: play },
    ...fullscreenChoice(onlinePause),
    { title: 'Cài đặt', action: () => settingsMenu(onlinePause) },
    leaveChoice,
  ], play);
}

function pauseMenu() {
  showMenu('Tạm dừng', `${activeRoom ? 'Phòng tuỳ chỉnh' : `Màn ${game.level}: ${themeOf(game.map).name}`} · ${game.score} điểm`, [
    { title: 'Chơi tiếp', action: play },
    ...fullscreenChoice(pauseMenu),
    { title: 'Cài đặt', action: () => settingsMenu(pauseMenu) },
    { title: 'Về màn hình chính', action: () => home() },
    ...exitChoice,
  ], play);
}
function pause() { if (running) { if (online) onlinePause(); else pauseMenu(); } }

function levelEnded() {
  if (activeRoom) { // phòng tuỳ chỉnh không tính kỷ lục
    const r = activeRoom, won = game.state === 'won';
    const { mode } = game;
    showMenu(won ? 'Thắng rồi!' : mode === 'boss' ? 'Xe của bạn đã gục' : 'Đèn đã tắt', `Phòng ${encodeRoom(r)} · ${game.score} điểm`, [
      { title: 'Chơi lại phòng này', action: () => playRoom(r, mode) },
      { title: 'Sửa phòng', action: () => home('room') },
      { title: 'Về màn hình chính', action: () => home() },
    ], () => home());
    return;
  }
  if (game.score > best) { best = game.score; localStorage.setItem('best', String(best)); }
  if (game.state === 'lost') {
    showMenu('Đèn đã tắt', `Bạn tới màn ${game.level} với ${game.score} điểm. Kỷ lục: ${best}`,
      [{ title: 'Chơi lại', action: () => newGame(firstMap) }, { title: 'Chọn bản đồ', action: levelMenu }, { title: 'Về màn hình chính', action: () => home() }], () => home());
    return;
  }
  const pool = (Object.keys(UPGRADES) as UpgradeId[]).filter((id) => id !== 'pulse' || game.pulseCost > 2);
  const offers = Array.from({ length: 3 }, () => pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  showMenu(`Qua màn ${game.level}!`, 'Chọn một nâng cấp:', offers.map((id) => ({
    title: UPGRADES[id][0], note: UPGRADES[id][1],
    action: () => { game.addUpgrade(id); startLevel(game.level + 1); },
  })), () => { /* phải chọn nâng cấp */ });
}

const shown: Record<string, string> = {};
function setText(id: string, text: string) { if (shown[id] !== text) { shown[id] = text; $(id).textContent = text; } }
function setBar(id: string, part: number, low = false) {
  const bar = $(id);
  bar.style.width = `${Math.round(Math.max(0, Math.min(1, part)) * 100)}%`;
  bar.classList.toggle('low', low);
}
let speed = 0, lastSpot = { x: 0, y: 0 };
/** Vận tốc thật (ô/giây) đo từ quãng đường xe đi được, làm mượt để số không nhảy. */
function measureSpeed(me: { x: number; y: number }, dt: number) {
  const moved = Math.hypot(me.x - lastSpot.x, me.y - lastSpot.y);
  lastSpot = { x: me.x, y: me.y };
  if (dt <= 0 || moved > 1) return; // vừa hồi sinh hoặc sang màn
  speed += (moved / dt - speed) * (1 - Math.exp(-12 * dt));
}
function updateHud(dt: number) {
  const me = game.players[online?.you ?? 0] ?? game.player;
  setText('hp', me.hp <= 0 && game.mode === 'last' ? 'Đã bị loại' : me.hp > 0 || !online ? `Máu ${Math.max(0, me.hp)}/${me.maxHp}` : `Hồi sinh ${Math.ceil(me.respawn)}s`);
  setBar('hp-bar', me.hp / me.maxHp, me.hp / me.maxHp <= 0.35);
  const goal = game.mode === 'boss' ? game.boss ?? { hp: 0, maxHp: 1 } : game.beacon, part = goal.hp / goal.maxHp;
  setText('lamp', game.mode === 'boss' ? `Boss ${Math.round(Math.max(0, part) * 100)}%` : `Đèn ${Math.max(0, goal.hp)}/${goal.maxHp}`);
  setBar('lamp-bar', part, part <= 0.35 && game.mode !== 'boss');
  measureSpeed(me, dt);
  setText('speed', `Tốc độ ${speed.toFixed(1)}`);
  setBar('speed-bar', speed / me.speed);
  setText('level', online ? `Phòng ${lobby?.code ?? ''}` : activeRoom ? 'Phòng' : `Màn ${game.level}`);
  if (isVersus(game.mode)) {
    setText('left', game.mode === 'team' ? `Xanh ${game.teamKills(0)} · Cam ${game.teamKills(1)} / ${game.goal}` : `Còn ${game.players.filter((p) => p.hp > 0).length} người`);
    setText('score', `Bạn hạ ${me.kills}`);
  } else {
    setText('left', `Còn ${online ? online.remaining : game.remaining} địch`);
    setText('score', `${game.score}`);
  }
  const ready = game.charge >= game.pulseCost;
  setText('pulse', ready ? 'Xung!' : `${game.charge}/${game.pulseCost}`);
  $('pulse').classList.toggle('ready', ready);
}

/** Bị loại ở kiểu sinh tồn thì xem tiếp qua xe của người còn sống. */
function watched() {
  const { you } = online!;
  return game.mode === 'last' && game.players[you].hp <= 0 ? Math.max(0, game.players.findIndex((p) => p.hp > 0)) : you;
}

let frames = 0, countedAt = performance.now();
/** FPS trung bình mỗi nửa giây; ping chỉ có khi chơi online. */
function updateStats(now: number) {
  frames++;
  if (now - countedAt < 500) return;
  const fps = Math.round((frames * 1000) / (now - countedAt)), ping = online?.ping;
  frames = 0; countedAt = now;
  setText('fps', `FPS ${fps}`);
  $('fps').classList.toggle('slow', fps < 40);
  setText('ping', online ? `Ping ${ping ?? '…'} ms` : '');
  $('ping').classList.toggle('slow', (ping ?? 0) > 150);
}

const STEP = 1 / 60;
let last = performance.now();
function frame(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const live = online !== null && game === online.view; // trận online chạy cả khi đang mở menu
  if (running || live) {
    if (live) {
      if (running) online!.sendInput(readInput(), now);
      online!.frame(now);
    } else {
      // Tính đúng theo từng khung hình để xe xoay mượt trên cả màn hình 90/120 Hz.
      const steps = Math.ceil(dt / STEP - 0.2);
      for (let i = 0; i < steps; i++) game.update(dt / steps, readInput());
    }
    for (const e of game.events) { addEffect(e); playSound(e.type); }
    game.events.length = 0;
    if (game.state !== 'playing' && endDelay > 0 && (endDelay -= dt) <= 0) { if (live) onlineEnded(); else levelEnded(); }
  }
  updateHud(dt); updateStats(now);
  draw(game, now / 1000, dt, live ? watched() : -1, live && !game.seesAll(online!.you));
  requestAnimationFrame(frame);
}

applySettings();
setupInput(pause, (x, y) => {
  const me = game.players[online?.you ?? 0] ?? game.player, at = toField(x, y), dx = at.x - me.x, dy = at.y - me.y;
  return Math.hypot(dx, dy) < 0.3 ? null : Math.atan2(dy, dx);
});
$('pause').addEventListener('click', pause);
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
void App.addListener('backButton', () => { if (running) pause(); else if (goBack) goBack(); else void App.exitApp(); });
// Trình duyệt chỉ cho phát tiếng sau lần chạm đầu tiên, kể cả khi vào phòng bằng mã QR.
for (const type of ['pointerup', 'keydown']) addEventListener(type, () => { unlockAudio(); if (running) void goFullscreen(); });
onLeaveFullscreen(pause); // vuốt thoát toàn màn hình thì tạm dừng
home();
const invited = takeRoomFromUrl();
if (invited !== null) onlineOptions.join(invited);
requestAnimationFrame(frame);

import type { Input } from './game.ts';
import { settings } from './settings.ts';

const KEYS: Record<string, [number, number]> = {
  ArrowUp: [0, -1], KeyW: [0, -1], ArrowRight: [1, 0], KeyD: [1, 0], ArrowDown: [0, 1], KeyS: [0, 1], ArrowLeft: [-1, 0], KeyA: [-1, 0],
};
const held = new Set<string>();
const TURN_ONLY = 16, FULL_SPEED = 42; // khoảng đẩy cần, tính bằng px
let stick: { angle: number; throttle: number } | null = null;
let tapped = false; // chạm rất nhanh, nhả trước khi game kịp đọc
const DRAG = 14, KNOB = 22, KEEP_AIM = 1000; // px phải kéo mới bắt đầu ngắm; px nút bắn chạy theo tay; ms súng giữ hướng sau khi thả
const MOUSE_START = 8; // px chuột phải di mới ngắm bằng chuột, để người chỉ dùng bàn phím không bị ảnh hưởng
let firePointer = -1, dragAim: number | null = null, keepUntil = 0;
let mouse: { x: number; y: number } | null = null, mouseFire = false, mouseAim: number | null = null, mouseMoved = 0, mouseLast: [number, number] | null = null;
let angleTo: (x: number, y: number) => number | null = () => null;
let touchFire = false, keyFire = false, aimOnly = false, pulse = false;

/** Đang kéo nút bắn để ngắm: lúc này mới vẽ đường ngắm. */
export const isDragging = () => firePointer !== -1 && dragAim !== null;

function readAim() {
  if (!settings.aim) return null;
  if (dragAim !== null && (firePointer !== -1 || performance.now() < keepUntil)) return dragAim;
  if (!mouse) return null;
  return mouseAim = angleTo(mouse.x, mouse.y) ?? mouseAim; // tính lại mỗi lần vì xe đang chạy
}

export function readInput(): Input {
  let x = 0, y = 0;
  for (const code of held) { x += KEYS[code][0]; y += KEYS[code][1]; }
  const result: Input = {
    angle: stick ? stick.angle : x || y ? Math.atan2(y, x) : null,
    aim: readAim(),
    throttle: stick ? stick.throttle : aimOnly ? 0 : 1,
    fire: touchFire || keyFire || mouseFire || tapped, pulse,
  };
  pulse = tapped = false;
  return result;
}

export function resetInput() {
  held.clear(); stick = mouse = mouseLast = dragAim = mouseAim = null; firePointer = -1; mouseMoved = 0;
  touchFire = keyFire = mouseFire = aimOnly = pulse = tapped = false;
  document.getElementById('fire')!.style.translate = '';
}

/** aimAt: góc từ xe của mình tới một điểm trên màn hình, null khi điểm đó nằm ngay trên xe. */
export function setupInput(onPause: () => void, aimAt: typeof angleTo) {
  angleTo = aimAt;
  addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement) return; // đang gõ mã phòng
    if (e.key === 'Shift') aimOnly = true;
    if (KEYS[e.code]) { held.add(e.code); e.preventDefault(); }
    else if (e.code === 'Space') { keyFire = true; if (!e.repeat) tapped = true; if (!(e.target instanceof HTMLButtonElement)) e.preventDefault(); }
    else if (e.code === 'KeyE' && !e.repeat) pulse = true;
    else if (e.code === 'Escape' && !e.repeat) onPause();
  });
  addEventListener('keyup', (e) => {
    held.delete(e.code);
    if (e.key === 'Shift') aimOnly = false;
    if (e.code === 'Space') keyFire = false;
  });
  addEventListener('blur', resetInput);

  // Cần điều khiển nổi: chạm đâu ở nửa trái thì cần xuất hiện ở đó.
  const zone = document.getElementById('stick-zone')!;
  const base = document.getElementById('stick')!;
  const knob = document.getElementById('knob')!;
  let id = -1, ox = 0, oy = 0;
  zone.addEventListener('pointerdown', (e) => {
    if (id !== -1 || (e.pointerType === 'mouse' && settings.aim)) return; // chuột thì để ngắm và bắn
    id = e.pointerId; ox = e.clientX; oy = e.clientY;
    zone.setPointerCapture(id);
    base.style.left = `${ox}px`; base.style.top = `${oy}px`; base.style.bottom = 'auto';
    base.classList.add('active');
  });
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    const dx = e.clientX - ox, dy = e.clientY - oy, length = Math.hypot(dx, dy);
    const k = Math.min(1, 42 / (length || 1));
    knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
    // Đẩy nhẹ: chỉ xoay để ngắm. Đẩy càng xa chạy càng nhanh, từ 20% tới 100%.
    const push = Math.min(1, (length - TURN_ONLY) / (FULL_SPEED - TURN_ONLY));
    stick = length < 8 ? null : { angle: Math.atan2(dy, dx), throttle: push > 0 ? 0.2 + 0.8 * push : 0 };
  });
  const release = (e: PointerEvent) => {
    if (e.pointerId !== id) return;
    id = -1; stick = null; knob.style.transform = ''; base.classList.remove('active');
    base.style.left = base.style.top = base.style.bottom = '';
  };
  zone.addEventListener('pointerup', release);
  zone.addEventListener('pointercancel', release);

  const fire = document.getElementById('fire')!;
  const editing = () => document.body.classList.contains('editing'); // đang sắp xếp nút, không phải đang chơi
  let fx = 0, fy = 0;
  fire.addEventListener('pointerdown', (e) => {
    if (firePointer !== -1 || editing()) return;
    if (performance.now() >= keepUntil) dragAim = null;
    firePointer = e.pointerId; fx = e.clientX; fy = e.clientY; touchFire = tapped = true;
    fire.setPointerCapture(e.pointerId);
  });
  fire.addEventListener('pointermove', (e) => {
    if (e.pointerId !== firePointer || !settings.aim) return;
    const dx = e.clientX - fx, dy = e.clientY - fy, length = Math.hypot(dx, dy), k = Math.min(1, KNOB / (length || 1));
    fire.style.translate = `${dx * k}px ${dy * k}px`;
    if (length >= DRAG) dragAim = Math.atan2(dy, dx);
  });
  for (const type of ['pointerup', 'pointercancel'] as const) fire.addEventListener(type, (e) => {
    if (e.pointerId !== firePointer) return;
    firePointer = -1; touchFire = false; keepUntil = performance.now() + KEEP_AIM; fire.style.translate = '';
  });

  // Chuột: ngắm theo con trỏ, bấm trái trên sân để bắn.
  const onField = (e: PointerEvent) => e.pointerType === 'mouse' && settings.aim && !editing() && !document.body.classList.contains('in-menu');
  addEventListener('pointermove', (e) => {
    if (!onField(e) || firePointer !== -1) return;
    // Đo theo toạ độ màn hình: vào toàn màn hình làm lệch toạ độ trang dù chuột đứng yên.
    if (mouseLast) mouseMoved += Math.hypot(e.screenX - mouseLast[0], e.screenY - mouseLast[1]);
    mouseLast = [e.screenX, e.screenY];
    if (mouse || mouseMoved >= MOUSE_START) mouse = { x: e.clientX, y: e.clientY };
  });
  addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !onField(e) || (e.target as Element).closest('button')) return;
    mouse = { x: e.clientX, y: e.clientY }; mouseFire = tapped = true;
  });
  for (const type of ['pointerup', 'pointercancel'] as const) addEventListener(type, (e) => { if (e.pointerType === 'mouse') mouseFire = false; });
  document.getElementById('pulse')!.addEventListener('pointerdown', () => { pulse = true; });
  document.addEventListener('contextmenu', (e) => e.preventDefault());
}

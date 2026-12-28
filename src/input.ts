import type { Input } from './game.ts';

const KEYS: Record<string, [number, number]> = {
  ArrowUp: [0, -1], KeyW: [0, -1], ArrowRight: [1, 0], KeyD: [1, 0], ArrowDown: [0, 1], KeyS: [0, 1], ArrowLeft: [-1, 0], KeyA: [-1, 0],
};
const held = new Set<string>();
const TURN_ONLY = 16, FULL_SPEED = 42; // khoảng đẩy cần, tính bằng px
let stick: { angle: number; throttle: number } | null = null;
let tapped = false; // chạm rất nhanh, nhả trước khi game kịp đọc
let touchFire = false, keyFire = false, aimOnly = false, pulse = false;

export function readInput(): Input {
  let x = 0, y = 0;
  for (const code of held) { x += KEYS[code][0]; y += KEYS[code][1]; }
  const result: Input = {
    angle: stick ? stick.angle : x || y ? Math.atan2(y, x) : null,
    throttle: stick ? stick.throttle : aimOnly ? 0 : 1,
    fire: touchFire || keyFire || tapped, pulse,
  };
  pulse = tapped = false;
  return result;
}

export function resetInput() { held.clear(); stick = null; touchFire = keyFire = aimOnly = pulse = tapped = false; }

export function setupInput(onPause: () => void) {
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
    if (id !== -1) return;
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
  fire.addEventListener('pointerdown', (e) => { touchFire = tapped = true; fire.setPointerCapture(e.pointerId); });
  for (const type of ['pointerup', 'pointercancel']) fire.addEventListener(type, () => { touchFire = false; });
  document.getElementById('pulse')!.addEventListener('pointerdown', () => { pulse = true; });
  document.addEventListener('contextmenu', (e) => e.preventDefault());
}

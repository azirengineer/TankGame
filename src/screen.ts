// Toàn màn hình và chế độ kéo thả vị trí nút.
import { Capacitor, SystemBars } from '@capacitor/core';
import { BUTTONS, applyLayout, applySettings, settings } from './settings.ts';

const native = Capacitor.isNativePlatform();
export const canFullscreen = !native && document.fullscreenEnabled === true;
/** Safari trên iPhone không cho trang web tự bật toàn màn hình, phải thêm vào màn hình chính. */
export const needsHomeScreen = !native && !canFullscreen && /iPhone|iPod/.test(navigator.userAgent)
  && !matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;

if (native) SystemBars.hide().catch(() => { /* máy không hỗ trợ thì giữ nguyên */ });

/** Trình duyệt chỉ cho phép khi được gọi từ một lần chạm hoặc bấm phím. */
export async function goFullscreen(asked = false) {
  if (!canFullscreen || document.fullscreenElement) return;
  if (!asked && (!settings.fullscreen || declined)) return;
  declined = false;
  try {
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    await (screen.orientation as ScreenOrientation & { lock(o: string): Promise<void> }).lock('landscape');
  } catch { /* máy tính không khoá được hướng màn hình: bỏ qua */ }
}

/** Người chơi đã thoát thì không tự vào lại nữa, tới khi họ bấm nút. */
let declined = false;
let byButton = false;
export const isFullscreen = () => document.fullscreenElement !== null;

export async function toggleFullscreen() {
  if (!isFullscreen()) { await goFullscreen(true); return; }
  byButton = true; // xoá khi có fullscreenchange, vì sự kiện này tới sau khi exitFullscreen() xong
  try { await document.exitFullscreen(); } catch { byButton = false; }
}

const fullButton = document.getElementById('full') as HTMLButtonElement;
function showState() {
  const label = isFullscreen() ? 'Thoát toàn màn hình' : 'Toàn màn hình';
  fullButton.title = label;
  fullButton.setAttribute('aria-label', label);
  fullButton.classList.toggle('on', isFullscreen());
}
fullButton.hidden = !canFullscreen;
fullButton.addEventListener('click', () => { void toggleFullscreen(); fullButton.blur(); });
showState();

/** action chỉ chạy khi thoát bằng cử chỉ của máy, không chạy khi bấm nút thoát. */
export function onLeaveFullscreen(action: () => void) {
  document.addEventListener('fullscreenchange', () => {
    showState();
    if (isFullscreen()) return;
    declined = true;
    const wanted = byButton;
    byButton = false;
    if (!wanted) action();
  });
}

/** Phản hồi ngay khi nhả tay: sau khi kéo thả, có trình duyệt không phát `click` cho lần chạm kế tiếp. */
function onTap(id: string, action: () => void) {
  const button = document.getElementById(id)!;
  let at = -Infinity, x = 0, y = 0;
  button.onpointerup = (e) => { at = performance.now(); x = e.clientX; y = e.clientY; action(); };
  button.onclick = () => { if (performance.now() - at > 500) action(); }; // bàn phím
  // Nếu `click` vẫn tới muộn thì bỏ qua, kẻo bấm nhầm thứ vừa hiện ra bên dưới.
  window.addEventListener('click', (e) => {
    if (performance.now() - at < 500 && Math.hypot(e.clientX - x, e.clientY - y) < 5) { e.stopPropagation(); e.preventDefault(); }
  }, { capture: true, signal: (taps[id] = (taps[id]?.abort(), new AbortController())).signal });
}
const taps: Record<string, AbortController> = {};

let editing = false;
export function editLayout(done: () => void) {
  editing = true;
  document.body.classList.remove('in-menu', 'home');
  document.body.classList.add('editing');
  onTap('layout-done', () => { stopEditing(); applySettings(); done(); });
  onTap('layout-reset', () => { settings.fire = settings.pulse = null; applySettings(); });
}
export function stopEditing() { editing = false; document.body.classList.remove('editing'); }

for (const id of BUTTONS) {
  const button = document.getElementById(id)!;
  let pointer = -1, dx = 0, dy = 0;
  button.addEventListener('pointerdown', (e) => {
    if (!editing || pointer !== -1) return;
    const box = button.getBoundingClientRect();
    pointer = e.pointerId; button.setPointerCapture(pointer);
    dx = box.left + box.width / 2 - e.clientX; dy = box.top + box.height / 2 - e.clientY;
  });
  button.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pointer) return;
    const part = (at: number, total: number) => Math.round(Math.max(0, Math.min(1, at / total)) * 1000) / 1000;
    settings[id] = [part(e.clientX + dx, innerWidth), part(e.clientY + dy, innerHeight)];
    applyLayout();
  });
  for (const type of ['pointerup', 'pointercancel'] as const) button.addEventListener(type, (e) => {
    if (e.pointerId !== pointer) return;
    pointer = -1; applySettings();
  });
}

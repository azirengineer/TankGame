type Spot = [number, number] | null; // tâm nút theo tỉ lệ màn hình; null là vị trí mặc định
export const settings = {
  volume: 8, size: 3, lefty: false, shake: true, trail: true, fullscreen: true, follow: true, stats: true, peer: false, aim: true, fire: null as Spot, pulse: null as Spot,
};
export const BUTTONS = ['fire', 'pulse'] as const;

try { Object.assign(settings, JSON.parse(localStorage.getItem('settings') ?? '{}')); } catch { /* dữ liệu hỏng: dùng mặc định */ }

/** Đặt các nút theo vị trí đã lưu, luôn nằm trọn trong màn hình. */
export function applyLayout() {
  for (const id of BUTTONS) {
    const button = document.getElementById(id)!, spot = settings[id];
    if (!spot) { button.style.left = button.style.top = button.style.right = button.style.bottom = ''; continue; }
    const place = (part: number, total: number, size: number) => `${Math.max(4, Math.min(total - size - 4, part * total - size / 2))}px`;
    button.style.left = place(spot[0], innerWidth, button.offsetWidth);
    button.style.top = place(spot[1], innerHeight, button.offsetHeight);
    button.style.right = button.style.bottom = 'auto';
  }
}

export function applySettings() {
  localStorage.setItem('settings', JSON.stringify(settings));
  document.body.classList.toggle('lefty', settings.lefty);
  document.body.classList.toggle('follow', settings.follow);
  document.body.classList.toggle('stats', settings.stats);
  document.body.classList.toggle('aim', settings.aim);
  document.body.style.setProperty('--size', String(0.7 + settings.size * 0.1));
  applyLayout();
}
addEventListener('resize', applyLayout);

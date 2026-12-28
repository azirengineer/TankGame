// Địa chỉ để người khác mở game, và mã QR của địa chỉ đó.
import { Capacitor } from '@capacitor/core';
import { renderSVG } from 'uqr';

/** Trả về null nếu không có địa chỉ nào điện thoại khác mở được. */
export async function shareUrl(room?: string): Promise<string | null> {
  let base: string | null = import.meta.env.VITE_SITE_URL || null;
  if (!base && !Capacitor.isNativePlatform()) {
    if (!['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) base = location.origin + location.pathname;
    else if (import.meta.env.DEV) {
      try { base = ((await (await fetch('/__lan')).json()) as { url: string | null }).url; } catch { /* không có mạng */ }
    }
  }
  if (!base) return null;
  const url = new URL(base);
  if (room) url.searchParams.set('room', room);
  return url.href;
}

/** Mã phòng trong đường link vừa mở; xoá khỏi thanh địa chỉ để tải lại trang không vào lại phòng cũ. */
export function takeRoomFromUrl(): string | null {
  const url = new URL(location.href), code = url.searchParams.get('room');
  if (code === null) return null;
  url.searchParams.delete('room');
  history.replaceState(null, '', url);
  return code;
}

export function qrBox(room?: string): HTMLElement {
  const box = document.createElement('div');
  box.className = 'qr';
  void shareUrl(room).then((url) => {
    if (!url) { if (!room) box.textContent = 'Chưa lấy được địa chỉ để tạo mã QR. Hãy tắt rồi chạy lại lệnh npm run dev, và kiểm tra máy tính đã vào Wi-Fi.'; return; }
    const code = document.createElement('div');
    code.className = 'qr-code';
    code.innerHTML = renderSVG(url, { border: 3 });
    code.setAttribute('role', 'img');
    code.setAttribute('aria-label', `Mã QR mở ${url}`);
    const text = document.createElement('div');
    text.className = 'qr-url';
    text.textContent = room ? 'Quét để vào phòng này' : url;
    box.append(code, text);
  });
  return box;
}

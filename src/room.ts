// Phòng tuỳ chỉnh: danh sách tuỳ chọn dưới đây sinh ra cả giao diện lẫn mã phòng.
import { THEMES } from './themes.ts';

export interface Room {
  map: number; scout: number; gunner: number; brute: number; alive: number;
  speed: number; hp: number; beacon: number; range: number; soft: number;
}
interface Field { key: keyof Room; label: string; min: number; max: number; start: number; names?: string[] }

export const MAP_NAMES = THEMES.map((t) => t.name);
// Đổi thứ tự hoặc khoảng giá trị sẽ làm mã phòng cũ không dùng được nữa.
export const FIELDS: Field[] = [
  { key: 'map', label: 'Bản đồ', min: 1, max: MAP_NAMES.length, start: 1, names: MAP_NAMES },
  { key: 'scout', label: 'Xe trinh sát', min: 0, max: 20, start: 6 },
  { key: 'gunner', label: 'Xe pháo thủ', min: 0, max: 20, start: 3 },
  { key: 'brute', label: 'Xe hạng nặng', min: 0, max: 20, start: 1 },
  { key: 'alive', label: 'Địch cùng lúc', min: 1, max: 8, start: 3 },
  { key: 'speed', label: 'Tốc độ địch', min: 1, max: 3, start: 2, names: ['Chậm', 'Thường', 'Nhanh'] },
  { key: 'hp', label: 'Máu của bạn', min: 1, max: 10, start: 4 },
  { key: 'beacon', label: 'Độ bền đèn', min: 1, max: 30, start: 10 },
  { key: 'range', label: 'Tầm đạn (ô)', min: 4, max: 20, start: 9 },
  { key: 'soft', label: 'Tường phá được', min: 1, max: 2, start: 2, names: ['Không', 'Có'] },
];
const CHECK = 31;

export function defaultRoom(): Room {
  return Object.fromEntries(FIELDS.map((f) => [f.key, f.start])) as unknown as Room;
}
export function enemyCount(room: Room) { return room.scout + room.gunner + room.brute; }
export function fieldText(f: Field, room: Room) { return f.names ? f.names[room[f.key] - f.min] : String(room[f.key]); }

export function encodeRoom(room: Room): string {
  let n = 0, sum = 7;
  for (const f of FIELDS) {
    const v = room[f.key] - f.min;
    n = n * (f.max - f.min + 1) + v;
    sum = (sum * 5 + v) % CHECK;
  }
  return (n * CHECK + sum).toString(36).toUpperCase().padStart(8, '0');
}

/** Trả về null nếu mã sai. */
export function decodeRoom(code: string): Room | null {
  const text = code.trim().toLowerCase();
  if (!/^[0-9a-z]{8}$/.test(text)) return null;
  const all = parseInt(text, 36);
  let n = Math.floor(all / CHECK);
  const room = defaultRoom();
  for (const f of [...FIELDS].reverse()) {
    const size = f.max - f.min + 1;
    room[f.key] = f.min + (n % size);
    n = Math.floor(n / size);
  }
  return n === 0 && enemyCount(room) > 0 && encodeRoom(room) === text.toUpperCase() ? room : null;
}

// Các kiểu chơi trong phòng, dùng chung cho máy chủ và điện thoại.
export type Mode = 'boss' | 'coop' | 'team' | 'last';
export const MODES: Record<Mode, { name: string; note: string }> = {
  boss: { name: 'Săn boss', note: 'Cả phòng cùng hạ một con boss' },
  coop: { name: 'Giữ đèn', note: 'Cùng bảo vệ ngọn đèn' },
  team: { name: 'Chia đội', note: 'Hai đội đấu nhau, đủ điểm thì thắng' },
  last: { name: 'Sinh tồn', note: 'Một mạng, người sống cuối cùng thắng' },
};
export const MODE_GROUPS: { name: string; modes: Mode[] }[] = [
  { name: 'Cùng nhau', modes: ['boss', 'coop'] },
  { name: 'Đấu nhau', modes: ['team', 'last'] },
];
export const toMode = (value: unknown): Mode => (typeof value === 'string' && Object.hasOwn(MODES, value) ? (value as Mode) : 'boss');
export const isVersus = (mode: Mode) => mode === 'team' || mode === 'last';

export const TEAMS = [{ name: 'Đội Xanh', color: '#1c6fc9' }, { name: 'Đội Cam', color: '#c06f00' }];
export const TEAM_SIZE = 3;
export const MAX_PLAYERS = TEAM_SIZE * 2;
export const NAME_LENGTH = 14;

export interface Member { name: string; team: number; ready: boolean }

/** Bỏ ký tự điều khiển và khoảng trắng thừa; tên trống thì trả về chuỗi rỗng. */
export const cleanName = (value: unknown) =>
  (typeof value === 'string' ? [...value.replace(/[\p{C}\s]+/gu, ' ').trim()].slice(0, NAME_LENGTH).join('').trim() : '');

/** Lý do chưa bắt đầu được, hoặc null nếu đã đủ người. */
export function startProblem(mode: Mode, members: Member[]): string | null {
  if (isVersus(mode) && members.length < 2) return 'Cần ít nhất 2 người';
  if (mode === 'team' && TEAMS.some((_, t) => !members.some((m) => m.team === t))) return 'Mỗi đội cần ít nhất 1 người';
  return null;
}

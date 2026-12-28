// Chủ đề của từng bản đồ: tên, màu giấy, màu tường và các nét trang trí mờ (không cản xe hay đạn).
// Hình là đường dẫn SVG nên dùng chung cho cả sân đấu lẫn hình xem trước trong menu.
const ring = (r: number) => `M${-r} 0A${r} ${r} 0 1 0 ${r} 0A${r} ${r} 0 1 0 ${-r} 0Z`;
function gearPath(teeth: number) {
  const points: string[] = [];
  for (let i = 0; i < teeth * 4; i++) {
    const a = (i / (teeth * 4)) * Math.PI * 2, r = i % 4 < 2 ? 1 : 0.78;
    points.push(`${(Math.cos(a) * r).toFixed(3)} ${(Math.sin(a) * r).toFixed(3)}`);
  }
  return `M${points.join('L')}Z${ring(0.35)}`;
}

export const SHAPES = {
  cone: 'M-.35 .4H.35M-.22 .4L0 -.4L.22 .4M-.14 .1H.14',
  crane: 'M0 1.2V-1M.25 1.2V-1M0 1.2L.25 .7L0 .2L.25 -.3L0 -.8M-.6 -1H1.7L.12 -1.4ZM1.4 -1V-.3M1.25 -.3H1.55V0H1.25Z',
  bricks: 'M-.6 -.3H.6V.3H-.6ZM-.6 0H.6M-.2 -.3V0M.2 -.3V0M-.4 0V.3M0 0V.3M.4 0V.3',
  tower: 'M-.3 1.5L-.12 .15H.12L.3 1.5ZM-.09 1.5V1.15H.09V1.5M-.06 .55H.06',
  cloud: 'M-.7 .25H.6A.23 .23 0 0 0 .6 -.2A.4 .4 0 0 0 -.15 -.3A.3 .3 0 0 0 -.62 -.18A.22 .22 0 0 0 -.7 .25Z',
  grass: 'M-.3 .2Q-.25 -.05 -.38 -.15M-.1 .2Q-.1 -.1 0 -.28M.1 .2Q.15 0 .32 -.12',
  flake: 'M0 -.25V.25M-.22 -.125L.22 .125M-.22 .125L.22 -.125',
  pine: 'M0 -.65L.28 -.15H.12L.42 .35H-.42L-.12 -.15H-.28ZM0 .35V.6',
  peak: 'M-1.2 .6L-.3 -.7L.1 -.15L.35 -.45L1.2 .6M-.55 -.34L-.3 -.15L-.1 -.42',
  flag: 'M0 .7V-.6Q.2 -.75 .4 -.6T.8 -.6V-.1Q.6 .05 .4 -.1T0 -.1',
  castle: 'M-.7 .6V-.5H-.42V-.25H-.14V-.5H.14V-.25H.42V-.5H.7V.6ZM-.17 .6V.2A.17 .17 0 0 1 .17 .2V.6',
  tree: 'M-.5 .1A.28 .28 0 0 1 -.35 -.4A.38 .38 0 0 1 .35 -.4A.28 .28 0 0 1 .5 .1ZM-.08 .1V.6M.08 .1V.6',
  mushroom: 'M-.3 0A.3 .3 0 0 1 .3 0ZM-.1 0V.28H.1V0',
  stump: ring(0.32) + ring(0.18) + ring(0.05),
  wave: 'M-.8 0Q-.6 -.22 -.4 0T0 0T.4 0T.8 0',
  fish: 'M-.4 0Q-.05 -.32 .3 0Q-.05 .32 -.4 0ZM.3 0L.52 -.18V.18ZM-.24 -.04V.02',
  palm: 'M-.1 .7Q.05 .2 0 -.2M0 -.2Q-.3 -.5 -.6 -.2M0 -.2Q.3 -.5 .6 -.2M0 -.2Q-.15 -.6 -.4 -.65M0 -.2Q.15 -.6 .4 -.65M-.4 .7H.3',
  crystal: 'M0 -.7L.25 -.25L.16 .5H-.16L-.25 -.25ZM-.25 -.25L0 -.1L.25 -.25M0 -.1V.5M.2 .5L.3 .05L.5 -.1L.6 .15L.5 .5ZM-.16 .5H.5',
  spark: 'M0 -.28Q.03 -.03 .28 0Q.03 .03 0 .28Q-.03 .03 -.28 0Q-.03 -.03 0 -.28Z',
  finish: 'M-.45 -.9H.45V.9H-.45ZM-.15 -.9V.9M.15 -.9V.9M-.45 -.6H.45M-.45 -.3H.45M-.45 0H.45M-.45 .3H.45M-.45 .6H.45',
  pebble: ring(0.07),
  tyre: ring(0.34) + ring(0.17),
  cup: 'M-.25 -.4H.25V-.1A.25 .25 0 0 1 -.25 -.1ZM-.25 -.3H-.42A.2 .2 0 0 0 -.22 0M.25 -.3H.42A.2 .2 0 0 1 .22 0M0 .15V.38M-.2 .38H.2',
  gear: gearPath(10),
  pipe: 'M-1.2 -.1H.5V.8M-1.2 .15H.25V.8M.15 .8H.6M-.6 -.2V.25M-.45 -.2V.25',
  chimney: 'M-.32 .8L-.2 -.6H.2L.32 .8ZM-.24 -.2H.24',
  planet: `${ring(0.36)}M-.34 .14Q-.85 .42 -.62 .46Q-.1 .45 .5 .02Q.95 -.35 .34 -.13`,
  rocket: 'M0 -.7Q.25 -.4 .22 .2H-.22Q-.25 -.4 0 -.7ZM-.22 0L-.42 .35L-.22 .2M.22 0L.42 .35L.22 .2M-.1 .3L0 .6L.1 .3',
  comet: `${ring(0.13)}M.16 -.05L.9 -.3M.17 .02L1.1 -.1M.14 .1L.8 .1`,
};
export type Shape = keyof typeof SHAPES;
/** spin: xoay; sway: đung đưa; fall: rơi; drift: trôi ngang; blink: lấp lánh. Số là tốc độ. */
type Motion = 'spin' | 'sway' | 'fall' | 'drift' | 'blink';
export type Decor = [shape: Shape, x: number, y: number, size: number, motion?: Motion, rate?: number];
export interface Theme { name: string; background: string; wall: string; ink: string; decor: Decor[];
  outside?: string; // bản đồ lớn: màu mái nhà và phần ngoài sân
  scatter?: [shape: Shape, size: number, motion?: Motion, rate?: number][]; // bản đồ lớn: các hình rải tự động
}

/** Rải đều một hình khắp sân; vị trí cố định để mọi máy vẽ giống nhau. */
function scatter(shape: Shape, count: number, size: number, motion?: Motion, rate = 1): Decor[] {
  return Array.from({ length: count }, (_, i): Decor =>
    [shape, 0.6 + ((i * 6.18) % 15.8), 0.6 + ((i * 3.77 + 1.3) % 9.8), size * (0.75 + ((i * 7) % 5) * 0.12), motion, rate * (0.7 + (i % 4) * 0.2)]);
}

export const THEMES: Theme[] = [
  { name: 'Công trường', background: '#fcf8ea', wall: '#4b3a1e', ink: '#c08a1e', decor: [
    ['crane', 1.2, 6.2, 1], ['crane', 14.6, 9.2, 0.8], ['bricks', 8.2, 2.9, 0.8], ['bricks', 13.8, 5.6, 0.8], ['bricks', 6.2, 9.7, 0.8],
    ['cone', 11.2, 3, 0.7], ['cone', 1.4, 9.6, 0.7], ['cone', 11.2, 8.3, 0.7], ['cone', 5.8, 5.6, 0.7], ['gear', 15.6, 1.2, 0.5, 'spin', 0.4]] },
  { name: 'Đồi gió', background: '#f4faee', wall: '#2f4a2a', ink: '#6d9c4e', decor: [
    ['tower', 3.2, 5.2, 1.2], ['tower', 13.8, 5.8, 1.2], ...scatter('grass', 14, 0.9, 'sway', 1.4),
    ['cloud', 3, 1.1, 1.1, 'drift', 0.25], ['cloud', 10, 3.3, 0.9, 'drift', 0.35], ['cloud', 14, 9.9, 1, 'drift', 0.3]] },
  { name: 'Núi tuyết', background: '#f1f7fc', wall: '#27405e', ink: '#7ba4c9', decor: [
    ['peak', 4, 1, 0.8], ['peak', 13.2, 1.2, 0.8], ['peak', 4, 9.6, 0.9], ['peak', 13, 9.7, 0.9],
    ['pine', 1, 7.4, 0.8], ['pine', 16.1, 7.2, 0.8], ['pine', 8.6, 2.2, 0.7], ['pine', 1, 3.6, 0.7], ['pine', 16, 3.6, 0.7], ...scatter('flake', 18, 0.7, 'fall', 0.5)] },
  { name: 'Pháo đài cổ', background: '#faf5ef', wall: '#5b3a2e', ink: '#b58a6e', decor: [
    ['castle', 1.2, 5.5, 0.9], ['castle', 15.8, 5.5, 0.9], ['flag', 8.4, 0.9, 0.7, 'sway', 1.6], ['flag', 8.4, 10.3, 0.7, 'sway', 1.6],
    ['flag', 3.6, 9.4, 0.8, 'sway', 1.8], ['flag', 13, 1.5, 0.8, 'sway', 1.8], ['bricks', 5.7, 5.5, 0.7], ['bricks', 11.6, 5.5, 0.7], ['bricks', 6.2, 1, 0.7], ['bricks', 11, 10.1, 0.7]] },
  { name: 'Rừng già', background: '#f2f8f0', wall: '#4a3520', ink: '#5d9560', decor: [
    ['tree', 1, 1.2, 1, 'sway', 0.8], ['tree', 7, 1.6, 0.9, 'sway', 0.9], ['tree', 16, 3, 1, 'sway', 0.7], ['tree', 1.2, 7.4, 1, 'sway', 0.8], ['tree', 7.4, 9.5, 1, 'sway', 1], ['tree', 15.8, 9.6, 1, 'sway', 0.9], ['tree', 10.4, 2.2, 0.8, 'sway', 0.8],
    ['stump', 5.9, 3, 0.8], ['stump', 11.4, 7.4, 0.8], ['stump', 2, 9.9, 0.8], ['mushroom', 5.8, 7.6, 0.8], ['mushroom', 15.4, 6.7, 0.8], ['mushroom', 2, 4.7, 0.8], ...scatter('grass', 7, 0.8, 'sway', 1)] },
  { name: 'Đảo san hô', background: '#eef8f8', wall: '#17495c', ink: '#58a5b5', decor: [
    ...scatter('wave', 13, 0.7, 'drift', 0.18), ['palm', 6.7, 3.5, 0.7, 'sway', 0.9], ['palm', 10.3, 7.9, 0.7, 'sway', 0.9],
    ['fish', 3, 4.2, 0.8, 'drift', -0.5], ['fish', 13, 7, 0.9, 'drift', -0.4], ['fish', 8, 10.4, 0.8, 'drift', -0.6], ['fish', 10, 0.8, 0.8, 'drift', -0.45]] },
  { name: 'Hang pha lê', background: '#f7f3fc', wall: '#3b2a63', ink: '#9b7cc9', decor: [
    ['crystal', 1, 1.2, 1], ['crystal', 15.8, 1.3, 0.9], ['crystal', 1, 9.8, 0.9], ['crystal', 15.7, 9.7, 1], ['crystal', 6.3, 9.7, 0.7], ['crystal', 11, 9.8, 0.8], ['crystal', 12.8, 5.4, 0.6], ['crystal', 4.2, 5.4, 0.6],
    ...scatter('spark', 12, 0.7, 'blink', 1.6)] },
  { name: 'Trường đua', background: '#f6f7f8', wall: '#2b2f38', ink: '#8d94a3', decor: [
    ['finish', 8.5, 1.25, 1.1], ['finish', 8.5, 9.75, 1.1], ['tyre', 3.7, 3.2, 0.8], ['tyre', 13.3, 3.2, 0.8], ['tyre', 3.7, 7.9, 0.8], ['tyre', 13.3, 7.9, 0.8], ['tyre', 4.4, 3.2, 0.8], ['tyre', 12.6, 7.9, 0.8],
    ['cup', 4.2, 5.6, 1], ['cup', 12.9, 5.4, 1], ['flag', 6, 8, 0.6, 'sway', 2.4], ['flag', 10.6, 3.3, 0.6, 'sway', 2.4]] },
  { name: 'Nhà máy điện', background: '#fbf4f0', wall: '#4a2c26', ink: '#b98a78', decor: [
    ['gear', 8.5, 1.5, 0.9, 'spin', 0.5], ['gear', 10, 2.3, 0.7, 'spin', -0.64], ['gear', 8.4, 9.8, 0.8, 'spin', -0.5], ['gear', 1.3, 9.3, 0.8, 'spin', 0.5], ['gear', 15.7, 1.6, 0.8, 'spin', -0.5],
    ['pipe', 1.6, 1.2, 0.9], ['pipe', 15, 9.4, 0.9], ['chimney', 6.2, 1.7, 0.9], ['chimney', 10.8, 9.5, 0.9], ['cloud', 6.6, 0.6, 0.6, 'drift', 0.3], ['cloud', 11, 8.4, 0.6, 'drift', 0.3], ['pipe', 8.6, 3, 0.6]] },
  { name: 'Thiên hà', background: '#f3f4fc', wall: '#232a5c', ink: '#8088c4', decor: [
    ['planet', 2, 3.6, 1.2, 'sway', 0.4], ['planet', 15.2, 7.6, 1], ['planet', 11.4, 0.9, 0.8], ['rocket', 5.2, 9.4, 1, 'sway', 1], ['rocket', 13.4, 1.6, 0.7, 'sway', 1.2],
    ['comet', 6, 1, 0.9, 'drift', -0.9], ['comet', 12, 10, 0.8, 'drift', -0.7], ...scatter('spark', 20, 0.55, 'blink', 1.3)] },
  // Bản đồ lớn
  { name: 'Thành cổ', background: '#fdf8ee', outside: '#ecdcc0', wall: '#54371f', ink: '#c39b62', decor: [], scatter: [['bricks', 0.7], ['tree', 0.8, 'sway', 0.8], ['castle', 0.8], ['grass', 0.8, 'sway', 1.2], ['flag', 0.7, 'sway', 1.6], ['stump', 0.7]] },
  { name: 'Bến cảng', background: '#f3f9fb', outside: '#cfe4ec', wall: '#1d3f55', ink: '#6fa3b9', decor: [], scatter: [['wave', 0.8, 'sway', 0.8], ['tyre', 0.7], ['fish', 0.8, 'sway', 1], ['crane', 0.7], ['wave', 0.7, 'sway', 0.9], ['bricks', 0.6]] },
  { name: 'Căn cứ băng', background: '#f7fbff', outside: '#d3e2f1', wall: '#243c63', ink: '#7fa3cc', decor: scatter('flake', 26, 0.7, 'fall', 0.5).map(([s, x, y, z, m, r]): Decor => [s, x * 2.2, y * 2.2, z, m, r]), scatter: [['pine', 0.8], ['peak', 0.7], ['gear', 0.5, 'spin', 0.4], ['pine', 0.7], ['spark', 0.7, 'blink', 1.4]] },
  { name: 'Đền rừng', background: '#f6faf0', outside: '#d2e4c6', wall: '#33472a', ink: '#76a268', decor: [], scatter: [['tree', 0.9, 'sway', 0.8], ['grass', 0.9, 'sway', 1.2], ['palm', 0.8, 'sway', 0.9], ['mushroom', 0.8], ['stump', 0.8], ['tree', 0.8, 'sway', 1]] },
  { name: 'Trạm vũ trụ', background: '#f8f7fe', outside: '#d9d8f0', wall: '#2c2a5e', ink: '#8d89c9', decor: [], scatter: [['spark', 0.7, 'blink', 1.3], ['planet', 0.8, 'sway', 0.4], ['spark', 0.6, 'blink', 1.7], ['rocket', 0.8, 'sway', 1], ['gear', 0.5, 'spin', 0.5], ['comet', 0.7]] },
  { name: 'Mê cung', background: '#fffaf3', outside: '#f3e3cf', wall: '#3a2f4f', ink: '#c79a6b', scatter: [], decor: Array.from({ length: 96 }, (_, i): Decor => ['pebble', 2 + (i % 12) * 3, 1.5 + Math.floor(i / 12) * 3, 1]) },
  { name: 'Thung lũng', background: '#f8f8ea', outside: '#d5d9b4', wall: '#3b4026', ink: '#95a061', decor: [], scatter: [['grass', 0.8, 'sway', 1.2], ['tree', 0.8, 'sway', 0.8], ['stump', 0.6], ['grass', 0.7, 'sway', 1], ['mushroom', 0.7], ['flag', 0.6, 'sway', 1.6]] },
];
export const themeOf = (level: number) => THEMES[(level - 1) % THEMES.length];

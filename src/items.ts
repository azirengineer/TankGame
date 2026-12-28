// Vật phẩm rơi ra khi hạ xe; chạy xe tới để nhặt.
export type ItemKind = 'repair' | 'lamp' | 'shield' | 'rapid' | 'triple';
export interface Item { id: number; kind: ItemKind; x: number; y: number; left: number } // left: số giây còn nằm trên sân
export const ITEM_LIFE = 12;
export const ITEM_COLOR = '#2a8a2e';
/** icon: đường dẫn SVG trong ô từ -0.2 tới 0.2. */
export const ITEMS: Record<ItemKind, { name: string; note: string; icon: string }> = {
  repair: { name: 'Sửa xe', note: 'hồi 2 máu', icon: 'M-.06 -.18H.06V-.06H.18V.06H.06V.18H-.06V.06H-.18V-.06H-.06Z' },
  lamp: { name: 'Dầu đèn', note: 'ngọn đèn hồi 2 độ bền', icon: 'M0 -.19Q.15 0 .13 .08A.13 .13 0 0 1 -.13 .08Q-.15 0 0 -.19Z' },
  shield: { name: 'Khiên', note: 'chặn mọi sát thương trong 6 giây', icon: 'M0 -.19L.16 -.12V.02Q.14 .13 0 .19Q-.14 .13 -.16 .02V-.12Z' },
  rapid: { name: 'Bắn nhanh', note: 'nạp đạn nhanh gần gấp đôi trong 8 giây', icon: 'M-.16 -.14L-.02 0L-.16 .14M.02 -.14L.16 0L.02 .14' },
  triple: { name: 'Ba tia', note: 'mỗi phát ra ba viên đạn trong 8 giây', icon: 'M0 .17V-.18M0 .17L-.17 -.1M0 .17L.17 -.1' },
};
/** Vật phẩm có thời hạn, theo giây. */
export const EFFECT_TIME = { shield: 6, rapid: 8, triple: 8 } as const;
export type Effect = keyof typeof EFFECT_TIME;
export const EFFECTS = Object.keys(EFFECT_TIME) as Effect[];

// tino-ui 2.19.2 (f208a83). Không sửa tay: chạy sync
// Vị trí tooltip của AreaChart (nội bộ, không export ra ngoài gói): luôn nằm trọn trong vùng vẽ.
// Ưu tiên bên phải điểm (bên trái khi điểm ở nửa phải), rồi kẹp trong [0, plotW − tipW]. Bị kẹp mà đè lên chấm
// của điểm thì đưa tooltip lên trên điểm (không đủ chỗ thì xuống dưới). Đo ở 390 px (2.3.0): tooltip rộng ~256 px
// trong vùng vẽ 322 px, các điểm giữa bị khung thẻ cắt 38–95 px.

export interface TipInput {
  /** Toạ độ điểm trong vùng vẽ (px). */
  x: number;
  y: number;
  plotW: number;
  tipW: number;
  tipH: number;
  /** Điểm ở nửa phải: đặt tooltip bên trái. */
  preferLeft: boolean;
}

const GAP = 16;
/** Bán kính vùng chấm của điểm (chấm 12 px + vòng sáng). */
const DOT = 9;

export function placeTip({ x, y, plotW, tipW, tipH, preferLeft }: TipInput): { left: number; top: number } {
  const want = preferLeft ? x - GAP - tipW : x + GAP;
  const left = Math.max(0, Math.min(want, plotW - tipW));
  const covers = left < x + DOT && left + tipW > x - DOT;
  if (!covers) return { left, top: y - tipH / 2 };
  const above = y - DOT - 6 - tipH;
  return { left, top: above >= 0 ? above : y + DOT + 6 };
}

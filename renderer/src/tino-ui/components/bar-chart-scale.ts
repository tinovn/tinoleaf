// tino-ui 2.17.1 (c804d21). Không sửa tay: chạy sync
// Tính thang trục dọc đẹp và định dạng số rút gọn cho BarChart (nội bộ, không export ra ngoài gói).

const NICE_STEPS = [1, 2, 2.5, 5, 10] as const;
const INT_STEPS = [1, 2, 3, 5, 10] as const;

export interface BarScale {
  max: number;
  /** Các mốc trục dọc từ trên xuống dưới (đỉnh → 0). */
  ticks: number[];
}

/**
 * Chọn trần trục dọc chia chẵn theo `steps` khoảng (mặc định 4 khoảng = 5 mốc; biểu đồ thấp < 120 px dùng 2 khoảng = 3 mốc).
 * Khi mọi giá trị <= 0, chỉ trả về một mốc `0` ở đáy để tránh vẽ thang giả.
 */
export function barAxisScale(rawMax: number, steps = 4): BarScale {
  const safeSteps = Math.max(1, Math.round(steps));
  if (!Number.isFinite(rawMax) || rawMax <= 0) {
    return { max: 1, ticks: [0] };
  }
  const rawStep = rawMax / safeSteps;
  const exp = 10 ** Math.floor(Math.log10(rawStep));
  const frac = rawStep / exp;
  // Giá trị nhỏ ở phạm vi số nguyên (rawMax >= 1 và exp === 1): ưu tiên bước nguyên (1, 2, 3, 5, 10) thay cho 2,5.
  const candidates = rawMax >= 1 && exp === 1 ? INT_STEPS : NICE_STEPS;
  const nice = candidates.find((c) => frac <= c) ?? 10;
  const step = nice * exp;
  const max = step * safeSteps;
  const ticks = Array.from({ length: safeSteps + 1 }, (_, k) => {
    const v = (safeSteps - k) * step;
    // Loại sai số dấu phẩy động kiểu 0.30000000000000004.
    return Math.round(v * 1e9) / 1e9;
  });
  return { max, ticks };
}

/** Định dạng rút gọn tiếng Việt (không viết tắt: nghìn / triệu / tỷ) cho trục dọc biểu đồ. */
export function formatCompactVi(n: number): string {
  if (!Number.isFinite(n)) return "0";
  const abs = Math.abs(n);
  if (abs < 1_000) return n.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
  const scales: ReadonlyArray<readonly [number, string]> = [
    [1e9, "tỷ"],
    [1e6, "triệu"],
    [1e3, "nghìn"],
  ];
  const idx = scales.findIndex(([size]) => abs >= size);
  let scale = scales[idx] ?? scales[2]!;
  let rounded = Math.round((n / scale[0]) * 10) / 10;
  if (idx > 0 && Math.abs(rounded) >= 1_000) {
    scale = scales[idx - 1]!;
    rounded = Math.round((n / scale[0]) * 10) / 10;
  }
  return `${rounded.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} ${scale[1]}`;
}

/** Định dạng rút gọn tiếng Anh cho trục dọc biểu đồ (dùng trong labelsEn). */
export function formatCompactEn(n: number): string {
  if (!Number.isFinite(n)) return "0";
  const abs = Math.abs(n);
  if (abs < 1_000) return n.toLocaleString("en-US", { maximumFractionDigits: 1 });
  const scales: ReadonlyArray<readonly [number, string]> = [
    [1e9, "B"],
    [1e6, "M"],
    [1e3, "K"],
  ];
  const idx = scales.findIndex(([size]) => abs >= size);
  let scale = scales[idx] ?? scales[2]!;
  let rounded = Math.round((n / scale[0]) * 10) / 10;
  if (idx > 0 && Math.abs(rounded) >= 1_000) {
    scale = scales[idx - 1]!;
    rounded = Math.round((n / scale[0]) * 10) / 10;
  }
  return `${rounded.toLocaleString("en-US", { maximumFractionDigits: 1 })}${scale[1]}`;
}

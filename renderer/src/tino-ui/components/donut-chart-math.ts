// tino-ui 2.24.0 (703b729). Không sửa tay: chạy sync
// Phép tính thuần cho DonutChart: làm tròn phần trăm kiểu phần dư lớn nhất (tổng luôn bằng 100,0%)
// và góc cung SVG bảo đảm lát rất nhỏ (> 0) không bị mất hút sau khe ngăn 2 px.

export interface DonutArcSegment {
  /** Chỉ số lát gốc trong mảng slices. */
  index: number;
  /** True khi chỉ có đúng 1 lát dương (vẽ vòng tròn khép kín, không kẻ khe). */
  fullCircle: boolean;
  /** Góc bắt đầu (độ, -90 là hướng 12 giờ). */
  startDeg: number;
  /** Góc quét (độ). */
  sweepDeg: number;
  /** Đường cung SVG (rỗng khi fullCircle = true). */
  path: string;
  /** Toạ độ vạch khe ngăn tại góc bắt đầu (chỉ dùng khi có từ 2 lát dương trở lên). */
  divider: { x1: number; y1: number; x2: number; y2: number };
}

export const DONUT_VIEWBOX = 168;
export const DONUT_CENTER = DONUT_VIEWBOX / 2;
export const DONUT_RADIUS = 66;
export const DONUT_STROKE = 22;
export const DONUT_ACTIVE_STROKE = 25;
const DIVIDER_INNER_R = DONUT_RADIUS - 14;
const DIVIDER_OUTER_R = DONUT_RADIUS + 14;

/** Làm sạch giá trị lát: số âm, NaN, Infinity quy về 0. */
export function sanitizeSliceValue(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/**
 * Chia 1000 phần mười phần trăm (100,0%) theo phương pháp phần dư lớn nhất (Hamilton).
 * Tổng các phần tử luôn đúng bằng 1000 (= 100,0%) khi tổng giá trị dương > 0; trả toàn 0 khi tổng bằng 0.
 */
export function allocatePercentTenths(values: readonly number[]): number[] {
  const safe = values.map(sanitizeSliceValue);
  const total = safe.reduce((sum, v) => sum + v, 0);
  if (total <= 0) return safe.map(() => 0);

  const exact = safe.map((v) => (v / total) * 1000);
  const floors = exact.map((e) => Math.floor(e));
  const remaining = 1000 - floors.reduce((sum, f) => sum + f, 0);

  const order = exact
    .map((e, index) => ({
      index,
      remainder: e - (floors[index] ?? 0),
      tinyPositive: (safe[index] ?? 0) > 0 && (floors[index] ?? 0) === 0,
    }))
    .sort((a, b) => {
      if (b.remainder !== a.remainder) return b.remainder - a.remainder;
      if (a.tinyPositive !== b.tinyPositive) return a.tinyPositive ? -1 : 1;
      return a.index - b.index;
    });

  for (let k = 0; k < remaining; k++) {
    const slot = order[k];
    if (slot) floors[slot.index] = (floors[slot.index] ?? 0) + 1;
  }
  return floors;
}

function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function pointOnCircle(radius: number, deg: number): { x: number; y: number } {
  const rad = degToRad(deg);
  return {
    x: DONUT_CENTER + radius * Math.cos(rad),
    y: DONUT_CENTER + radius * Math.sin(rad),
  };
}

/**
 * Tính các cung tròn cho các lát có giá trị > 0.
 * Khi có ≥ 2 lát dương, mọi lát giữ góc tối thiểu 4° (khoảng 4,6 px) để vẫn nhìn thấy rõ sau khe ngăn 2 px.
 */
export function computeDonutArcs(values: readonly number[]): DonutArcSegment[] {
  const positives = values
    .map((raw, index) => ({ index, value: sanitizeSliceValue(raw) }))
    .filter((entry) => entry.value > 0);

  if (positives.length === 0) return [];

  if (positives.length === 1) {
    const only = positives[0]!;
    return [
      {
        index: only.index,
        fullCircle: true,
        startDeg: -90,
        sweepDeg: 360,
        path: "",
        divider: { x1: DONUT_CENTER, y1: DONUT_CENTER, x2: DONUT_CENTER, y2: DONUT_CENTER },
      },
    ];
  }

  const total = positives.reduce((sum, p) => sum + p.value, 0);
  const minDeg = Math.min(4, 180 / positives.length);
  const sweeps = positives.map((p) => (p.value / total) * 360);

  // Nâng lát quá mảnh lên minDeg và rút đều phần chênh từ các lát rộng hơn minDeg.
  for (let pass = 0; pass < 4; pass++) {
    let deficit = 0;
    let slack = 0;
    for (let i = 0; i < sweeps.length; i++) {
      const s = sweeps[i]!;
      if (s < minDeg) {
        deficit += minDeg - s;
        sweeps[i] = minDeg;
      } else {
        slack += s - minDeg;
      }
    }
    if (deficit <= 1e-6 || slack <= 1e-6) break;
    const ratio = deficit / slack;
    for (let i = 0; i < sweeps.length; i++) {
      const s = sweeps[i]!;
      if (s > minDeg) sweeps[i] = s - (s - minDeg) * ratio;
    }
  }

  // Chuẩn hoá tổng góc quét đúng 360° tránh lệch do dấu phẩy động.
  const sumSweep = sweeps.reduce((acc, s) => acc + s, 0);
  if (sumSweep > 0) {
    const scale = 360 / sumSweep;
    for (let i = 0; i < sweeps.length; i++) sweeps[i] = sweeps[i]! * scale;
  }

  const segments: DonutArcSegment[] = [];
  let cursor = -90;
  for (let i = 0; i < positives.length; i++) {
    const entry = positives[i]!;
    const sweepDeg = sweeps[i]!;
    const startDeg = cursor;
    const endDeg = cursor + sweepDeg;
    cursor = endDeg;

    const p1 = pointOnCircle(DONUT_RADIUS, startDeg);
    const p2 = pointOnCircle(DONUT_RADIUS, endDeg);
    const largeArc = sweepDeg > 180 ? 1 : 0;
    const path = `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)} A ${DONUT_RADIUS} ${DONUT_RADIUS} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;

    const dIn = pointOnCircle(DIVIDER_INNER_R, startDeg);
    const dOut = pointOnCircle(DIVIDER_OUTER_R, startDeg);

    segments.push({
      index: entry.index,
      fullCircle: false,
      startDeg,
      sweepDeg,
      path,
      divider: {
        x1: Number(dIn.x.toFixed(2)),
        y1: Number(dIn.y.toFixed(2)),
        x2: Number(dOut.x.toFixed(2)),
        y2: Number(dOut.y.toFixed(2)),
      },
    });
  }

  return segments;
}

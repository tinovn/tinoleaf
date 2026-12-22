import { describe, expect, it } from "vitest";
import {
  formatLunarCaption,
  formatLunarShort,
  lunarDaySub,
  lunarFromIsoValue,
  toVietnameseLunar,
} from "./vi-lunar";

describe("vi-lunar (UTC+7 Vietnamese lunisolar calendar)", () => {
  // 34 verified Vietnamese historical & astronomical benchmarks (1900..2100):
  // - Coordinator required benchmarks (2026-11-09, 2026-12-01, 2026-12-09, Tết 2024/2025/2026 + leap years)
  // - Vietnam UTC+7 vs Beijing UTC+8 divergence dates (1968-01-29, 1985-01-21, 2007-02-17, 2030-02-02)
  // - Leap months across 2004, 2020, 2023, 2025, 2028, and the rare 2033 leap month 11.
  const BENCHMARKS: ReadonlyArray<{
    ymd: [number, number, number];
    want: { day: number; month: number; year: number; leap: boolean; canChi: string };
    note: string;
  }> = [
    { ymd: [1900, 1, 31], want: { day: 1, month: 1, year: 1900, leap: false, canChi: "Canh Tý" }, note: "Mùng 1 Tết Canh Tý (cận dưới 1900)" },
    { ymd: [1968, 1, 29], want: { day: 1, month: 1, year: 1968, leap: false, canChi: "Mậu Thân" }, note: "Tết Mậu Thân 1968 (UTC+7 = 29/01, UTC+8 = 30/01)" },
    { ymd: [1975, 2, 11], want: { day: 1, month: 1, year: 1975, leap: false, canChi: "Ất Mão" }, note: "Tết Ất Mão 1975" },
    { ymd: [1978, 2, 7], want: { day: 1, month: 1, year: 1978, leap: false, canChi: "Mậu Ngọ" }, note: "Tết Mậu Ngọ 1978" },
    { ymd: [1985, 1, 21], want: { day: 1, month: 1, year: 1985, leap: false, canChi: "Ất Sửu" }, note: "Tết Ất Sửu 1985 (Việt Nam ăn Tết sớm 1 tháng so với UTC+8)" },
    { ymd: [1995, 1, 31], want: { day: 1, month: 1, year: 1995, leap: false, canChi: "Ất Hợi" }, note: "Tết Ất Hợi 1995" },
    { ymd: [2000, 2, 5], want: { day: 1, month: 1, year: 2000, leap: false, canChi: "Canh Thìn" }, note: "Tết Canh Thìn 2000" },
    { ymd: [2004, 1, 22], want: { day: 1, month: 1, year: 2004, leap: false, canChi: "Giáp Thân" }, note: "Tết Giáp Thân 2004" },
    { ymd: [2004, 3, 21], want: { day: 1, month: 2, year: 2004, leap: true, canChi: "Giáp Thân" }, note: "Mùng 1 tháng 2 nhuận Giáp Thân 2004" },
    { ymd: [2007, 2, 17], want: { day: 1, month: 1, year: 2007, leap: false, canChi: "Đinh Hợi" }, note: "Tết Đinh Hợi 2007 (UTC+7 = 17/02, UTC+8 = 18/02)" },
    { ymd: [2012, 1, 23], want: { day: 1, month: 1, year: 2012, leap: false, canChi: "Nhâm Thìn" }, note: "Tết Nhâm Thìn 2012" },
    { ymd: [2017, 1, 28], want: { day: 1, month: 1, year: 2017, leap: false, canChi: "Đinh Dậu" }, note: "Tết Đinh Dậu 2017" },
    { ymd: [2020, 1, 25], want: { day: 1, month: 1, year: 2020, leap: false, canChi: "Canh Tý" }, note: "Tết Canh Tý 2020" },
    { ymd: [2020, 5, 23], want: { day: 1, month: 4, year: 2020, leap: true, canChi: "Canh Tý" }, note: "Mùng 1 tháng 4 nhuận Canh Tý 2020" },
    { ymd: [2021, 2, 12], want: { day: 1, month: 1, year: 2021, leap: false, canChi: "Tân Sửu" }, note: "Tết Tân Sửu 2021" },
    { ymd: [2022, 2, 1], want: { day: 1, month: 1, year: 2022, leap: false, canChi: "Nhâm Dần" }, note: "Tết Nhâm Dần 2022" },
    { ymd: [2023, 1, 22], want: { day: 1, month: 1, year: 2023, leap: false, canChi: "Quý Mão" }, note: "Tết Quý Mão 2023" },
    { ymd: [2023, 3, 22], want: { day: 1, month: 2, year: 2023, leap: true, canChi: "Quý Mão" }, note: "Mùng 1 tháng 2 nhuận Quý Mão 2023" },
    { ymd: [2023, 4, 5], want: { day: 15, month: 2, year: 2023, leap: true, canChi: "Quý Mão" }, note: "Rằm tháng 2 nhuận Quý Mão 2023" },
    { ymd: [2024, 2, 10], want: { day: 1, month: 1, year: 2024, leap: false, canChi: "Giáp Thìn" }, note: "Tết Giáp Thìn 2024 (mốc bắt buộc)" },
    { ymd: [2024, 9, 17], want: { day: 15, month: 8, year: 2024, leap: false, canChi: "Giáp Thìn" }, note: "Tết Trung Thu 2024" },
    { ymd: [2025, 1, 28], want: { day: 29, month: 12, year: 2024, leap: false, canChi: "Giáp Thìn" }, note: "Giao thừa Tết Ất Tỵ (tháng Chạp thiếu 29 ngày)" },
    { ymd: [2025, 1, 29], want: { day: 1, month: 1, year: 2025, leap: false, canChi: "Ất Tỵ" }, note: "Tết Ất Tỵ 2025 (mốc bắt buộc)" },
    { ymd: [2025, 4, 7], want: { day: 10, month: 3, year: 2025, leap: false, canChi: "Ất Tỵ" }, note: "Giỗ Tổ Hùng Vương 10/3 Ất Tỵ 2025" },
    { ymd: [2025, 7, 25], want: { day: 1, month: 6, year: 2025, leap: true, canChi: "Ất Tỵ" }, note: "Mùng 1 tháng 6 nhuận Ất Tỵ 2025" },
    { ymd: [2025, 8, 8], want: { day: 15, month: 6, year: 2025, leap: true, canChi: "Ất Tỵ" }, note: "Rằm tháng 6 nhuận Ất Tỵ 2025" },
    { ymd: [2026, 2, 17], want: { day: 1, month: 1, year: 2026, leap: false, canChi: "Bính Ngọ" }, note: "Tết Bính Ngọ 2026 (mốc bắt buộc)" },
    { ymd: [2026, 11, 9], want: { day: 1, month: 10, year: 2026, leap: false, canChi: "Bính Ngọ" }, note: "09/11/2026 = 1/10 âm (mốc bắt buộc)" },
    { ymd: [2026, 12, 1], want: { day: 23, month: 10, year: 2026, leap: false, canChi: "Bính Ngọ" }, note: "01/12/2026 = 23/10 âm (mốc bắt buộc)" },
    { ymd: [2026, 12, 9], want: { day: 1, month: 11, year: 2026, leap: false, canChi: "Bính Ngọ" }, note: "09/12/2026 = 1/11 âm (mốc bắt buộc)" },
    { ymd: [2026, 12, 22], want: { day: 14, month: 11, year: 2026, leap: false, canChi: "Bính Ngọ" }, note: "Đông Chí 22/12/2026 nằm trong tháng 11 âm" },
    { ymd: [2028, 6, 23], want: { day: 1, month: 5, year: 2028, leap: true, canChi: "Mậu Thân" }, note: "Mùng 1 tháng 5 nhuận Mậu Thân 2028" },
    { ymd: [2030, 2, 2], want: { day: 1, month: 1, year: 2030, leap: false, canChi: "Canh Tuất" }, note: "Tết Canh Tuất 2030 (UTC+7 = 02/02, UTC+8 = 03/02)" },
    { ymd: [2033, 12, 22], want: { day: 1, month: 11, year: 2033, leap: true, canChi: "Quý Sửu" }, note: "Mùng 1 tháng 11 nhuận Quý Sửu 2033" },
  ];

  it("matches all 34 Vietnamese historical and UTC+7 benchmarks", () => {
    expect(BENCHMARKS.length).toBeGreaterThanOrEqual(30);
    for (const { ymd, want, note } of BENCHMARKS) {
      const got = toVietnameseLunar(ymd[0], ymd[1], ymd[2]);
      expect(got, note).toEqual({
        day: want.day,
        month: want.month,
        year: want.year,
        leap: want.leap,
        yearCanChi: want.canChi,
      });
    }
  });

  it("resolves RFC 3339 timestamps in panel.timezone before converting to lunar", () => {
    // 2025-01-28T18:30:00Z is 2025-01-29 01:30 in Asia/Ho_Chi_Minh -> Mùng 1 Tết Ất Tỵ!
    const inVietnam = lunarFromIsoValue("2025-01-28T18:30:00Z", "datetime", "Asia/Ho_Chi_Minh");
    expect(inVietnam).toEqual({
      day: 1,
      month: 1,
      year: 2025,
      leap: false,
      yearCanChi: "Ất Tỵ",
    });

    // In UTC it is still 2025-01-28 -> 29 tháng Chạp Giáp Thìn!
    const inUtc = lunarFromIsoValue("2025-01-28T18:30:00Z", "datetime", "UTC");
    expect(inUtc).toEqual({
      day: 29,
      month: 12,
      year: 2024,
      leap: false,
      yearCanChi: "Giáp Thìn",
    });
  });

  it("formats short labels, picker captions, and calendar daySub cells cleanly", () => {
    const tet2025 = toVietnameseLunar(2025, 1, 29)!;
    expect(formatLunarShort(tet2025, "vi")).toBe("01/01 ÂL");
    expect(formatLunarShort(tet2025, "en")).toBe("01/01 Lunar");
    expect(formatLunarCaption(tet2025, "vi")).toBe("Âm lịch: Ngày 01 tháng 01 năm Ất Tỵ");
    expect(formatLunarCaption(tet2025, "en")).toBe("Lunar date: Day 01, month 01, Ất Tỵ year (2025)");

    const leap2025 = toVietnameseLunar(2025, 8, 8)!;
    expect(formatLunarShort(leap2025, "vi")).toBe("15/06N ÂL");
    expect(formatLunarShort(leap2025, "en")).toBe("15/06L Lunar");
    expect(formatLunarCaption(leap2025, "vi")).toBe("Âm lịch: Ngày 15 tháng 06 (nhuận) năm Ất Tỵ");

    expect(lunarDaySub(new Date(2026, 10, 9), "vi")).toEqual({ text: "1/10", highlight: true });
    expect(lunarDaySub(new Date(2025, 6, 25), "vi")).toEqual({ text: "1/6N", highlight: true });
    expect(lunarDaySub(new Date(2025, 6, 25), "en")).toEqual({ text: "1/6L", highlight: true });
    expect(lunarDaySub(new Date(2024, 8, 17), "vi")).toEqual({ text: "15", highlight: true });
    expect(lunarDaySub(new Date(2026, 11, 1), "vi")).toEqual({ text: "23" });
  });

  it("returns undefined gracefully for invalid dates or dates outside 1900..2100", () => {
    expect(toVietnameseLunar(1900, 1, 30)).toBeUndefined();
    expect(toVietnameseLunar(2101, 1, 1)).toBeUndefined();
    expect(toVietnameseLunar(2026, 2, 29)).toBeUndefined();
    expect(lunarFromIsoValue("not-a-date", "date", "Asia/Ho_Chi_Minh")).toBeUndefined();
  });
});

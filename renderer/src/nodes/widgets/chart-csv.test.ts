import { describe, expect, it, vi } from "vitest";
import type { ChartWidgetData } from "../../schema";
import { allocateShareTenths, buildChartCsv, defuseCsvCell, downloadChartCsv, encodeCsvRecord } from "./chart-csv";

describe("defuseCsvCell", () => {
  it("neutralizes spreadsheet formulas including leading spaces and control chars, while leaving plain numbers intact", () => {
    expect(defuseCsvCell("=cmd|'/C calc'!A0")).toBe("'=cmd|'/C calc'!A0");
    expect(defuseCsvCell("=HYPERLINK(\"https://evil.example\")")).toBe("'=HYPERLINK(\"https://evil.example\")");
    expect(defuseCsvCell("+84903123214")).toBe("'+84903123214");
    expect(defuseCsvCell("+cmd|'/C calc'!A0")).toBe("'+cmd|'/C calc'!A0");
    expect(defuseCsvCell("@admin")).toBe("'@admin");
    expect(defuseCsvCell("  =CMD()")).toBe("'  =CMD()");
    expect(defuseCsvCell("   +1+1")).toBe("'   +1+1");
    expect(defuseCsvCell("\t=1+1")).toBe("'\t=1+1");
    expect(defuseCsvCell("\r=1+1")).toBe("'\r=1+1");
    expect(defuseCsvCell("-")).toBe("'-");
    expect(defuseCsvCell("-1+1")).toBe("'-1+1");
    expect(defuseCsvCell("-12.5")).toBe("-12.5");
    expect(defuseCsvCell("100000")).toBe("100000");
    expect(defuseCsvCell("Bánh kem dâu")).toBe("Bánh kem dâu");
  });
});

describe("encodeCsvRecord", () => {
  it("quotes commas, double quotes, and newlines per RFC 4180", () => {
    expect(encodeCsvRecord(["Bánh, kem", 'Loại "đặc biệt"', "Dòng 1\nDòng 2"])).toBe(
      '"Bánh, kem","Loại ""đặc biệt""","Dòng 1\nDòng 2"\r\n',
    );
  });
});

describe("allocateShareTenths", () => {
  it("sums to exactly 1000 tenths (100.0%) for positive series and returns zeros for all-zero", () => {
    const thirds = allocateShareTenths([1, 1, 1]);
    expect(thirds.reduce((a, b) => a + b, 0)).toBe(1000);
    expect(thirds).toEqual([334, 333, 333]);
    expect(allocateShareTenths([0, 0, 0])).toEqual([0, 0, 0]);
  });
});

describe("buildChartCsv", () => {
  it("emits UTF-8 BOM, defuses headers and labels, and appends Share column for donut charts", () => {
    const data: ChartWidgetData = {
      labels: ["Đã thanh toán", "  =CMD()", "Hàng, trả về"],
      series: [{ name: "=SUM(A1:A2)", values: [60, 30, 10] }],
    };
    const csv = buildChartCsv({
      data,
      isDonut: true,
      categoryLabel: "Mục",
      shareLabel: "Tỷ trọng",
      locale: "vi",
    });

    expect(csv.startsWith("\uFEFF")).toBe(true);
    const lines = csv.slice(1).split("\r\n");
    expect(lines).toEqual([
      "Mục,'=SUM(A1:A2),Tỷ trọng",
      'Đã thanh toán,60,"60,0%"',
      "'  =CMD(),30,\"30,0%\"",
      '"Hàng, trả về",10,"10,0%"',
      "",
    ]);
  });

  it("omits Share column for non-donut multi-series charts and formats English locale cleanly", () => {
    const data: ChartWidgetData = {
      labels: ["01/12", "02/12"],
      series: [
        { name: "Online", values: [1200000, 1500000] },
        { name: "Store", values: [800000, 900000] },
      ],
    };
    const csv = buildChartCsv({
      data,
      isDonut: false,
      categoryLabel: "Item",
      shareLabel: "Share",
      locale: "en",
    });
    expect(csv).toBe("\uFEFFItem,Online,Store\r\n01/12,1200000,800000\r\n02/12,1500000,900000\r\n");
  });

  it("triggers a Blob download with text/csv UTF-8 MIME type", () => {
    const createUrl = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:chart-csv");
    const revokeUrl = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const clicked: Array<{ href: string; download: string }> = [];
    const origClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function click() {
      clicked.push({ href: this.href, download: this.download });
    };
    try {
      downloadChartCsv("orders-by-status-30d.csv", "\uFEFFMục,Số đơn\r\n");
      expect(createUrl).toHaveBeenCalledTimes(1);
      expect(clicked).toEqual([{ href: "blob:chart-csv", download: "orders-by-status-30d.csv" }]);
    } finally {
      HTMLAnchorElement.prototype.click = origClick;
      createUrl.mockRestore();
      revokeUrl.mockRestore();
    }
  });
});

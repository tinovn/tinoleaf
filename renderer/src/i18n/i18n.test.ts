// The two text files stay in step: same keys, same kind of value, no empty or broken sentence, and no Vietnamese
// left in the English file (except the language's own name, written in that language).
import { describe, expect, it } from "vitest";
import { en } from "./en";
import { lowerFirst } from "./index";
import { getLocaleUiLabels } from "./registry";
import { vi, type Text } from "./vi";

const VI_LOWER = "àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ";
const VIETNAMESE = new RegExp(`[${VI_LOWER}${VI_LOWER.toUpperCase()}]`);
const hasVietnamese = (s: string) => VIETNAMESE.test(s.normalize("NFC"));

type FnKey = { [K in keyof Text]: Text[K] extends (...args: never[]) => string ? K : never }[keyof Text];
type Args<K extends FnKey> = Text[K] extends (...args: infer P) => string ? P : never;

// Sample calls for every sentence that takes values; the type makes a new function key without samples fail typecheck.
const samples: { [K in FnKey]: Args<K>[] } = {
  retryAfterSeconds: [[1], [30]],
  newPasswordHint: [[8], [12]],
  resetSub: [["minhanh@example.com"]],
  twoFactorCodesCount: [[0], [1], [8]],
  retryAfterMinutes: [[1], [14]],
  schemaMismatch: [[1, "2"]],
  unsupported: [["chart"]],
  listCreate: [["sản phẩm"]],
  listSearch: [[[]], [["tên"]], [["tên", "mã"]]],
  listFilters: [["sản phẩm"]],
  listCaption: [["sản phẩm"]],
  listTotal: [["1.204", "sản phẩm"]],
  listEmptyTitle: [["sản phẩm"]],
  filterAllOf: [["Trạng thái"]],
  openRow: [["Bánh mì"]],
  rowActions: [["Bánh mì"]],
  copyValue: [["Mã sản phẩm"]],
  formCreate: [["sản phẩm"]],
  created: [["sản phẩm"]],
  ruleMaxLength: [["120"]],
  ruleMin: [["0"]],
  ruleMax: [["1.000"]],
  deleteTitle: [["sản phẩm"]],
  deleteText: [["Bánh mì"]],
  bulkDeleteTitle: [["3", "sản phẩm"]],
  deleted: [["sản phẩm"]],
  loginTitleOf: [["Shop"]],
  moneyLabel: [
    ["Giá bán", "VND"],
    ["Giá bán", "USD"],
  ],
  actionReasonTooShort: [["10"]],
  actionReasonTooLong: [["1.000"]],
  ruleMinItems: [["2"]],
  ruleMaxItems: [["5"]],
  ruleMaxTagLength: [["32"]],
  removeItem: [["Ghi chữ"]],
  forceDeleteTitle: [["sản phẩm"]],
  forceDeleteText: [["Bánh trung thu 2025"]],
  bulkForceDeleteTitle: [["2", "sản phẩm"]],
  softDeleteText: [["Bánh mì"]],
  softDeleted: [["sản phẩm"]],
  tabErrorCount: [[1], [2]],
  relationAttach: [["nhãn"]],
  relationMore: [["11"]],
  relationRest: [["40"]],
  relationEditTitle: [["đơn hàng"]],
  relationAttachLabel: [["nhãn"]],
  relationAttachPlaceholder: [["nhãn"]],
  relationAttachRequired: [["nhãn"]],
  relationDetachTitle: [["nhãn"]],
  relationDetachOneText: [["Bán chạy"]],
  relationDetachManyTitle: [["2", "nhãn"]],
  relationEmptyTitle: [["đơn hàng"]],
  relationEmptyHasManyText: [["đơn hàng"]],
  relationEmptyBelongsToManyText: [["nhãn"]],
  relationSearchPlaceholder: [["đơn hàng"]],
  csvExportSelected: [["1"], ["3"]],
  csvImportTitle: [["sản phẩm"]],
  csvImportDescription: [["1.000", "2 MB"]],
  csvFileTooLarge: [["2 MB"]],
  csvImportRowErrorsTitle: [["1"], ["2"]],
  csvImportRowLine: [["4", "SKU"]],
  csvImportMoreErrors: [["1"], ["5"]],
  notificationsUnreadBadge: [[1], [5]],
  uploadLimitSingle: [["2 MB"]],
  uploadLimitMultiple: [["5", "2 MB"]],
  uploadMaxFiles: [["1"], ["5"]],
  uploadFileTooLarge: [["2 MB"]],
  uploadProgressLabel: [["banh-kem.webp"]],
  uploadRemove: [["banh-kem.webp"]],
  uploadDismissError: [["banh-kem.webp"]],
  uploadMoveUp: [["banh-kem.webp"]],
  uploadMoveDown: [["banh-kem.webp"]],
  imageEntryOpen: [["Ảnh sản phẩm"]],
  imageEntryOpenIndex: [["Ảnh sản phẩm", 1, 3]],
  imageEntryCounter: [[1, 3]],
  jsonInvalid: [
    [1, 7],
    [3, 12],
  ],
  repeaterItemDefault: [[1], [3]],
  repeaterMoveUp: [["Kích cỡ"]],
  repeaterMoveDown: [["Kích cỡ"]],
  repeaterClone: [["Kích cỡ"]],
  repeaterDelete: [["Kích cỡ"]],
  repeaterDeleteTitle: [["Kích cỡ"]],
  repeaterCollapse: [["Kích cỡ"]],
  repeaterExpand: [["Kích cỡ"]],
  repeaterMinItems: [["1"], ["3"]],
  repeaterMaxItems: [["10"], ["200"]],
  reorderHandleLabel: [[1, "Họ và tên"]],
  reorderPickedUp: [["Họ và tên", 2, 5]],
  reorderMovedUp: [["Họ và tên", 1, 5]],
  reorderMovedDown: [["Họ và tên", 3, 5]],
  reorderDropped: [["Họ và tên", 1, 5]],
  reorderCancelled: [["Họ và tên", 2, 5]],
  clusterNavSelect: [["Cài đặt"]],
  dashboardPeriodPrevious: [["42.100.000 đ"]],
  tableToggleColumn: [["Ghi chú"]],
  filterSentenceLead: [["Đơn hàng"]],
  filterConditionField: [[1], [2]],
  filterConditionOperator: [[1], [2]],
  filterConditionValue: [[1], [2]],
  filterNextDaysChip: [[1], [7]],
  filterConditionValueFrom: [[1]],
  filterConditionValueTo: [[1]],
  filterRemoveCondition: [[1], [2]],
  filterDatePresetLabel: [["Ngày đặt"]],
  filterPresetCustom: [["Ngày đặt"]],
  filterDateFromChip: [["Ngày đặt", "01/12/2026"]],
  filterDateToChip: [["Ngày đặt", "22/12/2026"]],
  inlineEditTriggerLabel: [["Giá bán"]],
  inlineEditSaved: [["Giá bán"]],
  shortcutsActionsLabel: [["Đơn lớn từ 500k"]],
  shortcutsSavedToast: [["Đơn gấp hôm nay"]],
  shortcutsUpdatedToast: [["Đơn gấp hôm nay"]],
  shortcutsDeletedToast: [["Đơn gấp hôm nay"]],
  shortcutsDeleteConfirmTitle: [["Đơn gấp hôm nay"]],
  summaryFilteredLead: [["128", "đơn hàng"]],
  summarySelectedLead: [["2"]],
  conflictCellChanged: [["410.000 đ"]],
  quickViewRowLabel: [["Lan Nguyễn"]],
  quickViewPosition: [[1, 25]],
  formCreatedAnother: [["sản phẩm"]],
  uploadConstraintMaxFiles: [["5"]],
  uploadConstraintFormats: [["JPG, PNG, WebP"]],
  uploadConstraintMaxEach: [["2 MB"]],
};

const call = (fn: unknown, args: readonly unknown[]) => (fn as (...a: readonly unknown[]) => unknown)(...args);
const plain = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D");
const plainArgs = (args: readonly unknown[]) =>
  args.map((a) => (typeof a === "string" ? plain(a) : Array.isArray(a) ? a.map((s: string) => plain(s)) : a));

const keys = Object.keys(vi) as (keyof Text)[];
const locales: [string, Text][] = [
  ["vi", vi],
  ["en", en],
];

describe("vi.ts and en.ts", () => {
  it("have exactly the same keys", () => {
    expect(Object.keys(en).sort()).toEqual([...keys].sort());
  });

  it.each(keys)("%s has the same kind of value in both", (key) => {
    const [a, b] = [vi[key], en[key]];
    expect(typeof b).toBe(typeof a);
    if (typeof a === "function" && typeof b === "function") expect(b.length).toBe(a.length);
  });

  it("have samples for every sentence that takes values", () => {
    const fnKeys = keys.filter((key) => typeof vi[key] === "function");
    expect(Object.keys(samples).sort()).toEqual(fnKeys.sort());
  });
});

describe.each(locales)("%s.ts values", (_, text) => {
  it.each(keys.filter((key) => typeof text[key] === "string"))("%s is a trimmed, non-empty sentence", (key) => {
    const value = text[key] as string;
    expect(value).not.toBe("");
    expect(value.trim()).toBe(value);
  });

  it.each(Object.keys(samples) as FnKey[])("%s returns a whole sentence", (key) => {
    for (const args of samples[key]) {
      const value = call(text[key], args);
      expect(typeof value).toBe("string");
      expect(value).not.toBe("");
      expect(value).not.toMatch(/undefined|NaN|\[object/);
    }
  });
});

describe("spelling of Vietnamese", () => {
  // "Xóa", not "Xoá": the mark stands on the first vowel when nothing follows the pair. "quý" and "toán" are not that case.
  const OLD = /(?<!q)(?:o[áàảãạéèẻẽẹ]|u[ýỳỷỹỵ])(?!\p{L})/iu;

  it("has one style in the panel's texts and in the labels of the design system", () => {
    expect(OLD.test("Xoá") && OLD.test("tuỳ chọn") && !OLD.test("quý, quỹ, toán, khoảng, Xóa")).toBe(true);
    const labels = getLocaleUiLabels("vi")!;
    const written = [
      ...keys.flatMap((key) =>
        typeof vi[key] === "string" ? [vi[key]] : samples[key as FnKey].map((args) => String(call(vi[key], args))),
      ),
      ...Object.values(labels).map((label) => (typeof label === "function" ? String(call(label, ["1", "2", "3"])) : String(label))),
    ];
    expect(written.filter((text) => OLD.test(text))).toEqual([]);
  });
});

describe("en.ts", () => {
  it.each(keys.filter((key) => key !== "langVi"))("%s has no Vietnamese letter", (key) => {
    const value = en[key];
    if (typeof value === "string") {
      expect(hasVietnamese(value), value).toBe(false);
      return;
    }
    // Called with the samples stripped of accents, so only the sentence itself can bring Vietnamese letters.
    for (const args of samples[key as FnKey]) {
      const out = String(call(value, plainArgs(args)));
      expect(hasVietnamese(out), out).toBe(false);
    }
  });

  it("detects Vietnamese letters, composed or not", () => {
    expect(hasVietnamese("Tạo sản phẩm")).toBe(true);
    expect(hasVietnamese("Đ")).toBe(true);
    expect(hasVietnamese("Tạo")).toBe(true);
    expect(hasVietnamese("Create product, 390,000 ₫ × 2 — done")).toBe(false);
  });
});

describe("lowerFirst (an app label inside a renderer sentence)", () => {
  it.each([
    ["Mã sản phẩm", "vi", "mã sản phẩm"],
    ["Đơn hàng", "vi", "đơn hàng"],
    ["SKU", "vi", "SKU"],
    ["VAT rate", "en", "VAT rate"],
    ["Product", "en", "product"],
    ["A", "en", "a"],
  ])("%s (%s) → %s", (label, locale, lowered) => {
    expect(lowerFirst(label, locale)).toBe(lowered);
  });
});

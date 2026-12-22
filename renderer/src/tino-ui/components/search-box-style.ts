// tino-ui 2.22.1 (5dbf3c0). Không sửa tay: chạy sync
// Khung dùng chung cho SearchBox và nút tìm trên Topbar (2.10.0; 2.14.0 viền line-2, di chuột ink-4): nền panel, bo 10, focus fieldBox.
import { fieldBox } from "./utils";

export type SearchBoxSize = "sm" | "md";

export const SEARCH_BOX_HEIGHT: Record<SearchBoxSize, string> = {
  sm: "h-9",
  md: "h-[42px]",
};

/** (2.11.0) Kiểu ô: "field" (mặc định, bo 10 px) hoặc "filter" (hàng lọc trang danh sách: viên bo tròn hết cao 38 px
 *  như khu khách Tino). */
export type FieldVariant = "field" | "filter";

/** Class khung ô tìm dùng chung: nền panel, viền nghỉ line-2, di chuột ink-4, bo góc 10 px (hoặc viên khi `pill`), focus kiểu fieldBox. */
export function searchBoxFrame(options?: { within?: boolean; pill?: boolean }): string {
  return fieldBox({ within: options?.within }).replace(/\brounded-tile\b/, options?.pill ? "rounded-full" : "rounded-[10px]");
}

// tino-ui 2.21.0 (fb38f53). Không sửa tay: chạy sync
// Hàng lọc chuẩn của trang danh sách (2.10.0; 2.11.0 theo `.kh-tools` của khu khách Tino): đặt ngoài thẻ bảng, phía
// trên, cách bảng 12 px. Ô tìm luôn đứng đầu hàng; ô chọn và viên lọc dạng viên bo tròn hết (ô 38 px, viên 34 px);
// nút bên phải. Không nhãn nổi trên ô, không nút "Lọc"/"Tìm": đổi là áp ngay. Có điều kiện lọc thì dòng
// "Đang lọc: … Xoá lọc" ngay dưới hàng.
// ≤ 1024 px: ô tìm một hàng riêng rộng hết. ≤ 767 px: ô chọn xuống dòng theo nội dung (mỗi ô ≥ 160 px, giãn hết hàng), viên lọc cuộn ngang có mép mờ.
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { useLabels } from "../context/tino-ui-provider";
import { FilterChips, SearchBox } from "./controls";
import { CollapsedFilterControl } from "./filter-bar-panel";
import { SelectInput, type SelectOption } from "./form";
import { cx, FOCUS_RING } from "./utils";

export interface FilterBarSearch {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  delay?: number;
  shortcut?: string;
}

export interface FilterBarSelect {
  key: string;
  /** Nhãn cho trình đọc màn hình (`aria-label`) khi vẽ trên hàng; hiện phía trên ô khi bật `collapseSelects`. */
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<string | SelectOption>;
  disabled?: boolean;
  className?: string;
}

/** (2.11.0) Viên lọc trong hàng lọc: dùng khi có ≤ 5 lựa chọn (nhiều hơn thì dùng ô chọn). */
export interface FilterBarChips {
  value: string;
  /** [giá trị, nhãn, số đếm?]; bỏ số đếm hoặc truyền `null`/`undefined` cho từng viên không có tổng; giá trị "" là "tất cả". */
  options: Array<[string, string, (number | null)?]>;
  onChange: (value: string) => void;
  /** Tên nhóm viên cho trình đọc màn hình; mặc định nhãn `filter` ("Lọc"). */
  label?: string;
}

/** (2.11.0) Một điều kiện đang lọc, hiện trong dòng "Đang lọc". */
export interface FilterBarActiveItem {
  key: string;
  /** Chữ hiện, VD "Trạng thái: Hết hạn" hoặc "Từ khoá: tiembanh". */
  label: string;
  /** Có thì viên có nút × bỏ riêng điều kiện này. */
  onRemove?: () => void;
}

export interface FilterBarProps {
  /** Ô tìm, luôn đứng đầu hàng: viên 38 px rộng tới 320 px; ≤ 1024 px một hàng riêng rộng hết. */
  search?: FilterBarSearch;
  /** (2.12.0) Điều khiển tìm riêng do app đưa vào (VD `Combobox variant="filter"` chọn người nhận hoặc tài khoản)
   *  thay cho `SearchBox` mặc định; đứng đầu hàng cùng bề rộng (rộng tới 320 px, ≤ 1024 px một hàng riêng rộng hết). */
  searchSlot?: ReactNode;
  /** Ô chọn thả xuống dạng viên 38 px, rộng 150–240 px theo nội dung; ≤ 767 px xuống dòng theo nội dung (mỗi ô ≥ 160 px, giãn hết hàng). */
  selects?: FilterBarSelect[];
  /** (2.18.0) Gom các `selects` (và `children` nếu có) vào nút "Bộ lọc" cạnh ô tìm: khung nổi từ 768 px, tấm trượt từ đáy dưới 768 px. Mặc định `false`. */
  collapseSelects?: boolean;
  /** (2.18.0) Số điều kiện đang bật hiện trên huy hiệu nút "Bộ lọc" khi bật `collapseSelects`. Không truyền thì đếm các `selects` có `value !== ""`. */
  collapsedCount?: number;
  /** (2.11.0) Viên lọc có số đếm, đứng sau ô chọn. */
  chips?: FilterBarChips;
  /** (2.11.0) Các điều kiện đang lọc: có ít nhất một thì hiện dòng "Đang lọc: … Xoá lọc" dưới hàng. */
  active?: { items: FilterBarActiveItem[]; onClear: () => void };
  /** Nút bên phải (VD "Xuất CSV"); không cần nút "Lọc" hay "Tìm". */
  actions?: ReactNode;
  /** Điều khiển lọc bổ sung đặt cùng cụm ô chọn (tuỳ chọn). */
  children?: ReactNode;
  /** Nhãn vùng lọc cho trình đọc màn hình; mặc định `labels.filter`. */
  label?: string;
  className?: string;
}

/** Mẫu hàng lọc chuẩn cho trang danh sách: lọc áp ngay khi đổi, không nhãn trên đầu ô, không cần nút "Tìm". */
export function FilterBar({
  search,
  searchSlot,
  selects,
  collapseSelects = false,
  collapsedCount,
  chips,
  active,
  actions,
  children,
  label,
  className,
}: FilterBarProps) {
  const labels = useLabels();
  const hasSelects = Boolean(selects && selects.length > 0) || Boolean(children);
  const activeItems = active?.items ?? [];

  return (
    <div role="group" aria-label={label ?? labels.filter} className={cx("min-w-0", className)}>
      <div className="flex flex-wrap items-center gap-2.5">
        {searchSlot ? (
          <div className="min-w-0 flex-[0_1_320px] max-desk:flex-[1_1_100%]">{searchSlot}</div>
        ) : search ? (
          <SearchBox
            variant="filter"
            value={search.value}
            onChange={search.onChange}
            placeholder={search.placeholder}
            delay={search.delay}
            shortcut={search.shortcut}
            className="min-w-0 flex-[0_1_320px] max-desk:flex-[1_1_100%]"
          />
        ) : null}
        {hasSelects &&
          (collapseSelects ? (
            <CollapsedFilterControl
              selects={selects}
              collapsedCount={collapsedCount}
              onClear={active?.onClear}
            >
              {children}
            </CollapsedFilterControl>
          ) : (
            // Dưới 768 px xuống dòng theo nội dung: mỗi ô tối thiểu 160 px (min-w-40), rộng theo lựa chọn dài nhất và giãn
            // hết hàng để nhãn dài ("Trên cửa hàng: tất cả") không bị cắt ở 390 px.
            <div className="flex min-w-0 items-center gap-2.5 max-md:w-full max-md:flex-wrap">
              {selects?.map((s) => (
                <SelectInput
                  key={s.key}
                  variant="filter"
                  aria-label={s.label}
                  value={s.value}
                  disabled={s.disabled}
                  onChange={(e) => s.onChange(e.target.value)}
                  options={s.options}
                  className={cx(
                    "md:w-auto md:min-w-[150px] md:max-w-[240px] max-md:w-auto max-md:min-w-40 max-md:max-w-full max-md:flex-[1_1_auto]",
                    s.className,
                  )}
                />
              ))}
              {children}
            </div>
          ))}
        {chips && (
          <FilterChips
            value={chips.value}
            options={chips.options}
            onChange={chips.onChange}
            label={chips.label}
            className="max-md:w-full"
          />
        )}
        {actions && (
          // Dưới 768 px chỉ giãn nút có chữ (button không aria-label); chip và nút chỉ có icon giữ cỡ tự nhiên.
          <div className="ml-auto flex shrink-0 flex-wrap items-center gap-2 max-md:w-full max-md:[&>button:not([aria-label])]:flex-1">
            {actions}
          </div>
        )}
      </div>
      {active && activeItems.length > 0 && (
        <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-[13px]">
          <span className="text-ink-3">{labels.activeFilters}</span>
          {activeItems.map((item) => (
            <span
              key={item.key}
              className={cx(
                "inline-flex h-7 max-w-full items-center gap-0.5 rounded-full bg-panel-3 pl-2.5 font-medium text-ink-2",
                item.onRemove ? "pr-1" : "pr-2.5",
              )}
            >
              <span className="truncate">{item.label}</span>
              {item.onRemove && (
                <button
                  type="button"
                  onClick={item.onRemove}
                  aria-label={labels.removeFilter(item.label)}
                  className={cx("grid size-5 shrink-0 place-items-center rounded-full hover:bg-line-2 hover:text-ink", FOCUS_RING)}
                >
                  <X aria-hidden="true" className="size-3.5" strokeWidth={2.2} />
                </button>
              )}
            </span>
          ))}
          <button
            type="button"
            onClick={active.onClear}
            className={cx("rounded-md px-1 font-semibold text-brand-ink hover:underline", FOCUS_RING)}
          >
            {labels.clearFilters}
          </button>
        </div>
      )}
    </div>
  );
}

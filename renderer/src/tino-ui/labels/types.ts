// tino-ui 2.21.0 (fb38f53). Không sửa tay: chạy sync
// Mọi chữ hiển thị của tino-ui. App truyền `labels` (Partial) vào TinoUIProvider để đè bản tiếng Việt.
export interface Labels {
  close: string;
  cancel: string;
  confirm: string;
  copy: string;
  copied: string;
  retry: string;
  /** Tiền tố mã lỗi trong ErrorState, VD "Mã lỗi: E503". */
  errorCode: (code: string) => string;
  filter: string;
  search: string;
  /** Phím tắt hiện trên ô tìm của thanh trên. */
  searchShortcut: string;
  /** (2.8.0) Nút xoá nhanh chữ đang nhập trong SearchBox. */
  clearSearch: string;
  /** (2.15.0) Nhãn danh sách gợi ý tìm kiếm trong khung thả xuống của Topbar. */
  searchSuggestions: string;
  /** (2.15.1) Dòng báo đang tải gợi ý trong khung tìm thả xuống của Topbar. */
  searchLoading: string;
  /** (2.15.1) Dòng báo khi khung tìm thả xuống của Topbar có chữ nhưng không có gợi ý nào. */
  searchEmpty: string;
  noMatch: string;
  breadcrumbs: string;
  steps: string;
  uptimeHistory: string;
  flowWhen: string;
  flowWait: string;
  flowDo: string;
  flowIf: string;
  flowEnd: string;
  /** Nút thêm việc vào một cột của bảng việc. */
  addToColumn: (column: string) => string;
  navigation: string;
  /** Sau tên mục điều hướng bị khoá theo gói (2.3.0). */
  navLocked: string;
  /** (2.4.0) Nút/dòng đổi giao diện. */
  themeToLight: string;
  themeToDark: string;
  /** (2.5.0) Sau liên kết mở thẻ mới, cho trình đọc màn hình. */
  opensNewTab: string;
  mainMenu: string;
  showMore: string;
  backToTop: string;
  openMenu: string;
  toggleMenu: string;
  signOut: string;
  accountMenu: string;
  roles: string;
  quotaUsed: string;
  liveTraffic: string;
  currentPicker: string;
  staffBadge: string;
  loginSteps: string;
  /** Sau tên bước đã xong, cho trình đọc màn hình (VD "(xong)"). */
  stepDone: string;
  otpGroup: string;
  /** Nhãn từng ô mã, VD "Chữ số 1 trên 6". */
  otpDigit: (index: number, total: number) => string;
  /** Gợi ý ô gõ tên trong hộp thoại xác nhận, VD 'Gõ "shop.vn" để xác nhận'. */
  typeToConfirm: (name: string) => string;
  reason: string;
  reasonHint: string;
  /** Tiêu đề khối thao tác nguy hiểm trong trang cài đặt. */
  dangerZone: string;
  rowActions: string;
  selectAll: string;
  selectRow: string;
  /** Số hàng đã chọn, VD "3 đã chọn". */
  selectedCount: (n: number) => string;
  clearSelection: string;
  loading: string;
  pagination: string;
  prevPage: string;
  nextPage: string;
  /** Nhãn nút số trang, VD "Trang 3". */
  pageN: (n: number) => string;
  /** Dòng tóm tắt, VD "1–20 / 1.284" (2.11.0, trước là "1–25 trên 1.284"); `noun` (2.11.0) do app truyền, VD
   *  "dịch vụ" → "1–20 / 135 dịch vụ". Nhãn app tự đè với 3 tham số vẫn dùng được. */
  rangeOf: (from: number, to: number, total: number, noun?: string) => string;
  /** (2.11.0) Phân trang gọn dưới 640 px, VD "Trang 3 / 7". */
  pageOf: (page: number, count: number) => string;
  pageSize: string;
  /** Tuỳ chọn số dòng, VD "20 / trang" (2.11.0, trước là "25 dòng"). */
  rowsPerPage: (n: number) => string;
  /** (2.11.0) Đầu dòng các điều kiện đang lọc, VD "Đang lọc:". */
  activeFilters: string;
  /** (2.11.0) Nút bỏ mọi điều kiện lọc (dòng "Đang lọc", khung bộ lọc gọn và trạng thái không có kết quả). */
  clearFilters: string;
  /** (2.18.0) Nút mở và tiêu đề khung bộ lọc gọn trên `FilterBar` khi bật `collapseSelects`. */
  filtersButton: string;
  /** (2.11.0) Nhãn nút bỏ một điều kiện lọc, VD "Bỏ lọc Trạng thái: Hết hạn". */
  removeFilter: (label: string) => string;
  sortAsc: string;
  sortDesc: string;
  noResults: string;
  /** Nút chân bảng tải nối thêm (2.2.0). */
  loadMore: string;
  loadingMore: string;
  notifications: string;
  /** (2.12.0) Nhãn nhóm và hai ô của `DateRangeInput` trên hàng lọc. */
  dateRange: string;
  dateFrom: string;
  dateTo: string;
  clearDateRange: string;
  /** (2.12.0) Nhãn trạng thái chỉ đọc theo quyền của `RowButton` khi không truyền `readOnlyReason`. */
  readOnly: string;
  /** (2.12.0) Định dạng rút gọn cho trục dọc biểu đồ (VD "1,5 nghìn", "2,5 triệu"). */
  compactNumber: (n: number) => string;
  /** (2.12.0) Chữ thay cho phần trăm khi hạn mức không giới hạn (QuotaChip pct=null). */
  unlimited: string;
  /** (2.12.0) Nhãn nhóm chọn ngôn ngữ trên thanh trên và trong menu tài khoản (Topbar.locale). */
  language: string;
  /** (2.16.0) Ngôn ngữ lịch cho `DateTimeInput` và `DateRangeInput`. */
  dateLocale: "vi" | "en";
  /** (2.16.0) Gợi ý định dạng trong ô `DateTimeInput` và `DateRangeInput`. */
  datePlaceholder: string;
  dateTimePlaceholder: string;
  timePlaceholder: string;
  /** (2.16.0) Nhãn nút mở lớp chọn ngày/giờ (`aria-label`). */
  openDatePicker: string;
  openDateTimePicker: string;
  openTimePicker: string;
  openDateRangePicker: string;
  /** (2.16.0) Nhãn hộp thoại lớp chọn ngày/giờ (`role="dialog"`). */
  datePickerDialog: string;
  dateTimePickerDialog: string;
  timePickerDialog: string;
  dateRangePickerDialog: string;
  /** (2.16.0) Tiêu đề cột giờ/phút và nút chân lớp chọn ngày/giờ. */
  dateHour: string;
  dateMinute: string;
  dateClear: string;
  dateToday: string;
  dateNow: string;
  dateDone: string;
  /** (2.16.0) Tên tháng trong ô chọn tháng (1–12), VD "Tháng 12" / "December". */
  dateMonth: (month: number) => string;
  /** (2.16.0) Tiêu đề tháng và năm của lịch, VD "Tháng 12/2026" / "December 2026". */
  dateMonthYear: (month: number, year: number) => string;
  /** (2.19.0) Chữ ẩn cho trình đọc màn hình trong lúc tải mô-đun lịch của `DateTimeInput` và `DateRangeInput`. */
  calendarLoading: string;
  /** (2.19.0) Thông báo khi tải mô-đun lịch thất bại trong `DateTimeInput` và `DateRangeInput`. */
  calendarLoadFailed: string;
  /** (2.19.0) Nút thử tải lại mô-đun lịch khi thất bại trong `DateTimeInput` và `DateRangeInput`. */
  calendarRetry: string;
  /** (2.20.0) Nhãn đọc màn hình cho chip môi trường trong `AccountMenu` (`env`), VD "Môi trường: Bản thử". */
  environment: string;
}

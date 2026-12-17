// tino-ui 2.19.1 (994cf40). Không sửa tay: chạy sync
// Tách bộ nạp lịch ra tệp riêng để ứng dụng không dùng được chunk tải sau có thể thay đúng tệp này
// bằng bản nạp sẵn (import tĩnh từ "./datetime-popover-panels" và trả về Promise.resolve)
// mà không phải sửa datetime-input.tsx.

let pending: Promise<typeof import("./datetime-popover-panels")> | undefined;

/** Tải mô-đun lịch (một lần); gọi sớm để lịch mở ngay. Nếu tải hỏng sẽ đặt lại để lần sau tải lại được. */
export function loadDateTimePanels() {
  if (!pending) {
    pending = import("./datetime-popover-panels").catch((err: unknown) => {
      pending = undefined;
      throw err;
    });
  }
  return pending;
}

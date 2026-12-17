// tino-ui 2.19.0 (f729de5). Không sửa tay: chạy sync
// Nội bộ (không xuất ra index): AppFrame cho Sidebar biết lần đóng ngăn kéo gần nhất có trả focus về nút mở không.
// Đóng bằng Esc, lớp phủ, nút: trả focus. Đóng vì đổi trang (URL đổi, bấm mục menu sang trang khác): không trả,
// focus đi theo trang mới (2.6.0).
import { createContext, useContext, type RefObject } from "react";

export interface FrameNavLeave {
  /** false khi lần đóng gần nhất là do đổi trang. */
  returnFocus: RefObject<boolean>;
  /** Đóng ngăn kéo vì đổi trang. */
  leaveNav: () => void;
}

export const FrameNavLeaveContext = createContext<FrameNavLeave>({ returnFocus: { current: true }, leaveNav: () => {} });

export const useFrameNavLeave = (): FrameNavLeave => useContext(FrameNavLeaveContext);

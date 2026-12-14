// tino-ui 2.11.3 (424e9ec). Không sửa tay: chạy sync
// Khung app Tino v2 (DESIGN-SYSTEM §5): thanh bên + thanh trên cùng màu (token frame-*), vùng nội dung nền
// canvas bo góc 24, tự cuộn. Khu nhân viên: area="nhan-vien" đặt data-area="admin" ở gốc khung, token frame-*
// đổi sang nền mực + neon.
// AppFrame giữ hai trạng thái của khung và đặt lên <html> (biến bố cục trong tino.css đọc ở :root):
// - thu gọn thanh bên: data-mini="1" (chỉ có tác dụng từ 1025 px); app có thể điều khiển để lưu localStorage;
// - ngăn kéo (≤1024 px): data-nav="open" (app mới nên dùng `onNavOpenChange` thay vì đọc thuộc tính này).
// Ngăn kéo tự đóng khi URL đổi (2.6.0): sự kiện popstate/hashchange (lùi, tiến, đổi #) và prop `locationKey` (app
// đưa pathname của router; đổi trang bằng pushState không phát sự kiện nào). Đóng vì đổi trang thì không trả focus.
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { installFocusModality } from "../../focus-modality";
import { cx } from "../utils";
import { FrameNavLeaveContext } from "./frame-nav-leave";

export type FrameArea = "khach" | "nhan-vien";

export interface FrameState {
  area: FrameArea;
  mini: boolean;
  toggleMini: () => void;
  navOpen: boolean;
  /** id của thanh bên, cho `aria-controls` của nút mở ngăn kéo. */
  navId: string;
  openNav: () => void;
  closeNav: () => void;
}

const FrameContext = createContext<FrameState>({
  area: "khach",
  mini: false,
  toggleMini: () => {},
  navOpen: false,
  navId: "",
  openNav: () => {},
  closeNav: () => {},
});

/** Trạng thái khung cho Sidebar, Topbar và nút tự làm của app. */
export const useFrame = (): FrameState => useContext(FrameContext);

export interface AppFrameProps {
  area?: FrameArea;
  sidebar: ReactNode;
  topbar: ReactNode;
  children: ReactNode;
  /** Thu gọn có kiểm soát (app lưu lựa chọn). Bỏ trống thì khung tự giữ. */
  mini?: boolean;
  onMiniChange?: (mini: boolean) => void;
  /** id của <main>, cho liên kết "bỏ qua tới nội dung" của app. */
  mainId?: string;
  /** (2.6.0) Chuỗi đổi khi trang đổi, VD `useLocation().pathname` của react-router: đổi thì ngăn kéo đang mở tự đóng.
   *  Lùi/tiến và đổi # đã tự bắt bằng popstate/hashchange. */
  locationKey?: string;
  /** (2.6.0) Gọi khi ngăn kéo (≤1024 px) mở hoặc đóng, thay cho việc đọc `<html data-nav>`. */
  onNavOpenChange?: (open: boolean) => void;
  /** (2.7.0) Bề rộng vùng nội dung: "default" giới hạn 1760 px (2.8.0, trước là 1480: màn 1920 chỉ dùng 1416 px);
   *  "full" trải hết khung cho trang rộng (VD bảng
   *  Kanban: dải cột tự cuộn ngang, trang cuộn dọc). App đặt theo trang, VD `width={isBoard ? "full" : undefined}`. */
  width?: "default" | "full";
  className?: string;
}

function useHtmlAttr(name: string, value: string | null) {
  useEffect(() => {
    const html = document.documentElement;
    if (value === null) return;
    html.setAttribute(name, value);
    return () => html.removeAttribute(name);
  }, [name, value]);
}

export function AppFrame({
  area = "khach",
  sidebar,
  topbar,
  children,
  mini,
  onMiniChange,
  mainId = "noi-dung",
  locationKey,
  onNavOpenChange,
  width = "default",
  className,
}: AppFrameProps) {
  const [ownMini, setOwnMini] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const isMini = mini ?? ownMini;
  const toggleMini = useCallback(() => {
    if (mini === undefined) setOwnMini(!isMini);
    onMiniChange?.(!isMini);
  }, [mini, isMini, onMiniChange]);
  // Lần đóng gần nhất có trả focus về nút mở không (Sidebar đọc lúc ngăn kéo đóng).
  const returnFocus = useRef(true);
  const openNav = useCallback(() => {
    returnFocus.current = true;
    setNavOpen(true);
  }, []);
  const closeNav = useCallback(() => {
    returnFocus.current = true;
    setNavOpen(false);
  }, []);
  const leaveNav = useCallback(() => {
    returnFocus.current = false;
    setNavOpen(false);
  }, []);
  const navId = useId();
  const navLeave = useMemo(() => ({ returnFocus, leaveNav }), [leaveNav]);

  // Viền focus chỉ cho bàn phím (2.7.0); app không bọc TinoUIProvider vẫn có.
  useEffect(installFocusModality, []);
  useHtmlAttr("data-mini", isMini ? "1" : null);
  useHtmlAttr("data-nav", navOpen ? "open" : null);

  // Ngăn kéo chỉ có ở ≤1024 px: nới cửa sổ ra rộng hơn thì đóng.
  useEffect(() => {
    if (!navOpen || typeof window.matchMedia !== "function") return;
    const wide = window.matchMedia("(min-width: 1025px)");
    const onChange = () => wide.matches && setNavOpen(false);
    wide.addEventListener("change", onChange);
    return () => wide.removeEventListener("change", onChange);
  }, [navOpen]);

  // Đổi trang khi ngăn kéo đang mở: lùi/tiến, đổi # (popstate, hashchange).
  useEffect(() => {
    if (!navOpen) return;
    window.addEventListener("popstate", leaveNav);
    window.addEventListener("hashchange", leaveNav);
    return () => {
      window.removeEventListener("popstate", leaveNav);
      window.removeEventListener("hashchange", leaveNav);
    };
  }, [navOpen, leaveNav]);

  // Đổi trang bằng router của app (pushState): app đưa locationKey.
  const lastKey = useRef(locationKey);
  useEffect(() => {
    if (lastKey.current === locationKey) return;
    lastKey.current = locationKey;
    leaveNav();
  }, [locationKey, leaveNav]);

  const notify = useRef(onNavOpenChange);
  useEffect(() => {
    notify.current = onNavOpenChange;
  }, [onNavOpenChange]);
  const wasOpen = useRef(navOpen);
  useEffect(() => {
    if (wasOpen.current === navOpen) return;
    wasOpen.current = navOpen;
    notify.current?.(navOpen);
  }, [navOpen]);

  const state = useMemo(
    () => ({ area, mini: isMini, toggleMini, navOpen, openNav, closeNav, navId }),
    [area, isMini, toggleMini, navOpen, openNav, closeNav, navId],
  );

  return (
    <FrameContext.Provider value={state}>
      <FrameNavLeaveContext.Provider value={navLeave}>
        <div
          data-area={area === "nhan-vien" ? "admin" : undefined}
          className={cx("min-h-dvh overflow-x-clip bg-frame-bg font-sans text-[15px] text-ink antialiased", className)}
        >
          {sidebar}
          <div className="flex h-dvh min-w-0 flex-col bg-frame-bg pl-(--side-w) transition-[padding] duration-300 ease-tino">
            {topbar}
            {/* `relative`: phần tử absolute trong nội dung (VD chữ sr-only) lấy hộp cuộn làm khối chứa nên bị cắt và
                cuộn theo; thiếu nó, khối chứa là khung nhìn và trang cuộn thêm khoảng trống (WAF 390 px, ~430 px). */}
            <div className="relative min-h-0 flex-1 overflow-y-auto rounded-(--frame-r) bg-canvas shadow-[inset_1px_1px_0_var(--color-line)]">
              <main
                id={mainId}
                tabIndex={-1}
                className={cx("p-(--page-pad) focus:outline-hidden", width === "full" ? "min-w-0" : "max-w-[1760px]")}
              >
                {children}
              </main>
            </div>
          </div>
        </div>
      </FrameNavLeaveContext.Provider>
    </FrameContext.Provider>
  );
}

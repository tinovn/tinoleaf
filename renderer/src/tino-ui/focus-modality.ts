// tino-ui 2.18.0 (f6ac44f). Không sửa tay: chạy sync
// Viền focus chỉ cho bàn phím (2.7.0). Bấm chuột vào nút thì nút giữ focus nhưng không có viền (:focus-visible không
// khớp). Chromium lại bật :focus-visible cho phần tử đang có focus khi người dùng nhấn MỘT PHÍM BẤT KỲ không kèm Cmd/
// Ctrl/Alt: Shift (chụp màn hình bằng Shift+Cmd+4, cuộn ngang bằng Shift + lăn chuột), PageDown, mũi tên để cuộn trang.
// Viền hiện ra ở nút vừa bấm dù người dùng không đi bằng bàn phím (Sếp 12/12: "click nhiều chỗ có border").
// Cách sửa: sau một cú bấm chuột/chạm, <html data-modality="pointer"> và tino.css làm viền trong suốt. Chỉ khi bàn
// phím thật sự dời focus (Tab, mũi tên trong nhóm tab, Esc đóng menu trả focus…) thì bỏ thuộc tính, viền hiện lại.
// Phím chỉ cuộn trang hay phím bổ trợ không dời focus nên không bật viền.

let installed = false;

export function installFocusModality(): void {
  if (installed || typeof document === "undefined") return;
  installed = true;
  const html = document.documentElement;
  let keyHeld = false;
  const pointer = () => {
    keyHeld = false;
    html.setAttribute("data-modality", "pointer");
  };
  const keyboard = () => html.removeAttribute("data-modality");
  document.addEventListener("pointerdown", pointer, true);
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Tab") keyboard();
      else keyHeld = true;
    },
    true,
  );
  document.addEventListener("keyup", () => (keyHeld = false), true);
  // Focus dời đi khi đang giữ phím (handler của component gọi focus(), kể cả trong effect sau lần vẽ lại).
  document.addEventListener("focusin", () => keyHeld && keyboard(), true);
}

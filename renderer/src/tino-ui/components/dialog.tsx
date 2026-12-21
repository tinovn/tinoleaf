// tino-ui 2.21.0 (fb38f53). Không sửa tay: chạy sync
// Hộp thoại (DESIGN-SYSTEM §6): rộng tối đa 440, bo 20, đệm 24, Huỷ đứng trước nút chính.
// a11y: role="dialog" + aria-modal, bẫy focus, Esc và bấm nền để đóng, trả focus khi đóng (useOverlay).
// 2.3.0: cao tối đa bằng khung nhìn trừ lề; phần đầu và chân đứng yên, mô tả + nội dung cuộn bên trong.
// `closeOnBackdrop={false}`: bấm nền không đóng (hộp có form, có lý do, hay mật khẩu hiện một lần); Esc và nút đóng vẫn đóng.
// ConfirmDialog có 3 kiểu: xác nhận thường, gõ tên để xác nhận, bắt buộc ghi lý do (khu nhân viên,
// thao tác không hoàn tác được). Lý do trả qua onConfirm(reason); app tự gửi lên API.
import { X } from "lucide-react";
import { useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useLabels } from "../context/tino-ui-provider";
import { Button } from "./button";
import { TextInput } from "./form";
import { useOverlay } from "./use-overlay";
import { cx, FOCUS_RING } from "./utils";

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  /** Câu mô tả dưới tiêu đề, đọc làm aria-describedby. */
  description?: ReactNode;
  children?: ReactNode;
  /** Các nút ở chân, Huỷ trước nút chính. */
  footer?: ReactNode;
  /** (2.3.0) Bấm nền thì đóng (mặc định có). Tắt cho hộp có form hoặc dữ liệu chỉ hiện một lần. */
  closeOnBackdrop?: boolean;
  className?: string;
}

export function Dialog({ open, onClose, title, description, children, footer, closeOnBackdrop = true, className }: DialogProps) {
  const labels = useLabels();
  const titleId = useId();
  const descId = useId();
  const panel = useRef<HTMLDivElement>(null);
  useOverlay(open, panel, onClose);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-80 grid place-items-center p-4">
      <div aria-hidden="true" onClick={closeOnBackdrop ? onClose : undefined} className="absolute inset-0 bg-scrim" />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        className={cx(
          "relative flex max-h-[calc(100dvh-32px)] w-full max-w-[440px] flex-col gap-4 rounded-card bg-panel p-6 text-ink shadow-pop focus:outline-hidden",
          className,
        )}
      >
        <div className="flex shrink-0 items-start justify-between gap-3">
          <h2 id={titleId} className="text-[19px] font-bold tracking-[-0.01em]">
            {title}
          </h2>
          <button
            type="button"
            aria-label={labels.close}
            onClick={onClose}
            className={cx(
              "-mt-1 -mr-1.5 grid size-8 place-items-center rounded-full text-ink-3 hover:bg-panel-3 hover:text-ink",
              FOCUS_RING,
            )}
          >
            <X className="size-[18px]" strokeWidth={2} />
          </button>
        </div>
        {/* Vùng cuộn tràn ra sát mép panel (-mx-6 px-6, -my-1 py-1) để viền focus của ô nhập không bị cắt. */}
        {(description || children) && (
          <div className="-mx-6 -my-1 flex min-h-0 flex-col gap-4 overflow-y-auto px-6 py-1">
            {description && (
              <p id={descId} className="text-sm leading-relaxed text-ink-2">
                {description}
              </p>
            )}
            {children}
          </div>
        )}
        {footer && <div className="mt-2 flex shrink-0 flex-wrap justify-end gap-2.5">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

type ConfirmKind =
  | { kind?: "confirm" }
  /** Gõ đúng `name` (VD tên miền) mới bấm được nút chính. */
  | { kind: "type-name"; name: string }
  /** Bắt buộc ghi lý do, tối thiểu `minReason` ký tự sau khi bỏ khoảng trắng (mặc định 1). */
  | { kind: "reason"; minReason?: number };

export type ConfirmDialogProps = Omit<DialogProps, "footer" | "children"> &
  ConfirmKind & {
    confirmLabel: string;
    cancelLabel?: string;
    /** "danger" cho thao tác xoá hoặc không hoàn tác được. */
    tone?: "primary" | "danger";
    /** Đang gửi: khoá nút chính. */
    busy?: boolean;
    /** Kiểu "reason" nhận lý do đã bỏ khoảng trắng hai đầu; kiểu khác nhận chuỗi rỗng. */
    onConfirm: (reason: string) => void;
    children?: ReactNode;
  };

export function ConfirmDialog(props: ConfirmDialogProps) {
  const { open, onClose, confirmLabel, cancelLabel, tone = "primary", busy, onConfirm, children, ...rest } = props;
  const labels = useLabels();
  const fieldId = useId();
  const [value, setValue] = useState("");
  const close = () => {
    setValue("");
    onClose();
  };
  const typed = value.trim();
  const ready =
    props.kind === "type-name"
      ? typed === props.name
      : props.kind === "reason"
        ? typed.length >= Math.max(1, props.minReason ?? 1)
        : true;
  const submit = () => {
    if (!ready || busy) return;
    onConfirm(props.kind === "reason" ? typed : "");
    setValue("");
  };
  const field =
    props.kind === "type-name" ? (
      <label htmlFor={fieldId} className="text-sm text-ink-2">
        {labels.typeToConfirm(props.name)}
      </label>
    ) : props.kind === "reason" ? (
      <label htmlFor={fieldId} className="flex flex-col gap-0.5">
        <span className="text-sm font-semibold text-ink">{labels.reason}</span>
        <span className="text-[13px] text-ink-3">{labels.reasonHint}</span>
      </label>
    ) : null;
  return (
    <Dialog
      open={open}
      onClose={close}
      title={rest.title}
      description={rest.description}
      closeOnBackdrop={rest.closeOnBackdrop}
      className={rest.className}
      footer={
        <>
          <Button kind="secondary" onClick={close}>
            {cancelLabel ?? labels.cancel}
          </Button>
          <Button kind={tone === "danger" ? "danger" : "primary"} disabled={!ready || busy} onClick={submit}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
      {field && (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          {field}
          <TextInput
            id={fieldId}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            mono={props.kind === "type-name"}
            required
          />
        </form>
      )}
    </Dialog>
  );
}

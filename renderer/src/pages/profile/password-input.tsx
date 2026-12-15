// Password box with a show/hide button, as in the design system's "bao-mat" pattern, with its label, hint and
// the server's error for the field below it.
import { Eye, EyeOff } from "lucide-react";
import { useId, useState } from "react";
import { cx, fieldBox, FOCUS_RING } from "../../tino-ui";
import { useText } from "../../i18n";

export interface PasswordInputProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: "current-password" | "new-password";
  hint?: string;
  error?: string;
  autoFocus?: boolean;
}

export function PasswordInput({ label, value, onChange, autoComplete, hint, error, autoFocus }: PasswordInputProps) {
  const t = useText();
  const id = useId();
  const [shown, setShown] = useState(false);
  const describedBy = [hint ? `${id}-hint` : "", error ? `${id}-error` : ""].filter(Boolean).join(" ") || undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold text-ink">
        {label}
      </label>
      <div className={cx("flex h-[42px] w-full min-w-0 items-center gap-1 pr-1.5 pl-3.5", fieldBox({ within: true, invalid: Boolean(error) }))}>
        <input
          id={id}
          type={shown ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          autoFocus={autoFocus}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className="h-[38px] min-w-0 flex-1 border-0 bg-transparent text-sm placeholder:text-ink-3 focus:outline-hidden"
        />
        <button
          type="button"
          aria-label={shown ? t.hidePassword : t.showPassword}
          onClick={() => setShown((v) => !v)}
          className={cx(
            "grid size-8 shrink-0 place-items-center rounded-lg text-ink-3 transition-colors hover:bg-panel-3 hover:text-ink",
            FOCUS_RING,
          )}
        >
          {shown ? (
            <EyeOff aria-hidden="true" className="size-4" strokeWidth={2} />
          ) : (
            <Eye aria-hidden="true" className="size-4" strokeWidth={2} />
          )}
        </button>
      </div>
      {hint && (
        <p id={`${id}-hint`} className="max-w-[72ch] text-[12.5px] leading-normal text-ink-3">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-[13px] leading-normal text-bad">
          {error}
        </p>
      )}
    </div>
  );
}

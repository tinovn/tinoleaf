"use client";
// Tinoleaf brand mark: two-layer leaf inside the high-contrast button surface, paired with the wordmark.
import { cx } from "@tino/ui";

export function LeafIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false" className={className}>
      <path
        d="M20 3.5C11.2 3.5 4 8 4 15.2c0 3 1.9 5.3 4.8 5.3C16.1 20.5 20 12.6 20 3.5Z"
        fill="currentColor"
        className="opacity-45"
      />
      <path d="M20 3.5C11.2 3.5 4 8 4 15.2c0 1.6.5 3 1.5 3.9L20 3.5Z" fill="currentColor" />
      <path d="M2.8 21.2 13 11" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

/** Square leaf badge: 28 px in the horizontal logo, 34 px standalone. */
export function TinoleafMark({ size = "md" }: { size?: "sm" | "md" }) {
  return (
    <span
      className={cx(
        "grid shrink-0 place-items-center bg-tl-btn text-tl-btn-ink",
        size === "sm" ? "size-7 rounded-lg" : "size-[34px] rounded-[10px]",
      )}
    >
      <LeafIcon className={size === "sm" ? "size-[18px]" : "size-5"} />
    </span>
  );
}

/** Horizontal brand lockup: leaf square + Tinoleaf wordmark. */
export function TinoleafLogo() {
  return (
    <span className="flex shrink-0 items-center gap-2.5">
      <TinoleafMark size="sm" />
      <b className="text-[17px] font-bold tracking-[-0.02em] text-tl-ink">Tinoleaf</b>
    </span>
  );
}

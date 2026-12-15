"use client";
// Tinoleaf brand, the same as the panel's (renderer/src/brand, approved 14/12/2026): a two-layer leaf in the
// theme's ink colour, and the large faint leaf of the sign-in page. No Tino logo or product colour.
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

/** Ô vuông: 34 px (thanh bên thu gọn) hoặc 28 px (trong logo ngang). */
export function TinoleafMark({ size = "md" }: { size?: "sm" | "md" }) {
  return (
    <span
      className={cx(
        "grid shrink-0 place-items-center bg-ink text-panel",
        size === "sm" ? "size-7 rounded-lg" : "size-[34px] rounded-[10px]",
      )}
    >
      <LeafIcon className={size === "sm" ? "size-[18px]" : "size-5"} />
    </span>
  );
}

/** Logo ngang: ô lá + chữ "Tinoleaf". Ở thanh bên chữ theo màu khung. */
export function TinoleafLogo({ tone = "ink" }: { tone?: "ink" | "frame" }) {
  return (
    <span className="flex shrink-0 items-center gap-2">
      <TinoleafMark size="sm" />
      <b
        className={cx(
          "text-[17px] font-[750] tracking-[-0.03em]",
          tone === "frame" ? "text-frame-ink" : "text-ink",
        )}
      >
        Tinoleaf
      </b>
    </span>
  );
}

/** The sign-in page's picture: a large faint leaf with its veins, still (nothing moves). */
export function LeafArt({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 400 400"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
      className={cx("size-full", className)}
    >
      <g transform="translate(40 20) scale(14)" fill="currentColor">
        <path d="M20 3.5C11.2 3.5 4 8 4 15.2c0 3 1.9 5.3 4.8 5.3C16.1 20.5 20 12.6 20 3.5Z" className="opacity-10" />
        <path d="M20 3.5C11.2 3.5 4 8 4 15.2c0 1.6.5 3 1.5 3.9L20 3.5Z" className="opacity-[.06]" />
      </g>
      <g fill="none" stroke="currentColor" strokeLinecap="round" className="opacity-20" strokeWidth="2">
        <path d="M80 300 320 70" />
        <path d="M150 232 120 150M200 184 180 100M250 136 250 72M150 232 230 240M200 184 290 190M250 136 310 138" />
      </g>
    </svg>
  );
}

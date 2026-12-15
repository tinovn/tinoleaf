"use client";
// Tinoleaf brand mark: two-layer leaf inside the high-contrast button surface, paired with the wordmark,
// plus the monochrome GitHub repository mark used in the site header.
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

export function GitHubIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false" className={className}>
      <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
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

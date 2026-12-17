// Tinoleaf brand, neutral and apart from Tino's tools: a two-layer leaf drawn in code (back layer faded), in the
// theme's ink colour so it follows light and dark. Draft from the design branch, waiting for the owner's approval.
// An app logo (`panel.brand.logo_url`) replaces it when it is a same-origin URL (CSP `img-src 'self'`).
import { cx } from "../tino-ui";
import type { Brand } from "../schema";

const NAME = "Tinoleaf";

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

/** Square mark: 34 px (collapsed sidebar) or 28 px (inside the horizontal logo). */
export function TinoleafMark({ size = "md", tone = "ink" }: { size?: "sm" | "md"; tone?: "ink" | "frame" }) {
  return (
    <span
      className={cx(
        "grid shrink-0 place-items-center",
        tone === "frame" ? "bg-frame-ink text-frame-bg" : "bg-ink text-panel",
        size === "sm" ? "size-7 rounded-lg" : "size-[34px] rounded-[10px]",
      )}
    >
      <LeafIcon className={size === "sm" ? "size-[18px]" : "size-5"} />
    </span>
  );
}

/** Horizontal logo: leaf mark + "Tinoleaf". In the sidebar the word takes the frame's ink colour. */
export function TinoleafLogo({ tone = "ink" }: { tone?: "ink" | "frame" }) {
  return (
    <span className="flex shrink-0 items-center gap-2">
      <TinoleafMark size="sm" tone={tone} />
      <b className={cx("text-[17px] font-[750] tracking-[-0.03em]", tone === "frame" ? "text-frame-ink" : "text-ink")}>
        {NAME}
      </b>
    </span>
  );
}

/** The app's logo URL when it is on this origin over http(s); anything else is ignored. */
export function sameOriginLogo(brand: Brand, origin: string = window.location.origin): string | null {
  if (!brand.logo_url) return null;
  try {
    const url = new URL(brand.logo_url, origin);
    return url.origin === origin && (url.protocol === "https:" || url.protocol === "http:") ? url.href : null;
  } catch {
    return null;
  }
}

/** Logo of the panel: the app's own image, or the Tinoleaf leaf. */
export function PanelLogo({ brand, tone = "ink", mark }: { brand: Brand; tone?: "ink" | "frame"; mark?: boolean }) {
  const src = sameOriginLogo(brand);
  // In the sidebar (tone "frame") the logo starts at the menu icons' column (nav items are inset 12 px) and an
  // app logo is drawn larger, as the frame's brand row is 40 px high.
  if (src) {
    return (
      <img
        src={src}
        alt={brand.name}
        className={cx(
          "w-auto shrink-0 object-contain",
          mark ? "size-[34px] rounded-[10px]" : tone === "frame" ? "ml-3 h-9 max-w-36" : "h-7 max-w-40",
        )}
      />
    );
  }
  if (mark) return <TinoleafMark tone={tone} />;
  return tone === "frame" ? (
    <span className="ml-3 flex shrink-0">
      <TinoleafLogo tone={tone} />
    </span>
  ) : (
    <TinoleafLogo tone={tone} />
  );
}

/** Centered app logo for AuthHero.canvas when the panel sets a same-origin `logo_url`. */
export function LoginHeroLogo({ src, name }: { src: string; name: string }) {
  return (
    <div className="grid size-full place-items-center px-12 pt-12 pb-40">
      <div className="grid max-w-60 place-items-center rounded-frame border border-white/10 bg-white/10 p-6 backdrop-blur-md">
        <img src={src} alt={name} className="max-h-32 max-w-44 object-contain" />
      </div>
    </div>
  );
}

// Picture of the sign-in page: a large faint leaf and its veins in the hero's ink colour, drawn in SVG from tokens.
// Still by design (nothing moves), so it is the same with prefers-reduced-motion. Draft, waiting for approval.
export function LoginArt() {
  return (
    <svg
      viewBox="0 0 400 400"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
      className="size-full text-auth-hero-ink"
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

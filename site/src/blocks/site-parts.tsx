"use client";
// Parts shared by Home and Docs: text with `code`, the ink code block with a copy button, links drawn as buttons,
// the language switch, the site header and footer.
import { CopyButton, DuoIcon, IconButton, Note, Segmented, cx, FOCUS_RING, useTinoLink } from "@tino/ui";
import { ArrowRight, ChevronDown, ChevronUp, Menu, X } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { TinoleafLogo } from "../brand";
import { DEMO_EMAIL, DEMO_GO_URL, DEMO_PASSWORD, DEMO_RUST_URL, siteText } from "../content/site-text";
import { useSiteEnv } from "../env";
import { useLang } from "../i18n";

/** Switches the language on the same page. */
export function LangSwitch({ className }: { className?: string }) {
  const { lang, setLang } = useSiteEnv();
  const s = siteText(lang);
  return (
    <Segmented
      label={s.langGroup}
      value={lang}
      onChange={setLang}
      options={[
        ["vi", "Tiếng Việt"],
        ["en", "English"],
      ]}
      className={className}
    />
  );
}

/** Text with `code`: split into <code> elements, never inserted as HTML. */
export function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split("`").map((part, i) =>
        i % 2 === 1 ? (
          <code key={i} className="rounded-md bg-panel-3 px-1.5 py-0.5 font-mono text-[0.88em] text-ink [overflow-wrap:anywhere]">
            {part}
          </code>
        ) : (
          part
        ),
      )}
    </>
  );
}

/** Code block: file name (if any), language and a copy button on top; optional height cap with expand toggle. */
export function CodeSample({
  code,
  lang,
  file,
  collapsible = false,
  className,
}: {
  code: string;
  lang: string;
  file?: string;
  collapsible?: boolean;
  className?: string;
}) {
  const s = siteText(useLang());
  const [expanded, setExpanded] = useState(false);
  const codeId = useId();
  const lineCount = code.split("\n").length;
  const canCollapse = collapsible && lineCount > 18;
  const collapsed = canCollapse && !expanded;

  return (
    <figure className={cx("min-w-0 overflow-hidden rounded-card bg-adm text-code-ink", className)}>
      <figcaption className="flex h-12 items-center gap-3 border-b border-adm-line pr-2.5 pl-4">
        <span className="min-w-0 flex-1 truncate font-mono text-[12.5px] text-adm-text">{file ?? ""}</span>
        <span className="font-mono text-[11.5px] font-semibold tracking-[0.06em] text-adm-text uppercase">
          {lang}
        </span>
        <CopyButton text={code} label={s.copyCode} />
      </figcaption>
      {/* Keep source indentation: long lines scroll inside the block (focusable for the keyboard), the page
          itself never scrolls sideways. */}
      <div className="relative">
        <pre
          id={codeId}
          tabIndex={0}
          className={cx(
            "overflow-x-auto px-4 py-3.5 font-mono text-[13px] leading-[1.7] whitespace-pre [tab-size:4]",
            collapsed && "max-h-[420px] overflow-y-hidden",
            FOCUS_RING,
          )}
        >
          <code>{code}</code>
        </pre>
        {collapsed && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-linear-to-t from-adm via-adm/85 to-transparent"
          />
        )}
      </div>
      {canCollapse && (
        <div className="flex items-center justify-between gap-3 border-t border-adm-line px-4 py-2">
          <span className="font-mono text-[12px] text-adm-muted tabular-nums">
            {lineCount} {s.codeLines}
          </span>
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={codeId}
            onClick={() => setExpanded((prev) => !prev)}
            className={cx(
              "inline-flex h-9 items-center gap-1.5 rounded-ctl px-3.5 text-[13px] font-semibold text-code-ink hover:bg-adm-hover",
              FOCUS_RING,
            )}
          >
            {expanded ? s.codeCollapse : s.codeExpand}
            {expanded ? (
              <ChevronUp aria-hidden="true" className="size-4" strokeWidth={2} />
            ) : (
              <ChevronDown aria-hidden="true" className="size-4" strokeWidth={2} />
            )}
          </button>
        </div>
      )}
    </figure>
  );
}

const LINK_KIND = {
  primary: "bg-brand-fill text-on-brand shadow-btn hover:bg-brand-fill-hover",
  secondary: "bg-panel text-ink shadow-ctl hover:text-brand-ink",
};

/** A link drawn as a button (the design system's Button takes no href). */
export function LinkButton({
  href,
  kind = "primary",
  size = "md",
  icon,
  children,
}: {
  href: string;
  kind?: keyof typeof LINK_KIND;
  size?: "md" | "lg";
  icon?: ReactNode;
  children: ReactNode;
}) {
  const { Link } = useTinoLink();
  return (
    <Link
      href={href}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-ctl font-semibold whitespace-nowrap transition-colors duration-200",
        size === "lg" ? "h-12 px-5 text-[15px]" : "h-10 px-4 text-sm",
        LINK_KIND[kind],
        FOCUS_RING,
      )}
    >
      {icon}
      {children}
    </Link>
  );
}

/** Live demo links, shared credentials, and 30-minute reset notice (same-origin full-page links). */
export function LiveDemoCard({ className }: { className?: string }) {
  const s = siteText(useLang());
  return (
    <div className={cx("rounded-card border border-line bg-panel p-6 shadow-card max-sm:p-4", className)}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap gap-3">
          <LinkButton
            href={DEMO_RUST_URL}
            size="lg"
            icon={<ArrowRight aria-hidden="true" className="size-[18px]" strokeWidth={2} />}
          >
            {s.demoRust}
          </LinkButton>
          <LinkButton
            href={DEMO_GO_URL}
            kind="secondary"
            size="lg"
            icon={<ArrowRight aria-hidden="true" className="size-[18px]" strokeWidth={2} />}
          >
            {s.demoGo}
          </LinkButton>
        </div>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-ctl bg-panel-2 px-4 py-3 text-sm text-ink-2">
          <div className="inline-flex items-center gap-2">
            <span>{s.demoAccountLabel}:</span>
            <code className="font-mono font-semibold text-ink">{DEMO_EMAIL}</code>
            <CopyButton text={DEMO_EMAIL} label={s.demoCopyEmail} />
          </div>
          <div className="inline-flex items-center gap-2">
            <span>{s.demoPasswordLabel}:</span>
            <code className="font-mono font-semibold text-ink">{DEMO_PASSWORD}</code>
            <CopyButton text={DEMO_PASSWORD} label={s.demoCopyPassword} />
          </div>
        </div>
      </div>
      <Note className="mt-4">
        <span className="tabular-nums">{s.demoResetNotice}</span>
      </Note>
    </div>
  );
}

export function SiteHeader({ current }: { current: "home" | "docs" | "none" }) {
  const { lang, theme, toggleTheme, href } = useSiteEnv();
  const { Link } = useTinoLink();
  const s = siteText(lang);
  const dark = theme === "dark";
  const [open, setOpen] = useState(false);
  const links: Array<[string, string, boolean]> = [
    [href.docs(), s.navDocs, current === "docs"],
    [href.docs("quickstart"), s.navQuick, false],
  ];
  const link = (block: boolean) =>
    links.map(([to, label, on]) => (
      <Link
        key={to}
        href={to}
        onClick={() => setOpen(false)}
        aria-current={on ? "page" : undefined}
        className={cx(
          "inline-flex h-9 items-center rounded-full px-3 text-sm font-medium whitespace-nowrap text-ink-2 hover:bg-panel-3 hover:text-ink",
          on && "bg-panel-3 font-semibold text-ink",
          block && "h-10",
          FOCUS_RING,
        )}
      >
        {label}
      </Link>
    ));
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-panel">
      <div className="flex h-16 w-full items-center gap-3 px-[clamp(16px,4vw,40px)]">
        <IconButton
          label={s.menu}
          aria-expanded={open}
          aria-controls="tl-site-menu"
          onClick={() => setOpen(!open)}
          className="lg:hidden"
        >
          {open ? <X className="size-5" strokeWidth={2} /> : <Menu className="size-5" strokeWidth={2} />}
        </IconButton>
        <Link href={href.home()} onClick={() => setOpen(false)} className={cx("rounded-lg", FOCUS_RING)}>
          <TinoleafLogo />
        </Link>
        <nav aria-label={s.navDocs} className="ml-3 flex gap-1 max-lg:hidden">
          {link(false)}
        </nav>
        <span className="flex-1" />
        <LangSwitch className="max-md:hidden" />
        <IconButton label={s.themeToggle} onClick={toggleTheme}>
          <DuoIcon name={dark ? "sun" : "moon"} className="size-5" />
        </IconButton>
        <span className="max-sm:hidden">
          <LinkButton href={href.docs("installation")}>{s.start}</LinkButton>
        </span>
      </div>
      {open && (
        <nav
          id="tl-site-menu"
          aria-label={s.menu}
          className="flex flex-col gap-1 border-t border-line px-4 py-3 lg:hidden"
        >
          {link(true)}
          <LangSwitch className="mt-2 self-start md:hidden" />
        </nav>
      )}
    </header>
  );
}

export function SiteFooter() {
  const { lang, href } = useSiteEnv();
  const { Link } = useTinoLink();
  const s = siteText(lang);
  return (
    <footer className="border-t border-line">
      <div className="flex w-full flex-wrap items-center justify-between gap-x-6 gap-y-3 px-[clamp(16px,4vw,40px)] py-6 text-[13.5px] text-ink-3">
        <span>
          Tinoleaf · MIT · {s.by}
        </span>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <Link href={href.docs()} className={cx("text-ink-2 hover:text-ink", FOCUS_RING)}>
            {s.navDocs}
          </Link>
          <Link href={href.docs("quickstart")} className={cx("text-ink-2 hover:text-ink", FOCUS_RING)}>
            {s.navQuick}
          </Link>
        </div>
      </div>
    </footer>
  );
}

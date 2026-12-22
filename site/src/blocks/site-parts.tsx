"use client";
// Shared chrome and building blocks across Home, Docs, and 404:
// announcement bar, sticky header with globe language switcher, GitHub repository link, and dark/light toggle,
// four-column footer with GitHub and llms.txt, rich inline text, pre-highlighted code sample, and live demo card.
import { CopyButton, Note, cx, FOCUS_RING, useTinoLink } from "@tino/ui";
import { ArrowRight, ChevronDown, ChevronRight, ChevronUp, Globe, Moon, Sun } from "lucide-react";
import { usePathname } from "next/navigation";
import { useId, useState, type ReactNode } from "react";
import { GitHubIcon, TinoleafLogo } from "../brand";
import { DEMO_EMAIL, DEMO_GO_URL, DEMO_INDUSTRIES_URL, DEMO_PASSWORD, DEMO_RUST_URL, siteText } from "../content/site-text";
import { toggleSiteLangPath, useSiteEnv } from "../env";
import { useLang } from "../i18n";
import { TOKEN_CLASS, type HighlightedLine } from "../lib/code-highlight";
import type { DocEdition } from "../lib/docs-types";
import { GITHUB_REPO_URL } from "../lib/install-commands";
import { useServerStack } from "./stack-tabs";

/** Top release notice bar spanning the full viewport above the Home rails. */
export function AnnouncementBar({ edition }: { edition?: DocEdition }) {
  const { lang, href } = useSiteEnv();
  const { Link } = useTinoLink();
  const [stack] = useServerStack();
  const activeEdition = edition ?? stack;
  const s = siteText(lang);
  return (
    <div className="border-b border-tl-line bg-tl-bar px-4 py-[9px] text-center text-[13px] text-tl-muted">
      {s.previewNotice}
      <Link
        href={href.docs("getting-started/installation", lang, activeEdition)}
        className={cx("ml-2 rounded-sm text-tl-ac transition-colors hover:underline", FOCUS_RING)}
      >
        {s.announcementLink}
      </Link>
    </div>
  );
}

/** Globe-framed segmented language switcher preserving the current route across `/vi` and `/`. */
export function LangSwitch({ className }: { className?: string }) {
  const { lang } = useSiteEnv();
  const { Link } = useTinoLink();
  const pathname = usePathname() || (lang === "vi" ? "/vi" : "/");
  const s = siteText(lang);
  const viHref = toggleSiteLangPath(pathname, "vi");
  const enHref = toggleSiteLangPath(pathname, "en");

  return (
    <div
      role="group"
      aria-label={s.langGroup}
      className={cx(
        "flex h-11 items-center gap-0.5 rounded-[11px] border border-tl-line2 p-[3px] text-[13px]",
        className,
      )}
    >
      <Globe aria-hidden="true" className="mr-1 ml-[9px] size-4 shrink-0 text-tl-dim" strokeWidth={1.7} />
      <Link
        href={viHref}
        aria-current={lang === "vi" ? "page" : undefined}
        className={cx(
          "grid h-9 place-items-center rounded-[8px] px-3 whitespace-nowrap transition-colors",
          lang === "vi" ? "bg-tl-sel font-semibold text-tl-ink" : "text-tl-dim hover:text-tl-ac",
          FOCUS_RING,
        )}
      >
        Tiếng Việt
      </Link>
      <Link
        href={enHref}
        aria-current={lang === "en" ? "page" : undefined}
        className={cx(
          "grid h-9 place-items-center rounded-[8px] px-3 whitespace-nowrap transition-colors",
          lang === "en" ? "bg-tl-sel font-semibold text-tl-ink" : "text-tl-dim hover:text-tl-ac",
          FOCUS_RING,
        )}
      >
        English
      </Link>
    </div>
  );
}

const INLINE_TOKEN_RE = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\[([^\]]+)\]\(([^)\s]+)\))/g;

/** Inline Markdown text (`code`, **bold**, [label](href)) rendered into React elements, never raw HTML. */
export function Rich({ text }: { text: string }) {
  const { Link } = useTinoLink();
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  INLINE_TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = INLINE_TOKEN_RE.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    if (match[1]) {
      nodes.push(
        <code
          key={key++}
          className="rounded-md bg-panel-3 px-1.5 py-0.5 font-mono text-[0.88em] text-ink [overflow-wrap:anywhere]"
        >
          {match[1].slice(1, -1)}
        </code>,
      );
    } else if (match[2]) {
      nodes.push(
        <strong key={key++} className="font-semibold text-ink">
          {match[2].slice(2, -2)}
        </strong>,
      );
    } else if (match[3] && match[4] && match[5]) {
      nodes.push(
        <Link
          key={key++}
          href={match[5]}
          className={cx("rounded-sm text-tl-ac underline underline-offset-4 hover:opacity-85", FOCUS_RING)}
        >
          {match[4]}
        </Link>,
      );
    }
    lastIndex = INLINE_TOKEN_RE.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return <>{nodes}</>;
}

/** Code block for Docs: always dark (.tl-k), pre-highlighted lines, file name, language, copy button, and collapse toggle. */
export function CodeSample({
  code,
  lang,
  file,
  lines,
  collapsible = false,
  className,
}: {
  code: string;
  lang: string;
  file?: string;
  lines?: HighlightedLine[];
  collapsible?: boolean;
  className?: string;
}) {
  const s = siteText(useLang());
  const [expanded, setExpanded] = useState(false);
  const codeId = useId();
  const lineCount = lines ? lines.length : code.split("\n").length;
  const canCollapse = collapsible && lineCount > 18;
  const collapsed = canCollapse && !expanded;

  return (
    <figure
      className={cx(
        "tl-k min-w-0 overflow-hidden rounded-[10px] border border-tl-line bg-tl-code text-tl-ink",
        className,
      )}
    >
      <figcaption className="flex min-h-12 items-center gap-3 border-b border-tl-line pr-2.5 pl-4">
        <span className="min-w-0 flex-1 truncate font-mono text-[12.5px] text-tl-dim">{file ?? ""}</span>
        <span className="font-mono text-[11.5px] font-semibold tracking-[0.06em] text-tl-ac uppercase">{lang}</span>
        <CopyButton text={code} label={s.copyCode} />
      </figcaption>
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
          <code>
            {lines
              ? lines.map((line, idx) => (
                  <span key={line.n}>
                    {line.segs.map((seg, sIdx) => (
                      <span key={sIdx} className={TOKEN_CLASS[seg.kind]}>
                        {seg.t}
                      </span>
                    ))}
                    {idx < lines.length - 1 ? "\n" : ""}
                  </span>
                ))
              : code}
          </code>
        </pre>
        {collapsed && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-linear-to-t from-tl-code via-tl-code/85 to-transparent"
          />
        )}
      </div>
      {canCollapse && (
        <div className="flex items-center justify-between gap-3 border-t border-tl-line px-4 py-1.5">
          <span className="font-mono text-[12px] text-tl-dim tabular-nums">
            {lineCount} {s.codeLines}
          </span>
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={codeId}
            onClick={() => setExpanded((prev) => !prev)}
            className={cx(
              "inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg px-3.5 text-[13px] font-semibold text-tl-ink hover:bg-tl-panel",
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
  primary: "bg-tl-btn text-tl-btn-ink hover:opacity-90",
  secondary: "border border-tl-line2 bg-transparent text-tl-ink hover:border-tl-ac hover:text-tl-ac",
};

/** A link styled as a button for Docs and 404 CTAs (>= 44px height). */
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
        "inline-flex min-h-11 items-center justify-center gap-2 rounded-[9px] font-semibold whitespace-nowrap transition-colors duration-200",
        size === "lg" ? "px-[18px] text-[15px]" : "px-4 text-sm",
        LINK_KIND[kind],
        FOCUS_RING,
      )}
    >
      {icon}
      {children}
    </Link>
  );
}

/** Live demo links, shared credentials, and 30-minute reset notice for Docs. */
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
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl bg-panel-2 px-4 py-3 text-sm text-ink-2">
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

/** Sticky site header shared by Home, Docs, and 404. */
export function SiteHeader({
  current,
  framed = false,
  edition,
}: {
  current: "home" | "docs" | "none";
  framed?: boolean;
  edition?: DocEdition;
}) {
  const { lang, theme, toggleTheme, href } = useSiteEnv();
  const { Link } = useTinoLink();
  const [stack] = useServerStack();
  const activeEdition = edition ?? stack;
  const s = siteText(lang);
  const dark = theme === "dark";
  const themeLabel = dark ? s.themeToLight : s.themeToDark;
  const featuresHref = current === "home" ? "#tinh-nang" : `${href.home()}#tinh-nang`;

  return (
    <header
      className={cx(
        "sticky top-0 z-40 flex flex-wrap items-center gap-x-7 gap-y-3 border-b border-tl-line bg-tl-bg/95 py-3 backdrop-blur-sm",
        framed ? "px-7" : "w-full px-[clamp(16px,4vw,40px)]",
      )}
    >
      <Link href={href.home()} className={cx("rounded-lg", FOCUS_RING)}>
        <TinoleafLogo />
      </Link>
      <nav aria-label={s.navMain} className="flex flex-auto flex-wrap gap-x-[22px] gap-y-1 text-[14px] text-tl-muted">
        <Link
          href={featuresHref}
          className={cx("rounded-sm text-tl-muted transition-colors hover:text-tl-ac", FOCUS_RING)}
        >
          {s.navFeatures}
        </Link>
        <Link
          href={href.docs("", lang, activeEdition)}
          aria-current={current === "docs" ? "page" : undefined}
          className={cx(
            "rounded-sm transition-colors hover:text-tl-ac",
            current === "docs" ? "font-semibold text-tl-ink" : "text-tl-muted",
            FOCUS_RING,
          )}
        >
          {s.navDocs}
        </Link>
        <Link
          href={DEMO_RUST_URL}
          className={cx("rounded-sm text-tl-muted transition-colors hover:text-tl-ac", FOCUS_RING)}
        >
          {s.navDemoRust}
        </Link>
        <Link
          href={DEMO_GO_URL}
          className={cx("rounded-sm text-tl-muted transition-colors hover:text-tl-ac", FOCUS_RING)}
        >
          {s.navDemoGo}
        </Link>
      </nav>
      <div className="flex flex-wrap items-center gap-2">
        <LangSwitch />
        <a
          href={GITHUB_REPO_URL}
          aria-label={s.githubAria}
          title={s.githubAria}
          className={cx(
            "grid size-11 shrink-0 place-items-center rounded-[11px] border border-tl-line2 bg-transparent text-tl-ink transition-colors hover:border-tl-ac hover:text-tl-ac",
            FOCUS_RING,
          )}
        >
          <GitHubIcon className="size-[18px]" />
        </a>
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={themeLabel}
          title={themeLabel}
          className={cx(
            "grid size-11 shrink-0 cursor-pointer place-items-center rounded-[11px] border border-tl-line2 bg-transparent text-tl-ink transition-colors hover:border-tl-ac hover:text-tl-ac",
            FOCUS_RING,
          )}
        >
          {dark ? (
            <Sun aria-hidden="true" className="size-[18px]" strokeWidth={1.8} />
          ) : (
            <Moon aria-hidden="true" className="size-[18px]" strokeWidth={1.8} />
          )}
        </button>
        <Link
          href={href.docs("getting-started/quickstart", lang, activeEdition)}
          className={cx(
            "inline-flex h-11 items-center gap-1.5 rounded-[11px] bg-tl-btn px-4 text-[14px] font-semibold whitespace-nowrap text-tl-btn-ink transition-opacity hover:opacity-90 max-sm:hidden",
            FOCUS_RING,
          )}
        >
          {s.start}
          <ChevronRight aria-hidden="true" className="size-3.5" strokeWidth={2} />
        </Link>
      </div>
    </header>
  );
}

/** Four-column site footer matching the site v2 design, with GitHub repository and llms.txt links. */
export function SiteFooter({ framed = false, edition }: { framed?: boolean; edition?: DocEdition }) {
  const { lang, href } = useSiteEnv();
  const { Link } = useTinoLink();
  const [stack] = useServerStack();
  const activeEdition = edition ?? stack;
  const s = siteText(lang);
  return (
    <footer
      className={cx(
        "flex flex-wrap gap-x-16 gap-y-8 border-t border-tl-line py-12 text-[14px]",
        framed ? "px-7" : "w-full px-[clamp(16px,4vw,40px)]",
      )}
    >
      <div className="flex-[1_1_240px]">
        <p className="font-bold text-tl-ink">Tinoleaf</p>
        <p className="mt-1.5 max-w-[260px] text-tl-dim">{s.footerTagline}</p>
      </div>
      <div>
        <p className="mb-2.5 text-tl-dim">{s.footerDocs}</p>
        <Link
          href={href.docs("getting-started/installation", lang, activeEdition)}
          className={cx("block rounded-sm py-[3px] text-tl-ink transition-colors hover:text-tl-ac", FOCUS_RING)}
        >
          {s.footerInstall}
        </Link>
        <Link
          href={href.docs("getting-started/quickstart", lang, activeEdition)}
          className={cx("block rounded-sm py-[3px] text-tl-ink transition-colors hover:text-tl-ac", FOCUS_RING)}
        >
          {s.footerQuickstart}
        </Link>
        <Link
          href={href.docs("resources", lang, activeEdition)}
          className={cx("block rounded-sm py-[3px] text-tl-ink transition-colors hover:text-tl-ac", FOCUS_RING)}
        >
          {s.footerResources}
        </Link>
        <Link
          href={href.docs("access", lang, activeEdition)}
          className={cx("block rounded-sm py-[3px] text-tl-ink transition-colors hover:text-tl-ac", FOCUS_RING)}
        >
          {s.footerAccess}
        </Link>
      </div>
      <div>
        <p className="mb-2.5 text-tl-dim">{s.footerDemo}</p>
        <Link
          href={DEMO_INDUSTRIES_URL}
          className={cx("block rounded-sm py-[3px] text-tl-ink transition-colors hover:text-tl-ac", FOCUS_RING)}
        >
          {s.footerIndustries}
        </Link>
        <Link
          href={DEMO_RUST_URL}
          className={cx("block rounded-sm py-[3px] text-tl-ink transition-colors hover:text-tl-ac", FOCUS_RING)}
        >
          {s.footerShopRust}
        </Link>
        <Link
          href={DEMO_GO_URL}
          className={cx("block rounded-sm py-[3px] text-tl-ink transition-colors hover:text-tl-ac", FOCUS_RING)}
        >
          {s.footerShopGo}
        </Link>
      </div>
      <div>
        <p className="mb-2.5 text-tl-dim">{s.footerProject}</p>
        <a
          href={GITHUB_REPO_URL}
          className={cx("block rounded-sm py-[3px] text-tl-ink transition-colors hover:text-tl-ac", FOCUS_RING)}
        >
          {s.footerGithub}
        </a>
        <a
          href="/llms.txt"
          className={cx(
            "block rounded-sm py-[3px] font-mono text-[13px] text-tl-ink transition-colors hover:text-tl-ac",
            FOCUS_RING,
          )}
        >
          {s.footerLlms}
        </a>
        <span className="block py-[3px] text-tl-ink">{s.footerLicense}</span>
        <span className="block py-[3px] text-tl-ink">{s.by}</span>
      </div>
      <p className="mt-3 flex-[1_1_100%] text-[13px] text-tl-dim">{s.copyright}</p>
    </footer>
  );
}

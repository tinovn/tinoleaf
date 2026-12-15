"use client";
// Home hero section (#top): headline, CTAs, synced Rust|Go selector, typing install command with real copy button,
// and floating hero artwork with a pulsing green glow over the leaf.
import { CopyButton, cx, FOCUS_RING, useTinoLink, useToast } from "@tino/ui";
import { ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import type { HomeContent } from "../content/home-data";
import { useSiteEnv } from "../env";
import { GO_INSTALL, INSTALL } from "../lib/install-commands";
import { useServerStack } from "./stack-tabs";

export function HomeHero({ content }: { content: HomeContent }) {
  const { href } = useSiteEnv();
  const { Link } = useTinoLink();
  const toast = useToast();
  const [stack, setStack] = useServerStack();
  const isRust = stack === "rust";
  const fullCmd = isRust ? INSTALL : GO_INSTALL;
  const otherStack = isRust ? "go" : "rust";
  const otherCmd = isRust ? GO_INSTALL : INSTALL;

  // Start at full length for static HTML and prefers-reduced-motion; animate client-side when motion is allowed.
  const [typedLen, setTypedLen] = useState<number>(INSTALL.length);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mq.matches) {
      setTypedLen(fullCmd.length);
      return;
    }

    let current = 0;
    setTypedLen(0);
    let timer: number | undefined;

    const stop = () => {
      if (timer !== undefined) {
        window.clearInterval(timer);
        timer = undefined;
      }
    };

    const start = () => {
      if (document.hidden || mq.matches || current >= fullCmd.length) return;
      stop();
      timer = window.setInterval(() => {
        current = Math.min(current + 3, fullCmd.length);
        setTypedLen(current);
        if (current >= fullCmd.length) stop();
      }, 80);
    };

    const onVisibility = () => {
      if (document.hidden) stop();
      else start();
    };

    const onMotionChange = () => {
      if (mq.matches) {
        stop();
        current = fullCmd.length;
        setTypedLen(fullCmd.length);
      }
    };

    start();
    document.addEventListener("visibilitychange", onVisibility);
    mq.addEventListener("change", onMotionChange);

    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
      mq.removeEventListener("change", onMotionChange);
    };
  }, [fullCmd]);

  const visibleCmd = fullCmd.slice(0, typedLen);

  return (
    <section id="top" className="relative scroll-mt-[69px] px-7 pt-[88px] pb-0 max-sm:pt-14">
      <div className="flex flex-wrap items-end justify-between gap-8">
        <div className="max-w-[640px] flex-[1_1_520px]">
          <h1 className="text-[clamp(34px,4.4vw,52px)] leading-[1.08] font-semibold tracking-[-0.035em] text-tl-ink">
            {content.heroTitle}
          </h1>
          <p className="mt-5 max-w-[560px] text-[17px] leading-[1.6] text-tl-muted">{content.heroBody}</p>
          <div className="mt-[30px] flex flex-wrap gap-3">
            <Link
              href={href.docs("getting-started/quickstart", undefined, stack)}
              className={cx(
                "inline-flex min-h-11 items-center gap-2 rounded-[9px] bg-tl-btn px-[18px] font-semibold text-tl-btn-ink transition-opacity hover:opacity-90",
                FOCUS_RING,
              )}
            >
              {content.heroPrimaryCta}
              <ChevronRight aria-hidden="true" className="size-[15px]" strokeWidth={2} />
            </Link>
            <a
              href="#demo"
              className={cx(
                "inline-flex min-h-11 items-center rounded-[9px] border border-tl-line2 px-[18px] font-medium text-tl-ink transition-colors hover:border-tl-ac hover:text-tl-ac",
                FOCUS_RING,
              )}
            >
              {content.heroSecondaryCta}
            </a>
          </div>
        </div>

        <div className="w-full min-w-0 flex-[0_1_560px]" data-stack-section="hero">
          <div role="group" aria-label={content.stackGroupLabel} className="mb-2 flex gap-1 text-[12px]">
            <button
              type="button"
              onClick={() => setStack("rust")}
              aria-pressed={isRust}
              className={cx(
                "min-h-8 cursor-pointer rounded-[7px] border px-3 transition-colors",
                isRust
                  ? "border-tl-ac bg-tl-sel text-tl-ink"
                  : "border-tl-line2 bg-transparent text-tl-muted hover:text-tl-ink",
                FOCUS_RING,
              )}
            >
              Rust
            </button>
            <button
              type="button"
              onClick={() => setStack("go")}
              aria-pressed={!isRust}
              className={cx(
                "min-h-8 cursor-pointer rounded-[7px] border px-3 transition-colors",
                !isRust
                  ? "border-tl-ac bg-tl-sel text-tl-ink"
                  : "border-tl-line2 bg-transparent text-tl-muted hover:text-tl-ink",
                FOCUS_RING,
              )}
            >
              Go
            </button>
          </div>

          <div
            data-stack-panel={stack}
            className="tl-k flex items-center gap-2.5 rounded-[10px] border border-tl-line2 bg-tl-code py-3 pr-3 pl-4 font-mono text-[13px]"
          >
            <span className="sr-only">{isRust ? content.installRustSr : content.installGoSr}</span>
            <span aria-hidden="true" className="shrink-0 text-tl-ac">
              $
            </span>
            <span className="grid min-w-0 flex-1 [overflow-wrap:anywhere]">
              <span aria-hidden="true" className="invisible col-start-1 row-start-1 select-none">
                {fullCmd}
              </span>
              <code data-typed-install={stack} className="col-start-1 row-start-1 text-tl-ink">
                {visibleCmd}
                <span
                  aria-hidden="true"
                  className="animate-tl-blink ml-0.5 inline-block h-[15px] w-2 align-[-2px] bg-tl-ac"
                />
              </code>
            </span>
            <CopyButton
              text={fullCmd}
              label={content.copyInstall}
              onClick={() => {
                if (typeof navigator !== "undefined" && "clipboard" in navigator) {
                  toast({ tone: "ok", title: content.copiedInstall });
                }
              }}
              className="rounded-[7px]! bg-transparent! text-tl-muted! ring-tl-line2! hover:bg-tl-panel! hover:text-tl-ink!"
            />
          </div>

          {/* Keep the inactive stack install command in static HTML for SEO and crawlers. */}
          <div data-stack-panel={otherStack} hidden>
            <span className="sr-only">{isRust ? content.installGoSr : content.installRustSr}</span>
            <code>{otherCmd}</code>
          </div>
        </div>
      </div>

      <div className="tl-k relative -mx-7 mt-9 h-[clamp(280px,46vw,660px)] overflow-hidden bg-tl-bg">
        <div className="tl-mask absolute inset-0">
          <img
            src="/images/hero-tinoleaf.webp"
            width={1600}
            height={900}
            decoding="async"
            fetchPriority="high"
            alt={content.heroImageAlt}
            className="animate-tl-float absolute top-1/2 left-1/2 h-auto w-[min(1240px,108%)] max-w-none -translate-x-1/2 -translate-y-1/2"
          />
        </div>
        <div
          aria-hidden="true"
          className="tl-glow-bg animate-tl-pulse pointer-events-none absolute top-[42%] left-[52%] -mt-[110px] -ml-[110px] size-[220px] rounded-full"
        />
      </div>
    </section>
  );
}

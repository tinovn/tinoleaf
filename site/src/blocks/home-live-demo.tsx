"use client";
// Live interactive showcases on Home:
// 1. HomeLiveTyping (#ve-ra): types the real product-table snippet line-by-line while revealing matching table columns.
// 2. HomeRealPanel (#demo): cycles through three lazy-loaded screenshots of the live Shop demo every 5 seconds.
// Both pause when document.hidden is true and stay on the complete/static frame under prefers-reduced-motion: reduce.
import { cx, FOCUS_RING, useTinoLink } from "@tino/ui";
import { useEffect, useState } from "react";
import { LIVE_TYPING_CODE, type HomeContent } from "../content/home-data";
import { DEMO_EMAIL, DEMO_GO_URL, DEMO_INDUSTRIES_URL, DEMO_PASSWORD, DEMO_RUST_URL } from "../content/site-text";
import { TOKEN_CLASS } from "../lib/code-highlight";
import { useServerStack } from "./stack-tabs";

const ALIGN_CLASS = {
  left: "text-left",
  right: "text-right tabular-nums",
  center: "text-center",
} as const;

export function HomeLiveTyping({ content }: { content: HomeContent }) {
  const [stack] = useServerStack();
  const tableLines = LIVE_TYPING_CODE[stack];

  // Start at the final frame for static HTML and prefers-reduced-motion: reduce.
  const [lineProgress, setLineProgress] = useState<number>(tableLines.length);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mq.matches) {
      setLineProgress(tableLines.length);
      return;
    }

    let current = 0;
    setLineProgress(0);
    let timer: number | undefined;

    const stop = () => {
      if (timer !== undefined) {
        window.clearInterval(timer);
        timer = undefined;
      }
    };

    const start = () => {
      if (document.hidden || mq.matches) return;
      stop();
      timer = window.setInterval(() => {
        current = current >= tableLines.length + 18 ? 0 : current + 0.6;
        setLineProgress(current);
      }, 80);
    };

    const onVisibility = () => {
      if (document.hidden) stop();
      else start();
    };

    const onMotionChange = () => {
      if (mq.matches) {
        stop();
        current = tableLines.length;
        setLineProgress(tableLines.length);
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
  }, [tableLines]);

  const shown = Math.floor(lineProgress);
  const visibleCode = tableLines.slice(0, Math.min(shown, tableLines.length)).slice(-22);
  const colOn = content.liveCols.map((col) => {
    const idx = tableLines.findIndex((ln) => col.key.test(ln.text));
    return idx >= 0 && shown > idx;
  });
  const shownCount = colOn.filter(Boolean).length;

  return (
    <section id="ve-ra" className="scroll-mt-[69px] border-b border-tl-line px-10 py-16 max-sm:px-7 max-sm:py-12">
      <h3 className="text-[24px] font-semibold tracking-[-0.02em] text-tl-ink">{content.liveTitle}</h3>
      <p className="mt-2.5 mb-7 max-w-[620px] text-tl-muted">{content.liveBody}</p>
      <div className="flex flex-wrap gap-5">
        <div className="tl-k h-[440px] min-w-0 flex-[1_1_340px] overflow-hidden rounded-[10px] border border-tl-line bg-tl-code py-3.5 font-mono text-[12px] leading-[1.7] [tab-size:4]">
          {visibleCode.map((line) => (
            <div key={line.n} className="flex whitespace-pre">
              <span className="w-10 shrink-0 pr-3 text-right text-tl-gut tabular-nums select-none">{line.n}</span>
              <span className="min-w-0 overflow-hidden">
                {line.segs.map((seg, i) => (
                  <span key={i} className={TOKEN_CLASS[seg.kind]}>
                    {seg.t}
                  </span>
                ))}
              </span>
            </div>
          ))}
          <div className="pl-[52px]">
            <span aria-hidden="true" className="animate-tl-blink inline-block h-3.5 w-[7px] bg-tl-ac" />
          </div>
        </div>

        <div className="tl-k min-w-0 flex-[1.5_1_560px] overflow-x-auto rounded-[10px] border border-tl-line bg-tl-panel">
          <div className="flex items-center justify-between border-b border-tl-line px-[18px] py-3.5">
            <span className="font-semibold text-tl-ink">{content.liveTableTitle}</span>
            <span data-live-columns-shown={shownCount} className="text-[12px] text-tl-dim tabular-nums">
              {shownCount} / 6 {content.liveColsUnit}
            </span>
          </div>
          <div role="table" aria-label={content.liveTableAria} className="min-w-[570px] text-[13px]">
            <div
              role="row"
              className="grid grid-cols-[minmax(150px,1.8fr)_84px_100px_92px_80px_64px] border-b border-tl-line"
            >
              {content.liveCols.map((col, i) => (
                <span
                  key={col.label}
                  role="columnheader"
                  className={cx(
                    "px-3 py-2.5 text-[11px] tracking-[0.06em] whitespace-nowrap text-tl-dim uppercase transition-opacity duration-400",
                    ALIGN_CLASS[col.align],
                    colOn[i] ? "opacity-100" : "opacity-[0.12]",
                  )}
                >
                  {col.label}
                </span>
              ))}
            </div>
            {content.liveRows.map((row) => (
              <div
                key={row[1]}
                role="row"
                className="grid grid-cols-[minmax(150px,1.8fr)_84px_100px_92px_80px_64px] border-b border-tl-line3"
              >
                {row.map((cell, i) => {
                  const col = content.liveCols[i]!;
                  const inkClass =
                    i === 0
                      ? "text-tl-ink"
                      : cell === content.liveOffValue
                        ? "text-tl-dim"
                        : i === 5
                          ? "text-tl-ac"
                          : "text-tl-muted";
                  return (
                    <span
                      key={i}
                      role="cell"
                      className={cx(
                        "truncate px-3 py-3 whitespace-nowrap transition-opacity duration-400",
                        ALIGN_CLASS[col.align],
                        col.mono && "font-mono",
                        inkClass,
                        colOn[i] ? "opacity-100" : "opacity-[0.06]",
                      )}
                    >
                      {cell}
                    </span>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export function HomeRealPanel({ content }: { content: HomeContent }) {
  const { Link } = useTinoLink();
  const [activeShot, setActiveShot] = useState(0);
  const shotCount = content.demoShots.length;

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mq.matches) return;

    let timer: number | undefined;

    const stop = () => {
      if (timer !== undefined) {
        window.clearInterval(timer);
        timer = undefined;
      }
    };

    const start = () => {
      if (document.hidden || mq.matches) return;
      stop();
      timer = window.setInterval(() => {
        setActiveShot((prev) => (prev + 1) % shotCount);
      }, 5000);
    };

    const onVisibility = () => {
      if (document.hidden) stop();
      else start();
    };

    const onMotionChange = () => {
      if (mq.matches) stop();
      else start();
    };

    start();
    document.addEventListener("visibilitychange", onVisibility);
    mq.addEventListener("change", onMotionChange);

    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
      mq.removeEventListener("change", onMotionChange);
    };
  }, [activeShot, shotCount]);

  const currentShot = content.demoShots[activeShot] ?? content.demoShots[0]!;

  return (
    <section id="demo" className="scroll-mt-[69px] border-b border-tl-line px-10 py-16 max-sm:px-7 max-sm:py-12">
      <h3 className="text-[24px] font-semibold tracking-[-0.02em] text-tl-ink">{content.demoTitle}</h3>
      <p className="mt-2.5 mb-6 max-w-[640px] text-tl-muted">{content.demoBody}</p>

      <div role="group" aria-label={content.demoPickerAria} className="mb-3.5 flex flex-wrap gap-2">
        {content.demoShots.map((shot, i) => {
          const on = i === activeShot;
          return (
            <button
              key={shot.id}
              type="button"
              onClick={() => setActiveShot(i)}
              aria-pressed={on}
              className={cx(
                "min-h-9 cursor-pointer rounded-lg border px-3.5 text-[13px] transition-colors",
                on
                  ? "border-tl-ac bg-tl-sel text-tl-ink"
                  : "border-tl-line2 bg-transparent text-tl-muted hover:text-tl-ink",
                FOCUS_RING,
              )}
            >
              {shot.label}
            </button>
          );
        })}
      </div>

      <div className="tl-k overflow-hidden rounded-xl border border-tl-line2 bg-tl-panel">
        <div className="flex items-center gap-1.5 border-b border-tl-line px-3.5 py-2.5">
          <span aria-hidden="true" className="size-[9px] rounded-full bg-tl-line2" />
          <span aria-hidden="true" className="size-[9px] rounded-full bg-tl-line2" />
          <span aria-hidden="true" className="size-[9px] rounded-full bg-tl-line2" />
          <span className="ml-3 truncate font-mono text-[12px] text-tl-dim">
            tinoleaf.tino.page{currentShot.path}
          </span>
        </div>
        <div className="relative aspect-[16/10]">
          {content.demoShots.map((shot, i) => (
            <img
              key={shot.id}
              src={shot.src}
              width={shot.width}
              height={shot.height}
              loading="lazy"
              decoding="async"
              alt={shot.alt}
              className={cx(
                "absolute inset-0 size-full object-cover object-top-left transition-opacity duration-600 ease-in-out",
                i === activeShot ? "opacity-100" : "pointer-events-none opacity-0",
              )}
            />
          ))}
        </div>
      </div>

      <div className="mt-[18px] flex flex-wrap items-center gap-x-5 gap-y-3 text-[14px]">
        <Link
          href={DEMO_INDUSTRIES_URL}
          className={cx(
            "inline-flex min-h-11 items-center rounded-[9px] bg-tl-btn px-4 font-semibold text-tl-btn-ink transition-opacity hover:opacity-90",
            FOCUS_RING,
          )}
        >
          {content.demoIndustriesCta}
        </Link>
        <Link
          href={DEMO_RUST_URL}
          className={cx(
            "inline-flex min-h-11 items-center rounded-[9px] border border-tl-line2 px-4 text-tl-ink transition-colors hover:border-tl-ac hover:text-tl-ac",
            FOCUS_RING,
          )}
        >
          {content.demoRustCta}
        </Link>
        <Link
          href={DEMO_GO_URL}
          className={cx(
            "inline-flex min-h-11 items-center rounded-[9px] border border-tl-line2 px-4 text-tl-ink transition-colors hover:border-tl-ac hover:text-tl-ac",
            FOCUS_RING,
          )}
        >
          {content.demoGoCta}
        </Link>
        <span className="text-tl-dim">
          {content.demoAccountLabel}: <span className="font-mono text-tl-ink">{DEMO_EMAIL}</span> ·{" "}
          <span className="font-mono text-tl-ink">{DEMO_PASSWORD}</span>
        </span>
      </div>
    </section>
  );
}

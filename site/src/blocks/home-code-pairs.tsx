"use client";
// Six copy-and-code pairs for Rust, Go, and PHP synced with tinoleaf:stack.
// All three highlighted code panels render in static HTML (inactive panels use HTML hidden).
import { cx, FOCUS_RING, useTinoLink } from "@tino/ui";
import { ChevronRight, Code } from "lucide-react";
import type { HomeCodeSample, HomeContent } from "../content/home-data";
import { useSiteEnv } from "../env";
import { TOKEN_CLASS } from "../lib/code-highlight";
import { useServerStack, type ServerStack } from "./stack-tabs";

function HighlightedCodeCard({
  sample,
  stack,
  visible,
}: {
  sample: HomeCodeSample;
  stack: ServerStack;
  visible: boolean;
}) {
  return (
    <div
      data-stack-panel={stack}
      hidden={!visible}
      className={
        visible
          ? "tl-k min-w-0 flex-[999_1_420px] overflow-hidden rounded-[10px] border border-tl-line bg-tl-code"
          : "hidden"
      }
    >
      <div className="flex items-center gap-2 border-b border-tl-line px-3.5 py-[9px] font-mono text-[12px] text-tl-dim">
        <Code aria-hidden="true" className="size-3.5 shrink-0" strokeWidth={1.8} />
        <span className="min-w-0 flex-1 truncate">{sample.file}</span>
        <span className="text-tl-ac">{stack === "php" ? "PHP" : stack === "go" ? "GO" : "RUST"}</span>
      </div>
      <div className="tl-fade max-h-[360px] overflow-hidden py-3 font-mono text-[12.5px] leading-[1.7] [tab-size:4]">
        {sample.lines.map((line) => (
          <div key={line.n} className="flex whitespace-pre">
            <span className="w-11 shrink-0 pr-3.5 text-right text-tl-gut tabular-nums select-none">{line.n}</span>
            <span className="min-w-0 overflow-hidden">
              {line.segs.map((seg, i) => (
                <span key={i} className={TOKEN_CLASS[seg.kind]}>
                  {seg.t}
                </span>
              ))}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function HomeCodePairs({ content }: { content: HomeContent }) {
  const { href } = useSiteEnv();
  const { Link } = useTinoLink();
  const [stack] = useServerStack();

  return (
    <div data-stack-section="pairs">
      <section id="khai-bao" className="scroll-mt-[69px] px-10 pt-16 pb-2 max-sm:px-7 max-sm:pt-12">
        <h3 className="text-[24px] font-semibold tracking-[-0.02em] text-tl-ink">{content.familiarTitle}</h3>
        <p className="mt-2.5 max-w-[620px] text-tl-muted">{content.familiarBody}</p>
      </section>

      {content.pairs.map((pair) => (
        <section
          key={pair.id}
          id={pair.id}
          className="flex scroll-mt-[69px] flex-wrap gap-x-10 gap-y-7 border-b border-tl-line p-10 max-sm:px-7 max-sm:py-8"
        >
          <div className="max-w-[340px] flex-[1_1_260px]">
            <h4 className="text-[16px] font-semibold text-tl-ink">{pair.title}</h4>
            <p className="mt-2 text-[14px] text-tl-muted">{pair.body}</p>
            <Link
              href={href.docs(pair.docSlug, undefined, stack)}
              className={cx(
                "mt-3.5 inline-flex items-center gap-1 rounded-sm text-[13.5px] text-tl-dim transition-colors hover:text-tl-ac",
                FOCUS_RING,
              )}
            >
              {pair.link}
              <ChevronRight aria-hidden="true" className="size-[13px]" strokeWidth={2} />
            </Link>
          </div>
          <HighlightedCodeCard sample={pair.rust} stack="rust" visible={stack === "rust"} />
          <HighlightedCodeCard sample={pair.go} stack="go" visible={stack === "go"} />
          <HighlightedCodeCard sample={pair.php} stack="php" visible={stack === "php"} />
        </section>
      ))}
    </div>
  );
}

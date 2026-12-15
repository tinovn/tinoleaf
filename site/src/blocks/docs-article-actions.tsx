"use client";
// Top-of-article Markdown actions ("Copy Markdown" and "Open Markdown") plus scroll-to-top on route change.
import { cx, FOCUS_RING, useToast } from "@tino/ui";
import { Check, Copy, FileText } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { siteText } from "../content/site-text";
import type { Lang } from "../i18n";

export function DocsArticleActions({ mdHref, lang }: { mdHref: string; lang: Lang }) {
  const s = siteText(lang);
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [mdHref]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== undefined) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleCopyMarkdown = async () => {
    try {
      const response = await fetch(mdHref);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const markdown = await response.text();
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      if (timerRef.current !== undefined) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => {
        setCopied(false);
      }, 2000);
      toast({ tone: "ok", title: s.copiedMarkdown });
    } catch {
      toast({ tone: "bad", title: s.copyMarkdownFailed });
    }
  };

  return (
    <div className="mt-4 flex flex-wrap items-center gap-2.5">
      <button
        type="button"
        data-copy-markdown
        onClick={() => void handleCopyMarkdown()}
        className={cx(
          "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-[9px] border border-tl-line2 bg-tl-panel px-3.5 text-[13.5px] font-medium text-tl-ink transition-colors hover:border-tl-ac hover:text-tl-ac",
          FOCUS_RING,
        )}
      >
        {copied ? (
          <Check aria-hidden="true" className="size-4 text-tl-ac" strokeWidth={2.2} />
        ) : (
          <Copy aria-hidden="true" className="size-4 text-tl-dim" strokeWidth={1.8} />
        )}
        <span>{s.copyMarkdown}</span>
      </button>

      <a
        href={mdHref}
        data-open-markdown
        className={cx(
          "inline-flex min-h-11 items-center gap-2 rounded-[9px] border border-tl-line2 bg-tl-panel px-3.5 text-[13.5px] font-medium text-tl-ink transition-colors hover:border-tl-ac hover:text-tl-ac",
          FOCUS_RING,
        )}
      >
        <FileText aria-hidden="true" className="size-4 text-tl-dim" strokeWidth={1.8} />
        <span>{s.openMarkdown}</span>
      </a>
    </div>
  );
}

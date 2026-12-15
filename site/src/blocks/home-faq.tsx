"use client";
// Accessible expandable FAQ list for Home: keyboard operable, first item open by default,
// closed answers stay in the static HTML with the `hidden` attribute for SEO.
import { cx, FOCUS_RING } from "@tino/ui";
import { Minus, Plus } from "lucide-react";
import { useState } from "react";
import type { HomeFaqItem } from "../content/home-data";

export function HomeFaq({ title, items }: { title: string; items: HomeFaqItem[] }) {
  const [openIndex, setOpenIndex] = useState<number>(0);

  return (
    <section id="hoi-dap" className="scroll-mt-[69px] border-b border-tl-line px-10 py-16 max-sm:px-7 max-sm:py-12">
      <h2 className="mb-5 text-[clamp(24px,2.4vw,30px)] font-semibold tracking-[-0.02em] text-tl-ink">{title}</h2>
      {items.map((item, i) => {
        const isOpen = openIndex === i;
        const buttonId = `${item.id}-btn`;
        const panelId = `${item.id}-panel`;
        return (
          <div key={item.id} className="border-b border-tl-line">
            <button
              type="button"
              id={buttonId}
              aria-expanded={isOpen}
              aria-controls={panelId}
              onClick={() => setOpenIndex(isOpen ? -1 : i)}
              className={cx(
                "flex min-h-[52px] w-full cursor-pointer items-center justify-between gap-4 py-3 text-left font-medium text-tl-ink transition-colors hover:text-tl-ac",
                FOCUS_RING,
              )}
            >
              <span>{item.q}</span>
              {isOpen ? (
                <Minus aria-hidden="true" className="size-4 shrink-0 text-tl-dim" strokeWidth={2} />
              ) : (
                <Plus aria-hidden="true" className="size-4 shrink-0 text-tl-dim" strokeWidth={2} />
              )}
            </button>
            <div id={panelId} role="region" aria-labelledby={buttonId} hidden={!isOpen}>
              <p className="mb-[18px] max-w-[720px] text-[14px] text-tl-muted">{item.a}</p>
            </div>
          </div>
        );
      })}
    </section>
  );
}

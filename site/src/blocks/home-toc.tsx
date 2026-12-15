"use client";
// Sticky left table of contents for Home (hidden below 640 px), highlighting the active section via IntersectionObserver.
import { cx, FOCUS_RING } from "@tino/ui";
import { useEffect, useState } from "react";
import type { HomeTocItem } from "../content/home-data";

export function HomeToc({
  heading,
  ariaLabel,
  items,
}: {
  heading: string;
  ariaLabel: string;
  items: HomeTocItem[];
}) {
  const firstId = items[0]?.id ?? "top";
  const [activeId, setActiveId] = useState<string>(firstId);

  useEffect(() => {
    const ids = items.map((item) => item.id);
    const elements = ids
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null);
    if (elements.length === 0) return;

    const visible = new Set<string>();
    let frame: number | undefined;

    const resolveActive = () => {
      frame = undefined;
      if (window.scrollY < 80) {
        setActiveId(firstId);
        return;
      }
      const nearBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 40;
      if (nearBottom) {
        setActiveId(ids[ids.length - 1] ?? firstId);
        return;
      }

      const cutoff = Math.max(140, window.innerHeight * 0.35);
      let candidate: string | null = null;
      for (const el of elements) {
        if (el.getBoundingClientRect().top <= cutoff) {
          candidate = el.id;
        }
      }
      if (candidate) {
        setActiveId(candidate);
        return;
      }
      for (const id of ids) {
        if (visible.has(id)) {
          setActiveId(id);
          return;
        }
      }
    };

    const scheduleResolve = () => {
      if (frame === undefined) {
        frame = window.requestAnimationFrame(resolveActive);
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        }
        scheduleResolve();
      },
      { rootMargin: "-72px 0px -15% 0px", threshold: [0, 0.25, 0.5, 0.8] },
    );

    for (const el of elements) {
      observer.observe(el);
    }

    window.addEventListener("scroll", scheduleResolve, { passive: true });
    resolveActive();

    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", scheduleResolve);
      if (frame !== undefined) window.cancelAnimationFrame(frame);
    };
  }, [firstId, items]);

  return (
    <aside className="border-r border-tl-line max-sm:hidden">
      <nav aria-label={ariaLabel} className="sticky top-[69px] py-10 pr-4 pl-7 text-[13.5px]">
        <p className="mb-3 font-semibold text-tl-ink">{heading}</p>
        {items.map((item) => {
          const active = activeId === item.id;
          return (
            <a
              key={item.id}
              href={`#${item.id}`}
              aria-current={active ? "location" : undefined}
              onClick={() => setActiveId(item.id)}
              className={cx(
                "-ml-[13px] block border-l-2 py-[5px] pl-3 transition-colors hover:text-tl-ac",
                active ? "border-tl-ac font-medium text-tl-ink" : "border-transparent text-tl-dim",
                FOCUS_RING,
              )}
            >
              {item.label}
            </a>
          );
        })}
      </nav>
    </aside>
  );
}

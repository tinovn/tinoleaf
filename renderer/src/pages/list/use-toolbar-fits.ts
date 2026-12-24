import { useLayoutEffect, useState, type RefObject } from "react";

/** The search box may shrink to this, its flex basis in one row, before the pills move to a row of their own. */
const SEARCH_MIN = 200;
const GAP = 10;

const widthOf = (element: Element) => element.getBoundingClientRect().width;

/** Width of all pills side by side, whether or not their row scrolls, and of the buttons after them. */
function pillsWidth(pills: Element): number {
  const strip = pills.querySelector('[role="group"]');
  const first = strip?.firstElementChild;
  const last = strip?.lastElementChild;
  const bar = pills.querySelector<HTMLElement>("[data-spare-width]");
  const spare = Number(bar?.dataset.spareWidth ?? 0);
  let width = first && last ? last.getBoundingClientRect().right - first.getBoundingClientRect().left + spare : 0;
  // The shortcuts bar has its buttons beside the strip, or alone.
  for (const part of bar?.children ?? []) if (part !== strip?.parentElement) width += widthOf(part) + 6;
  return width;
}

/**
 * Whether search, pills, filters, and buttons fit side by side in `row`. Every part is measured by what it needs, never by
 * what the present layout gives it, so the answer is the same in both layouts and cannot swing back and forth. The parts
 * carry `data-part`: `search` and `pills` give way, the others keep their width.
 */
export function useToolbarFits(row: RefObject<HTMLElement | null>, enabled: boolean): boolean {
  const [fits, setFits] = useState(true);
  // After every render, before the browser paints: the parts change with the filters, the shortcuts, and the language.
  useLayoutEffect(() => {
    const element = row.current;
    if (!enabled || !element) return;
    const measure = () => {
      const room = widthOf(element);
      if (room === 0) return;
      // Shortcuts without a single pill or button are not drawn.
      const parts = [...element.children].filter((part) => part.firstElementChild?.childNodes.length !== 0 || (part as HTMLElement).dataset.part !== "pills");
      const needed = parts.map((part) => {
        const kind = (part as HTMLElement).dataset.part;
        return kind === "search" ? SEARCH_MIN : kind === "pills" ? pillsWidth(part) : widthOf(part);
      });
      setFits(needed.reduce((sum, width) => sum + width, GAP * (parts.length - 1)) <= room);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    for (const part of element.children) observer.observe(part);
    return () => observer.disconnect();
  });
  return fits;
}

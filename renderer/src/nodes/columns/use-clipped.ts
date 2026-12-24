import { useLayoutEffect, useRef, useState } from "react";

/** Whether `ref` shows less than its whole `text`, as a line clamp does. Without `text` nothing is measured. */
export function useClipped(text: string | undefined) {
  const ref = useRef<HTMLSpanElement>(null);
  const [clipped, setClipped] = useState(false);
  // `clipped` too: the caller puts the text into a button then, and that is another element.
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || text === undefined) return;
    const measure = () => setClipped(element.scrollHeight > element.clientHeight + 1);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [text, clipped]);
  return { ref, clipped: clipped && text !== undefined };
}

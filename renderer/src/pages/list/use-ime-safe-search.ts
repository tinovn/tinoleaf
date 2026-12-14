// Search that waits for the Vietnamese input method (Telex, VNI on macOS and Windows): nothing is searched between
// compositionstart and compositionend, so a half-built word ("ba" on the way to "bá") never reaches the server.
// tino-ui SearchBox already waits 300 ms after typing; when a composition ends this hook waits the same 300 ms and
// sends the finished text itself, since SearchBox may already count it as sent.
import { useEffect, useRef, type CompositionEvent } from "react";

const DELAY = 300;

export function useImeSafeSearch(apply: (q: string) => void) {
  const composing = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const latest = useRef(apply);
  useEffect(() => {
    latest.current = apply;
  }, [apply]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const onChange = (q: string) => {
    if (composing.current) return;
    window.clearTimeout(timer.current);
    apply(q);
  };
  /** Put on an element around the search box: composition events bubble. */
  const handlers = {
    onCompositionStart: () => {
      composing.current = true;
      window.clearTimeout(timer.current);
    },
    onCompositionEnd: (event: CompositionEvent) => {
      composing.current = false;
      const input = event.target;
      if (!(input instanceof HTMLInputElement) || input.type !== "search") return;
      const value = input.value;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => latest.current(value), DELAY);
    },
  };
  return { onChange, handlers };
}

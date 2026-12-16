// `json` entry: read-only formatted JSON shown inside tino-ui CodeBlock (`bare`) with horizontal scrolling for
// long lines without overflowing 390 px pages. Empty values render the shared placeholder or em-dash.
import { useEffect, useRef } from "react";
import { CodeBlock } from "../../tino-ui";
import type { JsonEntry } from "../../schema";
import { EmptyValue, isEmpty, type EntryProps } from "./entry-props";

export function JsonEntryView({ entry, value }: EntryProps<JsonEntry>) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const empty = isEmpty(value);

  useEffect(() => {
    if (empty) return;
    const pre = wrapRef.current?.querySelector("pre");
    if (pre) pre.tabIndex = 0;
  }, [empty, value]);

  if (empty) return <EmptyValue placeholder={entry.placeholder} />;

  return (
    <div ref={wrapRef} className="min-w-0 max-w-full">
      <CodeBlock
        bare
        lang="json"
        code={String(value)}
        className="w-full min-w-0 max-w-full text-left font-normal [&_pre]:overflow-x-auto [&_pre]:break-normal [&_pre]:whitespace-pre [&_pre]:focus-visible:outline-2 [&_pre]:focus-visible:outline-offset-[-2px] [&_pre]:focus-visible:outline-code-ink"
      />
    </div>
  );
}

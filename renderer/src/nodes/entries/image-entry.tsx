// `image` entry: read-only image or image grid on a record view page. Builds same-origin URLs from the HTTP
// contract (`{panel.path}/_files/{resource}/{key}/{field}` and `?index=i` when `multiple`), and opens a Dialog
// lightbox when clicked. Empty values render the shared EmptyValue dash.
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";
import { Button, Dialog, cx, FOCUS_RING } from "../../tino-ui";
import { normalizeBase, segment } from "../../router";
import type { ImageEntry } from "../../schema";
import { isSafeSameOriginUrl } from "../fields/file-upload-field";
import { EmptyValue, type EntryContext, type EntryProps, type EntryValue } from "./entry-props";

export function buildInfolistFileUrl(
  ctx: Pick<EntryContext, "panelPath" | "resource" | "recordKey" | "resolveFileUrl">,
  field: string,
  index?: number,
): string | null {
  if (ctx.resolveFileUrl) {
    const resolved = ctx.resolveFileUrl(field, index);
    return isSafeSameOriginUrl(resolved) ? resolved : null;
  }
  if (!ctx.panelPath || !ctx.resource || ctx.recordKey === undefined || ctx.recordKey === "") {
    return null;
  }
  const base = normalizeBase(ctx.panelPath);
  const url = `${base}/_files/${segment(ctx.resource)}/${segment(ctx.recordKey)}/${segment(field)}`;
  if (!isSafeSameOriginUrl(url)) return null;
  return index !== undefined ? `${url}?index=${index}` : url;
}

function extractStorageKeys(value: EntryValue | undefined, multiple: boolean): string[] {
  if (value === null || value === undefined || typeof value === "boolean" || typeof value === "number") {
    return [];
  }
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
  }
  if (typeof value !== "string") return [];
  const trimmed = value.trim();
  if (!trimmed) return [];
  if (multiple && trimmed.startsWith("[")) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
      }
    } catch {
      // Treat as a single storage key when not valid JSON.
    }
  }
  return [trimmed];
}

export function ImageEntryView({ entry, value, ctx }: EntryProps<ImageEntry>) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const isMultiple = Boolean(entry.multiple);

  const urls = useMemo(() => {
    const keys = extractStorageKeys(value, isMultiple);
    if (keys.length === 0) return [];
    if (isMultiple) {
      return keys
        .map((_, index) => buildInfolistFileUrl(ctx, entry.name, index))
        .filter((url): url is string => url !== null);
    }
    const single = buildInfolistFileUrl(ctx, entry.name);
    return single ? [single] : [];
  }, [ctx, entry.name, isMultiple, value]);

  if (urls.length === 0) return <EmptyValue />;

  const activeUrl = activeIndex !== null ? urls[activeIndex] : undefined;

  return (
    <>
      {isMultiple ? (
        <div className="inline-grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {urls.map((url, index) => (
            <button
              key={url}
              type="button"
              aria-label={ctx.text.imageEntryOpenIndex(entry.label, index + 1, urls.length)}
              onClick={() => setActiveIndex(index)}
              className={cx(
                "group block size-24 overflow-hidden rounded-xl bg-panel-2 ring-1 ring-line transition-opacity hover:opacity-90",
                FOCUS_RING,
              )}
            >
              <img src={url} alt="" loading="lazy" className="size-full object-cover" />
            </button>
          ))}
        </div>
      ) : (
        <button
          type="button"
          aria-label={ctx.text.imageEntryOpen(entry.label)}
          onClick={() => setActiveIndex(0)}
          className={cx(
            "group inline-block size-24 overflow-hidden rounded-xl bg-panel-2 ring-1 ring-line transition-opacity hover:opacity-90",
            FOCUS_RING,
          )}
        >
          <img src={urls[0]!} alt="" loading="lazy" className="size-full object-cover" />
        </button>
      )}

      {activeIndex !== null && activeUrl && (
        <Dialog
          open
          onClose={() => setActiveIndex(null)}
          title={entry.label}
          description={urls.length > 1 ? ctx.text.imageEntryCounter(activeIndex + 1, urls.length) : undefined}
          className="max-w-[720px]!"
          footer={
            urls.length > 1 ? (
              <>
                <Button
                  kind="secondary"
                  size="sm"
                  disabled={activeIndex === 0}
                  icon={<ChevronLeft aria-hidden="true" className="size-4" strokeWidth={2} />}
                  onClick={() => setActiveIndex((prev) => (prev !== null && prev > 0 ? prev - 1 : prev))}
                >
                  {ctx.text.imageEntryPrevious}
                </Button>
                <Button
                  kind="secondary"
                  size="sm"
                  disabled={activeIndex >= urls.length - 1}
                  icon={<ChevronRight aria-hidden="true" className="size-4" strokeWidth={2} />}
                  onClick={() => setActiveIndex((prev) => (prev !== null && prev < urls.length - 1 ? prev + 1 : prev))}
                >
                  {ctx.text.imageEntryNext}
                </Button>
              </>
            ) : undefined
          }
        >
          <img
            src={activeUrl}
            alt={entry.label}
            className="max-h-[72dvh] w-full rounded-xl bg-panel-2 object-contain"
          />
        </Dialog>
      )}
    </>
  );
}

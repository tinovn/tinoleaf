// `image` column: displays a same-origin thumbnail from `row.media[column.name]` inside a rounded square (or circle
// when `rounded: "full"`), falling back to a muted lucide Image icon when the row has no image.
import { Image } from "lucide-react";
import { useState } from "react";
import { cx } from "../../tino-ui";
import type { ImageColumn as ImageColumnNode } from "../../schema";
import { isSafeSameOriginUrl } from "../fields/file-upload-field";
import type { CellProps } from "./cell-props";

export function ImageColumn({ column, row }: CellProps<ImageColumnNode>) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const url = row.media?.[column.name];
  const hasImage = isSafeSameOriginUrl(url) && failedUrl !== url;
  const radius = column.rounded === "full" ? "rounded-full" : "rounded-lg";

  return (
    <span
      className={cx(
        "inline-grid size-9 shrink-0 place-items-center overflow-hidden bg-panel-2 ring-1 ring-line",
        radius,
      )}
    >
      {hasImage ? (
        <img
          src={url}
          loading="lazy"
          alt=""
          onError={() => setFailedUrl(url)}
          className="size-full object-cover"
        />
      ) : (
        <Image aria-hidden="true" className="size-4 text-ink-3" strokeWidth={2} />
      )}
    </span>
  );
}

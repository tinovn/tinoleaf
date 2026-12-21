"use client";
// Blocks of a Docs page rendered from build-time Markdown AST:
// paragraph, h2/h3 headings, lists, steps, tables, pre-highlighted code, callouts, related cards, live previews, and prev/next pager.
import {
  Button,
  Callout,
  Card,
  ConfirmDialog,
  FieldRow,
  FormGrid,
  ItemCard,
  Kpi,
  Switch,
  TextInput,
  cx,
  FOCUS_RING,
  useTinoLink,
  useToast,
} from "@tino/ui";
import { useState } from "react";
import { money } from "../content/sample-data";
import { siteText } from "../content/site-text";
import { useSiteEnv } from "../env";
import type { DocBlockData, DocEdition, DocPreviewKind, DocShowcaseKind } from "../lib/docs-types";
import { ComponentGallery } from "./component-gallery";
import { ProductsPreview } from "./preview-products";
import { ActionAndWidgetShowcase } from "./showcase-actions-widgets";
import { ColumnAndFilterShowcase } from "./showcase-columns";
import { CsvActionShowcase } from "./showcase-csv";
import { EntryShowcase } from "./showcase-entries";
import { FieldAndLayoutShowcase } from "./showcase-fields";
import { RelationManagerShowcase } from "./showcase-relations";
import { ChartWidgetShowcase, DashboardPeriodShowcase } from "./showcase-widgets";
import { CodeSample, LiveDemoCard, Rich } from "./site-parts";

function Preview({ kind }: { kind: DocPreviewKind }) {
  const { lang } = useSiteEnv();
  const s = siteText(lang);
  const toast = useToast();
  const [visible, setVisible] = useState(true);
  const [confirm, setConfirm] = useState(false);
  const en = lang === "en";
  if (kind === "table") return <ProductsPreview />;
  if (kind === "stats") {
    return (
      <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
        <Kpi
          label={en ? "Revenue this month" : "Doanh thu tháng"}
          value={money(128_400_000, lang)}
          icon="coins"
          hue="green"
          chip="+12,1%"
          tone="ok"
        />
        <Kpi
          label={en ? "Orders this month" : "Đơn hàng tháng này"}
          value={en ? "1,204" : "1.204"}
          icon="bars"
          hue="blue"
          chip="−2,3%"
          tone="bad"
        />
      </div>
    );
  }
  if (kind === "form") {
    return (
      <Card>
        <FormGrid>
          <div className="flex min-w-0 flex-col gap-1.5">
            <label htmlFor="docs-preview-price" className="text-sm font-semibold text-ink">
              {en ? "Price" : "Giá bán"}
            </label>
            <TextInput
              id="docs-preview-price"
              unit={en ? "₫" : "đ"}
              defaultValue={en ? "390,000" : "390.000"}
              inputMode="numeric"
            />
          </div>
          <div className="flex items-end">
            <FieldRow label={en ? "Visible in the shop" : "Hiện trên cửa hàng"} className="w-full border-t-0! py-2!">
              <Switch
                checked={visible}
                onChange={setVisible}
                label={en ? "Visible in the shop" : "Hiện trên cửa hàng"}
              />
            </FieldRow>
          </div>
        </FormGrid>
      </Card>
    );
  }
  if (kind === "modal") {
    return (
      <Card>
        <Button kind="danger" className="min-h-11!" onClick={() => setConfirm(true)}>
          {s.deleteButton}
        </Button>
        <ConfirmDialog
          open={confirm}
          onClose={() => setConfirm(false)}
          title={s.deleteTitle}
          description={s.deleteText}
          confirmLabel={s.deleteTitle}
          tone="danger"
          onConfirm={() => setConfirm(false)}
        />
      </Card>
    );
  }
  return (
    <Card>
      <Button className="min-h-11!" onClick={() => toast({ tone: "ok", title: s.toastTitle })}>
        {s.showToast}
      </Button>
    </Card>
  );
}

function ComponentShowcase({ kind }: { kind: DocShowcaseKind }) {
  if (kind.startsWith("field-") || kind.startsWith("layout-")) {
    return <FieldAndLayoutShowcase kind={kind} />;
  }
  if (kind.startsWith("column-") || kind.startsWith("filter-") || kind.startsWith("table-")) {
    return <ColumnAndFilterShowcase kind={kind} />;
  }
  if (kind.startsWith("entry-")) {
    return <EntryShowcase kind={kind} />;
  }
  if (kind === "widget-chart") {
    return <ChartWidgetShowcase />;
  }
  if (kind === "widget-period") {
    return <DashboardPeriodShowcase />;
  }
  if (kind === "relation-manager") {
    return <RelationManagerShowcase />;
  }
  if (kind === "action-export-csv" || kind === "action-import-csv") {
    return <CsvActionShowcase kind={kind} />;
  }
  return <ActionAndWidgetShowcase kind={kind} />;
}

/** Previous and next page card at the bottom of each documentation article. */
export function PagerLink({
  href: to,
  label,
  title,
  end,
}: {
  href: string;
  label: string;
  title: string;
  end?: boolean;
}) {
  const { Link } = useTinoLink();
  return (
    <Link
      href={to}
      className={cx(
        "block min-h-11 min-w-0 rounded-card border border-tl-line bg-panel p-4 shadow-card transition-colors hover:border-tl-ac",
        end && "text-right sm:col-start-2",
        FOCUS_RING,
      )}
    >
      <span className="block text-[12.5px] font-medium text-ink-3">{label}</span>
      <b className="mt-0.5 block truncate text-[15px] font-semibold text-ink">{title}</b>
    </Link>
  );
}

export function DocBlock({ block, edition }: { block: DocBlockData; edition: DocEdition }) {
  const { lang, href } = useSiteEnv();
  const s = siteText(lang);
  switch (block.kind) {
    case "p":
      return (
        <p className="max-w-[74ch] text-base leading-[1.75] text-ink-2">
          <Rich text={block.text} />
        </p>
      );
    case "h2":
      return (
        <h2
          id={block.id}
          className="scroll-mt-24 pt-5 text-[23px] leading-tight font-bold tracking-[-0.02em] text-ink"
        >
          <Rich text={block.text} />
        </h2>
      );
    case "h3":
      return (
        <h3
          id={block.id}
          className="scroll-mt-24 pt-2 text-[18px] leading-snug font-semibold tracking-[-0.015em] text-ink"
        >
          <Rich text={block.text} />
        </h3>
      );
    case "list":
      return (
        <ul className="max-w-[74ch] list-disc space-y-2 pl-5 text-base leading-relaxed text-ink-2 marker:text-ink-3">
          {block.items.map((item, i) => (
            <li key={i}>
              <Rich text={item} />
            </li>
          ))}
        </ul>
      );
    case "steps":
      return (
        <ol className="max-w-[74ch] space-y-3">
          {block.items.map((item, i) => (
            <li key={i} className="flex gap-3 text-base leading-relaxed text-ink-2">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-100 text-[13px] font-semibold text-brand-ink tabular-nums">
                {i + 1}
              </span>
              <span className="min-w-0 pt-0.5">
                <Rich text={item} />
              </span>
            </li>
          ))}
        </ol>
      );
    case "code":
      return (
        <CodeSample
          code={block.code}
          lang={block.lang}
          file={block.file}
          lines={block.lines}
          collapsible={block.collapsible}
        />
      );
    case "callout":
      return <Callout tone={block.tone} title={<Rich text={block.text} />} />;
    case "table":
      return (
        <div
          role="region"
          aria-label={block.head.map((h) => h.replaceAll("`", "")).join(", ")}
          tabIndex={0}
          className={cx("overflow-x-auto rounded-card border border-line bg-panel shadow-card", FOCUS_RING)}
        >
          <table className="w-full border-collapse text-left text-sm">
            <thead className="bg-panel-2">
              <tr className="h-10">
                {block.head.map((h, i) => (
                  <th key={i} scope="col" className="px-4 font-semibold whitespace-nowrap text-ink-2">
                    <Rich text={h} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((r, i) => (
                <tr key={i} className="border-t border-line align-top">
                  {r.map((c, j) => (
                    <td key={j} className={cx("px-4 py-3", j === 0 ? "font-medium text-ink" : "text-ink-2")}>
                      <Rich text={c} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case "cards":
      return (
        <div className="grid grid-cols-2 items-stretch gap-4 max-sm:grid-cols-1">
          {block.items.map((c) => (
            <ItemCard
              key={c.slug}
              href={href.docs(c.slug, lang, edition)}
              icon="doc"
              hue="green"
              title={c.title}
              sub={c.description}
            />
          ))}
        </div>
      );
    case "preview":
      return (
        <figure className="space-y-3">
          <figcaption className="text-[13px] font-semibold text-ink-3">{s.previewLabel}</figcaption>
          <Preview kind={block.preview} />
        </figure>
      );
    case "showcase":
      return <ComponentShowcase kind={block.showcase} />;
    case "gallery":
      return <ComponentGallery scope={block.scope} edition={edition} />;
    case "demo":
      return <LiveDemoCard />;
  }
}

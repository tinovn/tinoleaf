"use client";
// Blocks of a Docs page: paragraph, heading, list, steps, table, code, callout, link cards, questions and a
// preview drawn with the design system's real components (no API call); previous and next page cards.
import {
  Button,
  Callout,
  Card,
  Collapsible,
  ConfirmDialog,
  FieldRow,
  FormGrid,
  IconTile,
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
import type { Block } from "../content/docs-data";
import { money } from "../content/sample-data";
import { siteText } from "../content/site-text";
import { useSiteEnv } from "../env";
import { ProductsPreview } from "./preview-products";
import { CodeSample, LiveDemoCard, Rich } from "./site-parts";
import { StackTabs } from "./stack-tabs";

function Preview({ kind }: { kind: Extract<Block, { kind: "preview" }>["preview"] }) {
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
        <Button kind="danger" onClick={() => setConfirm(true)}>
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
      <Button onClick={() => toast({ tone: "ok", title: s.toastTitle })}>{s.showToast}</Button>
    </Card>
  );
}

/** Previous and next page card (the design system has no whole-card link without an icon). */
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
        "block min-w-0 rounded-card bg-panel p-4 shadow-card transition-shadow hover:shadow-pop",
        end && "text-right sm:col-start-2",
        FOCUS_RING,
      )}
    >
      <span className="block text-[13px] text-ink-3">{label}</span>
      <b className="block truncate text-[15px] font-semibold text-ink">{title}</b>
    </Link>
  );
}

export function DocBlock({ block }: { block: Block }) {
  const { lang, href } = useSiteEnv();
  const s = siteText(lang);
  switch (block.kind) {
    case "p":
      return (
        <p className="max-w-[72ch] text-base leading-[1.75] text-ink-2">
          <Rich text={block.text[lang]} />
        </p>
      );
    case "h2":
      return (
        <h2
          id={block.id}
          className="scroll-mt-24 pt-4 text-[24px] leading-tight font-bold tracking-[-0.02em] text-ink"
        >
          {block.text[lang]}
        </h2>
      );
    case "list":
      return (
        <ul className="max-w-[72ch] list-disc space-y-2 pl-5 text-base leading-relaxed text-ink-2 marker:text-ink-3">
          {block.items.map((x, i) => (
            <li key={i}>
              <Rich text={x[lang]} />
            </li>
          ))}
        </ul>
      );
    case "steps":
      return (
        <ol className="max-w-[72ch] space-y-3">
          {block.items.map((x, i) => (
            <li key={i} className="flex gap-3 text-base leading-relaxed text-ink-2">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-100 text-[13px] font-semibold text-brand-ink tabular-nums">
                {i + 1}
              </span>
              <span className="min-w-0 pt-0.5">
                <Rich text={x[lang]} />
              </span>
            </li>
          ))}
        </ol>
      );
    case "code":
      return <CodeSample code={block.code} lang={block.lang} file={block.file} />;
    case "tabs":
      return (
        <StackTabs
          rust={block.rust.map((child, i) => (
            <DocBlock key={`rust-${i}`} block={child} />
          ))}
          go={block.go.map((child, i) => (
            <DocBlock key={`go-${i}`} block={child} />
          ))}
        />
      );
    case "callout":
      return <Callout tone={block.tone} title={<Rich text={block.text[lang]} />} />;
    case "table":
      return (
        <div
          role="region"
          aria-label={block.head.map((h) => h[lang]).join(", ")}
          tabIndex={0}
          className={cx("overflow-x-auto rounded-card bg-panel shadow-card", FOCUS_RING)}
        >
          <table className="w-full border-collapse text-left text-sm">
            <thead className="bg-panel-2">
              <tr className="h-10">
                {block.head.map((h, i) => (
                  <th key={i} scope="col" className="px-4 font-semibold whitespace-nowrap text-ink-2">
                    {h[lang]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((r, i) => (
                <tr key={i} className="border-t border-line align-top">
                  {r.map((c, j) => (
                    <td key={j} className={cx("px-4 py-3", j === 0 ? "font-medium text-ink" : "text-ink-2")}>
                      <Rich text={c[lang]} />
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
              href={href.docs(c.slug)}
              icon="doc"
              hue="green"
              title={c.title[lang]}
              sub={c.desc[lang]}
            />
          ))}
        </div>
      );
    case "feature":
      return (
        <ul className="grid grid-cols-3 items-stretch gap-4 max-md:grid-cols-1">
          {block.items.map((f) => (
            <li key={f.icon} className="rounded-card bg-panel-2 p-4">
              <IconTile icon={f.icon} hue="green" size={36} />
              <b className="mt-3 block text-[15px] font-semibold">{f.title[lang]}</b>
              <span className="mt-1 block max-w-[72ch] text-[13.5px] leading-relaxed text-ink-3">{f.desc[lang]}</span>
            </li>
          ))}
        </ul>
      );
    case "faq":
      return (
        <div className="space-y-2">
          {block.items.map((f, i) => (
            <Collapsible key={i} title={f.q[lang]}>
              <p className="max-w-[72ch] text-[15px] leading-relaxed text-ink-2">
                <Rich text={f.a[lang]} />
              </p>
            </Collapsible>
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
    case "demo":
      return <LiveDemoCard />;
  }
}

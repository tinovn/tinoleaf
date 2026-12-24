// Standalone custom page (`page.kind === "custom"`, schema v1.14):
// - Optional cluster breadcrumbs, PageHeader (title, description, custom header actions + ActionDialog),
//   and PageGrid rendering `widgets`, `table`, `form`, and `app` blocks in declaration order.
// - `layout: "full"` (schema v1.21): only the blocks, filling the frame under the top bar. Header actions are not drawn.
import type { ReactNode } from "react";
import { Breadcrumbs, Button, EmptyState, PageGrid, PageHeader, cx } from "../../tino-ui";
import { ActionDialog, actionIcon } from "../../actions/action-dialog";
import { HeaderLinkButton } from "../../actions/link-action";
import { actionButtonKind, actionRunKey, useCustomActionRunner } from "../../actions/run-custom-action";
import { useLocale, useText } from "../../i18n";
import { UnsupportedNode } from "../../nodes/unsupported-node";
import { WidgetNode } from "../../nodes/widgets";
import type { WidgetContext } from "../../nodes/widgets/widget-props";
import { isSafeHeaderUrl } from "../../router";
import type {
  CustomPageAppBlock,
  CustomPageBlock,
  CustomPageFormBlock,
  CustomPageTableBlock,
  CustomPageWidgetGroup,
  Page,
  UnknownNode,
  Widget,
} from "../../schema";
import { clusterBreadcrumb, resourceNavIcon } from "../../shell/cluster-nav";
import { isFullPage } from "../../shell/page-layout";
import { AppBlock } from "./app-block";
import { CustomFormBlock } from "./custom-form-block";
import { CustomTableBlock } from "./custom-table-block";

export interface CustomPageViewProps {
  page: Page;
  pageId: string;
}

function widgetSpanOf(widget: Widget | UnknownNode): "full" | "main" | "side" {
  const span = (widget as { span?: unknown }).span;
  return span === "main" || span === "side" ? span : "full";
}

function computeWholeRows(widgets: ReadonlyArray<Widget | UnknownNode>): boolean[] {
  const spans = widgets.map(widgetSpanOf);
  const whole = spans.map(() => true);
  for (let i = 0; i + 1 < spans.length; i++) {
    const [a, b] = [spans[i], spans[i + 1]];
    if (a !== "full" && b !== "full" && a !== b) {
      whole[i] = whole[i + 1] = false;
      i++;
    }
  }
  return whole;
}

function isWidgetsBlock(block: CustomPageBlock | UnknownNode): block is CustomPageWidgetGroup {
  return block.type === "widgets" && Array.isArray((block as Partial<CustomPageWidgetGroup>).widgets);
}

function isTableBlock(block: CustomPageBlock | UnknownNode): block is CustomPageTableBlock {
  return (
    block.type === "table" &&
    typeof (block as Partial<CustomPageTableBlock>).id === "string" &&
    typeof (block as Partial<CustomPageTableBlock>).resource === "string"
  );
}

function isFormBlock(block: CustomPageBlock | UnknownNode): block is CustomPageFormBlock {
  return (
    block.type === "form" &&
    typeof (block as Partial<CustomPageFormBlock>).id === "string" &&
    typeof (block as Partial<CustomPageFormBlock>).form === "object"
  );
}

function isAppBlock(block: CustomPageBlock | UnknownNode): block is CustomPageAppBlock {
  return (
    block.type === "app" &&
    typeof (block as Partial<CustomPageAppBlock>).id === "string" &&
    typeof (block as Partial<CustomPageAppBlock>).component === "string"
  );
}

export function CustomPageView({ page, pageId }: CustomPageViewProps) {
  const t = useText();
  const locale = useLocale();
  const { path, timezone } = page.panel;
  const navIcon = resourceNavIcon(page, pageId);

  const custom = useCustomActionRunner({
    resource: pageId,
    panelPath: path,
    customPage: pageId,
  });

  const visibleActions = (page.actions ?? []).filter((a) => !a.link || isSafeHeaderUrl(a.url));
  const primaryAction = visibleActions.find((a) => a.color === "success");
  const secondaryActions = visibleActions.filter((a) => a !== primaryAction);

  const renderHeaderAction = (action: (typeof visibleActions)[number], allowPrimary: boolean) => {
    if (action.link) {
      return (
        <HeaderLinkButton
          key={action.name}
          action={action}
          base={page.panel.path}
          kind={actionButtonKind(action.color, "secondary", allowPrimary)}
        />
      );
    }
    const target = { kind: "header" as const, name: page.page.title };
    return (
      <Button
        key={action.name}
        kind={actionButtonKind(action.color, "secondary", allowPrimary)}
        icon={actionIcon(action.icon, "md")}
        disabled={custom.runningKey === actionRunKey(action.name, target)}
        onClick={() => custom.trigger(action, target)}
      >
        {action.label}
      </Button>
    );
  };

  const headerActions =
    visibleActions.length > 0 ? (
      <>
        {secondaryActions.map((a) => renderHeaderAction(a, false))}
        {primaryAction && renderHeaderAction(primaryAction, true)}
      </>
    ) : undefined;

  const blocks = (page.blocks ?? []) as ReadonlyArray<CustomPageBlock | UnknownNode>;
  const widgetCtx: WidgetContext = { locale, timezone, text: t, base: path };
  const breadcrumbs = clusterBreadcrumb(page);
  const full = isFullPage(page);

  /** One block without its place on the page, so both frames draw the same thing. */
  const renderBlock = (block: CustomPageBlock | UnknownNode): ReactNode => {
    if (isWidgetsBlock(block)) {
      const widgets = block.widgets as ReadonlyArray<Widget | UnknownNode>;
      const whole = computeWholeRows(widgets);
      return (
        <div className="space-y-3">
          {block.title && (
            <h2 className="text-base font-semibold tracking-[-0.01em] text-ink">{block.title}</h2>
          )}
          <div className="grid grid-cols-(--cols-split) items-stretch gap-6">
            {widgets.map((widget, wi) => (
              <section
                key={`${String(widget.id)}:${wi}`}
                aria-label={(widget as { title?: string }).title}
                className={cx("flex h-full min-w-0 flex-col", whole[wi] && "col-span-full")}
              >
                <WidgetNode widget={widget} ctx={widgetCtx} />
              </section>
            ))}
          </div>
        </div>
      );
    }
    if (isTableBlock(block)) return <CustomTableBlock page={page} pageId={pageId} block={block} />;
    if (isFormBlock(block)) return <CustomFormBlock page={page} pageId={pageId} block={block} />;
    if (isAppBlock(block)) {
      return <AppBlock component={block.component} props={block.props} page={page.page} full={full} />;
    }
    return <UnsupportedNode type={String(block.type)} where="block" />;
  };
  const blockKey = (block: CustomPageBlock | UnknownNode, index: number) =>
    `${String(block.type)}:${String((block as { id?: unknown }).id)}:${index}`;

  if (full) {
    return (
      <div className="absolute inset-0 flex flex-col overflow-y-auto">
        <h1 className="sr-only">{page.page.title}</h1>
        {blocks.map((block, index) => (
          <div
            key={blockKey(block, index)}
            className={
              isAppBlock(block)
                ? cx("relative flex-1 overflow-auto", blocks.length > 1 ? "min-h-96" : "min-h-0")
                : "shrink-0 p-(--page-pad)"
            }
          >
            {renderBlock(block)}
          </div>
        ))}
      </div>
    );
  }

  return (
    <>
      {breadcrumbs.length > 0 && (
        <Breadcrumbs className="mb-3" items={[...breadcrumbs, [page.page.title]]} />
      )}
      <PageHeader title={page.page.title} sub={page.description} icon={navIcon} actions={headerActions} />
      {blocks.length === 0 ? (
        <div className="rounded-card bg-panel shadow-card">
          <EmptyState icon={navIcon ?? "doc"} title={page.page.title} text={t.customPageEmptyBlocks} />
        </div>
      ) : (
        <PageGrid>
          {blocks.map((block, index) => (
            <PageGrid.Full key={blockKey(block, index)}>{renderBlock(block)}</PageGrid.Full>
          ))}
        </PageGrid>
      )}
      <ActionDialog
        resource={pageId}
        panelPath={path}
        timezone={timezone}
        customPage={pageId}
        state={custom.dialog}
        onClose={custom.closeDialog}
        onCompleted={custom.handleDialogCompleted}
      />
    </>
  );
}

// One React component of the host application (schema/v1 1.21), looked up by name in mount({ blocks }): its code loads
// when the page opens, a component that fails shows an error in its own place, and an unregistered name draws
// UnsupportedNode. The rest of the page keeps working in every case. Used by custom pages and by record pages.
import { Component, Suspense, useContext, type ComponentType, type ReactNode } from "react";
import { reloadCurrentPage } from "../../lazy/chunk-loader";
import { AppBlocksContext, type AppBlockProps } from "../../app-blocks";
import { useText } from "../../i18n";
import { UnsupportedNode } from "../../nodes/unsupported-node";
import type { PageMeta } from "../../schema";
import { Banner, Button, Skeleton } from "../../tino-ui";

export interface AppBlockViewProps {
  component: string;
  props: unknown;
  page: PageMeta;
  setCount?: AppBlockProps["setCount"];
  /** The component fills a padless page: loading, error and unknown states bring their own padding. */
  full?: boolean;
}

function BlockLoading() {
  const t = useText();
  return (
    <div role="status" aria-label={t.loading} className="space-y-3">
      <Skeleton className="h-6 w-48" />
      <Skeleton className="h-40 w-full" />
    </div>
  );
}

function BlockError({ onRetry }: { onRetry: () => void }) {
  const t = useText();
  return (
    <Banner
      tone="bad"
      role="alert"
      title={t.appBlockFailedTitle}
      text={t.appBlockFailedText}
      action={
        <>
          <Button kind="secondary" size="sm" onClick={onRetry}>
            {t.chunkRetry}
          </Button>
          {/* React.lazy remembers a failed download: only a reload fetches the code of a newer deployment. */}
          <Button kind="primary" size="sm" onClick={reloadCurrentPage}>
            {t.chunkReloadPage}
          </Button>
        </>
      }
    />
  );
}

class BlockBoundary extends Component<{ children: ReactNode; frame: (state: ReactNode) => ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return this.props.frame(<BlockError onRetry={() => this.setState({ failed: false })} />);
  }
}

export function AppBlock({ component, props, page, setCount, full = false }: AppBlockViewProps) {
  const blocks = useContext(AppBlocksContext);
  const frame = (state: ReactNode) => (full ? <div className="p-(--page-pad)">{state}</div> : state);
  // Own names only: "constructor" is a valid component name and must not find Object.prototype.
  if (!Object.hasOwn(blocks, component)) {
    return frame(<UnsupportedNode type={component} where="app component" />);
  }
  // The server and the component agree on the shape of `props`; the panel passes it through.
  const Block = blocks[component] as ComponentType<AppBlockProps>;
  return (
    <BlockBoundary frame={frame}>
      <Suspense fallback={frame(<BlockLoading />)}>
        <Block props={props} page={page} setCount={setCount} />
      </Suspense>
    </BlockBoundary>
  );
}

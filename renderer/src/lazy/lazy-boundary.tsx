// UI boundaries for on-demand chunks:
// - `ChunkLoadError`: accessible red Callout (`role="alert"`) with in-place Retry and Reload Page buttons, keeping
//   surrounding pages and unsaved form inputs alive when an upgraded server returns 404 for an old chunk hash.
// - `LazySection`: inline on-demand section with synchronous cache hit, matching loading skeleton, and retryable error.
// - `LazyOverlay`: modal Dialog / Drawer wrapper that traps focus immediately while loading, hands off trigger focus
//   restoration cleanly to the loaded overlay, and prevents duplicate overlays on rapid double-clicks.
import { useEffect, useState, type ReactNode } from "react";
import { Banner, Button, Dialog, Drawer, Skeleton } from "../tino-ui";
import { useText } from "../i18n";
import { reloadCurrentPage, type LazyLoader } from "./chunk-loader";

export interface ChunkLoadErrorProps {
  onRetry: () => void;
  className?: string;
}

export function ChunkLoadError({ onRetry, className }: ChunkLoadErrorProps) {
  const t = useText();
  return (
    <Banner
      tone="bad"
      role="alert"
      title={t.chunkLoadFailedTitle}
      text={t.chunkLoadFailedText}
      className={className}
      action={
        <>
          <Button kind="secondary" size="sm" onClick={onRetry}>
            {t.chunkRetry}
          </Button>
          <Button kind="primary" size="sm" onClick={reloadCurrentPage}>
            {t.chunkReloadPage}
          </Button>
        </>
      }
    />
  );
}

export interface LazySectionProps<T> {
  loader: LazyLoader<T>;
  fallback: ReactNode;
  render: (loaded: T) => ReactNode;
  renderError?: (errorBanner: ReactNode) => ReactNode;
}

export function LazySection<T>({ loader, fallback, render, renderError }: LazySectionProps<T>) {
  const [loaded, setLoaded] = useState<T | undefined>(() => loader.peek());
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const resolved = loaded ?? loader.peek();

  useEffect(() => {
    if (resolved !== undefined) return;
    let active = true;
    loader.load().then(
      (mod) => {
        if (!active) return;
        setFailed(false);
        setLoaded(() => mod);
      },
      () => {
        if (!active) return;
        setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [loader, resolved, attempt]);

  if (resolved !== undefined) {
    return <>{render(resolved)}</>;
  }
  if (failed) {
    const banner = (
      <ChunkLoadError
        onRetry={() => {
          setFailed(false);
          setAttempt((n) => n + 1);
        }}
      />
    );
    return <>{renderError ? renderError(banner) : banner}</>;
  }
  return <>{fallback}</>;
}

export interface LazyOverlayProps<T> {
  open: boolean;
  onClose: () => void;
  kind: "dialog" | "drawer";
  title: ReactNode;
  sub?: ReactNode;
  description?: ReactNode;
  size?: "md" | "lg";
  closeOnBackdrop?: boolean;
  dialogClassName?: string;
  loader: LazyLoader<T>;
  render: (loaded: T) => ReactNode;
}

export function LazyOverlay<T>({
  open,
  onClose,
  kind,
  title,
  sub,
  description,
  size,
  closeOnBackdrop,
  dialogClassName,
  loader,
  render,
}: LazyOverlayProps<T>) {
  const t = useText();
  const [loaded, setLoaded] = useState<T | undefined>(() => loader.peek());
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [prevOpen, setPrevOpen] = useState(open);

  if (prevOpen !== open) {
    setPrevOpen(open);
    if (!open && failed) {
      setFailed(false);
    }
  }

  const resolved = loaded ?? loader.peek();

  useEffect(() => {
    if (!open || resolved !== undefined || failed) return;
    let active = true;
    loader.load().then(
      (mod) => {
        if (!active) return;
        setLoaded(() => mod);
      },
      () => {
        if (!active) return;
        setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [open, resolved, failed, attempt, loader]);

  if (resolved !== undefined) {
    return <>{render(resolved)}</>;
  }
  if (!open) {
    return null;
  }

  const body = failed ? (
    <ChunkLoadError
      onRetry={() => {
        setFailed(false);
        setAttempt((n) => n + 1);
      }}
    />
  ) : (
    <div role="status" aria-busy="true" aria-label={t.loading} className="space-y-3 py-1">
      <Skeleton className="h-4 w-2/3" />
      <Skeleton className="h-24 w-full" />
    </div>
  );

  if (kind === "drawer") {
    return (
      <Drawer open onClose={onClose} title={title} sub={sub} size={size}>
        {body}
      </Drawer>
    );
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={title}
      description={description}
      closeOnBackdrop={closeOnBackdrop}
      className={dialogClassName}
    >
      {body}
    </Dialog>
  );
}

// What a page shows for an ApiError. Server messages are not shown (http-contract.md §6), only the renderer's
// own text, except one that the app wrote for the user.
import { Button, EmptyState, ErrorState } from "../tino-ui";
import { isApiError } from "../api/errors";
import { retryAfterText, useText } from "../i18n";
import { SCHEMA_VERSION } from "../schema";

interface PageStateProps {
  /** Address of the panel's home page, when the whole page is refused; a part of a page has no such link. */
  home?: string;
}

function HomeLink({ home }: { home: string }) {
  const t = useText();
  return (
    <Button kind="secondary" href={home}>
      {t.goHome}
    </Button>
  );
}

export function NotFoundState({ home }: PageStateProps) {
  const t = useText();
  const action = home === undefined ? undefined : <HomeLink home={home} />;
  return <EmptyState icon="help" title={t.notFoundTitle} text={t.notFoundText} action={action} />;
}

export function ForbiddenState({ home }: PageStateProps) {
  const t = useText();
  const action = home === undefined ? undefined : <HomeLink home={home} />;
  return <EmptyState icon="lock" title={t.forbiddenTitle} text={t.forbiddenText} action={action} />;
}

export function ApiErrorView({ error, onRetry, home }: PageStateProps & { error: unknown; onRetry?: () => void }) {
  const t = useText();
  if (!isApiError(error)) {
    return <ErrorState title={t.serverErrorTitle} detail={t.badResponseText} onRetry={onRetry} />;
  }
  switch (error.kind) {
    case "not-found":
      return <NotFoundState home={home} />;
    case "forbidden":
      return <ForbiddenState home={home} />;
    // Leaving the page (login) or reloading it: nothing useful to draw meanwhile.
    case "unauthenticated":
    case "user-changed":
      return null;
    case "throttled":
      return <ErrorState title={t.throttledTitle} detail={retryAfterText(t, error.retryAfter)} onRetry={onRetry} />;
    case "network":
      return <ErrorState title={t.networkErrorTitle} detail={t.networkErrorText} onRetry={onRetry} />;
    case "schema-version":
      return (
        <ErrorState
          title={t.schemaMismatchTitle}
          detail={t.schemaMismatch(SCHEMA_VERSION, String(error.schemaVersion))}
        />
      );
    case "session-refreshed":
      return <ErrorState title={t.serverErrorTitle} detail={t.sessionRefreshed} onRetry={onRetry} />;
    case "bad-response":
      return <ErrorState title={t.serverErrorTitle} detail={t.badResponseText} onRetry={onRetry} />;
    default:
      if (error.kind === "server" && error.detail) return <ErrorState title={error.detail} onRetry={onRetry} />;
      return (
        <ErrorState
          title={t.serverErrorTitle}
          detail={t.serverErrorText}
          code={error.status ? `HTTP ${error.status}` : undefined}
          onRetry={onRetry}
        />
      );
  }
}

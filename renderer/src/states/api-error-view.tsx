// What a page shows for an ApiError. Server messages are never shown (http-contract.md §6): renderer text only.
import { EmptyState, ErrorState } from "../tino-ui";
import { isApiError } from "../api/errors";
import { retryAfterText, useText } from "../i18n";
import { SCHEMA_VERSION } from "../schema";

export function NotFoundState() {
  const t = useText();
  return <EmptyState icon="help" title={t.notFoundTitle} text={t.notFoundText} />;
}

export function ForbiddenState() {
  const t = useText();
  return <EmptyState icon="lock" title={t.forbiddenTitle} text={t.forbiddenText} />;
}

export function ApiErrorView({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const t = useText();
  if (!isApiError(error)) {
    return <ErrorState title={t.serverErrorTitle} detail={t.badResponseText} onRetry={onRetry} />;
  }
  switch (error.kind) {
    case "not-found":
      return <NotFoundState />;
    case "forbidden":
      return <ForbiddenState />;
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

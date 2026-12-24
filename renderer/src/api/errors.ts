// Errors of the API layer, one kind per way the interface reacts (http-contract.md §6). The server's `message`
// of 401/403/404/429/500 and the overall `message` of 422 are never kept: the renderer has its own text.
import type { CsvImportRowError, RecordConflictError } from "../schema";

export type ApiErrorKind =
  /** 401, or the session ended while refreshing after a CSRF error. The router goes to /login. */
  | "unauthenticated"
  /** 403 without X-CSRF-Error. */
  | "forbidden"
  | "not-found"
  /** 409: server conflict (for example a foreign-key restriction on permanent delete). */
  | "conflict"
  /** 413: uploaded file exceeds the server's max_kb limit (for example CSV import or file upload). */
  | "payload-too-large"
  /** 415: uploaded file media type (checked by magic bytes) is not allowed. */
  | "unsupported-media-type"
  /** 422: `fieldErrors` maps a field name (dotted when nested) to its messages, or `rowErrors` for CSV import. */
  | "validation"
  /** 429: `retryAfter` in seconds when the server sent Retry-After. */
  | "throttled"
  /** 5xx: `detail` is the message that the app wrote for the user, when there is one. */
  | "server"
  /** fetch failed (offline, DNS, connection reset). */
  | "network"
  /** A write hit a CSRF error; the session cookie is fresh now but the write was NOT sent again. */
  | "session-refreshed"
  /** `_me` answered with another user: the page reloads, nothing is retried. */
  | "user-changed"
  /** `_schema` answered with a schema version this renderer does not read. */
  | "schema-version"
  /** Unreadable body (not JSON where JSON is due). */
  | "bad-response";

export type FieldErrors = Record<string, string[]>;

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status: number | undefined;
  readonly fieldErrors: FieldErrors;
  readonly rowErrors: readonly CsvImportRowError[];
  readonly totalErrors: number | undefined;
  readonly detail: string | undefined;
  readonly conflict: RecordConflictError | undefined;
  readonly retryAfter: number | undefined;
  readonly schemaVersion: unknown;

  constructor(
    kind: ApiErrorKind,
    init: {
      status?: number;
      fieldErrors?: FieldErrors;
      rowErrors?: readonly CsvImportRowError[];
      totalErrors?: number;
      detail?: string;
      conflict?: RecordConflictError;
      retryAfter?: number;
      schemaVersion?: unknown;
      cause?: unknown;
    } = {},
  ) {
    super(`Tinoleaf API: ${kind}${init.status ? ` (HTTP ${init.status})` : ""}`, { cause: init.cause });
    this.name = "ApiError";
    this.kind = kind;
    this.status = init.status;
    this.fieldErrors = init.fieldErrors ?? {};
    this.rowErrors = init.rowErrors ?? [];
    this.totalErrors = init.totalErrors;
    this.detail = init.detail;
    this.conflict = init.conflict;
    this.retryAfter = init.retryAfter;
    this.schemaVersion = init.schemaVersion;
  }
}

export const isApiError = (error: unknown, kind?: ApiErrorKind): error is ApiError =>
  error instanceof ApiError && (kind === undefined || error.kind === kind);

/** Retry-After as seconds: delta-seconds or an HTTP date. */
export function parseRetryAfter(value: string | null, now: number = Date.now()): number | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  const at = Date.parse(trimmed);
  return Number.isNaN(at) ? undefined : Math.max(0, Math.ceil((at - now) / 1000));
}

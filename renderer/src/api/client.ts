// The only place that talks to the Tinoleaf server (schema/v1/http-contract.md §3–§6).
//
// CSRF rule (red team group 8): a 403 with X-CSRF-Error refreshes the session cookie with GET {path}/_me, then
//   - _me 401            → login page, nothing is sent again;
//   - _me another user   → full page reload, nothing is sent again;
//   - same user, GET     → the GET is sent once more (at most once);
//   - same user, write   → never sent again: ApiError "session-refreshed", the form keeps what was typed and
//                          the user presses the button again.
import type {
  ActionRequest,
  ActionResult,
  CellUpdateRequest,
  ChartWidgetData,
  CsvImportFailed,
  CsvImportResult,
  FileItem,
  ForgotPasswordRequest,
  GlobalSearchResponse,
  InfolistRecord,
  ListKpisData,
  LoginChallengeResponse,
  LoginRequest,
  Me,
  NotificationsListResponse,
  NotificationsUnreadCount,
  Options,
  OptionsRequest,
  Page,
  PasswordChangeRequest,
  RecordConflictError,
  RecordData,
  RecordInput,
  RecoveryCodesResponse,
  ResetPasswordRequest,
  Rows,
  Saved,
  SavedViewItem,
  SavedViewState,
  SavedViewsListResponse,
  SessionsResponse,
  StatsData,
  TabCountsResponse,
  TablePreferencePayload,
  TableWidgetData,
  TwoFactorSetupResponse,
  ValidationError,
} from "../schema";
import { SCHEMA_VERSION } from "../schema";
import { isSafeLinkUrl, normalizeBase, segment } from "../router";
import { ApiError, isApiError, parseRetryAfter } from "./errors";
import type { SessionGuard, SessionHoldHooks } from "./session-guard";
import { readXsrfToken } from "./xsrf";

export interface RowsParams {
  page?: number;
  per_page?: number;
  sort?: string;
  dir?: "asc" | "desc";
  q?: string;
  /** filter[<name>]=<value>; empty values are left out. */
  filter?: Record<string, string>;
  /** Soft-delete filter (`with` or `only`); default (`without`) is omitted. */
  trashed?: "with" | "only";
  /** Compact JSON of FilterQuery (`?rules=`, ≤ 2048 bytes); omitted when inactive. */
  rules?: string;
  /** Active preset tab slug (`?tab=<slug>`); omitted when on the table's default tab. */
  tab?: string;
}

export interface OptionsParams {
  q?: string;
  /** Key of the record being edited or targeted by a single-record action. */
  record?: string;
  /** Custom action name when loading options for an action dialog field. */
  action?: string;
}

export interface UploadFileParams {
  /** Key of the record being edited (sent as `?record=` so the server checks `can_update`); omitted on create. */
  record?: string;
}

export interface ExportCsvParams {
  sort?: string;
  dir?: "asc" | "desc";
  q?: string;
  /** filter[<name>]=<value>; empty values are left out. */
  filter?: Record<string, string>;
  /** Soft-delete filter (`with` or `only`); default (`without`) is omitted. */
  trashed?: "with" | "only";
  /** Compact JSON of FilterQuery (`?rules=`, ≤ 2048 bytes); omitted when inactive. */
  rules?: string;
  /** Active preset tab slug (`?tab=<slug>`); omitted when exporting selected `ids[]` or on default tab. */
  tab?: string;
  /** Selected record keys (1..=100) to export instead of the full filtered set. */
  ids?: readonly string[];
  /** Request original unmasked values (`?unmasked=1`, gated by `can_export_unmasked` on the server). */
  unmasked?: boolean;
}

export interface CsvDownload {
  blob: Blob;
  filename: string | undefined;
}

/** Extracts a safe basename from a Content-Disposition header (RFC 6266 / RFC 5987). */
export function parseContentDispositionFilename(header: string | null): string | undefined {
  if (!header) return undefined;
  const sanitize = (raw: string): string | undefined => {
    const clean = raw
      .replace(/[\r\n\0]/g, "")
      .replace(/^.*[/\\]/, "")
      .trim();
    return clean && clean !== "." && clean !== ".." ? clean : undefined;
  };
  const star = /;\s*filename\*\s*=\s*(?:UTF-8|utf-8)\x27\x27([^;]+)/i.exec(header);
  if (star?.[1]) {
    try {
      return sanitize(decodeURIComponent(star[1].trim().replace(/^\x22(.*)\x22$/, "$1")));
    } catch {
      return sanitize(star[1]);
    }
  }
  const quoted = /;\s*filename\s*=\s*\x22((?:\\.|[^\x22\\])*)\x22/i.exec(header);
  if (quoted?.[1] !== undefined) {
    return sanitize(quoted[1].replace(/\\(.)/g, "$1"));
  }
  const bare = /;\s*filename\s*=\s*([^;\s]+)/i.exec(header);
  if (bare?.[1]) {
    return sanitize(bare[1]);
  }
  return undefined;
}

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

interface RequestOptions {
  query?: URLSearchParams;
  body?: unknown;
  /** App-owned root-relative endpoint (such as `context_picker.endpoint`): do not prepend `base`. */
  absolutePath?: boolean;
  /** Guest endpoints (_login, _logout): a 401 is not a reason to go to the login page. */
  guest?: boolean;
  /** Read-only POST (such as `POST _options`): skips the write `_me` preflight and retries once after CSRF refresh. */
  readOnly?: boolean;
  /** react-query cancels a superseded query (fast typing in search). */
  signal?: AbortSignal;
}

export interface WidgetParams {
  range?: string;
  period?: string;
  from?: string;
  to?: string;
  compare?: "0" | "1";
}

export interface ApiClientOptions {
  /** Boot.panel.path, such as /admin. */
  base: string;
  guard: SessionGuard;
  fetch?: typeof fetch;
  cookie?: () => string;
}

export type ApiClient = ReturnType<typeof createApiClient>;



export function createApiClient(options: ApiClientOptions) {
  const base = normalizeBase(options.base);
  const doFetch = options.fetch ?? ((input: RequestInfo | URL, init?: RequestInit) => globalThis.fetch(input, init));
  const cookie = options.cookie ?? (() => document.cookie);
  const { guard } = options;

  async function send(method: Method, path: string, opts: RequestOptions): Promise<Response> {
    const headers: Record<string, string> = { Accept: "application/json" };
    const isFormData = typeof FormData !== "undefined" && opts.body instanceof FormData;
    if (opts.body !== undefined && !isFormData) headers["Content-Type"] = "application/json";
    if (method !== "GET") {
      const token = readXsrfToken(cookie());
      if (token) headers["X-XSRF-TOKEN"] = token;
    }
    const query = opts.query?.toString();
    const target = opts.absolutePath ? path : `${base}/${path}`;
    const url = query ? `${target}${target.includes("?") ? "&" : "?"}${query}` : target;
    try {
      return await doFetch(url, {
        method,
        headers,
        credentials: "same-origin",
        body: opts.body === undefined ? undefined : isFormData ? (opts.body as FormData) : JSON.stringify(opts.body),
        signal: opts.signal,
      });
    } catch (cause) {
      if (opts.signal?.aborted) throw cause;
      throw new ApiError("network", { cause });
    }
  }

  async function json<T>(res: Response): Promise<T> {
    try {
      return (await res.json()) as T;
    } catch (cause) {
      throw new ApiError("bad-response", { status: res.status, cause });
    }
  }

  async function readError(res: Response, opts: RequestOptions): Promise<never> {
    const status = res.status;
    switch (status) {
      case 401:
        if (!opts.guest) guard.unauthenticated();
        throw new ApiError("unauthenticated", { status });
      case 403:
        throw new ApiError("forbidden", { status });
      case 404:
        throw new ApiError("not-found", { status });
      case 409: {
        const body = await json<Partial<RecordConflictError> & { message?: unknown }>(res).catch(() => undefined);
        const detail = typeof body?.message === "string" && body.message.trim() ? body.message.trim() : undefined;
        const conflict =
          typeof body?.message === "string" &&
          typeof body?.current_version === "string" &&
          /^v1:[0-9a-f]{32}$/.test(body.current_version)
            ? (body as RecordConflictError)
            : undefined;
        throw new ApiError("conflict", { status, detail, conflict });
      }
      case 413: {
        const body = await json<{ message?: unknown }>(res).catch(() => undefined);
        const detail = typeof body?.message === "string" && body.message.trim() ? body.message.trim() : undefined;
        throw new ApiError("payload-too-large", { status, detail });
      }
      case 415: {
        const body = await json<{ message?: unknown }>(res).catch(() => undefined);
        const detail = typeof body?.message === "string" && body.message.trim() ? body.message.trim() : undefined;
        throw new ApiError("unsupported-media-type", { status, detail });
      }
      case 422: {
        const body = await json<Partial<ValidationError> & Partial<CsvImportFailed>>(res).catch(() => undefined);
        if (Array.isArray(body?.row_errors) && body.row_errors.length > 0) {
          throw new ApiError("validation", {
            status,
            rowErrors: body.row_errors,
            totalErrors: typeof body.total_errors === "number" ? body.total_errors : body.row_errors.length,
          });
        }
        throw new ApiError("validation", { status, fieldErrors: body?.errors ?? {} });
      }
      case 429:
        throw new ApiError("throttled", { status, retryAfter: parseRetryAfter(res.headers.get("Retry-After")) });
      default: {
        // Only a message that the app wrote for the user is shown; any other is the framework's, in English.
        const body = res.headers.has("X-Tinoleaf-User-Message")
          ? await json<{ message?: unknown }>(res).catch(() => undefined)
          : undefined;
        const detail = typeof body?.message === "string" && body.message.trim() ? body.message.trim() : undefined;
        throw new ApiError("server", { status, detail });
      }
    }
  }

  async function read<T>(res: Response, opts: RequestOptions): Promise<T> {
    if (res.ok) return res.status === 204 ? (undefined as T) : json<T>(res);
    return readError(res, opts);
  }

  async function requestBlob(path: string, opts: RequestOptions = {}): Promise<CsvDownload> {
    let res = await send("GET", path, opts);
    if (isCsrfError(res)) {
      await checkSession(opts);
      res = await send("GET", path, opts);
    }
    if (!res.ok) return readError(res, opts);
    return {
      blob: await res.blob(),
      filename: parseContentDispositionFilename(res.headers.get("Content-Disposition")),
    };
  }

  const isCsrfError = (res: Response) =>
    res.status === 403 && res.headers.get("X-CSRF-Error") === "token-mismatch";

  /** GET _me: renews the XSRF-TOKEN cookie and checks the session still belongs to the same user. */
  async function checkSession(opts: RequestOptions): Promise<void> {
    const res = await send("GET", "_me", {});
    // Login page: there is no session yet (401) or not a panel one (403); the cookie is renewed either way.
    if (opts.guest && !res.ok) return;
    const me = await read<Me>(res, {});
    if (!guard.accept(me)) throw new ApiError("user-changed");
  }

  async function request<T>(method: Method, path: string, opts: RequestOptions = {}): Promise<T> {
    // A write goes out only while the session still belongs to the user this page was drawn for: the framework
    // lets a same-origin request through without the CSRF token, so after a sign-in as someone else in another
    // window the write would otherwise be stored as theirs.
    const isWrite = method !== "GET" && !opts.readOnly;
    if (isWrite && !opts.guest) await checkSession(opts);
    let res = await send(method, path, opts);
    if (isCsrfError(res)) {
      await checkSession(opts);
      // A write is never sent a second time on its own (it may already have had an effect the user did not see).
      if (isWrite) throw new ApiError("session-refreshed", { status: 403 });
      res = await send(method, path, opts);
    }
    return read<T>(res, opts);
  }

  return {
    async me(): Promise<Me> {
      const me = await request<Me>("GET", "_me");
      if (!guard.accept(me)) throw new ApiError("user-changed");
      return me;
    },

    async schema(page: string): Promise<Page> {
      const result = await request<Page>("GET", "_schema", { query: new URLSearchParams({ page }) });
      if (result?.schema !== SCHEMA_VERSION) throw new ApiError("schema-version", { schemaVersion: result?.schema });
      return result;
    },

    rows(resource: string, params: RowsParams = {}, signal?: AbortSignal): Promise<Rows> {
      const query = new URLSearchParams();
      if (params.page && params.page > 1) query.set("page", String(params.page));
      if (params.per_page) query.set("per_page", String(params.per_page));
      if (params.sort) {
        query.set("sort", params.sort);
        if (params.dir) query.set("dir", params.dir);
      }
      const q = params.q?.trim();
      if (q) query.set("q", q);
      for (const [name, value] of Object.entries(params.filter ?? {})) {
        if (value !== "") query.set(`filter[${name}]`, value);
      }
      if (params.trashed === "with" || params.trashed === "only") {
        query.set("trashed", params.trashed);
      }
      if (params.rules) {
        query.set("rules", params.rules);
      }
      if (params.tab) {
        query.set("tab", params.tab);
      }
      return request<Rows>("GET", `_rows/${segment(resource)}`, { query, signal });
    },

    record: (resource: string, key: string) =>
      request<RecordData>("GET", `_records/${segment(resource)}/${segment(key)}`),

    infolist: (resource: string, key: string) =>
      request<InfolistRecord>("GET", `_infolist/${segment(resource)}/${segment(key)}`),

    create: (resource: string, input: RecordInput) =>
      request<Saved>("POST", `_records/${segment(resource)}`, { body: input }),

    update: (resource: string, key: string, input: RecordInput) =>
      request<Saved>("PATCH", `_records/${segment(resource)}/${segment(key)}`, { body: input }),

    updateCell: (resource: string, key: string, body: CellUpdateRequest) =>
      request<Saved>("PATCH", `_records/${segment(resource)}/${segment(key)}/_cell`, { body }),

    remove: (resource: string, key: string) =>
      request<void>("DELETE", `_records/${segment(resource)}/${segment(key)}`),

    reorder: (resource: string, keys: string[]) =>
      request<void>("POST", `_records/${segment(resource)}/_reorder`, { body: { keys } }),

    bulkDelete: (resource: string, ids: string[]) =>
      request<ActionResult>("POST", `_action/${segment(resource)}/bulk_delete`, { body: { ids } }),

    runAction: (resource: string, action: string, body: ActionRequest = {}) =>
      request<ActionResult>("POST", `_action/${segment(resource)}/${segment(action)}`, { body }),

    exportCsv(resource: string, params: ExportCsvParams = {}, signal?: AbortSignal): Promise<CsvDownload> {
      const query = new URLSearchParams();
      if (params.sort) {
        query.set("sort", params.sort);
        if (params.dir) query.set("dir", params.dir);
      }
      const q = params.q?.trim();
      if (q) query.set("q", q);
      for (const [name, value] of Object.entries(params.filter ?? {})) {
        if (value !== "") query.set(`filter[${name}]`, value);
      }
      if (params.trashed === "with" || params.trashed === "only") {
        query.set("trashed", params.trashed);
      }
      if (params.rules) {
        query.set("rules", params.rules);
      }
      if (params.tab) {
        query.set("tab", params.tab);
      }
      for (const id of params.ids ?? []) {
        query.append("ids[]", id);
      }
      if (params.unmasked) {
        query.set("unmasked", "1");
      }
      return requestBlob(`_export/${segment(resource)}`, { query, signal });
    },

    importTemplateUrl: (resource: string) => `${base}/_import/${segment(resource)}/template`,

    importTemplate(resource: string, signal?: AbortSignal): Promise<CsvDownload> {
      return requestBlob(`_import/${segment(resource)}/template`, { signal });
    },

    importCsv(resource: string, file: File): Promise<CsvImportResult> {
      const form = new FormData();
      form.append("file", file);
      return request<CsvImportResult>("POST", `_import/${segment(resource)}`, { body: form });
    },

    uploadFile(
      resource: string,
      field: string,
      file: File,
      params: UploadFileParams = {},
      signal?: AbortSignal,
    ): Promise<FileItem> {
      const form = new FormData();
      form.append("file", file);
      const suffix = params.record ? `?record=${encodeURIComponent(params.record)}` : "";
      return request<FileItem>("POST", `_uploads/${segment(resource)}/${segment(field)}${suffix}`, {
        body: form,
        signal,
      });
    },

    options(resource: string, field: string, params: OptionsParams = {}, signal?: AbortSignal): Promise<Options> {
      const query = new URLSearchParams();
      const q = params.q?.trim();
      if (q) query.set("q", q);
      if (params.record) query.set("record", params.record);
      if (params.action) query.set("action", params.action);
      return request<Options>("GET", `_options/${segment(resource)}/${segment(field)}`, { query, signal });
    },

    dependentOptions(
      resource: string,
      fieldPath: string,
      body: OptionsRequest,
      signal?: AbortSignal,
    ): Promise<Options> {
      return request<Options>("POST", `_options/${segment(resource)}/${segment(fieldPath)}`, {
        body,
        readOnly: true,
        signal,
      });
    },

    relationRows(
      resource: string,
      key: string,
      relation: string,
      params: RowsParams = {},
      signal?: AbortSignal,
    ): Promise<Rows> {
      const query = new URLSearchParams();
      if (params.page && params.page > 1) query.set("page", String(params.page));
      if (params.per_page) query.set("per_page", String(params.per_page));
      if (params.sort) {
        query.set("sort", params.sort);
        if (params.dir) query.set("dir", params.dir);
      }
      const q = params.q?.trim();
      if (q) query.set("q", q);
      for (const [name, value] of Object.entries(params.filter ?? {})) {
        if (value !== "") query.set(`filter[${name}]`, value);
      }
      if (params.trashed === "with" || params.trashed === "only") {
        query.set("trashed", params.trashed);
      }
      if (params.rules) {
        query.set("rules", params.rules);
      }
      return request<Rows>("GET", `_relations/${segment(resource)}/${segment(key)}/${segment(relation)}/_rows`, {
        query,
        signal,
      });
    },

    relationCreate: (resource: string, key: string, relation: string, input: RecordInput) =>
      request<Saved>("POST", `_relations/${segment(resource)}/${segment(key)}/${segment(relation)}/_records`, {
        body: input,
      }),

    relationUpdate: (resource: string, key: string, relation: string, childKey: string, input: RecordInput) =>
      request<Saved>(
        "PATCH",
        `_relations/${segment(resource)}/${segment(key)}/${segment(relation)}/_records/${segment(childKey)}`,
        { body: input },
      ),

    relationRemove: (resource: string, key: string, relation: string, childKey: string) =>
      request<void>(
        "DELETE",
        `_relations/${segment(resource)}/${segment(key)}/${segment(relation)}/_records/${segment(childKey)}`,
      ),

    relationReorder: (resource: string, key: string, relation: string, keys: string[]) =>
      request<void>("POST", `_relations/${segment(resource)}/${segment(key)}/${segment(relation)}/_reorder`, {
        body: { keys },
      }),

    relationAttachOptions(
      resource: string,
      key: string,
      relation: string,
      params: { q?: string } = {},
      signal?: AbortSignal,
    ): Promise<Options> {
      const query = new URLSearchParams();
      const q = params.q?.trim();
      if (q) query.set("q", q);
      return request<Options>(
        "GET",
        `_relations/${segment(resource)}/${segment(key)}/${segment(relation)}/_attach-options`,
        { query, signal },
      );
    },

    relationAttach: (resource: string, key: string, relation: string, id: string) =>
      request<ActionResult>("POST", `_relations/${segment(resource)}/${segment(key)}/${segment(relation)}/_attach`, {
        body: { id },
      }),

    relationDetach: (resource: string, key: string, relation: string, ids: string[]) =>
      request<ActionResult>("POST", `_relations/${segment(resource)}/${segment(key)}/${segment(relation)}/_detach`, {
        body: { ids },
      }),

    widget(id: string, params?: string | WidgetParams): Promise<StatsData | TableWidgetData | ChartWidgetData> {
      const query = new URLSearchParams();
      if (typeof params === "string") {
        if (params) query.set("range", params);
      } else if (params) {
        if (params.period) query.set("period", params.period);
        if (params.from) query.set("from", params.from);
        if (params.to) query.set("to", params.to);
        if (params.compare) query.set("compare", params.compare);
        if (params.range) query.set("range", params.range);
      }
      return request<StatsData | TableWidgetData | ChartWidgetData>("GET", `_widgets/${segment(id)}`, {
        query: query.size > 0 ? query : undefined,
      });
    },

    globalSearch(q: string, signal?: AbortSignal): Promise<GlobalSearchResponse> {
      const query = new URLSearchParams({ q: q.trim() });
      return request<GlobalSearchResponse>("GET", "_search", { query, signal });
    },

    listNotifications(unreadOnly = false, signal?: AbortSignal): Promise<NotificationsListResponse> {
      const query = new URLSearchParams({ unread_only: unreadOnly ? "true" : "false" });
      return request<NotificationsListResponse>("GET", "_notifications", { query, signal });
    },

    markNotificationRead: (id: string) =>
      request<NotificationsUnreadCount>("POST", `_notifications/${segment(id)}/read`, { body: {} }),

    markAllNotificationsRead: () =>
      request<NotificationsUnreadCount>("POST", "_notifications/read-all", { body: {} }),

    getTablePreferences: (tableKey: string, signal?: AbortSignal) =>
      request<TablePreferencePayload>("GET", `_table-preferences/${segment(tableKey)}`, { signal }),

    saveTablePreferences: (tableKey: string, payload: TablePreferencePayload) =>
      request<TablePreferencePayload>("PUT", `_table-preferences/${segment(tableKey)}`, { body: payload }),

    resetTablePreferences: (tableKey: string) =>
      request<void>("DELETE", `_table-preferences/${segment(tableKey)}`),

    tabCounts: (resource: string, signal?: AbortSignal) =>
      request<TabCountsResponse>("GET", `_tab-counts/${segment(resource)}`, { signal }),

    relationCounts: (resource: string, key: string, relations: readonly string[], signal?: AbortSignal) =>
      request<TabCountsResponse>("GET", `_relation-counts/${segment(resource)}/${segment(key)}`, {
        query: new URLSearchParams({ relations: relations.join(",") }),
        signal,
      }),

    listKpis: (resource: string, signal?: AbortSignal) =>
      request<ListKpisData>("GET", `_list-kpis/${segment(resource)}`, { signal }),

    listSavedViews: (resource: string, signal?: AbortSignal) =>
      request<SavedViewsListResponse>("GET", `_views/${segment(resource)}`, { signal }),

    createSavedView: (
      resource: string,
      body: { name: string; is_shared: boolean; state: SavedViewState },
    ) => request<SavedViewItem>("POST", `_views/${segment(resource)}`, { body }),

    updateSavedView: (
      resource: string,
      id: string,
      body: { name?: string; is_shared?: boolean; state?: SavedViewState; position?: number },
    ) => request<SavedViewItem>("PATCH", `_views/${segment(resource)}/${segment(id)}`, { body }),

    deleteSavedView: (resource: string, id: string) =>
      request<void>("DELETE", `_views/${segment(resource)}/${segment(id)}`),

    contextChoices(endpoint: string, signal?: AbortSignal): Promise<unknown> {
      if (!isSafeLinkUrl(endpoint)) return Promise.reject(new ApiError("bad-response"));
      return request<unknown>("GET", endpoint, { absolutePath: true, guest: true, signal });
    },

    setContextChoice(endpoint: string, value: string | null): Promise<void> {
      if (!isSafeLinkUrl(endpoint)) return Promise.reject(new ApiError("bad-response"));
      return request<void>("PUT", endpoint, { absolutePath: true, body: { value } });
    },

    customPageTableRows(
      page: string,
      block: string,
      params: RowsParams = {},
      signal?: AbortSignal,
    ): Promise<Rows> {
      const query = new URLSearchParams();
      if (params.page && params.page > 1) query.set("page", String(params.page));
      if (params.per_page) query.set("per_page", String(params.per_page));
      if (params.sort) {
        query.set("sort", params.sort);
        if (params.dir) query.set("dir", params.dir);
      }
      const q = params.q?.trim();
      if (q) query.set("q", q);
      for (const [name, value] of Object.entries(params.filter ?? {})) {
        if (value !== "") query.set(`filter[${name}]`, value);
      }
      if (params.rules) {
        query.set("rules", params.rules);
      }
      return request<Rows>("GET", `_pages/${segment(page)}/_tables/${segment(block)}`, { query, signal });
    },

    customPageForm: (page: string, block: string, signal?: AbortSignal) =>
      request<RecordData>("GET", `_pages/${segment(page)}/_forms/${segment(block)}`, { signal }),

    saveCustomPageForm: (page: string, block: string, input: RecordInput) =>
      request<ActionResult>("PUT", `_pages/${segment(page)}/_forms/${segment(block)}`, { body: input }),

    customPageFormOptions(
      page: string,
      block: string,
      field: string,
      params: OptionsParams = {},
      signal?: AbortSignal,
    ): Promise<Options> {
      const query = new URLSearchParams();
      const q = params.q?.trim();
      if (q) query.set("q", q);
      if (params.action) query.set("action", params.action);
      return request<Options>(
        "GET",
        `_pages/${segment(page)}/_forms/${segment(block)}/_options/${segment(field)}`,
        { query, signal },
      );
    },

    customPageFormDependentOptions(
      page: string,
      block: string,
      fieldPath: string,
      body: OptionsRequest,
      signal?: AbortSignal,
    ): Promise<Options> {
      return request<Options>(
        "POST",
        `_pages/${segment(page)}/_forms/${segment(block)}/_options/${segment(fieldPath)}`,
        { body, readOnly: true, signal },
      );
    },

    runCustomPageAction: (page: string, action: string, body: ActionRequest = {}) =>
      request<ActionResult>("POST", `_pages/${segment(page)}/_actions/${segment(action)}`, { body }),

    /** 204 signs in; 200 `{two_factor_required: true}` means the code goes to loginTwoFactor next. */
    login: (body: LoginRequest) =>
      request<LoginChallengeResponse | undefined>("POST", "_login", { body, guest: true }),

    /** 204 signs in; the same 200 as `login` when one more code is needed (Boot.external_sign_in). */
    loginTwoFactor: (code: string) =>
      request<LoginChallengeResponse | undefined>("POST", "_login/2fa", { body: { code }, guest: true }),

    /** The same 200 whether or not the email has an account (http-contract.md §4). */
    forgotPassword: (body: ForgotPasswordRequest) =>
      request<ActionResult>("POST", "_forgot-password", { body, guest: true }),

    /** 200 once the new password is stored; signs nobody in. Every bad link is one 422 on `token`. */
    resetPassword: (body: ResetPasswordRequest) =>
      request<ActionResult>("POST", "_reset-password", { body, guest: true }),

    changePassword: (body: PasswordChangeRequest) => request<void>("POST", "_profile/password", { body }),

    twoFactorSetup: (currentPassword: string) =>
      request<TwoFactorSetupResponse>("POST", "_profile/2fa/setup", { body: { current_password: currentPassword } }),

    twoFactorConfirm: (code: string) =>
      request<RecoveryCodesResponse>("POST", "_profile/2fa/confirm", { body: { code } }),

    newRecoveryCodes: (currentPassword: string) =>
      request<RecoveryCodesResponse>("POST", "_profile/2fa/recovery-codes", {
        body: { current_password: currentPassword },
      }),

    twoFactorDisable: (currentPassword: string) =>
      request<void>("DELETE", "_profile/2fa", { body: { current_password: currentPassword } }),

    sessions: (signal?: AbortSignal) => request<SessionsResponse>("GET", "_profile/sessions", { signal }),

    revokeOtherSessions: (currentPassword: string) =>
      request<void>("POST", "_profile/sessions/revoke-others", { body: { current_password: currentPassword } }),

    /** Keep the page on a 401 while it has unsaved input (see session-guard.ts). Returns the release. */
    holdPage: (hooks?: SessionHoldHooks) => guard.hold(hooks),

    async logout(): Promise<void> {
      try {
        await request<void>("POST", "_logout", { guest: true });
      } catch (error) {
        // The session was already over: signed out all the same.
        if (isApiError(error, "unauthenticated")) guard.reset();
        throw error;
      }
      guard.reset();
    },

    /** The user gave up an expired session (left the held page for the login page). */
    endSession: () => guard.reset(),
  };
}

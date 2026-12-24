// Browser-side in-memory Tinoleaf server speaking the exact schema v1 (1.20) HTTP contract (`http-contract.md`).
// Plugs into `createApiClient({ base, guard, fetch, cookie })` without overriding `window.fetch` or `document.cookie`.
import { isSafeLinkUrl, normalizeBase } from "@renderer/router";
import type {
  ActionResult,
  Boot,
  ChartWidget,
  Choice,
  ClusterNav,
  ClusterSection,
  ContextChoices,
  CustomAction,
  DemoLogin,
  Field,
  FieldValue,
  FileItem,
  Form,
  GlobalSearchHit,
  Infolist,
  InfolistRecord,
  ListKpiItemData,
  ListKpisData,
  ListKpisSpec,
  NavGroup,
  NavItem,
  NotificationsListResponse,
  Options,
  OptionsRequest,
  Page,
  PanelInfo,
  PanelNotificationItem,
  RecordConflictError,
  RecordData,
  RecoveryCodesResponse,
  RelationManager,
  SavedViewItem,
  SavedViewState,
  Scalar,
  SessionsResponse,
  Table,
  TablePreferencePayload,
  TwoFactorSetupResponse,
} from "@renderer/schema";
import { todayInHoChiMinh, workHoursIso } from "../data/dates";
import { foldVi } from "../data/vietnamese";
import type {
  DemoActionContext,
  DemoCustomPageSpec,
  DemoDatabaseView,
  DemoIndustryDefinition,
  DemoRelationSpec,
  DemoResourceSpec,
  DemoStoredRecord,
  DemoWidgetSpec,
} from "../industries/types";
import { buildCsvExportResponse, buildCsvTemplateResponse, handleCsvImport } from "./csv-handler";
import {
  collectFormFields,
  computeFieldVisibilityAndLock,
  validateAndNormalizeFormInput,
  validateInlineCellValue,
} from "./form-validator";
import { resolveWidgetPeriod } from "./period-utils";
import { projectRow, queryTableRows, resolveRecordCellValue } from "./query-engine";
import { computeRecordVersion, isValidRecordVersionSyntax } from "./version-hash";

const UPLOAD_PLACEHOLDER_IMAGE_URL = "/demo/media/upload-placeholder.svg";
const UPLOAD_PLACEHOLDER_DOC_URL = "/demo/media/upload-placeholder.txt";
const RASTER_IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const FORBIDDEN_UPLOAD_MIMES = new Set([
  "image/svg+xml",
  "text/html",
  "application/xhtml+xml",
  "text/javascript",
  "application/javascript",
]);

const SAMPLE_RECOVERY_CODES: RecoveryCodesResponse["recovery_codes"] = [
  "K9M4P-2X7QW",
  "R3T8V-6N1ZB",
  "H5J2L-9C4FD",
  "W7Y3G-8M2KP",
  "B4N6Q-1S9TV",
  "D8F3H-5L7RX",
  "P2C9V-4K6JM",
  "Z6X1N-7Q3WB",
];

const SAMPLE_QR_SVG_DATA_URL =
  `data:image/svg+xml;base64,${btoa(
    '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160"><rect width="160" height="160" fill="white"/><rect x="16" y="16" width="40" height="40" fill="black"/><rect x="24" y="24" width="24" height="24" fill="white"/><rect x="30" y="30" width="12" height="12" fill="black"/><rect x="104" y="16" width="40" height="40" fill="black"/><rect x="112" y="24" width="24" height="24" fill="white"/><rect x="118" y="30" width="12" height="12" fill="black"/><rect x="16" y="104" width="40" height="40" fill="black"/><rect x="24" y="112" width="24" height="24" fill="white"/><rect x="30" y="118" width="12" height="12" fill="black"/><rect x="68" y="68" width="24" height="24" fill="black"/></svg>',
  )}`;

export interface IndustryServerOptions {
  /** Anchor `YYYY-MM-DD` date; defaults to today in `Asia/Ho_Chi_Minh`. */
  readonly anchorDate?: string;
  /** Simulated network latency in ms (`[min, max]` or fixed number); defaults to `[80, 200]`. */
  readonly latencyMs?: readonly [number, number] | number;
  /** Prefix mounted before `industry.id`; defaults to `"/demo"`. */
  readonly mountPrefix?: string;
}

export interface IndustryServer {
  readonly industry: DemoIndustryDefinition;
  readonly boot: Boot;
  readonly basePath: string;
  readonly anchorDate: string;
  readonly db: DemoDatabaseView;
  readonly fetch: typeof fetch;
  readonly cookie: () => string;
  reset(): void;
}

function stripEmbeddedTableProps(table: Table): Table {
  const clone = structuredClone(table);
  delete clone.quick_view;
  delete clone.tabs;
  delete clone.default_tab;
  delete clone.saved_views;
  return clone;
}

function waitWithAbort(ms: number, signal?: AbortSignal | null): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(new DOMException("The operation was aborted.", "AbortError"));
  }
  if (ms <= 0) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      globalThis.clearTimeout(timer);
      reject(new DOMException("The operation was aborted.", "AbortError"));
    };
    const timer = globalThis.setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function jsonResponse(status: number, body?: unknown, extraHeaders?: Record<string, string>): Response {
  const headers: Record<string, string> = {
    "Cache-Control": "no-store",
    ...extraHeaders,
  };
  if (body === undefined) {
    return new Response(null, { status, headers });
  }
  headers["Content-Type"] = "application/json";
  return new Response(JSON.stringify(body), { status, headers });
}

function errorResponse(status: number, message: string, extraHeaders?: Record<string, string>): Response {
  return jsonResponse(status, { message }, extraHeaders);
}

function validationResponse(errors: Record<string, [string, ...string[]]>): Response {
  return jsonResponse(422, { message: "Validation failed.", errors });
}

function buildPanelInfo(industry: DemoIndustryDefinition, basePath: string): PanelInfo {
  const contextEndpoint = industry.contextPicker ? `${basePath}/_context` : undefined;
  return {
    id: industry.id,
    path: basePath,
    brand: {
      name: industry.shortName ?? industry.name,
    },
    appearance: {
      palette: industry.appearance.palette,
      font: industry.appearance.font,
      ...(industry.appearance.corners ? { corners: industry.appearance.corners } : {}),
      user_choice: true,
    },
    locale: industry.locale ?? "vi",
    timezone: industry.timezone ?? "Asia/Ho_Chi_Minh",
    ...(industry.area ? { area: industry.area } : {}),
    ...(industry.environmentLabel ? { environment_label: industry.environmentLabel } : {}),
    ...(industry.hasProfile !== false ? { has_profile: true } : {}),
    ...(industry.compactTopbar ? { compact_topbar: true } : {}),
    ...(industry.contextPicker && contextEndpoint
      ? {
          context_picker: {
            label: industry.contextPicker.label,
            endpoint: contextEndpoint,
          },
        }
      : {}),
  };
}

function buildDemoLogins(industry: DemoIndustryDefinition): Boot["demo_logins"] {
  const list: DemoLogin[] =
    industry.demoLogins && industry.demoLogins.length > 0
      ? industry.demoLogins.slice(0, 5)
      : [
          {
            label: `${industry.me.roles ?? "Quản trị"} (${industry.me.name})`,
            email: industry.me.email,
            password: "demo-tinoleaf-password",
          },
        ];
  return [list[0]!, ...list.slice(1)] as Boot["demo_logins"];
}

export function createIndustryServer(
  industry: DemoIndustryDefinition,
  options: IndustryServerOptions = {},
): IndustryServer {
  const anchorDate = options.anchorDate ?? todayInHoChiMinh();
  const mountPrefix = normalizeBase(options.mountPrefix ?? "/demo");
  const basePath = `${mountPrefix}/${industry.id}`;
  const latencyOption = options.latencyMs ?? [80, 200];

  const panelInfo = buildPanelInfo(industry, basePath);
  const demoLogins = buildDemoLogins(industry);
  const boot: Boot = {
    schema: 1,
    panel: panelInfo,
    ...(demoLogins ? { demo_logins: demoLogins } : {}),
    ...(industry.passwordReset !== false ? { password_reset: true } : {}),
  };

  const resourceMap = new Map<string, DemoResourceSpec>(industry.resources.map((r) => [r.slug, r]));
  const customPageMap = new Map<string, DemoCustomPageSpec>((industry.customPages ?? []).map((p) => [p.slug, p]));
  const clusterMap = new Map((industry.clusters ?? []).map((c) => [c.slug, c]));

  const widgetMap = new Map<string, DemoWidgetSpec>();
  for (const w of industry.dashboard.widgets) widgetMap.set(w.schema.id, w);
  for (const cp of industry.customPages ?? []) {
    for (const w of cp.widgets ?? []) widgetMap.set(w.schema.id, w);
  }
  for (const res of industry.resources) {
    for (const ch of res.listKpis?.charts ?? []) widgetMap.set(ch.schema.id, ch);
  }

  // Mutable in-memory state reset by `reset()`.
  let recordsByResource = new Map<string, DemoStoredRecord[]>();
  let nextSeqByResource = new Map<string, number>();
  let notifications: PanelNotificationItem[] = [];
  let customForms = new Map<string, Record<string, FieldValue>>();
  let tablePrefs = new Map<string, TablePreferencePayload>();
  let savedViews = new Map<string, SavedViewItem[]>();
  let stagedUploads = new Map<string, FileItem>();
  let nextUploadSeq = 1;
  let nextSavedViewSeq = 100;
  let signedIn = true;
  let activeMe = structuredClone(industry.me);
  let pendingTwoFactor = false;
  let twoFactorPendingSetup = false;
  let twoFactorEnabled = false;
  let recoveryCodes: string[] = [...SAMPLE_RECOVERY_CODES];
  let otherSessionsRevoked = false;
  let contextValue: string | null = industry.contextPicker?.initialValue ?? null;
  let xsrfToken = "tinoleaf-demo-xsrf-1";
  let requestCounter = 0;

  const db: DemoDatabaseView = {
    get anchorDate() {
      return anchorDate;
    },
    get contextValue() {
      return contextValue;
    },
    records(resourceSlug, opts) {
      const all = recordsByResource.get(resourceSlug) ?? [];
      const scoped =
        !opts?.ignoreContext && contextValue !== null && industry.contextPicker?.filterRecord
          ? all.filter((rec) => industry.contextPicker!.filterRecord!(resourceSlug, rec, contextValue!))
          : all;
      if (opts?.onlyTrashed) return scoped.filter((r) => Boolean(r._trashed));
      if (opts?.includeTrashed) return scoped;
      return scoped.filter((r) => !r._trashed);
    },
    find(resourceSlug, key, opts) {
      if (!key || key.includes("/")) return undefined;
      return db.records(resourceSlug, { includeTrashed: opts?.includeTrashed }).find((r) => r._key === key);
    },
    relatedTitle(targetSlug, rawKey, titleField) {
      if (rawKey === null || rawKey === undefined || rawKey === "") return null;
      const targetRes = resourceMap.get(targetSlug);
      if (!targetRes) return null;
      const targetRec = db.find(targetSlug, String(rawKey));
      if (!targetRec) return null;
      const field = titleField ?? targetRes.titleField;
      const val = targetRec[field];
      return val === null || val === undefined ? targetRec._key : String(val);
    },
  };

  function seedState(): void {
    const seeded = industry.seed({ anchorDate });
    recordsByResource = new Map();
    nextSeqByResource = new Map();

    for (const res of industry.resources) {
      const initial = structuredClone(seeded.records[res.slug] ?? []);
      recordsByResource.set(res.slug, initial);
      let maxNum = initial.length;
      for (const item of initial) {
        const parsed = Number(item._key);
        if (Number.isFinite(parsed) && parsed > maxNum) maxNum = Math.trunc(parsed);
      }
      nextSeqByResource.set(res.slug, maxNum + 1);
    }

    notifications = structuredClone(seeded.notifications ?? []);
    customForms = new Map(Object.entries(structuredClone(seeded.customForms ?? {})));
    tablePrefs = new Map();
    savedViews = new Map();
    for (const [slug, views] of Object.entries(structuredClone(seeded.savedViews ?? {}))) {
      savedViews.set(slug, views);
    }
    stagedUploads = new Map();
    nextUploadSeq = 1;
    nextSavedViewSeq = 100;
    signedIn = true;
    activeMe = structuredClone(industry.me);
    pendingTwoFactor = false;
    twoFactorPendingSetup = false;
    twoFactorEnabled = false;
    recoveryCodes = [...SAMPLE_RECOVERY_CODES];
    otherSessionsRevoked = false;
    contextValue = industry.contextPicker?.initialValue ?? null;
    xsrfToken = "tinoleaf-demo-xsrf-1";
  }

  seedState();

  function allocateKey(resourceSlug: string): string {
    const current = nextSeqByResource.get(resourceSlug) ?? 1;
    nextSeqByResource.set(resourceSlug, current + 1);
    return String(current);
  }

  function insertRecord(resourceSlug: string, data: Record<string, FieldValue>): DemoStoredRecord {
    const list = recordsByResource.get(resourceSlug) ?? [];
    const created: DemoStoredRecord = {
      _key: allocateKey(resourceSlug),
      _order: list.length + 1,
      ...structuredClone(data),
    };
    list.unshift(created);
    recordsByResource.set(resourceSlug, list);
    return created;
  }

  function patchRecord(resourceSlug: string, key: string, patch: Record<string, FieldValue>): DemoStoredRecord | undefined {
    const list = recordsByResource.get(resourceSlug) ?? [];
    const existing = list.find((r) => r._key === key);
    if (!existing) return undefined;
    for (const [k, v] of Object.entries(patch)) {
      existing[k] = structuredClone(v);
    }
    return existing;
  }

  function computeLatency(): number {
    requestCounter += 1;
    if (typeof latencyOption === "number") return Math.max(0, latencyOption);
    const [lo, hi] = latencyOption;
    const span = Math.max(0, hi - lo);
    return lo + (span > 0 ? (requestCounter * 37) % (span + 1) : 0);
  }

  function buildNavigation(): NavGroup[] {
    const groups: NavGroup[] = [];
    for (const group of industry.navigation) {
      const items: NavItem[] = [];
      for (const item of group.items) {
        const badge = item.badge?.(db);
        items.push({
          label: item.label,
          page: item.page,
          ...(item.icon ? { icon: item.icon } : {}),
          ...(typeof badge === "number" && badge > 0 ? { badge } : {}),
        });
      }
      if (items.length > 0) {
        groups.push({
          ...(group.label ? { label: group.label } : {}),
          items: [items[0]!, ...items.slice(1)],
        });
      }
    }
    return groups;
  }

  function resolveClusterForPage(pageSlug: string): ClusterNav | undefined {
    for (const cluster of industry.clusters ?? []) {
      const inCluster =
        cluster.slug === pageSlug ||
        cluster.sections.some((sec) => sec.pages.includes(pageSlug));
      if (!inCluster) continue;
      const sections: ClusterSection[] = [];
      for (const sec of cluster.sections) {
        const navItems: NavItem[] = [];
        for (const slug of sec.pages) {
          const res = resourceMap.get(slug);
          const cp = customPageMap.get(slug);
          if (res) {
            navItems.push({
              page: res.slug,
              label: res.label,
              ...(res.icon ? { icon: res.icon } : {}),
            });
          } else if (cp) {
            navItems.push({
              page: cp.slug,
              label: cp.title,
              ...(cp.icon ? { icon: cp.icon } : {}),
            });
          }
        }
        if (navItems.length > 0) {
          sections.push({
            ...(sec.label ? { label: sec.label } : {}),
            items: [navItems[0]!, ...navItems.slice(1)],
          });
        }
      }
      if (sections.length > 0) {
        return {
          slug: cluster.slug,
          label: cluster.label,
          ...(cluster.icon ? { icon: cluster.icon } : {}),
          sections: [sections[0]!, ...sections.slice(1)],
        };
      }
    }
    return undefined;
  }

  function commonPageExtras(): Pick<Page, "global_search" | "notifications"> {
    const hasSearchable = industry.resources.some(
      (r) => r.globalSearch !== false && r.table.columns.some((c) => c.searchable),
    );
    const unreadCount = notifications.filter((n) => !n.read).length;
    const hasNotifications = Boolean(industry.notifications) || notifications.length > 0;
    return {
      ...(hasSearchable ? { global_search: { placeholder: `Tìm nhanh trong ${industry.name}...` } } : {}),
      ...(hasNotifications
        ? {
            notifications: {
              unread_count: unreadCount,
              ...(industry.notifications?.pollSeconds ? { poll_seconds: industry.notifications.pollSeconds } : {}),
            },
          }
        : {}),
    };
  }

  function resolveRecordTitle(resource: DemoResourceSpec, record: DemoStoredRecord): string {
    if (resource.recordTitle) {
      const custom = resource.recordTitle(record, db).trim();
      if (custom.length > 0) return custom;
    }
    const raw = record[resource.titleField];
    const primary =
      typeof raw === "string" && raw.trim().length > 0
        ? raw.trim()
        : typeof raw === "number"
          ? String(raw)
          : `${resource.label} #${record._key}`;
    if (resource.subtitleField && resource.subtitleField !== resource.titleField && resource.titleField === "code") {
      const subVal = resolveRecordCellValue(record, resource.subtitleField, resource, db, { masked: false });
      const subText = subVal === null || subVal === undefined ? "" : String(subVal).trim();
      if (subText.length > 0 && !primary.includes(subText)) {
        return `${primary} · ${subText}`;
      }
    }
    return primary;
  }

  function resolveHeaderActions(
    resource: DemoResourceSpec,
    record: DemoStoredRecord,
    sourceActions?: readonly CustomAction[],
  ): CustomAction[] {
    if (record._trashed) return [];
    const override = resource.canRecord?.(record, db);
    const out: CustomAction[] = [];
    for (const act of sourceActions ?? resource.headerActions ?? []) {
      const permitted = override?.actions?.[act.name] ?? true;
      if (!permitted) continue;
      if (act.link) {
        const dynUrl = resource.rowActionUrls?.(record, basePath)?.[act.name] ?? act.url;
        if (!isSafeLinkUrl(dynUrl)) continue;
        out.push({ ...structuredClone(act), url: dynUrl });
      } else {
        out.push(structuredClone(act));
      }
    }
    return out;
  }

  function filterInfolistForRecord(infolist: Infolist, resource: DemoResourceSpec, record: DemoStoredRecord): Infolist {
    const cloned = structuredClone(infolist);
    if (!resource.infolistEntryVisible) return cloned;
    const nextSections = cloned.sections
      .map((sec) => {
        const visibleEntries = sec.entries.filter((e) => resource.infolistEntryVisible!(e.name, record, db));
        if (visibleEntries.length === 0) return null;
        return {
          ...sec,
          entries: [visibleEntries[0]!, ...visibleEntries.slice(1)] as typeof sec.entries,
        };
      })
      .filter((s): s is NonNullable<typeof s> => s !== null);
    if (nextSections.length === 0) return cloned;
    return {
      ...cloned,
      sections: [nextSections[0]!, ...nextSections.slice(1)],
    };
  }

  function buildListKpisSpec(resource: DemoResourceSpec, table: Table): ListKpisSpec | undefined {
    if (!resource.listKpis) return undefined;
    const spec = structuredClone(resource.listKpis.spec);
    const validTabs = new Set((table.tabs ?? []).filter((t) => !t.is_all).map((t) => t.slug));
    spec.items = spec.items.map((item) => {
      if (item.filter_tab && !validTabs.has(item.filter_tab)) {
        const copy = { ...item };
        delete copy.filter_tab;
        return copy;
      }
      return item;
    }) as typeof spec.items;
    if (!spec.charts && resource.listKpis.charts && resource.listKpis.charts.length > 0) {
      const chartSchemas = resource.listKpis.charts.map((c): ChartWidget => structuredClone(c.schema));
      spec.charts = chartSchemas.length === 1 ? [chartSchemas[0]!] : [chartSchemas[0]!, chartSchemas[1]!];
    }
    return spec;
  }

  function buildPageRelations(resource: DemoResourceSpec, forKind: "view" | "edit"): [RelationManager, ...RelationManager[]] | undefined {
    const list: RelationManager[] = [];
    for (const rel of resource.relations ?? []) {
      if (forKind === "edit" && rel.hiddenOnEdit) continue;
      const cloned = structuredClone(rel.schema);
      cloned.table = stripEmbeddedTableProps(cloned.table);
      if (forKind === "view") {
        cloned.can = { create: false, attach: false, detach: false };
      }
      list.push(cloned);
    }
    return list.length > 0 ? [list[0]!, ...list.slice(1)] : undefined;
  }

  function buildConflictError(
    resource: DemoResourceSpec,
    record: DemoStoredRecord,
    submitted?: Record<string, unknown>,
  ): RecordConflictError {
    const currentVersion = computeRecordVersion(industry.id, resource.slug, record);
    const formFields = collectFormFields(resource.form);
    const { visible } = computeFieldVisibilityAndLock(formFields, record);
    const currentData: Record<string, FieldValue> = {};
    const currentLabels: Record<string, string> = {};
    const currentMultiLabels: Record<string, Record<string, string>> = {};
    const changedFields: string[] = [];

    for (const field of formFields) {
      if (!visible.has(field.name)) continue;
      const val = record[field.name] ?? null;
      currentData[field.name] = structuredClone(val);

      const rel = resource.belongsTo?.[field.name];
      if (rel && typeof val === "string" && val) {
        const title = db.relatedTitle(rel.resource, val, rel.titleField);
        if (title) currentLabels[field.name] = title;
      }
      const manyRel = resource.belongsToMany?.[field.name];
      if (manyRel && Array.isArray(val)) {
        const labels: Record<string, string> = {};
        for (const id of val) {
          if (typeof id === "string") {
            const title = db.relatedTitle(manyRel.resource, id, manyRel.titleField);
            if (title) labels[id] = title;
          }
        }
        if (Object.keys(labels).length > 0) currentMultiLabels[field.name] = labels;
      }
      if (submitted && Object.prototype.hasOwnProperty.call(submitted, field.name)) {
        if (JSON.stringify(submitted[field.name]) !== JSON.stringify(val)) {
          changedFields.push(field.name);
        }
      }
    }

    return {
      message: "Record was modified by another session.",
      current_version: currentVersion,
      current_data: currentData,
      ...(Object.keys(currentLabels).length > 0 ? { current_labels: currentLabels } : {}),
      ...(Object.keys(currentMultiLabels).length > 0 ? { current_multi_labels: currentMultiLabels } : {}),
      ...(changedFields.length > 0 ? { changed_fields: changedFields } : {}),
    };
  }

  function handleSchemaRequest(pageId: string): Response {
    const navigation = buildNavigation();
    const extras = commonPageExtras();

    if (pageId === "") {
      const widgets = industry.dashboard.widgets.map((w) => structuredClone(w.schema));
      const page: Page = {
        schema: 1,
        panel: panelInfo,
        navigation,
        page: {
          kind: "dashboard",
          title: industry.dashboard.title ?? "Tổng quan",
          can: { create: false, update: false, delete: false },
        },
        ...(widgets.length > 0 ? { widgets } : {}),
        ...(industry.dashboard.period ? { period: structuredClone(industry.dashboard.period) } : {}),
        ...extras,
      };
      return jsonResponse(200, page);
    }

    if (pageId === "profile" && industry.hasProfile !== false) {
      const page: Page = {
        schema: 1,
        panel: panelInfo,
        navigation,
        page: {
          kind: "profile",
          title: "Hồ sơ và bảo mật",
          can: { create: false, update: true, delete: false },
        },
        profile: {
          change_password: true,
          password_min_length: 12,
          two_factor: true,
          two_factor_enabled: twoFactorEnabled,
          ...(twoFactorEnabled ? { recovery_codes_left: recoveryCodes.length } : {}),
          sessions: true,
        },
        ...extras,
      };
      return jsonResponse(200, page);
    }

    if (clusterMap.has(pageId)) {
      const clusterNav = resolveClusterForPage(pageId);
      if (!clusterNav) return errorResponse(404, "Not found.");
      const page: Page = {
        schema: 1,
        panel: panelInfo,
        navigation,
        page: {
          kind: "cluster",
          title: clusterNav.label,
          can: { create: false, update: false, delete: false },
        },
        cluster: clusterNav,
        ...extras,
      };
      return jsonResponse(200, page);
    }

    const customPage = customPageMap.get(pageId);
    if (customPage) {
      const clusterNav = resolveClusterForPage(customPage.slug);
      const blocks = structuredClone(customPage.blocks).map((block) =>
        block.type === "table" ? { ...block, table: stripEmbeddedTableProps(block.table) } : block,
      );
      const page: Page = {
        schema: 1,
        panel: panelInfo,
        navigation,
        page: {
          kind: "custom",
          title: customPage.title,
          can: { create: false, update: false, delete: false },
        },
        ...(customPage.description ? { description: customPage.description } : {}),
        ...(customPage.actions && customPage.actions.length > 0 ? { actions: structuredClone([...customPage.actions]) } : {}),
        blocks,
        ...(clusterNav ? { cluster: clusterNav } : {}),
        ...extras,
      };
      return jsonResponse(200, page);
    }

    const segments = pageId.split("/");
    const resSlug = segments[0] ?? "";
    const resource = resourceMap.get(resSlug);
    if (!resource) return errorResponse(404, "Not found.");

    const clusterNav = resolveClusterForPage(resource.slug);
    const resourceMeta = {
      slug: resource.slug,
      label: resource.label,
      singular_label: resource.singularLabel,
    };

    // List page: `{resource}`
    if (segments.length === 1) {
      const table = structuredClone(resource.table);
      if (table.customizable && industry.tablePreferences !== false) {
        table.customizable = { ...table.customizable, persisted: true };
      }
      if (table.saved_views === undefined && table.tabs) {
        table.saved_views = { can_share: industry.savedViewsCanShare !== false };
      }
      const hasEditAction = Boolean(table.actions?.some((a) => a.type === "edit"));
      const hasDeleteAction = Boolean(
        table.actions?.some((a) => a.type === "delete") || table.bulk_actions?.some((a) => a.type === "bulk_delete"),
      );
      const quickViewInfolist = resource.quickViewInfolist ?? resource.infolist;
      const listKpisSpec = buildListKpisSpec(resource, table);
      const page: Page = {
        schema: 1,
        panel: panelInfo,
        navigation,
        page: {
          kind: "list",
          title: resource.label,
          resource: resourceMeta,
          can: {
            create: Boolean(resource.form && (resource.can?.create ?? true)),
            update: Boolean(hasEditAction && (resource.can?.update ?? true)),
            delete: Boolean(hasDeleteAction && (resource.can?.delete ?? true)),
          },
        },
        table,
        ...(table.quick_view && quickViewInfolist ? { infolist: structuredClone(quickViewInfolist) } : {}),
        ...(listKpisSpec ? { list_kpis: listKpisSpec } : {}),
        ...(clusterNav ? { cluster: clusterNav } : {}),
        ...extras,
      };
      return jsonResponse(200, page);
    }

    // Create page: `{resource}/create`
    if (segments.length === 2 && segments[1] === "create") {
      if (!resource.form) return errorResponse(404, "Not found.");
      if (resource.can?.create === false) return errorResponse(403, "Forbidden.");
      const form: Form = structuredClone(resource.form);
      if (resource.createAnother) form.create_another = true;
      const page: Page = {
        schema: 1,
        panel: panelInfo,
        navigation,
        page: {
          kind: "create",
          title: `Thêm ${resource.singularLabel}`,
          resource: resourceMeta,
          can: { create: true, update: false, delete: false },
        },
        form,
        ...(clusterNav ? { cluster: clusterNav } : {}),
        ...extras,
      };
      return jsonResponse(200, page);
    }

    // View page: `{resource}/{key}`
    if (segments.length === 2 && segments[1] !== "create") {
      const key = segments[1]!;
      if (!resource.infolist) return errorResponse(404, "Not found.");
      const record = db.find(resource.slug, key, { includeTrashed: Boolean(resource.table.soft_deletes) });
      if (!record) return errorResponse(404, "Not found.");
      const override = resource.canRecord?.(record, db);
      if ((override?.view ?? resource.can?.view) === false) return errorResponse(403, "Forbidden.");
      const isTrashed = Boolean(record._trashed);
      const actions = resolveHeaderActions(resource, record);
      const relations = buildPageRelations(resource, "view");
      const page: Page = {
        schema: 1,
        panel: panelInfo,
        navigation,
        page: {
          kind: "view",
          title: resolveRecordTitle(resource, record),
          resource: resourceMeta,
          record_key: record._key,
          can: {
            create: false,
            update: Boolean(!isTrashed && resource.form && (override?.update ?? resource.can?.update ?? true)),
            delete: Boolean(!isTrashed && (override?.delete ?? resource.can?.delete ?? true)),
          },
          ...(isTrashed ? { trashed: true } : {}),
        },
        infolist: filterInfolistForRecord(resource.infolist, resource, record),
        ...(actions.length > 0 ? { actions } : {}),
        ...(relations ? { relations } : {}),
        ...(clusterNav ? { cluster: clusterNav } : {}),
        ...extras,
      };
      return jsonResponse(200, page);
    }

    // Edit page: `{resource}/{key}/edit`
    if (segments.length === 3 && segments[2] === "edit") {
      const key = segments[1]!;
      if (!resource.form) return errorResponse(404, "Not found.");
      const record = db.find(resource.slug, key, { includeTrashed: Boolean(resource.table.soft_deletes) });
      if (!record) return errorResponse(404, "Not found.");
      const override = resource.canRecord?.(record, db);
      if (!record._trashed && (override?.update ?? resource.can?.update) === false) {
        return errorResponse(403, "Forbidden.");
      }
      const isTrashed = Boolean(record._trashed);
      const form = structuredClone(resource.form);
      delete form.create_another;
      const actions = resolveHeaderActions(resource, record);
      const relations = buildPageRelations(resource, "edit");
      const page: Page = {
        schema: 1,
        panel: panelInfo,
        navigation,
        page: {
          kind: "edit",
          title: resolveRecordTitle(resource, record),
          resource: resourceMeta,
          record_key: record._key,
          can: {
            create: false,
            update: !isTrashed,
            delete: Boolean(!isTrashed && (override?.delete ?? resource.can?.delete ?? true)),
          },
          ...(isTrashed ? { trashed: true } : {}),
        },
        form,
        ...(actions.length > 0 ? { actions } : {}),
        ...(relations ? { relations } : {}),
        ...(clusterNav ? { cluster: clusterNav } : {}),
        ...extras,
      };
      return jsonResponse(200, page);
    }

    return errorResponse(404, "Not found.");
  }

  function buildRecordResponse(resource: DemoResourceSpec, record: DemoStoredRecord): RecordData {
    const formFields = collectFormFields(resource.form);
    const data: Record<string, FieldValue> = {};
    const labels: Record<string, string> = {};
    const multiLabels: Record<string, Record<string, string>> = {};
    const files: Record<string, FileItem[]> = {};

    for (const field of formFields) {
      let val = record[field.name];
      if (val === undefined) {
        val =
          field.type === "repeater" ||
          field.type === "multi_select" ||
          field.type === "checkbox_list" ||
          field.type === "tags"
            ? []
            : field.type === "toggle"
              ? false
              : null;
      } else if (field.type === "json" && typeof val === "string" && val.trim().length > 0) {
        try {
          val = JSON.stringify(JSON.parse(val), null, 2);
        } catch {
          // keep stored string
        }
      }
      data[field.name] = structuredClone(val);

      if (field.type === "select" && (!field.options || field.options.length === 0) && typeof val === "string" && val) {
        const rel = resource.belongsTo?.[field.name];
        if (rel) {
          const title = db.relatedTitle(rel.resource, val, rel.titleField);
          if (title) labels[field.name] = title;
        } else if (field.options_from_server && resource.dependentOptions?.[field.name]) {
          const choices = resource.dependentOptions[field.name]!({ record: record._key, form: record, q: "" }, db);
          const found = choices.find((c) => c.value === val);
          if (found) labels[field.name] = found.label;
        }
      }

      if (field.type === "multi_select" && (!field.options || field.options.length === 0) && Array.isArray(val)) {
        const rel = resource.belongsToMany?.[field.name];
        if (rel) {
          const map: Record<string, string> = {};
          for (const id of val) {
            if (typeof id === "string") {
              const title = db.relatedTitle(rel.resource, id, rel.titleField);
              if (title) map[id] = title;
            }
          }
          if (Object.keys(map).length > 0) multiLabels[field.name] = map;
        }
      }

      if (field.type === "file_upload") {
        const tokens = Array.isArray(val)
          ? val.filter((v): v is string => typeof v === "string" && v.length > 0)
          : typeof val === "string" && val.length > 0
            ? [val]
            : [];
        if (tokens.length > 0) {
          files[field.name] = tokens.map((tok) => {
            const staged = stagedUploads.get(tok);
            if (staged) return structuredClone(staged);
            const isImg = Boolean(field.image) || /\.(png|jpe?g|webp|gif|svg)$/i.test(tok);
            return {
              value: tok,
              url: isImg
                ? (tok.startsWith("/demo/") ? tok : UPLOAD_PLACEHOLDER_IMAGE_URL)
                : UPLOAD_PLACEHOLDER_DOC_URL,
              name: tok.split("/").pop() ?? tok,
            };
          });
        }
      }
    }

    const isTrashed = Boolean(record._trashed);
    const override = resource.canRecord?.(record, db);
    const can = {
      update: !isTrashed && (override?.update ?? resource.can?.update ?? true),
      delete: !isTrashed && (override?.delete ?? resource.can?.delete ?? true),
      ...(resource.infolist ? { view: override?.view ?? resource.can?.view ?? true } : {}),
      ...(isTrashed && (override?.restore ?? resource.can?.restore ?? true) ? { restore: true } : {}),
      ...(isTrashed && (override?.force_delete ?? resource.can?.forceDelete ?? true) ? { force_delete: true } : {}),
      ...(isTrashed ? { trashed: true } : {}),
    };

    return {
      key: record._key,
      data,
      ...(Object.keys(labels).length > 0 ? { labels } : {}),
      ...(Object.keys(multiLabels).length > 0 ? { multi_labels: multiLabels } : {}),
      ...(Object.keys(files).length > 0 ? { files } : {}),
      can,
      ...(resource.conflictCheck ? { version: computeRecordVersion(industry.id, resource.slug, record) } : {}),
    };
  }

  function buildInfolistResponse(resource: DemoResourceSpec, record: DemoStoredRecord): Response {
    const baseInfolist = resource.infolist ?? resource.quickViewInfolist;
    if (!baseInfolist) return errorResponse(404, "Not found.");
    const override = resource.canRecord?.(record, db);
    if ((override?.view ?? resource.can?.view) === false) return errorResponse(403, "Forbidden.");

    const entries = [
      ...(resource.infolist?.sections.flatMap((s) => s.entries) ?? []),
      ...(resource.quickViewInfolist?.sections.flatMap((s) => s.entries) ?? []),
    ];
    const data: Record<string, Scalar> = {};
    const urls: Record<string, string> = {};
    const rawUrls = resource.rowUrls?.(record, basePath);

    for (const entry of entries) {
      if (Object.prototype.hasOwnProperty.call(data, entry.name)) continue;
      let val = resolveRecordCellValue(record, entry.name, resource, db, { masked: false });
      if (entry.type === "json" && typeof val === "string" && val.trim().length > 0) {
        try {
          val = JSON.stringify(JSON.parse(val), null, 2);
        } catch {
          // keep stored string
        }
      }
      data[entry.name] = val;
      if (entry.type === "text" && entry.link && isSafeLinkUrl(rawUrls?.[entry.name])) {
        urls[entry.name] = rawUrls![entry.name]!;
      }
    }

    const isTrashed = Boolean(record._trashed);
    const quickViewOn = Boolean(resource.table.quick_view);
    const actions = quickViewOn
      ? resolveHeaderActions(resource, record, resource.quickViewActions ?? resource.headerActions)
      : [];

    const body: InfolistRecord = {
      key: record._key,
      data,
      ...(Object.keys(urls).length > 0 ? { _urls: urls } : {}),
      can: {
        view: true,
        update: !isTrashed && Boolean(resource.form && (override?.update ?? resource.can?.update ?? true)),
        delete: !isTrashed && Boolean(override?.delete ?? resource.can?.delete ?? true),
        ...(isTrashed && (override?.restore ?? resource.can?.restore ?? true) ? { restore: true } : {}),
        ...(isTrashed && (override?.force_delete ?? resource.can?.forceDelete ?? true) ? { force_delete: true } : {}),
        ...(isTrashed ? { trashed: true } : {}),
      },
      ...(resource.conflictCheck ? { version: computeRecordVersion(industry.id, resource.slug, record) } : {}),
      ...(quickViewOn ? { title: resolveRecordTitle(resource, record) } : {}),
      ...(quickViewOn && actions.length > 0 ? { actions } : {}),
    };
    return jsonResponse(200, body);
  }

  function findActionSpec(resource: DemoResourceSpec, actionName: string): { action: CustomAction; scope: "row" | "bulk" | "header" } | undefined {
    for (const a of resource.headerActions ?? []) {
      if (a.name === actionName) return { action: a, scope: "row" };
    }
    for (const a of resource.table.actions ?? []) {
      if (a.type === "custom" && a.name === actionName) return { action: a, scope: "row" };
    }
    for (const a of resource.table.bulk_actions ?? []) {
      if (a.type === "custom" && a.name === actionName) return { action: a, scope: "bulk" };
    }
    for (const a of resource.table.header_actions ?? []) {
      if (a.name === actionName) return { action: a, scope: "header" };
    }
    return undefined;
  }

  function isReferencedByOtherRecords(targetSlug: string, targetKey: string): boolean {
    for (const other of industry.resources) {
      if (other.slug === targetSlug) continue;
      const fkFields: string[] = [];
      for (const [field, rel] of Object.entries(other.belongsTo ?? {})) {
        if (rel.resource === targetSlug) {
          fkFields.push(rel.foreignKey ?? (field.includes(".") ? field.split(".")[0]! : field));
        }
      }
      if (fkFields.length === 0) continue;
      const allOther = recordsByResource.get(other.slug) ?? [];
      if (allOther.some((rec) => fkFields.some((fk) => String(rec[fk] ?? "") === targetKey))) {
        return true;
      }
    }
    return false;
  }

  async function parseRequestBody(init?: RequestInit): Promise<unknown> {
    const raw = init?.body;
    if (raw === undefined || raw === null) return undefined;
    if (typeof FormData !== "undefined" && raw instanceof FormData) return raw;
    if (typeof raw === "string") {
      if (raw.length === 0) return undefined;
      try {
        return JSON.parse(raw);
      } catch {
        return Symbol.for("invalid-json");
      }
    }
    return raw;
  }

  function makeActionContext(
    target: { record?: DemoStoredRecord; records?: readonly DemoStoredRecord[] },
    data: Record<string, FieldValue>,
    reason?: string,
  ): DemoActionContext {
    return {
      db,
      record: target.record,
      records: target.records,
      data,
      reason,
      updateRecord: patchRecord,
      createRecord: insertRecord,
    };
  }

  async function dispatch(url: URL, method: string, init?: RequestInit): Promise<Response> {
    const pathname = url.pathname;

    // Context picker app-owned endpoint (`{basePath}/_context`)
    if (industry.contextPicker && pathname === `${basePath}/_context`) {
      if (method === "GET") {
        const choices: ContextChoices = {
          value: contextValue,
          ...(industry.contextPicker.allLabel ? { all_label: industry.contextPicker.allLabel } : {}),
          options: [...industry.contextPicker.options],
        };
        return jsonResponse(200, choices);
      }
      if (method === "PUT") {
        if (!signedIn) return errorResponse(401, "Unauthenticated.");
        const body = (await parseRequestBody(init)) as { value?: unknown } | undefined;
        const nextVal = body?.value;
        if (nextVal === null) {
          if (!industry.contextPicker.allLabel) return errorResponse(422, "Invalid context value.");
          contextValue = null;
          return jsonResponse(204);
        }
        if (typeof nextVal === "string" && industry.contextPicker.options.some((o) => o.value === nextVal)) {
          contextValue = nextVal;
          return jsonResponse(204);
        }
        return errorResponse(422, "Invalid context value.");
      }
      return errorResponse(404, "Not found.");
    }

    if (!pathname.startsWith(`${basePath}/`)) {
      return errorResponse(404, "Not found.");
    }

    const rest = pathname.slice(basePath.length + 1);
    const parts = rest.split("/").map((p) => {
      try {
        return decodeURIComponent(p);
      } catch {
        return p;
      }
    });

    // Guest auth endpoints
    if (rest === "_login" && method === "POST") {
      const body = (await parseRequestBody(init)) as { email?: unknown; password?: unknown } | undefined;
      const email = typeof body?.email === "string" ? body.email.trim() : "";
      const password = typeof body?.password === "string" ? body.password : "";
      // Never store or echo the password typed by the visitor.
      if (!email || !password) {
        return validationResponse({ email: ["Thông tin đăng nhập không chính xác."] });
      }
      const matchedDemo = (demoLogins ?? []).find((d) => d.email.toLowerCase() === email.toLowerCase());
      const validDemoLogin = matchedDemo ? password === matchedDemo.password : email.toLowerCase() === industry.me.email.toLowerCase();
      if (!validDemoLogin) {
        return validationResponse({ email: ["Thông tin đăng nhập không chính xác."] });
      }
      if (twoFactorEnabled) {
        pendingTwoFactor = true;
        return jsonResponse(200, { two_factor_required: true });
      }
      activeMe = matchedDemo
        ? {
            id: industry.me.id,
            name: matchedDemo.label.replace(/\s*\(.*\)$/, ""),
            email: matchedDemo.email,
            ...(industry.me.roles ? { roles: industry.me.roles } : {}),
          }
        : structuredClone(industry.me);
      signedIn = true;
      xsrfToken = `tinoleaf-demo-xsrf-${++requestCounter}`;
      return jsonResponse(204);
    }

    if (rest === "_login/2fa" && method === "POST") {
      if (!pendingTwoFactor) {
        return validationResponse({ code: ["Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại."] });
      }
      const body = (await parseRequestBody(init)) as { code?: unknown } | undefined;
      const code = typeof body?.code === "string" ? body.code.trim().toUpperCase() : "";
      if (!code) {
        return validationResponse({ code: ["Vui lòng nhập mã xác thực."] });
      }
      const recIdx = recoveryCodes.findIndex((c) => c.replace(/-/g, "") === code.replace(/[\s-]/g, ""));
      if (code !== "123456" && recIdx < 0) {
        return validationResponse({ code: ["Mã xác thực không đúng hoặc đã được sử dụng."] });
      }
      if (recIdx >= 0) recoveryCodes.splice(recIdx, 1);
      pendingTwoFactor = false;
      signedIn = true;
      xsrfToken = `tinoleaf-demo-xsrf-${++requestCounter}`;
      return jsonResponse(204);
    }

    if (rest === "_logout" && method === "POST") {
      signedIn = false;
      pendingTwoFactor = false;
      xsrfToken = `tinoleaf-demo-xsrf-${++requestCounter}`;
      return jsonResponse(204);
    }

    if (rest === "_forgot-password" && method === "POST") {
      if (industry.passwordReset === false) return errorResponse(404, "Not found.");
      const body = (await parseRequestBody(init)) as { email?: unknown } | undefined;
      const email = typeof body?.email === "string" ? body.email.trim() : "";
      if (!email) return validationResponse({ email: ["Nhập email."] });
      if (email.length > 254 || !/^[^\s@]+@[^\s@]+$/.test(email)) {
        return validationResponse({ email: ["Email không đúng định dạng."] });
      }
      const res: ActionResult = {
        notification: {
          status: "success",
          title: "Nếu email có tài khoản, liên kết đặt lại mật khẩu đã được gửi.",
        },
      };
      return jsonResponse(200, res);
    }

    if (rest === "_reset-password" && method === "POST") {
      if (industry.passwordReset === false) return errorResponse(404, "Not found.");
      const body = (await parseRequestBody(init)) as {
        email?: unknown;
        token?: unknown;
        password?: unknown;
        password_confirmation?: unknown;
      } | undefined;
      const pwd = typeof body?.password === "string" ? body.password : "";
      const confirm = typeof body?.password_confirmation === "string" ? body.password_confirmation : "";
      // Validate shape only; never retain user-entered passwords anywhere.
      if (!pwd) return validationResponse({ password: ["Nhập mật khẩu mới."] });
      if ([...pwd].length < 12) return validationResponse({ password: ["Mật khẩu mới cần ít nhất 12 ký tự."] });
      if (pwd !== confirm) return validationResponse({ password_confirmation: ["Mật khẩu nhập lại không khớp."] });
      return validationResponse({ token: ["Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn."] });
    }

    // All remaining endpoints require panel authentication.
    if (!signedIn) {
      return errorResponse(401, "Unauthenticated.");
    }

    const [endpoint, second, third, fourth, fifth, sixth] = parts;

    if (endpoint === "_me" && method === "GET" && parts.length === 1) {
      return jsonResponse(200, activeMe);
    }

    if (endpoint === "_schema" && method === "GET" && parts.length === 1) {
      return handleSchemaRequest(url.searchParams.get("page") ?? "");
    }

    // Profile endpoints (never store typed passwords!)
    if (endpoint === "_profile") {
      if (industry.hasProfile === false) return errorResponse(404, "Not found.");
      const subPath = parts.slice(1).join("/");
      if (subPath === "sessions" && method === "GET") {
        const sessions: SessionsResponse = {
          sessions: otherSessionsRevoked
            ? [
                {
                  id: "9f8e7d6c5b4a3210fedcba9876543210",
                  device: "Trình duyệt hiện tại (Bản dùng thử)",
                  ip: "127.0.0.1",
                  last_active_at: workHoursIso(anchorDate, 0, 10, 15),
                  current: true,
                },
              ]
            : [
                {
                  id: "9f8e7d6c5b4a3210fedcba9876543210",
                  device: "Trình duyệt hiện tại (Bản dùng thử)",
                  ip: "127.0.0.1",
                  last_active_at: workHoursIso(anchorDate, 0, 10, 15),
                  current: true,
                },
                {
                  id: "1a2b3c4d5e6f708192a3b4c5d6e7f809",
                  device: "Safari trên iPadOS",
                  ip: "192.0.2.24",
                  last_active_at: workHoursIso(anchorDate, -1, 16, 40),
                  current: false,
                },
              ],
        };
        return jsonResponse(200, sessions);
      }

      const body = (await parseRequestBody(init)) as Record<string, unknown> | undefined;
      if (subPath === "2fa/confirm" && method === "POST") {
        if (!twoFactorPendingSetup) {
          return validationResponse({ code: ["Chưa khởi tạo thiết lập xác thực hai bước."] });
        }
        if (String(body?.code ?? "").trim() !== "123456") {
          return validationResponse({ code: ["Mã xác thực không đúng. Nhập mã mẫu 123456 trong bản dùng thử."] });
        }
        twoFactorPendingSetup = false;
        twoFactorEnabled = true;
        recoveryCodes = [...SAMPLE_RECOVERY_CODES];
        const res: RecoveryCodesResponse = { recovery_codes: [...SAMPLE_RECOVERY_CODES] };
        return jsonResponse(200, res);
      }

      const currentPwd = typeof body?.current_password === "string" ? body.current_password : "";
      if (!currentPwd) {
        return validationResponse({ current_password: ["Vui lòng nhập mật khẩu hiện tại."] });
      }

      if (subPath === "password" && method === "POST") {
        const nextPwd = typeof body?.password === "string" ? body.password : "";
        const nextConfirm = typeof body?.password_confirmation === "string" ? body.password_confirmation : "";
        if ([...nextPwd].length < 12) {
          return validationResponse({ password: ["Mật khẩu mới cần ít nhất 12 ký tự."] });
        }
        if (nextPwd !== nextConfirm) {
          return validationResponse({ password_confirmation: ["Mật khẩu nhập lại không khớp."] });
        }
        // Intentionally discard typed password immediately.
        return jsonResponse(204);
      }
      if (subPath === "2fa/setup" && method === "POST") {
        if (twoFactorEnabled) return validationResponse({ code: ["Xác thực hai bước đang bật."] });
        twoFactorPendingSetup = true;
        const setup: TwoFactorSetupResponse = {
          qr_svg_data_url: SAMPLE_QR_SVG_DATA_URL,
          secret: "JBSW Y3DP EHPK 3PXP",
        };
        return jsonResponse(200, setup);
      }
      if (subPath === "2fa/recovery-codes" && method === "POST") {
        if (!twoFactorEnabled) return validationResponse({ code: ["Xác thực hai bước chưa được bật."] });
        recoveryCodes = [...SAMPLE_RECOVERY_CODES];
        return jsonResponse(200, { recovery_codes: [...SAMPLE_RECOVERY_CODES] });
      }
      if (subPath === "2fa" && method === "DELETE") {
        twoFactorEnabled = false;
        twoFactorPendingSetup = false;
        return jsonResponse(204);
      }
      if (subPath === "sessions/revoke-others" && method === "POST") {
        otherSessionsRevoked = true;
        return jsonResponse(204);
      }
      return errorResponse(404, "Not found.");
    }

    // Global search (`GET _search?q=`)
    if (endpoint === "_search" && method === "GET" && parts.length === 1) {
      const rawQ = (url.searchParams.get("q") ?? "").trim();
      if ([...rawQ].length > 100) {
        return validationResponse({ q: ["Từ khoá tìm kiếm tối đa 100 ký tự."] });
      }
      if (!rawQ) return jsonResponse(200, { hits: [] });
      const needle = foldVi(rawQ);
      const hits: GlobalSearchHit[] = [];

      for (const res of industry.resources) {
        if (res.globalSearch === false) continue;
        const searchableCols = res.table.columns.filter((c) => c.searchable);
        if (searchableCols.length === 0) continue;
        let perRes = 0;
        for (const rec of db.records(res.slug)) {
          const matched = searchableCols.some((col) => {
            const val = resolveRecordCellValue(rec, col.name, res, db, { masked: false });
            return val !== null && foldVi(val).includes(needle);
          });
          if (!matched) continue;
          const title = resolveRecordTitle(res, rec);
          const subRaw = res.subtitleField ? resolveRecordCellValue(rec, res.subtitleField, res, db, { masked: false }) : null;
          const href = res.infolist
            ? `${basePath}/${res.slug}/${encodeURIComponent(rec._key)}`
            : res.form
              ? `${basePath}/${res.slug}/${encodeURIComponent(rec._key)}/edit`
              : `${basePath}/${res.slug}?q=${encodeURIComponent(title)}`;
          hits.push({
            resource: res.slug,
            resource_label: res.label,
            ...(res.icon ? { icon: res.icon } : {}),
            key: rec._key,
            title,
            ...(subRaw !== null && String(subRaw).trim() !== "" ? { subtitle: String(subRaw) } : {}),
            href,
          });
          perRes += 1;
          if (perRes >= 5 || hits.length >= 20) break;
        }
        if (hits.length >= 20) break;
      }
      return jsonResponse(200, { hits });
    }

    // Notifications (`_notifications`, `_notifications/{id}/read`, `_notifications/read-all`)
    if (endpoint === "_notifications") {
      if (!industry.notifications && notifications.length === 0) return errorResponse(404, "Not found.");
      if (parts.length === 1 && method === "GET") {
        const unreadParam = url.searchParams.get("unread_only");
        if (unreadParam !== null && unreadParam !== "true" && unreadParam !== "false") {
          return validationResponse({ unread_only: ["Tham số unread_only phải là true hoặc false."] });
        }
        const unreadOnly = unreadParam === "true";
        const items = (unreadOnly ? notifications.filter((n) => !n.read) : notifications).slice(0, 50);
        const body: NotificationsListResponse = {
          unread_count: notifications.filter((n) => !n.read).length,
          items: structuredClone(items),
        };
        return jsonResponse(200, body);
      }
      if (parts.length === 2 && second === "read-all" && method === "POST") {
        notifications = notifications.map((n) => ({ ...n, read: true }));
        return jsonResponse(200, { unread_count: 0 });
      }
      if (parts.length === 3 && third === "read" && method === "POST" && second) {
        const item = notifications.find((n) => n.id === second);
        if (!item) return errorResponse(404, "Not found.");
        item.read = true;
        return jsonResponse(200, { unread_count: notifications.filter((n) => !n.read).length });
      }
      return errorResponse(404, "Not found.");
    }

    // Dashboard & custom-page widgets (`GET _widgets/{id}`)
    if (endpoint === "_widgets" && method === "GET" && parts.length === 2 && second) {
      let widgetSpec = widgetMap.get(second);
      if (!widgetSpec) {
        for (const res of industry.resources) {
          const chart = res.listKpis?.spec.charts?.find((c) => c.id === second);
          if (chart) {
            widgetSpec = widgetMap.get(chart.id);
            break;
          }
        }
      }
      if (!widgetSpec) return errorResponse(404, "Not found.");

      const periodRes = resolveWidgetPeriod(industry.dashboard.period, url.searchParams, anchorDate);
      if (!periodRes.ok) return validationResponse(periodRes.errors);

      const baseCtx = {
        db,
        period: periodRes.period,
        previousPeriod: periodRes.previousPeriod,
        compare: periodRes.compare,
        anchorDate,
      };

      if (widgetSpec.type === "stats") {
        return jsonResponse(200, widgetSpec.compute(baseCtx));
      }
      if (widgetSpec.type === "chart") {
        const rawRange = url.searchParams.get("range") ?? undefined;
        if (rawRange !== undefined && rawRange !== "") {
          const declaredRanges = widgetSpec.schema.ranges ?? [];
          if (declaredRanges.length === 0 || !declaredRanges.some((r) => r.key === rawRange)) {
            return validationResponse({ range: ["Khoảng thời gian biểu đồ không hợp lệ."] });
          }
        }
        const effectiveRange = rawRange || widgetSpec.schema.default_range;
        return jsonResponse(200, widgetSpec.compute({ ...baseCtx, range: effectiveRange }));
      }
      // TableWidget
      if (widgetSpec.compute) {
        return jsonResponse(200, { data: widgetSpec.compute(baseCtx) });
      }
      const targetRes = resourceMap.get(widgetSpec.schema.resource);
      let recs = [...db.records(widgetSpec.schema.resource)];
      if (widgetSpec.filter) recs = recs.filter((r) => widgetSpec.filter!(r, db));
      if (widgetSpec.sort) {
        const { column, direction } = widgetSpec.sort;
        const mul = direction === "desc" ? -1 : 1;
        recs.sort((a, b) => {
          const av = targetRes
            ? resolveRecordCellValue(a, column, targetRes, db, { masked: false })
            : (a[column] as Scalar);
          const bv = targetRes
            ? resolveRecordCellValue(b, column, targetRes, db, { masked: false })
            : (b[column] as Scalar);
          if (av === bv) return 0;
          if (av === null || av === undefined) return 1;
          if (bv === null || bv === undefined) return -1;
          if (typeof av === "number" && typeof bv === "number") return (av - bv) * mul;
          return String(av).localeCompare(String(bv), "vi") * mul;
        });
      }
      const limit = widgetSpec.limit ?? 6;
      const projected = recs.slice(0, limit).map((record) =>
        projectRow({
          panelId: industry.id,
          basePath,
          record,
          columns: widgetSpec.schema.columns,
          resource: targetRes,
          db,
        }),
      );
      return jsonResponse(200, { data: projected });
    }

    // List KPIs (`GET _list-kpis/{resource}`, schema 1.20)
    if (endpoint === "_list-kpis" && method === "GET" && parts.length === 2 && second) {
      const resource = resourceMap.get(second);
      if (!resource || !resource.listKpis) return errorResponse(404, "Not found.");
      const declaredIds = resource.listKpis.spec.items.map((item) => item.id);
      if (declaredIds.length === 0) return errorResponse(404, "Not found.");
      let computed: ListKpiItemData[];
      try {
        const rawItems = resource.listKpis.compute(db);
        const byId = new Map(rawItems.map((it) => [it.id, it]));
        computed = declaredIds.map((id) => {
          const found = byId.get(id);
          if (!found) return { id, error: true };
          if ("value" in found && typeof found.value === "number" && !Number.isFinite(found.value)) {
            return { id, error: true };
          }
          return structuredClone(found);
        });
      } catch {
        computed = declaredIds.map((id) => ({ id, error: true }));
      }
      const body: ListKpisData = {
        items: [computed[0]!, ...computed.slice(1)] as ListKpisData["items"],
      };
      return jsonResponse(200, body);
    }

    // Tab badge counts (`GET _tab-counts/{resource}`)
    if (endpoint === "_tab-counts" && method === "GET" && parts.length === 2 && second) {
      const resource = resourceMap.get(second);
      if (!resource || !resource.table.tabs?.some((t) => t.badge)) {
        return errorResponse(404, "Not found.");
      }
      const liveRecords = db.records(resource.slug);
      const counts: Record<string, number> = {};
      for (const tab of resource.table.tabs) {
        if (!tab.badge) continue;
        if (tab.is_all) {
          counts[tab.slug] = liveRecords.length;
        } else {
          const pred = resource.tabFilter?.[tab.slug];
          counts[tab.slug] = pred ? liveRecords.filter((r) => pred(r, db)).length : liveRecords.length;
        }
      }
      return jsonResponse(200, { counts });
    }

    // Saved views (`_views/{resource}`, `_views/{resource}/{id}`)
    if (endpoint === "_views" && second) {
      const resource = resourceMap.get(second);
      if (!resource || (!resource.table.saved_views && !resource.table.tabs)) {
        return errorResponse(404, "Not found.");
      }
      const list = savedViews.get(resource.slug) ?? [];
      if (parts.length === 2 && method === "GET") {
        return jsonResponse(200, { items: structuredClone(list) });
      }
      if (parts.length === 2 && method === "POST") {
        const body = (await parseRequestBody(init)) as {
          name?: unknown;
          is_shared?: unknown;
          state?: unknown;
        } | undefined;
        const isShared = Boolean(body?.is_shared);
        if (isShared && industry.savedViewsCanShare === false) {
          return errorResponse(403, "Forbidden.");
        }
        const name = typeof body?.name === "string" ? body.name.trim() : "";
        if ([...name].length < 1 || [...name].length > 60) {
          return validationResponse({ name: ["Tên lối tắt cần từ 1 đến 60 ký tự."] });
        }
        const state = (body?.state && typeof body.state === "object" && !Array.isArray(body.state)
          ? body.state
          : {}) as SavedViewState;
        const created: SavedViewItem = {
          id: String(++nextSavedViewSeq),
          name,
          is_shared: isShared,
          can_manage: true,
          state: structuredClone(state),
        };
        list.push(created);
        savedViews.set(resource.slug, list);
        return jsonResponse(201, structuredClone(created));
      }
      if (parts.length === 3 && third) {
        const idx = list.findIndex((v) => v.id === third);
        if (idx < 0) return errorResponse(404, "Not found.");
        const currentView = list[idx]!;
        if (method === "DELETE") {
          if (currentView.is_shared && industry.savedViewsCanShare === false) return errorResponse(403, "Forbidden.");
          list.splice(idx, 1);
          return jsonResponse(204);
        }
        if (method === "PATCH") {
          const body = (await parseRequestBody(init)) as {
            name?: unknown;
            is_shared?: unknown;
            state?: unknown;
          } | undefined;
          const nextShared = body?.is_shared !== undefined ? Boolean(body.is_shared) : currentView.is_shared;
          if ((currentView.is_shared || nextShared) && industry.savedViewsCanShare === false) {
            return errorResponse(403, "Forbidden.");
          }
          if (body?.name !== undefined) {
            const name = typeof body.name === "string" ? body.name.trim() : "";
            if ([...name].length < 1 || [...name].length > 60) {
              return validationResponse({ name: ["Tên lối tắt cần từ 1 đến 60 ký tự."] });
            }
            currentView.name = name;
          }
          currentView.is_shared = nextShared;
          if (body?.state && typeof body.state === "object" && !Array.isArray(body.state)) {
            currentView.state = structuredClone(body.state as SavedViewState);
          }
          return jsonResponse(200, structuredClone(currentView));
        }
      }
      return errorResponse(404, "Not found.");
    }

    // Table preferences (`_table-preferences/{table_key}`)
    if (endpoint === "_table-preferences" && parts.length === 2 && second) {
      if (industry.tablePreferences === false) return errorResponse(404, "Not found.");
      let targetTable: Table | undefined;
      if (second.startsWith("page--")) {
        const [, cpSlug, blockId] = second.split("--");
        const cp = cpSlug ? customPageMap.get(cpSlug) : undefined;
        const block = cp?.blocks.find((b) => b.type === "table" && b.id === blockId);
        if (block && block.type === "table" && block.table.customizable) targetTable = block.table;
      } else {
        const res = resourceMap.get(second);
        if (res?.table.customizable) targetTable = res.table;
      }
      if (!targetTable || !targetTable.customizable) return errorResponse(404, "Not found.");

      const declaredCols = targetTable.columns.map((c) => c.name);
      const declaredSet = new Set(declaredCols);
      const lockedSet = new Set(
        targetTable.customizable.locked_columns ??
          [targetTable.columns.find((c) => c.type !== "image")?.name ?? targetTable.columns[0]!.name],
      );

      if (method === "GET") {
        const saved = tablePrefs.get(second);
        if (saved) return jsonResponse(200, structuredClone(saved));
        const def: TablePreferencePayload = {
          column_order: declaredCols,
          hidden_columns: [...(targetTable.customizable.default_hidden_columns ?? [])],
          density: targetTable.customizable.default_density ?? "default",
        };
        return jsonResponse(200, def);
      }
      if (method === "DELETE") {
        tablePrefs.delete(second);
        return jsonResponse(204);
      }
      if (method === "PUT") {
        const body = (await parseRequestBody(init)) as Partial<TablePreferencePayload> | undefined;
        if (
          !body ||
          !Array.isArray(body.column_order) ||
          !Array.isArray(body.hidden_columns) ||
          (body.density !== "default" && body.density !== "compact")
        ) {
          return validationResponse({ column_order: ["Cấu hình tùy chỉnh bảng không hợp lệ."] });
        }
        const orderSet = new Set(body.column_order);
        const hiddenSet = new Set(body.hidden_columns);
        if (
          orderSet.size !== body.column_order.length ||
          hiddenSet.size !== body.hidden_columns.length ||
          body.column_order.some((c) => typeof c !== "string" || !declaredSet.has(c)) ||
          body.hidden_columns.some((c) => typeof c !== "string" || !declaredSet.has(c) || lockedSet.has(c))
        ) {
          return validationResponse({ hidden_columns: ["Danh sách cột ẩn hoặc thứ tự cột không hợp lệ."] });
        }
        const completeOrder = [...body.column_order, ...declaredCols.filter((c) => !orderSet.has(c))];
        const saved: TablePreferencePayload = {
          column_order: completeOrder,
          hidden_columns: [...body.hidden_columns],
          density: body.density,
        };
        tablePrefs.set(second, saved);
        return jsonResponse(200, structuredClone(saved));
      }
    }

    // Custom page blocks (`_pages/{page}/...`)
    if (endpoint === "_pages" && second) {
      const cp = customPageMap.get(second);
      if (!cp) return errorResponse(404, "Not found.");

      if (third === "_tables" && fourth && method === "GET" && parts.length === 4) {
        const block = cp.blocks.find((b) => b.type === "table" && b.id === fourth);
        if (!block || block.type !== "table") return errorResponse(404, "Not found.");
        const targetRes = resourceMap.get(block.resource);
        if (!targetRes) return errorResponse(404, "Not found.");
        let sourceRecords = [...db.records(targetRes.slug)];
        const blockFilter = cp.tableFilters?.[block.id];
        if (blockFilter) sourceRecords = sourceRecords.filter((r) => blockFilter(r, db));
        const res = queryTableRows({
          panelId: industry.id,
          basePath,
          table: stripEmbeddedTableProps(block.table),
          resource: targetRes,
          sourceRecords,
          searchParams: url.searchParams,
          db,
          allowTabs: false,
        });
        return res.ok ? jsonResponse(200, res.rows) : validationResponse(res.errors);
      }

      if (third === "_forms" && fourth) {
        const block = cp.blocks.find((b) => b.type === "form" && b.id === fourth);
        if (!block || block.type !== "form") return errorResponse(404, "Not found.");
        const formKey = `${cp.slug}/${block.id}`;
        const formFields = collectFormFields(block.form);

        if (parts.length === 4 && method === "GET") {
          const stored = customForms.get(formKey) ?? {};
          const data: Record<string, FieldValue> = {};
          for (const f of formFields) {
            data[f.name] = stored[f.name] !== undefined ? structuredClone(stored[f.name]!) : (f.default ?? null);
          }
          const rec: RecordData = {
            key: block.id,
            data,
            can: { update: block.can_save, delete: false },
          };
          return jsonResponse(200, rec);
        }

        if (parts.length === 4 && method === "PUT") {
          if (!block.can_save) return errorResponse(403, "Forbidden.");
          const rawBody = await parseRequestBody(init);
          if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
            return validationResponse({ _form: ["Dữ liệu biểu mẫu không hợp lệ."] });
          }
          const validated = validateAndNormalizeFormInput({
            fields: formFields,
            input: rawBody as Record<string, unknown>,
            mode: "create",
            db,
            stagedUploads: new Set(stagedUploads.keys()),
            dependentResolver: (path) => cp.formDependentOptions?.[block.id]?.[path],
          });
          if (!validated.ok) return validationResponse(validated.errors);
          customForms.set(formKey, structuredClone(validated.data));
          const customHandler = cp.onFormSave?.[block.id];
          if (customHandler) {
            const out = customHandler(validated.data, db);
            if ("errors" in out) return validationResponse(out.errors);
            return jsonResponse(200, out);
          }
          return jsonResponse(200, {
            notification: { status: "success", title: "Đã lưu thay đổi" },
          });
        }

        if (fifth === "_options" && sixth) {
          if (method === "GET") {
            const q = foldVi((url.searchParams.get("q") ?? "").trim());
            const fieldSpec = formFields.find((f) => f.name === sixth);
            if (!fieldSpec || (fieldSpec.type !== "select" && fieldSpec.type !== "multi_select")) {
              return errorResponse(404, "Not found.");
            }
            const choices = (fieldSpec.options ?? []).filter((c) => !q || foldVi(c.label).includes(q)).slice(0, 50);
            return jsonResponse(200, { data: choices });
          }
          if (method === "POST") {
            const depFn = cp.formDependentOptions?.[block.id]?.[sixth];
            if (!depFn) return errorResponse(404, "Not found.");
            const reqBody = (await parseRequestBody(init)) as OptionsRequest | undefined;
            const q = foldVi((reqBody?.q ?? "").trim());
            const all = depFn(reqBody ?? { form: {} }, db);
            const filtered = (q ? all.filter((c) => foldVi(c.label).includes(q)) : all).slice(0, 200);
            return jsonResponse(200, { data: filtered });
          }
        }
      }

      if (third === "_actions" && fourth && method === "POST" && parts.length === 4) {
        const actSpec = cp.actions?.find((a) => a.name === fourth && !a.link);
        if (!actSpec) return errorResponse(404, "Not found.");
        const body = (await parseRequestBody(init)) as { data?: Record<string, unknown>; reason?: unknown } | undefined;
        let normalizedData: Record<string, FieldValue> = {};
        if (actSpec.fields && actSpec.fields.length > 0) {
          const validated = validateAndNormalizeFormInput({
            fields: actSpec.fields,
            input: body?.data ?? {},
            mode: "create",
            db,
            stagedUploads: new Set(stagedUploads.keys()),
          });
          if (!validated.ok) return validationResponse(validated.errors);
          normalizedData = validated.data;
        }
        const handler = cp.actionHandlers?.[fourth];
        if (handler) {
          const out = handler(makeActionContext({}, normalizedData, typeof body?.reason === "string" ? body.reason.trim() : undefined));
          if ("errors" in out) return validationResponse(out.errors);
          return jsonResponse(200, out);
        }
        return jsonResponse(200, {
          notification: { status: "success", title: `Đã thực hiện: ${actSpec.label}` },
        });
      }
      return errorResponse(404, "Not found.");
    }

    // Uploads (`POST _uploads/{resource}/{field}`)
    if (endpoint === "_uploads" && method === "POST" && parts.length === 3 && second && third) {
      const resource = resourceMap.get(second);
      if (!resource) return errorResponse(404, "Not found.");
      const formFields = collectFormFields(resource.form);
      const uploadField = formFields.find(
        (f): f is Extract<Field, { type: "file_upload" }> => f.type === "file_upload" && f.name === third,
      );
      if (!uploadField) return errorResponse(404, "Not found.");

      const recordParam = url.searchParams.get("record");
      if (recordParam && !db.find(resource.slug, recordParam, { includeTrashed: true })) {
        return errorResponse(404, "Not found.");
      }

      const body = await parseRequestBody(init);
      if (!(body instanceof FormData)) {
        return validationResponse({ file: ["Không tìm thấy tệp tải lên."] });
      }
      const file = body.get("file");
      if (!(file instanceof File)) {
        return validationResponse({ file: ["Tệp tải lên không hợp lệ."] });
      }
      if (file.size > uploadField.max_kb * 1024) {
        return errorResponse(413, "Payload too large.");
      }
      const mime = (file.type || "application/octet-stream").toLowerCase();
      if (FORBIDDEN_UPLOAD_MIMES.has(mime) || /\.(svg|html?|m?js|exe|sh)$/i.test(file.name)) {
        return errorResponse(415, "Unsupported media type.");
      }
      if (uploadField.image && !RASTER_IMAGE_MIMES.has(mime)) {
        return errorResponse(415, "Unsupported image type.");
      }

      const id = `demo-file-${nextUploadSeq++}`;
      const token = `upload:${id}`;
      const isRaster = RASTER_IMAGE_MIMES.has(mime);
      const item: FileItem = {
        value: token,
        url: isRaster ? UPLOAD_PLACEHOLDER_IMAGE_URL : UPLOAD_PLACEHOLDER_DOC_URL,
        name: file.name,
        mime,
        size: file.size,
      };
      stagedUploads.set(token, item);
      return jsonResponse(200, item);
    }

    // Relation managers (`_relations/{resource}/{key}/{relation}/...`)
    if (endpoint === "_relations" && parts.length >= 5 && second && third && fourth && fifth) {
      const parentRes = resourceMap.get(second);
      if (!parentRes) return errorResponse(404, "Not found.");
      const parentRec = db.find(parentRes.slug, third, { includeTrashed: Boolean(parentRes.table.soft_deletes) });
      if (!parentRec) return errorResponse(404, "Not found.");

      const relSpec: DemoRelationSpec | undefined = parentRes.relations?.find((r) => r.schema.name === fourth);
      if (!relSpec) return errorResponse(404, "Not found.");
      const childRes = resourceMap.get(relSpec.schema.resource.slug);
      if (!childRes) return errorResponse(404, "Not found.");

      const kind = relSpec.schema.kind;
      const fk = relSpec.foreignKey ?? `${parentRes.slug}_id`;
      const parentArrayField = relSpec.fieldOnParent ?? fourth;

      if (fifth === "_rows" && method === "GET" && parts.length === 5) {
        let childRecords: DemoStoredRecord[];
        if (kind === "has_many") {
          childRecords = db.records(childRes.slug).filter((r) => String(r[fk] ?? "") === parentRec._key);
        } else {
          const attachedIds = new Set(
            Array.isArray(parentRec[parentArrayField]) ? (parentRec[parentArrayField] as string[]).map(String) : [],
          );
          childRecords = db.records(childRes.slug).filter((r) => attachedIds.has(r._key));
        }
        const res = queryTableRows({
          panelId: industry.id,
          basePath,
          table: stripEmbeddedTableProps(relSpec.schema.table),
          resource: childRes,
          sourceRecords: childRecords,
          searchParams: url.searchParams,
          db,
          allowVersion: Boolean(childRes.conflictCheck && kind === "has_many"),
          allowTabs: false,
        });
        return res.ok ? jsonResponse(200, res.rows) : validationResponse(res.errors);
      }

      if (kind === "has_many") {
        const relFields = collectFormFields(relSpec.schema.form ?? childRes.form);
        if (fifth === "_records" && method === "POST" && parts.length === 5) {
          if (!relSpec.schema.can.create) return errorResponse(403, "Forbidden.");
          const rawBody = (await parseRequestBody(init)) as Record<string, unknown> | undefined;
          const validated = validateAndNormalizeFormInput({
            fields: relFields,
            input: rawBody ?? {},
            mode: "create",
            resource: childRes,
            db,
            stagedUploads: new Set(stagedUploads.keys()),
          });
          if (!validated.ok) return validationResponse(validated.errors);
          const created = insertRecord(childRes.slug, { ...validated.data, [fk]: parentRec._key });
          return jsonResponse(201, { key: created._key });
        }

        if (fifth === "_records" && parts.length === 6 && sixth) {
          const childRec = db.find(childRes.slug, sixth);
          if (!childRec || String(childRec[fk] ?? "") !== parentRec._key) {
            return errorResponse(404, "Not found.");
          }
          if (method === "PATCH") {
            const rawBody = (await parseRequestBody(init)) as Record<string, unknown> | undefined;
            const expectedVer = rawBody?._expected_version;
            if (expectedVer !== undefined) {
              if (!isValidRecordVersionSyntax(expectedVer)) {
                return validationResponse({ _expected_version: ["Mã phiên bản bản ghi không hợp lệ."] });
              }
              if (childRes.conflictCheck && expectedVer !== computeRecordVersion(industry.id, childRes.slug, childRec)) {
                return jsonResponse(409, buildConflictError(childRes, childRec, rawBody));
              }
            }
            const validated = validateAndNormalizeFormInput({
              fields: relFields,
              input: rawBody ?? {},
              mode: "update",
              current: childRec,
              resource: childRes,
              db,
              stagedUploads: new Set(stagedUploads.keys()),
            });
            if (!validated.ok) return validationResponse(validated.errors);
            patchRecord(childRes.slug, childRec._key, { ...validated.data, [fk]: parentRec._key });
            return jsonResponse(200, { key: childRec._key });
          }
          if (method === "DELETE") {
            const list = recordsByResource.get(childRes.slug) ?? [];
            recordsByResource.set(
              childRes.slug,
              list.filter((r) => r._key !== childRec._key),
            );
            return jsonResponse(204);
          }
        }

        if (fifth === "_reorder" && method === "POST" && parts.length === 5) {
          if (!relSpec.schema.table.reorderable) return errorResponse(404, "Not found.");
          const body = (await parseRequestBody(init)) as { keys?: unknown } | undefined;
          const keys = Array.isArray(body?.keys) ? body.keys.map(String) : [];
          const scopedChildren = db.records(childRes.slug).filter((r) => String(r[fk] ?? "") === parentRec._key);
          const keySet = new Set(keys);
          if (keys.length === 0 || keys.length > 200 || keySet.size !== keys.length || keys.length !== scopedChildren.length) {
            return validationResponse({ keys: ["Danh sách thứ tự bản ghi không khớp."] });
          }
          if (scopedChildren.some((c) => !keySet.has(c._key))) {
            return validationResponse({ keys: ["Danh sách thứ tự bản ghi không hợp lệ."] });
          }
          keys.forEach((k, idx) => {
            const rec = scopedChildren.find((c) => c._key === k);
            if (rec) rec._order = idx + 1;
          });
          return jsonResponse(204);
        }
      }

      if (kind === "belongs_to_many") {
        const attached = new Set<string>(
          Array.isArray(parentRec[parentArrayField]) ? (parentRec[parentArrayField] as string[]).map(String) : [],
        );
        if (fifth === "_attach-options" && method === "GET" && parts.length === 5) {
          const rawQ = (url.searchParams.get("q") ?? "").trim();
          if ([...rawQ].length > 100) return validationResponse({ q: ["Từ khoá tối đa 100 ký tự."] });
          const q = foldVi(rawQ);
          const choices: Choice[] = db
            .records(childRes.slug)
            .filter((r) => !attached.has(r._key))
            .map((r) => ({ value: r._key, label: resolveRecordTitle(childRes, r) }))
            .filter((c) => !q || foldVi(c.label).includes(q))
            .slice(0, 50);
          return jsonResponse(200, { data: choices });
        }
        if (fifth === "_attach" && method === "POST" && parts.length === 5) {
          if (!relSpec.schema.can.attach) return errorResponse(403, "Forbidden.");
          const body = (await parseRequestBody(init)) as { id?: unknown } | undefined;
          const id = typeof body?.id === "string" ? body.id : "";
          if (!db.find(childRes.slug, id)) return errorResponse(404, "Not found.");
          attached.add(id);
          parentRec[parentArrayField] = [...attached];
          return jsonResponse(200, {
            notification: { status: "success", title: `Đã gắn ${childRes.singularLabel}` },
          });
        }
        if (fifth === "_detach" && method === "POST" && parts.length === 5) {
          if (!relSpec.schema.can.detach) return errorResponse(403, "Forbidden.");
          const body = (await parseRequestBody(init)) as { ids?: unknown } | undefined;
          const ids = Array.isArray(body?.ids) ? body.ids.map(String) : [];
          if (ids.length < 1 || ids.length > 100) {
            return validationResponse({ ids: ["Cần chọn từ 1 đến 100 mục để gỡ."] });
          }
          for (const id of ids) attached.delete(id);
          parentRec[parentArrayField] = [...attached];
          return jsonResponse(200, {
            notification: { status: "success", title: `Đã gỡ ${ids.length} ${childRes.singularLabel}` },
          });
        }
      }
      return errorResponse(404, "Not found.");
    }

    // Resource-scoped endpoints: `_{endpoint}/{resource}/...`
    if (!second) return errorResponse(404, "Not found.");
    const resource = resourceMap.get(second);
    if (!resource) return errorResponse(404, "Not found.");

    // `GET _rows/{resource}`
    if (endpoint === "_rows" && method === "GET" && parts.length === 2) {
      const res = queryTableRows({
        panelId: industry.id,
        basePath,
        table: resource.table,
        resource,
        sourceRecords: db.records(resource.slug, { includeTrashed: true }),
        searchParams: url.searchParams,
        db,
        allowInlineEdit: true,
        allowVersion: true,
        allowTabs: true,
      });
      return res.ok ? jsonResponse(200, res.rows) : validationResponse(res.errors);
    }

    // `GET _infolist/{resource}/{key}`
    if (endpoint === "_infolist" && method === "GET" && parts.length === 3 && third) {
      const record = db.find(resource.slug, third, { includeTrashed: Boolean(resource.table.soft_deletes) });
      if (!record) return errorResponse(404, "Not found.");
      return buildInfolistResponse(resource, record);
    }

    // `GET _options/{resource}/{field}` and `POST _options/{resource}/{field_path}`
    if (endpoint === "_options" && parts.length === 3 && third) {
      if (method === "GET") {
        const rawQ = (url.searchParams.get("q") ?? "").trim();
        if ([...rawQ].length > 100) return validationResponse({ q: ["Từ khoá tối đa 100 ký tự."] });
        const recordParam = url.searchParams.get("record");
        if (recordParam && !db.find(resource.slug, recordParam, { includeTrashed: true })) {
          return errorResponse(404, "Not found.");
        }
        const actionParam = url.searchParams.get("action");
        if (actionParam && !findActionSpec(resource, actionParam)) {
          return errorResponse(404, "Not found.");
        }

        const rel = resource.belongsTo?.[third] ?? resource.belongsToMany?.[third];
        if (!rel) return errorResponse(404, "Not found.");
        const targetRes = resourceMap.get(rel.resource);
        if (!targetRes) return errorResponse(404, "Not found.");
        const q = foldVi(rawQ);
        const titleKey = rel.titleField ?? targetRes.titleField;
        const choices: Choice[] = db
          .records(targetRes.slug)
          .map((rec) => ({
            value: rec._key,
            label: String(rec[titleKey] ?? rec._key),
          }))
          .sort((a, b) => a.label.localeCompare(b.label, "vi"))
          .filter((c) => !q || foldVi(c.label).includes(q))
          .slice(0, 50);
        const body: Options = { data: choices };
        return jsonResponse(200, body);
      }

      if (method === "POST") {
        const depFn = resource.dependentOptions?.[third];
        if (!depFn) return errorResponse(404, "Not found.");
        const reqBody = (await parseRequestBody(init)) as OptionsRequest | undefined;
        if (!reqBody || typeof reqBody.form !== "object" || reqBody.form === null) {
          return validationResponse({ form: ["Thiếu trạng thái biểu mẫu."] });
        }
        const rawQ = (reqBody.q ?? "").trim();
        if ([...rawQ].length > 100) return validationResponse({ q: ["Từ khoá tối đa 100 ký tự."] });
        const q = foldVi(rawQ);
        const choices = depFn(reqBody, db);
        const filtered = (q ? choices.filter((c) => foldVi(c.label).includes(q)) : choices).slice(0, 200);
        return jsonResponse(200, { data: filtered });
      }
    }

    // CSV export & import
    if (endpoint === "_export" && method === "GET" && parts.length === 2) {
      return buildCsvExportResponse({
        resource,
        sourceRecords: db.records(resource.slug, { includeTrashed: true }),
        searchParams: url.searchParams,
        db,
      });
    }
    if (endpoint === "_import" && method === "GET" && parts.length === 3 && third === "template") {
      return buildCsvTemplateResponse(resource);
    }
    if (endpoint === "_import" && method === "POST" && parts.length === 2) {
      if (resource.can?.create === false) return errorResponse(403, "Forbidden.");
      const rawBody = await parseRequestBody(init);
      return handleCsvImport({
        resource,
        body: rawBody,
        db,
        stagedUploads: new Set(stagedUploads.keys()),
        commitRecords: (rows) => {
          for (const row of [...rows].reverse()) {
            insertRecord(resource.slug, row);
          }
        },
      });
    }

    // `_records/{resource}`, `_records/{resource}/_reorder`, `_records/{resource}/{key}`, `_records/{resource}/{key}/_cell`
    if (endpoint === "_records") {
      if (parts.length === 2 && method === "POST") {
        if (!resource.form) return errorResponse(404, "Not found.");
        if (resource.can?.create === false) return errorResponse(403, "Forbidden.");
        const rawBody = await parseRequestBody(init);
        if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
          return validationResponse({ _form: ["Dữ liệu gửi lên không hợp lệ."] });
        }
        const validated = validateAndNormalizeFormInput({
          fields: collectFormFields(resource.form),
          input: rawBody as Record<string, unknown>,
          mode: "create",
          resource,
          db,
          stagedUploads: new Set(stagedUploads.keys()),
        });
        if (!validated.ok) return validationResponse(validated.errors);
        const created = insertRecord(resource.slug, validated.data);
        return jsonResponse(201, { key: created._key });
      }

      if (parts.length === 3 && third === "_reorder" && method === "POST") {
        if (!resource.table.reorderable) return errorResponse(404, "Not found.");
        const body = (await parseRequestBody(init)) as { keys?: unknown } | undefined;
        const keys = Array.isArray(body?.keys) ? body.keys.map(String) : [];
        const live = db.records(resource.slug);
        const keySet = new Set(keys);
        if (keys.length === 0 || keys.length > 200 || keySet.size !== keys.length || keys.length !== live.length) {
          return validationResponse({ keys: ["Danh sách thứ tự bản ghi không hợp lệ."] });
        }
        if (live.some((r) => !keySet.has(r._key))) {
          return validationResponse({ keys: ["Danh sách thứ tự không khớp phạm vi hiện tại."] });
        }
        keys.forEach((k, idx) => {
          const rec = live.find((r) => r._key === k);
          if (rec) rec._order = idx + 1;
        });
        return jsonResponse(204);
      }

      if (parts.length === 3 && third && third !== "_reorder") {
        const record = db.find(resource.slug, third, { includeTrashed: Boolean(resource.table.soft_deletes) });
        if (!record) return errorResponse(404, "Not found.");
        const override = resource.canRecord?.(record, db);

        if (method === "GET") {
          if (!resource.form) return errorResponse(404, "Not found.");
          if ((override?.view ?? resource.can?.view) === false) return errorResponse(403, "Forbidden.");
          return jsonResponse(200, buildRecordResponse(resource, record));
        }

        if (method === "PATCH") {
          if (!resource.form) return errorResponse(404, "Not found.");
          if (record._trashed || (override?.update ?? resource.can?.update) === false) {
            return errorResponse(403, "Forbidden.");
          }
          const rawBody = await parseRequestBody(init);
          if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
            return validationResponse({ _form: ["Dữ liệu cập nhật không hợp lệ."] });
          }
          const inputObj = rawBody as Record<string, unknown>;
          const expectedVer = inputObj._expected_version;
          if (expectedVer !== undefined) {
            if (!isValidRecordVersionSyntax(expectedVer)) {
              return validationResponse({ _expected_version: ["Mã phiên bản bản ghi không hợp lệ."] });
            }
            if (resource.conflictCheck && expectedVer !== computeRecordVersion(industry.id, resource.slug, record)) {
              return jsonResponse(409, buildConflictError(resource, record, inputObj));
            }
          }
          const validated = validateAndNormalizeFormInput({
            fields: collectFormFields(resource.form),
            input: inputObj,
            mode: "update",
            current: record,
            resource,
            db,
            stagedUploads: new Set(stagedUploads.keys()),
          });
          if (!validated.ok) return validationResponse(validated.errors);
          patchRecord(resource.slug, record._key, validated.data);
          return jsonResponse(200, { key: record._key });
        }

        if (method === "DELETE") {
          if (record._trashed) return errorResponse(404, "Not found.");
          if ((override?.delete ?? resource.can?.delete) === false) return errorResponse(403, "Forbidden.");
          if (resource.table.soft_deletes) {
            record._trashed = true;
            return jsonResponse(204);
          }
          if (isReferencedByOtherRecords(resource.slug, record._key)) {
            return errorResponse(409, `Không thể xoá ${resource.singularLabel} đang được bản ghi khác tham chiếu.`);
          }
          const all = recordsByResource.get(resource.slug) ?? [];
          recordsByResource.set(
            resource.slug,
            all.filter((r) => r._key !== record._key),
          );
          return jsonResponse(204);
        }
      }

      // Inline cell edit (`PATCH _records/{resource}/{key}/_cell`)
      if (parts.length === 4 && third && fourth === "_cell" && method === "PATCH") {
        const record = db.find(resource.slug, third);
        if (!record) return errorResponse(404, "Not found.");
        const override = resource.canRecord?.(record, db);
        if ((override?.update ?? resource.can?.update) === false) return errorResponse(403, "Forbidden.");

        const rawBody = await parseRequestBody(init);
        if (rawBody === Symbol.for("invalid-json") || !rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
          return errorResponse(400, "Invalid JSON body.");
        }
        const bodyObj = rawBody as Record<string, unknown>;
        const allowedKeys = new Set(["column", "value", "expected_version"]);
        if (Object.keys(bodyObj).some((k) => !allowedKeys.has(k))) {
          return validationResponse({ column: ["Thân yêu cầu chứa trường không hợp lệ."] });
        }

        const colName = typeof bodyObj.column === "string" ? bodyObj.column : "";
        const colSpec = resource.table.columns.find(
          (c): c is Extract<typeof c, { editable?: unknown }> => c.name === colName && "editable" in c && Boolean(c.editable),
        );
        if (!colSpec || !colSpec.editable) {
          return validationResponse({ column: ["Cột này không hỗ trợ sửa trực tiếp."] });
        }

        if (bodyObj.expected_version !== undefined) {
          if (!isValidRecordVersionSyntax(bodyObj.expected_version)) {
            return validationResponse({ expected_version: ["Mã phiên bản bản ghi không hợp lệ."] });
          }
          if (resource.conflictCheck && bodyObj.expected_version !== computeRecordVersion(industry.id, resource.slug, record)) {
            return jsonResponse(409, buildConflictError(resource, record, { [colSpec.name]: bodyObj.value }));
          }
        }

        const formFields = collectFormFields(resource.form);
        const { visible, disabled } = computeFieldVisibilityAndLock(formFields, record);
        const hasMatchingFormField = formFields.some((f) => f.name === colSpec.name);
        if (hasMatchingFormField && (!visible.has(colSpec.name) || disabled.has(colSpec.name))) {
          return validationResponse({ [colSpec.name]: ["Trường này hiện đang ẩn hoặc bị khoá."] });
        }

        if (!Object.prototype.hasOwnProperty.call(bodyObj, "value")) {
          return validationResponse({ [colSpec.name]: ["Thiếu giá trị cập nhật."] });
        }
        const cellCheck = validateInlineCellValue(colSpec.editable, colSpec.name, colSpec.label, bodyObj.value);
        if (!cellCheck.ok) return validationResponse(cellCheck.errors);

        const nextPatch = { [colSpec.name]: cellCheck.value };
        const finalPatch = resource.beforeSave
          ? resource.beforeSave({ ...(record as Record<string, FieldValue>), ...nextPatch }, { mode: "update", current: record, db })
          : nextPatch;
        patchRecord(resource.slug, record._key, finalPatch);
        return jsonResponse(200, { key: record._key });
      }
    }

    // Actions (`POST _action/{resource}/{action}`)
    if (endpoint === "_action" && method === "POST" && parts.length === 3 && third) {
      const body = ((await parseRequestBody(init)) ?? {}) as {
        key?: unknown;
        ids?: unknown;
        reason?: unknown;
        data?: unknown;
        expected_version?: unknown;
      };

      if (third === "bulk_delete") {
        const ids = [...new Set(Array.isArray(body.ids) ? body.ids.map(String) : [])];
        if (ids.length < 1 || ids.length > 100) {
          return validationResponse({ ids: ["Chọn từ 1 đến 100 bản ghi để xoá."] });
        }
        const targets: DemoStoredRecord[] = [];
        for (const id of ids) {
          const found = db.find(resource.slug, id);
          if (!found) return errorResponse(404, "Not found.");
          targets.push(found);
        }
        let deleted = 0;
        let skipped = 0;
        for (const rec of targets) {
          const canDel = resource.canRecord?.(rec, db)?.delete ?? resource.can?.delete ?? true;
          if (!canDel) {
            skipped += 1;
            continue;
          }
          if (resource.table.soft_deletes) {
            rec._trashed = true;
            deleted += 1;
          } else if (isReferencedByOtherRecords(resource.slug, rec._key)) {
            skipped += 1;
          } else {
            const list = recordsByResource.get(resource.slug) ?? [];
            recordsByResource.set(
              resource.slug,
              list.filter((r) => r._key !== rec._key),
            );
            deleted += 1;
          }
        }
        const res: ActionResult = {
          notification: {
            status: skipped > 0 ? "warning" : "success",
            title:
              skipped > 0
                ? `Đã xoá ${deleted} ${resource.singularLabel} (bỏ qua ${skipped} bản ghi đang khoá)`
                : `Đã xoá ${deleted} ${resource.singularLabel}`,
          },
        };
        return jsonResponse(200, res);
      }

      if (third === "restore" || third === "force_delete") {
        if (!resource.table.soft_deletes) return errorResponse(404, "Not found.");
        const key = typeof body.key === "string" ? body.key : "";
        const rec = db.find(resource.slug, key, { includeTrashed: true });
        if (!rec || !rec._trashed) return errorResponse(404, "Not found.");
        const override = resource.canRecord?.(rec, db);

        if (third === "restore") {
          if ((override?.restore ?? resource.can?.restore) === false) return errorResponse(403, "Forbidden.");
          delete rec._trashed;
          return jsonResponse(200, {
            notification: { status: "success", title: `Đã khôi phục ${resource.singularLabel}` },
          });
        }
        if ((override?.force_delete ?? resource.can?.forceDelete) === false) return errorResponse(403, "Forbidden.");
        if (isReferencedByOtherRecords(resource.slug, rec._key)) {
          return errorResponse(409, `Không thể xoá vĩnh viễn ${resource.singularLabel} đang được tham chiếu.`);
        }
        const all = recordsByResource.get(resource.slug) ?? [];
        recordsByResource.set(
          resource.slug,
          all.filter((r) => r._key !== rec._key),
        );
        return jsonResponse(200, {
          notification: { status: "success", title: `Đã xoá vĩnh viễn ${resource.singularLabel}` },
        });
      }

      if (third === "bulk_restore" || third === "bulk_force_delete") {
        if (!resource.table.soft_deletes) return errorResponse(404, "Not found.");
        const ids = [...new Set(Array.isArray(body.ids) ? body.ids.map(String) : [])];
        if (ids.length < 1 || ids.length > 100) return validationResponse({ ids: ["Danh sách khoá không hợp lệ."] });
        const targets: DemoStoredRecord[] = [];
        for (const id of ids) {
          const found = db.find(resource.slug, id, { includeTrashed: true });
          if (!found || !found._trashed) return errorResponse(404, "Not found.");
          targets.push(found);
        }
        if (third === "bulk_restore") {
          for (const rec of targets) delete rec._trashed;
          return jsonResponse(200, {
            notification: { status: "success", title: `Đã khôi phục ${targets.length} ${resource.singularLabel}` },
          });
        }
        for (const rec of targets) {
          if (isReferencedByOtherRecords(resource.slug, rec._key)) {
            return errorResponse(409, `Một số ${resource.singularLabel} đang được bản ghi khác tham chiếu.`);
          }
        }
        const removeSet = new Set(targets.map((t) => t._key));
        const all = recordsByResource.get(resource.slug) ?? [];
        recordsByResource.set(
          resource.slug,
          all.filter((r) => !removeSet.has(r._key)),
        );
        return jsonResponse(200, {
          notification: { status: "success", title: `Đã xoá vĩnh viễn ${targets.length} ${resource.singularLabel}` },
        });
      }

      // Custom action
      const foundSpec = findActionSpec(resource, third);
      if (!foundSpec || foundSpec.action.link) {
        return errorResponse(404, "Not found.");
      }
      const { action, scope } = foundSpec;

      let targetRecord: DemoStoredRecord | undefined;
      let targetRecords: DemoStoredRecord[] | undefined;

      if (scope === "row") {
        const key = typeof body.key === "string" ? body.key : "";
        targetRecord = db.find(resource.slug, key);
        if (!targetRecord) return errorResponse(404, "Not found.");
        const canRun = resource.canRecord?.(targetRecord, db)?.actions?.[action.name] ?? true;
        if (!canRun) return errorResponse(403, "Forbidden.");

        if (body.expected_version !== undefined) {
          if (!isValidRecordVersionSyntax(body.expected_version)) {
            return validationResponse({ expected_version: ["Mã phiên bản bản ghi không hợp lệ."] });
          }
          if (resource.conflictCheck && body.expected_version !== computeRecordVersion(industry.id, resource.slug, targetRecord)) {
            return jsonResponse(409, buildConflictError(resource, targetRecord));
          }
        }
      } else if (scope === "bulk") {
        const ids = [...new Set(Array.isArray(body.ids) ? body.ids.map(String) : [])];
        if (ids.length < 1 || ids.length > 100) {
          return validationResponse({ ids: ["Chọn từ 1 đến 100 bản ghi."] });
        }
        const resolved: DemoStoredRecord[] = [];
        for (const id of ids) {
          const rec = db.find(resource.slug, id);
          if (!rec) return errorResponse(404, "Not found.");
          const canRun = resource.canRecord?.(rec, db)?.actions?.[action.name] ?? true;
          if (canRun) resolved.push(rec);
        }
        targetRecords = resolved;
      }

      let trimmedReason: string | undefined;
      if (action.confirm?.kind === "reason") {
        const rawReason = typeof body.reason === "string" ? body.reason.trim() : "";
        const minLen = action.confirm.min_reason ?? 5;
        if ([...rawReason].length < minLen || [...rawReason].length > 1000) {
          return validationResponse({
            reason: [`Lý do cần từ ${minLen} đến 1000 ký tự.`],
          });
        }
        trimmedReason = rawReason;
      }

      let normalizedData: Record<string, FieldValue> = {};
      if (action.fields && action.fields.length > 0) {
        const rawData =
          body.data && typeof body.data === "object" && !Array.isArray(body.data)
            ? (body.data as Record<string, unknown>)
            : {};
        const validated = validateAndNormalizeFormInput({
          fields: action.fields,
          input: rawData,
          mode: "create",
          current: targetRecord,
          resource,
          db,
          stagedUploads: new Set(stagedUploads.keys()),
        });
        if (!validated.ok) return validationResponse(validated.errors);
        normalizedData = validated.data;
      }

      const handler = resource.actions?.[action.name];
      if (!handler) {
        return jsonResponse(200, {
          notification: { status: "success", title: `Đã thực hiện: ${action.label}` },
        });
      }
      const result = handler(
        makeActionContext({ record: targetRecord, records: targetRecords }, normalizedData, trimmedReason),
      );
      if ("errors" in result) {
        return validationResponse(result.errors);
      }

      // Per http-contract.md §4: keep `fill_form` only on single-record actions and strip non-form keys.
      const cleanResult: ActionResult = structuredClone(result);
      if (cleanResult.fill_form) {
        if (scope !== "row") {
          delete cleanResult.fill_form;
        } else {
          const allowedFormKeys = new Set(collectFormFields(resource.form).map((f) => f.name));
          for (const k of Object.keys(cleanResult.fill_form)) {
            if (!allowedFormKeys.has(k)) delete cleanResult.fill_form[k];
          }
        }
      }
      return jsonResponse(200, cleanResult);
    }

    return errorResponse(404, "Not found.");
  }

  const mockFetch: typeof fetch = async (input, init) => {
    const rawUrl =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined);

    await waitWithAbort(computeLatency(), signal);

    const parsedUrl = new URL(rawUrl, "https://tinoleaf.tino.page");
    return dispatch(parsedUrl, method, init);
  };

  return {
    industry,
    boot,
    basePath,
    anchorDate,
    db,
    fetch: mockFetch,
    cookie: () => `XSRF-TOKEN=${encodeURIComponent(xsrfToken)}`,
    reset: seedState,
  };
}

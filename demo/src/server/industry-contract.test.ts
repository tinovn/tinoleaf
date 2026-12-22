// Comprehensive contract & data-integrity test suite for `@tinoleaf/demo`:
// 1. Loops over EVERY registered industry in `DEMO_INDUSTRIES` and validates every mock-server response against
//    `schema/v1/tinoleaf.schema.json` using `Ajv2020` (Boot, Me, Dashboard, Profile, Custom Pages, Lists, Creates,
//    Views, Edits, Rows, InfolistRecords, Records, Widgets, ListKpis, TabCounts, SavedViews, TablePreferences,
//    Relations, Notifications, GlobalSearch, ContextChoices, Sessions).
// 2. Verifies deterministic seeding, synthetic `@example.com` emails, `0900 000 xxx` phone numbers, zero real-looking
//    identifiers, and 100% foreign-key referential integrity across every industry.
// 3. Exercises search, filters, advanced rules, sorting (including belongs_to), pagination, CRUD, 422 validation,
//    409 optimistic concurrency conflicts, live dashboard recalculation, CSV import/export, uploads, and AbortSignal.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { formatMoneyCompact, formatNumber, formatPercent } from "@renderer/format";
import { Ajv2020 } from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import { DEMO_INDUSTRIES } from "../industries/catalog";
import { defineIndustry, type DemoIndustryDefinition } from "../industries/types";
import { createIndustryServer } from "./mock-server";

const schemaPath = resolve(process.cwd(), "../schema/v1/tinoleaf.schema.json");
const tinoleafSchema = JSON.parse(readFileSync(schemaPath, "utf8")) as object;

const ajv = new Ajv2020({ allErrors: true, strict: false });
ajv.addFormat("date-time", /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/);
ajv.addSchema(tinoleafSchema, "tinoleaf");

function assertSchema(defName: string, payload: unknown, context: string): void {
  const validate = ajv.getSchema(`tinoleaf#/$defs/${defName}`);
  expect(validate, `Missing schema $defs/${defName}`).toBeDefined();
  const ok = validate!(payload);
  if (!ok) {
    throw new Error(`Schema $defs/${defName} failed at ${context}:\n${JSON.stringify(validate!.errors, null, 2)}`);
  }
}

const FIXED_ANCHOR_DATE = "2026-12-22";
const EMAIL_LIKE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SYNTHETIC_PHONE = /^0900 000 \d{3}$/;
// Guard against accidental real-looking 12-digit CCCD or Vietnamese license plates like 51A-123.45.
const REAL_CCCD = /^\d{12}$/;
// Series letter W is never issued, so demo plates use it.
const VN_PLATE = /^\d{2}[A-VX-Z]{1,2}-\d{3}\.?\d{2}$/i;

describe("every registered demo industry (JSON Schema v1.20 + data integrity)", () => {
  it("registers at least one industry in DEMO_INDUSTRIES", () => {
    expect(DEMO_INDUSTRIES.length).toBeGreaterThanOrEqual(1);
  });

  it("blocks real Vietnamese license plates while allowing synthetic series W demo plates", () => {
    expect(VN_PLATE.test("51A-123.45")).toBe(true);
    expect(VN_PLATE.test("51W-001.11")).toBe(false);
  });

  it.each(DEMO_INDUSTRIES.map((entry) => [entry.id, entry] as const))(
    "industry '%s' passes deterministic seed, privacy/FK checks, and JSON Schema on all endpoints",
    async (_id, entry) => {
      const mod = await entry.load();
      const industry: DemoIndustryDefinition = mod.default;
      expect(industry.id).toBe(entry.id);
      expect(industry.area, `${industry.id} must not enable staff area on topbar`).toBeUndefined();
      expect(industry.environmentLabel, `${industry.id} must not set environmentLabel on topbar`).toBeUndefined();
      if (industry.shortName !== undefined) {
        expect([...industry.shortName].length, `${industry.id} shortName <= 12 chars`).toBeLessThanOrEqual(12);
      }

      // 1. Deterministic seeding: two runs with the same anchorDate produce identical data.
      const seedA = industry.seed({ anchorDate: FIXED_ANCHOR_DATE });
      const seedB = industry.seed({ anchorDate: FIXED_ANCHOR_DATE });
      expect(seedA).toEqual(seedB);

      // 2. Primary resource row count in [60, 120] active records.
      const primaryResource = industry.resources[0];
      expect(primaryResource, `${industry.id}: must declare at least 1 resource`).toBeDefined();
      const primaryActiveRows = (seedA.records[primaryResource!.slug] ?? []).filter((r) => !r._trashed);
      expect(
        primaryActiveRows.length,
        `${industry.id}/${primaryResource!.slug}: primary table must have 60..120 active rows`,
      ).toBeGreaterThanOrEqual(60);
      expect(primaryActiveRows.length).toBeLessThanOrEqual(120);

      // 3. Privacy & synthetic identifier check across `me`, `demoLogins`, and every seeded record.
      expect(industry.me.email.endsWith("@example.com"), `${industry.id} me.email`).toBe(true);
      for (const login of industry.demoLogins ?? []) {
        expect(login.email.endsWith("@example.com"), `${industry.id} demoLogin ${login.email}`).toBe(true);
      }

      const recordKeysByResource = new Map<string, Set<string>>();
      for (const res of industry.resources) {
        const list = seedA.records[res.slug] ?? [];
        recordKeysByResource.set(res.slug, new Set(list.map((r) => r._key)));
      }

      for (const res of industry.resources) {
        const list = seedA.records[res.slug] ?? [];
        for (const rec of list) {
          for (const [field, val] of Object.entries(rec)) {
            if (typeof val === "string") {
              const trimmed = val.trim();
              if (EMAIL_LIKE.test(trimmed)) {
                expect(
                  trimmed.toLowerCase().endsWith("@example.com"),
                  `${industry.id}/${res.slug}#${rec._key}.${field} must use @example.com, got ${trimmed}`,
                ).toBe(true);
              }
              if (field.includes("phone") || field.includes("dien_thoai") || field === "sdt") {
                if (trimmed.length > 0) {
                  expect(
                    SYNTHETIC_PHONE.test(trimmed),
                    `${industry.id}/${res.slug}#${rec._key}.${field} must match '0900 000 xxx', got ${trimmed}`,
                  ).toBe(true);
                }
              }
              expect(REAL_CCCD.test(trimmed), `${industry.id}/${res.slug}#${rec._key}.${field} looks like CCCD`).toBe(
                false,
              );
              expect(VN_PLATE.test(trimmed), `${industry.id}/${res.slug}#${rec._key}.${field} looks like plate`).toBe(
                false,
              );
            }
          }

          // 4. Foreign-key referential integrity for `belongsTo` and `belongsToMany`.
          for (const [colOrField, rel] of Object.entries(res.belongsTo ?? {})) {
            const fkField = rel.foreignKey ?? (colOrField.includes(".") ? colOrField.split(".")[0]! : colOrField);
            const fkVal = rec[fkField];
            if (fkVal !== null && fkVal !== undefined && fkVal !== "") {
              const targetKeys = recordKeysByResource.get(rel.resource);
              expect(
                targetKeys?.has(String(fkVal)),
                `${industry.id}/${res.slug}#${rec._key}.${fkField}=${String(fkVal)} missing in ${rel.resource}`,
              ).toBe(true);
            }
          }

          for (const [field, rel] of Object.entries(res.belongsToMany ?? {})) {
            const arr = rec[field];
            if (Array.isArray(arr)) {
              const targetKeys = recordKeysByResource.get(rel.resource);
              for (const targetId of arr) {
                expect(
                  targetKeys?.has(String(targetId)),
                  `${industry.id}/${res.slug}#${rec._key}.${field} missing ${String(targetId)} in ${rel.resource}`,
                ).toBe(true);
              }
            }
          }
        }
      }

      // 5. Boot & HTTP endpoint JSON Schema validation via Ajv2020.
      const server = createIndustryServer(industry, { anchorDate: FIXED_ANCHOR_DATE, latencyMs: 0 });
      const base = server.basePath;
      assertSchema("Boot", server.boot, `${industry.id} Boot`);

      const getJson = async (pathAndQuery: string): Promise<{ status: number; body: unknown }> => {
        const res = await server.fetch(`https://tinoleaf.tino.page${base}/${pathAndQuery}`);
        const body: unknown = res.status === 204 ? undefined : await res.json();
        return { status: res.status, body };
      };

      const meRes = await getJson("_me");
      expect(meRes.status).toBe(200);
      assertSchema("Me", meRes.body, `${industry.id} _me`);

      // Dashboard `_schema?page=` and every dashboard widget
      const dashRes = await getJson("_schema?page=");
      expect(dashRes.status).toBe(200);
      assertSchema("Page", dashRes.body, `${industry.id} dashboard Page`);
      for (const w of industry.dashboard.widgets) {
        const wRes = await getJson(`_widgets/${encodeURIComponent(w.schema.id)}`);
        expect(wRes.status).toBe(200);
        const defName =
          w.type === "stats" ? "StatsData" : w.type === "chart" ? "ChartWidgetData" : "TableWidgetData";
        assertSchema(defName, wRes.body, `${industry.id} widget ${w.schema.id}`);
      }

      // 5b. Catalog `preview.stats` on `/demo` must match live default-period (30d) dashboard KPI values.
      expect(entry.preview?.stats, `${industry.id}: catalog entry must declare 3 preview.stats`).toHaveLength(3);
      const overviewStatsWidget = industry.dashboard.widgets.find((w) => w.type === "stats");
      expect(overviewStatsWidget, `${industry.id}: dashboard must declare a stats widget`).toBeDefined();
      const defaultPeriod = industry.dashboard.period?.default_period ?? "30d";
      const liveStatsRes = await getJson(
        `_widgets/${encodeURIComponent(overviewStatsWidget!.schema.id)}?period=${encodeURIComponent(defaultPeriod)}`,
      );
      expect(liveStatsRes.status).toBe(200);
      const liveStatsBody = liveStatsRes.body as {
        stats: ReadonlyArray<{
          label: string;
          value: number;
          format?: "number" | "money" | "percent";
          currency?: string;
          decimals?: number;
        }>;
      };
      const normWs = (s: string) => s.replace(/\s+/g, " ").trim();
      const liveFormattedSet = new Set<string>();
      const liveNumberStrings: string[] = [];
      for (const st of liveStatsBody.stats) {
        if (st.format === "money") {
          liveFormattedSet.add(normWs(formatMoneyCompact(st.value, st.currency ?? "VND", "vi", st.decimals ?? 0)));
        } else if (st.format === "percent") {
          liveFormattedSet.add(normWs(formatPercent(st.value, "vi", st.decimals ?? 1)));
        } else {
          const numStr = normWs(formatNumber(st.value, "vi", st.decimals));
          liveFormattedSet.add(numStr);
          liveNumberStrings.push(numStr);
        }
      }
      for (const cardStat of entry.preview!.stats) {
        const cardVal = normWs(cardStat.value);
        const matchesExact = liveFormattedSet.has(cardVal);
        const matchesCountWithUnit = liveNumberStrings.some((num) => {
          if (!cardVal.startsWith(`${num} `)) return false;
          const unit = cardVal.slice(num.length + 1).trim();
          return /^[\p{L}]+$/u.test(unit);
        });
        expect(
          matchesExact || matchesCountWithUnit,
          `${industry.id}: preview.stats "${cardStat.label}: ${cardStat.value}" mismatches live ${defaultPeriod} dashboard KPIs (${[...liveFormattedSet].join(" | ")})`,
        ).toBe(true);
      }

      // Profile & sessions
      if (industry.hasProfile !== false) {
        const profPage = await getJson("_schema?page=profile");
        expect(profPage.status).toBe(200);
        assertSchema("Page", profPage.body, `${industry.id} profile Page`);

        const sessRes = await getJson("_profile/sessions");
        expect(sessRes.status).toBe(200);
        assertSchema("SessionsResponse", sessRes.body, `${industry.id} _profile/sessions`);
      }

      // Context picker
      if (industry.contextPicker) {
        const ctxRes = await getJson("_context");
        expect(ctxRes.status).toBe(200);
        assertSchema("ContextChoices", ctxRes.body, `${industry.id} _context`);
      }

      // Notifications & global search
      const searchRes = await getJson("_search?q=a");
      expect(searchRes.status).toBe(200);
      assertSchema("GlobalSearchResponse", searchRes.body, `${industry.id} _search`);

      if (industry.notifications || (seedA.notifications && seedA.notifications.length > 0)) {
        const notifRes = await getJson("_notifications?unread_only=false");
        expect(notifRes.status).toBe(200);
        assertSchema("NotificationsListResponse", notifRes.body, `${industry.id} _notifications`);
      }

      // Clusters
      for (const cluster of industry.clusters ?? []) {
        const clRes = await getJson(`_schema?page=${encodeURIComponent(cluster.slug)}`);
        expect(clRes.status).toBe(200);
        assertSchema("Page", clRes.body, `${industry.id} cluster ${cluster.slug}`);
      }

      // Custom pages & their blocks
      for (const cp of industry.customPages ?? []) {
        const cpRes = await getJson(`_schema?page=${encodeURIComponent(cp.slug)}`);
        expect(cpRes.status).toBe(200);
        assertSchema("Page", cpRes.body, `${industry.id} customPage ${cp.slug}`);

        for (const w of cp.widgets ?? []) {
          const wRes = await getJson(`_widgets/${encodeURIComponent(w.schema.id)}`);
          expect(wRes.status).toBe(200);
          const defName =
            w.type === "stats" ? "StatsData" : w.type === "chart" ? "ChartWidgetData" : "TableWidgetData";
          assertSchema(defName, wRes.body, `${industry.id} customPage widget ${w.schema.id}`);
        }
        for (const block of cp.blocks) {
          if (block.type === "table") {
            const tblRes = await getJson(
              `_pages/${encodeURIComponent(cp.slug)}/_tables/${encodeURIComponent(block.id)}`,
            );
            expect(tblRes.status).toBe(200);
            assertSchema("Rows", tblRes.body, `${industry.id} customPage table ${cp.slug}/${block.id}`);
          } else if (block.type === "form") {
            const frmRes = await getJson(
              `_pages/${encodeURIComponent(cp.slug)}/_forms/${encodeURIComponent(block.id)}`,
            );
            expect(frmRes.status).toBe(200);
            assertSchema("Record", frmRes.body, `${industry.id} customPage form ${cp.slug}/${block.id}`);
          }
        }
      }

      // Every resource: list, rows, create, view + infolist, edit + record, list-kpis, tab-counts, views, prefs, relations
      for (const res of industry.resources) {
        const listSchema = await getJson(`_schema?page=${encodeURIComponent(res.slug)}`);
        expect(listSchema.status).toBe(200);
        assertSchema("Page", listSchema.body, `${industry.id}/${res.slug} list Page`);

        const rowsRes = await getJson(`_rows/${encodeURIComponent(res.slug)}`);
        expect(rowsRes.status).toBe(200);
        assertSchema("Rows", rowsRes.body, `${industry.id}/${res.slug} Rows`);

        if (res.form && res.can?.create !== false) {
          const createSchema = await getJson(`_schema?page=${encodeURIComponent(`${res.slug}/create`)}`);
          expect(createSchema.status).toBe(200);
          assertSchema("Page", createSchema.body, `${industry.id}/${res.slug} create Page`);
        }

        if (res.listKpis) {
          const kpiRes = await getJson(`_list-kpis/${encodeURIComponent(res.slug)}`);
          expect(kpiRes.status).toBe(200);
          assertSchema("ListKpisData", kpiRes.body, `${industry.id}/${res.slug} ListKpisData`);

          const listPage = listSchema.body as { list_kpis?: { charts?: readonly { id: string }[] } };
          for (const ch of listPage.list_kpis?.charts ?? []) {
            const chartRes = await getJson(`_widgets/${encodeURIComponent(ch.id)}`);
            expect(chartRes.status).toBe(200);
            assertSchema("ChartWidgetData", chartRes.body, `${industry.id}/${res.slug} listKpis chart ${ch.id}`);
          }
        }

        if (res.table.tabs?.some((t) => t.badge)) {
          const tcRes = await getJson(`_tab-counts/${encodeURIComponent(res.slug)}`);
          expect(tcRes.status).toBe(200);
          assertSchema("TabCountsResponse", tcRes.body, `${industry.id}/${res.slug} TabCountsResponse`);
        }

        if (res.table.tabs || res.table.saved_views) {
          const svRes = await getJson(`_views/${encodeURIComponent(res.slug)}`);
          expect(svRes.status).toBe(200);
          assertSchema("SavedViewsListResponse", svRes.body, `${industry.id}/${res.slug} SavedViewsListResponse`);
        }

        if (res.table.customizable) {
          const tpRes = await getJson(`_table-preferences/${encodeURIComponent(res.slug)}`);
          expect(tpRes.status).toBe(200);
          assertSchema("TablePreferencePayload", tpRes.body, `${industry.id}/${res.slug} TablePreferencePayload`);
        }

        for (const field of Object.keys(res.belongsTo ?? {})) {
          if (!field.includes(".")) {
            const optRes = await getJson(`_options/${encodeURIComponent(res.slug)}/${encodeURIComponent(field)}`);
            expect(optRes.status).toBe(200);
            assertSchema("Options", optRes.body, `${industry.id}/${res.slug} options ${field}`);
          }
        }

        const sampleRec = server.db.records(res.slug)[0];
        if (!sampleRec) continue;

        if (res.infolist) {
          const viewSchema = await getJson(
            `_schema?page=${encodeURIComponent(`${res.slug}/${sampleRec._key}`)}`,
          );
          expect(viewSchema.status).toBe(200);
          assertSchema("Page", viewSchema.body, `${industry.id}/${res.slug} view Page`);

          const infoRes = await getJson(
            `_infolist/${encodeURIComponent(res.slug)}/${encodeURIComponent(sampleRec._key)}`,
          );
          expect(infoRes.status).toBe(200);
          assertSchema("InfolistRecord", infoRes.body, `${industry.id}/${res.slug} InfolistRecord`);
        }

        if (res.form && (res.canRecord?.(sampleRec, server.db)?.update ?? res.can?.update ?? true)) {
          const editSchema = await getJson(
            `_schema?page=${encodeURIComponent(`${res.slug}/${sampleRec._key}/edit`)}`,
          );
          expect(editSchema.status).toBe(200);
          assertSchema("Page", editSchema.body, `${industry.id}/${res.slug} edit Page`);

          const recRes = await getJson(
            `_records/${encodeURIComponent(res.slug)}/${encodeURIComponent(sampleRec._key)}`,
          );
          expect(recRes.status).toBe(200);
          assertSchema("Record", recRes.body, `${industry.id}/${res.slug} Record`);
        }

        for (const rel of res.relations ?? []) {
          const relRows = await getJson(
            `_relations/${encodeURIComponent(res.slug)}/${encodeURIComponent(sampleRec._key)}/${encodeURIComponent(rel.schema.name)}/_rows`,
          );
          expect(relRows.status).toBe(200);
          assertSchema("Rows", relRows.body, `${industry.id}/${res.slug} relation ${rel.schema.name} Rows`);
        }
      }
    },
  );
});

describe("mock server behaviour: search, filters, sorting, CRUD, 422, 409, live KPIs, CSV, uploads, AbortSignal", () => {
  function createBehaviorTestIndustry(): DemoIndustryDefinition {
    const statusChoices = [
      { value: "pending", label: "Chờ xử lý" },
      { value: "done", label: "Hoàn tất" },
    ];
    return defineIndustry({
      id: "kiem-thu-may-chu",
      name: "Kiểm thử máy chủ giả",
      shortName: "Kiểm thử",
      description: "Ngành nội bộ phục vụ kiểm thử đơn vị của máy chủ giả.",
      icon: "layers" as const,
      appearance: { palette: "teal" as const, font: "inter" as const, corners: "round" as const },
      me: { id: "1", name: "Trần Minh Khoa", email: "kiem.thu@example.com" },
      navigation: [
        {
          items: [
            { page: "", label: "Tổng quan", icon: "gauge" as const },
            { page: "ho-so", label: "Hồ sơ", icon: "doc" as const },
            { page: "danh-muc", label: "Danh mục", icon: "layers" as const },
          ],
        },
      ],
      dashboard: {
        title: "Tổng quan kiểm thử",
        period: {
          presets: [
            { value: "today", label: "Hôm nay" },
            { value: "30d", label: "30 ngày" },
          ],
          default_period: "30d",
          allow_custom: true,
          allow_compare: true,
          max_days: 365,
        },
        widgets: [
          {
            type: "stats" as const,
            schema: { type: "stats" as const, id: "ft-kpi", span: "full" as const },
            compute: ({ db, period }: { db: { records: (slug: string) => readonly Record<string, unknown>[] }; period: { from: string; to: string } }) => {
              const rows = db
                .records("ho-so")
                .filter((r) => {
                  const day = String(r.scheduled_at ?? "").slice(0, 10);
                  return day >= period.from && day <= period.to;
                });
              const doneRevenue = rows
                .filter((r) => r.status === "done")
                .reduce((s, r) => s + Number(r.fee ?? 0), 0);
              return {
                stats: [
                  { label: "Số hồ sơ", value: rows.length, format: "number" as const },
                  { label: "Doanh thu", value: doneRevenue, format: "money" as const, currency: "VND" },
                ],
              };
            },
          },
        ],
      },
      resources: [
        {
          slug: "khach",
          label: "Khách",
          singularLabel: "khách",
          titleField: "full_name",
          table: {
            columns: [{ type: "text" as const, name: "full_name", label: "Họ tên", searchable: true, sortable: true }],
          },
        },
        {
          slug: "danh-muc",
          label: "Danh mục",
          singularLabel: "danh mục",
          titleField: "name",
          table: {
            csv_export: { filename: "danh-muc.csv", max_rows: 500 },
            csv_import: {
              max_rows: 100,
              max_kb: 256,
              columns: [
                { name: "code", label: "Mã mục", required: true },
                { name: "name", label: "Tên mục", required: true },
                { name: "category", label: "Nhóm", required: true },
                { name: "price", label: "Đơn giá", required: true },
              ],
            },
            columns: [
              { type: "text" as const, name: "code", label: "Mã mục", searchable: true },
              { type: "text" as const, name: "name", label: "Tên mục", searchable: true },
              { type: "money" as const, name: "price", label: "Đơn giá", currency: "VND" },
            ],
          },
          form: {
            sections: [
              {
                fields: [
                  { type: "text" as const, name: "code", label: "Mã mục", required: true },
                  { type: "text" as const, name: "name", label: "Tên mục", required: true },
                  {
                    type: "select" as const,
                    name: "category",
                    label: "Nhóm",
                    required: true,
                    options: [{ value: "chuan", label: "Tiêu chuẩn" }],
                  },
                  { type: "money" as const, name: "price", label: "Đơn giá", required: true, currency: "VND", min: 0 },
                ],
              },
            ],
          },
        },
        {
          slug: "ho-so",
          label: "Hồ sơ",
          singularLabel: "hồ sơ",
          titleField: "code",
          subtitleField: "customer.name",
          conflictCheck: true,
          belongsTo: {
            "customer.name": { resource: "khach", foreignKey: "customer_id", titleField: "full_name" },
            "item.name": { resource: "danh-muc", foreignKey: "item_id", titleField: "name" },
            customer_id: { resource: "khach", titleField: "full_name" },
            item_id: { resource: "danh-muc", titleField: "name" },
          },
          listKpis: {
            spec: {
              items: [
                { id: "hs-done", label: "Đã xong", format: "number" as const, filter_tab: "hoan-tat" },
              ],
            },
            compute: (db: { records: (slug: string) => readonly Record<string, unknown>[] }) => [
              { id: "hs-done", value: db.records("ho-so").filter((r) => r.status === "done").length },
            ],
          },
          tabFilter: {
            "hoan-tat": (r: Record<string, unknown>) => r.status === "done",
          },
          table: {
            quick_view: true,
            soft_deletes: true,
            tabs: [
              { slug: "tat-ca", label: "Tất cả", is_all: true as const, badge: true },
              { slug: "hoan-tat", label: "Hoàn tất", badge: true },
            ],
            columns: [
              { type: "text" as const, name: "code", label: "Mã hồ sơ", searchable: true, sortable: true },
              { type: "text" as const, name: "customer.name", label: "Khách hàng", searchable: true, sortable: true },
              { type: "text" as const, name: "item.name", label: "Hạng mục", searchable: true },
              { type: "date" as const, name: "scheduled_at", label: "Ngày hẹn", format: "datetime" as const, sortable: true },
              { type: "money" as const, name: "fee", label: "Phí", currency: "VND", sortable: true },
              { type: "toggle" as const, name: "is_priority", label: "Ưu tiên", sortable: true },
              {
                type: "badge" as const,
                name: "status",
                label: "Trạng thái",
                options: [
                  { value: "pending", label: "Chờ xử lý", color: "warning" as const },
                  { value: "done", label: "Hoàn tất", color: "success" as const },
                ],
              },
            ],
            filters: [
              { type: "select" as const, name: "status", label: "Trạng thái", options: statusChoices },
              { type: "date_range" as const, name: "scheduled_at", label: "Ngày hẹn" },
            ],
            advanced_filters: [
              { name: "fee", label: "Phí", kind: "money" as const, currency: "VND" },
              { name: "is_priority", label: "Ưu tiên", kind: "boolean" as const },
            ],
            actions: [{ type: "view" as const }, { type: "edit" as const }, { type: "delete" as const }],
          },
          form: {
            sections: [
              {
                fields: [
                  { type: "text" as const, name: "code", label: "Mã hồ sơ", required: true },
                  { type: "select" as const, name: "customer_id", label: "Khách hàng", required: true },
                  { type: "select" as const, name: "item_id", label: "Hạng mục", required: true },
                  { type: "datetime" as const, name: "scheduled_at", label: "Ngày hẹn", required: true },
                  { type: "money" as const, name: "fee", label: "Phí", required: true, currency: "VND", min: 0 },
                  { type: "select" as const, name: "status", label: "Trạng thái", required: true, options: statusChoices },
                  { type: "toggle" as const, name: "is_priority", label: "Ưu tiên", default: false },
                  {
                    type: "file_upload" as const,
                    name: "attachment",
                    label: "Tệp đính kèm",
                    image: true,
                    max_kb: 2048,
                    accept: ["image/png"],
                  },
                ],
              },
            ],
          },
          infolist: {
            sections: [
              {
                title: "Chi tiết",
                entries: [
                  { type: "text" as const, name: "code", label: "Mã hồ sơ" },
                  { type: "text" as const, name: "customer.name", label: "Khách hàng" },
                ],
              },
            ],
          },
          headerActions: [
            { type: "custom" as const, name: "duyet-ho-so", label: "Duyệt hồ sơ", color: "success" as const },
          ],
        },
      ],
      seed: ({ anchorDate }: { anchorDate: string }) => ({
        records: {
          khach: [
            { _key: "1", full_name: "Nguyễn Văn An" },
            { _key: "2", full_name: "Trần Thị Bình" },
            { _key: "3", full_name: "Đặng Minh Châu" },
          ],
          "danh-muc": [
            { _key: "1", code: "DM-01", name: "Khám nội tổng quát", category: "chuan", price: 320_000 },
            { _key: "2", code: "DM-02", name: "Tư vấn chuyên sâu", category: "chuan", price: 450_000 },
          ],
          "ho-so": [
            {
              _key: "1",
              code: "HS-101",
              customer_id: "2",
              item_id: "1",
              scheduled_at: `${anchorDate}T08:30:00+07:00`,
              fee: 320_000,
              status: "done",
              is_priority: true,
            },
            {
              _key: "2",
              code: "HS-102",
              customer_id: "1",
              item_id: "2",
              scheduled_at: `${anchorDate}T10:00:00+07:00`,
              fee: 450_000,
              status: "pending",
              is_priority: false,
            },
            {
              _key: "3",
              code: "HS-103",
              customer_id: "3",
              item_id: "1",
              scheduled_at: "2026-12-15T14:00:00+07:00",
              fee: 320_000,
              status: "done",
              is_priority: true,
            },
          ],
        },
      }),
    });
  }

  it("supports accent-insensitive search, filters, advanced rules, belongs_to sorting, quick-view infolist, and pagination", async () => {
    const server = createIndustryServer(createBehaviorTestIndustry(), { anchorDate: FIXED_ANCHOR_DATE, latencyMs: 0 });
    const base = `https://tinoleaf.tino.page${server.basePath}`;

    // Accent-insensitive search on belongs_to item name ("kham noi" matches "Khám nội tổng quát")
    const searchRes = await server.fetch(`${base}/_rows/ho-so?q=kham%20noi&per_page=10&page=1`);
    expect(searchRes.status).toBe(200);
    const searchRows = (await searchRes.json()) as { total: number; per_page: number; data: Array<Record<string, unknown>> };
    expect(searchRows.total).toBe(2);
    expect(searchRows.per_page).toBe(10);
    expect(searchRows.data.length).toBe(2);

    // Select filter + date_range filter
    const filterRes = await server.fetch(
      `${base}/_rows/ho-so?filter[status]=done&filter[scheduled_at]=2026-12-01..2026-12-22`,
    );
    expect(filterRes.status).toBe(200);
    const filtered = (await filterRes.json()) as { data: Array<{ status: string }> };
    expect(filtered.data.length).toBe(2);
    expect(filtered.data.every((r) => r.status === "done")).toBe(true);

    // Sentence-based FilterQuery (?rules= AND/OR)
    const rulesJson = JSON.stringify({
      match: "all",
      rules: [
        { field: "fee", op: "gte", value: 300_000 },
        { field: "is_priority", op: "eq", value: true },
      ],
    });
    const rulesRes = await server.fetch(`${base}/_rows/ho-so?rules=${encodeURIComponent(rulesJson)}`);
    expect(rulesRes.status).toBe(200);
    const rulesRows = (await rulesRes.json()) as { data: Array<{ fee: number; is_priority: boolean }> };
    expect(rulesRows.data.length).toBe(2);
    expect(rulesRows.data.every((r) => r.fee >= 300_000 && r.is_priority === true)).toBe(true);

    // Sorting on belongs_to column `customer.name` ascending
    const sortAsc = await server.fetch(`${base}/_rows/ho-so?sort=customer.name&dir=asc&per_page=10`);
    expect(sortAsc.status).toBe(200);
    const ascData = ((await sortAsc.json()) as { data: Array<Record<string, string>> }).data;
    expect(ascData.length).toBe(3);
    expect(ascData[0]!["customer.name"]!.localeCompare(ascData[ascData.length - 1]!["customer.name"]!, "vi")).toBeLessThanOrEqual(0);

    // Quick-view `_infolist` emits formatted `MÃ · Tên` title + record actions
    const qvRes = await server.fetch(`${base}/_infolist/ho-so/1`);
    expect(qvRes.status).toBe(200);
    const qvDoc = (await qvRes.json()) as { title?: string; actions?: Array<{ name: string }> };
    assertSchema("InfolistRecord", qvDoc, "quick-view InfolistRecord");
    expect(qvDoc.title).toBe("HS-101 · Trần Thị Bình");
    expect(qvDoc.actions?.map((a) => a.name)).toEqual(["duyet-ho-so"]);
  });

  it("enforces 422 validation errors, 409 optimistic concurrency conflicts, and recalculates dashboard KPIs on CRUD", async () => {
    const server = createIndustryServer(createBehaviorTestIndustry(), { anchorDate: FIXED_ANCHOR_DATE, latencyMs: 0 });
    const base = `https://tinoleaf.tino.page${server.basePath}`;

    const beforeDash = await server.fetch(`${base}/_widgets/ft-kpi?period=today&compare=1`);
    expect(beforeDash.status).toBe(200);
    const beforeStats = (await beforeDash.json()) as { stats: Array<{ value: number }> };
    const initialTodayCount = beforeStats.stats[0]!.value;
    const initialTodayRevenue = beforeStats.stats[1]!.value;

    // 1. Missing required fields -> 422 ValidationError matching JSON Schema
    const badCreate = await server.fetch(`${base}/_records/ho-so`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: "" }),
    });
    expect(badCreate.status).toBe(422);
    assertSchema("ValidationError", await badCreate.json(), "422 missing required fields");

    // 2. Valid create on today with status `done` -> 201 Saved, and dashboard today stats & revenue update live!
    const goodCreate = await server.fetch(`${base}/_records/ho-so`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: "HS-999",
        customer_id: "1",
        item_id: "2",
        scheduled_at: `${FIXED_ANCHOR_DATE}T15:00:00+07:00`,
        fee: 500_000,
        status: "done",
        is_priority: true,
      }),
    });
    expect(goodCreate.status).toBe(201);
    const created = (await goodCreate.json()) as { key: string };
    assertSchema("Saved", created, "201 Saved");

    const afterDash = await server.fetch(`${base}/_widgets/ft-kpi?period=today&compare=1`);
    const afterStats = (await afterDash.json()) as { stats: Array<{ value: number }> };
    expect(afterStats.stats[0]!.value).toBe(initialTodayCount + 1);
    expect(afterStats.stats[1]!.value).toBe(initialTodayRevenue + 500_000);

    // 3. Optimistic concurrency: read version, update once, then send stale version -> 409 RecordConflictError!
    const recGet = await server.fetch(`${base}/_records/ho-so/${created.key}`);
    expect(recGet.status).toBe(200);
    const recDoc = (await recGet.json()) as { version?: string };
    expect(recDoc.version).toMatch(/^v1:[0-9a-f]{32}$/);

    const firstPatch = await server.fetch(`${base}/_records/ho-so/${created.key}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fee: 550_000, _expected_version: recDoc.version }),
    });
    expect(firstPatch.status).toBe(200);

    const stalePatch = await server.fetch(`${base}/_records/ho-so/${created.key}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fee: 600_000, _expected_version: recDoc.version }),
    });
    expect(stalePatch.status).toBe(409);
    assertSchema("RecordConflictError", await stalePatch.json(), "409 RecordConflictError");

    // 4. Soft-delete suppresses quick-view actions, then restore brings record back
    const delRes = await server.fetch(`${base}/_records/ho-so/${created.key}`, { method: "DELETE" });
    expect(delRes.status).toBe(204);

    const trashedQv = await server.fetch(`${base}/_infolist/ho-so/${created.key}`);
    expect(trashedQv.status).toBe(200);
    const trashedQvDoc = (await trashedQv.json()) as { actions?: unknown[] };
    expect(trashedQvDoc.actions).toBeUndefined();

    const restoreRes = await server.fetch(`${base}/_action/ho-so/restore`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key: created.key }),
    });
    expect(restoreRes.status).toBe(200);

    // 5. Invalid dashboard period returns 422
    const badPeriod = await server.fetch(`${base}/_widgets/ft-kpi?period=custom&from=2026-12-20&to=2026-12-10`);
    expect(badPeriod.status).toBe(422);
  });

  it("handles CSV export/import, in-memory file upload placeholder, and AbortSignal cancellation", async () => {
    const server = createIndustryServer(createBehaviorTestIndustry(), { anchorDate: FIXED_ANCHOR_DATE, latencyMs: [90, 120] });
    const base = `https://tinoleaf.tino.page${server.basePath}`;

    const controller = new AbortController();
    const pending = server.fetch(`${base}/_rows/danh-muc`, { signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });

    const fast = createIndustryServer(createBehaviorTestIndustry(), { anchorDate: FIXED_ANCHOR_DATE, latencyMs: 0 });
    const fastBase = `https://tinoleaf.tino.page${fast.basePath}`;

    const csvRes = await fast.fetch(`${fastBase}/_export/danh-muc`);
    expect(csvRes.status).toBe(200);
    const csvBytes = new Uint8Array(await csvRes.arrayBuffer());
    expect([csvBytes[0], csvBytes[1], csvBytes[2]]).toEqual([0xef, 0xbb, 0xbf]);
    const csvText = new TextDecoder().decode(csvBytes);
    expect(csvText).toContain("Mã mục,Tên mục");

    const badCsv = new File(
      ["\uFEFFMã mục,Tên mục,Nhóm,Đơn giá\r\nDM-91,Mục thử,sai_nhom,250000\r\n"],
      "bad.csv",
      { type: "text/csv" },
    );
    const badForm = new FormData();
    badForm.append("file", badCsv);
    const badImp = await fast.fetch(`${fastBase}/_import/danh-muc`, { method: "POST", body: badForm });
    expect(badImp.status).toBe(422);
    assertSchema("CsvImportFailed", await badImp.json(), "422 CsvImportFailed");

    const goodCsv = new File(
      ["\uFEFFMã mục,Tên mục,Nhóm,Đơn giá\r\nDM-92,Khám tư vấn chuyên sâu,chuan,390000\r\n"],
      "good.csv",
      { type: "text/csv" },
    );
    const goodForm = new FormData();
    goodForm.append("file", goodCsv);
    const goodImp = await fast.fetch(`${fastBase}/_import/danh-muc`, { method: "POST", body: goodForm });
    expect(goodImp.status).toBe(200);
    assertSchema("CsvImportResult", await goodImp.json(), "200 CsvImportResult");

    const imgFile = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "xet-nghiem.png", { type: "image/png" });
    const upForm = new FormData();
    upForm.append("file", imgFile);
    const upRes = await fast.fetch(`${fastBase}/_uploads/ho-so/attachment`, { method: "POST", body: upForm });
    expect(upRes.status).toBe(200);
    const upItem = (await upRes.json()) as { value: string; url: string; name: string };
    assertSchema("FileItem", upItem, "200 FileItem");
    expect(upItem.url).toBe("/demo/media/upload-placeholder.svg");
    expect(upItem.name).toBe("xet-nghiem.png");
  });
});

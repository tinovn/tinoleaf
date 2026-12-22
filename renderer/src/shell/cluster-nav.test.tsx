// Cluster navigation (schema v1.12):
// - Sidebar marks the cluster item (`cluster.slug`) active on clustered list/create/edit/view pages.
// - Sub-navigation renders one `<nav aria-label={cluster.label}>` with desktop section headers + links
//   (`aria-current="page"` on the open resource) and narrow-screen SelectInput ("Mục trong {label}") that navigates.
// - Breadcrumbs prepend "{cluster.label}" linking to the cluster root before the resource item.
// - `page.kind === "cluster"` redirects immediately with `replace: true` to the first item and shows skeleton while waiting.
// - Pages without `cluster` remain unchanged, and clustered pages pass axe WCAG 2.2 AA in light and dark modes.
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { InfolistRecord, Page, RecordData, Rows } from "../schema";
import { fixture, json, renderPanel, type Route } from "../test-utils/render-panel";

interface AxeViolation {
  id: string;
  impact?: string | null;
  help: string;
  nodes: Array<{ target: string[] }>;
}

interface AxeRunner {
  run(
    context: Document | Element,
    options?: { runOnly?: { type: "tag"; values: string[] }; rules?: Record<string, { enabled: boolean }> },
  ): Promise<{ violations: AxeViolation[] }>;
}

const req = createRequire(resolve(process.cwd(), "package.json"));
const axe = createRequire(req.resolve("@axe-core/playwright"))("axe-core") as AxeRunner;
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function expectNoAxeViolations(root: Element, name: string) {
  const results = await axe.run(root, {
    runOnly: { type: "tag", values: WCAG_TAGS },
    rules: { "color-contrast": { enabled: false } },
  });
  const summary = results.violations.map(
    (v) => `${v.id} (${v.impact ?? "unknown"}): ${v.help} [${v.nodes.map((n) => n.target.join(" ")).join(" | ")}]`,
  );
  expect(summary, `${name}:\n${summary.join("\n")}`).toEqual([]);
}

function tagRows(): Rows {
  return {
    current_page: 1,
    data: [{ _key: "1", _can: { view: false, update: true, delete: true }, name: "Bán chạy" }],
    from: 1,
    to: 1,
    last_page: 1,
    per_page: 25,
    total: 1,
  };
}

function staffRows(): Rows {
  return {
    current_page: 1,
    data: [{ _key: "10", _can: { view: false, update: false, delete: false }, name: "Trần Thu Hà" }],
    from: 1,
    to: 1,
    last_page: 1,
    per_page: 25,
    total: 1,
  };
}

function makeStaffPage(tagsPage: Page): Page {
  return {
    ...structuredClone(tagsPage),
    page: {
      kind: "list",
      title: "Nhân viên",
      resource: { slug: "staff", label: "Nhân viên", singular_label: "nhân viên" },
      can: { create: false, update: false, delete: false },
    },
    table: {
      columns: [{ type: "text", name: "name", label: "Họ tên", sortable: true, searchable: true }],
      default_sort: { column: "name", direction: "asc" },
    },
  };
}

function makeTagEditPage(tagsPage: Page): Page {
  return {
    ...structuredClone(tagsPage),
    page: {
      kind: "edit",
      title: "Bán chạy",
      resource: { slug: "categories", label: "Danh mục", singular_label: "danh mục" },
      record_key: "1",
      can: { create: true, update: true, delete: true },
    },
    table: undefined,
    form: {
      sections: [
        {
          fields: [{ type: "text", name: "name", label: "Tên", required: true }],
        },
      ],
    },
  };
}

function makeTagViewPage(tagsPage: Page): Page {
  return {
    ...structuredClone(tagsPage),
    page: {
      kind: "view",
      title: "Bán chạy",
      resource: { slug: "categories", label: "Danh mục", singular_label: "danh mục" },
      record_key: "1",
      can: { create: true, update: true, delete: true },
    },
    table: undefined,
    infolist: {
      sections: [
        {
          title: "Thông tin danh mục",
          entries: [{ type: "text", name: "name", label: "Tên" }],
        },
      ],
    },
  };
}

function clusterRoutes(extra: Route[] = []): Route[] {
  const tagsPage = structuredClone(fixture("page.shop-categories-list-in-cluster")) as Page;
  const rootPage = structuredClone(fixture("page.shop-cluster-root")) as Page;
  const staffPage = makeStaffPage(tagsPage);
  const tagEditPage = makeTagEditPage(tagsPage);
  const tagViewPage = makeTagViewPage(tagsPage);
  const tagRecord: RecordData = {
    key: "1",
    data: { name: "Bán chạy" },
    can: { update: true, delete: true },
  };
  const tagInfolist: InfolistRecord = {
    key: "1",
    data: { name: "Bán chạy" },
    can: { update: true, delete: true },
  };

  return [
    ...extra,
    (req) => {
      if (req.method !== "GET" || req.url.pathname !== "/admin/_schema") return undefined;
      const page = req.url.searchParams.get("page");
      if (page === "cai-dat") return json(rootPage);
      if (page === "categories") return json(tagsPage);
      if (page === "staff") return json(staffPage);
      if (page === "categories/1/edit") return json(tagEditPage);
      if (page === "categories/1") return json(tagViewPage);
      return undefined;
    },
    (req) => (req.url.pathname === "/admin/_rows/categories" ? json(tagRows()) : undefined),
    (req) => (req.url.pathname === "/admin/_rows/staff" ? json(staffRows()) : undefined),
    (req) => (req.url.pathname === "/admin/_records/categories/1" ? json(tagRecord) : undefined),
    (req) => (req.url.pathname === "/admin/_infolist/categories/1" ? json(tagInfolist) : undefined),
  ];
}

afterEach(() => {
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
  document.documentElement.lang = "";
  vi.restoreAllMocks();
});

describe("menu cluster navigation", () => {
  it("highlights the cluster item in the sidebar and renders left-column sections with aria-current", async () => {
    const user = userEvent.setup();
    const { router } = renderPanel("/admin/categories", clusterRoutes());

    expect(await screen.findByText("Bán chạy")).toBeTruthy();

    // Main sidebar highlights "Cài đặt" by cluster.slug; individual items do not appear in the sidebar.
    const mainNav = screen.getByRole("navigation", { name: "Menu chính" });
    const clusterLink = within(mainNav).getByRole("link", { name: "Cài đặt" });
    expect(clusterLink.getAttribute("href")).toBe("/admin/cai-dat");
    expect(clusterLink.getAttribute("aria-current")).toBe("page");
    expect(within(mainNav).queryByRole("link", { name: "Danh mục" })).toBeNull();
    expect(within(mainNav).queryByRole("link", { name: "Nhân viên" })).toBeNull();

    // Cluster sub-navigation renders section headers and marks the active resource with aria-current="page".
    const clusterNav = screen.getByRole("navigation", { name: "Cài đặt" });
    expect(within(clusterNav).getByText("Hàng hoá")).toBeTruthy();
    expect(within(clusterNav).getByText("Cửa hàng")).toBeTruthy();

    const tagsLink = within(clusterNav).getByRole("link", { name: "Danh mục" });
    const staffLink = within(clusterNav).getByRole("link", { name: "Nhân viên" });
    expect(tagsLink.getAttribute("href")).toBe("/admin/categories");
    expect(tagsLink.getAttribute("aria-current")).toBe("page");
    expect(staffLink.getAttribute("href")).toBe("/admin/staff");
    expect(staffLink.getAttribute("aria-current")).toBeNull();

    // Clicking "Nhân viên" switches via SPA router, moves aria-current, and keeps sidebar highlighted on "Cài đặt".
    await user.click(staffLink);
    await waitFor(() => expect(router.current()).toBe("/admin/staff"));
    expect(await screen.findByRole("cell", { name: "Trần Thu Hà" })).toBeTruthy();

    expect(within(mainNav).getByRole("link", { name: "Cài đặt" }).getAttribute("aria-current")).toBe("page");
    const updatedClusterNav = screen.getByRole("navigation", { name: "Cài đặt" });
    expect(within(updatedClusterNav).getByRole("link", { name: "Nhân viên" }).getAttribute("aria-current")).toBe("page");
    expect(within(updatedClusterNav).getByRole("link", { name: "Danh mục" }).getAttribute("aria-current")).toBeNull();
  });

  it("navigates via the narrow-screen select control with screen-reader label in vi and en", async () => {
    const user = userEvent.setup();
    const { router } = renderPanel("/admin/categories", clusterRoutes());

    expect(await screen.findByText("Bán chạy")).toBeTruthy();

    const clusterNav = screen.getByRole("navigation", { name: "Cài đặt" });
    const select = within(clusterNav).getByRole("combobox", { name: "Mục trong Cài đặt" }) as HTMLSelectElement;
    expect(select.value).toBe("categories");

    await user.selectOptions(select, "staff");
    await waitFor(() => expect(router.current()).toBe("/admin/staff"));
    expect(await screen.findByRole("cell", { name: "Trần Thu Hà" })).toBeTruthy();
    expect((screen.getByRole("combobox", { name: "Mục trong Cài đặt" }) as HTMLSelectElement).value).toBe("staff");

    // Switching to English updates the accessible label without reload.
    const langGroup = screen.getByRole("tablist", { name: "Ngôn ngữ" });
    await user.click(within(langGroup).getByRole("tab", { name: "English" }));
    expect(await screen.findByRole("combobox", { name: "Items in Cài đặt" })).toBeTruthy();
  });

  it("prepends the cluster item to breadcrumbs on list, edit, and view pages", async () => {
    const listView = renderPanel("/admin/categories", clusterRoutes());
    expect(await screen.findByText("Bán chạy")).toBeTruthy();
    const listCrumbs = screen.getByRole("navigation", { name: "Vị trí trang" });
    const listClusterLink = within(listCrumbs).getByRole("link", { name: "Cài đặt" });
    expect(listClusterLink.getAttribute("href")).toBe("/admin/cai-dat");
    expect(within(listCrumbs).getByText("Danh mục").getAttribute("aria-current")).toBe("page");
    listView.unmount();

    const editView = renderPanel("/admin/categories/1/edit", clusterRoutes());
    expect(await screen.findByDisplayValue("Bán chạy")).toBeTruthy();
    const editCrumbs = screen.getByRole("navigation", { name: "Vị trí trang" });
    expect(within(editCrumbs).getByRole("link", { name: "Cài đặt" }).getAttribute("href")).toBe("/admin/cai-dat");
    expect(within(editCrumbs).getByRole("link", { name: "Danh mục" }).getAttribute("href")).toBe("/admin/categories");
    expect(within(editCrumbs).getByText("Bán chạy").getAttribute("aria-current")).toBe("page");
    const editMainNav = screen.getByRole("navigation", { name: "Menu chính" });
    expect(within(editMainNav).getByRole("link", { name: "Cài đặt" }).getAttribute("aria-current")).toBe("page");
    editView.unmount();

    renderPanel("/admin/categories/1", clusterRoutes());
    expect(await screen.findByText("Thông tin danh mục")).toBeTruthy();
    const viewCrumbs = screen.getByRole("navigation", { name: "Vị trí trang" });
    expect(within(viewCrumbs).getByRole("link", { name: "Cài đặt" }).getAttribute("href")).toBe("/admin/cai-dat");
    expect(within(viewCrumbs).getByRole("link", { name: "Danh mục" }).getAttribute("href")).toBe("/admin/categories");
    expect(within(viewCrumbs).getByText("Bán chạy").getAttribute("aria-current")).toBe("page");
  });

  it("redirects page.kind=cluster with replace to the first section item and shows skeleton while waiting", async () => {
    const replaceSpy = vi.spyOn(window.history, "replaceState");
    const pushSpy = vi.spyOn(window.history, "pushState");
    const { router } = renderPanel("/admin/cai-dat", clusterRoutes());

    // Loading skeleton is shown while schema resolves and redirects.
    expect(screen.getByRole("status", { name: "Đang tải" })).toBeTruthy();

    await waitFor(() => expect(router.current()).toBe("/admin/categories"));
    expect(await screen.findByText("Bán chạy")).toBeTruthy();
    expect(replaceSpy).toHaveBeenCalledWith(null, "", "/admin/categories");
    expect(pushSpy).not.toHaveBeenCalled();
  });

  it("shows the existing not-found state when a cluster root returns 404", async () => {
    const notFoundRoute: Route = (req) =>
      req.url.pathname === "/admin/_schema" && req.url.searchParams.get("page") === "cai-dat"
        ? json({ message: "Not Found" }, 404)
        : undefined;

    renderPanel("/admin/cai-dat", [notFoundRoute]);
    expect(await screen.findByText("Không tìm thấy trang")).toBeTruthy();
  });

  it("leaves pages without a cluster unchanged", async () => {
    renderPanel("/admin/products");
    expect(await screen.findByText("Croissant bơ")).toBeTruthy();

    const mainNav = screen.getByRole("navigation", { name: "Menu chính" });
    expect(within(mainNav).getByRole("link", { name: "Sản phẩm" }).getAttribute("aria-current")).toBe("page");
    expect(screen.queryByRole("navigation", { name: "Cài đặt" })).toBeNull();
    expect(screen.queryByRole("navigation", { name: "Vị trí trang" })).toBeNull();
  });

  it("passes axe WCAG 2.2 AA on clustered pages in light and dark modes", async () => {
    const user = userEvent.setup();
    const view = renderPanel("/admin/categories", clusterRoutes());
    expect(await screen.findByText("Bán chạy")).toBeTruthy();

    await expectNoAxeViolations(view.container, "Clustered list page (light)");

    await user.click(screen.getByRole("button", { name: "Chuyển sang giao diện tối" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    await expectNoAxeViolations(view.container, "Clustered list page (dark)");
  }, 15_000);
});

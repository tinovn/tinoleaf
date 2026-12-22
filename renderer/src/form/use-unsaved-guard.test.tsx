// Unit tests for all 7 leave-guard situations, Coordinator §6.4 account/working-context switch & CSRF recovery,
// AbortController cancellation on in-flight uploads, 409 ConflictDialog continuity, and CustomPage multi-form coalescing.
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Boot } from "../schema";
import { boot, fixture, json, renderPanel, type Route } from "../test-utils/render-panel";

const createSchemaRoute = (overrides: Record<string, unknown> = {}): Route => (req) => {
  if (req.url.pathname !== "/admin/_schema" || req.url.searchParams.get("page") !== "products/create") return;
  const page = fixture("page.shop-products-create") as Record<string, unknown>;
  page.form = {
    sections: [
      {
        title: "Thông tin",
        fields: [
          { type: "text", name: "name", label: "Tên sản phẩm", required: true, max_length: 120 },
          {
            type: "file_upload",
            name: "image_path",
            label: "Ảnh đại diện",
            image: true,
            max_kb: 2048,
            accept: ["image/png"],
          },
        ],
      },
    ],
    ...overrides,
  };
  return json(page);
};

describe("useUnsavedGuard — 7 situations & session integrity (v1.20)", () => {
  it("(1) clean form or no_unsaved_warning=true leaves immediately; dirty form prompts on SPA link & Cancel", async () => {
    const user = userEvent.setup();
    const { router, unmount } = renderPanel("/admin/products/create", [createSchemaRoute()]);

    // Clean form: clicking Cancel leaves immediately without dialog.
    const cancelBtn = await screen.findByRole("button", { name: "Huỷ" });
    await user.click(cancelBtn);
    await waitFor(() => expect(router.current()).toBe("/admin/products"));
    expect(screen.queryByRole("dialog")).toBeNull();
    unmount();

    // Dirty form: clicking Cancel opens leave dialog; Stay keeps URL & data; Discard navigates.
    const second = renderPanel("/admin/products/create", [createSchemaRoute()]);
    const nameInput = await screen.findByRole("textbox", { name: "Tên sản phẩm" });
    await user.type(nameInput, "Bánh kem");
    await user.click(screen.getByRole("button", { name: "Huỷ" }));

    const dialog = await screen.findByRole("dialog", { name: "Rời trang khi chưa lưu?" });
    expect(dialog.textContent).toContain("Các thay đổi bạn vừa nhập chưa được lưu");
    await user.click(within(dialog).getByRole("button", { name: "Ở lại tiếp tục sửa" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(second.router.current()).toBe("/admin/products/create");
    expect(nameInput).toHaveProperty("value", "Bánh kem");

    await user.click(screen.getByRole("button", { name: "Huỷ" }));
    const dialog2 = await screen.findByRole("dialog", { name: "Rời trang khi chưa lưu?" });
    await user.click(within(dialog2).getByRole("button", { name: "Bỏ thay đổi và rời trang" }));
    await waitFor(() => expect(second.router.current()).toBe("/admin/products"));
    second.unmount();

    // Opt-out `no_unsaved_warning: true`: leaves immediately even when dirty.
    const third = renderPanel("/admin/products/create", [createSchemaRoute({ no_unsaved_warning: true })]);
    const nameOptOut = await screen.findByRole("textbox", { name: "Tên sản phẩm" });
    await user.type(nameOptOut, "Bánh nháp");
    await user.click(screen.getByRole("button", { name: "Huỷ" }));
    await waitFor(() => expect(third.router.current()).toBe("/admin/products"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("(2) & (3) guards browser Back popstate and attaches beforeunload only while dirty", async () => {
    const user = userEvent.setup();
    const { router } = renderPanel("/admin/products", [createSchemaRoute()]);
    await screen.findByRole("searchbox");
    act(() => router.navigate("/admin/products/create"));
    const nameInput = await screen.findByRole("textbox", { name: "Tên sản phẩm" });

    // Clean: beforeunload is NOT prevented.
    const cleanEv = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(cleanEv);
    expect(cleanEv.defaultPrevented).toBe(false);

    // Dirty: beforeunload IS prevented.
    await user.type(nameInput, "A");
    const dirtyEv = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(dirtyEv);
    expect(dirtyEv.defaultPrevented).toBe(true);

    // Browser Back while dirty -> dialog opens -> Stay keeps form -> Back again -> Discard navigates to /admin/products.
    act(() => window.history.back());
    const stayDialog = await screen.findByRole("dialog", { name: "Rời trang khi chưa lưu?" });
    await user.click(within(stayDialog).getByRole("button", { name: "Ở lại tiếp tục sửa" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(router.current()).toBe("/admin/products/create");
    expect(nameInput).toHaveProperty("value", "A");

    // Clearing back to "" clears dirty and detaches beforeunload!
    await user.clear(nameInput);
    const clearedEv = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(clearedEv);
    expect(clearedEv.defaultPrevented).toBe(false);

    await user.type(nameInput, "B");
    act(() => window.history.back());
    const leaveDialog = await screen.findByRole("dialog", { name: "Rời trang khi chưa lưu?" });
    await user.click(within(leaveDialog).getByRole("button", { name: "Bỏ thay đổi và rời trang" }));
    await waitFor(() => expect(router.current()).toBe("/admin/products"));
  });

  it("(4) 401 on dirty form recovers on window focus for same user, or locks Save if account or working context changed", async () => {
    const user = userEvent.setup();
    let sessionState: "user1" | "expired" | "user2" = "user1";
    let activeStore = "quan-1";

    const contextBoot: Boot = {
      ...boot,
      panel: {
        ...boot.panel,
        context_picker: { label: "Cửa hàng", endpoint: "/shop/working-store" },
      },
    };

    const sessionRoutes: Route = (req) => {
      if (req.url.pathname === "/shop/working-store" && req.method === "GET") {
        return json({
          value: activeStore,
          all_label: "Tất cả",
          options: [
            { value: "quan-1", label: "Quận 1" },
            { value: "quan-3", label: "Quận 3" },
          ],
        });
      }
      if (req.url.pathname === "/admin/_schema") {
        const page = fixture("page.shop-products-edit") as { panel: Record<string, unknown>; page: { record_key: string } };
        page.panel.context_picker = { label: "Cửa hàng", endpoint: "/shop/working-store" };
        page.page.record_key = "1";
        return json(page);
      }
      if (req.url.pathname === "/admin/_me") {
        if (sessionState === "expired") return json({ message: "Unauthenticated." }, 401);
        if (sessionState === "user2") return json({ id: "99", name: "Lan", email: "lan@example.com" });
        return json(fixture("me.admin"));
      }
      if (req.method === "PATCH" && req.url.pathname === "/admin/_records/products/1") {
        return json({ key: "1" });
      }
      return undefined;
    };

    // Sub-case A: 401 -> same user + same context on focus -> hides banner -> Save succeeds; then context changes -> locks Save!
    const first = renderPanel("/admin/products/1/edit", [sessionRoutes], contextBoot);
    const nameInput = await screen.findByDisplayValue("Bánh kem dâu 20 cm");
    await user.type(nameInput, " mới");

    sessionState = "expired";
    await user.click(screen.getByRole("button", { name: "Lưu" }));
    const expiredBanner = await screen.findByRole("alert");
    expect(expiredBanner.textContent).toContain("Phiên đăng nhập đã hết");
    expect(within(expiredBanner).getByRole("link", { name: "Mở trang đăng nhập ở tab mới" }).getAttribute("target")).toBe("_blank");
    expect(within(expiredBanner).getByRole("button", { name: "Bỏ thay đổi và đăng nhập lại" })).toBeTruthy();

    // Re-authenticated as same user in same store in another tab -> focus recovers cleanly!
    sessionState = "user1";
    act(() => window.dispatchEvent(new Event("focus")));
    await waitFor(() => expect(screen.queryByText("Phiên đăng nhập đã hết")).toBeNull());

    // Now simulate context switch in another tab (`quan-1` -> `quan-3`) and focus!
    activeStore = "quan-3";
    act(() => window.dispatchEvent(new Event("focus")));
    const ctxAlert = await screen.findByRole("alert");
    expect(ctxAlert.textContent).toContain("Ngữ cảnh làm việc đã thay đổi");
    expect(within(ctxAlert).getByRole("button", { name: "Tải lại trang" })).toBeTruthy();
    expect((screen.getByRole("button", { name: "Lưu" }) as HTMLButtonElement).disabled).toBe(true);
    expect(first.sent("PATCH", "_records/products/1")).toHaveLength(0);
    first.unmount();

    // Sub-case B: 401 -> different user signs in on another tab -> locks Save with account-changed banner & reload button!
    sessionState = "user1";
    activeStore = "quan-1";
    const second = renderPanel("/admin/products/1/edit", [sessionRoutes], contextBoot);
    const name2 = await screen.findByDisplayValue("Bánh kem dâu 20 cm");
    await user.type(name2, " khác");
    sessionState = "expired";
    await user.click(screen.getByRole("button", { name: "Lưu" }));
    await screen.findByText("Phiên đăng nhập đã hết");

    sessionState = "user2";
    act(() => window.dispatchEvent(new Event("focus")));
    const acctAlert = await screen.findByRole("alert");
    expect(acctAlert.textContent).toContain("Phiên đăng nhập đã chuyển sang tài khoản khác");
    expect(within(acctAlert).getByRole("button", { name: "Tải lại trang" })).toBeTruthy();
    expect((screen.getByRole("button", { name: "Lưu" }) as HTMLButtonElement).disabled).toBe(true);
    expect(second.sent("PATCH", "_records/products/1")).toHaveLength(0);
  });

  it("(5) 409 ConflictDialog keeps leave guard active until user reloads server version or overwrites", async () => {
    const user = userEvent.setup();
    let allowOverwrite = false;
    const conflictRoute: Route = (req) => {
      if (req.url.pathname === "/admin/_records/products/1" && req.method === "GET") {
        const rec = fixture("record.shop-product") as Record<string, unknown>;
        return json({ ...rec, version: "v1:00000000000000000000000000000001" });
      }
      if (req.url.pathname === "/admin/_records/products/1" && req.method === "PATCH") {
        if (!allowOverwrite) {
          return json(
            {
              message: "Conflict",
              current_version: "v1:00000000000000000000000000000002",
              current_data: { ...(fixture("record.shop-product") as { data: Record<string, unknown> }).data, name: "Bánh máy chủ" },
            },
            409,
          );
        }
        return json({ key: "1" });
      }
      return undefined;
    };

    const { router } = renderPanel("/admin/products/1/edit", [conflictRoute]);
    const nameInput = await screen.findByDisplayValue("Bánh kem dâu 20 cm");
    await user.clear(nameInput);
    await user.type(nameInput, "Bánh của tôi");
    await user.click(screen.getByRole("button", { name: "Lưu" }));

    const conflictDialog = await screen.findByRole("dialog", { name: "Phát hiện thay đổi mới trên máy chủ" });
    // Guard is STILL active while ConflictDialog is open.
    const whileOpenEv = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(whileOpenEv);
    expect(whileOpenEv.defaultPrevented).toBe(true);

    // Clicking "Quay lại biểu mẫu" keeps guard active.
    await user.click(within(conflictDialog).getByRole("button", { name: "Quay lại biểu mẫu" }));
    const afterBackEv = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(afterBackEv);
    expect(afterBackEv.defaultPrevented).toBe(true);

    // Re-open conflict dialog and click "Tải bản mới trên máy chủ" -> baseline updates -> guard turns OFF!
    await user.click(screen.getByRole("button", { name: "Xem đối chiếu" }));
    const conflictDialog2 = await screen.findByRole("dialog", { name: "Phát hiện thay đổi mới trên máy chủ" });
    await user.click(within(conflictDialog2).getByRole("button", { name: "Tải bản mới trên máy chủ" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const afterReloadEv = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(afterReloadEv);
    expect(afterReloadEv.defaultPrevented).toBe(false);

    // Edit again, trigger 409, and click "Ghi đè thay đổi của tôi" -> PATCH succeeds -> guard turns OFF and navigates cleanly!
    await user.type(screen.getByRole("textbox", { name: "Tên sản phẩm" }), "!");
    await user.click(screen.getByRole("button", { name: "Lưu" }));
    const conflictDialog3 = await screen.findByRole("dialog", { name: "Phát hiện thay đổi mới trên máy chủ" });
    allowOverwrite = true;
    await user.click(within(conflictDialog3).getByRole("button", { name: "Ghi đè thay đổi của tôi" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    act(() => router.navigate("/admin/products"));
    await waitFor(() => expect(router.current()).toBe("/admin/products"));
  });

  it("(6) in-flight file upload activates leave guard with upload warning and aborts AbortSignal on confirmed leave", async () => {
    const user = userEvent.setup();
    let capturedSignal: AbortSignal | null = null;
    const origFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), "http://panel.test");
      if (url.pathname === "/admin/_me") return json(fixture("me.admin"));
      if (url.pathname === "/admin/_schema") {
        const page = url.searchParams.get("page");
        if (page === "products/create") {
          const body = fixture("page.shop-products-create") as Record<string, unknown>;
          body.form = {
            sections: [
              {
                title: "Tệp",
                fields: [
                  {
                    type: "file_upload",
                    name: "image_path",
                    label: "Ảnh đại diện",
                    image: true,
                    max_kb: 2048,
                    accept: ["image/png"],
                  },
                ],
              },
            ],
          };
          return json(body);
        }
        return json(fixture("page.shop-products-list"));
      }
      if (url.pathname === "/admin/_rows/products") return json(fixture("rows.shop-products"));
      if (url.pathname === "/admin/_uploads/products/image_path" && init?.method === "POST") {
        capturedSignal = init.signal ?? null;
        return new Promise<Response>(() => {});
      }
      return json({ message: "Not Found" }, 404);
    });

    const { createApiClient } = await import("../api/client");
    const { createQueryClient } = await import("../api/queries");
    const { createSessionGuard } = await import("../api/session-guard");
    const { App } = await import("../app");
    const { createRouter, goToLogin } = await import("../router");
    const { render } = await import("@testing-library/react");

    window.history.replaceState(null, "", "/admin/products/create");
    const router = createRouter();
    const api = createApiClient({
      base: "/admin",
      guard: createSessionGuard({ reload: () => {}, toLogin: () => goToLogin(router, "/admin") }),
      fetch: origFetch as unknown as typeof globalThis.fetch,
      cookie: () => "XSRF-TOKEN=t",
    });
    render(<App boot={boot} router={router} api={api} queryClient={createQueryClient()} />);

    const fileInput = (await screen.findByLabelText("Ảnh đại diện")) as HTMLInputElement;
    fireEvent.change(fileInput, {
      target: { files: [new File([new Uint8Array(128)], "anh.png", { type: "image/png" })] },
    });

    await screen.findByRole("progressbar", { name: "Đang tải tệp anh.png" });
    expect(capturedSignal).not.toBeNull();
    expect(capturedSignal!.aborted).toBe(false);

    // Try to cancel/leave while upload is in progress (no text field touched!).
    await user.click(screen.getByRole("button", { name: "Huỷ" }));
    const dialog = await screen.findByRole("dialog", { name: "Rời trang khi chưa lưu?" });
    expect(dialog.textContent).toContain("Tệp đang tải lên dở sẽ bị huỷ");

    await user.click(within(dialog).getByRole("button", { name: "Bỏ thay đổi và rời trang" }));
    expect(capturedSignal!.aborted).toBe(true);
    await waitFor(() => expect(router.current()).toBe("/admin/products"));
  });

  it("coalesces leave dialog across multiple dirty CustomFormBlocks on one CustomPage without floating SaveBar", async () => {
    const user = userEvent.setup();
    const customPageRoutes: Route = (req) => {
      if (req.url.pathname === "/admin/_schema" && req.url.searchParams.get("page") === "shift-ops") {
        return json({
          schema: 1,
          panel: boot.panel,
          navigation: [{ label: "Quản lý", items: [{ label: "Sản phẩm", page: "products" }] }],
          page: { kind: "custom", title: "Ca trực", can: {} },
          blocks: [
            {
              type: "form",
              id: "form-a",
              title: "Khối A",
              can_save: true,
              form: { sections: [{ fields: [{ type: "text", name: "note_a", label: "Ghi chú A" }] }] },
            },
            {
              type: "form",
              id: "form-b",
              title: "Khối B",
              can_save: true,
              form: { sections: [{ fields: [{ type: "text", name: "note_b", label: "Ghi chú B" }] }] },
            },
          ],
        });
      }
      if (req.url.pathname === "/admin/_pages/shift-ops/_forms/form-a") {
        return json({ key: "form-a", data: { note_a: null }, can: {} });
      }
      if (req.url.pathname === "/admin/_pages/shift-ops/_forms/form-b") {
        return json({ key: "form-b", data: { note_b: null }, can: {} });
      }
      return undefined;
    };

    const { container, router } = renderPanel("/admin/shift-ops", [customPageRoutes]);
    const inputA = await screen.findByRole("textbox", { name: "Ghi chú A" });
    const inputB = await screen.findByRole("textbox", { name: "Ghi chú B" });
    await user.type(inputA, "Ca sáng");
    await user.type(inputB, "Ca chiều");

    // CustomFormBlock never renders a floating SaveBar.
    expect(container.querySelector('[data-save-bar="floating"]')).toBeNull();

    // Navigating away opens ONLY ONE confirmation dialog and leaves in one confirmation.
    await user.click(screen.getByRole("link", { name: "Sản phẩm" }));
    const dialogs = await screen.findAllByRole("dialog", { name: "Rời trang khi chưa lưu?" });
    expect(dialogs).toHaveLength(1);
    await user.click(within(dialogs[0]!).getByRole("button", { name: "Bỏ thay đổi và rời trang" }));
    await waitFor(() => expect(router.current()).toBe("/admin/products"));
  });

  it("asks before sign-out on a dirty form, keeps guard if logout fails, and navigates once without second prompt on success", async () => {
    const user = userEvent.setup();
    let logoutStatus = 500;
    const logoutRoute: Route = (req) => {
      if (req.method === "POST" && req.url.pathname === "/admin/_logout") {
        return logoutStatus === 204 ? new Response(null, { status: 204 }) : json({ message: "Server Error" }, 500);
      }
      return undefined;
    };

    const { router, sent } = renderPanel("/admin/products/create", [createSchemaRoute(), logoutRoute]);
    const nameInput = await screen.findByRole("textbox", { name: "Tên sản phẩm" });
    await user.type(nameInput, "Bánh đang sửa");

    // 1. Click Account -> Đăng xuất -> dialog opens BEFORE any POST /admin/_logout!
    await user.click(screen.getByRole("button", { name: /^Tài khoản/ }));
    await user.click(await screen.findByRole("menuitem", { name: "Đăng xuất" }));
    const stayDialog = await screen.findByRole("dialog", { name: "Rời trang khi chưa lưu?" });
    expect(sent("POST", "_logout")).toHaveLength(0);

    // Choose Stay -> session stays alive, zero _logout requests sent, typed value intact!
    await user.click(within(stayDialog).getByRole("button", { name: "Ở lại tiếp tục sửa" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(sent("POST", "_logout")).toHaveLength(0);
    expect(router.current()).toBe("/admin/products/create");
    expect(nameInput).toHaveProperty("value", "Bánh đang sửa");

    // 2. Choose Discard when _logout fails (500) -> stays on form AND leave guard remains active!
    await user.click(screen.getByRole("button", { name: /^Tài khoản/ }));
    await user.click(await screen.findByRole("menuitem", { name: "Đăng xuất" }));
    const failDialog = await screen.findByRole("dialog", { name: "Rời trang khi chưa lưu?" });
    await user.click(within(failDialog).getByRole("button", { name: "Bỏ thay đổi và rời trang" }));
    await screen.findByText("Chưa đăng xuất được. Thử lại sau ít phút.");
    expect(sent("POST", "_logout")).toHaveLength(1);
    expect(router.current()).toBe("/admin/products/create");

    // Verify leave guard is STILL active after failed logout!
    await user.click(screen.getByRole("button", { name: "Huỷ" }));
    const guardStillOn = await screen.findByRole("dialog", { name: "Rời trang khi chưa lưu?" });
    await user.click(within(guardStillOn).getByRole("button", { name: "Ở lại tiếp tục sửa" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    // 3. Choose Discard when _logout succeeds (204) -> logs out and navigates straight to /admin/login without second dialog!
    logoutStatus = 204;
    await user.click(screen.getByRole("button", { name: /^Tài khoản/ }));
    await user.click(await screen.findByRole("menuitem", { name: "Đăng xuất" }));
    const okDialog = await screen.findByRole("dialog", { name: "Rời trang khi chưa lưu?" });
    await user.click(within(okDialog).getByRole("button", { name: "Bỏ thay đổi và rời trang" }));
    await waitFor(() => expect(router.current()).toBe("/admin/login"));
    expect(sent("POST", "_logout")).toHaveLength(2);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("asks before ContextPicker switch on dirty form, reloads edit & create forms (including dependent options) for the new store, and re-arms leave guard", async () => {
    const user = userEvent.setup();
    let activeStore: string | null = "quan-1";
    const contextBoot: Boot = {
      ...boot,
      panel: {
        ...boot.panel,
        context_picker: { label: "Cửa hàng làm việc", endpoint: "/shop/working-store" },
      },
    };

    const storeRoutes: Route = (req) => {
      if (req.url.pathname === "/shop/working-store" && req.method === "GET") {
        return json({
          value: activeStore,
          all_label: "Tất cả cửa hàng",
          options: [
            { value: "quan-1", label: "Cửa hàng Quận 1" },
            { value: "quan-3", label: "Cửa hàng Quận 3" },
          ],
        });
      }
      if (req.url.pathname === "/shop/working-store" && req.method === "PUT") {
        activeStore = (req.body as { value: string | null }).value;
        return new Response(null, { status: 204 });
      }
      if (req.url.pathname === "/admin/_schema") {
        const pageParam = req.url.searchParams.get("page");
        if (pageParam === "products/create") {
          const page = fixture("page.shop-products-create") as {
            panel: Record<string, unknown>;
            form: Record<string, unknown>;
          };
          page.panel.context_picker = { label: "Cửa hàng làm việc", endpoint: "/shop/working-store" };
          page.form = {
            sections: [
              {
                title: "Tạo theo cửa hàng",
                fields: [
                  { type: "text", name: "name", label: "Tên sản phẩm", required: true },
                  { type: "select", name: "category_id", label: "Danh mục", searchable: true },
                ],
              },
            ],
          };
          return json(page);
        }
        const page = fixture("page.shop-products-edit") as { panel: Record<string, unknown>; page: { record_key: string } };
        page.panel.context_picker = { label: "Cửa hàng làm việc", endpoint: "/shop/working-store" };
        page.page.record_key = "1";
        return json(page);
      }
      if (req.url.pathname === "/admin/_records/products/1" && req.method === "GET") {
        const rec = fixture("record.shop-product") as { data: Record<string, unknown> };
        return json({
          ...rec,
          data: {
            ...rec.data,
            name: activeStore === "quan-3" ? "Bánh kem Quận 3" : "Bánh kem Quận 1",
          },
        });
      }
      if (req.url.pathname === "/admin/_options/products/category_id") {
        return json({
          data:
            activeStore === "quan-3"
              ? [{ value: "c3", label: "Kệ bánh Quận 3" }]
              : [{ value: "c1", label: "Kệ bánh Quận 1" }],
        });
      }
      if (req.method === "PATCH" && req.url.pathname === "/admin/_records/products/1") {
        return json({ key: "1" });
      }
      return undefined;
    };

    const { requests, router, sent, unmount } = renderPanel("/admin/products/1/edit", [storeRoutes], contextBoot);
    const nameInput = await screen.findByDisplayValue("Bánh kem Quận 1");
    const pickerBtn = await screen.findByRole("button", { name: /Cửa hàng làm việc/ });
    expect(pickerBtn.textContent).toContain("Cửa hàng Quận 1");

    await user.type(nameInput, " nháp");

    // 1. Pick Quận 3 while dirty -> asks BEFORE sending PUT /shop/working-store!
    await user.click(pickerBtn);
    await user.click(
      within(await screen.findByRole("listbox", { name: "Cửa hàng làm việc" })).getByRole("option", {
        name: /Cửa hàng Quận 3/,
      }),
    );
    const stayDialog = await screen.findByRole("dialog", { name: "Rời trang khi chưa lưu?" });
    expect(requests.filter((r) => r.method === "PUT" && r.url.pathname === "/shop/working-store")).toHaveLength(0);

    // Choose Stay -> store stays Quận 1, typed draft kept, Save works in Quận 1!
    await user.click(within(stayDialog).getByRole("button", { name: "Ở lại tiếp tục sửa" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(requests.filter((r) => r.method === "PUT" && r.url.pathname === "/shop/working-store")).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Lưu" }));
    expect(await screen.findByText("Đã lưu thay đổi")).toBeTruthy();
    expect(sent("PATCH", "_records/products/1")).toHaveLength(1);

    // 2. Edit again, pick Quận 3, and confirm Discard -> PUT /shop/working-store succeeds, typed draft is discarded,
    //    edit form reloads fresh Quận 3 record, and leave guard works normally for subsequent edits!
    await user.type(screen.getByRole("textbox", { name: "Tên sản phẩm" }), " bỏ");
    await user.click(screen.getByRole("button", { name: /Cửa hàng làm việc/ }));
    await user.click(
      within(await screen.findByRole("listbox", { name: "Cửa hàng làm việc" })).getByRole("option", {
        name: /Cửa hàng Quận 3/,
      }),
    );
    const confirmDialog = await screen.findByRole("dialog", { name: "Rời trang khi chưa lưu?" });
    await user.click(within(confirmDialog).getByRole("button", { name: "Bỏ thay đổi và rời trang" }));

    const reloadedInput = await screen.findByDisplayValue("Bánh kem Quận 3");
    expect(requests.filter((r) => r.method === "PUT" && r.url.pathname === "/shop/working-store")).toHaveLength(1);

    // Subsequent edit on the reloaded form re-arms the leave guard!
    await user.type(reloadedInput, " sửa mới");
    act(() => router.navigate("/admin/products"));
    const rearmedDialog = await screen.findByRole("dialog", { name: "Rời trang khi chưa lưu?" });
    await user.click(within(rearmedDialog).getByRole("button", { name: "Ở lại tiếp tục sửa" }));
    unmount();

    // 3. Create page: switching store discards dirty draft, refreshes store-dependent _options, and keeps clean behavior when untouched.
    activeStore = "quan-1";
    renderPanel("/admin/products/create", [storeRoutes], contextBoot);
    const createName = await screen.findByRole("textbox", { name: "Tên sản phẩm" });
    const categoryBox = screen.getByRole("combobox", { name: "Danh mục" });
    await user.click(categoryBox);
    expect(await screen.findByRole("option", { name: "Kệ bánh Quận 1" })).toBeTruthy();

    await user.type(createName, "Nháp Quận 1");
    await user.click(screen.getByRole("button", { name: /Cửa hàng làm việc/ }));
    await user.click(
      within(await screen.findByRole("listbox", { name: "Cửa hàng làm việc" })).getByRole("option", {
        name: /Cửa hàng Quận 3/,
      }),
    );
    const createDiscard = await screen.findByRole("dialog", { name: "Rời trang khi chưa lưu?" });
    await user.click(within(createDiscard).getByRole("button", { name: "Bỏ thay đổi và rời trang" }));

    await waitFor(() => expect(screen.getByRole("textbox", { name: "Tên sản phẩm" })).toHaveProperty("value", ""));
    await user.click(screen.getByRole("combobox", { name: "Danh mục" }));
    expect(await screen.findByRole("option", { name: "Kệ bánh Quận 3" })).toBeTruthy();
  });

  it("fails closed when context verification fails after 401, and holds 401 even when no_unsaved_warning is true", async () => {
    const user = userEvent.setup();
    let sessionExpired = false;
    let contextDown = false;
    const contextBoot: Boot = {
      ...boot,
      panel: {
        ...boot.panel,
        context_picker: { label: "Cửa hàng làm việc", endpoint: "/shop/working-store" },
      },
    };

    const routes: Route = (req) => {
      if (req.url.pathname === "/shop/working-store" && req.method === "GET") {
        if (contextDown) return json({ message: "Gateway Timeout" }, 503);
        return json({
          value: "quan-1",
          all_label: "Tất cả",
          options: [
            { value: "quan-1", label: "Quận 1" },
            { value: "quan-3", label: "Quận 3" },
          ],
        });
      }
      if (req.url.pathname === "/admin/_schema") {
        const page = fixture("page.shop-products-edit") as {
          panel: Record<string, unknown>;
          page: { record_key: string };
          form: Record<string, unknown>;
        };
        page.panel.context_picker = { label: "Cửa hàng làm việc", endpoint: "/shop/working-store" };
        page.page.record_key = "1";
        // Point 4: even with `no_unsaved_warning: true`, unsaved edits MUST hold the page on 401!
        page.form.no_unsaved_warning = true;
        return json(page);
      }
      if (req.url.pathname === "/admin/_me" && sessionExpired) {
        return json({ message: "Unauthenticated." }, 401);
      }
      if (req.method === "PATCH" && req.url.pathname === "/admin/_records/products/1") {
        return json({ key: "1" });
      }
      return undefined;
    };

    const { router, sent } = renderPanel("/admin/products/1/edit", [routes], contextBoot);
    const nameInput = await screen.findByDisplayValue("Bánh kem dâu 20 cm");
    await screen.findByRole("button", { name: /Cửa hàng làm việc/ });
    await user.type(nameInput, " giữ chữ");

    // 401 while dirty with `no_unsaved_warning: true` -> still holds page and preserves typed input!
    sessionExpired = true;
    await user.click(screen.getByRole("button", { name: "Lưu" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Phiên đăng nhập đã hết");
    expect(router.current()).toBe("/admin/products/1/edit");
    expect(nameInput).toHaveProperty("value", "Bánh kem dâu 20 cm giữ chữ");

    // Point 3: session recovers, but working-context endpoint fails (503) when clicking Save -> fail-closed (no PATCH sent!),
    // keeps typed data, shows error banner, and allows saving once context endpoint recovers!
    sessionExpired = false;
    contextDown = true;
    await user.click(screen.getByRole("button", { name: "Lưu" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Chưa lưu được"));
    expect(sent("PATCH", "_records/products/1")).toHaveLength(0);
    expect(nameInput).toHaveProperty("value", "Bánh kem dâu 20 cm giữ chữ");

    contextDown = false;
    await user.click(screen.getByRole("button", { name: "Lưu" }));
    expect(await screen.findByText("Đã lưu thay đổi")).toBeTruthy();
    expect(sent("PATCH", "_records/products/1")).toHaveLength(1);
  });
});

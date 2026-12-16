// Dependent server-computed options (`options_from_server: true`) for `Select` and `MultiSelect`:
// - POST body shape in main form (omitting hidden fields), Repeater (level 1 & level 2, updating `item_index` after
//   reorder, dotted `field_path` without indices), and ActionDialog (`action`, `record`, `form`).
// - Fetching on first open, on 250 ms debounced search, on `depends_on` change (clearing old value), and on edit
//   mount for saved values (raw value until loaded, then resolved label).
// - Loading, empty (vi + en), and error (vi + en) states.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { Boot, Options, OptionsRequest, Page, RecordData, Rows } from "../../schema";
import { boot, fixture, json, renderPanel, type Route } from "../../test-utils/render-panel";

function mainFormPage(locale: "vi" | "en" = "vi"): Page {
  return {
    schema: 1,
    panel: {
      id: "admin",
      path: "/admin",
      brand: { name: "Tiệm bánh Lá" },
      locale,
      timezone: "Asia/Ho_Chi_Minh",
    },
    navigation: [],
    page: {
      kind: "edit",
      title: "Bánh kem dâu",
      resource: { slug: "products", label: "Sản phẩm", singular_label: "sản phẩm" },
      record_key: "42",
      can: { create: true, update: true, delete: false },
    },
    form: {
      columns: 2,
      sections: [
        {
          title: "Phân loại",
          fields: [
            {
              type: "select",
              name: "region",
              label: "Khu vực",
              options: [
                { value: "north", label: "Miền Bắc" },
                { value: "south", label: "Miền Nam" },
              ],
            },
            {
              type: "text",
              name: "secret_note",
              label: "Ghi chú ẩn",
              visible_when: { field: "region", op: "eq", value: "south" },
            },
            {
              type: "select",
              name: "city",
              label: "Thành phố",
              options_from_server: true,
              depends_on: ["region"],
            },
            {
              type: "multi_select",
              name: "wards",
              label: "Phường xã",
              options_from_server: true,
              depends_on: ["region"],
            },
          ],
        },
      ],
    },
  };
}

describe("dependent options (options_from_server)", () => {
  it("main form: omits hidden fields in POST body, shows raw saved value until loaded, and clears + refetches on depends_on change", async () => {
    const user = userEvent.setup();
    const page = mainFormPage("vi");
    const record: RecordData = {
      key: "42",
      data: {
        region: "north",
        secret_note: "Không được gửi khi ẩn",
        city: "hn",
        wards: ["ba_dinh"],
      },
      can: { update: true, delete: false },
    };

    let resolveInitialCity!: (res: Response) => void;
    let resolveInitialWards!: (res: Response) => void;
    let cityCalls = 0;
    let wardsCalls = 0;

    const routes: Route[] = [
      (req) => {
        if (req.url.pathname === "/admin/_schema" && req.url.searchParams.get("page") === "products/42/edit") {
          return json(page);
        }
        if (req.method === "GET" && req.url.pathname === "/admin/_records/products/42") {
          return json(record);
        }
        if (req.method === "POST" && req.url.pathname === "/admin/_options/products/city") {
          cityCalls += 1;
          const body = req.body as OptionsRequest;
          if (cityCalls === 1) {
            return new Promise<Response>((resolve) => {
              resolveInitialCity = resolve;
            }) as unknown as Response;
          }
          if (body.form.region === "south") {
            return json({ data: [{ value: "hcm", label: "Thành phố Hồ Chí Minh" }] } satisfies Options);
          }
          return json({ data: [{ value: "hn", label: "Hà Nội" }] } satisfies Options);
        }
        if (req.method === "POST" && req.url.pathname === "/admin/_options/products/wards") {
          wardsCalls += 1;
          const body = req.body as OptionsRequest;
          if (wardsCalls === 1) {
            return new Promise<Response>((resolve) => {
              resolveInitialWards = resolve;
            }) as unknown as Response;
          }
          if (body.form.region === "south") {
            return json({ data: [{ value: "q1", label: "Quận 1" }] } satisfies Options);
          }
          return json({ data: [{ value: "ba_dinh", label: "Ba Đình" }] } satisfies Options);
        }
        return undefined;
      },
    ];

    const { sent } = renderPanel("/admin/products/42/edit", routes);

    // Saved raw values show immediately while initial options are still loading.
    const cityInput = (await screen.findByRole("combobox", { name: "Thành phố" })) as HTMLInputElement;
    expect(cityInput.value).toBe("hn");
    expect(screen.getByText("ba_dinh")).toBeTruthy();

    await waitFor(() => {
      expect(sent("POST", "_options/products/city")).toHaveLength(1);
      expect(sent("POST", "_options/products/wards")).toHaveLength(1);
    });

    // Hidden `secret_note` is omitted from `form`, while `record` and visible fields are sent.
    const firstCityBody = sent("POST", "_options/products/city")[0]?.body as OptionsRequest;
    expect(firstCityBody).toEqual({
      record: "42",
      form: { region: "north", city: "hn", wards: ["ba_dinh"] },
    });
    expect("secret_note" in firstCityBody.form).toBe(false);
    expect("item" in firstCityBody).toBe(false);
    expect("item_index" in firstCityBody).toBe(false);

    // Resolving initial requests upgrades raw values to human labels.
    resolveInitialCity(json({ data: [{ value: "hn", label: "Hà Nội" }] } satisfies Options));
    resolveInitialWards(json({ data: [{ value: "ba_dinh", label: "Ba Đình" }] } satisfies Options));

    await waitFor(() => expect(cityInput.value).toBe("Hà Nội"));
    expect(await screen.findByText("Ba Đình")).toBeTruthy();

    // Changing `region` clears both dependent values and triggers fresh POST _options calls.
    await user.selectOptions(screen.getByLabelText("Khu vực"), "south");

    await waitFor(() => expect(cityInput.value).toBe(""));
    expect(screen.queryByText("Ba Đình")).toBeNull();
    expect(screen.queryByText("ba_dinh")).toBeNull();

    await waitFor(() => {
      expect(sent("POST", "_options/products/city")).toHaveLength(2);
      expect(sent("POST", "_options/products/wards")).toHaveLength(2);
    });

    const secondCityBody = sent("POST", "_options/products/city")[1]?.body as OptionsRequest;
    expect(secondCityBody).toEqual({
      record: "42",
      form: {
        region: "south",
        secret_note: "Không được gửi khi ẩn",
        city: null,
        wards: [],
      },
    });

    // Opening the dropdown shows the newly fetched choices for `south`.
    await user.click(cityInput);
    expect(await screen.findByRole("option", { name: "Thành phố Hồ Chí Minh" })).toBeTruthy();
  });

  it("defers initial POST until open when empty and debounces search by 250 ms", async () => {
    const user = userEvent.setup();
    const page = mainFormPage("vi");
    page.page.kind = "create";
    page.page.record_key = undefined;

    const { sent } = renderPanel("/admin/products/create", [
      (req) => {
        if (req.url.pathname === "/admin/_schema" && req.url.searchParams.get("page") === "products/create") {
          return json(page);
        }
        if (req.method === "POST" && req.url.pathname === "/admin/_options/products/city") {
          const body = req.body as OptionsRequest;
          const all = [
            { value: "hn", label: "Hà Nội" },
            { value: "hp", label: "Hải Phòng" },
          ];
          const q = (body.q ?? "").toLowerCase();
          return json({ data: q ? all.filter((c) => c.label.toLowerCase().includes(q)) : all } satisfies Options);
        }
        return undefined;
      },
    ]);

    const cityInput = (await screen.findByRole("combobox", { name: "Thành phố" })) as HTMLInputElement;
    // Empty create form does not query until opened.
    expect(sent("POST", "_options/products/city")).toHaveLength(0);

    await user.click(cityInput);
    expect(await screen.findByRole("option", { name: "Hà Nội" })).toBeTruthy();
    expect(sent("POST", "_options/products/city")).toHaveLength(1);
    expect((sent("POST", "_options/products/city")[0]?.body as OptionsRequest).q).toBeUndefined();

    // Typing fires after 250 ms debounce, not immediately on each keystroke.
    fireEvent.change(cityInput, { target: { value: "ph" } });
    await new Promise((r) => setTimeout(r, 100));
    expect(sent("POST", "_options/products/city")).toHaveLength(1);

    fireEvent.change(cityInput, { target: { value: "phòng" } });
    await new Promise((r) => setTimeout(r, 150));
    expect(sent("POST", "_options/products/city")).toHaveLength(1);

    await waitFor(
      () => {
        expect(sent("POST", "_options/products/city")).toHaveLength(2);
      },
      { timeout: 1000 },
    );
    expect((sent("POST", "_options/products/city")[1]?.body as OptionsRequest).q).toBe("phòng");
    await waitFor(() => {
      const listbox = screen.getByRole("listbox", { name: "Thành phố" });
      expect(within(listbox).getAllByRole("option").map((o) => o.textContent)).toEqual(["Hải Phòng"]);
    });
  });

  it("shows loading, empty, and error states in Vietnamese and English for both Select and MultiSelect", async () => {
    const user = userEvent.setup();
    let mode: "pending" | "empty" | "error" = "pending";
    let resolvePending!: (res: Response) => void;

    const runCheck = async (locale: "vi" | "en", expectedEmpty: string, expectedError: string) => {
      window.localStorage.clear();
      mode = "pending";
      const page = mainFormPage(locale);
      page.page.kind = "create";
      page.page.record_key = undefined;
      const panelBoot: Boot = {
        ...boot,
        panel: { ...boot.panel, locale },
      };

      const { unmount } = renderPanel(
        "/admin/products/create",
        [
          (req) => {
            if (req.url.pathname === "/admin/_schema") return json(page);
            if (req.method === "POST" && req.url.pathname.startsWith("/admin/_options/products/")) {
              if (mode === "pending") {
                return new Promise<Response>((resolve) => {
                  resolvePending = resolve;
                }) as unknown as Response;
              }
              if (mode === "empty") return json({ data: [] } satisfies Options);
              return json({ message: "Server Error" }, 500);
            }
            return undefined;
          },
        ],
        panelBoot,
      );

      // Select: loading -> empty -> error
      const cityInput = await screen.findByRole("combobox", { name: "Thành phố" });
      await user.click(cityInput);
      expect(await screen.findByRole("status")).toBeTruthy();
      expect(screen.getByRole("listbox", { name: "Thành phố" }).getAttribute("aria-busy")).toBe("true");

      mode = "empty";
      resolvePending(json({ data: [] } satisfies Options));
      expect(await screen.findByText(expectedEmpty)).toBeTruthy();

      await user.keyboard("{Escape}");
      mode = "error";
      await user.click(cityInput);
      expect(await screen.findByRole("alert")).toBeTruthy();
      expect(screen.getByText(expectedError)).toBeTruthy();
      await user.keyboard("{Escape}");

      // MultiSelect: loading -> empty -> error
      const wardsInput = screen.getByRole("combobox", { name: "Phường xã" });
      mode = "pending";
      await user.click(wardsInput);
      expect(await screen.findByRole("status")).toBeTruthy();
      expect(screen.getByRole("listbox", { name: "Phường xã" }).getAttribute("aria-busy")).toBe("true");

      mode = "empty";
      resolvePending(json({ data: [] } satisfies Options));
      expect(await screen.findByText(expectedEmpty)).toBeTruthy();

      await user.keyboard("{Escape}");
      mode = "error";
      await user.click(wardsInput);
      expect(await screen.findByRole("alert")).toBeTruthy();
      expect(screen.getByText(expectedError)).toBeTruthy();

      unmount();
    };

    await runCheck("vi", "Chưa có lựa chọn nào.", "Không tải được danh sách.");
    await runCheck("en", "No choices yet.", "Could not load the choices.");
  }, 15_000);

  it("Repeater (level 1): sends dotted path without index, item, updated item_index after reorder, and clears dependent sibling", async () => {
    const user = userEvent.setup();
    const depPage = fixture("page.shop-products-edit-dependent-options") as Page;
    const record: RecordData = {
      key: "1",
      data: {
        name: "Bánh kem dâu 20 cm",
        sku: "BK-0142",
        option_groups: [
          {
            code: "size",
            locked: true,
            name: "Kích cỡ",
            display: "buttons",
            values: [
              { code: "20cm", locked: true, label: "20 cm (tiêu chuẩn)" },
              { code: "24cm", locked: false, label: "24 cm (gia đình)" },
            ],
          },
          {
            code: "frosting",
            locked: false,
            name: "Màu kem phủ",
            display: "buttons",
            values: [{ code: "pink", locked: false, label: "Hồng dâu" }],
          },
          {
            locked: false,
            name: "Lời chúc trên bánh",
            display: "dropdown",
            show_if_group: "size",
            show_if_value: "20cm",
            values: [{ label: "Chúc mừng sinh nhật" }],
          },
        ],
      },
      can: { update: true, delete: false },
    };

    const { sent } = renderPanel("/admin/products/1/edit", [
      (req) => {
        if (req.url.pathname === "/admin/_schema" && req.url.searchParams.get("page") === "products/1/edit") {
          return json(depPage);
        }
        if (req.method === "GET" && req.url.pathname === "/admin/_records/products/1") {
          return json(record);
        }
        if (req.method === "POST" && req.url.pathname === "/admin/_options/products/option_groups.show_if_group") {
          return json({
            data: [
              { value: "size", label: "Kích cỡ" },
              { value: "frosting", label: "Màu kem phủ" },
            ],
          } satisfies Options);
        }
        if (req.method === "POST" && req.url.pathname === "/admin/_options/products/option_groups.show_if_value") {
          const body = req.body as OptionsRequest;
          if (body.item?.show_if_group === "frosting") {
            return json({ data: [{ value: "pink", label: "Hồng dâu" }] } satisfies Options);
          }
          return json({
            data: [
              { value: "20cm", label: "20 cm (tiêu chuẩn)" },
              { value: "24cm", label: "24 cm (gia đình)" },
            ],
          } satisfies Options);
        }
        return undefined;
      },
    ]);

    // Item 2 has saved values for both show_if_group and show_if_value -> resolves labels.
    const valueInput = (await screen.findByRole("combobox", { name: "Hiện khi chọn giá trị" })) as HTMLInputElement;
    await waitFor(() => expect(valueInput.value).toBe("20 cm (tiêu chuẩn)"));

    const initialValueBody = sent("POST", "_options/products/option_groups.show_if_value")[0]?.body as OptionsRequest;
    expect(initialValueBody.record).toBe("1");
    expect(initialValueBody.item_index).toEqual([2]);
    expect(initialValueBody.item).toMatchObject({
      name: "Lời chúc trên bánh",
      display: "dropdown",
      show_if_group: "size",
      show_if_value: "20cm",
    });
    // Hidden `show_if_value` in items 0 and 1 is omitted from `form.option_groups`.
    const formGroups = initialValueBody.form.option_groups as Array<Record<string, unknown>>;
    expect("show_if_value" in formGroups[0]!).toBe(false);
    expect("show_if_value" in formGroups[1]!).toBe(false);
    expect(formGroups[2]!.show_if_value).toBe("20cm");

    // Changing `show_if_group` on item 2 clears `show_if_value` and refetches `show_if_value`.
    const groupInputs = screen.getAllByRole("combobox", { name: "Hiện khi chọn nhóm" }) as HTMLInputElement[];
    const item2GroupInput = groupInputs[2]!;
    await waitFor(() => expect(item2GroupInput.value).toBe("Kích cỡ"));
    await user.click(item2GroupInput);
    await user.click(await screen.findByRole("option", { name: "Màu kem phủ" }));

    await waitFor(() => expect(valueInput.value).toBe(""));
    await waitFor(() => {
      const valueCalls = sent("POST", "_options/products/option_groups.show_if_value");
      expect(valueCalls.length).toBeGreaterThanOrEqual(2);
      const last = valueCalls.at(-1)!.body as OptionsRequest;
      expect(last.item?.show_if_group).toBe("frosting");
      expect(last.item?.show_if_value).toBeNull();
      expect(last.item_index).toEqual([2]);
    });

    // Moving item 2 ("Lời chúc trên bánh") up to index 1 updates `item_index` to [1].
    await user.click(screen.getByRole("button", { name: "Chuyển lên: Lời chúc trên bánh" }));
    await user.click(valueInput);
    await waitFor(() => {
      const valueCalls = sent("POST", "_options/products/option_groups.show_if_value");
      expect((valueCalls.at(-1)?.body as OptionsRequest).item_index).toEqual([1]);
    });
  });

  it("Repeater (level 2): sends two-level dotted path and two-element item_index", async () => {
    const user = userEvent.setup();
    const page: Page = {
      schema: 1,
      panel: { id: "admin", path: "/admin", brand: { name: "Shop" }, locale: "vi", timezone: "Asia/Ho_Chi_Minh" },
      navigation: [],
      page: {
        kind: "create",
        title: "Tạo sản phẩm",
        resource: { slug: "products", label: "Sản phẩm", singular_label: "sản phẩm" },
        can: { create: true, update: true, delete: false },
      },
      form: {
        columns: 1,
        sections: [
          {
            title: "Cấu hình",
            fields: [
              {
                type: "repeater",
                name: "items",
                label: "Nhóm",
                default: [{ title: "G1", options: [{ code: "a" }, { code: "b" }] }],
                fields: [
                  { type: "text", name: "title", label: "Tiêu đề" },
                  {
                    type: "repeater",
                    name: "options",
                    label: "Mục con",
                    fields: [
                      { type: "text", name: "code", label: "Mã" },
                      {
                        type: "select",
                        name: "x",
                        label: "Tham chiếu",
                        options_from_server: true,
                        depends_on: ["code"],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    };

    const { sent } = renderPanel("/admin/products/create", [
      (req) => {
        if (req.url.pathname === "/admin/_schema") return json(page);
        if (req.method === "POST" && req.url.pathname === "/admin/_options/products/items.options.x") {
          return json({ data: [{ value: "ref1", label: "Tham chiếu 1" }] } satisfies Options);
        }
        return undefined;
      },
    ]);

    const refInputs = await screen.findAllByRole("combobox", { name: "Tham chiếu" });
    expect(refInputs).toHaveLength(2);
    await user.click(refInputs[1]!);
    expect(await screen.findByRole("option", { name: "Tham chiếu 1" })).toBeTruthy();

    const calls = sent("POST", "_options/products/items.options.x");
    expect(calls).toHaveLength(1);
    const body = calls[0]?.body as OptionsRequest;
    expect(body.item_index).toEqual([0, 1]);
    expect(body.item).toEqual({ code: "b", x: null });
    expect(body.form).toEqual({
      items: [{ title: "G1", options: [{ code: "a", x: null }, { code: "b", x: null }] }],
    });
  });

  it("ActionDialog: sends action, record, and dialog form in POST _options and clears dependent field on change", async () => {
    const user = userEvent.setup();
    const page = fixture("page.shop-orders-actions") as Page;
    page.table!.actions = [
      {
        type: "custom",
        name: "assign-shipper",
        label: "Phân công giao hàng",
        fields: [
          {
            type: "select",
            name: "zone",
            label: "Khu vực giao",
            default: "inner",
            options: [
              { value: "inner", label: "Nội thành" },
              { value: "outer", label: "Ngoại thành" },
            ],
          },
          {
            type: "select",
            name: "shipper",
            label: "Người giao",
            options_from_server: true,
            depends_on: ["zone"],
          },
        ],
      },
    ];
    const rows = fixture("rows.shop-orders") as Rows;
    rows.data[0]!._can.actions = { "assign-shipper": true };

    const { sent } = renderPanel("/admin/orders", [
      (req) => {
        if (req.method === "GET" && req.url.pathname === "/admin/_schema" && req.url.searchParams.get("page") === "orders") {
          return json(page);
        }
        if (req.method === "GET" && req.url.pathname === "/admin/_rows/orders") {
          return json(rows);
        }
        if (req.method === "POST" && req.url.pathname === "/admin/_options/orders/shipper") {
          const body = req.body as OptionsRequest;
          return json({
            data:
              body.form.zone === "outer"
                ? [{ value: "s2", label: "Chú Hải (ngoại thành)" }]
                : [{ value: "s1", label: "Anh Minh (nội thành)" }],
          } satisfies Options);
        }
        return undefined;
      },
    ]);

    await user.click(await screen.findByRole("button", { name: "Thao tác cho 10482" }));
    await user.click(screen.getByRole("menuitem", { name: "Phân công giao hàng" }));
    const dialog = await screen.findByRole("dialog", { name: "Phân công giao hàng" });

    const shipperInput = within(dialog).getByRole("combobox", { name: "Người giao" }) as HTMLInputElement;
    expect(sent("POST", "_options/orders/shipper")).toHaveLength(0);

    await user.click(shipperInput);
    await user.click(await screen.findByRole("option", { name: "Anh Minh (nội thành)" }));
    expect(shipperInput.value).toBe("Anh Minh (nội thành)");

    expect(sent("POST", "_options/orders/shipper")[0]?.body).toEqual({
      record: "1",
      action: "assign-shipper",
      form: { zone: "inner", shipper: null },
    });

    // Changing zone inside dialog clears shipper and refetches for outer zone.
    await user.selectOptions(within(dialog).getByLabelText("Khu vực giao"), "outer");
    await waitFor(() => expect(shipperInput.value).toBe(""));
    await waitFor(() => {
      const calls = sent("POST", "_options/orders/shipper");
      expect(calls).toHaveLength(2);
      expect(calls[1]?.body).toEqual({
        record: "1",
        action: "assign-shipper",
        form: { zone: "outer", shipper: null },
      });
    });

    await user.click(shipperInput);
    expect(await screen.findByRole("option", { name: "Chú Hải (ngoại thành)" })).toBeTruthy();
  });

  it("restores saved dependent values cleanly on Cancel and keeps resolved MultiSelect pill labels while searching", async () => {
    const user = userEvent.setup();
    const page = mainFormPage("vi");
    const record: RecordData = {
      key: "42",
      data: {
        region: "north",
        city: "hn",
        wards: ["ba_dinh"],
      },
      can: { update: true, delete: false },
    };

    renderPanel("/admin/products/42/edit", [
      (req) => {
        if (req.url.pathname === "/admin/_schema") return json(page);
        if (req.method === "GET" && req.url.pathname === "/admin/_records/products/42") return json(record);
        if (req.method === "POST" && req.url.pathname === "/admin/_options/products/city") {
          const body = req.body as OptionsRequest;
          return json({
            data:
              body.form.region === "south"
                ? [{ value: "hcm", label: "Thành phố Hồ Chí Minh" }]
                : [{ value: "hn", label: "Hà Nội" }],
          } satisfies Options);
        }
        if (req.method === "POST" && req.url.pathname === "/admin/_options/products/wards") {
          const body = req.body as OptionsRequest;
          if (body.q) {
            return json({ data: [{ value: "hoan_kiem", label: "Hoàn Kiếm" }] } satisfies Options);
          }
          return json({
            data:
              body.form.region === "south"
                ? [{ value: "q1", label: "Quận 1" }]
                : [
                    { value: "ba_dinh", label: "Ba Đình" },
                    { value: "hoan_kiem", label: "Hoàn Kiếm" },
                  ],
          } satisfies Options);
        }
        return undefined;
      },
    ]);

    const cityInput = (await screen.findByRole("combobox", { name: "Thành phố" })) as HTMLInputElement;
    const wardsInput = screen.getByRole("combobox", { name: "Phường xã" }) as HTMLInputElement;
    await waitFor(() => expect(cityInput.value).toBe("Hà Nội"));
    expect(await screen.findByText("Ba Đình")).toBeTruthy();

    // Searching a query that excludes `ba_dinh` keeps the selected pill's resolved label.
    await user.click(wardsInput);
    fireEvent.change(wardsInput, { target: { value: "hoàn" } });
    await waitFor(() => {
      const listbox = screen.getByRole("listbox", { name: "Phường xã" });
      expect(within(listbox).getAllByRole("option").map((o) => o.textContent)).toEqual(["Hoàn Kiếm"]);
    });
    expect(screen.getByText("Ba Đình")).toBeTruthy();
    expect(screen.queryByText("ba_dinh")).toBeNull();
    await user.keyboard("{Escape}");

    // Changing region clears dependents, then clicking Cancel restores them without wiping values or dirtying the form.
    await user.selectOptions(screen.getByLabelText("Khu vực"), "south");
    await waitFor(() => expect(cityInput.value).toBe(""));
    expect(screen.queryByText("Ba Đình")).toBeNull();

    const cancelButton = screen.getByRole("button", { name: "Huỷ" });
    expect(cancelButton.hasAttribute("disabled")).toBe(false);
    await user.click(cancelButton);

    await waitFor(() => expect(cityInput.value).toBe("Hà Nội"));
    expect(await screen.findByText("Ba Đình")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Huỷ" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

// Sign-in page through the whole app: the server's 422 text as sent, minutes from Retry-After on 429, the safe
// `next` target, and nothing of the frame before signing in.
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { chromeLeafPalettes, clearChromeColor } from "../brand/chrome-tokens";
import type { Boot } from "../schema";
import { boot, fixture, json, renderPanel, type Route } from "../test-utils/render-panel";

const mockMountLeafScene = vi.fn();

vi.mock("../brand/leaf-scene-engine", () => ({
  mountLeafScene: (...args: unknown[]) => mockMountLeafScene(...args),
}));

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

afterEach(() => {
  mockMountLeafScene.mockReset();
  vi.restoreAllMocks();
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
  clearChromeColor();
});

const login =
  (res: () => Response): Route =>
  (req) =>
    req.url.pathname === "/admin/_login" && req.method === "POST" ? res() : undefined;

async function signIn(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Email"), "minhanh@example.com");
  await user.type(screen.getByLabelText("Mật khẩu"), "sai-mat-khau");
  await user.click(screen.getByRole("button", { name: "Đăng nhập" }));
}

describe("login page", () => {
  it("draws from Boot only: brand name, no frame, no API call", () => {
    const { requests } = renderPanel("/admin/login");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Đăng nhập Tiệm bánh Lá");
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(requests).toHaveLength(0);
  });

  it("422 shows the server's one shared error as sent", async () => {
    const user = userEvent.setup();
    const body = fixture("validation-error.login") as { errors: { email: string[] } };
    renderPanel("/admin/login", [login(() => json(body, 422))]);
    await signIn(user);
    expect((await screen.findByRole("alert")).textContent).toContain(body.errors.email[0]);
  });

  it("429 says how many minutes to wait from Retry-After", async () => {
    const user = userEvent.setup();
    const body = fixture("error.too-many-attempts");
    renderPanel("/admin/login", [login(() => json(body, 429, { "Retry-After": "840" }))]);
    await signIn(user);
    expect((await screen.findByRole("alert")).textContent).toContain("Thử lại sau 14 phút.");
  });

  it("success goes to a safe next inside the panel, and never to another site", async () => {
    const user = userEvent.setup();
    const ok = login(() => new Response(null, { status: 204 }));
    const first = renderPanel("/admin/login?next=%2Fadmin%2Fproducts%3Fpage%3D2", [ok]);
    await signIn(user);
    await waitFor(() => expect(first.router.current()).toBe("/admin/products?page=2"));
    first.unmount();

    const second = renderPanel("/admin/login?next=https%3A%2F%2Fevil.test%2F", [ok]);
    await signIn(user);
    await waitFor(() => expect(second.router.current()).toBe("/admin"));
    expect(second.sent("POST", "_login")[0]?.body).toEqual({
      email: "minhanh@example.com",
      password: "sai-mat-khau",
    });
  });

  it.each([
    ["the dashboard", null, [""]],
    ["the home page of the user", "products", ["", "products"]],
  ])("asks for _me once and for each page once after signing in to %s", async (_, home, pages) => {
    const user = userEvent.setup();
    const { router, sent } = renderPanel("/admin/login", [
      login(() => new Response(null, { status: 204 })),
      ({ url }) =>
        home && url.pathname === "/admin/_schema" && url.searchParams.get("page") === ""
          ? json({ ...(fixture("page.home-redirect") as object), redirect: home })
          : undefined,
    ]);
    await signIn(user);
    await screen.findByRole("button", { name: /Tài khoản/ });
    await waitFor(() => expect(router.current()).toBe(home ? `/admin/${home}` : "/admin"));
    await screen.findByRole("heading", { level: 1 });
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(sent("GET", "_schema").map(({ url }) => url.searchParams.get("page"))).toEqual(pages);
    expect(sent("GET", "_me")).toHaveLength(1);
  });

  it("a demo panel starts empty and lists its accounts as cards under the sign-in button", () => {
    const demo = fixture("boot.demo") as Boot;
    renderPanel("/admin/login", [], { ...demo, panel: { ...demo.panel, path: "/admin" } });
    expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("Mật khẩu") as HTMLInputElement).value).toBe("");
    const quick = screen.getByRole("region", { name: "Đăng nhập nhanh (tài khoản demo)" });
    const submit = screen.getByRole("button", { name: "Đăng nhập" });
    // The quick sign-in block comes after the form's submit button.
    expect(submit.compareDocumentPosition(quick) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const cards = within(quick).getAllByRole("button");
    expect(cards.map((card) => card.textContent)).toEqual([
      "Đăng nhập bằng Quản trị Shopadmin@example.com",
      "Đăng nhập bằng Người dùng không có quyềnuser@example.com",
    ]);
    expect(within(quick).getByText("Tài khoản dùng chung, dữ liệu mẫu tự đặt lại định kỳ.")).toBeTruthy();
  });

  it("one click on a demo card fills the form and signs in with that account", async () => {
    const user = userEvent.setup();
    const demo = fixture("boot.demo") as Boot;
    const ok = login(() => new Response(null, { status: 204 }));
    const { sent } = renderPanel("/admin/login", [ok], { ...demo, panel: { ...demo.panel, path: "/admin" } });
    await user.click(screen.getByRole("button", { name: /Người dùng không có quyền/ }));
    await waitFor(() => expect(sent("POST", "_login")).toHaveLength(1));
    expect(sent("POST", "_login")[0]?.body).toEqual({ email: "user@example.com", password: "tinoleaf-demo-2026" });
  });

  it("a demo card shows its busy state while signing in and the other cards wait", async () => {
    const user = userEvent.setup();
    const demo = fixture("boot.demo") as Boot;
    // The answer never ends, so the sign-in stays in flight.
    const pending = login(
      () => new Response(new ReadableStream({ start() {} }), { status: 200, headers: { "Content-Type": "application/json" } }),
    );
    renderPanel("/admin/login", [pending], { ...demo, panel: { ...demo.panel, path: "/admin" } });
    const clicked = screen.getByRole("button", { name: /Quản trị Shop/ });
    await user.click(clicked);
    await waitFor(() => expect(clicked.getAttribute("aria-busy")).toBe("true"));
    expect((screen.getByRole("button", { name: /Người dùng không có quyền/ }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Đăng nhập" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("a demo sign-in that fails keeps the account in the form and shows the error", async () => {
    const user = userEvent.setup();
    const demo = fixture("boot.demo") as Boot;
    const body = fixture("validation-error.login") as { errors: { email: string[] } };
    renderPanel("/admin/login", [login(() => json(body, 422))], { ...demo, panel: { ...demo.panel, path: "/admin" } });
    const card = screen.getByRole("button", { name: /Quản trị Shop/ });
    await user.click(card);
    expect((await screen.findByRole("alert")).textContent).toContain(body.errors.email[0]);
    expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe("admin@example.com");
    expect((screen.getByLabelText("Mật khẩu") as HTMLInputElement).value).toBe("tinoleaf-demo-2026");
    expect(card.getAttribute("aria-busy")).toBeNull();
    expect((card as HTMLButtonElement).disabled).toBe(false);
  });

  it("the quick sign-in block passes axe", async () => {
    const demo = fixture("boot.demo") as Boot;
    renderPanel("/admin/login", [], { ...demo, panel: { ...demo.panel, path: "/admin" } });
    const results = await axe.run(screen.getByRole("region", { name: "Đăng nhập nhanh (tài khoản demo)" }), {
      runOnly: { type: "tag", values: WCAG_TAGS },
    });
    expect(results.violations).toEqual([]);
  });

  it("a panel without demo accounts shows none and starts empty", () => {
    renderPanel("/admin/login");
    expect(screen.queryByText("Đăng nhập nhanh (tài khoản demo)")).toBeNull();
    expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe("");
  });

  it("uses a same-origin brand logo in AuthHero instead of the leaf illustration, keeping title and text", () => {
    const withLogo: Boot = {
      ...boot,
      panel: {
        ...boot.panel,
        brand: { ...boot.panel.brand, logo_url: "/images/logo.svg" },
      },
    };
    renderPanel("/admin/login", [], withLogo);
    const hero = screen.getByRole("complementary", { name: "Tiệm bánh Lá" });
    const logo = within(hero).getByRole("img", { name: "Tiệm bánh Lá" });
    expect(logo.getAttribute("src")).toBe(`${window.location.origin}/images/logo.svg`);
    expect(hero.querySelector("svg")).toBeNull();
    expect(within(hero).getByRole("heading", { level: 2 }).textContent).toBe("Dữ liệu quản trị của bạn ở cùng một nơi.");
    expect(hero.textContent).toContain("Tiếng Việt trước, tiền tính bằng đồng, tìm không cần dấu.");
  });

  it("keeps the leaf illustration when logo_url is absent or off-origin", () => {
    const plain = renderPanel("/admin/login");
    const defaultHero = screen.getByRole("complementary", { name: "Hình lá trang trí" });
    expect(defaultHero.querySelector("img")).toBeNull();
    expect(defaultHero.querySelector("svg")).not.toBeNull();
    plain.unmount();

    const offOrigin: Boot = {
      ...boot,
      panel: {
        ...boot.panel,
        brand: { ...boot.panel.brand, logo_url: "https://cdn.evil.test/logo.svg" },
      },
    };
    renderPanel("/admin/login", [], offOrigin);
    const hero = screen.getByRole("complementary", { name: "Hình lá trang trí" });
    expect(hero.querySelector("img")).toBeNull();
    expect(hero.querySelector("svg")).not.toBeNull();
  });

  it("keeps LeafScene and default hero copy when logo_url and login_scene are both set, keeping the header logo", async () => {
    const hash = String.fromCharCode(35);
    const chromeColor = `${hash}134e4a`;
    const loginSceneBoot = fixture("boot.shop-login-scene") as Boot;
    const withChrome: Boot = {
      ...loginSceneBoot,
      panel: {
        ...loginSceneBoot.panel,
        brand: { ...loginSceneBoot.panel.brand, chrome_color: chromeColor },
      },
    };

    const view = renderPanel("/admin/login", [], withChrome);
    const main = screen.getByRole("main");
    const headerLogo = within(main).getByRole("img", { name: "Tiệm bánh Lá" });
    expect(headerLogo.getAttribute("src")).toBe(`${window.location.origin}/images/logo.svg`);

    const hero = screen.getByRole("complementary", { name: "Hình lá trang trí" });
    expect(within(hero).queryByRole("img")).toBeNull();
    expect(hero.querySelector("svg")).not.toBeNull();
    expect(within(hero).getByRole("heading", { level: 2 }).textContent).toBe("Dữ liệu quản trị của bạn ở cùng một nơi.");
    expect(hero.textContent).toContain("Tiếng Việt trước, tiền tính bằng đồng, tìm không cần dấu.");
    view.unmount();

    // When visible and WebGL is available, LeafScene mounts with chromeColor's derived leaf palette.
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: 680,
      bottom: 860,
      width: 680,
      height: 860,
      toJSON: () => ({}),
    } as DOMRect);
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(((kind: string) =>
      kind === "webgl2" || kind === "webgl"
        ? ({ getExtension: () => ({ loseContext: vi.fn() }) } as unknown as WebGLRenderingContext)
        : null) as typeof HTMLCanvasElement.prototype.getContext);
    mockMountLeafScene.mockImplementation((host: HTMLElement) => {
      const canvas = document.createElement("canvas");
      host.appendChild(canvas);
      return { dispose: () => canvas.remove() };
    });

    const mounted = renderPanel("/admin/login", [], withChrome);
    await waitFor(() => expect(mockMountLeafScene).toHaveBeenCalledTimes(1));
    expect(mockMountLeafScene).toHaveBeenCalledWith(
      expect.any(HTMLElement),
      expect.objectContaining({ chromeLeaf: chromeLeafPalettes(chromeColor) }),
    );
    expect(screen.getByRole("complementary", { name: "Hình lá trang trí" }).querySelector("canvas")).not.toBeNull();
    mounted.unmount();
  });

  it("behaves like default when login_scene is set without logo_url", () => {
    const noLogoScene: Boot = {
      ...boot,
      panel: {
        ...boot.panel,
        brand: { ...boot.panel.brand, login_scene: true },
      },
    };
    renderPanel("/admin/login", [], noLogoScene);
    const main = screen.getByRole("main");
    expect(within(main).queryByRole("img")).toBeNull();
    const hero = screen.getByRole("complementary", { name: "Hình lá trang trí" });
    expect(within(hero).queryByRole("img")).toBeNull();
    expect(hero.querySelector("svg")).not.toBeNull();
  });

  it("login page with logo_url and login_scene passes axe in light and dark modes", async () => {
    const user = userEvent.setup();
    const hash = String.fromCharCode(35);
    const loginSceneBoot = fixture("boot.shop-login-scene") as Boot;
    const withChrome: Boot = {
      ...loginSceneBoot,
      panel: {
        ...loginSceneBoot.panel,
        brand: { ...loginSceneBoot.panel.brand, chrome_color: `${hash}134e4a` },
      },
    };

    const view = renderPanel("/admin/login", [], withChrome);
    const lightResults = await axe.run(view.container, {
      runOnly: { type: "tag", values: WCAG_TAGS },
      rules: { "color-contrast": { enabled: false } },
    });
    expect(lightResults.violations).toEqual([]);

    await user.click(screen.getByRole("button", { name: "Đổi giao diện sáng / tối" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    const darkResults = await axe.run(view.container, {
      runOnly: { type: "tag", values: WCAG_TAGS },
      rules: { "color-contrast": { enabled: false } },
    });
    expect(darkResults.violations).toEqual([]);
  }, 15_000);

  it("uses login_hero image and custom copy instead of LeafScene and hero logo, while keeping header logo", () => {
    const compactBoot = fixture("boot.shop-compact") as Boot;
    const withLogoAndHero: Boot = {
      ...compactBoot,
      panel: {
        ...compactBoot.panel,
        brand: { ...compactBoot.panel.brand, logo_url: "/images/logo.svg" },
      },
    };

    renderPanel("/admin/login", [], withLogoAndHero);
    const main = screen.getByRole("main");
    const headerLogo = within(main).getByRole("img", { name: "Shop" });
    expect(headerLogo.getAttribute("src")).toBe(`${window.location.origin}/images/logo.svg`);

    const hero = screen.getByRole("complementary", { name: "Không gian cửa hàng" });
    const heroImg = hero.querySelector("img");
    expect(heroImg).not.toBeNull();
    expect(heroImg?.getAttribute("src")).toBe("/images/shop-login-hero.svg");
    expect(heroImg?.getAttribute("alt")).toBe("");
    expect(heroImg?.getAttribute("aria-hidden")).toBe("true");
    expect(heroImg?.className).toContain("object-cover");
    expect(hero.querySelector("svg")).toBeNull();
    expect(mockMountLeafScene).not.toHaveBeenCalled();
    expect(within(hero).getByRole("heading", { level: 2 }).textContent).toBe(
      "Quản lý đơn hàng và hàng hoá tại một nơi.",
    );
    expect(hero.textContent).toContain("Theo dõi doanh thu, tồn kho và đơn cần xử lý theo từng cửa hàng.");
  });

  it("falls back to default hero label, title, and text for any field omitted in login_hero", () => {
    const minimalHero: Boot = {
      ...boot,
      panel: {
        ...boot.panel,
        brand: {
          ...boot.panel.brand,
          logo_url: "/images/logo.svg",
          login_hero: { image_url: "/anh/dang-nhap.svg" },
        },
      },
    };
    const first = renderPanel("/admin/login", [], minimalHero);
    const defaultLabelHero = screen.getByRole("complementary", { name: "Hình lá trang trí" });
    expect(defaultLabelHero.querySelector("img")?.getAttribute("src")).toBe("/anh/dang-nhap.svg");
    expect(within(defaultLabelHero).getByRole("heading", { level: 2 }).textContent).toBe(
      "Dữ liệu quản trị của bạn ở cùng một nơi.",
    );
    expect(defaultLabelHero.textContent).toContain("Tiếng Việt trước, tiền tính bằng đồng, tìm không cần dấu.");
    first.unmount();

    const partialHero: Boot = {
      ...boot,
      panel: {
        ...boot.panel,
        brand: {
          ...boot.panel.brand,
          login_hero: { image_url: "/anh/dang-nhap.svg", title: "Tiêu đề riêng." },
        },
      },
    };
    renderPanel("/admin/login", [], partialHero);
    const hero = screen.getByRole("complementary", { name: "Hình lá trang trí" });
    expect(within(hero).getByRole("heading", { level: 2 }).textContent).toBe("Tiêu đề riêng.");
    expect(hero.textContent).toContain("Tiếng Việt trước, tiền tính bằng đồng, tìm không cần dấu.");
  });

  it("drops the hero's title and text, and the footer, when the panel sends them empty", () => {
    const withBrand = (brand: Partial<Boot["panel"]["brand"]>): Boot => ({
      ...boot,
      panel: { ...boot.panel, brand: { ...boot.panel.brand, ...brand } },
    });
    const image_url = "/anh/dang-nhap.svg";
    const { unmount } = renderPanel("/admin/login", [], withBrand({ login_hero: { image_url }, login_footer: "© Tiệm bánh Lá" }));
    expect(within(screen.getByRole("complementary")).getByRole("heading")).toBeTruthy();
    expect(screen.getByText("© Tiệm bánh Lá")).toBeTruthy();
    expect(screen.queryByText(/dựng bằng Tinoleaf/)).toBeNull();
    unmount();

    renderPanel("/admin/login", [], withBrand({ login_hero: { image_url, title: "", text: "" }, login_footer: "" }));
    expect(screen.getByRole("complementary").textContent).toBe("");
    expect(screen.queryByText(/dựng bằng Tinoleaf/)).toBeNull();
  });

  it("leaves the hero image frame empty when login_hero image fails to load or is off-origin", () => {
    const compactBoot = fixture("boot.shop-compact") as Boot;
    const first = renderPanel("/admin/login", [], compactBoot);
    const hero = screen.getByRole("complementary", { name: "Không gian cửa hàng" });
    const img = hero.querySelector("img");
    expect(img).not.toBeNull();
    fireEvent.error(img!);
    expect(hero.querySelector("img")).toBeNull();
    expect(within(hero).getByRole("heading", { level: 2 }).textContent).toBe(
      "Quản lý đơn hàng và hàng hoá tại một nơi.",
    );
    first.unmount();

    const unsafeHero: Boot = {
      ...boot,
      panel: {
        ...boot.panel,
        brand: {
          ...boot.panel.brand,
          login_hero: { image_url: "https://evil.test/hero.svg", label: "Khung riêng" },
        },
      },
    };
    renderPanel("/admin/login", [], unsafeHero);
    expect(screen.getByRole("complementary", { name: "Khung riêng" }).querySelector("img")).toBeNull();
  });

  it("login page with login_hero passes axe in light and dark modes", async () => {
    const user = userEvent.setup();
    const compactBoot = fixture("boot.shop-compact") as Boot;
    const view = renderPanel("/admin/login", [], compactBoot);

    const lightResults = await axe.run(view.container, {
      runOnly: { type: "tag", values: WCAG_TAGS },
      rules: { "color-contrast": { enabled: false } },
    });
    expect(lightResults.violations).toEqual([]);

    await user.click(screen.getByRole("button", { name: "Đổi giao diện sáng / tối" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    const darkResults = await axe.run(view.container, {
      runOnly: { type: "tag", values: WCAG_TAGS },
      rules: { "color-contrast": { enabled: false } },
    });
    expect(darkResults.violations).toEqual([]);
  }, 15_000);
});

describe("two-step sign-in", () => {
  const challenge = login(() => json(fixture("login-challenge-response.2fa")));
  const code =
    (res: () => Response): Route =>
    (req) =>
      req.url.pathname === "/admin/_login/2fa" && req.method === "POST" ? res() : undefined;

  it("shows no steps before the server asks for a code", () => {
    renderPanel("/admin/login");
    expect(screen.queryByRole("list", { name: /bước/i })).toBeNull();
  });

  it("asks for the 6-digit code after the password and signs in with it", async () => {
    const user = userEvent.setup();
    const { sent, router } = renderPanel("/admin/login", [challenge, code(() => new Response(null, { status: 204 }))]);
    await signIn(user);
    expect(await screen.findByRole("heading", { level: 1, name: "Nhập mã xác thực" })).toBeTruthy();
    const steps = screen.getByRole("list", { name: /bước/i });
    expect(within(steps).getByText("Mã 6 số").closest("li")?.getAttribute("aria-current")).toBe("step");
    await user.keyboard("123456");
    await waitFor(() => expect(sent("POST", "_login/2fa")).toHaveLength(1));
    expect(sent("POST", "_login/2fa")[0]?.body).toEqual({ code: "123456" });
    await waitFor(() => expect(router.current()).toBe("/admin"));
  });

  it("a wrong code shows the server's text and stays on the code step", async () => {
    const user = userEvent.setup();
    const wrong = { message: "Dữ liệu không hợp lệ.", errors: { code: ["Mã xác thực không đúng hoặc đã được dùng."] } };
    renderPanel("/admin/login", [challenge, code(() => json(wrong, 422))]);
    await signIn(user);
    await screen.findByRole("heading", { level: 1, name: "Nhập mã xác thực" });
    await user.keyboard("000000");
    expect((await screen.findByRole("alert")).textContent).toContain("Mã xác thực không đúng hoặc đã được dùng.");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Nhập mã xác thực");
  });

  it("a recovery code goes to the same endpoint", async () => {
    const user = userEvent.setup();
    const { sent } = renderPanel("/admin/login", [challenge, code(() => new Response(null, { status: 204 }))]);
    await signIn(user);
    await user.click(await screen.findByRole("button", { name: "Dùng mã khôi phục" }));
    await user.type(screen.getByLabelText("Mã khôi phục"), "7k3qd-m9xab");
    await user.click(screen.getByRole("button", { name: "Xác nhận" }));
    await waitFor(() => expect(sent("POST", "_login/2fa")[0]?.body).toEqual({ code: "7k3qd-m9xab" }));
  });

  it("asks again with an empty box when the server needs one more code", async () => {
    const user = userEvent.setup();
    let codes = 0;
    const { sent, router } = renderPanel("/admin/login", [
      challenge,
      code(() => (++codes === 1 ? json(fixture("login-challenge-response.2fa")) : new Response(null, { status: 204 }))),
    ]);
    await signIn(user);
    await screen.findByRole("heading", { level: 1, name: "Nhập mã xác thực" });
    await user.keyboard("123456");
    expect((await screen.findByRole("status")).textContent).toContain("Cần thêm một mã nữa.");
    expect(router.current()).toBe("/admin/login");
    // Typed with no click: the emptied first box has the focus.
    await user.keyboard("654321");
    await waitFor(() => expect(sent("POST", "_login/2fa").map((req) => req.body)).toEqual([{ code: "123456" }, { code: "654321" }]));
    await waitFor(() => expect(router.current()).toBe("/admin"));
  });

  it("429 on the code goes back to the password with the wait", async () => {
    const user = userEvent.setup();
    const body = fixture("error.too-many-attempts");
    renderPanel("/admin/login", [challenge, code(() => json(body, 429, { "Retry-After": "300" }))]);
    await signIn(user);
    await screen.findByRole("heading", { level: 1, name: "Nhập mã xác thực" });
    await user.keyboard("111111");
    expect((await screen.findByRole("alert")).textContent).toContain("Thử lại sau 5 phút.");
    expect(screen.getByLabelText("Mật khẩu")).toBeTruthy();
    expect(screen.queryByRole("list", { name: /bước/i })).toBeNull();
  });

  it("has no staff badge with hide_staff_badge, and no language switch in a panel of one language", () => {
    const panel = { ...boot.panel, area: "staff" as const };
    const { unmount } = renderPanel("/admin/login", [], { ...boot, panel });
    expect(screen.getByText("NHÂN VIÊN")).toBeTruthy();
    expect(screen.getByRole("tab", { name: "English" })).toBeTruthy();
    unmount();
    renderPanel("/admin/login", [], { ...boot, panel: { ...panel, hide_staff_badge: true, single_locale: true } });
    expect(screen.queryByText("NHÂN VIÊN")).toBeNull();
    expect(screen.queryByRole("tab", { name: "English" })).toBeNull();
  });

  it("a staff panel shows the staff badge on the sign-in page", () => {
    renderPanel("/admin/login", [], fixture("boot.staff") as Boot);
    expect(screen.getAllByText("NHÂN VIÊN").length).toBeGreaterThan(0);
  });
});

describe("sign-in checked by the app (Boot.external_sign_in)", () => {
  const external = fixture("boot.external-sign-in") as Boot;
  const refusal = { message: "Dữ liệu không hợp lệ.", errors: { email: ["Tài khoản đang tạm khoá."] } };

  it("has no Remember me and never sends it", async () => {
    const user = userEvent.setup();
    const { sent } = renderPanel("/admin/login", [login(() => new Response(null, { status: 204 }))], external);
    expect(screen.queryByRole("checkbox")).toBeNull();
    await signIn(user);
    await waitFor(() => expect(sent("POST", "_login")).toHaveLength(1));
    expect(sent("POST", "_login")[0]?.body).toEqual({ email: "minhanh@example.com", password: "sai-mat-khau" });
  });

  it("keeps the forgot password link", () => {
    renderPanel("/admin/login", [], { ...external, password_reset: true });
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.getByRole("link", { name: "Quên mật khẩu?" })).toBeTruthy();
  });

  it("shows the refusal under the email box, until the next try", async () => {
    const user = userEvent.setup();
    let refused = true;
    renderPanel(
      "/admin/login",
      [login(() => (refused ? json(refusal, 422) : json(fixture("error.too-many-attempts"), 429, { "Retry-After": "300" })))],
      external,
    );
    await signIn(user);
    const text = await screen.findByText("Tài khoản đang tạm khoá.");
    const email = screen.getByLabelText("Email");
    expect(email.getAttribute("aria-describedby")).toBe(text.id);
    expect(email.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getAllByRole("alert")).toEqual([text]);

    refused = false;
    await user.click(screen.getByRole("button", { name: "Đăng nhập" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Thử lại sau 5 phút.");
    expect(screen.queryByText("Tài khoản đang tạm khoá.")).toBeNull();
    expect(email.getAttribute("aria-invalid")).toBeNull();
  });

  it.each([
    ["the 6 boxes", false],
    ["the recovery code box", true],
  ])("shows the refusal of a code under %s", async (_name, recovery) => {
    const user = userEvent.setup();
    const wrong = { message: "Dữ liệu không hợp lệ.", errors: { code: ["Mã đã hết hạn, xin mã mới."] } };
    renderPanel(
      "/admin/login",
      [
        login(() => json(fixture("login-challenge-response.2fa"))),
        ({ url }) => (url.pathname === "/admin/_login/2fa" ? json(wrong, 422) : undefined),
      ],
      external,
    );
    await signIn(user);
    await screen.findByRole("heading", { level: 1, name: "Nhập mã xác thực" });
    if (recovery) await user.click(screen.getByRole("button", { name: "Dùng mã khôi phục" }));
    await user.keyboard(recovery ? "7k3qd-m9xab{Enter}" : "000000");
    const text = await screen.findByText("Mã đã hết hạn, xin mã mới.");
    expect(screen.getAllByRole("alert")).toEqual([text]);
    const box = recovery ? screen.getByLabelText("Mã khôi phục") : screen.getAllByRole("textbox")[0]!;
    expect(box.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(box.getAttribute("aria-invalid")).toBe("true");
    await user.click(screen.getByRole("button", { name: "Quay lại đăng nhập" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("leaves the refusal in the banner when the panel checks the password itself", async () => {
    const user = userEvent.setup();
    renderPanel("/admin/login", [login(() => json(refusal, 422))]);
    await signIn(user);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Tài khoản đang tạm khoá.");
    expect(screen.getByLabelText("Email").getAttribute("aria-invalid")).toBeNull();
    expect(screen.getByRole("checkbox", { name: "Ghi nhớ đăng nhập" })).toBeTruthy();
  });
});

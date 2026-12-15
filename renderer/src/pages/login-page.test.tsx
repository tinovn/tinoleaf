// Sign-in page through the whole app: the server's 422 text as sent, minutes from Retry-After on 429, the safe
// `next` target, and nothing of the frame before signing in.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { Boot } from "../schema";
import { boot, fixture, json, renderPanel, type Route } from "../test-utils/render-panel";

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

  it("a demo panel fills the form with its first account and switches to another", async () => {
    const user = userEvent.setup();
    const demo = fixture("boot.demo") as Boot;
    const ok = login(() => new Response(null, { status: 204 }));
    const { sent } = renderPanel("/admin/login", [ok], { ...demo, panel: { ...demo.panel, path: "/admin" } });
    expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe("admin@example.com");
    expect((screen.getByLabelText("Mật khẩu") as HTMLInputElement).value).toBe("tinoleaf-demo-2026");
    await user.click(screen.getByRole("button", { name: /Người dùng không có quyền/ }));
    expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe("user@example.com");
    expect(screen.getByRole("button", { name: /Người dùng không có quyền/ }).getAttribute("aria-pressed")).toBe("true");
    await user.click(screen.getByRole("button", { name: "Đăng nhập" }));
    await waitFor(() => expect(sent("POST", "_login")).toHaveLength(1));
    expect(sent("POST", "_login")[0]?.body).toEqual({ email: "user@example.com", password: "tinoleaf-demo-2026" });
  });

  it("a panel without demo accounts shows none and starts empty", () => {
    renderPanel("/admin/login");
    expect(screen.queryByText("Tài khoản demo")).toBeNull();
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

  it("a staff panel shows the staff badge on the sign-in page", () => {
    renderPanel("/admin/login", [], fixture("boot.staff") as Boot);
    expect(screen.getAllByText("NHÂN VIÊN").length).toBeGreaterThan(0);
  });
});

// "Forgot password?" through the whole app (Boot.password_reset, http-contract.md §4): the link on the login page
// only when Boot offers it, the same banner whatever _forgot-password says, the token read once and dropped from
// the address bar, the server's 422 texts as sent, and the login page after a reset (never signed in).
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Boot } from "../schema";
import { fixture, json, renderPanel, type Route } from "../test-utils/render-panel";

vi.mock("../brand/leaf-scene-engine", () => ({ mountLeafScene: vi.fn() }));

interface AxeRunner {
  run(
    context: Document | Element,
    options?: { runOnly?: { type: "tag"; values: string[] }; rules?: Record<string, { enabled: boolean }> },
  ): Promise<{ violations: unknown[] }>;
}

const req = createRequire(resolve(process.cwd(), "package.json"));
const axe = createRequire(req.resolve("@axe-core/playwright"))("axe-core") as AxeRunner;
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

const resetBoot = fixture("boot.shop-password-reset") as Boot;
const TOKEN = "q1x0bW5vcHFyc3R1dnd4eXphYmNkZWZnaGlqa2xtbm8";
const LINK = `/admin/reset-password?token=${TOKEN}&email=minhanh%40example.com`;

const post =
  (path: string, res: () => Response): Route =>
  (r) =>
    r.url.pathname === `/admin/${path}` && r.method === "POST" ? res() : undefined;

const notice = (title: string) => json({ notification: { status: "success", title } });

const validation = (field: string, message: string) => json({ message, errors: { [field]: [message] } }, 422);

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe("password reset pages", () => {
  it("the login page links to them only when Boot offers password reset", async () => {
    const user = userEvent.setup();
    const plain = renderPanel("/admin/login");
    expect(screen.queryByRole("link", { name: "Quên mật khẩu?" })).toBeNull();
    plain.unmount();

    const { router, requests } = renderPanel("/admin/login", [], resetBoot);
    await user.click(screen.getByRole("link", { name: "Quên mật khẩu?" }));
    expect(router.current()).toBe("/admin/forgot-password");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Khôi phục mật khẩu");
    expect(requests).toHaveLength(0);
  });

  it("without password reset the paths stay resource slugs", async () => {
    const { sent } = renderPanel("/admin/forgot-password");
    await waitFor(() => expect(sent("GET", "_schema")).toHaveLength(1));
    expect(sent("GET", "_schema")[0]?.url.searchParams.get("page")).toBe("forgot-password");
    expect(screen.queryByRole("heading", { name: "Khôi phục mật khẩu" })).toBeNull();
  });

  it("forgot password shows the same banner after any 200 and sends the email as typed", async () => {
    const user = userEvent.setup();
    const { sent } = renderPanel(
      "/admin/forgot-password",
      [post("_forgot-password", () => notice("Nếu email có tài khoản, liên kết đặt lại mật khẩu đã được gửi."))],
      resetBoot,
    );
    await user.type(screen.getByLabelText("Email"), "minhanh@example.com");
    await user.click(screen.getByRole("button", { name: "Gửi liên kết đặt lại" }));
    expect((await screen.findByRole("status")).textContent).toContain(
      "Nếu email tồn tại trong hệ thống, liên kết đặt lại mật khẩu đã được gửi.",
    );
    expect(sent("POST", "_forgot-password")[0]?.body).toEqual({ email: "minhanh@example.com" });
    expect(screen.getByRole("link", { name: "Quay lại đăng nhập" }).getAttribute("href")).toBe("/admin/login");
  });

  it("forgot password shows the server's 422 under the box and the wait on 429", async () => {
    const user = userEvent.setup();
    let answer = () => validation("email", "Email không đúng định dạng.");
    renderPanel("/admin/forgot-password", [post("_forgot-password", () => answer())], resetBoot);
    await user.type(screen.getByLabelText("Email"), "khong-phai-email");
    await user.click(screen.getByRole("button", { name: "Gửi liên kết đặt lại" }));
    expect(await screen.findByText("Email không đúng định dạng.")).toBeTruthy();
    expect(screen.getByLabelText("Email").getAttribute("aria-invalid")).toBe("true");

    answer = () => json({ message: "Too Many Requests" }, 429, { "Retry-After": "840" });
    await user.click(screen.getByRole("button", { name: "Gửi liên kết đặt lại" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Thử lại sau 14 phút.");
  });

  it("reset reads the token once, drops it from the address bar, and opens the login page after the reset", async () => {
    const user = userEvent.setup();
    const replace = vi.spyOn(window.history, "replaceState");
    const { router, sent } = renderPanel(
      LINK,
      [post("_reset-password", () => notice("Đã đặt lại mật khẩu. Đăng nhập bằng mật khẩu mới."))],
      resetBoot,
    );
    await waitFor(() => expect(router.current()).toBe("/admin/reset-password"));
    expect(window.location.search).toBe("");
    expect(replace).toHaveBeenCalledWith(null, "", "/admin/reset-password");
    expect(screen.getByText(/minhanh@example\.com/)).toBeTruthy();

    await user.type(screen.getByLabelText("Mật khẩu mới"), "mat-khau-moi-rat-dai");
    await user.type(screen.getByLabelText("Nhập lại mật khẩu mới"), "mat-khau-moi-rat-dai");
    await user.click(screen.getByRole("button", { name: "Đặt lại mật khẩu" }));

    await waitFor(() => expect(router.current()).toBe("/admin/login"));
    expect(sent("POST", "_reset-password")[0]?.body).toEqual({
      email: "minhanh@example.com",
      token: TOKEN,
      password: "mat-khau-moi-rat-dai",
      password_confirmation: "mat-khau-moi-rat-dai",
    });
    expect(await screen.findByText("Đã đặt lại mật khẩu. Đăng nhập bằng mật khẩu mới.")).toBeTruthy();
    // Never signed in: the login page, and no _me call.
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Đăng nhập Tiệm bánh Lá");
    expect(sent("GET", "_me")).toHaveLength(0);
  });

  it("a bad link shows the server's text with a way to ask for a new one; field errors stay under their box", async () => {
    const user = userEvent.setup();
    let answer = () => validation("password", "Mật khẩu mới cần ít nhất 12 ký tự.");
    renderPanel(LINK, [post("_reset-password", () => answer())], resetBoot);
    await user.type(screen.getByLabelText("Mật khẩu mới"), "ngan");
    await user.type(screen.getByLabelText("Nhập lại mật khẩu mới"), "ngan");
    await user.click(screen.getByRole("button", { name: "Đặt lại mật khẩu" }));
    expect(await screen.findByText("Mật khẩu mới cần ít nhất 12 ký tự.")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();

    answer = () => validation("token", "Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.");
    await user.click(screen.getByRole("button", { name: "Đặt lại mật khẩu" }));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.",
    );
    expect(screen.getByRole("link", { name: "Yêu cầu liên kết mới" }).getAttribute("href")).toBe(
      "/admin/forgot-password",
    );
  });

  it("a link without its token asks for a new one and has no form", () => {
    renderPanel("/admin/reset-password?email=minhanh%40example.com", [], resetBoot);
    expect(screen.getByRole("alert").textContent).toContain("Liên kết đặt lại mật khẩu không đầy đủ.");
    expect(screen.queryByLabelText("Mật khẩu mới")).toBeNull();
    expect(screen.getByRole("link", { name: "Yêu cầu liên kết mới" })).toBeTruthy();
  });

  it("both pages pass axe", async () => {
    const forgot = renderPanel("/admin/forgot-password", [], resetBoot);
    const forgotResults = await axe.run(forgot.container, {
      runOnly: { type: "tag", values: WCAG_TAGS },
      rules: { "color-contrast": { enabled: false } },
    });
    expect(forgotResults.violations).toEqual([]);
    forgot.unmount();

    const reset = renderPanel(LINK, [], resetBoot);
    const resetResults = await axe.run(reset.container, {
      runOnly: { type: "tag", values: WCAG_TAGS },
      rules: { "color-contrast": { enabled: false } },
    });
    expect(resetResults.violations).toEqual([]);
  }, 15_000);
});

// Profile page through the whole app: what shows follows Page.profile, the password change sends the three fields
// and shows the server's text under its field, two-step sign-in goes password → QR → code → recovery codes, and
// signing out the other sessions asks for the password.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { Boot, Page } from "../../schema";
import { fixture, json, renderPanel, type Route } from "../../test-utils/render-panel";

const staffBoot = fixture("boot.staff") as Boot;
const at =
  (method: string, path: string, res: () => Response): Route =>
  (req) =>
    req.method === method && req.url.pathname === `/admin/${path}` ? res() : undefined;
const noContent = () => new Response(null, { status: 204 });
const me = at("GET", "_me", () => json(fixture("me.staff")));
const sessions = at("GET", "_profile/sessions", () => json(fixture("sessions-response")));

function profilePage(change: (page: Page) => void): Route {
  const page = fixture("page.profile") as Page;
  change(page);
  return (req) =>
    req.url.pathname === "/admin/_schema" && req.url.searchParams.get("page") === "profile" ? json(page) : undefined;
}

describe("profile page", () => {
  it("draws the staff frame, both cards and the sessions table", async () => {
    renderPanel("/admin/profile", [me, sessions], staffBoot);
    expect(await screen.findByRole("heading", { level: 1, name: "Hồ sơ và bảo mật" })).toBeTruthy();
    expect(screen.getAllByText("NHÂN VIÊN").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Sản xuất").length).toBeGreaterThan(0);
    expect(screen.getByText("Xác thực hai bước")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Đổi mật khẩu" })).toBeTruthy();
    expect(await screen.findByText("Safari trên iPhone")).toBeTruthy();
    expect(screen.queryByText("3f9c2a7d1e8b4c6a9f0d2e1b7c4a8e3d")).toBeNull();
  });

  it("says whether the app is linked and how many recovery codes are left", async () => {
    const on = profilePage((page) => {
      page.profile = { ...page.profile!, two_factor_enabled: true, recovery_codes_left: 3 };
    });
    renderPanel("/admin/profile", [me, sessions, on], staffBoot);
    expect(await screen.findByText("Đã liên kết")).toBeTruthy();
    expect(screen.getByText("3 mã")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tắt xác thực hai bước" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tạo lại mã khôi phục" })).toBeTruthy();
  });

  it("leaves out what the panel does not offer", async () => {
    const only = profilePage((page) => {
      page.profile = { ...page.profile!, two_factor: false, sessions: false };
    });
    const { requests } = renderPanel("/admin/profile", [me, only], staffBoot);
    await screen.findByRole("heading", { name: "Đổi mật khẩu" });
    expect(screen.queryByText("Xác thực hai bước")).toBeNull();
    expect(requests.some((r) => r.url.pathname === "/admin/_profile/sessions")).toBe(false);
  });

  it("changes the password and shows the server's text under its field", async () => {
    const user = userEvent.setup();
    let calls = 0;
    const change = at("POST", "_profile/password", () =>
      ++calls === 1
        ? json({ message: "Dữ liệu không hợp lệ.", errors: { current_password: ["Mật khẩu hiện tại không đúng."] } }, 422)
        : noContent(),
    );
    const { sent } = renderPanel("/admin/profile", [me, sessions, change], staffBoot);
    await screen.findByRole("heading", { name: "Đổi mật khẩu" });
    await user.type(screen.getAllByLabelText("Mật khẩu hiện tại")[0]!, "sai");
    await user.type(screen.getByLabelText("Mật khẩu mới"), "mat khau moi rat dai");
    await user.type(screen.getByLabelText("Nhập lại mật khẩu mới"), "mat khau moi rat dai");
    await user.click(screen.getByRole("button", { name: "Đổi mật khẩu" }));
    expect(await screen.findByText("Mật khẩu hiện tại không đúng.")).toBeTruthy();
    expect(screen.getAllByLabelText("Mật khẩu hiện tại")[0]!.getAttribute("aria-invalid")).toBe("true");
    expect(sent("POST", "_profile/password")[0]?.body).toEqual({
      current_password: "sai",
      password: "mat khau moi rat dai",
      password_confirmation: "mat khau moi rat dai",
    });
    await user.click(screen.getByRole("button", { name: "Đổi mật khẩu" }));
    expect(await screen.findByText("Đã đổi mật khẩu. Các phiên đăng nhập khác đã bị đăng xuất.")).toBeTruthy();
  });

  it("turns two-step sign-in on: password, QR code, first code, recovery codes", async () => {
    const user = userEvent.setup();
    const routes = [
      me,
      sessions,
      at("POST", "_profile/2fa/setup", () => json(fixture("two-factor-setup-response"))),
      at("POST", "_profile/2fa/confirm", () => json(fixture("recovery-codes-response"))),
    ];
    const { sent } = renderPanel("/admin/profile", routes, staffBoot);
    await user.click(await screen.findByRole("button", { name: "Bật xác thực hai bước" }));
    const ask = await screen.findByRole("dialog");
    await user.type(within(ask).getByLabelText("Mật khẩu hiện tại"), "password");
    await user.click(within(ask).getByRole("button", { name: "Tiếp tục" }));
    const scan = await screen.findByRole("dialog", { name: "Quét mã bằng ứng dụng xác thực" });
    expect(within(scan).getByRole("img", { name: "Mã QR để thêm tài khoản vào ứng dụng xác thực" })).toBeTruthy();
    expect(within(scan).getByText("JBSW Y3DP EHPK 3PXP JBSW Y3DP EHPK 3PXP")).toBeTruthy();
    expect(sent("POST", "_profile/2fa/setup")[0]?.body).toEqual({ current_password: "password" });
    await user.click(within(scan).getAllByRole("textbox")[0]!);
    await user.keyboard("123456");
    const codes = await screen.findByRole("dialog", { name: "Lưu mã khôi phục" });
    expect(within(codes).getAllByRole("listitem")).toHaveLength(8);
    expect(sent("POST", "_profile/2fa/confirm")[0]?.body).toEqual({ code: "123456" });
    await user.click(within(codes).getByRole("button", { name: "Tôi đã lưu các mã" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("signs out the other sessions after the password", async () => {
    const user = userEvent.setup();
    const revoke = at("POST", "_profile/sessions/revoke-others", noContent);
    const { sent } = renderPanel("/admin/profile", [me, sessions, revoke], staffBoot);
    await screen.findByText("Safari trên iPhone");
    await user.click(screen.getByRole("button", { name: "Đăng xuất các phiên khác" }));
    const ask = await screen.findByRole("dialog");
    await user.type(within(ask).getByLabelText("Mật khẩu hiện tại"), "password");
    await user.click(within(ask).getByRole("button", { name: "Đăng xuất các phiên khác" }));
    await waitFor(() => expect(sent("POST", "_profile/sessions/revoke-others")[0]?.body).toEqual({ current_password: "password" }));
    expect(await screen.findByText("Đã đăng xuất các phiên khác.")).toBeTruthy();
  });

  it("links the profile from the account menu with the user's roles", async () => {
    const user = userEvent.setup();
    renderPanel("/admin/profile", [me, sessions], staffBoot);
    await user.click(await screen.findByRole("button", { name: /Lê Minh Anh/ }));
    expect(screen.getAllByText("Chủ cửa hàng").length).toBeGreaterThan(0);
    expect(screen.getByRole("menuitem", { name: "Hồ sơ và bảo mật" }).getAttribute("href")).toBe("/admin/profile");
  });
});

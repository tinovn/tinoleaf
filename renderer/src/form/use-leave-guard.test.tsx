// useLeaveGuard on a screen of the host application: the same leave question as the built-in forms.
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { App } from "../app";
import { createApiClient } from "../api/client";
import { createQueryClient } from "../api/queries";
import { createSessionGuard } from "../api/session-guard";
import { createRouter, goToLogin } from "../router";
import { boot, fixture, json } from "../test-utils/render-panel";
import { useLeaveGuard } from "./use-leave-guard";

function Draft() {
  const [text, setText] = useState("");
  const guard = useLeaveGuard({ dirty: text !== "" });
  return (
    <div>
      {guard.sessionBanner}
      <input aria-label="Bản nháp" value={text} onChange={(event) => setText(event.target.value)} />
      <button type="button" onClick={guard.bypassLeaveGuard}>
        Đã lưu
      </button>
      {guard.leaveDialog}
    </div>
  );
}

function start() {
  window.history.replaceState(null, "", "/admin");
  let expired = false;
  const onSignedOut = vi.fn();
  const router = createRouter();
  const api = createApiClient({
    base: "/admin",
    guard: createSessionGuard({ reload: () => {}, toLogin: () => goToLogin(router, "/admin"), onSignedOut }),
    cookie: () => "",
    fetch: async (input) => {
      const url = new URL(String(input), "http://panel.test");
      if (expired) return json({}, 401);
      if (url.pathname === "/admin/_me") return json(fixture("me.admin"));
      if (url.pathname === "/admin/_schema") {
        return json(fixture(url.searchParams.get("page") === "products" ? "page.shop-products-list" : "page.shop-dashboard"));
      }
      if (url.pathname === "/admin/_rows/products") return json(fixture("rows.shop-products"));
      return json({}, 404);
    },
  });
  render(<App boot={boot} router={router} api={api} queryClient={createQueryClient()} overlays={<Draft />} />);
  return { onSignedOut, expire: () => (expired = true) };
}

const products = () => screen.findByRole("link", { name: "Sản phẩm" });

describe("useLeaveGuard", () => {
  it("lets a clean screen go", async () => {
    start();
    await screen.findByRole("textbox", { name: "Bản nháp" });
    await userEvent.click(await products());
    await waitFor(() => expect(window.location.pathname).toBe("/admin/products"));
    expect(screen.queryByText("Rời trang khi chưa lưu?")).toBeNull();
  });

  it("asks while dirty: stay keeps the text, discard leaves", async () => {
    const user = userEvent.setup();
    start();
    const input = await screen.findByRole<HTMLInputElement>("textbox", { name: "Bản nháp" });
    await user.type(input, "xin chào");
    await user.click(await products());
    await user.click(await screen.findByRole("button", { name: "Ở lại tiếp tục sửa" }));
    expect(window.location.pathname).toBe("/admin");
    expect(input.value).toBe("xin chào");

    await user.click(await products());
    await user.click(await screen.findByRole("button", { name: "Bỏ thay đổi và rời trang" }));
    await waitFor(() => expect(window.location.pathname).toBe("/admin/products"));
  });

  it("does not ask after bypassLeaveGuard", async () => {
    const user = userEvent.setup();
    start();
    await user.type(await screen.findByRole("textbox", { name: "Bản nháp" }), "xong");
    await user.click(screen.getByRole("button", { name: "Đã lưu" }));
    await user.click(await products());
    await waitFor(() => expect(window.location.pathname).toBe("/admin/products"));
  });

  it("holds the screen when the session ends, and giving up counts as signed out", async () => {
    const user = userEvent.setup();
    const { expire, onSignedOut } = start();
    await user.type(await screen.findByRole("textbox", { name: "Bản nháp" }), "đang viết");
    expire();
    window.dispatchEvent(new Event("focus"));
    const giveUp = await screen.findByRole("button", { name: "Bỏ thay đổi và đăng nhập lại" });
    expect(onSignedOut).not.toHaveBeenCalled();
    await user.click(giveUp);
    await screen.findByLabelText("Email");
    expect(onSignedOut).toHaveBeenCalledTimes(1);
  });
});

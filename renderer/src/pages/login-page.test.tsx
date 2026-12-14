// Sign-in page through the whole app: the server's 422 text as sent, minutes from Retry-After on 429, the safe
// `next` target, and nothing of the frame before signing in.
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { fixture, json, renderPanel, type Route } from "../test-utils/render-panel";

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
});

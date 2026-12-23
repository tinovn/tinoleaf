// @vitest-environment node
// The fixture server answers like a Tinoleaf server: shell with data-boot, security headers and CSP, 401 before
// sign-in, 204 sign-in, CSRF error without the header.
import { createServer } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CSP, createFixtureHandler } from "./fixture-server.mjs";

let server;
let origin;

beforeAll(async () => {
  const handler = createFixtureHandler({});
  server = createServer((req, res) => void handler(req, res));
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  origin = `http://127.0.0.1:${server.address().port}`;
});

afterAll(() => new Promise((done) => server.close(done)));

describe("fixture server", () => {
  it("serves the shell with data-boot and the security headers", async () => {
    const res = await fetch(`${origin}/admin/products`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-security-policy")).toBe(CSP);
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    const html = await res.text();
    expect(html).toContain('<div id="tinoleaf" data-boot="{&quot;schema&quot;:1');
    expect(html).not.toMatch(/<script>|<style/);
  });

  it("401 before sign-in, then 204 sign-in and _me", async () => {
    expect((await fetch(`${origin}/admin/_me`)).status).toBe(401);
    const first = await fetch(`${origin}/admin/_me`);
    const xsrf = /XSRF-TOKEN=([^;]+)/.exec(first.headers.get("set-cookie") ?? "")[1];
    const login = await fetch(`${origin}/admin/_login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": decodeURIComponent(xsrf), Cookie: `XSRF-TOKEN=${xsrf}` },
      body: JSON.stringify({ email: "minhanh@example.com", password: "password" }),
    });
    expect(login.status).toBe(204);
    const session = /tinoleaf_fixture_session=([^;]+)/.exec(login.headers.get("set-cookie") ?? "")[1];
    const me = await fetch(`${origin}/admin/_me`, { headers: { Cookie: `tinoleaf_fixture_session=${session}` } });
    expect(me.status).toBe(200);
    expect(me.headers.get("cache-control")).toBe("no-store");
    expect((await me.json()).id).toBe("1");
  });

  it("a write without the XSRF header is a CSRF error", async () => {
    const res = await fetch(`${origin}/admin/_login`, { method: "POST", body: "{}" });
    expect(res.status).toBe(403);
    expect(res.headers.get("x-csrf-error")).toBe("token-mismatch");
  });

  it("serves the app page and every page of the tab cluster", async () => {
    const first = await fetch(`${origin}/admin/_me`);
    const xsrf = /XSRF-TOKEN=([^;]+)/.exec(first.headers.get("set-cookie") ?? "")[1];
    const login = await fetch(`${origin}/admin/_login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": decodeURIComponent(xsrf), Cookie: `XSRF-TOKEN=${xsrf}` },
      body: JSON.stringify({ email: "minhanh@example.com", password: "password" }),
    });
    const session = /tinoleaf_fixture_session=([^;]+)/.exec(login.headers.get("set-cookie") ?? "")[1];
    const get = async (path) =>
      (await fetch(`${origin}/admin/${path}`, { headers: { Cookie: `tinoleaf_fixture_session=${session}` } })).json();

    expect((await get("_schema?page=shift-ops")).blocks[0].component).toBe("support.inbox");
    const root = await get("_schema?page=cai-dat");
    expect(root.page.kind).toBe("cluster");
    for (const item of root.cluster.sections[0].items) {
      expect((await get(`_schema?page=${item.page}`)).page.resource.slug).toBe(item.page);
      expect((await get(`_rows/${item.page}`)).total).toBeGreaterThan(0);
    }
  });

  it("answers GET _search with accent-insensitive fixture hits and 422 over 100 chars", async () => {
    const first = await fetch(`${origin}/admin/_me`);
    const xsrf = /XSRF-TOKEN=([^;]+)/.exec(first.headers.get("set-cookie") ?? "")[1];
    const login = await fetch(`${origin}/admin/_login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": decodeURIComponent(xsrf), Cookie: `XSRF-TOKEN=${xsrf}` },
      body: JSON.stringify({ email: "minhanh@example.com", password: "password" }),
    });
    const session = /tinoleaf_fixture_session=([^;]+)/.exec(login.headers.get("set-cookie") ?? "")[1];
    const auth = { headers: { Cookie: `tinoleaf_fixture_session=${session}` } };

    const empty = await fetch(`${origin}/admin/_search?q=`, auth);
    expect(empty.status).toBe(200);
    expect(await empty.json()).toEqual({ hits: [] });

    const matched = await fetch(`${origin}/admin/_search?q=banh`, auth);
    expect(matched.status).toBe(200);
    const body = await matched.json();
    expect(body.hits.some((h) => h.title === "Bánh mì nguyên cám")).toBe(true);

    const tooLong = await fetch(`${origin}/admin/_search?q=${"a".repeat(101)}`, auth);
    expect(tooLong.status).toBe(422);
  });
});

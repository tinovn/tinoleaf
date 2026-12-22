// Unit test for `scripts/preview-server.mjs`: verifies SPA fallback, 404 on missing static assets, and strict CSP header.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPreviewHandler, DEMO_CSP } from "./preview-server.mjs";

describe("demo preview static server", () => {
  let tempDist = "";
  let server = null;
  let baseUrl = "";

  beforeAll(async () => {
    tempDist = mkdtempSync(join(tmpdir(), "tinoleaf-demo-preview-"));
    mkdirSync(join(tempDist, "assets"), { recursive: true });
    mkdirSync(join(tempDist, "media"), { recursive: true });
    writeFileSync(join(tempDist, "index.html"), "<!DOCTYPE html><title>Demo</title><div id='tinoleaf'></div>");
    writeFileSync(join(tempDist, "assets/app-123.js"), "console.log('ok');");
    writeFileSync(join(tempDist, "media/avatar-1.svg"), "<svg xmlns='http://www.w3.org/2000/svg'></svg>");

    server = createServer(createPreviewHandler(tempDist));
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (tempDist) rmSync(tempDist, { recursive: true, force: true });
  });

  it("serves index.html with CSP on /demo and SPA sub-routes, and 404 on missing static files", async () => {
    for (const route of ["/demo", "/demo/", "/demo/phong-kham", "/demo/phong-kham/lich-hen/1/edit"]) {
      const res = await fetch(`${baseUrl}${route}`);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-security-policy")).toBe(DEMO_CSP);
      expect(res.headers.get("content-type")).toContain("text/html");
      expect(await res.text()).toContain("id='tinoleaf'");
    }

    const assetOk = await fetch(`${baseUrl}/demo/assets/app-123.js`);
    expect(assetOk.status).toBe(200);
    expect(assetOk.headers.get("content-type")).toContain("text/javascript");

    for (const missing of ["/demo/assets/missing.js", "/demo/media/missing.svg", "/demo/phong-kham/_files/bac-si/999/avatar"]) {
      const res = await fetch(`${baseUrl}${missing}`);
      expect(res.status).toBe(404);
      expect(res.headers.get("content-security-policy")).toBe(DEMO_CSP);
    }
  });
});

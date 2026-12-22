#!/usr/bin/env node
// Node standard-library preview server reproducing the exact production nginx behaviour for `/demo`:
// - `/demo` and `/demo/*` without a matching static file serve `dist/index.html` (200 HTML);
// - Missing static assets (`/demo/assets/*`, `/demo/media/*`, `/_files/*`, `/_uploads/*`, or paths with file extensions)
//   return `404 Not Found`;
// - Every response carries the strict demo Content-Security-Policy and security headers.
import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const defaultDist = resolve(here, "../dist");

function readArg(name, fallback) {
  const idx = process.argv.indexOf(`--${name}`);
  return idx >= 0 && process.argv[idx + 1] ? process.argv[idx + 1] : fallback;
}

export const DEMO_CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; " +
  "font-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; " +
  "form-action 'none'; frame-ancestors 'none'";

const MIME_BY_EXT = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".txt": "text/plain; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".ico": "image/x-icon",
};

function detectMime(filePath, buf) {
  const ext = extname(filePath).toLowerCase();
  if (MIME_BY_EXT[ext]) return MIME_BY_EXT[ext];
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return "image/png";
  }
  return "application/octet-stream";
}

function isStaticAssetPath(relPath) {
  if (relPath.startsWith("assets/") || relPath.startsWith("media/")) return true;
  if (relPath.includes("/_files/") || relPath.includes("/_uploads/")) return true;
  const lastSeg = relPath.split("/").pop() ?? "";
  return /\.[a-z0-9]{1,8}$/i.test(lastSeg);
}

export function createPreviewHandler(distDir = defaultDist) {
  const root = resolve(distDir);
  const indexHtmlPath = join(root, "index.html");

  return (req, res) => {
    res.setHeader("Content-Security-Policy", DEMO_CSP);
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "same-origin");

    const method = req.method ?? "GET";
    if (method !== "GET" && method !== "HEAD") {
      res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" }).end("Method Not Allowed");
      return;
    }

    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const pathname = decodeURIComponent(url.pathname);

    if (pathname === "/") {
      res.writeHead(302, { Location: "/demo" }).end();
      return;
    }

    if (pathname !== "/demo" && !pathname.startsWith("/demo/")) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("Not Found");
      return;
    }

    const rel = pathname.slice("/demo".length).replace(/^\/+/, "");
    if (rel.length > 0) {
      const candidate = normalize(join(root, rel));
      if (!candidate.startsWith(root + sep)) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("Not Found");
        return;
      }
      if (existsSync(candidate) && statSync(candidate).isFile()) {
        const buf = readFileSync(candidate);
        const contentType = detectMime(candidate, buf);
        const cache = rel.startsWith("assets/") ? "public, max-age=31536000, immutable" : "no-cache";
        res.writeHead(200, { "Content-Type": contentType, "Cache-Control": cache });
        res.end(method === "HEAD" ? undefined : buf);
        return;
      }
      if (isStaticAssetPath(rel)) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("Not Found");
        return;
      }
    }

    if (!existsSync(indexHtmlPath)) {
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" }).end("dist/index.html missing (run build first)");
      return;
    }
    const html = readFileSync(indexHtmlPath);
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-cache",
    });
    res.end(method === "HEAD" ? undefined : html);
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(readArg("port", process.env.PORT ?? "3761"));
  const host = readArg("host", "127.0.0.1");
  const dist = resolve(readArg("dist", defaultDist));
  const server = createServer(createPreviewHandler(dist));
  server.listen(port, host, () => {
    process.stdout.write(`tinoleaf-demo preview listening on http://${host}:${port}/demo (dist: ${dist})\n`);
  });
}

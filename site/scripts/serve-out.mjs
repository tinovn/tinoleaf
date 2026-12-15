// Lightweight static HTTP server for site/out mimicking sv251 nginx rules:
//  - serves exact files ($uri) and clean URLs ($uri.html) with trailingSlash: false;
//  - 301 redirects /vi/ -> /vi, /docs -> /docs/installation, /vi/docs -> /vi/docs/installation;
//  - returns real HTTP 404 with /404.html (or /vi/404.html under /vi/);
//  - sends the full production security + CSP header (which intersects with each HTML page's script-src meta hashes).
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const OUT_DIR = resolve(fileURLToPath(new URL("../out", import.meta.url)));
const PORT = Number(process.env.PORT ?? process.env.E2E_PORT ?? 3620);
const HOST = process.env.HOST ?? "127.0.0.1";

export const SITE_CSP_HEADER = [
  "default-src 'none'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

const REDIRECTS = new Map([
  ["/vi/", "/vi"],
  ["/docs", "/docs/installation"],
  ["/docs/", "/docs/installation"],
  ["/vi/docs", "/vi/docs/installation"],
  ["/vi/docs/", "/vi/docs/installation"],
]);

function isFile(path) {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

function safeJoin(rel) {
  const full = resolve(OUT_DIR, rel);
  if (full !== OUT_DIR && !full.startsWith(`${OUT_DIR}/`)) return null;
  return full;
}

function securityHeaders() {
  return {
    "Content-Security-Policy": SITE_CSP_HEADER,
    "X-Frame-Options": "DENY",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin",
  };
}

function sendFile(req, res, statusCode, filePath) {
  const ext = extname(filePath).toLowerCase();
  const headers = {
    ...securityHeaders(),
    "Content-Type": MIME[ext] ?? "application/octet-stream",
    "Cache-Control": "no-cache",
  };
  res.writeHead(statusCode, headers);
  if (req.method === "HEAD") {
    res.end();
    return;
  }
  createReadStream(filePath).pipe(res);
}

export function createSiteServer() {
  if (!existsSync(OUT_DIR)) {
    throw new Error(`serve-out: ${OUT_DIR} does not exist (run pnpm -C site build first)`);
  }
  return createServer((req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { ...securityHeaders(), Allow: "GET, HEAD" });
      res.end();
      return;
    }

    let pathname;
    try {
      const url = new URL(req.url ?? "/", `http://${HOST}:${PORT}`);
      pathname = decodeURIComponent(url.pathname);
    } catch {
      res.writeHead(400, securityHeaders());
      res.end("Bad Request");
      return;
    }

    const redirect = REDIRECTS.get(pathname);
    if (redirect) {
      res.writeHead(301, { ...securityHeaders(), Location: redirect });
      res.end();
      return;
    }

    if (pathname === "/") {
      const indexFile = join(OUT_DIR, "index.html");
      if (isFile(indexFile)) return sendFile(req, res, 200, indexFile);
    }

    if (!pathname.endsWith("/")) {
      const rel = pathname.slice(1);
      const exact = safeJoin(rel);
      if (exact && isFile(exact)) return sendFile(req, res, 200, exact);
      const html = safeJoin(`${rel}.html`);
      if (html && isFile(html)) return sendFile(req, res, 200, html);
    }

    const viNotFound = join(OUT_DIR, "vi/404.html");
    const enNotFound = join(OUT_DIR, "404.html");
    const notFoundFile = pathname.startsWith("/vi/") && isFile(viNotFound) ? viNotFound : enNotFound;
    if (isFile(notFoundFile)) {
      return sendFile(req, res, 404, notFoundFile);
    }
    res.writeHead(404, { ...securityHeaders(), "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not Found");
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const server = createSiteServer();
  server.listen(PORT, HOST, () => {
    console.log(`site/out served at http://${HOST}:${PORT}`);
  });
}

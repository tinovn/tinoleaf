// X-XSRF-TOKEN = decodeURIComponent(cookie XSRF-TOKEN), copied as is (http-contract.md §3: Go encrypts the
// cookie, Rust does not; both check it themselves). The renderer never decrypts or parses it.
export function readXsrfToken(cookie: string = document.cookie): string | null {
  for (const part of cookie.split(";")) {
    const eq = part.indexOf("=");
    if (eq < 0 || part.slice(0, eq).trim() !== "XSRF-TOKEN") continue;
    const raw = part.slice(eq + 1).trim();
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }
  return null;
}

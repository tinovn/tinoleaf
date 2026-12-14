// No Vietnamese text outside src/i18n: renderer sentences live in vi.ts/en.ts, server text comes from the schema.
// Comments are dropped first (they may quote the interface); strings, templates and code are checked.
// src/tino-ui is the design system's own copy, with its own labels.
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const VI_LOWER = "àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ";
const VIETNAMESE = new RegExp(`[${VI_LOWER}${VI_LOWER.toUpperCase()}]`);

/** Source without comments, line breaks kept; `open` is true when the file ends inside a string (scan unreliable). */
function dropComments(source: string): { code: string; open: boolean } {
  let code = "";
  let quote: string | null = null;
  for (let i = 0; i < source.length; i++) {
    const c = source[i]!;
    const next = source[i + 1] ?? "";
    if (quote === null && c === "/" && next === "/") {
      const end = source.indexOf("\n", i);
      i = (end === -1 ? source.length : end) - 1;
    } else if (quote === null && c === "/" && next === "*") {
      const end = source.indexOf("*/", i + 2);
      const stop = end === -1 ? source.length : end + 2;
      code += source.slice(i, stop).replace(/[^\n]/g, "");
      i = stop - 1;
    } else if (c === "\\") {
      // An escape inside a string, or inside a regular expression such as /^\//.
      code += c + next;
      i++;
    } else {
      code += c;
      if (quote === null && (c === '"' || c === "'" || c === "`")) quote = c;
      else if (c === quote) quote = null;
    }
  }
  return { code, open: quote !== null };
}

// Vitest runs from renderer/ (pnpm -C renderer test); import.meta.url is not a file URL under jsdom.
const src = resolve(process.cwd(), "src");
const skipped = (path: string) =>
  /^(tino-ui|i18n|test-utils)\//.test(path) || /\.test\.tsx?$/.test(path) || /(^|\/)test-helpers\.tsx$/.test(path);
const files = readdirSync(src, { recursive: true, encoding: "utf8" })
  .map((path) => path.split("\\").join("/"))
  .filter((path) => /\.tsx?$/.test(path) && !skipped(path))
  .sort();

describe("interface text outside src/i18n", () => {
  it("scans the renderer source", () => {
    expect(files).toContain("app.tsx");
    expect(files.length).toBeGreaterThan(20);
  });

  it("has no Vietnamese letter outside comments", () => {
    const found: string[] = [];
    const unreadable: string[] = [];
    for (const path of files) {
      const source = readFileSync(`${src}/${path}`, "utf8");
      const { code, open } = dropComments(source);
      if (open) unreadable.push(path);
      const lines = source.split("\n");
      code.split("\n").forEach((line, n) => {
        if (VIETNAMESE.test(line.normalize("NFC"))) found.push(`src/${path}:${n + 1}: ${lines[n]!.trim()}`);
      });
    }
    expect(unreadable, `files ending inside a string:\n${unreadable.join("\n")}`).toEqual([]);
    expect(found, `move these texts to src/i18n/vi.ts and en.ts:\n${found.join("\n")}`).toEqual([]);
  });
});

describe("dropComments", () => {
  it("drops line and block comments and keeps line numbers", () => {
    const { code, open } = dropComments('a; // Sửa "x\n/* Xoá\n */ b = "Lưu";');
    expect(code).toBe('a; \n\n b = "Lưu";');
    expect(open).toBe(false);
  });

  it("keeps string and template contents, comment marks inside them included", () => {
    const source = "a = \"http://x\" + 'Tạo // y' + `Thêm /* ${b} */ z`;";
    expect(dropComments(source).code).toBe(source);
  });

  it("does not take an escaped slash in a regular expression for a comment", () => {
    expect(dropComments('p.replace(/^\\//, ""); x = "Hủy";').code).toBe('p.replace(/^\\//, ""); x = "Hủy";');
  });

  it("reports a file that ends inside a string", () => {
    expect(dropComments('a = "Tạo').open).toBe(true);
  });
});

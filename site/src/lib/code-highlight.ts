// Lightweight Rust/Go syntax tokenizer matching the site v2 design palette.
// Runs deterministically during static export so pre-rendered HTML already contains highlighted tokens.

export type TokenKind = "kw" | "str" | "com" | "typ" | "fn" | "num" | "pun" | "id";

export interface TokenSegment {
  t: string;
  kind: TokenKind;
}

export interface HighlightedLine {
  n: number;
  text: string;
  segs: TokenSegment[];
}

export const TOKEN_CLASS: Record<TokenKind, string> = {
  kw: "text-tok-kw",
  str: "text-tok-str",
  com: "text-tok-com",
  typ: "text-tok-typ",
  fn: "text-tok-fn",
  num: "text-tok-num",
  pun: "text-tok-pun",
  id: "text-tok-id",
};

const KEYWORDS = new Set([
  "pub",
  "fn",
  "impl",
  "struct",
  "let",
  "async",
  "await",
  "return",
  "use",
  "mod",
  "const",
  "type",
  "for",
  "in",
  "if",
  "else",
  "match",
  "self",
  "Self",
  "mut",
  "func",
  "var",
  "range",
  "nil",
  "package",
  "import",
  "err",
  "true",
  "false",
]);

const TOKEN_RE =
  /(\/\/.*$)|("(?:[^"\\]|\\.)*")|(\b\d[\d_]*\b)|([A-Za-z_][A-Za-z0-9_]*)|(\s+)|([^\sA-Za-z0-9_"]+)/g;

export function tokenizeLine(line: string): TokenSegment[] {
  const segs: TokenSegment[] = [];
  TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = TOKEN_RE.exec(line)) !== null) {
    if (match[1]) {
      segs.push({ t: match[1], kind: "com" });
    } else if (match[2]) {
      segs.push({ t: match[2], kind: "str" });
    } else if (match[3]) {
      segs.push({ t: match[3], kind: "num" });
    } else if (match[4]) {
      const word = match[4];
      const next = line[TOKEN_RE.lastIndex];
      const kind: TokenKind = KEYWORDS.has(word)
        ? "kw"
        : /^[A-Z]/.test(word)
          ? "typ"
          : next === "("
            ? "fn"
            : "id";
      segs.push({ t: word, kind });
    } else if (match[5]) {
      segs.push({ t: match[5], kind: "id" });
    } else if (match[6]) {
      segs.push({ t: match[6], kind: "pun" });
    }
  }
  return segs.length > 0 ? segs : [{ t: " ", kind: "id" }];
}

export function highlightLines(code: string, maxLines?: number): HighlightedLine[] {
  const raw = code.split("\n");
  const sliced = typeof maxLines === "number" ? raw.slice(0, maxLines) : raw;
  return sliced.map((text, index) => ({
    n: index + 1,
    text,
    segs: tokenizeLine(text),
  }));
}

/** Strips the leading examples/shop/ or go/examples/shop/ prefix for compact Home code headers. */
export function shortSnippetFile(file: string): string {
  return file.replace(/^(?:go\/)?examples\/shop\//, "");
}

// Lightweight deterministic syntax tokenizer matching the site v2 design palette.
// Runs at static build time so pre-rendered HTML already contains highlighted tokens with zero client JS parser.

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

const CODE_KEYWORDS = new Set([
  "pub",
  "fn",
  "impl",
  "struct",
  "enum",
  "trait",
  "where",
  "crate",
  "super",
  "let",
  "async",
  "await",
  "move",
  "return",
  "use",
  "mod",
  "const",
  "static",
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
  "defer",
  "err",
  "true",
  "false",
  "null",
]);

const PHP_KEYWORDS = new Set([
  "abstract",
  "and",
  "array",
  "as",
  "bool",
  "break",
  "callable",
  "case",
  "catch",
  "class",
  "clone",
  "const",
  "continue",
  "declare",
  "default",
  "do",
  "echo",
  "else",
  "elseif",
  "empty",
  "enum",
  "extends",
  "false",
  "final",
  "finally",
  "float",
  "fn",
  "for",
  "foreach",
  "function",
  "if",
  "implements",
  "in",
  "instanceof",
  "int",
  "interface",
  "isset",
  "iterable",
  "list",
  "match",
  "mixed",
  "namespace",
  "never",
  "new",
  "null",
  "object",
  "or",
  "parent",
  "private",
  "protected",
  "public",
  "readonly",
  "require",
  "return",
  "self",
  "static",
  "string",
  "switch",
  "throw",
  "trait",
  "true",
  "try",
  "unset",
  "use",
  "void",
  "while",
  "yield",
]);

const CODE_TOKEN_RE =
  /(\/\/.*$)|("(?:[^"\\]|\\.)*"|`[^`]*`)|(\b\d[\d_]*\b)|([A-Za-z_][A-Za-z0-9_]*)|(\s+)|([^\sA-Za-z0-9_"`]+)/g;

const PHP_TOKEN_RE =
  /(\/\/.*$|#\[.*?\]|#.*$)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|(<\?php|\?>)|(\$[A-Za-z_][A-Za-z0-9_]*)|(\b\d[\d_.]*\b)|([A-Za-z_][A-Za-z0-9_]*)|(\s+)|([^\sA-Za-z0-9_"'$]+)/g;

const SHELL_TOKEN_RE =
  /(#.*$)|("(?:[^"\\]|\\.)*"|'[^']*')|(--?[A-Za-z0-9_-]+)|(\b\d[\d_.]*\b)|([A-Za-z_][A-Za-z0-9_./:@-]*)|(\s+)|([^\s"']+)/g;

export function tokenizeLine(line: string, lang = "rust"): TokenSegment[] {
  const normalized = lang.toLowerCase();
  if (normalized === "sh" || normalized === "bash" || normalized === "toml" || normalized === "nginx" || normalized === "env") {
    return tokenizeShellOrConfigLine(line);
  }
  if (normalized === "php") {
    return tokenizePhpLine(line);
  }
  const segs: TokenSegment[] = [];
  CODE_TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = CODE_TOKEN_RE.exec(line)) !== null) {
    if (match[1]) {
      segs.push({ t: match[1], kind: "com" });
    } else if (match[2]) {
      segs.push({ t: match[2], kind: "str" });
    } else if (match[3]) {
      segs.push({ t: match[3], kind: "num" });
    } else if (match[4]) {
      const word = match[4];
      const next = line[CODE_TOKEN_RE.lastIndex];
      const kind: TokenKind = CODE_KEYWORDS.has(word)
        ? "kw"
        : /^[A-Z]/.test(word)
          ? "typ"
          : next === "(" || next === "!"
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

function tokenizePhpLine(line: string): TokenSegment[] {
  const segs: TokenSegment[] = [];
  PHP_TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = PHP_TOKEN_RE.exec(line)) !== null) {
    if (match[1]) {
      segs.push({ t: match[1], kind: match[1].startsWith("#[") ? "typ" : "com" });
    } else if (match[2]) {
      segs.push({ t: match[2], kind: "str" });
    } else if (match[3]) {
      segs.push({ t: match[3], kind: "kw" });
    } else if (match[4]) {
      segs.push({ t: match[4], kind: "id" });
    } else if (match[5]) {
      segs.push({ t: match[5], kind: "num" });
    } else if (match[6]) {
      const word = match[6];
      const next = line[PHP_TOKEN_RE.lastIndex];
      const kind: TokenKind = PHP_KEYWORDS.has(word)
        ? "kw"
        : /^[A-Z]/.test(word)
          ? "typ"
          : next === "("
            ? "fn"
            : "id";
      segs.push({ t: word, kind });
    } else if (match[7]) {
      segs.push({ t: match[7], kind: "id" });
    } else if (match[8]) {
      segs.push({ t: match[8], kind: "pun" });
    }
  }
  return segs.length > 0 ? segs : [{ t: " ", kind: "id" }];
}

function tokenizeShellOrConfigLine(line: string): TokenSegment[] {
  const segs: TokenSegment[] = [];
  SHELL_TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = SHELL_TOKEN_RE.exec(line)) !== null) {
    if (match[1]) {
      segs.push({ t: match[1], kind: "com" });
    } else if (match[2]) {
      segs.push({ t: match[2], kind: "str" });
    } else if (match[3]) {
      segs.push({ t: match[3], kind: "kw" });
    } else if (match[4]) {
      segs.push({ t: match[4], kind: "num" });
    } else if (match[5]) {
      const word = match[5];
      const isCmd = /^(cargo|go|php|composer|pnpm|git|rustfmt|gofmt)$/.test(word);
      segs.push({ t: word, kind: isCmd ? "kw" : "id" });
    } else if (match[6]) {
      segs.push({ t: match[6], kind: "id" });
    } else if (match[7]) {
      segs.push({ t: match[7], kind: "pun" });
    }
  }
  return segs.length > 0 ? segs : [{ t: " ", kind: "id" }];
}

export function highlightLines(code: string, maxLines?: number, lang = "rust"): HighlightedLine[] {
  const raw = code.split("\n");
  const sliced = typeof maxLines === "number" ? raw.slice(0, maxLines) : raw;
  return sliced.map((text, index) => ({
    n: index + 1,
    text,
    segs: tokenizeLine(text, lang),
  }));
}

/** Strips the leading examples/shop/, go/examples/shop/, or php/examples/shop/ prefix for compact Home code headers. */
export function shortSnippetFile(file: string): string {
  return file.replace(/^(?:(?:go|php)\/)?examples\/shop\//, "");
}

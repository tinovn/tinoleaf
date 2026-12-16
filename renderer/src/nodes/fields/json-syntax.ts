// Checks JSON syntax with `JSON.parse` and locates the 1-based line and column of syntax errors
// deterministically across engines (including V8 builds that omit offsets from SyntaxError messages).

export interface JsonErrorPosition {
  line: number;
  column: number;
}

export type JsonCheckResult =
  | { kind: "empty" }
  | { kind: "valid"; value: unknown }
  | { kind: "invalid"; position: JsonErrorPosition };

const isDigit = (ch: number) => ch >= 48 && ch <= 57;
const isHex = (ch: number) =>
  (ch >= 48 && ch <= 57) || (ch >= 65 && ch <= 70) || (ch >= 97 && ch <= 102);

function offsetToPosition(source: string, offset: number): JsonErrorPosition {
  const limit = Math.min(Math.max(offset, 0), source.length);
  let line = 1;
  let column = 1;
  for (let i = 0; i < limit; ) {
    const ch = source.charCodeAt(i);
    if (ch === 10) {
      line += 1;
      column = 1;
      i += 1;
    } else if (ch === 13) {
      line += 1;
      column = 1;
      i += i + 1 < limit && source.charCodeAt(i + 1) === 10 ? 2 : 1;
    } else {
      const next = i + 1 < limit ? source.charCodeAt(i + 1) : 0;
      i += ch >= 0xd800 && ch <= 0xdbff && next >= 0xdc00 && next <= 0xdfff ? 2 : 1;
      column += 1;
    }
  }
  return { line, column };
}

function locateJsonError(source: string): JsonErrorPosition | null {
  const len = source.length;
  let index = 0;
  let line = 1;
  let column = 1;

  const pos = (): JsonErrorPosition => ({ line, column });

  const advance = () => {
    const ch = source.charCodeAt(index);
    if (ch === 10) {
      index += 1;
      line += 1;
      column = 1;
    } else if (ch === 13) {
      index += 1;
      if (index < len && source.charCodeAt(index) === 10) index += 1;
      line += 1;
      column = 1;
    } else {
      const next = index + 1 < len ? source.charCodeAt(index + 1) : 0;
      index += ch >= 0xd800 && ch <= 0xdbff && next >= 0xdc00 && next <= 0xdfff ? 2 : 1;
      column += 1;
    }
  };

  const skipWs = () => {
    while (index < len) {
      const ch = source.charCodeAt(index);
      if (ch === 32 || ch === 9 || ch === 10 || ch === 13) advance();
      else break;
    }
  };

  const readString = (): JsonErrorPosition | null => {
    advance(); // opening '"'
    while (index < len) {
      const ch = source.charCodeAt(index);
      if (ch === 34) {
        advance();
        return null;
      }
      if (ch === 92) {
        advance();
        if (index >= len) return pos();
        const esc = source.charCodeAt(index);
        if (esc === 117) {
          advance();
          for (let k = 0; k < 4; k += 1) {
            if (index >= len || !isHex(source.charCodeAt(index))) return pos();
            advance();
          }
        } else if (
          esc === 34 ||
          esc === 92 ||
          esc === 47 ||
          esc === 98 ||
          esc === 102 ||
          esc === 110 ||
          esc === 114 ||
          esc === 116
        ) {
          advance();
        } else {
          return pos();
        }
      } else if (ch < 32) {
        return pos();
      } else {
        advance();
      }
    }
    return pos();
  };

  const readNumber = (): JsonErrorPosition | null => {
    if (source.charCodeAt(index) === 45) advance();
    if (index >= len) return pos();
    const first = source.charCodeAt(index);
    if (first === 48) {
      advance();
    } else if (first >= 49 && first <= 57) {
      advance();
      while (index < len && isDigit(source.charCodeAt(index))) advance();
    } else {
      return pos();
    }
    if (index < len && source.charCodeAt(index) === 46) {
      advance();
      if (index >= len || !isDigit(source.charCodeAt(index))) return pos();
      while (index < len && isDigit(source.charCodeAt(index))) advance();
    }
    if (index < len && (source.charCodeAt(index) === 101 || source.charCodeAt(index) === 69)) {
      advance();
      if (index < len && (source.charCodeAt(index) === 43 || source.charCodeAt(index) === 45)) advance();
      if (index >= len || !isDigit(source.charCodeAt(index))) return pos();
      while (index < len && isDigit(source.charCodeAt(index))) advance();
    }
    return null;
  };

  const readLiteral = (word: string): JsonErrorPosition | null => {
    for (let k = 0; k < word.length; k += 1) {
      if (index >= len || source.charCodeAt(index) !== word.charCodeAt(k)) return pos();
      advance();
    }
    return null;
  };

  const readValue = (depth: number): JsonErrorPosition | null => {
    if (depth > 512) return pos();
    skipWs();
    if (index >= len) return pos();
    const ch = source.charCodeAt(index);
    if (ch === 123) {
      advance();
      skipWs();
      if (index < len && source.charCodeAt(index) === 125) {
        advance();
        return null;
      }
      while (true) {
        if (index >= len || source.charCodeAt(index) !== 34) return pos();
        const strErr = readString();
        if (strErr) return strErr;
        skipWs();
        if (index >= len || source.charCodeAt(index) !== 58) return pos();
        advance();
        const valErr = readValue(depth + 1);
        if (valErr) return valErr;
        skipWs();
        if (index < len && source.charCodeAt(index) === 44) {
          advance();
          skipWs();
          continue;
        }
        if (index < len && source.charCodeAt(index) === 125) {
          advance();
          return null;
        }
        return pos();
      }
    }
    if (ch === 91) {
      advance();
      skipWs();
      if (index < len && source.charCodeAt(index) === 93) {
        advance();
        return null;
      }
      while (true) {
        const valErr = readValue(depth + 1);
        if (valErr) return valErr;
        skipWs();
        if (index < len && source.charCodeAt(index) === 44) {
          advance();
          skipWs();
          continue;
        }
        if (index < len && source.charCodeAt(index) === 93) {
          advance();
          return null;
        }
        return pos();
      }
    }
    if (ch === 34) return readString();
    if (ch === 116) return readLiteral("true");
    if (ch === 102) return readLiteral("false");
    if (ch === 110) return readLiteral("null");
    if (ch === 45 || isDigit(ch)) return readNumber();
    return pos();
  };

  const err = readValue(0);
  if (err) return err;
  skipWs();
  if (index < len) return pos();
  return null;
}

function positionFromError(source: string, err: unknown): JsonErrorPosition {
  const message = err instanceof Error ? err.message : "";
  const lineCol = /line\s+(\d+)\s+column\s+(\d+)/i.exec(message);
  if (lineCol) {
    return { line: Number(lineCol[1]), column: Number(lineCol[2]) };
  }
  const offset = /position\s+(\d+)/i.exec(message);
  if (offset) {
    return offsetToPosition(source, Number(offset[1]));
  }
  return { line: 1, column: 1 };
}

export function checkJsonText(raw: string): JsonCheckResult {
  if (raw.trim() === "") return { kind: "empty" };
  try {
    const value: unknown = JSON.parse(raw);
    return { kind: "valid", value };
  } catch (err) {
    const position = locateJsonError(raw) ?? positionFromError(raw, err);
    return { kind: "invalid", position };
  }
}

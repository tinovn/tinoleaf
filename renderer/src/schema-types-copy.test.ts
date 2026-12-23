// `pnpm schema:types` writes src/schema/types.gen.ts, which ships with the renderer, and copies it to schema/v1/.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";

it("schema/v1/types.gen.ts is a byte copy of src/schema/types.gen.ts", () => {
  const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
  expect(read("../schema/v1/types.gen.ts") === read("src/schema/types.gen.ts")).toBe(true);
});

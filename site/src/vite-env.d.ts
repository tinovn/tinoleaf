/// <reference types="vite/client" />

declare module "virtual:shop-snippets" {
  /** Code between `// docs:start <id>` and `// docs:end` in examples/shop, keyed by id. */
  export const SNIPPETS: Record<string, { file: string; code: string }>;
}

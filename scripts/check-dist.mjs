#!/usr/bin/env node
// pnpm check:dist — rebuild renderer/ into a temporary folder and compare it, file by file (sha256), with the
// committed crates/tinoleaf-react/dist/. BUILD.txt is compared without its `source` line, which names the
// commit the bundle was built from. Any difference means dist/ is stale: run pnpm build:embed.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildInto, distDir, filesOf, sha256 } from "./build-embed.mjs";

const buildText = (dir) =>
  readFileSync(join(dir, "BUILD.txt"), "utf8")
    .split("\n")
    .filter((line) => !line.startsWith("source "))
    .join("\n");

const fresh = mkdtempSync(join(tmpdir(), "tinoleaf-dist-"));
try {
  buildInto(fresh);
  const committed = filesOf(distDir);
  const built = filesOf(fresh);
  const problems = [
    ...built.filter((f) => !committed.includes(f)).map((f) => `missing from dist/: ${f}`),
    ...committed.filter((f) => !built.includes(f)).map((f) => `not produced by the build: ${f}`),
    ...built
      .filter((f) => committed.includes(f))
      .filter((f) =>
        f === "BUILD.txt"
          ? buildText(fresh) !== buildText(distDir)
          : sha256(join(fresh, f)) !== sha256(join(distDir, f)),
      )
      .map((f) => `differs from the build: ${f}`),
  ];
  if (problems.length > 0) {
    console.error(`crates/tinoleaf-react/dist/ is stale. Run pnpm build:embed and commit dist/.\n  ${problems.join("\n  ")}`);
    process.exitCode = 1;
  } else {
    console.log(`check-dist: ${built.length} files of crates/tinoleaf-react/dist/ match the build`);
  }
} finally {
  rmSync(fresh, { recursive: true, force: true });
}

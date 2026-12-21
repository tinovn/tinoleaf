#!/usr/bin/env node
// pnpm check:dist — rebuild renderer/ into a temporary folder and compare it, file by file (sha256), with the
// committed crates/tinoleaf-react/dist/. BUILD.txt is compared without its `source` line, which names the
// commit the bundle was built from. Any difference means dist/ is stale: run pnpm build:embed.
// go/dist/ and php/dist/ must equal crates/tinoleaf-react/dist/ byte for byte, BUILD.txt included (build:embed
// writes all three).
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildInto, distDir, filesOf, goDistDir, phpDistDir, sha256 } from "./build-embed.mjs";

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
  for (const [copy, copyDir] of [["go/dist/", goDistDir], ["php/dist/", phpDistDir]]) {
    const copyFiles = filesOf(copyDir);
    problems.push(
      ...committed.filter((f) => !copyFiles.includes(f)).map((f) => `missing from ${copy}: ${f}`),
      ...copyFiles.filter((f) => !committed.includes(f)).map((f) => `in ${copy} only: ${f}`),
      ...committed
        .filter((f) => copyFiles.includes(f) && sha256(join(copyDir, f)) !== sha256(join(distDir, f)))
        .map((f) => `${copy} differs from crates/tinoleaf-react/dist/: ${f}`),
    );
  }
  if (problems.length > 0) {
    console.error(`dist/ is stale. Run pnpm build:embed and commit crates/tinoleaf-react/dist/, go/dist/ and php/dist/.\n  ${problems.join("\n  ")}`);
    process.exitCode = 1;
  } else {
    console.log(`check-dist: ${built.length} files of crates/tinoleaf-react/dist/, go/dist/ and php/dist/ match the build`);
  }
} finally {
  rmSync(fresh, { recursive: true, force: true });
}

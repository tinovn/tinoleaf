#!/usr/bin/env node
// tino-ui 2.22.0 (44093aa). Không sửa tay: chạy sync
// Kiểm bản chép tino-ui trong app khớp tino-ui.lock.json. App gắn vào `pnpm lint`:
//   node <dest>/check-tino-ui.mjs [<dest>] [--allow-rc]
// Lỗi khi: thiếu tệp; có tệp lạ không trong lock; hash khác lock mà không có bản vá (patches) ghi lý do;
// lock mang tag thử (-rc…) mà không có --allow-rc (chỉ Tinoleaf dùng, trước tag 0.1.0).
// Lock chỉ chứng minh TOÀN VẸN (không bị sửa sau lần sync), không chứng minh NGUỒN GỐC: xem docs/dong-bo.md.
// Chỉ dùng node:crypto và node:fs: không mạng, không token.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";

const argv = process.argv.slice(2);
const allowRc = argv.includes("--allow-rc");
const dir = (argv.find((a) => !a.startsWith("--")) ?? fileURLToPath(new URL(".", import.meta.url))).replace(/\/$/, "");
const errors = [];
const lockFile = `${dir}/tino-ui.lock.json`;

if (!existsSync(lockFile)) {
  process.stderr.write(`check-tino-ui: không thấy ${lockFile}. Chép lại bằng scripts/sync.mjs --tag.\n`);
  process.exit(1);
}
const lock = JSON.parse(readFileSync(lockFile, "utf8"));
const files = lock.files ?? {};
const patches = lock.patches ?? {};

if (lock.lockVersion !== 1) errors.push(`lockVersion ${lock.lockVersion} không hỗ trợ`);
if (String(lock.tag ?? "").includes("-") && !allowRc) {
  errors.push(`lock mang tag thử ${lock.tag}: app không được giữ bản chép thử, chép lại tag phát hành`);
}

const walk = (d, base = "") =>
  readdirSync(d).flatMap((name) => {
    const rel = base ? `${base}/${name}` : name;
    return statSync(`${d}/${name}`).isDirectory() ? walk(`${d}/${name}`, rel) : [rel];
  });
const present = new Set(walk(dir).filter((rel) => rel !== "tino-ui.lock.json" && !rel.endsWith(".DS_Store")));

for (const [rel, hash] of Object.entries(files)) {
  if (!present.has(rel)) {
    errors.push(`thiếu ${rel}`);
    continue;
  }
  const now = createHash("sha256").update(readFileSync(`${dir}/${rel}`)).digest("hex");
  if (now === hash) continue;
  const patch = patches[rel];
  if (patch && patch.sha256 === now && String(patch.reason ?? "").trim()) continue;
  errors.push(`${rel} bị sửa tay (hash khác lock)`);
}
for (const rel of present) if (!(rel in files)) errors.push(`tệp lạ ${rel} (không có trong lock)`);

if (errors.length) {
  process.stderr.write(`check-tino-ui: ${dir} không khớp tino-ui.lock.json (${lock.tag}, ${String(lock.commit).slice(0, 7)}):\n`);
  for (const e of errors) process.stderr.write(`  - ${e}\n`);
  process.stderr.write(
    "Sửa ở repo tinovn/tino-design-system rồi chạy sync --tag; cần vá gấp thì ghi patches{path: {sha256, reason, upstreamIssue}} trong lock.\n",
  );
  process.exit(1);
}
process.stdout.write(`check-tino-ui: ${Object.keys(files).length} tệp khớp ${lock.tag}\n`);

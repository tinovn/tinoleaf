#!/usr/bin/env node
// Post-build static asset emitter for `ImageEntry` (`{panel.path}/_files/{resource}/{key}/{field}`):
// Loads every registered industry from `src/industries/catalog.ts`, finds resources whose `infolist` contains an
// `image` entry, and writes compact, deterministic raster PNG thumbnails into `dist/<industry>/_files/<resource>/<key>/<field>`
// so static web servers (nginx and `demo preview`) serve real PNG bytes without a backend.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";
import { createServer as createViteServer } from "vite";

const here = dirname(fileURLToPath(import.meta.url));
const demoRoot = resolve(here, "..");
const distRoot = join(demoRoot, "dist");

// CRC32 lookup table for valid PNG chunks.
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

const PALETTE_TINTS = [
  [204, 251, 241, 15, 118, 110],
  [219, 234, 254, 29, 78, 216],
  [224, 231, 255, 67, 56, 202],
  [254, 243, 199, 180, 83, 9],
  [252, 231, 243, 190, 24, 93],
  [220, 252, 231, 21, 128, 61],
];

/** Builds a clean 96x96 avatar/card raster PNG (~350 bytes) using Node stdlib zlib only. */
function generateAvatarPng(variantIndex) {
  const w = 96;
  const h = 96;
  const [bgR, bgG, bgB, fgR, fgG, fgB] = PALETTE_TINTS[Math.abs(variantIndex) % PALETTE_TINTS.length];
  const raw = Buffer.alloc(h * (1 + w * 3));

  for (let y = 0; y < h; y++) {
    const rowStart = y * (1 + w * 3);
    raw[rowStart] = 0; // filter type None
    for (let x = 0; x < w; x++) {
      const dxHead = x - 48;
      const dyHead = y - 34;
      const inHead = dxHead * dxHead + dyHead * dyHead <= 15 * 15;
      const dxBody = (x - 48) / 26;
      const dyBody = (y - 84) / 24;
      const inBody = y >= 58 && dxBody * dxBody + dyBody * dyBody <= 1;
      const px = rowStart + 1 + x * 3;
      if (inHead || inBody) {
        raw[px] = fgR;
        raw[px + 1] = fgG;
        raw[px + 2] = fgB;
      } else {
        raw[px] = bgR;
        raw[px + 1] = bgG;
        raw[px + 2] = bgB;
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth 8
  ihdr[9] = 2; // color type Truecolor RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

async function main() {
  const pngCache = PALETTE_TINTS.map((_, idx) => generateAvatarPng(idx));
  const vite = await createViteServer({
    root: demoRoot,
    configFile: join(demoRoot, "vite.config.ts"),
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "error",
  });

  let written = 0;
  try {
    const catalogMod = await vite.ssrLoadModule("/src/industries/catalog.ts");
    const datesMod = await vite.ssrLoadModule("/src/data/dates.ts");
    const anchorDate = datesMod.todayInHoChiMinh();
    const entries = catalogMod.DEMO_INDUSTRIES ?? [];

    for (const entry of entries) {
      const loaded = await entry.load();
      const industry = loaded.default;
      const seeded = industry.seed({ anchorDate });

      for (const resource of industry.resources) {
        if (!resource.infolist) continue;
        const imageEntries = resource.infolist.sections
          .flatMap((s) => s.entries)
          .filter((e) => e.type === "image");
        if (imageEntries.length === 0) continue;

        const records = seeded.records[resource.slug] ?? [];
        records.forEach((rec, recIdx) => {
          for (const imgEntry of imageEntries) {
            const val = rec[imgEntry.name];
            if (val === null || val === undefined || val === "") continue;
            if (Array.isArray(val) && val.length === 0) continue;
            const outPath = join(distRoot, industry.id, "_files", resource.slug, String(rec._key), imgEntry.name);
            mkdirSync(dirname(outPath), { recursive: true });
            writeFileSync(outPath, pngCache[recIdx % pngCache.length]);
            written += 1;
          }
        });
      }
    }
  } finally {
    await vite.close();
  }

  process.stdout.write(`emit-infolist-files: wrote ${written} static image file(s)\n`);
}

await main();

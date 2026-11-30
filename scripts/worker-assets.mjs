import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const target = path.join(root, ".worker-assets");
const html = await readFile(path.join(root, ".next/server/app/index.html"));
await rm(target, { recursive: true, force: true });
await mkdir(target);
await cp(path.join(root, "public"), target, { recursive: true });
await cp(path.join(root, ".next/static"), path.join(target, "_next/static"), { recursive: true });
await writeFile(path.join(target, "index.html"), html);
await writeFile(path.join(target, "_headers"), [
  "/*",
  "  Referrer-Policy: strict-origin-when-cross-origin",
  "  X-Content-Type-Options: nosniff",
  "  X-Frame-Options: DENY",
  "/_next/static/*",
  "  Cache-Control: public, max-age=31536000, immutable",
].join("\n"));

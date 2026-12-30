import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// A new URL only for changed scripts/styles keeps cached copies of unchanged files usable.
export function versionAssets(page, dir) {
  return page.replace(/((?:src|href)=")([\w./-]+\.(?:js|css))"/g, (_, start, path) => {
    const hash = createHash("sha256").update(readFileSync(join(dir, path))).digest("hex").slice(0, 12);
    return start + path + "?v=" + hash + '"';
  });
}

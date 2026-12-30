// Local, read-only release check. Run after npm run verify on main.
import { versionAssets } from "./version-assets.mjs";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { strict as assert } from "node:assert";

process.chdir(fileURLToPath(new URL("../", import.meta.url)));
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trimEnd();
assert.equal(git("branch", "--show-current"), "main", "Release only from main");
assert.equal(git("status", "--porcelain"), "", "Commit or set aside local changes first");

const tracked = git("ls-files", "-z").split("\0").filter(Boolean);
const multiplayer = /^(server\/|servizio\/|src\/net\/|src\/ui\/lobby\.js$|tools\/net\/)/;
const excluded = tracked.filter(path => multiplayer.test(path));
assert(!excluded.length, "Multiplayer paths on main: " + excluded.join(", "));
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
assert(!pkg.dependencies?.ws, "WebSocket service dependency belongs on develop");

// The static build versions script and stylesheet URLs only. Catch stale files,
// untracked additions and accidental copies from another checkout.
const remaining = new Set(readdirSync("dist", { recursive: true, withFileTypes: true })
  .filter(entry => !entry.isDirectory())
  .map(entry => (entry.parentPath ?? entry.path) + "/" + entry.name)
  .map(path => path.replaceAll("\\", "/").replace(/^dist\//, "")));
for (const path of tracked) {
  if (!/^(src\/|public\/|\.nojekyll$)/.test(path)) continue;
  const target = path.replace(/^public\//, "");
  assert(remaining.delete(target), "Missing build file: " + target);
  const source = readFileSync(path);
  const expected = target === "index.html" ? Buffer.from(versionAssets(source.toString(), "dist")) : source;
  assert(readFileSync("dist/" + target).equals(expected), "Stale build file: " + target);
}
assert(!remaining.size, "Unexpected build files: " + [...remaining].join(", "));
console.log("Static release checked against main at " + git("rev-parse", "--short", "HEAD"));

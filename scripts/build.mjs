import { createHash } from "node:crypto";
import { cp, readFile, rm, mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
process.chdir(root);
await rm("dist", { recursive: true, force: true });
await mkdir("dist");
// Only ship runtime resources. Research exports must stay outside the web root.
for (const path of [
  "index.html", "style.css", "assets/grid.png", "assets/box.wav", "assets/stay-out.wav", "assets/fonts", "vendor",
  "geo/credits.txt", "geo/city.bin", "geo/land.json", "geo/osm.json", "geo/roofs.json", "geo/track.json", "geo/satellite.jpg",
]) {
  await cp("public/" + path, "dist/" + path, { recursive: true });
}
await cp("src", "dist/src", { recursive: true });
// A proxy may let browsers keep scripts and styles for hours. The content hash in each address
// stops an update from running next to old files.
const page = await readFile("dist/index.html", "utf8");
const hashes = new Map();
for (const [, path] of page.matchAll(/(?:src|href)="([\w./-]+\.(?:js|css))"/g))
  hashes.set(path, createHash("sha1").update(await readFile("dist/" + path)).digest("hex").slice(0, 10));
await writeFile("dist/index.html", page.replace(/((?:src|href)=")([\w./-]+\.(?:js|css))"/g,
  (_, start, path) => start + path + "?v=" + hashes.get(path) + '"'));
await writeFile("dist/.nojekyll", "");
console.log("Static game built in dist/");

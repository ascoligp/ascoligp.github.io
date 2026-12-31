import { versionAssets } from "./version-assets.mjs";
import { cp, readFile, rm, mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
process.chdir(root);
await rm("dist", { recursive: true, force: true });
await mkdir("dist");
// Only ship runtime resources. Research exports must stay outside the web root.
for (const path of [
  "index.html", "style.css", "assets/grid.png", "assets/tv-aircraft.bin", "assets/covers", "assets/box.wav", "assets/are-you-ok.wav", "assets/stay-out.wav", "assets/voice", "assets/fonts", "vendor",
  "geo/credits.txt", "geo/city.bin", "geo/land.json", "geo/osm.json", "geo/roofs.json", "geo/track.json", "geo/satellite.jpg",
]) {
  await cp("public/" + path, "dist/" + path, { recursive: true });
}
await cp("src", "dist/src", { recursive: true });
const page = await readFile("dist/index.html", "utf8");
await writeFile("dist/index.html", versionAssets(page, "dist"));
await writeFile("dist/.nojekyll", "");
console.log("Static game built in dist/");

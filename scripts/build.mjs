import { cp, rm, mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
process.chdir(root);
await rm("dist", { recursive: true, force: true });
await mkdir("dist");
// Only ship runtime resources. Research exports must stay outside the web root.
for (const path of [
  "index.html", "style.css", "assets/grid.png", "assets/covers", "assets/box.wav", "assets/stay-out.wav", "assets/fonts", "vendor",
  "geo/credits.txt", "geo/city.bin", "geo/land.json", "geo/osm.json", "geo/roofs.json", "geo/track.json", "geo/satellite.jpg",
]) {
  await cp("public/" + path, "dist/" + path, { recursive: true });
}
await cp("src", "dist/src", { recursive: true });
await writeFile("dist/.nojekyll", "");
console.log("Static game built in dist/");

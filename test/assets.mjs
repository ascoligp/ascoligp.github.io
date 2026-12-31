import { readFileSync as read, existsSync as exists, readdirSync as list } from "node:fs";
import { resolve, join } from "node:path";
import assert from "node:assert/strict";
import { Script } from "node:vm";
const json = (f) => JSON.parse(read(f, "utf8"));
const root = resolve("public");
const ids=Array.from(read(join(root,"index.html"),"utf8").matchAll(/\bid="([^"]+)"/g),m=>m[1]);
assert.equal(new Set(ids).size,ids.length,"Every HUD field and SVG symbol needs a unique ID");
for (const f of ["index.html", "style.css", "../src/ui/game.js"]) {
  const source = read(join(root, f), "utf8");
  for (const [, uri] of source.matchAll(/(?:src="|href="|url\(["']?)([^"'\)\s]+)/g)) {
    if (/^(?:https?:|data:|#)/.test(uri)) continue;
    const file = resolve(uri.startsWith("src/") ? "." : root, uri);
    assert(exists(file), f + " missing " + uri);
    if (file.endsWith(".js")) new Script(read(file, "utf8"), { filename: file });
  }
}
// Safari on iPhone ignores user-select without its prefix: holding a button would then select its text.
const rules = read(join(root, "style.css"), "utf8").match(/[^{}]+\{[^{}]*\}/g);
const selects = (rule, prefix) => new RegExp("[\\s;{]" + prefix + "user-select: *(\\w+)").exec(rule)?.[1];
assert(rules.some((r) => selects(r, "-webkit-") === "none") && rules.every((r) => selects(r, "-webkit-") === selects(r, "")));
const geo = "public/geo/";
for (const name of ["box", "stay-out", "are-you-ok"]) {
  const clip = read(join(root, "assets", name + ".wav"));
  assert.equal(clip.toString("ascii", 8, 12), "WAVE");
  assert.equal(clip.readUInt32LE(24), 24000);
  assert(clip.length > 48000);
}
const track = json(geo + "track.json");
assert(track.points.length > 1000 && track.pit.length > 0);
const city = json(geo + "osm.json");
assert(city.buildings.length > 1000);
assert(!city.buildings.some(([, kind]) => kind === "grandstand"));
const land = json(geo + "land.json");
assert(land.x.length * land.z.length === land.h.length && land.h.every(Number.isFinite));
// The modelled city: a gzip file whose header names what it replaces and whom to credit.
const { gunzipSync } = await import("node:zlib");
const packed = gunzipSync(read(geo + "city.bin"));
assert.equal(packed.toString("latin1", 0, 4), "AGPC");
const modelled = JSON.parse(packed.toString("utf8", 12, 12 + packed.readUInt32LE(8)));
assert(modelled.faces > 50000 && new Set(modelled.buildings).size === modelled.buildings.length);
assert.equal(packed.length, 12 + packed.readUInt32LE(8) + modelled.faces * 18 + modelled.mapped * 12 +
  modelled.images.reduce((a, b) => a + b, 0));
assert(read(geo + "city.bin").length < 2e6, "City file too large for the page");
const credits = read(geo + "credits.txt", "utf8");
for (const line of modelled.credits) {
  const [title, author, link] = line.split(" · ");
  assert(credits.includes(title + " · " + author) && credits.includes(link), "Missing credit: " + line);
}
const page = read("public/index.html", "utf8");
const info = read("src/ui/game.js", "utf8");
assert(info.includes("ITASVE") && info.includes("https://creativecommons.org/licenses/by-sa/4.0/"));
assert.match(page, /<footer[^>]*>\s*by <a href="https:\/\/fabiomariani.github.io\/"[^>]*>Fabio Mariani<\/a>, <a href="https:\/\/github.com\/g95g95"[^>]*>Giulio Bonelli<\/a> &amp; <a href="https:\/\/github.com\/andlll"[^>]*>Andrea Libbi<\/a>\s*<\/footer>/);
assert.equal(page.match(/Fabio Mariani/g)?.length, 1);
assert.match(page, /<div class="brand">[^]*?<\/svg>\s*ASCOLI GP\s*<\/div>/);
assert.doesNotMatch(page, /<img\b/i);

function* files(dir) {
  for (const f of list(dir, { withFileTypes: true })) {
    const name = join(dir, f.name);
    if (f.isDirectory()) yield* files(name);
    else yield name;
  }
}
const covers=Array.from({length:6},(_,i)=>join("public","assets","covers",i+".webp"));
for(const cover of covers) {
  const data=read(cover);
  assert.equal(data.toString("ascii",8,12),"WEBP");
  assert(data.length<400000);
}
for (const base of ["public", "src"]) {
  for (const path of files(base)) {
    assert(!/\.geojson$/i.test(path), path);
    if (/\.(jpg|jpeg|png|gif|webp|svg|avif)$/i.test(path)) {
      assert([...covers, join("public", "assets/grid.png"), join("public", "geo/satellite.jpg")].includes(path), path);
    }
    if (/\.(html|js|css)$/i.test(path) && !path.includes("vendor")) {
      assert.doesNotMatch(read(path, "utf8"), /atlante|atlas|amenities\.geojson|tribune|"stands"/i);
    }
  }
}
console.log("Game resources and footer OK");
// The pages of docs/wiki still match the code.
await import("./wiki.mjs");

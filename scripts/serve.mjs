import { createServer } from "node:http";
import { readFile, readdir } from "node:fs/promises";
import { networkInterfaces } from "node:os";
import { fileURLToPath } from "node:url";
import { resolve, sep, extname, join } from "node:path";
process.chdir(fileURLToPath(new URL("../", import.meta.url)));
const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "text/javascript",
  ".json": "application/json",
  ".geojson": "application/geo+json",
  ".ttf": "font/ttf",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".png": "image/png",
  ".txt": "text/plain; charset=utf-8",
};
const check = process.argv.includes("--check"),
  dev = process.argv.includes("--source");
const base = resolve(dev ? "public" : "dist");
const server = createServer(async (req, res) => {
  try {
    const name = decodeURIComponent(new URL(req.url, "http://localhost").pathname).slice(1) || "index.html";
    const source = dev && name.startsWith("src/");
    const root = source ? resolve("src") : base;
    const target = resolve(root, source ? name.slice(4) : name);
    if (!target.startsWith(root + sep) || !["GET", "HEAD"].includes(req.method)) throw Error("Forbidden");
    const data = await readFile(target);
    res.writeHead(200, {
      "Content-Type": types[extname(target).toLowerCase()] || "application/octet-stream",
      "Cache-Control": "no-store",
    });
    res.end(req.method === "HEAD" ? undefined : data);
  } catch {
    res.writeHead(404).end("Not found");
  }
});
await readFile(join(base, "index.html"));
// HOST=0.0.0.0 opens the game to the local network, for a try on a phone.
const host = (!check && process.env.HOST) || "127.0.0.1";
server.listen(check ? 0 : Number(process.env.PORT || 8080), host, async () => {
  const url = "http://127.0.0.1:" + server.address().port + "/";
  console.log(url);
  if (host === "0.0.0.0") {
    for (const { family, internal, address } of Object.values(networkInterfaces()).flat())
      if (family === "IPv4" && !internal) console.log("http://" + address + ":" + server.address().port + "/");
  }
  if (!check) return;
  // Smoke-test the actual entry point and every packaged resource on an ephemeral port.
  let count = 0;
  async function probe(dir) {
    for (const f of await readdir(join(base, dir), { withFileTypes: true })) {
      const name = dir + f.name;
      if (f.isDirectory()) {
        await probe(name + "/");
        continue;
      }
      const response = await fetch(
        url + (name === "index.html" ? "" : name.split("/").map(encodeURIComponent).join("/")),
      );
      if (
        !response.ok ||
        !Buffer.from(await response.arrayBuffer()).equals(await readFile(join(base, name)))
      )
        throw Error(name);
      count++;
    }
  }
  try {
    await probe("");
    console.log(count, "files served byte-for-byte");
  } finally {
    server.close();
    server.closeAllConnections();
  }
});

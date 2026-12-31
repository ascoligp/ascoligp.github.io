import { createServer } from "node:http";
import { readFile, readdir, stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import { gzip } from "node:zlib";
import { promisify } from "node:util";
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
// Twelve players load about 8 MB at once through a home uplink: compress once, revalidate with ETags.
const compressible = new Set([".html", ".css", ".js", ".json", ".geojson", ".ttf", ".txt"]);
const zip = promisify(gzip);
const cache = new Map();
const version = async (path) => {
  const info = await stat(path);
  if (!info.isFile()) throw Error("Not a file");
  return info.mtimeMs + ":" + info.size;
};
async function build(path, key) {
  const data = await readFile(path);
  const hash = createHash("sha1").update(data).digest("base64url");
  const small = compressible.has(extname(path).toLowerCase()) ? await zip(data) : null;
  // A rebuild can rewrite the file under the read: serve this copy once but do not keep it.
  if ((await version(path)) !== key) cache.delete(path);
  return { data, etag: '"' + hash + '"', gzip: small?.length < data.length ? small : null };
}
// Keyed by modification time and size, so that a rebuild of dist in place is noticed.
async function load(path) {
  const key = await version(path);
  let entry = cache.get(path);
  if (entry?.key !== key) {
    entry = { key };
    cache.set(path, entry);
    entry.file = build(path, key);
    entry.file.catch(() => cache.delete(path));
  }
  return entry.file;
}
let rooms;
const server = createServer(async (req, res) => {
  try {
    const name = decodeURIComponent(new URL(req.url, "http://localhost").pathname).slice(1) || "index.html";
    if (!["GET", "HEAD"].includes(req.method)) throw Error("Forbidden");
    if (name === "rooms" && rooms) {
      res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store", "Content-Length": 7 });
      return res.end(req.method === "HEAD" ? undefined : JSON.stringify({ v: rooms.version }));
    }
    const source = dev && name.startsWith("src/");
    const root = source ? resolve("src") : base;
    const target = resolve(root, source ? name.slice(4) : name);
    if (!target.startsWith(root + sep)) throw Error("Forbidden");
    const file = await load(target);
    const packed = file.gzip && /\bgzip\b(?!\s*;\s*q=0(?![.\d]*[1-9]))/.test(req.headers["accept-encoding"] || "");
    const body = packed ? file.gzip : file.data;
    const headers = {
      "Cache-Control": "no-cache",
      // Each encoding is a different sequence of bytes, so it has its own strong tag.
      ETag: packed ? file.etag.slice(0, -1) + '-gz"' : file.etag,
      Vary: "Accept-Encoding",
    };
    // A proxy that recompresses weakens the tag: compare without the W/ prefix.
    const known = (req.headers["if-none-match"] || "").split(",").map((v) => v.trim().replace(/^W\//, ""));
    if (known.includes(headers.ETag)) return res.writeHead(304, headers).end();
    headers["Content-Type"] = types[extname(target).toLowerCase()] || "application/octet-stream";
    headers["Content-Length"] = body.length;
    if (packed) headers["Content-Encoding"] = "gzip";
    res.writeHead(200, headers);
    res.end(req.method === "HEAD" ? undefined : body);
  } catch {
    res.writeHead(404).end("Not found");
  }
});
// Multiplayer is optional: without the ws package the single-player game is still served.
try {
  const { attachRooms } = await import("../server/rooms.mjs");
  rooms = attachRooms(server);
} catch (error) {
  console.log("Multiplayer off:", error.message.split("\n")[0]);
}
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
    rooms?.close();
    server.close();
    server.closeAllConnections();
  }
});

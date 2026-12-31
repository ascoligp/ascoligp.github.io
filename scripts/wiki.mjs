// Keeps docs/wiki in step with the code. The tables of each page name the files it describes.
//   node scripts/wiki.mjs                      files, links and names in the pages still exist
//   node scripts/wiki.mjs --base origin/main   also lists the pages to read again in this branch
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { basename, join, posix } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const folder = "docs/wiki/", limit = 6000;
// Every file in these directories belongs to a page.
const mapped = /^(src|server|scripts|test)\//;
const readable = /\.(js|cjs|mjs|html|css|json|py|md|yml)$/;
const branches = ["main", "develop"];

const git = (root, ...args) => execFileSync("git", ["-C", root, ...args],
  { encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "pipe"] });
const lines = (text) => text.split("\n").filter(Boolean);
const ticks = (text) => [...text.matchAll(/`([^`]+)`/g)].map((m) => m[1]);

// The files of the working tree, or of a commit that is not checked out.
function tree(root, ref) {
  if (ref) return { files: lines(git(root, "ls-tree", "-r", "--name-only", ref)), read: (f) => git(root, "show", ref + ":" + f) };
  const files = [];
  const walk = (dir) => {
    for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
      if (/^(\.git|node_modules|dist|out|modeling|\.venv|__pycache__)$/.test(entry.name)) continue;
      if (entry.isDirectory()) walk(dir + entry.name + "/");
      else files.push(dir + entry.name);
    }
  };
  walk("");
  return { files, read: (f) => readFileSync(join(root, f), "utf8") };
}

// Rows of the tables whose first heading is "File": the paths and the names to look up in them.
function rows(text) {
  const found = [];
  let inside = false;
  for (const line of text.split("\n")) {
    if (!line.startsWith("|")) inside = false;
    else if (/^\| *File *\|/.test(line)) inside = true;
    else if (inside && !/^\| *-/.test(line)) {
      const cells = line.split("|").slice(1, -1);
      found.push({ paths: ticks(cells[0]), names: ticks(cells[2] || "") });
    }
  }
  return found;
}

export function check({ root = fileURLToPath(new URL("../", import.meta.url)), ref } = {}) {
  const { files, read } = tree(root, ref), known = new Set(files), errors = [], pages = {};
  const covers = (path) => files.filter((f) => f === path || (path.endsWith("/") && f.startsWith(path)));
  const exists = (path) => known.has(path) || files.some((f) => f.endsWith("/" + path) ||
    (path.endsWith("/") && ("/" + f).includes("/" + path)));
  const texts = new Map();
  const source = (f) => {
    if (!texts.has(f)) texts.set(f, readable.test(f) ? read(f) : "");
    return texts.get(f);
  };
  const word = (name) => new RegExp("(?<![\\w$])" + name.replace(/[$.]/g, "\\$&") + "(?![\\w$])");
  const inside = (name, list) => list.some((f) => basename(f) === name || word(name).test(source(f)));
  const code = files.filter((f) => /^(src|server|scripts|test|tools|public\/[^/]+$|package\.json)/.test(f) && f !== "src/render/pit-suit.js");

  for (const file of files.filter((f) => f.startsWith(folder) && f.endsWith(".md"))) {
    const name = basename(file, ".md"), text = read(file), table = rows(text);
    const page = pages[name] = { files: [...new Set(table.flatMap((row) => row.paths.flatMap(covers)))] };
    const fail = (message) => errors.push(name + ": " + message);
    if (text.length > limit) fail(text.length + " caratteri, il massimo è " + limit);
    // A page about code of the other branch: nothing to compare here.
    if (!page.files.length) {
      if (!/solo su `develop`/.test(text)) fail("nessuno dei file descritti esiste");
      continue;
    }
    for (const { paths, names } of table) {
      const own = paths.flatMap(covers);
      for (const path of paths) if (!covers(path).length) fail("il file " + path + " non esiste");
      for (const n of names) if (own.length && !inside(n, own)) fail(n + " non compare in " + paths.join(", "));
    }
    const prose = text.split("\n").filter((line) => !line.startsWith("|")).join("\n");
    for (const span of ticks(prose)) for (const part of span.split(/\s+/)) {
      if (/^(dist|modeling|origin)\b/.test(part) || branches.includes(part)) continue;
      if (/^[\w.-]+(\/[\w.-]+)*(\/|\.(js|cjs|mjs|py|md|json|bin|html|css))$/.test(part)) {
        if (!exists(part)) fail("il file " + part + " non esiste");
      } else if (part === span && /^[A-Za-z_$][\w$]*(\.[\w$]+)*$/.test(part)) {
        const last = part.split(".").at(-1);
        if (!inside(last, code)) fail(part + " non compare nel codice");
      }
    }
    for (const [, target] of text.matchAll(/\]\((?!https?:)([^)#]+)[^)]*\)/g))
      if (!known.has(posix.join(folder, target))) fail("il collegamento " + target + " non porta a nessun file");
  }
  const described = new Set(Object.values(pages).flatMap((page) => page.files));
  for (const f of files) if (mapped.test(f) && !described.has(f))
    errors.push(f + " non è descritto in nessuna pagina: aggiungi una riga alla tabella giusta");
  return { errors, pages };
}

// Pages whose files changed between base and ref after the page was last edited or confirmed. A commit confirms
// pages with a line such as "Wiki-ok: gara, fisica". A merge counts for the files
// whose conflicts were resolved by hand: the rest comes from the commits it brings in.
export function review({ root = fileURLToPath(new URL("../", import.meta.url)), base, ref = "HEAD", pages }) {
  const commits = lines(git(root, "rev-list", "--reverse", "--topo-order", base + ".." + ref)).map((id) => ({
    id, files: lines(git(root, "show", "--remerge-diff", "--format=", "--name-only", id)),
    confirmed: [...git(root, "show", "-s", "--format=%B", id).matchAll(/^Wiki-ok:(.*)$/gim)].flatMap((m) => m[1].split(/[\s,]+/)),
  }));
  const earlier = new Map();
  const seen = (mark, id) => {
    if (!earlier.has(mark)) earlier.set(mark, new Set(lines(git(root, "rev-list", base + ".." + mark))));
    return earlier.get(mark).has(id);
  };
  const stale = [];
  for (const [name, page] of Object.entries(pages)) {
    const marks = commits.filter((c) => c.confirmed.includes(name) || c.files.includes(folder + name + ".md"));
    const files = new Set();
    for (const c of commits) {
      const touched = c.files.filter((f) => page.files.includes(f));
      if (touched.length && !marks.some((mark) => seen(mark.id, c.id))) touched.forEach((f) => files.add(f));
    }
    if (files.size) stale.push({ name, files: [...files] });
  }
  return stale;
}

export function report({ errors, stale }, base, ref = "HEAD") {
  const out = [];
  if (errors.length) out.push("La wiki non corrisponde più al codice:", ...errors.map((e) => "- " + e));
  if (stale.length) {
    out.push("Pagine da rileggere, perché i loro file sono cambiati:",
      ...stale.map(({ name, files }) => "- " + folder + name + ".md: " + files.join(", ")),
      "Guarda le differenze con: git diff " + base + "..." + ref + " -- <file>",
      "Correggi le pagine non più esatte. Per quelle ancora esatte aggiungi a un commit la riga",
      "Wiki-ok: " + stale.map((s) => s.name).join(", "));
  }
  return out.join("\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const value = (name) => process.argv[process.argv.indexOf(name) + 1];
  const base = process.argv.includes("--base") ? value("--base") : null;
  const { errors, pages } = check();
  const stale = base ? review({ base, pages }) : [];
  if (errors.length || stale.length) {
    console.error(report({ errors, stale }, base));
    process.exitCode = 1;
  } else console.log("Wiki aggiornata: " + Object.keys(pages).length + " pagine");
}

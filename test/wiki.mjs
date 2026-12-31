// The pages of docs/wiki against the code, the same check on a small repository, and the commands that count as a merge.
// test/assets.mjs runs this file, so npm test does too.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { check, review } from "../scripts/wiki.mjs";
import { merging, place, repository } from "../scripts/wiki-hook.mjs";

assert.deepEqual(check().errors, [], "docs/wiki no longer matches the code");

const root = mkdtempSync(join(tmpdir(), "wiki-"));
const git = (...args) => execFileSync("git", ["-C", root, "-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...args],
  { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const put = (path, text) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};
const commit = (message) => { git("add", "-A"); git("commit", "-qm", message); return git("rev-parse", "HEAD"); };
const page = (name, path, extra = "") => put("docs/wiki/" + name + ".md", "# " + name + "\n\n| File | Cosa | Nomi |\n| --- | --- | --- |\n| `" +
  path + "` | x | `" + name + "Fn` |\n\n" + extra);
const errors = () => check({ root }).errors.join("\n");
const stale = (base) => review({ root, base, pages: check({ root }).pages }).map((s) => s.name).join();
try {
  git("init", "-q", "-b", "main");
  put("src/a.js", "function aFn() {}\n");
  put("src/b.js", "function bFn() {}\n");
  page("a", "src/a.js", "Vedi `aFn`, `src/b.js` e [b](b.md).");
  page("b", "src/b.js");
  assert.equal(errors(), "");
  const base = commit("Start");

  // What stops being true: a new file, a renamed function, a missing file, a dead link.
  put("src/c.js", "");
  assert.match(errors(), /src\/c\.js non è descritto/);
  rmSync(join(root, "src/c.js"));
  put("src/a.js", "function other() {}\n");
  assert.match(errors(), /a: aFn non compare in src\/a\.js/);
  put("src/a.js", "function aFn() {}\n");
  page("a", "src/a.js", "[b](z.md) e `src/z.js`");
  assert.match(errors(), /z\.md non porta/);
  assert.match(errors(), /src\/z\.js non esiste/);
  git("checkout", "-q", ".");

  // A changed file asks for its own page only, until the page is edited or confirmed.
  put("src/a.js", "function aFn() { return 1; }\n");
  commit("Change a");
  assert.equal(stale(base), "a");
  put("note.txt", "x");
  commit("Note\n\nWiki-ok: a");
  assert.equal(stale(base), "");
  put("src/a.js", "function aFn() { return 2; }\n");
  put("src/b.js", "function bFn() { return 2; }\n");
  commit("Change both");
  assert.equal(stale(base), "a,b");
  page("a", "src/a.js", "Aggiornata");
  commit("Page a");
  assert.equal(stale(base), "b");
  // A confirmation on another branch does not cover this one. After the merge the change still counts.
  git("checkout", "-q", "-b", "side", base);
  put("note2.txt", "x");
  commit("Side\n\nWiki-ok: b");
  git("merge", "-q", "--no-edit", "main");
  assert.equal(stale(base), "b");
  // A conflict resolved by hand is a change of its own, even between two confirmed ones.
  git("checkout", "-q", "-b", "left", base);
  put("src/a.js", "function aFn() { return 3; }\n");
  commit("Left\n\nWiki-ok: a");
  git("checkout", "-q", "-b", "right", base);
  put("src/a.js", "function aFn() { return 4; }\n");
  commit("Right\n\nWiki-ok: a");
  assert.throws(() => git("merge", "-q", "left"));
  put("src/a.js", "function aFn() { return 5; }\n");
  commit("Merge left");
  assert.equal(stale(base), "a");
  git("commit", "-q", "--amend", "-m", "Merge left\n\nWiki-ok: a");
  assert.equal(stale(base), "");
  // Pages of the other branch are left alone, and the checks also read a commit that is not checked out.
  page("m", "src/net.js", "Esistono **solo su `develop`**.");
  assert.equal(errors(), "");
  assert.deepEqual(check({ root, ref: base }).errors, []);
} finally {
  rmSync(root, { recursive: true, force: true });
}

const bash = (command) => merging("Bash", { command });
assert.deepEqual(bash("gh api -X PUT repos/o/r/pulls/12/merge -f merge_method=merge"), { pull: "12", repo: "o/r" });
assert.deepEqual(bash("cd x && gh api --method PUT 'repos/{owner}/{repo}/pulls/7/merge'"), { pull: "7", repo: undefined });
assert.deepEqual(bash("gh pr merge 9 --squash"), { pull: "9" });
assert.deepEqual(bash("gh pr merge --squash"), { pull: "" });
assert.deepEqual(merging("mcp__github__merge_pull_request", { owner: "o", repo: "r", pullNumber: 3 }), { pull: "3", repo: "o/r" });
assert.deepEqual(bash("git push origin HEAD:develop"), { source: "HEAD", target: "develop" });
assert.deepEqual(bash("npm test && git -C /x push -u origin main"), { source: "main", target: "main" });
assert.deepEqual(bash("git push"), { source: "HEAD", target: "" });
for (const other of ["git push -u origin game/box", "git push origin main:game/x", "git push --dry-run origin main", "git merge origin/main",
  "gh api repos/o/r/pulls/12", "git status", "git log --grep push", "git push origin :develop"]) assert.equal(bash(other), null, other);
for (const url of ["https://github.com/O/r.git", "https://github.com/o/r", "git@github.com:o/r.git", "ssh://git@github.com/o/r.git"])
  assert.equal(repository(url), "o/r", url);
assert.equal(place("cd /a/b && git push", "/c"), "/a/b");
assert.equal(place("git -C ../b push", "/a/c"), "/a/b");
assert.equal(place("git push", "/c"), "/c");
console.log("Wiki check OK");

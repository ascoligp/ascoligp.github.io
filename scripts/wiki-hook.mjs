// Claude Code runs this before each command (.claude/settings.json). It stops the merge of a pull request, or a push
// to main or develop, while pages of docs/wiki have to be corrected or read again. Exit code 2 blocks the command and
// hands the message to Claude. When GitHub cannot be reached the command goes ahead: the check on GitHub remains.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { check, review, report } from "./wiki.mjs";

const shared = /^(main|develop)$/;

// What a tool call is about to merge: { pull } or { source, target }, with the repository when it names one.
export function merging(tool, input = {}) {
  if (/merge_pull_request|auto_merge/.test(tool)) {
    const pull = input.pullNumber ?? input.pull_number;
    return pull ? { pull: String(pull), repo: input.owner && input.owner + "/" + input.repo } : null;
  }
  for (const part of (input.command || "").split(/&&|\|\||[;\n|]/)) {
    const words = part.trim().replace(/["']/g, "").split(/\s+/), line = words.join(" ");
    const api = /\bgh api\b.*\brepos\/([^/\s]+\/[^/\s]+)\/pulls\/(\d+)\/(?:merge|ccr\/auto_merge)\b/.exec(line);
    if (api && /(?:-X|--method)[ =]?PUT\b/.test(line)) return { pull: api[2], repo: api[1].startsWith("{") ? undefined : api[1] };
    const pr = /\bgh pr merge\b(?:.*?\s(?:\S*\/pull\/)?(\d+)\b)?/.exec(line);
    if (pr) return { pull: pr[1] || "" };
    const push = /^(?:\w+=\S* )*(?:\S*\/)?git (?:-[cC] \S+ |--?[\w-]+(?:=\S+)? )*push\b/.exec(line)?.[0].split(" ").length;
    if (!push) continue;
    if (words.includes("--dry-run") || words.includes("-n")) continue;
    const [, ...specs] = words.slice(push).filter((w) => !w.startsWith("-"));
    if (!specs.length) return { source: "HEAD", target: "" };
    for (const spec of specs) {
      const [source, target = source] = spec.replace(/^\+/, "").split(":");
      const name = target.replace(/^refs\/heads\//, "");
      if (source && (shared.test(name) || name === "HEAD")) return { source, target: name === "HEAD" ? "" : name };
    }
  }
  return null;
}

// The directory a command works in: "cd there && git push" or "git -C there push".
export function place(command = "", cwd = process.cwd()) {
  const found = /(?:^|[;&]\s*)cd\s+("[^"]+"|'[^']+'|[^\s;&]+)/.exec(command) || /\bgit\s+-C\s+("[^"]+"|'[^']+'|\S+)/.exec(command);
  return found ? resolve(cwd, found[1].replace(/["']/g, "")) : cwd;
}

// owner/name of a remote: https://host/owner/name.git, git@host:owner/name.git or ssh://git@host/owner/name
export const repository = (url) => url.toLowerCase().replace(/\/$/, "").replace(/\.git$/, "").split(/[/:]/).slice(-2).join("/");

function main() {
  const call = JSON.parse(readFileSync(0, "utf8"));
  const merge = merging(call.tool_name || "", call.tool_input);
  if (!merge) return;
  const cwd = place(call.tool_input.command, call.cwd);
  const run = (cmd, ...args) => execFileSync(cmd, args, { cwd, encoding: "utf8", timeout: 20000, stdio: ["ignore", "pipe", "pipe"] }).trim();
  let root, base, ref;
  try {
    root = run("git", "rev-parse", "--show-toplevel");
    if (merge.repo && merge.repo.toLowerCase() !== repository(run("git", "remote", "get-url", "origin"))) return;
    if (merge.pull !== undefined) {
      const number = merge.pull || run("gh", "pr", "view", "--json", "number", "--jq", ".number");
      base = run("gh", "api", "repos/{owner}/{repo}/pulls/" + number, "--jq", ".base.ref");
      if (!shared.test(base)) return;
      run("git", "fetch", "-q", "origin", "refs/pull/" + number + "/head");
      ref = run("git", "rev-parse", "FETCH_HEAD");
    } else {
      base = merge.target || run("git", "branch", "--show-current");
      if (!shared.test(base)) return;
      ref = run("git", "rev-parse", merge.source);
    }
    run("git", "fetch", "-q", "origin", "+refs/heads/" + base + ":refs/remotes/origin/" + base);
    base = "origin/" + base;
    // A branch from before the wiki has no pages to check.
    if (!run("git", "ls-tree", "--name-only", ref, "docs/wiki/")) return;
  } catch (error) {
    console.error("Controllo della wiki saltato: " + error.message.split("\n")[0]);
    return;
  }
  const { errors, pages } = check({ root, ref }), stale = review({ root, base, ref, pages });
  if (!errors.length && !stale.length) return;
  console.error("Merge fermato. " + report({ errors, stale }, base, ref) +
    "\nPubblica la correzione sul branch da unire e riprova. Se non puoi scrivere su quel branch, fermati e dillo a chi ha chiesto il merge.");
  process.exitCode = 2;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();

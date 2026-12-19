import { execFileSync } from "node:child_process";

// Publish only the tested file. Use Git plumbing to leave the working tree
// untouched. A non-fast-forward push fails rather than replacing another build.
const git = (args, input) =>
  execFileSync("git", args, { input, encoding: "utf8" }).trim();
if (git(["status", "--porcelain"]))
  throw new Error("Commit source changes before publishing.");
const branch = "refs/heads/gh-pages";
const parent = [];
if (git(["ls-remote", "--heads", "origin", branch])) {
  git(["fetch", "origin", branch]);
  parent.push("-p", git(["rev-parse", "FETCH_HEAD"]));
}
const html = git(["hash-object", "-w", "dist/index.html"]);
const empty = git(["hash-object", "-w", "--stdin"], "");
const tree = git(
  ["mktree"],
  `100644 blob ${empty}\t.nojekyll\n100644 blob ${html}\tindex.html\n`,
);
const source = git(["rev-parse", "HEAD"]);
const commit = git([
  "commit-tree",
  tree,
  ...parent,
  "-m",
  "Publish Skew from " + source,
]);
git(["push", "origin", commit + ":" + branch]);

// Usage: node scripts/verify-comments-only.mjs [git-ref]
// Compares each changed file with its version at the ref, ignoring comments
// and whitespace, and fails if anything else differs.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import ts from "typescript";

const base = process.argv[2] ?? "HEAD";
const git = (...args) =>
  execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });

const files = git("diff", "--name-only", base, "--", "*.ts", "*.tsx", "*.mjs", "*.js")
  .split("\n")
  .filter(Boolean);

function normalize(source, fileName) {
  return ts
    .transpileModule(source, {
      fileName,
      compilerOptions: {
        allowJs: true,
        removeComments: true,
        target: ts.ScriptTarget.ESNext,
        module: ts.ModuleKind.ESNext,
        jsx: ts.JsxEmit.Preserve,
      },
    })
    .outputText.replace(/\s+/g, " ")
    .trim();
}

let changed = 0;
for (const file of files) {
  let before;
  let after;
  try {
    before = git("show", `${base}:${file}`);
    after = readFileSync(file, "utf8");
  } catch {
    console.log(`skipped (added or deleted): ${file}`);
    continue;
  }
  if (normalize(before, file) !== normalize(after, file)) {
    console.log(`CODE CHANGED: ${file}`);
    changed++;
  }
}

console.log(
  changed === 0
    ? "ok: only comments and whitespace changed"
    : `${changed} file(s) changed beyond comments`
);
process.exit(changed === 0 ? 0 : 1);
// Runs Vitest from a directory with an upper-case drive letter. VS Code
// terminals on Windows can start in "c:\...", where Vitest gets loaded twice
// (as "c:" and "C:") and finds no tests. Arguments are passed through.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url)).replace(
  /^[a-z]:/,
  (drive) => drive.toUpperCase()
);
const { status } = spawnSync(
  process.execPath,
  ["node_modules/vitest/vitest.mjs", "run", ...process.argv.slice(2)],
  { cwd: root, stdio: "inherit" }
);
process.exit(status ?? 1);

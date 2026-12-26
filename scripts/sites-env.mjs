import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { configureToolEnvironment } from "./tool-environment.mjs";

export const projectRoot = fileURLToPath(new URL("../", import.meta.url));
configureToolEnvironment(projectRoot);

process.chdir(projectRoot);
for (const directory of [
  path.dirname(process.env.WRANGLER_LOG_PATH),
  process.env.WRANGLER_REGISTRY_PATH,
  process.env.MINIFLARE_REGISTRY_PATH,
]) {
  mkdirSync(directory, { recursive: true });
}

// Wrangler searches beside its generated config in dist/server. Keep the
// project secrets outside the build and pass only the path to local previews.
const args = process.argv.slice(2);
const config = args.indexOf("--config");
const localVars = path.join(projectRoot, ".dev.vars");
if (args[0] === "dev" && args.includes("--local") && config >= 0 &&
    path.resolve(args[config + 1] || ".") === path.join(projectRoot, "dist", "server", "wrangler.json") &&
    !args.some(arg => arg === "--env-file" || arg.startsWith("--env-file=")) && existsSync(localVars)) {
  process.argv.push("--env-file", localVars);
}

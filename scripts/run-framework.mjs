import { readdirSync, readFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readExecutionProfile } from "./execution-profile.mjs";

const [command, ...args] = process.argv.slice(2);
if (!["dev", "build"].includes(command)) throw new Error("Expected dev or build.");
const managedLinux = readExecutionProfile() === "managed-linux";

// Cleaning dist during a Windows demo can remove the client before the
// locked server files fail. Refuse before the framework starts cleaning.
if (command === "build" && !managedLinux && existsSync(".sites-runtime")) {
  for (const entry of readdirSync(".sites-runtime")) {
    if (!entry.startsWith("local-ai-")) continue;
    const marker = ".sites-runtime/" + entry + "/preview.pid";
    if (!existsSync(marker)) continue;
    try {
      const pid = Number(readFileSync(marker, "utf8"));
      if (!Number.isSafeInteger(pid) || pid <= 0) continue;
      process.kill(pid, 0);
    } catch (error) {
      if (error.code === "ESRCH" || error.code === "ENOENT") continue;
      throw error;
    }
    throw Error("请先停止本目录正在运行的演示或模型预览，再构建。原构建仍可使用。");
  }
}
if (managedLinux && command === "build") {
  const result = spawnSync("bash", [
    fileURLToPath(new URL("./build-verified.sh", import.meta.url)), ...args,
  ], { stdio: "inherit" });
  if (result.error) throw result.error;
  process.exit(result.status ?? 1);
}

// Import in this process so the preview owner retains its PID and signals.
const cli = new URL(managedLinux
  ? "../node_modules/vite/bin/vite.js"
  : "../node_modules/vinext/dist/cli.js", import.meta.url);
process.argv = [process.execPath, fileURLToPath(cli), command,
  ...(!managedLinux && command === "dev" ? ["--port", "5173"] : []), ...args];
await import(cli.href);

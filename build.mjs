import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { build } from "esbuild";
import { copyFile, mkdir } from "node:fs/promises";

const fonts = [".woff2", ".woff", ".ttf"];
const shared = {
  entryPoints: ["src/app.tsx"],
  bundle: true,
  minify: true,
  jsx: "automatic",
  target: ["es2020"],
};
// Both window modes serve these exact assets from the same executable.
await mkdir("dist", { recursive: true });
await build({
  ...shared,
  outfile: "dist/app.js",
  loader: Object.fromEntries(fonts.map((ext) => [ext, "file"])),
});
await copyFile("src/index.html", "dist/index.html");
await copyFile("src/host.html", "dist/host.html");
if (process.argv.includes("--web")) {
  execFileSync("cargo", ["build", "--locked", "--release", "--manifest-path", "src-tauri/Cargo.toml"], {
    stdio: "inherit",
  });
  const suffix = process.platform === "win32" ? ".exe" : "";
  const target = process.env.CARGO_TARGET_DIR || "src-tauri/target";
  await copyFile(join(target, "release", "quantum-algorithm" + suffix), "Quantum-Algorithm-Web" + suffix);
}

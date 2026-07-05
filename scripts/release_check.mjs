import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const strict = process.argv.includes("--strict");
const issues = [];
const warnings = [];

function readJson(path) {
  return JSON.parse(readFileSync(join(root, path), "utf8"));
}

function assert(condition, message) {
  if (!condition) issues.push(message);
}

function warn(condition, message) {
  if (!condition) warnings.push(message);
}

function run(command, args) {
  execFileSync(command, args, {
    cwd: root,
    stdio: "inherit",
    env: process.env,
  });
}

function commandOutput(command, args) {
  return execFileSync(command, args, {
    cwd: root,
    encoding: "utf8",
    env: process.env,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function compareDifferent(pathA, pathB, message) {
  if (!existsSync(join(root, pathA)) || !existsSync(join(root, pathB))) {
    return;
  }
  const a = readFileSync(join(root, pathA));
  const b = readFileSync(join(root, pathB));
  assert(!a.equals(b), message);
}

const pkg = readJson("package.json");
const tauri = readJson("src-tauri/tauri.conf.json");
const cargoToml = readFileSync(join(root, "src-tauri/Cargo.toml"), "utf8");
const updater = tauri.plugins?.updater;
const endpoints = Array.isArray(updater?.endpoints) ? updater.endpoints : [];
const pubkey = String(updater?.pubkey ?? "").trim();
const csp = String(tauri.app?.security?.csp ?? "");
const macBundlePath = "src-tauri/target/release/bundle/macos/小哆CC.app";
const macBundle = join(root, macBundlePath);

assert(pkg.name === "xiaoduo-cc", "package.json name must be xiaoduo-cc");
assert(pkg.version === tauri.version, "package.json and tauri.conf.json versions differ");
assert(
  cargoToml.includes(`version = "${pkg.version}"`),
  "Cargo.toml version must match package.json",
);
assert(tauri.productName === "小哆CC", "Tauri productName must be 小哆CC");
assert(tauri.identifier === "cc.xiaoduo.desktop", "Tauri identifier must be cc.xiaoduo.desktop");
assert(!csp.includes("'unsafe-eval'"), "CSP must not allow script-src 'unsafe-eval'");
assert(csp.includes("object-src 'none'"), "CSP must block object-src");
assert(csp.includes("frame-ancestors 'none'"), "CSP must block frame embedding");

for (const icon of ["assets/app-icon.png", "assets/app-icon-composed.png", "src-tauri/icons/icon.icns", "src-tauri/icons/128x128.png"]) {
  assert(existsSync(join(root, icon)), `Missing release icon: ${icon}`);
  if (existsSync(join(root, icon))) {
    assert(statSync(join(root, icon)).size > 1024, `Release icon looks empty: ${icon}`);
  }
}

compareDifferent(
  "src-tauri/icons/icon.icns",
  "../AiMaMi/src-tauri/icons/icon.icns",
  "Release icon.icns still matches AiMaMi icon",
);
compareDifferent(
  "src-tauri/icons/128x128.png",
  "../AiMaMi/src-tauri/icons/128x128.png",
  "Release 128x128 icon still matches AiMaMi icon",
);

warn(endpoints.length > 0, "Updater endpoints are empty; self-update is disabled for this build.");
warn(Boolean(pubkey), "Updater pubkey is empty; self-update is disabled for this build.");
if (strict) {
  assert(endpoints.length > 0, "Strict release requires at least one updater endpoint");
  assert(Boolean(pubkey), "Strict release requires updater pubkey");
}

if (existsSync(macBundle)) {
  const infoPlist = join(macBundle, "Contents/Info.plist");
  const executable = join(macBundle, "Contents/MacOS/xiaoduo-cc");
  const icon = join(macBundle, "Contents/Resources/icon.icns");
  assert(existsSync(infoPlist), "Built app is missing Contents/Info.plist");
  assert(existsSync(executable), "Built app is missing Contents/MacOS/xiaoduo-cc");
  assert(existsSync(icon), "Built app is missing Contents/Resources/icon.icns");
  if (existsSync(infoPlist)) {
    const bundleId = commandOutput("/usr/libexec/PlistBuddy", [
      "-c",
      "Print :CFBundleIdentifier",
      infoPlist,
    ]).trim();
    const bundleVersion = commandOutput("/usr/libexec/PlistBuddy", [
      "-c",
      "Print :CFBundleShortVersionString",
      infoPlist,
    ]).trim();
    assert(bundleId === tauri.identifier, "Built app bundle identifier does not match tauri.conf.json");
    assert(bundleVersion === pkg.version, "Built app version does not match package.json");
  }

  try {
    commandOutput("codesign", ["--verify", "--deep", "--strict", "--verbose=2", macBundle]);
  } catch {
    warn(!strict, "Built .app is not code-signed; this is acceptable only for local/manual release.");
    if (strict) {
      issues.push("Strict release requires a valid code signature");
    }
  }
}

console.log("release-check: running frontend build");
run("pnpm", ["build"]);

console.log("release-check: running Rust checks");
run("cargo", ["check", "--manifest-path", "src-tauri/Cargo.toml", "--all-targets"]);

console.log("release-check: running Rust unit tests");
run("cargo", ["test", "--manifest-path", "src-tauri/Cargo.toml", "--lib"]);

if (warnings.length) {
  console.log("\nWarnings:");
  for (const warning of warnings) console.log(`- ${warning}`);
}

if (issues.length) {
  console.error("\nRelease check failed:");
  for (const issue of issues) console.error(`- ${issue}`);
  process.exit(1);
}

console.log("\nRelease check passed.");

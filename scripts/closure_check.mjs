import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const issues = [];
const warnings = [];
const notes = [];

function path(...parts) {
  return join(root, ...parts);
}

function readJson(relativePath) {
  return JSON.parse(readFileSync(path(relativePath), "utf8"));
}

function pass(message) {
  notes.push(`OK  ${message}`);
}

function warn(condition, message) {
  if (!condition) warnings.push(message);
}

function assert(condition, message) {
  if (!condition) issues.push(message);
}

function commandOutput(command, args) {
  return execFileSync(command, args, {
    cwd: root,
    encoding: "utf8",
    env: process.env,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function codexHome() {
  return process.env.CODEX_HOME?.trim() || join(homedir(), ".codex");
}

function safeAuthShape() {
  const authPath = join(codexHome(), "auth.json");
  if (!existsSync(authPath)) {
    warnings.push("Codex auth.json not found; real quota/token validation cannot run yet.");
    return;
  }

  try {
    const auth = JSON.parse(readFileSync(authPath, "utf8"));
    const tokens = auth.tokens ?? {};
    pass("Codex auth.json exists");
    warn(Boolean(tokens.access_token || tokens.accessToken), "auth.json has no access token");
    warn(Boolean(tokens.refresh_token || tokens.refreshToken), "auth.json has no refresh token; silent refresh cannot recover expiry");
  } catch (error) {
    issues.push(`Codex auth.json is not valid JSON: ${error.message}`);
  }
}

function checkReleaseBundle() {
  const appPath = path("src-tauri/target/release/bundle/macos/小哆CC.app");
  const binaryPath = path("src-tauri/target/release/xiaoduo-cc");

  assert(existsSync(binaryPath), "Release binary is missing; run pnpm tauri build --bundles app --no-sign");
  assert(existsSync(appPath), "macOS app bundle is missing; run pnpm tauri build --bundles app --no-sign");

  if (existsSync(binaryPath)) {
    pass("Release binary exists");
    assert(statSync(binaryPath).size > 1024 * 1024, "Release binary looks too small");
  }
  if (existsSync(appPath)) {
    pass("macOS app bundle exists");
  }

  if (existsSync(appPath)) {
    try {
      commandOutput("codesign", ["--verify", "--deep", "--strict", "--verbose=2", appPath]);
      pass("macOS app bundle has a valid code signature");
    } catch {
      warnings.push("macOS app bundle is not signed; acceptable for local use, not for public release.");
    }
  }
}

function checkUpdaterConfig() {
  const tauri = readJson("src-tauri/tauri.conf.json");
  const updater = tauri.plugins?.updater ?? {};
  const endpoints = Array.isArray(updater.endpoints) ? updater.endpoints : [];
  const pubkey = String(updater.pubkey ?? "").trim();
  const csp = String(tauri.app?.security?.csp ?? "");

  assert(!csp.includes("'unsafe-eval'"), "CSP allows script-src 'unsafe-eval'; remove it before release.");
  if (!csp.includes("'unsafe-eval'")) pass("CSP blocks unsafe-eval");
  warn(endpoints.length > 0, "Updater endpoint is not configured; public self-update is disabled.");
  warn(Boolean(pubkey), "Updater pubkey is not configured; public self-update is disabled.");
  if (endpoints.length > 0 && pubkey) {
    pass("Updater endpoint and pubkey are configured");
  }
}

function checkInstalledDaemonLogPaths() {
  const plistPath = join(homedir(), "Library/LaunchAgents/cc.xiaoduo.auto-switch.plist");
  if (!existsSync(plistPath)) {
    return;
  }

  const plist = readFileSync(plistPath, "utf8");
  if (plist.includes("/tmp/xiaoduo-cc-auto-switch")) {
    warnings.push("Installed LaunchAgent still writes logs to /tmp; toggle auto-switch off/on to reinstall with ~/.codex/accounts logs.");
  } else if (plist.includes(".codex/accounts/auto-switch-daemon")) {
    pass("Installed LaunchAgent logs live under ~/.codex/accounts");
  }
}

function checkDaemonPreview() {
  const binaryPath = path("src-tauri/target/release/xiaoduo-cc");
  if (!existsSync(binaryPath)) return;

  let parsed;
  try {
    parsed = JSON.parse(commandOutput(binaryPath, ["daemon-preview"]));
  } catch (error) {
    issues.push(`daemon-preview failed or returned invalid JSON: ${error.message}`);
    return;
  }

  assert(parsed.success === true, "daemon-preview did not return success=true");
  assert(parsed.data?.runOnce === true, "daemon-preview did not return runOnce=true");
  assert(parsed.data?.execution?.attempted === false, "daemon-preview attempted execution; preview must never switch accounts");
  assert(parsed.data?.usageRefresh?.attempted === false, "daemon-preview attempted usage refresh; preview must stay read-only");
  pass("daemon-preview is safe: no switch execution, no usage refresh");
}

console.log("closure-check: running safe local closure checks\n");

checkReleaseBundle();
checkUpdaterConfig();
safeAuthShape();
checkDaemonPreview();
checkInstalledDaemonLogPaths();

if (notes.length) {
  console.log("Passed:");
  for (const note of notes) console.log(`- ${note}`);
}

if (warnings.length) {
  console.log("\nWarnings / manual gates:");
  for (const warning of warnings) console.log(`- ${warning}`);
}

console.log("\nManual validation still required:");
console.log("- GUI checklist: docs/内部验收_真机闭环验证手册.md");
console.log("- Real expired-token silent refresh rehearsal");
console.log("- Two-account or controlled-snapshot auto-switch rehearsal");
console.log("- Public release signing/notarization/update hosting, if distributing publicly");

if (issues.length) {
  console.error("\nClosure check failed:");
  for (const issue of issues) console.error(`- ${issue}`);
  process.exit(1);
}

console.log("\nClosure check passed for local safe gates.");

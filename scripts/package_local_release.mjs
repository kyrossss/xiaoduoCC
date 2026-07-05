import { execFileSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const pkg = readJson("package.json");
const tauri = readJson("src-tauri/tauri.conf.json");
const productName = tauri.productName ?? "小哆CC";
const version = pkg.version;
const releaseRoot = join(root, "release-local");
const releaseDir = join(releaseRoot, `${productName}-${version}-macos-local`);
const appSource = join(root, "src-tauri/target/release/bundle/macos", `${productName}.app`);
const binarySource = join(root, "src-tauri/target/release/xiaoduo-cc");
const appTarget = join(releaseDir, `${productName}.app`);
const binaryTarget = join(releaseDir, "xiaoduo-cc");
const checks = [];
const warnings = [];
let signatureStatus = null;

function path(...parts) {
  return join(root, ...parts);
}

function readJson(relativePath) {
  return JSON.parse(readFileSync(path(relativePath), "utf8"));
}

function run(label, command, args) {
  console.log(`\n== ${label} ==`);
  execFileSync(command, args, {
    cwd: root,
    stdio: "inherit",
    env: process.env,
  });
  checks.push(`${label}: passed`);
}

function output(command, args) {
  return execFileSync(command, args, {
    cwd: root,
    encoding: "utf8",
    env: process.env,
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function bytesToMb(bytes) {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function sha256(filePath) {
  return output("shasum", ["-a", "256", filePath]).split(/\s+/)[0];
}

function appSignatureStatus(appPath) {
  if (signatureStatus) return signatureStatus;
  try {
    output("codesign", ["--verify", "--deep", "--strict", "--verbose=2", appPath]);
    signatureStatus = "signed";
  } catch {
    addWarning("macOS app bundle is unsigned. This is expected for local/manual delivery, but not acceptable for public distribution.");
    signatureStatus = "unsigned";
  }
  return signatureStatus;
}

function addWarning(message) {
  if (!warnings.includes(message)) warnings.push(message);
}

function writeManifest() {
  const now = new Date().toISOString();
  const updater = tauri.plugins?.updater ?? {};
  const endpoints = Array.isArray(updater.endpoints) ? updater.endpoints : [];
  const pubkey = String(updater.pubkey ?? "").trim();
  if (!endpoints.length) addWarning("Updater endpoint is empty; self-update is disabled.");
  if (!pubkey) addWarning("Updater pubkey is empty; self-update is disabled.");

  const manifest = {
    productName,
    version,
    identifier: tauri.identifier,
    createdAt: now,
    channel: "local-manual",
    app: {
      path: basename(appTarget),
      size: statSync(appTarget).isDirectory() ? output("du", ["-sh", appTarget]).split(/\s+/)[0] : bytesToMb(statSync(appTarget).size),
      signature: appSignatureStatus(appTarget),
    },
    binary: {
      path: basename(binaryTarget),
      size: bytesToMb(statSync(binaryTarget).size),
      sha256: sha256(binaryTarget),
    },
    checks,
    warnings,
    manualGates: [
      "GUI true-device checklist",
      "Real expired-token silent refresh rehearsal",
      "Two-account or controlled-snapshot auto-switch rehearsal",
      "Public updater endpoint, signing, and notarization if distributing publicly",
    ],
  };

  writeFileSync(join(releaseDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
}

function writeReadme() {
  const appSize = output("du", ["-sh", appTarget]).split(/\s+/)[0];
  const binaryHash = sha256(binaryTarget);
  const signature = appSignatureStatus(appTarget);
  const manualWarning = warnings.length ? warnings.map((warning) => `- ${warning}`).join("\n") : "- None";

  writeFileSync(
    join(releaseDir, "README.md"),
    `# ${productName} ${version} Local Release

This package is a local/manual macOS build for internal use or controlled testing.

## Contents

- \`${productName}.app\` (${appSize})
- \`xiaoduo-cc\` command-line binary
- \`manifest.json\`
- \`RELEASE.md\`
- \`docs/内部验收_真机闭环验证手册.md\`

## Verification

- \`pnpm self:check\`: passed before packaging
- App signature status: \`${signature}\`
- CLI binary SHA256:

\`\`\`text
${binaryHash}  xiaoduo-cc
\`\`\`

## Local Use

Open \`${productName}.app\` on the same Mac after completing the internal validation checklist.

For command-line probes:

\`\`\`bash
./xiaoduo-cc daemon-preview
./xiaoduo-cc usage-refresh
\`\`\`

## Warnings / Manual Gates

${manualWarning}

Still required before treating this as publicly distributable:

- GUI true-device checklist
- Real expired-token silent refresh rehearsal
- Two-account or controlled-snapshot auto-switch rehearsal
- Updater endpoint and pubkey
- Apple Developer signing and notarization
`,
  );
}

console.log(`Packaging local release for ${productName} ${version}`);

run("self:check", "pnpm", ["self:check"]);
run("tauri local app build", "pnpm", ["tauri", "build", "--bundles", "app", "--no-sign"]);

rmSync(releaseDir, { recursive: true, force: true });
mkdirSync(releaseDir, { recursive: true });

if (!existsSync(appSource)) {
  throw new Error(`Missing app bundle: ${appSource}`);
}
if (!existsSync(binarySource)) {
  throw new Error(`Missing release binary: ${binarySource}`);
}

cpSync(appSource, appTarget, { recursive: true });
copyFileSync(binarySource, binaryTarget);
cpSync(path("docs"), join(releaseDir, "docs"), { recursive: true });
copyFileSync(path("RELEASE.md"), join(releaseDir, "RELEASE.md"));

writeManifest();
writeReadme();

console.log(`\nLocal release package ready:\n${releaseDir}`);

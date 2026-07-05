import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const issues = [];
const warnings = [];
const passed = [];

const jsonFiles = [
  "package.json",
  "src-tauri/tauri.conf.json",
  "src/locales/zh.json",
  "src/locales/en.json",
];

const forbiddenScanRoots = [
  "src",
  "src-tauri/src",
  "scripts",
  "package.json",
  "src-tauri/tauri.conf.json",
  "src-tauri/Cargo.toml",
  "vite.config.ts",
  "tailwind.config.ts",
];

const sourceScanRoots = ["src/components", "src/hooks", "src/lib"];
const sourceExtensions = new Set([".ts", ".tsx", ".js", ".jsx"]);
const forbiddenExtensions = new Set([".cjs", ".css", ".html", ".js", ".jsx", ".json", ".mjs", ".rs", ".toml", ".ts", ".tsx"]);
const skippedDirectories = new Set(["node_modules", "dist", "target"]);
const selfScriptPath = "scripts/self_check.mjs";

function path(...parts) {
  return join(root, ...parts);
}

function rel(absolutePath) {
  return relative(root, absolutePath).replaceAll("\\", "/");
}

function pass(message) {
  passed.push(message);
}

function readJson(relativePath) {
  try {
    return JSON.parse(readFileSync(path(relativePath), "utf8"));
  } catch (error) {
    issues.push(`${relativePath} is not valid JSON: ${error.message}`);
    return null;
  }
}

function walk(relativePath, extensions = null) {
  const absolutePath = path(relativePath);
  if (!existsSync(absolutePath)) return [];

  const stat = statSync(absolutePath);
  if (stat.isFile()) {
    if (extensions && !extensions.has(extname(absolutePath))) return [];
    return [absolutePath];
  }

  const files = [];
  for (const entry of readdirSync(absolutePath, { withFileTypes: true })) {
    if (entry.isDirectory() && skippedDirectories.has(entry.name)) continue;
    const childRelativePath = join(relativePath, entry.name);
    if (entry.isDirectory()) {
      files.push(...walk(childRelativePath, extensions));
    } else if (!extensions || extensions.has(extname(entry.name))) {
      files.push(path(childRelativePath));
    }
  }
  return files;
}

function lineNumber(text, index) {
  return text.slice(0, index).split("\n").length;
}

function flattenKeys(value, prefix = "") {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return prefix ? [prefix] : [];
  }

  return Object.entries(value).flatMap(([key, nested]) => {
    const nextPrefix = prefix ? `${prefix}.${key}` : key;
    return flattenKeys(nested, nextPrefix);
  });
}

function hasTranslationKey(locale, key) {
  return key.split(".").every((part, index, parts) => {
    locale = locale?.[part];
    return index === parts.length - 1 ? locale != null : locale && typeof locale === "object";
  });
}

function printSection(title, lines) {
  if (!lines.length) return;
  console.log(`\n${title}:`);
  for (const line of lines) console.log(`- ${line}`);
}

function checkJsonFiles() {
  const parsed = {};
  for (const file of jsonFiles) {
    parsed[file] = readJson(file);
  }

  if (jsonFiles.every((file) => parsed[file])) {
    pass("JSON configuration and locale files parse correctly");
  }

  return {
    zh: parsed["src/locales/zh.json"],
    en: parsed["src/locales/en.json"],
  };
}

function checkLocaleParity(zh, en) {
  if (!zh || !en) return;

  const zhKeys = new Set(flattenKeys(zh));
  const enKeys = new Set(flattenKeys(en));
  const missingInEn = [...zhKeys].filter((key) => !enKeys.has(key)).sort();
  const missingInZh = [...enKeys].filter((key) => !zhKeys.has(key)).sort();

  for (const key of missingInEn) issues.push(`Missing English translation key: ${key}`);
  for (const key of missingInZh) issues.push(`Missing Chinese translation key: ${key}`);

  if (!missingInEn.length && !missingInZh.length) {
    pass(`Locale key parity is clean (${zhKeys.size} keys)`);
  }
}

function checkI18nUsage(zh, en) {
  if (!zh || !en) return;

  const missing = [];
  const regex = /\bt\(\s*["']([^"'`$\\\n{}]+)["']/g;

  for (const scanRoot of sourceScanRoots) {
    for (const file of walk(scanRoot, sourceExtensions)) {
      const relativePath = rel(file);
      const text = readFileSync(file, "utf8");
      for (const match of text.matchAll(regex)) {
        const key = match[1];
        if (!key.includes(".")) continue;
        const missingZh = !hasTranslationKey(zh, key);
        const missingEn = !hasTranslationKey(en, key);
        if (missingZh || missingEn) {
          missing.push(
            `${relativePath}:${lineNumber(text, match.index)} ${key} missing in ${[
              missingZh ? "zh" : "",
              missingEn ? "en" : "",
            ]
              .filter(Boolean)
              .join("/")}`,
          );
        }
      }
    }
  }

  if (missing.length) {
    issues.push(...missing);
  } else {
    pass("Static i18n usage resolves in both zh/en locale files");
  }
}

function checkForbiddenTokens() {
  const patterns = [
    { label: "TODO", regex: /\bTODO\b/g },
    { label: "FIXME", regex: /\bFIXME\b/g },
    { label: "todo!(", regex: /\btodo!\s*\(/g },
    { label: "unimplemented!(", regex: /\bunimplemented!\s*\(/g },
    { label: "recharts", regex: /\brecharts\b/g },
    { label: "QuotaHistoryPayload", regex: /\bQuotaHistoryPayload\b/g },
  ];

  const files = new Set();
  for (const scanRoot of forbiddenScanRoots) {
    const absolutePath = path(scanRoot);
    if (!existsSync(absolutePath)) continue;
    const stat = statSync(absolutePath);
    if (stat.isFile()) {
      files.add(absolutePath);
    } else {
      for (const file of walk(scanRoot, forbiddenExtensions)) files.add(file);
    }
  }

  for (const file of files) {
    const relativePath = rel(file);
    if (relativePath === selfScriptPath) continue;

    const text = readFileSync(file, "utf8");
    for (const pattern of patterns) {
      for (const match of text.matchAll(pattern.regex)) {
        issues.push(`${relativePath}:${lineNumber(text, match.index)} forbidden token: ${pattern.label}`);
      }
    }
  }

  if (!issues.some((issue) => issue.includes("forbidden token:"))) {
    pass("No forbidden development leftovers in release-relevant code");
  }
}

function runGate(label, command, args) {
  console.log(`\n== ${label} ==`);
  try {
    execFileSync(command, args, {
      cwd: root,
      stdio: "inherit",
      env: process.env,
    });
    pass(label);
  } catch (error) {
    issues.push(`${label} failed with exit code ${error.status ?? "unknown"}`);
  }
}

function printSummary() {
  printSection("Passed", passed);
  printSection("Warnings / Manual Gates", warnings);

  console.log("\nManual validation still required:");
  console.log("- GUI true-device checklist: docs/内部验收_真机闭环验证手册.md");
  console.log("- Real expired-token silent refresh rehearsal");
  console.log("- Two-account or controlled-snapshot auto-switch rehearsal");
  console.log("- Public updater endpoint, signing, and notarization if distributing publicly");

  if (issues.length) {
    printSection("Self-check failed", issues);
    process.exit(1);
  }

  console.log("\nSelf-check passed for automated local gates.");
}

console.log("self-check: running fast static gates");

const { zh, en } = checkJsonFiles();
checkLocaleParity(zh, en);
checkI18nUsage(zh, en);
checkForbiddenTokens();

if (issues.length) {
  printSummary();
}

runGate("release:check", "pnpm", ["release:check"]);
runGate("closure:check", "pnpm", ["closure:check"]);

warnings.push("Updater endpoint/pubkey and Apple signing are expected to remain manual until public distribution is configured.");

printSummary();

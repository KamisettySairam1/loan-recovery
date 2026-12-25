import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, "..", "dist");
const indexFile = path.join(distDir, "index.html");

const SPA_ROUTES = [
  "login",
  "register",
  "overview",
  "dashboard",
  "finance",
  "transactions",
  "reports",
  "loans",
  "recovery",
  "community",
  "groups",
  "messages",
  "reminders",
  "settings",
];

function getGitCommit() {
  const fromEnv =
    process.env.AWS_COMMIT_ID ||
    process.env.GITHUB_SHA ||
    process.env.RENDER_GIT_COMMIT ||
    process.env.VERCEL_GIT_COMMIT_SHA ||
    "";
  if (fromEnv.trim()) return fromEnv.trim();
  try {
    return execSync("git rev-parse HEAD", { stdio: ["ignore", "pipe", "ignore"] })
      .toString("utf-8")
      .trim();
  } catch {
    return "";
  }
}

function upsertMeta(html, name, content) {
  const tag = `<meta name="${name}" content="${content}" />`;
  const re = new RegExp(`<meta\\s+name="${name}"\\s+content="[^"]*"\\s*/?>`);
  return re.test(html) ? html.replace(re, tag) : html.replace("</head>", `    ${tag}\n  </head>`);
}

if (!fs.existsSync(indexFile)) {
  console.error("dist/index.html not found; skipping SPA route copies.");
  process.exit(1);
}

const timestamp = Date.now(); // 13-digit Unix epoch ms
const builtAt = new Date(timestamp).toISOString();
const shortHash = crypto.randomBytes(4).toString("hex");
const buildId = `${timestamp}-${shortHash}`;
const commit = getGitCommit();

let html = fs.readFileSync(indexFile, "utf-8");
html = upsertMeta(html, "app-build-timestamp", String(timestamp));
html = upsertMeta(html, "app-build-id", buildId);
if (commit) {
  html = upsertMeta(html, "app-build-commit", commit);
}

// Update root dist/index.html
fs.writeFileSync(indexFile, html, "utf-8");

// Emit dist/version.json for runtime deployment detection
fs.writeFileSync(
  path.join(distDir, "version.json"),
  JSON.stringify({ timestamp, buildId, commit, builtAt }, null, 2) + "\n",
  "utf-8",
);

// Emit physical route entry copies so direct loads/refreshes always work
for (const route of SPA_ROUTES) {
  const routeDir = path.join(distDir, route);
  fs.mkdirSync(routeDir, { recursive: true });
  fs.writeFileSync(path.join(routeDir, "index.html"), html, "utf-8");
}
fs.writeFileSync(path.join(distDir, "404.html"), html, "utf-8");

console.log(
  `Generated version.json (timestamp=${timestamp}, commit=${commit.slice(0, 8) || "none"}), 14 SPA route files, and 404.html`,
);

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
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

if (!fs.existsSync(indexFile)) {
  console.error("dist/index.html not found; skipping SPA route copies.");
  process.exit(1);
}

const builtAt = new Date().toISOString();
const shortHash = crypto.randomBytes(4).toString("hex");
const buildId = `${builtAt.replace(/[-:.]/g, "").slice(0, 15)}-${shortHash}`;

let html = fs.readFileSync(indexFile, "utf-8");
const metaTag = `<meta name="app-build-id" content="${buildId}" />`;
if (html.includes('name="app-build-id"')) {
  html = html.replace(/<meta\s+name="app-build-id"\s+content="[^"]*"\s*\/?>/, metaTag);
} else {
  html = html.replace("</head>", `    ${metaTag}\n  </head>`);
}

// Update root dist/index.html with the stamped build ID
fs.writeFileSync(indexFile, html, "utf-8");

// Emit dist/version.json for runtime deployment detection
fs.writeFileSync(
  path.join(distDir, "version.json"),
  JSON.stringify({ buildId, builtAt }, null, 2) + "\n",
  "utf-8",
);

// Emit physical route entry copies so direct loads/refreshes always work
for (const route of SPA_ROUTES) {
  const routeDir = path.join(distDir, route);
  fs.mkdirSync(routeDir, { recursive: true });
  fs.writeFileSync(path.join(routeDir, "index.html"), html, "utf-8");
}
fs.writeFileSync(path.join(distDir, "404.html"), html, "utf-8");

console.log(`Generated version.json (${buildId}), 14 SPA route entry files, and 404.html`);

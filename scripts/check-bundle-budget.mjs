#!/usr/bin/env node
// Asserts the first-screen JavaScript budget of a production build (V1.0 R0):
//   entry graph + any single "regular" route chunk  <=  BUNDLE_BUDGET_KIB (default 250 KiB gzip)
// and that the lazy editor chunk is never part of the entry graph.
//
// Usage: node scripts/check-bundle-budget.mjs [distDir]
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const distDir = process.argv[2] ?? join(repoRoot, "apps", "web", "dist");
const budgetBytes = Number(process.env.BUNDLE_BUDGET_KIB ?? 250) * 1024;

function fail(message) {
  console.error(`bundle budget: ${message}`);
  process.exit(1);
}

const htmlPath = join(distDir, "index.html");
if (!existsSync(htmlPath))
  fail(`${htmlPath} not found; run the production build first`);

const assetsDir = join(distDir, "assets");
const jsFiles = readdirSync(assetsDir).filter((name) => name.endsWith(".js"));
const gzipSize = (name) =>
  gzipSync(readFileSync(join(assetsDir, name)), { level: 9 }).length;

// index.html references the entry chunk and every statically imported chunk via modulepreload.
const referenced = new Set(
  [...readFileSync(htmlPath, "utf8").matchAll(/assets\/([\w.-]+\.js)/g)].map(
    (match) => match[1],
  ),
);
if (referenced.size === 0) fail("index.html references no JavaScript assets");

const entryBytes = [...referenced].reduce(
  (sum, name) => sum + gzipSize(name),
  0,
);

// Route chunks are named after the route file that owns them (e.g. problems.index-<hash>.js). Only
// routes that render without the editor or the Markdown/KaTeX bundle count as "regular"; the solving
// page (problems._slug) and submission detail load the editor and are excluded, as the roadmap
// budget states. Shared chunks are covered through index.html when the entry needs them.
// The index route ("/" training overview) is emitted as routes-<hash>.js by the router plugin.
const ROUTE_CHUNK =
  /^(routes|login|register|about|changelog|problems\.index|submissions\.index|users\._username|admin\.[\w.]*?)-[\w-]+\.js$/;
const isEditorChunk = (name) => /^(code-editor|problems\._slug)-/.test(name);
const regularRouteChunks = jsFiles.filter(
  (name) => !referenced.has(name) && ROUTE_CHUNK.test(name),
);
const lazyEditorLeaks = [...referenced].filter(isEditorChunk);
if (lazyEditorLeaks.length > 0) {
  fail(
    `editor chunk(s) ${lazyEditorLeaks.join(", ")} are referenced by index.html`,
  );
}

const kib = (bytes) => (bytes / 1024).toFixed(1).padStart(6) + " KiB";
console.log(`entry graph (${referenced.size} files): ${kib(entryBytes)} gzip`);
let worst = { name: "(entry only)", bytes: entryBytes };
for (const name of regularRouteChunks) {
  const total = entryBytes + gzipSize(name);
  if (total > worst.bytes) worst = { name, bytes: total };
}
for (const name of regularRouteChunks) {
  console.log(`  + ${name.padEnd(44)} ${kib(entryBytes + gzipSize(name))}`);
}
console.log(
  `heaviest regular page: ${worst.name} = ${kib(worst.bytes)} (budget ${(budgetBytes / 1024).toFixed(0)} KiB)`,
);

if (worst.bytes > budgetBytes) {
  fail(
    `regular page ${worst.name} is ${kib(worst.bytes)} gzip, over the ${kib(budgetBytes)} budget`,
  );
}
console.log("BUNDLE_BUDGET_OK");

/* check.js — the safety net before the app is built (build.js) and in CI.
   Checks that every .jsx file is in build.js's list and compiles, that no two
   declare the same top-level name (they share one scope: a repeated const
   stops the app loading, a repeated function silently replaces the other),
   that what index.html loads is there and kept for offline by sw.js, that the
   version is the same everywhere, and that the JSON and service worker parse.
   Run: node check.js */
"use strict";
const fs = require("fs");
const Babel = require("./vendor/babel.min.js");
const { FILES, OUT } = require("./build.js");

let failed = false;
const fail = (msg) => {
  console.error("✗ " + msg);
  failed = true;
};
const ok = (msg) => console.log("✓ " + msg);

const html = fs.readFileSync("index.html", "utf8");
const sw = fs.readFileSync("sw.js", "utf8");

try {
  JSON.parse(fs.readFileSync("manifest.json", "utf8"));
  ok("manifest.json parses");
} catch (e) {
  fail("manifest.json: " + e.message);
}

try {
  new Function(sw);
  ok("sw.js parses");
} catch (e) {
  fail("sw.js: " + e.message);
}

// The names a declaration binds, including destructured ones
// (const { useState: useStateC } = React binds useStateC).
const boundNames = (node) => {
  if (!node) return [];
  if (node.type === "Identifier") return [node.name];
  if (node.type === "ObjectPattern") return node.properties.flatMap((p) => boundNames(p.type === "RestElement" ? p.argument : p.value));
  if (node.type === "ArrayPattern") return node.elements.flatMap((e) => boundNames(e));
  if (node.type === "AssignmentPattern") return boundNames(node.left);
  if (node.type === "RestElement") return boundNames(node.argument);
  return [];
};
const declaredIn = new Map(); // top-level name -> first file to declare it

for (const file of FILES) {
  if (!fs.existsSync(file)) {
    fail(`${file} is in build.js but doesn't exist`);
    continue;
  }
  try {
    const { ast } = Babel.transform(fs.readFileSync(file, "utf8"), { presets: ["react"], filename: file, ast: true, code: false });
    ok(`${file} compiles`);
    for (const node of ast.program.body) {
      const names = node.type === "VariableDeclaration" ? node.declarations.flatMap((d) => boundNames(d.id))
        : (node.type === "FunctionDeclaration" || node.type === "ClassDeclaration") && node.id ? [node.id.name] : [];
      for (const name of names) {
        if (declaredIn.has(name)) fail(`${file} declares ${name}, already declared in ${declaredIn.get(name)} (the files share one scope)`);
        else declaredIn.set(name, file);
      }
    }
  } catch (e) {
    fail(`${file}: ${e.message}`);
  }
}

for (const file of fs.readdirSync(".").filter((f) => f.endsWith(".jsx"))) {
  if (!FILES.includes(file)) fail(`${file} exists but isn't in FILES in build.js`);
}

// A release's files must never mix with the last one's in the browser's
// cache, so the script and the stylesheet carry the version.
const version = (fs.readFileSync("app.jsx", "utf8").match(/APP_VERSION = "([^"]+)"/) || [])[1];
for (const file of [OUT, "styles.css"]) {
  const v = (html.match(new RegExp(`(?:src|href)="${file.replace(".", "\\.")}\\?v=([^"]+)"`)) || [])[1];
  if (!v) fail(`index.html doesn't load ${file}?v=${version}`);
  else if (v !== version) fail(`index.html loads ${file}?v=${v} but APP_VERSION in app.jsx is ${version}`);
  else ok(`${file} is loaded as version ${version}`);
}

const loaded = [...html.matchAll(/<(?:script|link)[^>]*?(?:src|href)="([^":?]+)/g)].map((m) => m[1]);
for (const src of loaded) {
  // build/app.js is made after this check.
  if (src !== OUT && !fs.existsSync(src)) fail(`${src} is in index.html but doesn't exist`);
  if (/\.(js|css|woff2)$/.test(src) && !sw.includes(`"./${src}"`)) fail(`${src} is missing from ASSETS or VENDOR in sw.js (needed offline)`);
}

if (failed) process.exit(1);
console.log("All checks passed");

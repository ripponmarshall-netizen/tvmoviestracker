/* build.js — turns the .jsx files into the one script the app loads,
   build/app.js, so a phone never has to. GitHub runs it after each change to
   main (.github/workflows/build.yml), so you only ever edit the .jsx files.
   A change that doesn't compile stops here, and the app stays as it was.

   Compiled with the Babel in vendor/, so there's nothing to install.
   Run: node build.js */
"use strict";
const fs = require("fs");
const vm = require("vm");
const Babel = require("./vendor/babel.min.js");

// Every .jsx file, in the order they load. They share one scope, and
// app.jsx, which starts the app, is last. Add a new file here.
const FILES = [
  "components.jsx",
  "tmdb.jsx",
  "tvmaze.jsx",
  "wikidata.jsx",
  "trakt.jsx",
  "anilist.jsx",
  "cloud.jsx",
  "watchlog.jsx",
  "lists.jsx",
  "episodes.jsx",
  "keyart.jsx",
  "logsheet.jsx",
  "comments.jsx",
  "detail.jsx",
  "browse.jsx",
  "profile.jsx",
  "activity.jsx",
  "recent.jsx",
  "importcsv.jsx",
  "bingers.jsx",
  "books.jsx",
  "settings.jsx",
  "app.jsx",
];
const OUT = "build/app.js";

/* The same files always make the same script, so building one again changes
   nothing. */
function build() {
  const parts = FILES.map((file) => {
    const { code } = Babel.transform(fs.readFileSync(file, "utf8"), { presets: ["react"], filename: file, sourceType: "script", minified: true, comments: false });
    return `/* ${file} */\n${code}`;
  });
  const code = `/* Made by build.js from the .jsx files. Change those: anything typed here is lost. */\n${parts.join("\n")}\n`;
  new vm.Script(code, { filename: OUT }); // the files parse as one, too
  return code;
}

if (require.main === module) {
  const code = build();
  fs.mkdirSync("build", { recursive: true });
  fs.writeFileSync(OUT, code);
  console.log(`✓ ${OUT}: ${FILES.length} files, ${Math.round(code.length / 1024)} KB`);
}
module.exports = { FILES, OUT, build };

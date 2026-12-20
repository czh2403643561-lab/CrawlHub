// Run from the extension root with esbuild 0.25.12 installed.
const { buildSync } = require("esbuild");
for (const [entry, outfile] of Object.entries({
  "background.ts": "materials.js",
  "content.ts": "collector.js",
  "panel/app.js": "panel.js",
})) {
  buildSync({
    entryPoints: ["fusion/" + entry],
    outfile,
    bundle: true,
    charset: "utf8",
    format: "iife",
    target: "chrome116",
  });
}

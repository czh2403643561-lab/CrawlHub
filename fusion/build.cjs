// Run from the extension root with esbuild 0.25.12 installed.
const { buildSync } = require("esbuild");
for (const [entry, outfile] of Object.entries({
  "background.ts": "materials.js",
  "content.ts": "collector.js",
  "panel/main.js": "panel.js",
  "offer.js": "offer.js",
})) {
  buildSync({
    entryPoints: ["fusion/" + entry],
    outfile,
    bundle: true,
    loader: { ".css": "text" },
    charset: "utf8",
    format: "iife",
    target: "chrome116",
  });
}

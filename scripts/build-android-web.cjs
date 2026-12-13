const fs = require("node:fs");
const path = require("node:path");
const { transformAndroidHtml } = require("./android-html-transform.cjs");

const root = path.resolve(__dirname, "..");
const output = path.join(root, "www");
const androidEntryFiles = [
  "index.html",
  "shopping.html",
  "app.html",
  "household.html",
  "favicon.svg",
];

fs.rmSync(output, { recursive: true, force: true });
fs.mkdirSync(output, { recursive: true });

for (const fileName of androidEntryFiles) {
  const source = path.join(root, fileName);
  const destination = path.join(output, fileName);
  if (path.extname(fileName).toLowerCase() === ".html") {
    const html = fs.readFileSync(source, "utf8").replace(/\r\n/g, "\n");
    fs.writeFileSync(destination, transformAndroidHtml(fileName, html));
  } else {
    fs.copyFileSync(source, destination);
  }
}

fs.copyFileSync(path.join(__dirname, "android-bridge.js"), path.join(output, "android-bridge.js"));
fs.copyFileSync(path.join(__dirname, "android-release-runtime.js"), path.join(output, "android-local-mode.js"));
fs.copyFileSync(path.join(__dirname, "android-home-illustration.svg"), path.join(output, "android-home-illustration.svg"));
for (const [sourceName, outputName] of [
  ["shopping-bag.svg", "android-icon-shopping.svg"],
  ["tag.svg", "android-icon-discount.svg"],
  ["wallet-cards.svg", "android-icon-household.svg"],
]) {
  fs.copyFileSync(
    path.join(root, "node_modules", "lucide-static", "icons", sourceName),
    path.join(output, outputName),
  );
}
console.log(`Android web bundle created at ${output}`);

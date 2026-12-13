/*
 * Build the static OTA update bundle + manifest.
 *
 * Usage:
 *   node scripts/build-ota-bundle.cjs [--version x.y.z] [--base-url URL] [--out DIR]
 *
 * Defaults: version from package.json, base URL of the GitHub Pages ota/
 * directory, output to ota/. Publish by committing ota/manifest.json and
 * ota/bundle-<version>.zip to the branch GitHub Pages serves.
 * The app verifies the bundle SHA-256 from the manifest before applying.
 * Manifest signing is intentionally not done here (key management is an
 * owner decision); see ANDROID_V1.1.7_HANDOFF.md.
 */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const zlib = require("node:zlib");
const { execFileSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const args = process.argv.slice(2);
function argValue(name, fallback) {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
}

const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const version = argValue("--version", pkg.version);
const baseUrl = argValue(
  "--base-url",
  "https://cangtaihengchuan-bit.github.io/nsp-ver3.2-app/ota/",
).replace(/\/?$/, "/");
const outDir = path.resolve(root, argValue("--out", "ota"));

// Regenerate the Android web bundle so the OTA zip matches the APK web layer.
execFileSync(process.execPath, [path.join(__dirname, "build-android-web.cjs")], {
  cwd: root,
  stdio: "inherit",
});

const wwwDir = path.join(root, "www");
const entries = [];
(function walk(dir, prefix) {
  for (const name of fs.readdirSync(dir).sort()) {
    const full = path.join(dir, name);
    const rel = prefix ? `${prefix}/${name}` : name;
    if (fs.statSync(full).isDirectory()) walk(full, rel);
    else entries.push({ rel, data: fs.readFileSync(full) });
  }
})(wwwDir, "");

// Minimal deterministic ZIP writer (deflate), no external dependencies.
const crcTable = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();
function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

const localParts = [];
const centralParts = [];
let offset = 0;
for (const entry of entries) {
  const nameBuffer = Buffer.from(entry.rel, "utf8");
  const compressed = zlib.deflateRawSync(entry.data, { level: 9 });
  const crc = crc32(entry.data);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0x0800, 6); // UTF-8 file names
  local.writeUInt16LE(8, 8); // deflate
  local.writeUInt16LE(0, 10); // time
  local.writeUInt16LE(0x21, 12); // date: 1980-01-01 (deterministic)
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(compressed.length, 18);
  local.writeUInt32LE(entry.data.length, 22);
  local.writeUInt16LE(nameBuffer.length, 26);
  local.writeUInt16LE(0, 28);
  localParts.push(local, nameBuffer, compressed);

  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0x0800, 8);
  central.writeUInt16LE(8, 10);
  central.writeUInt16LE(0, 12);
  central.writeUInt16LE(0x21, 14);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(compressed.length, 20);
  central.writeUInt32LE(entry.data.length, 24);
  central.writeUInt16LE(nameBuffer.length, 28);
  central.writeUInt32LE(offset, 42);
  centralParts.push(central, nameBuffer);

  offset += local.length + nameBuffer.length + compressed.length;
}
const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(entries.length, 8);
end.writeUInt16LE(entries.length, 10);
end.writeUInt32LE(centralSize, 12);
end.writeUInt32LE(offset, 16);
const zip = Buffer.concat([...localParts, ...centralParts, end]);

fs.mkdirSync(outDir, { recursive: true });
const bundleName = `bundle-${version}.zip`;
fs.writeFileSync(path.join(outDir, bundleName), zip);
const sha256 = crypto.createHash("sha256").update(zip).digest("hex");
const manifest = {
  version,
  url: baseUrl + bundleName,
  sha256,
  releasedAt: new Date().toISOString(),
};
fs.writeFileSync(path.join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log(`OTA bundle: ota/${bundleName} (${zip.length} bytes, ${entries.length} files)`);
console.log(`OTA manifest: ota/manifest.json version=${version} sha256=${sha256}`);

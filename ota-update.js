/*
 * Kaimono Clock static OTA updates.
 *
 * The update bundle (web layer only) and its manifest are plain static
 * files. No update server, account, or user data is involved: the app
 * fetches the manifest, downloads the zip, the native plugin verifies its
 * SHA-256 checksum, and the new bundle applies on the next launch. If a
 * new bundle fails to start (notifyAppReady is not called), the plugin
 * rolls back to the previous bundle automatically.
 *
 * NOTE: SHA-256 here only proves the download matches the manifest. It is
 * not a signature; signing the manifest/bundle is a remaining task that
 * needs a key-management decision by the owner.
 */
(function () {
  "use strict";

  // Single place to change where updates are published.
  // GitHub Pages serves the repository's published branch, so this becomes
  // live once ota/manifest.json reaches that branch.
  const MANIFEST_URL = "https://cangtaihengchuan-bit.github.io/nsp-ver3.2-app/ota/manifest.json";
  const LAST_CHECK_KEY = "kaimono-clock-ota-last-check-v1";
  const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

  function updaterPlugin() {
    const capacitor = window.Capacitor;
    if (!capacitor || !capacitor.isNativePlatform || !capacitor.isNativePlatform()) return null;
    return (capacitor.Plugins && capacitor.Plugins.CapacitorUpdater) || null;
  }

  function compareVersions(a, b) {
    const parse = (value) => String(value || "0").split(".").map((part) => {
      const number = parseInt(part, 10);
      return Number.isFinite(number) ? number : 0;
    });
    const left = parse(a);
    const right = parse(b);
    for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
      if ((left[i] || 0) !== (right[i] || 0)) return (left[i] || 0) - (right[i] || 0);
    }
    return 0;
  }

  function record(result) {
    try {
      localStorage.setItem(LAST_CHECK_KEY, JSON.stringify(Object.assign(
        { at: new Date().toISOString() },
        result,
      )));
    } catch { /* storage may be unavailable */ }
    window.dispatchEvent(new CustomEvent("kaimono-clock-ota", { detail: result }));
  }

  async function checkForUpdate(options) {
    const plugin = updaterPlugin();
    if (!plugin) return { status: "not-native" };
    const force = Boolean(options && options.force);
    if (!force) {
      try {
        const last = JSON.parse(localStorage.getItem(LAST_CHECK_KEY) || "null");
        if (last && Date.now() - Date.parse(last.at) < CHECK_INTERVAL_MS) {
          return { status: "throttled" };
        }
      } catch { /* fall through and check */ }
    }

    let manifest;
    try {
      const response = await fetch(MANIFEST_URL, { cache: "no-store" });
      if (!response.ok) throw new Error("manifest HTTP " + response.status);
      manifest = await response.json();
    } catch (error) {
      const result = { status: "manifest-unavailable", message: String(error && error.message || error) };
      record(result);
      return result;
    }

    const version = String(manifest.version || "");
    const url = String(manifest.url || "");
    const sha256 = String(manifest.sha256 || "").toLowerCase();
    if (!version || !/^https:\/\//.test(url) || !/^[0-9a-f]{64}$/.test(sha256)) {
      const result = { status: "manifest-invalid" };
      record(result);
      return result;
    }

    let currentVersion = "";
    try {
      const current = await plugin.current();
      currentVersion = String((current && current.bundle && current.bundle.version) || "");
    } catch { /* treat as unknown and rely on version comparison below */ }

    if (currentVersion && compareVersions(version, currentVersion) <= 0) {
      const result = { status: "up-to-date", version: currentVersion };
      record(result);
      return result;
    }

    try {
      // The plugin verifies the SHA-256 checksum before installing.
      const bundle = await plugin.download({ url, version, checksum: sha256 });
      await plugin.next({ id: bundle.id });
      const result = { status: "downloaded", version, applies: "next-launch" };
      record(result);
      return result;
    } catch (error) {
      const result = { status: "download-failed", version, message: String(error && error.message || error) };
      record(result);
      return result;
    }
  }

  const plugin = updaterPlugin();
  if (plugin && plugin.notifyAppReady) {
    // Must run on every launch, before network work, or the plugin treats
    // the bundle as broken and rolls back.
    plugin.notifyAppReady().catch(() => {});
    checkForUpdate().catch(() => {});
  }

  window.KaimonoOta = { checkNow: () => checkForUpdate({ force: true }), compareVersions };
})();

/*
 * Kaimono Clock QR/link/file discount sharing core.
 *
 * Local-first design: discount payloads are encrypted with a group key that
 * only group members hold (distributed by invite QR/link/file). No server or
 * database is involved in sharing. This file has no DOM dependencies so it
 * can be unit-tested under Node and loaded as a plain browser script.
 */
(function (global) {
  "use strict";

  const PREFIX = "KC1.";
  const subtle = global.crypto && global.crypto.subtle ? global.crypto.subtle : null;

  function requireSubtle() {
    if (!subtle) throw new Error("WebCrypto is not available in this environment.");
    return subtle;
  }

  function bytesToBase64Url(bytes) {
    let binary = "";
    const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    for (let i = 0; i < view.length; i += 0x8000) {
      binary += String.fromCharCode.apply(null, view.subarray(i, i + 0x8000));
    }
    const base64 = typeof btoa === "function"
      ? btoa(binary)
      : Buffer.from(view).toString("base64");
    return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }

  function base64UrlToBytes(text) {
    const base64 = String(text).replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    if (typeof atob === "function") {
      const binary = atob(padded);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      return bytes;
    }
    return new Uint8Array(Buffer.from(padded, "base64"));
  }

  function encodeText(text) {
    return new TextEncoder().encode(text);
  }

  function decodeText(bytes) {
    return new TextDecoder().decode(bytes);
  }

  function randomBytes(length) {
    const bytes = new Uint8Array(length);
    global.crypto.getRandomValues(bytes);
    return bytes;
  }

  function randomId() {
    return bytesToBase64Url(randomBytes(12));
  }

  async function sha256Hex(data) {
    const bytes = typeof data === "string" ? encodeText(data) : data;
    const digest = await requireSubtle().digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  }

  // ---- Discount payload -------------------------------------------------
  // Only store/item/price/schedule are shared. Personal labels, notes and
  // account identifiers are deliberately excluded.
  function sanitizeDiscount(input) {
    if (!input || typeof input !== "object") return null;
    const storeName = String(input.storeName || input.store_name || "").trim().slice(0, 80);
    const name = String(input.name || input.item_name || "").trim().slice(0, 80);
    const price = Number(input.price);
    if (!storeName || !name || !Number.isFinite(price) || price < 0) return null;
    const saleMode = ["once", "weekly", "monthly", "range"].includes(input.saleMode)
      ? input.saleMode
      : "once";
    const date = (value) => (/^\d{4}-\d{2}-\d{2}$/.test(String(value || "")) ? String(value) : "");
    const csv = (value, min, max) => String(value || "")
      .split(",")
      .map((part) => Number(part.trim()))
      .filter((n) => Number.isInteger(n) && n >= min && n <= max)
      .join(",");
    return {
      sid: String(input.storeId || input.sid || "").slice(0, 80),
      storeName,
      storeType: input.storeType === "drugstore" ? "drugstore" : "supermarket",
      name,
      price: Math.round(price),
      saleMode,
      saleDate: date(input.saleDate),
      saleEndDate: date(input.saleEndDate),
      saleWeekdays: csv(input.saleWeekdays || input.saleWeekday, 0, 6),
      saleMonthDays: csv(input.saleMonthDays || input.saleMonthDay, 1, 31),
    };
  }

  async function discountHash(discount) {
    const clean = sanitizeDiscount(discount);
    if (!clean) return "";
    return sha256Hex(JSON.stringify([
      clean.storeName, clean.name, clean.price, clean.saleMode,
      clean.saleDate, clean.saleEndDate, clean.saleWeekdays, clean.saleMonthDays,
    ]));
  }

  function isExpiredDiscount(discount, today) {
    const clean = sanitizeDiscount(discount);
    if (!clean) return true;
    const limit = clean.saleMode === "range" ? clean.saleEndDate : clean.saleMode === "once" ? clean.saleDate : "";
    if (!limit) return false;
    const base = today instanceof Date ? today : new Date();
    const todayText = [
      base.getFullYear(),
      String(base.getMonth() + 1).padStart(2, "0"),
      String(base.getDate()).padStart(2, "0"),
    ].join("-");
    return limit < todayText;
  }

  // Merge incoming discounts into existing ones.
  // Returns { added, duplicates, expired, merged } where merged is a new array.
  async function mergeDiscounts(existing, incoming, today) {
    const merged = Array.isArray(existing) ? existing.slice() : [];
    const seen = new Set();
    for (const item of merged) {
      const hash = item && item.qrHash ? item.qrHash : await discountHash(item);
      if (hash) seen.add(hash);
    }
    let added = 0;
    let duplicates = 0;
    let expired = 0;
    for (const raw of Array.isArray(incoming) ? incoming : []) {
      const clean = sanitizeDiscount(raw);
      if (!clean) continue;
      if (isExpiredDiscount(clean, today)) { expired += 1; continue; }
      const hash = await discountHash(clean);
      if (seen.has(hash)) { duplicates += 1; continue; }
      seen.add(hash);
      merged.push(Object.assign({}, clean, { qrHash: hash }));
      added += 1;
    }
    return { added, duplicates, expired, merged };
  }

  function purgeExpired(discounts, today) {
    const list = Array.isArray(discounts) ? discounts : [];
    const kept = list.filter((item) => !isExpiredDiscount(item, today));
    return { kept, removed: list.length - kept.length };
  }

  // ---- Groups and envelopes ---------------------------------------------
  function createGroup(name) {
    return {
      id: randomId(),
      name: String(name || "グループ").trim().slice(0, 40) || "グループ",
      key: bytesToBase64Url(randomBytes(32)),
      createdAt: new Date().toISOString(),
    };
  }

  function encodeEnvelope(envelope) {
    return PREFIX + bytesToBase64Url(encodeText(JSON.stringify(envelope)));
  }

  function decodeEnvelope(text) {
    const raw = String(text || "").trim();
    const start = raw.indexOf(PREFIX);
    if (start < 0) throw new Error("共有データの形式が違います。");
    const body = raw.slice(start + PREFIX.length).split(/[\s"'<>]/)[0];
    const envelope = JSON.parse(decodeText(base64UrlToBytes(body)));
    if (!envelope || envelope.v !== 1 || typeof envelope.type !== "string") {
      throw new Error("共有データの形式が違います。");
    }
    return envelope;
  }

  // Invite carries the group key itself: treat it like a password and hand
  // it over in person or through a channel the group already trusts.
  function encodeInvite(group) {
    return encodeEnvelope({
      v: 1,
      type: "invite",
      group: { id: group.id, name: group.name, key: group.key },
    });
  }

  function decodeInvite(text) {
    const envelope = decodeEnvelope(text);
    if (envelope.type !== "invite" || !envelope.group || !envelope.group.id || !envelope.group.key) {
      throw new Error("招待データの形式が違います。");
    }
    return {
      id: String(envelope.group.id).slice(0, 64),
      name: String(envelope.group.name || "グループ").slice(0, 40),
      key: String(envelope.group.key),
      createdAt: new Date().toISOString(),
    };
  }

  async function importGroupKey(group) {
    return requireSubtle().importKey(
      "raw",
      base64UrlToBytes(group.key),
      { name: "AES-GCM" },
      false,
      ["encrypt", "decrypt"],
    );
  }

  async function encodeShare(group, discounts) {
    const clean = (Array.isArray(discounts) ? discounts : [])
      .map(sanitizeDiscount)
      .filter(Boolean);
    if (!clean.length) throw new Error("共有できる割引情報がありません。");
    const key = await importGroupKey(group);
    const iv = randomBytes(12);
    const plaintext = encodeText(JSON.stringify({
      groupId: group.id,
      sentAt: new Date().toISOString(),
      discounts: clean,
    }));
    const ciphertext = await requireSubtle().encrypt(
      { name: "AES-GCM", iv, additionalData: encodeText(group.id) },
      key,
      plaintext,
    );
    return encodeEnvelope({
      v: 1,
      type: "share",
      groupId: group.id,
      iv: bytesToBase64Url(iv),
      data: bytesToBase64Url(new Uint8Array(ciphertext)),
    });
  }

  async function decodeShare(text, groups) {
    const envelope = decodeEnvelope(text);
    if (envelope.type !== "share") throw new Error("割引共有データではありません。");
    const group = (Array.isArray(groups) ? groups : []).find((g) => g.id === envelope.groupId);
    if (!group) {
      const error = new Error("この共有データのグループに参加していません。先に招待を受け取ってください。");
      error.code = "unknown-group";
      error.groupId = envelope.groupId;
      throw error;
    }
    const key = await importGroupKey(group);
    let plaintext;
    try {
      plaintext = await requireSubtle().decrypt(
        {
          name: "AES-GCM",
          iv: base64UrlToBytes(envelope.iv),
          additionalData: encodeText(group.id),
        },
        key,
        base64UrlToBytes(envelope.data),
      );
    } catch (cause) {
      throw new Error("共有データを復号できませんでした。グループ鍵が違うか、データが壊れています。");
    }
    const payload = JSON.parse(decodeText(new Uint8Array(plaintext)));
    const discounts = (Array.isArray(payload.discounts) ? payload.discounts : [])
      .map(sanitizeDiscount)
      .filter(Boolean);
    return { group, sentAt: payload.sentAt || "", discounts };
  }

  // ---- Link transport -----------------------------------------------------
  // The payload lives in the URL fragment, which browsers never send to a
  // server, so opening the link does not upload the shared data anywhere.
  function buildShareLink(baseUrl, encoded) {
    const url = new URL(baseUrl);
    url.hash = "kc-share=" + encodeURIComponent(encoded);
    return url.toString();
  }

  function extractFromLink(urlText) {
    const raw = String(urlText || "");
    const match = raw.match(/kc-share=([^&\s]+)/);
    if (match) {
      try { return decodeURIComponent(match[1]); } catch { return match[1]; }
    }
    return raw.trim();
  }

  const api = {
    PREFIX,
    createGroup,
    encodeInvite,
    decodeInvite,
    encodeShare,
    decodeShare,
    decodeEnvelope,
    sanitizeDiscount,
    discountHash,
    isExpiredDiscount,
    mergeDiscounts,
    purgeExpired,
    buildShareLink,
    extractFromLink,
    sha256Hex,
    bytesToBase64Url,
    base64UrlToBytes,
  };

  if (typeof module === "object" && module.exports) module.exports = api;
  global.KaimonoShareCore = api;
})(typeof window !== "undefined" ? window : globalThis);

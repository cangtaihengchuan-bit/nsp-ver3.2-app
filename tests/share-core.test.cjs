const assert = require("node:assert/strict");
const core = require("../share-core.js");

async function main() {
  const group = core.createGroup("校内グループ");
  assert.ok(group.id && group.key);

  // Invite round-trip carries the same group id/key.
  const invite = core.encodeInvite(group);
  const joined = core.decodeInvite(invite);
  assert.equal(joined.id, group.id);
  assert.equal(joined.key, group.key);
  assert.equal(joined.name, "校内グループ");

  const discounts = [
    {
      storeId: "supermarket-node-1",
      storeName: "駅前スーパー",
      storeLabel: "自宅近く",
      name: "牛乳 1L",
      price: 198,
      saleMode: "once",
      saleDate: "2999-01-02",
      note: "個人メモ",
    },
    {
      storeName: "ドラッグストア",
      storeType: "drugstore",
      name: "洗剤",
      price: 398,
      saleMode: "weekly",
      saleWeekdays: "1,3",
    },
  ];

  // Encrypted share round-trip; personal label/note must not leak.
  const encoded = await core.encodeShare(group, discounts);
  assert.ok(encoded.startsWith(core.PREFIX));
  assert.equal(encoded.includes("牛乳"), false, "ciphertext must not contain plaintext");
  const decoded = await core.decodeShare(encoded, [joined]);
  assert.equal(decoded.discounts.length, 2);
  assert.equal(decoded.discounts[0].name, "牛乳 1L");
  assert.equal(decoded.discounts[0].storeLabel, undefined);
  assert.equal(decoded.discounts[0].note, undefined);

  // A different group cannot decrypt.
  const other = core.createGroup("別グループ");
  await assert.rejects(() => core.decodeShare(encoded, [other]), /参加していません/);
  const forged = Object.assign({}, other, { id: group.id });
  await assert.rejects(() => core.decodeShare(encoded, [forged]), /復号できません/);

  // Link transport keeps the payload in the fragment.
  const link = core.buildShareLink("https://example.invalid/app.html", encoded);
  assert.ok(link.includes("#kc-share="));
  assert.equal(core.extractFromLink(link), encoded);
  const viaLink = await core.decodeShare(core.extractFromLink(link), [joined]);
  assert.equal(viaLink.discounts.length, 2);

  // Merge: duplicates and expired entries are dropped.
  const today = new Date(2026, 11, 14);
  const first = await core.mergeDiscounts([], decoded.discounts, today);
  assert.equal(first.added, 2);
  const again = await core.mergeDiscounts(first.merged, decoded.discounts, today);
  assert.equal(again.added, 0);
  assert.equal(again.duplicates, 2);
  const withExpired = await core.mergeDiscounts(first.merged, [
    { storeName: "駅前スーパー", name: "卵", price: 250, saleMode: "once", saleDate: "2026-12-13" },
    { storeName: "駅前スーパー", name: "パン", price: 120, saleMode: "range", saleDate: "2026-12-10", saleEndDate: "2026-12-20" },
  ], today);
  assert.equal(withExpired.expired, 1);
  assert.equal(withExpired.added, 1);

  // Forwarding: re-encoding merged (imported) discounts works.
  const forwarded = await core.encodeShare(joined, withExpired.merged);
  const received = await core.decodeShare(forwarded, [group]);
  assert.equal(received.discounts.length, 3);

  // Purge removes only expired one-time/range entries.
  const purged = core.purgeExpired([
    { storeName: "A", name: "x", price: 1, saleMode: "once", saleDate: "2026-12-01" },
    { storeName: "A", name: "y", price: 1, saleMode: "weekly", saleWeekdays: "0" },
  ], today);
  assert.equal(purged.removed, 1);
  assert.equal(purged.kept.length, 1);

  console.log("share core tests passed");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

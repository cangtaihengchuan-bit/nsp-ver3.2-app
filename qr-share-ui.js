/*
 * Kaimono Clock QR/link/file discount sharing UI.
 *
 * Groups and imported discounts live only in this device's localStorage.
 * Sharing payloads are encrypted with the group key (see share-core.js) and
 * travel by QR code, a link whose fragment never reaches a server, or a
 * file handed over through channels the group already uses.
 */
(function () {
  "use strict";

  const core = window.KaimonoShareCore;
  if (!core) return;

  const GROUPS_KEY = "kaimono-clock-qr-groups-v1";
  const ACTIVE_GROUP_KEY = "kaimono-clock-qr-active-group-v1";
  const IMPORTED_KEY = "kaimono-clock-qr-imported-v1";
  const QR_SOFT_LIMIT = 1600;

  function readJson(key, fallback) {
    try {
      const value = JSON.parse(localStorage.getItem(key) || "null");
      return value == null ? fallback : value;
    } catch {
      return fallback;
    }
  }

  function writeJson(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  function groups() {
    const list = readJson(GROUPS_KEY, []);
    return Array.isArray(list) ? list.filter((g) => g && g.id && g.key) : [];
  }

  function saveGroups(list) {
    writeJson(GROUPS_KEY, list);
  }

  function activeGroup() {
    const list = groups();
    const id = localStorage.getItem(ACTIVE_GROUP_KEY);
    return list.find((g) => g.id === id) || list[0] || null;
  }

  function imported() {
    const list = readJson(IMPORTED_KEY, []);
    return Array.isArray(list) ? list : [];
  }

  function saveImported(list) {
    writeJson(IMPORTED_KEY, list);
  }

  function host() {
    return window.KaimonoShareHost || null;
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  let panel = null;
  let statusEl = null;
  let outputEl = null;
  let scanStream = null;
  let scanTimer = null;

  function setStatus(message, isError) {
    if (!statusEl) return;
    statusEl.textContent = message;
    statusEl.style.color = isError ? "#b3261e" : "";
  }

  function renderQr(text) {
    if (typeof window.qrcode !== "function") return "";
    const qr = window.qrcode(0, "M");
    qr.addData(text, "Byte");
    qr.make();
    return qr.createSvgTag({ cellSize: 5, margin: 16, scalable: true });
  }

  function showPayload(title, encoded, fileName) {
    const link = core.buildShareLink(location.href, encoded);
    const tooBigForQr = encoded.length > QR_SOFT_LIMIT;
    outputEl.innerHTML = `
      <h4>${escapeHtml(title)}</h4>
      ${tooBigForQr
        ? "<p>データが大きいためQR表示は省略しました。リンクかファイルで渡してください。</p>"
        : `<div class="kc-qr-box">${renderQr(encoded)}</div>`}
      <label>リンク（#以降はサーバーに送られません）
        <textarea readonly rows="3" data-role="link">${escapeHtml(link)}</textarea>
      </label>
      <label>共有データ
        <textarea readonly rows="3" data-role="data">${escapeHtml(encoded)}</textarea>
      </label>
      <div class="kc-qr-actions">
        <button type="button" data-action="copy-link">リンクをコピー</button>
        <button type="button" data-action="share-link">共有シートで送る</button>
        <button type="button" data-action="download">ファイルに保存</button>
      </div>`;
    outputEl.querySelector('[data-action="copy-link"]').addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(link);
        setStatus("リンクをコピーしました。");
      } catch {
        outputEl.querySelector('[data-role="link"]').select();
        setStatus("コピーできませんでした。リンクを選択したので手動でコピーしてください。", true);
      }
    });
    outputEl.querySelector('[data-action="share-link"]').addEventListener("click", async () => {
      if (navigator.share) {
        try { await navigator.share({ title, text: link }); } catch { /* user cancelled */ }
      } else {
        setStatus("この環境では共有シートが使えません。リンクをコピーしてください。", true);
      }
    });
    outputEl.querySelector('[data-action="download"]').addEventListener("click", () => {
      const blob = new Blob([encoded + "\n"], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = fileName;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
    outputEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  async function importEncoded(rawText) {
    const text = core.extractFromLink(rawText);
    const envelope = core.decodeEnvelope(text);
    if (envelope.type === "invite") {
      const group = core.decodeInvite(text);
      const list = groups();
      if (!list.some((g) => g.id === group.id)) {
        list.push(group);
        saveGroups(list);
      }
      localStorage.setItem(ACTIVE_GROUP_KEY, group.id);
      refreshPanel();
      setStatus(`グループ「${group.name}」に参加しました。`);
      return;
    }
    const decoded = await core.decodeShare(text, groups());
    const existingRows = host() ? host().getRows() : [];
    const result = await core.mergeDiscounts(
      existingRows.concat(imported()),
      decoded.discounts,
    );
    // mergeDiscounts appends only newly added items at the end.
    const newlyAdded = result.merged.slice(result.merged.length - result.added);
    const stamp = new Date().toISOString();
    const records = newlyAdded.map((item) => Object.assign({}, item, {
      groupId: decoded.group.id,
      importedAt: stamp,
    }));
    saveImported(imported().concat(records));
    if (host()) host().addImported(records, decoded.group);
    refreshPanel();
    setStatus(
      `「${decoded.group.name}」から${result.added}件を取り込みました` +
      `（重複${result.duplicates}件・期限切れ${result.expired}件は除外）。`,
    );
  }

  function stopScan() {
    if (scanTimer) clearInterval(scanTimer);
    scanTimer = null;
    if (scanStream) scanStream.getTracks().forEach((track) => track.stop());
    scanStream = null;
    const video = panel && panel.querySelector('[data-role="scan-video"]');
    if (video) video.style.display = "none";
  }

  function loadJsQr() {
    if (typeof window.jsQR === "function") return Promise.resolve(window.jsQR);
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "vendor/jsQR.js";
      script.onload = () => resolve(window.jsQR);
      script.onerror = () => reject(new Error("QRデコーダを読み込めませんでした。"));
      document.head.appendChild(script);
    });
  }

  async function decodeImageFile(file) {
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext("2d");
    context.drawImage(bitmap, 0, 0);
    const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
    if ("BarcodeDetector" in window) {
      try {
        const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
        const codes = await detector.detect(bitmap);
        if (codes.length) return codes[0].rawValue;
      } catch { /* fall through to jsQR */ }
    }
    const jsQR = await loadJsQr();
    const code = jsQR(imageData.data, imageData.width, imageData.height);
    if (!code) throw new Error("画像からQRコードを読み取れませんでした。");
    return code.data;
  }

  async function startScan() {
    const video = panel.querySelector('[data-role="scan-video"]');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setStatus("カメラが使えません。画像ファイルか貼り付けで取り込んでください。", true);
      return;
    }
    try {
      scanStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
        audio: false,
      });
    } catch {
      setStatus("カメラの許可が得られませんでした。画像ファイルか貼り付けで取り込んでください。", true);
      return;
    }
    video.srcObject = scanStream;
    video.style.display = "block";
    await video.play();
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    let detector = null;
    if ("BarcodeDetector" in window) {
      try { detector = new window.BarcodeDetector({ formats: ["qr_code"] }); } catch { detector = null; }
    }
    const jsQR = detector ? null : await loadJsQr().catch(() => null);
    scanTimer = setInterval(async () => {
      if (!video.videoWidth) return;
      try {
        let value = "";
        if (detector) {
          const codes = await detector.detect(video);
          if (codes.length) value = codes[0].rawValue;
        } else if (jsQR) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          context.drawImage(video, 0, 0);
          const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQR(imageData.data, imageData.width, imageData.height);
          if (code) value = code.data;
        }
        if (value) {
          stopScan();
          await importEncoded(value);
        }
      } catch (error) {
        stopScan();
        setStatus(error.message || "取り込みに失敗しました。", true);
      }
    }, 350);
  }

  function discountLabel(item) {
    const schedule = item.saleMode === "weekly"
      ? `毎週(${item.saleWeekdays || ""})`
      : item.saleMode === "monthly"
        ? `毎月(${item.saleMonthDays || ""})`
        : item.saleMode === "range"
          ? `${item.saleDate || ""}〜${item.saleEndDate || ""}`
          : item.saleDate || "";
    return `${item.storeName} / ${item.name} ¥${Number(item.price || 0).toLocaleString("ja-JP")} ${schedule}`;
  }

  function refreshPanel() {
    if (!panel) return;
    const list = groups();
    const active = activeGroup();
    const groupSelect = panel.querySelector('[data-role="group-select"]');
    groupSelect.innerHTML = list.length
      ? list.map((g) => `<option value="${escapeHtml(g.id)}" ${active && g.id === active.id ? "selected" : ""}>${escapeHtml(g.name)}</option>`).join("")
      : '<option value="">（グループ未作成）</option>';

    const rows = host() ? host().getRows() : [];
    const shareList = panel.querySelector('[data-role="share-list"]');
    shareList.innerHTML = rows.length
      ? rows.map((row, index) => `
          <label class="kc-qr-row">
            <input type="checkbox" data-share-index="${index}" checked />
            <span>${escapeHtml(discountLabel(row))}${row.isShared ? "（受信・転送可）" : ""}</span>
            <button type="button" data-share-one="${index}">この1件を共有</button>
          </label>`).join("")
      : "<p>共有できる割引情報がまだありません。</p>";
    shareList.querySelectorAll("[data-share-one]").forEach((button) => {
      button.addEventListener("click", () => shareDiscounts([rows[Number(button.dataset.shareOne)]]));
    });

    const importedList = panel.querySelector('[data-role="imported-list"]');
    const records = imported();
    importedList.innerHTML = records.length
      ? records.map((item) => `
          <div class="kc-qr-row">
            <span>${escapeHtml(discountLabel(item))}</span>
            <button type="button" data-delete-imported="${escapeHtml(item.qrHash)}">削除</button>
          </div>`).join("")
      : "<p>受信した割引情報はありません。</p>";
    importedList.querySelectorAll("[data-delete-imported]").forEach((button) => {
      button.addEventListener("click", () => {
        const hash = button.dataset.deleteImported;
        saveImported(imported().filter((item) => item.qrHash !== hash));
        if (host()) host().removeByHash(hash);
        refreshPanel();
        setStatus("受信した割引情報を削除しました。");
      });
    });
  }

  async function shareDiscounts(rows) {
    const group = activeGroup();
    if (!group) {
      setStatus("先にグループを作成するか、招待を受け取ってください。", true);
      return;
    }
    try {
      const encoded = await core.encodeShare(group, rows);
      showPayload(`「${group.name}」へ割引情報を共有`, encoded, "kaimono-share.kcshare.txt");
      setStatus("共有データを生成しました。QR・リンク・ファイルのどれかで渡してください。");
    } catch (error) {
      setStatus(error.message || "共有データを生成できませんでした。", true);
    }
  }

  function buildPanel() {
    const mount = document.querySelector("#discountOverview") || document.body;
    panel = document.createElement("section");
    panel.id = "kcQrSharePanel";
    panel.className = "kc-qr-panel";
    panel.innerHTML = `
      <style>
        .kc-qr-panel { margin-top: 20px; padding: 16px; border: 1px solid rgba(0,0,0,.14); border-radius: 12px; }
        .kc-qr-panel textarea { width: 100%; box-sizing: border-box; }
        .kc-qr-panel .kc-qr-box svg { width: min(320px, 90vw); height: auto; background: #fff; }
        .kc-qr-actions { display: flex; flex-wrap: wrap; gap: 8px; margin: 8px 0; }
        .kc-qr-row { display: flex; align-items: center; gap: 8px; padding: 6px 0; }
        .kc-qr-row span { flex: 1; }
        .kc-qr-panel video { width: min(420px, 100%); border-radius: 8px; }
      </style>
      <h3>QR・リンクで割引情報を共有</h3>
      <p>知り合い同士のグループ内だけで共有します。データはグループ鍵で暗号化され、サーバーには送られません。</p>
      <div class="kc-qr-actions">
        <label>グループ
          <select data-role="group-select"></select>
        </label>
        <input type="text" data-role="group-name" placeholder="新しいグループ名（例: 校内グループ）" />
        <button type="button" data-action="create-group">グループを作成</button>
        <button type="button" data-action="invite">招待QR・リンクを表示</button>
      </div>
      <p>招待にはグループ鍵が含まれます。パスワードと同じ扱いで、信頼できる相手にだけ渡してください。</p>
      <h4>共有する</h4>
      <div data-role="share-list"></div>
      <div class="kc-qr-actions">
        <button type="button" data-action="share-selected">選択した割引情報をまとめて共有</button>
        <button type="button" data-action="refresh">一覧を更新</button>
      </div>
      <h4>取り込む</h4>
      <div class="kc-qr-actions">
        <button type="button" data-action="scan">カメラでQRを読む</button>
        <button type="button" data-action="stop-scan">カメラを止める</button>
        <label>QR画像・共有ファイル
          <input type="file" data-role="import-file" accept="image/*,.txt,.json,.kcshare" />
        </label>
      </div>
      <video data-role="scan-video" playsinline muted style="display:none"></video>
      <label>招待・共有データ／リンクを貼り付け
        <textarea data-role="paste" rows="3" placeholder="KC1. から始まるデータ、またはリンクを貼り付け"></textarea>
      </label>
      <div class="kc-qr-actions">
        <button type="button" data-action="import-paste">貼り付けたデータを取り込む</button>
      </div>
      <h4>受信した割引情報</h4>
      <div data-role="imported-list"></div>
      <p data-role="status" aria-live="polite"></p>
      <div data-role="output"></div>`;
    mount.appendChild(panel);
    statusEl = panel.querySelector('[data-role="status"]');
    outputEl = panel.querySelector('[data-role="output"]');

    panel.querySelector('[data-role="group-select"]').addEventListener("change", (event) => {
      localStorage.setItem(ACTIVE_GROUP_KEY, event.target.value);
      refreshPanel();
    });
    panel.querySelector('[data-action="create-group"]').addEventListener("click", () => {
      const name = panel.querySelector('[data-role="group-name"]').value.trim();
      const group = core.createGroup(name || "校内グループ");
      saveGroups(groups().concat(group));
      localStorage.setItem(ACTIVE_GROUP_KEY, group.id);
      refreshPanel();
      setStatus(`グループ「${group.name}」を作成しました。招待を渡してメンバーを増やしてください。`);
    });
    panel.querySelector('[data-action="invite"]').addEventListener("click", () => {
      const group = activeGroup();
      if (!group) {
        setStatus("先にグループを作成してください。", true);
        return;
      }
      showPayload(`「${group.name}」への招待`, core.encodeInvite(group), "kaimono-invite.kcshare.txt");
    });
    panel.querySelector('[data-action="share-selected"]').addEventListener("click", () => {
      const rows = host() ? host().getRows() : [];
      const selected = Array.from(panel.querySelectorAll("[data-share-index]:checked"))
        .map((input) => rows[Number(input.dataset.shareIndex)])
        .filter(Boolean);
      shareDiscounts(selected);
    });
    panel.querySelector('[data-action="refresh"]').addEventListener("click", refreshPanel);
    panel.querySelector('[data-action="scan"]').addEventListener("click", startScan);
    panel.querySelector('[data-action="stop-scan"]').addEventListener("click", stopScan);
    panel.querySelector('[data-action="import-paste"]').addEventListener("click", async () => {
      try {
        await importEncoded(panel.querySelector('[data-role="paste"]').value);
      } catch (error) {
        setStatus(error.message || "取り込みに失敗しました。", true);
      }
    });
    panel.querySelector('[data-role="import-file"]').addEventListener("change", async (event) => {
      const file = event.target.files && event.target.files[0];
      if (!file) return;
      try {
        const text = file.type.startsWith("image/")
          ? await decodeImageFile(file)
          : await file.text();
        await importEncoded(text);
      } catch (error) {
        setStatus(error.message || "ファイルを取り込めませんでした。", true);
      } finally {
        event.target.value = "";
      }
    });
  }

  function init() {
    // Drop expired received discounts before merging them into the main list.
    const purged = core.purgeExpired(imported());
    if (purged.removed) saveImported(purged.kept);
    buildPanel();
    refreshPanel();
    if (host() && purged.kept.length) host().addImported(purged.kept, null);
    refreshPanel();

    if (location.hash.includes("kc-share=")) {
      const encoded = core.extractFromLink(location.href);
      history.replaceState(null, "", location.pathname + location.search);
      importEncoded(encoded).catch((error) => {
        setStatus(error.message || "リンクのデータを取り込めませんでした。", true);
      });
    }
  }

  window.KaimonoQrShare = {
    refresh: refreshPanel,
    importEncoded,
    onNoteDeleted(note) {
      if (!note || !note.qrHash) return;
      saveImported(imported().filter((item) => item.qrHash !== note.qrHash));
      refreshPanel();
    },
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();

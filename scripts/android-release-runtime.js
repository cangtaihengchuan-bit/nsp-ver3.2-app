(() => {
  "use strict";

  const capacitor = window.Capacitor;
  if (!capacitor?.isNativePlatform?.()) return;

  const MODE_KEY = "kaimono-clock-android-storage-mode-v1";
  const SESSION_KEY = "kaimono-clock-session-v2";
  const THEME_KEY = "kaimono-clock-theme";
  const ONBOARDING_KEY = "kaimono-clock-budget-onboarding-v1";
  const LAST_SYNC_KEY = "kaimono-clock-last-sync-v1";
  const LAST_SYNC_FINGERPRINT_KEY = "kaimono-clock-last-sync-fingerprint-v1";
  const LOCAL_USER_ID = "android-local-user";
  const SUPABASE_URL = "https://wnxphjricowzxbkwnmjx.supabase.co";
  const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndueHBoanJpY293enhia3dubWp4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE5MDk5ODMsImV4cCI6MjA5NzQ4NTk4M30.p6lu6gNpdkTg0Nvnxj05m2tHbYeihYP7jFPdIEWfSxo";
  const DATA_KEYS = [
    "monthMateShoppingItems", "monthMateRecurringItems", "monthMateExpenses",
    "monthMateIncomes", "monthMateFixedCosts", "monthMateMonthlyBudgets",
    "monthMateCategoryBudgets"
  ];

  if (!localStorage.getItem(THEME_KEY)) localStorage.setItem(THEME_KEY, "white-blue");
  document.documentElement.dataset.theme = localStorage.getItem(THEME_KEY) || "white-blue";
  const mode = () => localStorage.getItem(MODE_KEY) === "cloud" ? "cloud" : "local";
  const isLocal = () => mode() === "local";
  const isCloud = () => mode() === "cloud";
  if (isLocal()) localStorage.removeItem(SESSION_KEY);

  const originalFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const url = typeof input === "string" ? input : input?.url || "";
    if (isLocal() && url.startsWith(SUPABASE_URL)) {
      return Promise.resolve(new Response(JSON.stringify({ message: "Device storage mode" }), {
        status: 503,
        headers: { "Content-Type": "application/json" }
      }));
    }
    return originalFetch(input, init);
  };

  function readJson(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key) || "null") ?? fallback; }
    catch { return fallback; }
  }
  function localKey(key) { return `${key}:guest`; }
  function session() {
    const value = readJson(SESSION_KEY, null);
    return value?.access_token && value?.user?.id ? value : null;
  }
  function localDiscounts() {
    return readJson(`kaimono-clock-discount-cache-v2:${LOCAL_USER_ID}`, {});
  }
  function localLocations() {
    return readJson(`kaimono-clock-locations-v2:${LOCAL_USER_ID}`, []);
  }
  function countLocalItems() {
    const scoped = DATA_KEYS.reduce((total, key) => {
      const value = readJson(localKey(key), null);
      return total + (value == null ? 0 : (Array.isArray(value) ? value.length : Object.keys(value).length));
    }, 0);
    const discounts = Object.values(localDiscounts())
      .reduce((total, notes) => total + (Array.isArray(notes) ? notes.length : 0), 0);
    return scoped + discounts + localLocations().length;
  }
  function dataFingerprint() {
    const values = DATA_KEYS.map((key) => localStorage.getItem(localKey(key)) || "");
    values.push(JSON.stringify(localDiscounts()), JSON.stringify(localLocations()));
    let hash = 2166136261;
    for (const char of values.join("\u001f")) {
      hash ^= char.charCodeAt(0);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(16);
  }
  function setMode(nextMode) {
    localStorage.setItem(MODE_KEY, nextMode === "cloud" ? "cloud" : "local");
    if (nextMode !== "cloud") localStorage.removeItem(SESSION_KEY);
    location.reload();
  }
  function normalizeCsvNumbers(value, min, max) {
    return [...new Set(String(value || "").split(/[,、\s]+/)
      .map((item) => Number(item.trim()))
      .filter((item) => Number.isInteger(item) && item >= min && item <= max))]
      .sort((a, b) => a - b);
  }
  function isUuid(value) {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || ""));
  }
  function hashPart(input, seed) {
    let hash = seed >>> 0;
    for (const char of input) {
      hash ^= char.charCodeAt(0);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(16).padStart(8, "0");
  }
  function cloudId(scope, value) {
    if (isUuid(value)) return value;
    const source = `${scope}:${value || "missing"}`;
    const hex = [
      hashPart(source, 2166136261),
      hashPart(source, 2166136261 ^ 0x9e3779b9),
      hashPart(source, 2166136261 ^ 0x85ebca6b),
      hashPart(source, 2166136261 ^ 0xc2b2ae35)
    ].join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
  }
  async function request(path, options = {}) {
    const activeSession = session();
    if (!activeSession) throw new Error("クラウドに保存するにはログインしてください。");
    const response = await originalFetch(`${SUPABASE_URL}/rest/v1/${path}`, {
      ...options,
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${activeSession.access_token}`,
        "Content-Type": "application/json",
        ...(options.headers || {})
      }
    });
    if (!response.ok) throw new Error((await response.text()) || `保存に失敗しました (${response.status})`);
  }
  function discountRows(userId) {
    return Object.entries(localDiscounts()).flatMap(([storeId, notes]) => (Array.isArray(notes) ? notes : [])
      .filter((note) => !note.isShared && note.storeType !== "store_ad")
      .map((note) => ({
        id: cloudId("discount", note.id), user_id: userId, store_id: storeId, store_name: note.storeName,
        store_label: note.storeLabel || note.storeName, origin_label: note.originLabel || null,
        store_type: note.storeType, item_name: note.name, price: Number(note.price) || 0,
        sale_mode: note.saleMode || "once",
        sale_date: ["once", "range"].includes(note.saleMode) && note.saleDate ? note.saleDate : null,
        sale_end_date: note.saleMode === "range" && note.saleEndDate ? note.saleEndDate : null,
        sale_weekday: note.saleMode === "weekly" ? normalizeCsvNumbers(note.saleWeekdays || note.saleWeekday, 0, 6)[0] ?? null : null,
        sale_weekdays: note.saleMode === "weekly" ? normalizeCsvNumbers(note.saleWeekdays || note.saleWeekday, 0, 6).join(",") || null : null,
        sale_month_day: note.saleMode === "monthly" ? normalizeCsvNumbers(note.saleMonthDays || note.saleMonthDay, 1, 31)[0] ?? null : null,
        sale_month_days: note.saleMode === "monthly" ? normalizeCsvNumbers(note.saleMonthDays || note.saleMonthDay, 1, 31).join(",") || null : null,
        shared_enabled: false, note: note.note || null
      })));
  }
  function uploadGroups(userId) {
    const shopping = readJson(localKey("monthMateShoppingItems"), []);
    const recurring = readJson(localKey("monthMateRecurringItems"), []);
    const expenses = readJson(localKey("monthMateExpenses"), []);
    const incomes = readJson(localKey("monthMateIncomes"), []);
    const fixedCosts = readJson(localKey("monthMateFixedCosts"), []);
    const budgets = readJson(localKey("monthMateMonthlyBudgets"), {});
    const categoryBudgets = readJson(localKey("monthMateCategoryBudgets"), {});
    const budgetKeys = new Set([...Object.keys(budgets), ...Object.keys(categoryBudgets)]);
    return [
      ["nsp_household_shopping_items", shopping.map((item) => ({ id:cloudId("shopping", item.id),user_id:userId,title:item.title,amount:item.amount||null,category:item.category,store_name:item.storeName||null,store_label:item.storeLabel||null,source_discount_id:item.sourceDiscountId ? cloudId("discount", item.sourceDiscountId) : null,checked:Boolean(item.checked) }))],
      ["nsp_household_recurring_items", recurring.map((item) => ({ id:cloudId("recurring", item.id),user_id:userId,title:item.title,frequency_days:item.frequencyDays,estimated_amount:item.estimatedAmount||null,last_purchased_date:item.lastPurchasedDate,active:item.active!==false }))],
      ["nsp_household_records", [...expenses.map((item) => ({ id:cloudId("record", item.id),user_id:userId,record_type:"expense",record_date:item.date,category:item.category,title:item.title,amount:item.amount })), ...incomes.map((item) => ({ id:cloudId("record", item.id),user_id:userId,record_type:"income",record_date:item.date,category:item.category,title:item.title,amount:item.amount }))]],
      ["nsp_household_fixed_costs", fixedCosts.map((item) => ({ id:cloudId("fixed", item.id),user_id:userId,title:item.title,amount:item.amount,category:item.category,active:item.active!==false }))],
      ["nsp_household_budgets?on_conflict=user_id,month_key", [...budgetKeys].map((key) => ({ user_id:userId,month_key:key,monthly_budget:Number(budgets[key])||0,category_budgets:categoryBudgets[key]||{} }))],
      ["nsp_user_discounts", discountRows(userId)],
      ["nsp_user_locations", localLocations().map((item) => ({ id:cloudId("location", item.id),user_id:userId,label:item.name,lat:Number(item.lat),lon:Number(item.lon) }))]
    ];
  }
  async function uploadLocalData(onProgress) {
    const activeSession = session();
    if (!activeSession) throw new Error("ログインしてから実行してください。");
    let uploaded = 0;
    for (const [path, rows] of uploadGroups(activeSession.user.id)) {
      if (!rows.length) continue;
      onProgress?.(`${uploaded}件保存済み / ${rows.length}件を処理中`);
      await request(path, { method:"POST",headers:{ Prefer:"resolution=merge-duplicates,return=minimal" },body:JSON.stringify(rows) });
      uploaded += rows.length;
    }
    localStorage.setItem(LAST_SYNC_KEY, new Date().toISOString());
    localStorage.setItem(LAST_SYNC_FINGERPRINT_KEY, dataFingerprint());
    return uploaded;
  }

  function installStyles() {
    const style = document.createElement("style");
    style.textContent = `
      .native-local-mode .auth-status,.native-local-mode .auth-form,.native-local-mode .auth-session,
      .native-local-mode .nav-auth-form,.native-local-mode #shoppingLogoutBtn,.native-local-mode #householdLogoutBtn,
      .native-local-mode #authPanel .auth-copy,.native-local-mode #authPanel .auth-form,.native-local-mode #authPanel .auth-session { display:none!important; }
      .android-settings-button { min-height:44px;border:1px solid var(--line,#b8ccd5);border-radius:8px;padding:9px 12px;color:var(--ink,#17374a);background:var(--surface,#fff);font:800 14px/1.2 inherit; }
      #experienceNav .android-settings-button,#authPanel .android-settings-button { width:100%;margin-top:8px; }
      .android-settings-dialog[hidden],.android-onboarding[hidden] { display:none; }
      .android-settings-dialog,.android-onboarding { position:fixed;inset:0;z-index:10000;display:grid;place-items:end center;padding:16px 16px calc(env(safe-area-inset-bottom) + 16px);background:rgba(7,20,29,.62);box-sizing:border-box; }
      .android-settings-sheet { width:min(560px,100%);max-height:min(720px,calc(100dvh - 32px - env(safe-area-inset-bottom)));overflow:auto;border:1px solid #b8ccd5;border-radius:8px;padding:18px;color:#172b3a;background:#f8fbfc;box-shadow:0 16px 40px rgba(0,0,0,.3);font:15px/1.55 "Segoe UI","Yu Gothic UI",sans-serif;box-sizing:border-box; }
      .android-settings-sheet h2,.android-settings-sheet p { margin:0; }.android-settings-sheet p { margin-top:8px;color:#526b7d; }
      .android-storage-status-grid { display:grid;gap:8px;margin-top:14px; }.android-storage-status-grid div { display:flex;justify-content:space-between;gap:16px;border-bottom:1px solid #d9e3e8;padding:8px 0; }.android-storage-status-grid strong { text-align:right; }
      .android-setting-field { display:grid;gap:5px;margin-top:14px;font-weight:700; }.android-setting-field input,.android-setting-field select { width:100%;min-height:44px;border:1px solid #b8ccd5;border-radius:8px;padding:8px;background:#fff;font:inherit;box-sizing:border-box; }
      .android-settings-actions { display:grid;gap:8px;margin-top:16px; }.android-settings-actions button { min-height:44px;border:1px solid #237f79;border-radius:8px;padding:9px 12px;font:800 14px/1.2 inherit; }.android-primary { color:#073936;background:#9ce5dc; }.android-secondary { color:#17374a;background:#fff; }.android-cloud-action { color:#fff;background:#286da8;border-color:#286da8!important; }
      .android-settings-message { min-height:1.5em;color:#17645f!important;font-weight:700; }.android-settings-note { font-size:.9rem; }
      @media (min-width:700px) { .android-settings-dialog,.android-onboarding { place-items:center; } }
    `;
    document.head.appendChild(style);
  }
  function formatSyncDate(value) {
    if (!value) return "まだ同期していません";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "まだ同期していません" : new Intl.DateTimeFormat("ja-JP", { dateStyle:"medium",timeStyle:"short" }).format(date);
  }
  function createSettings() {
    const existing = document.querySelector("#androidHomeSettings");
    const button = existing || document.createElement("button");
    button.id = "androidSettingsButton";
    button.classList.add("android-settings-button");
    button.type = "button";
    button.textContent = existing ? "設定" : "データ保存・同期";
    if (!existing) (document.querySelector("#experienceNav,#authPanel") || document.body).appendChild(button);

    const dialog = document.createElement("div");
    dialog.className = "android-settings-dialog";
    dialog.hidden = true;
    dialog.innerHTML = `<section class="android-settings-sheet" role="dialog" aria-modal="true" aria-labelledby="androidSettingsTitle">
      <h2 id="androidSettingsTitle">データ保存・同期</h2>
      <div class="android-storage-status-grid">
        <div><span>保存状態</span><strong id="androidStorageState"></strong></div>
        <div><span>最終同期</span><strong id="androidLastSync"></strong></div>
        <div><span>未同期データ</span><strong id="androidUnsynced"></strong></div>
      </div>
      <label class="android-setting-field">テーマ<select id="androidTheme"><option value="white-blue">白青</option><option value="warm">暖色</option><option value="cool">寒色</option></select></label>
      <p class="android-settings-note">クラウドへの保存は自動では行いません。必要なときに実行してください。</p>
      <div class="android-settings-actions">
        <button id="androidSwitchMode" class="android-primary" type="button"></button>
        <button id="androidUploadLocal" class="android-cloud-action" type="button">この端末のデータをクラウドに保存</button>
        <button id="androidCloseSettings" class="android-secondary" type="button">閉じる</button>
      </div><p id="androidSettingsMessage" class="android-settings-message" aria-live="polite"></p>
    </section>`;
    document.body.appendChild(dialog);
    const state = dialog.querySelector("#androidStorageState");
    const lastSync = dialog.querySelector("#androidLastSync");
    const unsynced = dialog.querySelector("#androidUnsynced");
    const theme = dialog.querySelector("#androidTheme");
    const switchButton = dialog.querySelector("#androidSwitchMode");
    const uploadButton = dialog.querySelector("#androidUploadLocal");
    const closeButton = dialog.querySelector("#androidCloseSettings");
    const message = dialog.querySelector("#androidSettingsMessage");
    const refresh = () => {
      state.textContent = isLocal() ? "この端末に保存中" : "クラウドに保存中";
      lastSync.textContent = formatSyncDate(localStorage.getItem(LAST_SYNC_KEY));
      unsynced.textContent = dataFingerprint() === localStorage.getItem(LAST_SYNC_FINGERPRINT_KEY) ? "なし" : "あり";
      theme.value = localStorage.getItem(THEME_KEY) || "white-blue";
      switchButton.textContent = isLocal() ? "クラウドに保存へ切り替え" : "この端末に保存へ切り替え";
      uploadButton.hidden = isLocal() || !session() || countLocalItems() === 0;
      message.textContent = isCloud() && !session() ? "各ページのログイン欄からログインしてください。" : "";
    };
    const close = () => { dialog.hidden = true; button.focus(); };
    button.addEventListener("click", () => { refresh(); dialog.hidden = false; closeButton.focus(); });
    closeButton.addEventListener("click", close);
    dialog.addEventListener("click", (event) => { if (event.target === dialog) close(); });
    theme.addEventListener("change", () => {
      localStorage.setItem(THEME_KEY, theme.value);
      document.documentElement.dataset.theme = theme.value;
      document.querySelectorAll("[data-theme-select]").forEach((select) => { select.value = theme.value; });
    });
    switchButton.addEventListener("click", () => {
      const next = isLocal() ? "cloud" : "local";
      const prompt = next === "cloud"
        ? "クラウドに保存へ切り替えます。この端末のデータは自動送信されません。"
        : "この端末に保存へ切り替えます。クラウド上のデータは削除されません。";
      if (confirm(prompt)) setMode(next);
    });
    uploadButton.addEventListener("click", async () => {
      if (!confirm("この端末のデータをクラウドに保存しますか？同じデータは重複登録されません。")) return;
      uploadButton.disabled = true;
      try {
        message.textContent = "保存しています。";
        const count = await uploadLocalData((text) => { message.textContent = text; });
        message.textContent = `${count}件をクラウドに保存しました。`;
        refresh();
      } catch (error) { message.textContent = error.message || "保存できませんでした。通信状態を確認してください。"; }
      finally { uploadButton.disabled = false; }
    });
    window.addEventListener("kaimono-clock-auth-change", refresh);
  }
  function currentMonthKey() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  }
  function hasExistingBudget() {
    const budgets = readJson(localKey("monthMateMonthlyBudgets"), {});
    return Object.values(budgets).some((value) => Number(value) > 0)
      || Number(localStorage.getItem(localKey("monthMateBudget"))) > 0;
  }
  function createBudgetOnboarding() {
    if (localStorage.getItem(ONBOARDING_KEY)) return;
    if (hasExistingBudget()) { localStorage.setItem(ONBOARDING_KEY, "existing"); return; }
    const dialog = document.createElement("div");
    dialog.className = "android-onboarding";
    dialog.innerHTML = `<section class="android-settings-sheet" role="dialog" aria-modal="true" aria-labelledby="androidBudgetTitle">
      <h2 id="androidBudgetTitle">月予算を設定</h2><p>生活費の残りと、今日使える目安の計算に使用します。</p>
      <label class="android-setting-field">月予算<input id="androidInitialBudget" type="number" inputmode="numeric" min="0" step="1000" placeholder="例: 50000"></label>
      <div class="android-settings-actions"><button id="androidSaveBudget" class="android-primary" type="button">設定する</button><button id="androidSkipBudget" class="android-secondary" type="button">あとで設定する</button></div>
      <p id="androidBudgetMessage" class="android-settings-message" aria-live="polite"></p>
    </section>`;
    document.body.appendChild(dialog);
    const input = dialog.querySelector("#androidInitialBudget");
    const message = dialog.querySelector("#androidBudgetMessage");
    dialog.querySelector("#androidSaveBudget").addEventListener("click", () => {
      const amount = Math.floor(Number(input.value));
      if (!Number.isFinite(amount) || amount <= 0) { message.textContent = "1円以上の月予算を入力してください。"; input.focus(); return; }
      const budgets = readJson(localKey("monthMateMonthlyBudgets"), {});
      budgets[currentMonthKey()] = amount;
      localStorage.setItem(localKey("monthMateMonthlyBudgets"), JSON.stringify(budgets));
      localStorage.setItem(localKey("monthMateBudget"), String(amount));
      localStorage.setItem(ONBOARDING_KEY, "configured");
      location.reload();
    });
    dialog.querySelector("#androidSkipBudget").addEventListener("click", () => {
      localStorage.setItem(ONBOARDING_KEY, "skipped");
      dialog.remove();
    });
  }

  window.KaimonoAndroidStorage = Object.freeze({ localUserId:LOCAL_USER_ID,mode,isLocal,isCloud,setMode,countLocalItems,uploadLocalData,dataFingerprint });
  document.addEventListener("DOMContentLoaded", () => {
    document.documentElement.classList.toggle("native-local-mode", isLocal());
    document.documentElement.classList.toggle("native-cloud-mode", isCloud());
    installStyles();
    createSettings();
    createBudgetOnboarding();
  });
})();

const assert = require("node:assert/strict");

const endpoint = process.env.CDP_ENDPOINT || "http://127.0.0.1:9222";
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  const targets = await fetch(`${endpoint}/json`).then((response) => response.json());
  const target = targets.find((item) => item.type === "page");
  assert.ok(target?.webSocketDebuggerUrl, "Android WebView target was not found");
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  const pending = new Map();
  let nextId = 0;
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (!message.id || !pending.has(message.id)) return;
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(message.error.message));
    else resolve(message.result);
  });
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || "Evaluation failed");
    return result.result.value;
  };
  const waitFor = async (expression, timeout = 8000) => {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      if (await evaluate(`Boolean(${expression})`)) return;
      await delay(150);
    }
    const diagnostics = await evaluate(`JSON.stringify({ ready:document.readyState, url:location.href, ids:[...document.querySelectorAll('[id]')].slice(0,12).map((node) => node.id) })`).catch(() => "unavailable");
    throw new Error(`Timed out waiting for ${expression}; ${diagnostics}`);
  };
  const navigate = async (href, selector) => {
    await evaluate(`location.href = ${JSON.stringify(href)}`);
    await waitFor(`document.readyState === "complete" && document.querySelector(${JSON.stringify(selector)})`);
    await delay(300);
  };

  await send("Runtime.enable");
  await waitFor("document.querySelector('#androidSkipBudget')");
  const firstRun = await evaluate(`({
    onboarding: Boolean(document.querySelector('#androidSkipBudget')),
    login: Boolean(document.querySelector('#authForm')),
    managementLinks: [...document.querySelectorAll('a')].some((a) => /debug\\.html|store\\.html/.test(a.href)),
    homeCopy: document.body.textContent.includes('買い物の予定、割引、生活費をまとめて管理'),
    theme: document.documentElement.dataset.theme
  })`);
  assert.deepEqual(firstRun, { onboarding: true, login: false, managementLinks: false, homeCopy: true, theme: "white-blue" });
  await evaluate(`document.querySelector('#androidSkipBudget').click()`);
  await waitFor("!document.querySelector('#androidSkipBudget')");

  await navigate("https://localhost/shopping.html", "#shoppingForm");
  const shoppingInitial = await evaluate(`({
    mode: window.KaimonoAndroidStorage.mode(),
    budget: document.querySelector('#dailyBudgetEstimate').textContent.trim(),
    recurringTag: document.querySelector('.recurring-panel').tagName,
    recurringOpen: document.querySelector('.recurring-panel').open,
    authVisible: document.querySelector('#shoppingAuthForm') && getComputedStyle(document.querySelector('#shoppingAuthForm')).display !== 'none',
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
  })`);
  assert.equal(shoppingInitial.mode, "local");
  assert.equal(shoppingInitial.budget, "予算を設定");
  assert.equal(shoppingInitial.recurringTag, "DETAILS");
  assert.equal(shoppingInitial.recurringOpen, false);
  assert.equal(shoppingInitial.authVisible, false);
  assert.ok(shoppingInitial.overflow <= 0, `shopping overflow: ${shoppingInitial.overflow}`);
  await evaluate(`(() => {
    document.querySelector('#shoppingTitle').value = '動作確認ノート';
    document.querySelector('#shoppingAmount').value = '321';
    document.querySelector('#shoppingForm').dispatchEvent(new Event('submit', { bubbles:true, cancelable:true }));
  })()`);
  await waitFor("document.body.textContent.includes('動作確認ノート')");
  const shoppingSaved = await evaluate(`({
    planned: document.querySelector('#plannedShoppingTotal').textContent.trim(),
    saved: JSON.parse(localStorage.getItem('monthMateShoppingItems:guest') || '[]').some((item) => item.title === '動作確認ノート')
  })`);
  assert.equal(shoppingSaved.planned, "￥321");
  assert.equal(shoppingSaved.saved, true);
  await evaluate("location.reload()");
  await waitFor("document.readyState === 'complete' && document.body.textContent.includes('動作確認ノート')");
  assert.equal(await evaluate("document.body.textContent.includes('動作確認ノート')"), true);
  await evaluate("document.querySelector('#menuToggle').click()");
  await waitFor("document.querySelector('#experienceNav').classList.contains('menu-open')");
  assert.equal(await evaluate("Boolean(document.querySelector('#androidSettingsButton'))"), true);
  await evaluate("document.querySelector('#androidSettingsButton').click()");
  const settings = await evaluate(`({
    open: !document.querySelector('.android-settings-dialog').hidden,
    state: document.querySelector('#androidStorageState').textContent,
    unsynced: document.querySelector('#androidUnsynced').textContent,
    floating: getComputedStyle(document.querySelector('#androidSettingsButton')).position === 'fixed',
    copy: document.querySelector('.android-settings-dialog').textContent
  })`);
  assert.equal(settings.open, true);
  assert.equal(settings.state, "この端末に保存中");
  assert.equal(settings.unsynced, "あり");
  assert.equal(settings.floating, false);
  assert.doesNotMatch(settings.copy, /DB|ローカルストレージ|データベース/);
  await evaluate("document.querySelector('#androidCloseSettings').click()");

  await navigate("https://localhost/app.html", "#itemForm");
  const discount = await evaluate(`({
    share: Boolean(document.querySelector('#acceptSharedDiscounts,#shareDiscount,[data-action="toggle-share"]')),
    advertising: Boolean(document.querySelector('#storeAdMount,.store-ad-surface')),
    loginVisible: getComputedStyle(document.querySelector('#authForm')).display !== 'none',
    registeredLocation: Boolean(document.querySelector('#savedLocationBtn')),
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
  })`);
  assert.equal(discount.share, false);
  assert.equal(discount.advertising, false);
  assert.equal(discount.loginVisible, false);
  assert.equal(discount.registeredLocation, true);
  assert.ok(discount.overflow <= 0, `discount overflow: ${discount.overflow}`);
  await evaluate("document.querySelector('#savedLocationBtn').click()");
  await delay(300);

  await navigate("https://localhost/household.html", "#calendarView");
  const household = await evaluate(`({
    budget: document.querySelector('#budgetValue').textContent.trim(),
    daily: document.querySelector('#dailyBudget').textContent.trim(),
    menuPosition: getComputedStyle(document.querySelector('#menuToggle')).position,
    receiptTab: Boolean(document.querySelector('[data-view="receiptView"]')),
    cameraCapture: document.querySelector('#receiptCamera').getAttribute('capture'),
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
  })`);
  assert.equal(household.budget, "予算を設定");
  assert.equal(household.daily, "予算未設定");
  assert.equal(household.menuPosition, "fixed");
  assert.equal(household.receiptTab, true);
  assert.equal(household.cameraCapture, "environment");
  assert.ok(household.overflow <= 0, `household overflow: ${household.overflow}`);

  const persistedBeforeLifecycle = await evaluate("localStorage.getItem('monthMateShoppingItems:guest')");
  console.log(JSON.stringify({ firstRun, shoppingInitial, shoppingSaved, settings: { ...settings, copy: undefined }, discount, household, persistedBeforeLifecycle }, null, 2));
  socket.close();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

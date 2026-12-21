(() => {
  // fusion/shared/constants.ts
  var DOWNLOAD_ROOT = "1688-products";
  var PINDUODUO_DOWNLOAD_ROOT = "pinduoduo-products";
  var AMAZON_UK_DOWNLOAD_ROOT = "amazon-uk";
  var SUPPORTED_PAGE_PATTERN = /^https:\/\/(?:detail\.1688\.com\/offer\/[^/]+\.html|mobile\.yangkeduo\.com\/goods\.html(?:[?#]|$)|www\.amazon\.co\.uk\/(?:[^?#/]+\/)?(?:dp|gp\/product)\/[A-Z0-9]{10}(?:[/?#]|$))/i;
  var AMAZON_UK_SEARCH_PAGE_PATTERN = /^https:\/\/www\.amazon\.co\.uk\/(?:s|gp\/search)(?:[/?#]|$)/i;
  function isSupportedProductPageUrl(url) {
    return SUPPORTED_PAGE_PATTERN.test(url) || AMAZON_UK_SEARCH_PAGE_PATTERN.test(url);
  }
  function downloadRootForPlatform(platform) {
    if (platform === "pinduoduo") return PINDUODUO_DOWNLOAD_ROOT;
    if (platform === "amazon_uk") return AMAZON_UK_DOWNLOAD_ROOT;
    return DOWNLOAD_ROOT;
  }

  // fusion/shared/normalize.ts
  var RESIZE_PARAM_NAMES = /* @__PURE__ */ new Set([
    "x-oss-process",
    "x-oss-process=image",
    "width",
    "height",
    "w",
    "h",
    "size"
  ]);
  function canonicalizeUrl(raw, baseUrl = typeof location !== "undefined" ? location.href : "https://detail.1688.com/") {
    if (!raw || raw.startsWith("data:") || raw.startsWith("blob:")) return "";
    try {
      const url = new URL(raw.replace(/^\/\//, "https://"), baseUrl);
      url.hash = "";
      for (const key of [...url.searchParams.keys()]) {
        if (RESIZE_PARAM_NAMES.has(key.toLowerCase()) || /^spm|^scene|^from|^wh|^quality|^format/i.test(key)) {
          url.searchParams.delete(key);
        }
      }
      return url.toString();
    } catch {
      return "";
    }
  }

  // fusion/shared/filename.ts
  function sanitizeFilename(value, fallback = "untitled") {
    const normalized = value.replace(/[<>:"/\\|?*\x00-\x1F]/g, " ").replace(/[. ]+$/g, "").replace(/\s+/g, " ").trim().slice(0, 100);
    return normalized || fallback;
  }
  function productFolder(snapshot) {
    const productName = `${sanitizeFilename(snapshot.offer_id, "unknown-offer")}_${sanitizeFilename(snapshot.title_en || snapshot.title_cn, "product")}`;
    if (snapshot.platform === "amazon_uk") {
      const date = /^\d{4}-\d{2}-\d{2}/.exec(snapshot.captured_at)?.[0] ?? "undated";
      return `${downloadRootForPlatform(snapshot.platform)}/${date}/${productName}`;
    }
    return `${downloadRootForPlatform(snapshot.platform)}/${productName}`;
  }

  // fusion/capture-store.ts
  var DB_NAME = "store-snapper-capture-jobs-v1";
  var STORE_NAME = "jobs";
  function openDatabase() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME, { keyPath: "asin" });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("无法打开采集任务数据库。"));
    });
  }
  async function listCaptureJobs() {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).getAll();
      request.onsuccess = () => resolve(request.result.sort((a, b) => b.updated_at.localeCompare(a.updated_at)));
      request.onerror = () => reject(request.error ?? new Error("无法读取采集任务。"));
    });
  }
  async function getCaptureJob(asin) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(asin);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("无法读取采集任务。"));
    });
  }
  async function saveCaptureJob(job) {
    const db = await openDatabase();
    await new Promise((resolve, reject) => {
      const request = db.transaction(STORE_NAME, "readwrite").objectStore(STORE_NAME).put(job);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error ?? new Error("无法保存采集任务。"));
    });
  }
  async function clearCaptureJobs() {
    const db = await openDatabase();
    await new Promise((resolve, reject) => {
      const request = db.transaction(STORE_NAME, "readwrite").objectStore(STORE_NAME).clear();
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error ?? new Error("无法清空采集任务。"));
    });
  }

  // fusion/background.ts
  var activeDownloadIds = /* @__PURE__ */ new Map();
  var readyTabByWindow = /* @__PURE__ */ new Map();
  var captureQueueRunning = false;
  chrome.runtime.onInstalled.addListener(() => {
    if (chrome.sidePanel?.setPanelBehavior) {
      void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => chrome.action.setPopup({ popup: "popup.html" }));
    } else void chrome.action.setPopup({ popup: "popup.html" });
  });
  var recovery = Promise.resolve().then(recoverCaptureJobs);
  chrome.tabs.onActivated.addListener(({ tabId, windowId }) => {
    void rememberActiveTab(tabId, windowId);
  });
  chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (changeInfo.status === "complete" && tab.active) {
      void rememberActiveTab(tabId, tab.windowId);
    }
  });
  chrome.tabs.onRemoved.addListener((tabId) => {
    for (const [windowId, readyTabId] of readyTabByWindow) {
      if (readyTabId === tabId) readyTabByWindow.delete(windowId);
    }
    void handleCaptureTabRemoved(tabId);
  });
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    const offer = sender.frameId === 0 && /^https:\/\/detail\.1688\.com\/offer\/\d+\.html(?:[?#]|$)/.test(sender.url || "");
    const fromPanel = sender.url === chrome.runtime.getURL("panel.html");
    if (offer && message?.type === "OPEN_OFFER_PANEL" && sender.tab?.windowId !== void 0) {
      if (!chrome.sidePanel?.open) {
        sendResponse({ ok: false });
        return;
      }
      chrome.sidePanel.open({ windowId: sender.tab.windowId }).then(() => sendResponse({ ok: true }), () => sendResponse({ ok: false }));
      return true;
    }
    if (message?.type === "CANCEL_CAPTURE") {
      void cancelCapture(message.asin).then(sendResponse);
      return true;
    }
    if (message?.type === "CONTENT_READY" && sender.tab?.id !== void 0 && sender.tab.windowId !== void 0) {
      readyTabByWindow.set(sender.tab.windowId, sender.tab.id);
      sendResponse({ ok: true });
      return true;
    }
    if (message?.type === "GET_SNAPSHOT") {
      void getSnapshot(message.tabId ?? sender.tab?.id, !!message.force).then(sendResponse);
      return true;
    }
    if (message?.type === "GET_PAGE_MODE") {
      void getPageMode(sender.tab?.id).then(sendResponse);
      return true;
    }
    if (message?.type === "GET_AMAZON_CAPTURE_JOBS") {
      void listCaptureJobs().then((jobs) => sendResponse({ ok: true, jobs }));
      return true;
    }
    if (message?.type === "GET_AMAZON_CAPTURE_JOB") {
      void getCaptureJob(String(message.asin)).then((job) => sendResponse({ ok: true, job }));
      return true;
    }
    if (message?.type === "START_AMAZON_CAPTURE") {
      void startAmazonCapture(message.product, sender.tab?.id).then(sendResponse);
      return true;
    }
    if (message?.type === "RETRY_AMAZON_CAPTURE") {
      void retryAmazonCapture(String(message.asin)).then(sendResponse);
      return true;
    }
    if (message?.type === "CLEAR_AMAZON_CAPTURE_JOBS") {
      void clearAmazonCaptureJobs().then(sendResponse);
      return true;
    }
    if (message?.type === "UPDATE_AMAZON_CAPTURE_SELECTION") {
      void updateCaptureSelection(String(message.asin), Array.isArray(message.selected_asset_ids) ? message.selected_asset_ids.map(String) : []).then(sendResponse);
      return true;
    }
    if (message?.type === "UPDATE_AMAZON_CAPTURE_SAVE") {
      void updateCaptureSave(String(message.asin), String(message.state), typeof message.path === "string" ? message.path : void 0).then(sendResponse);
      return true;
    }
    if (message?.type === "STOP_TRANSFER" && (fromPanel || offer)) {
      transfers.get(message.task)?.abort();
      sendResponse({ ok: true });
      return;
    }
    if (message?.type === "DOWNLOAD_SELECTION") {
      if (!fromPanel && !offer) return;
      if (offer) {
        const s = message.snapshot;
        if (s?.platform !== "1688" || !/^\d+$/.test(s.offer_id) || new URL(sender.url).pathname !== "/offer/" + s.offer_id + ".html") {
          sendResponse({ ok: false, error: "商品已切换，请刷新" });
          return;
        }
      }
      if (message.quick && (message.snapshot?.platform !== "1688" || !/^\d+$/.test(message.snapshot.offer_id))) {
        sendResponse({ ok: false, error: "商品编号无效" });
        return;
      }
      const mode = message.download_mode === "images" ? "images" : "zip";
      const key = String(message.task);
      const stop = new AbortController();
      transfers.set(key, stop);
      if (offer && sender.tab?.id !== void 0) transferTabs.set(key, sender.tab.id);
      void downloadSelection(message.snapshot, message.selected_asset_ids, mode, key, message.quick, stop.signal).then(sendResponse, (e) => sendResponse({ ok: false, error: String(e) })).finally(() => {
        transfers.delete(key);
        transferTabs.delete(key);
      });
      return true;
    }
    return void 0;
  });
  async function getSnapshot(tabId, force = false) {
    const targetTabId = tabId ?? await resolveTargetTabId();
    if (targetTabId === void 0) return { ok: false, error: "No active supported product tab found." };
    try {
      return await requestSnapshotFromTab(targetTabId, force);
    } catch {
      return { ok: false, error: "Collector is not loaded. Refresh the supported product page and try again." };
    }
  }
  async function requestSnapshotFromTab(tabId, force = false) {
    try {
      return await chrome.tabs.sendMessage(tabId, { type: "REQUEST_SNAPSHOT", force });
    } catch {
      try {
        const tab = await chrome.tabs.get(tabId);
        const file = tab.url?.startsWith("https://detail.1688.com/offer/") ? "offer.js" : "collector.js";
        await chrome.scripting.executeScript({ target: { tabId }, files: [file] });
        return await chrome.tabs.sendMessage(tabId, { type: "REQUEST_SNAPSHOT", force });
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        return { ok: false, error: `Collector injection failed: ${reason}` };
      }
    }
  }
  async function requestContentMessage(tabId, message) {
    try {
      return await chrome.tabs.sendMessage(tabId, message);
    } catch {
      await chrome.scripting.executeScript({ target: { tabId }, files: ["collector.js"] });
      return await chrome.tabs.sendMessage(tabId, message);
    }
  }
  function captureNow() {
    return (/* @__PURE__ */ new Date()).toISOString();
  }
  async function broadcastCaptureJobs() {
    const jobs = await listCaptureJobs();
    void chrome.runtime.sendMessage({ type: "AMAZON_CAPTURE_JOBS_UPDATED", jobs }).catch(() => void 0);
    return jobs;
  }
  async function startAmazonCapture(rawProduct, sourceTabId) {
    await recovery;
    const product = rawProduct;
    const asin = String(product?.asin ?? "").toUpperCase();
    if (!/^[A-Z0-9]{10}$/.test(asin)) return { ok: false, error: "商品 ASIN 无效。" };
    if (cancelled.has(asin)) return { ok: false, error: "上个任务正在取消" };
    const existing = await getCaptureJob(asin);
    const now = captureNow();
    if (existing && ["queued", "capturing"].includes(existing.capture_state)) return { ok: true, job: existing };
    const savedBefore = existing?.save_state === "saved" || existing?.save_state === "stale-saved";
    const job = {
      asin,
      title: String(product?.title ?? asin),
      image_url: String(product?.image_url ?? ""),
      source_url: `https://www.amazon.co.uk/dp/${asin}`,
      market_info: product?.market_info,
      capture_state: "queued",
      save_state: savedBefore ? "stale-saved" : "unsaved",
      snapshot: void 0,
      selected_asset_ids: [],
      warnings: [],
      saved_path: existing?.saved_path,
      created_at: existing?.created_at ?? now,
      updated_at: now
    };
    await saveCaptureJob(job);
    if (sourceTabId !== void 0 && chrome.sidePanel?.open) void chrome.sidePanel.open({ tabId: sourceTabId }).catch(() => void 0);
    await broadcastCaptureJobs();
    void processCaptureQueue();
    return { ok: true, job };
  }
  async function retryAmazonCapture(asin) {
    if (cancelled.has(asin)) return { ok: false, error: "上个任务正在取消" };
    const existing = await getCaptureJob(asin);
    if (!existing) return { ok: false, error: "找不到这条采集记录。" };
    return startAmazonCapture({ asin: existing.asin, title: existing.title, image_url: existing.image_url, source_url: existing.source_url, market_info: existing.market_info });
  }
  async function updateCaptureSelection(asin, selectedIds) {
    const job = await getCaptureJob(asin);
    if (!job) return { ok: false, error: "找不到这条采集记录。" };
    job.selected_asset_ids = [...new Set(selectedIds)];
    job.updated_at = captureNow();
    await saveCaptureJob(job);
    await broadcastCaptureJobs();
    return { ok: true, job };
  }
  async function updateCaptureSave(asin, rawState, path) {
    const job = await getCaptureJob(asin);
    if (!job) return { ok: false, error: "找不到这条采集记录。" };
    if (!["unsaved", "saving", "saved", "failed", "stale-saved"].includes(rawState)) return { ok: false, error: "保存状态无效。" };
    job.save_state = rawState;
    if (path) job.saved_path = path;
    job.updated_at = captureNow();
    await saveCaptureJob(job);
    await broadcastCaptureJobs();
    return { ok: true, job };
  }
  async function clearAmazonCaptureJobs() {
    const jobs = await listCaptureJobs();
    if (jobs.some((job) => job.capture_state === "queued" || job.capture_state === "capturing")) {
      return { ok: false, error: "仍有采集任务进行中，完成后再清空。" };
    }
    await clearCaptureJobs();
    await broadcastCaptureJobs();
    return { ok: true };
  }
  async function recoverCaptureJobs() {
    const jobs = await listCaptureJobs().catch(() => []);
    for (const job of jobs) {
      if (job.capture_state !== "capturing") continue;
      job.capture_state = "queued";
      job.tab_id = void 0;
      job.updated_at = captureNow();
      await saveCaptureJob(job);
    }
    if (jobs.some((job) => job.capture_state === "queued" || job.capture_state === "capturing")) void processCaptureQueue();
  }
  async function processCaptureQueue() {
    if (captureQueueRunning) return;
    captureQueueRunning = true;
    try {
      while (true) {
        const job = (await listCaptureJobs()).find((item) => item.capture_state === "queued");
        if (!job) break;
        await captureOneJob(job);
      }
    } finally {
      captureQueueRunning = false;
    }
  }
  var cancelled = /* @__PURE__ */ new Set();
  async function cancelCapture(asin) {
    const job = await getCaptureJob(asin);
    if (!job || !["capturing", "queued"].includes(job.capture_state)) return { ok: false };
    if (job.capture_state === "capturing") {
      cancelled.add(asin);
      if (job.tab_id !== void 0) await chrome.tabs.remove(job.tab_id).catch(() => void 0);
      return { ok: true };
    }
    job.capture_state = "failed";
    job.error = "已取消";
    await saveCaptureJob(job);
    await broadcastCaptureJobs();
    return { ok: true };
  }
  async function captureOneJob(job) {
    const started = captureNow();
    job.capture_state = "capturing";
    job.capture_started_at = started;
    job.updated_at = started;
    await saveCaptureJob(job);
    await broadcastCaptureJobs();
    let tabId;
    try {
      if (cancelled.has(job.asin)) throw new Error("已取消");
      const tab = await chrome.tabs.create({ url: job.source_url, active: false });
      tabId = tab.id;
      if (tabId === void 0) throw new Error("无法创建后台采集页。");
      job.tab_id = tabId;
      job.updated_at = captureNow();
      await saveCaptureJob(job);
      await waitForTabComplete(tabId, 3e4);
      await sleep(1200);
      if (cancelled.has(job.asin)) throw new Error("已取消");
      let response = await requestSnapshotFromTab(tabId);
      if (!isUsableAmazonSnapshot(response, job.asin)) {
        await sleep(1500);
        response = await requestSnapshotFromTab(tabId);
      }
      if (!isUsableAmazonSnapshot(response, job.asin)) {
        throw new Error(snapshotFailureReason(response));
      }
      const snapshot = response.snapshot;
      if (!snapshot.market_info && job.market_info) snapshot.market_info = job.market_info;
      job.market_info = snapshot.market_info ?? job.market_info;
      if (cancelled.has(job.asin)) throw new Error("已取消");
      job.snapshot = snapshot;
      job.title = snapshot.title_en || job.title;
      job.warnings = snapshot.warnings;
      job.selected_asset_ids = Object.values(snapshot.assets).flat().map((asset) => asset.asset_id);
      job.capture_state = "ready";
      job.error = void 0;
      job.capture_finished_at = captureNow();
      job.updated_at = captureNow();
      await saveCaptureJob(job);
      await broadcastCaptureJobs();
    } catch (error) {
      job.capture_state = "failed";
      job.error = cancelled.has(job.asin) ? "已取消" : error instanceof Error ? error.message : "后台采集失败。";
      job.capture_finished_at = captureNow();
      job.updated_at = captureNow();
      job.tab_id = void 0;
      if (cancelled.has(job.asin)) job.error = "已取消";
      await saveCaptureJob(job);
      await broadcastCaptureJobs();
    } finally {
      cancelled.delete(job.asin);
      if (tabId !== void 0) await chrome.tabs.remove(tabId).catch(() => void 0);
    }
  }
  function isUsableAmazonSnapshot(response, asin) {
    const snapshot = response.ok ? response.snapshot : void 0;
    return Boolean(snapshot && snapshot.platform === "amazon_uk" && snapshot.offer_id === asin && snapshot.title_en && snapshot.assets.main.length > 0);
  }
  function snapshotFailureReason(response) {
    if (!response.ok) return response.error ?? "详情页采集失败。";
    const warnings = response.snapshot?.warnings ?? [];
    if (warnings.includes("amazon-main-gallery-not-found")) return "未识别到商品主图，可能页面尚未加载完整或触发了 Amazon 验证。";
    return "商品详情资料不完整，无法完成采集。";
  }
  function waitForTabComplete(tabId, timeoutMs) {
    return new Promise((resolve, reject) => {
      let finished = false;
      const timeout = setTimeout(() => finish(new Error("后台商品页加载超时。")), timeoutMs);
      const finish = (error) => {
        if (finished) return;
        finished = true;
        clearTimeout(timeout);
        chrome.tabs.onUpdated.removeListener(listener);
        if (error) reject(error);
        else resolve();
      };
      const listener = (changedTabId, changeInfo) => {
        if (changedTabId === tabId && changeInfo.status === "complete") finish();
      };
      chrome.tabs.onUpdated.addListener(listener);
      void chrome.tabs.get(tabId).then((tab) => {
        if (tab.status === "complete") finish();
      }).catch(() => finish(new Error("后台商品页已关闭。")));
    });
  }
  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
  async function handleCaptureTabRemoved(tabId) {
    const job = (await listCaptureJobs().catch(() => [])).find((item) => item.tab_id === tabId && item.capture_state === "capturing");
    if (!job) return;
    job.capture_state = "failed";
    job.tab_id = void 0;
    job.error = "后台商品页被关闭，采集未完成。";
    job.updated_at = captureNow();
    await saveCaptureJob(job);
    await broadcastCaptureJobs();
    void processCaptureQueue();
  }
  async function getPageMode(tabId) {
    const targetTabId = tabId ?? await resolveTargetTabId();
    if (targetTabId === void 0) return { ok: false, error: "No active supported page found." };
    try {
      return await requestContentMessage(targetTabId, { type: "REQUEST_PAGE_MODE" });
    } catch {
      return { ok: false, error: "Collector is not loaded. Refresh the current page and try again." };
    }
  }
  async function resolveTargetTabId() {
    const activeTabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    const activeTab = activeTabs.find((tab) => tab.id !== void 0);
    if (activeTab?.id !== void 0) {
      if (activeTab.windowId !== void 0) readyTabByWindow.set(activeTab.windowId, activeTab.id);
      return activeTab.id;
    }
    for (const rememberedTabId of [...readyTabByWindow.values()].reverse()) {
      try {
        const tab = await chrome.tabs.get(rememberedTabId);
        if (tab.id !== void 0) return tab.id;
      } catch {
      }
    }
    return void 0;
  }
  async function rememberActiveTab(tabId, windowId) {
    try {
      const tab = await chrome.tabs.get(tabId);
      if (tab.url && isSupportedProductPageUrl(tab.url)) {
        readyTabByWindow.set(windowId, tabId);
      }
    } catch {
    }
  }
  var transferTabs = /* @__PURE__ */ new Map();
  function reportProgress(task, progress) {
    const tabId = transferTabs.get(task);
    const update = { ...progress, task };
    const sent = tabId === void 0 ? chrome.runtime.sendMessage(update) : chrome.tabs.sendMessage(tabId, update);
    void sent.catch(() => void 0);
  }
  var transfers = /* @__PURE__ */ new Map();
  async function downloadSelection(snapshot, selectedIds, mode, task, quick, signal) {
    if (mode === "images") return downloadImages(snapshot, selectedIds, task, quick, signal);
    return downloadZip(snapshot, selectedIds, task, signal);
  }
  async function downloadZip(snapshot, selectedIds, task, signal) {
    const productPath = productFolder(snapshot);
    const rootName = productPath.split("/").at(-1) ?? `${snapshot.offer_id}_product`;
    const zipPath = `${productPath}.zip`;
    const allAssets = Object.values(snapshot.assets).flat();
    const selected = allAssets.filter((asset) => selectedIds.includes(asset.asset_id));
    if (selected.length === 0) return { ok: false, error: "Select at least one asset." };
    const tasks = selected.map((asset) => ({ asset, path: `${rootName}/${asset.filename}` }));
    const manifest = {
      platform: snapshot.platform,
      offer_id: snapshot.offer_id,
      source_url: snapshot.source_url,
      captured_at: snapshot.captured_at,
      download_started_at: (/* @__PURE__ */ new Date()).toISOString(),
      extractor_version: snapshot.extractor_version,
      statuses: tasks.map(({ asset, path }) => ({ asset_id: asset.asset_id, filename: path, status: "pending" }))
    };
    const archiveFiles = [
      { path: `${rootName}/source.json`, bytes: new TextEncoder().encode(JSON.stringify(snapshot, null, 2)) },
      { path: `${rootName}/source.txt`, bytes: new TextEncoder().encode(renderSourceText(snapshot)) }
    ];
    const notify = (progress) => {
      if (task) {
        reportProgress(task, progress);
      }
    };
    notify({ type: "DOWNLOAD_PROGRESS", completed: 0, total: tasks.length, status: "running", mode: "zip", folder: zipPath });
    let completed = 0;
    for (const [index, task2] of tasks.entries()) {
      signal.throwIfAborted();
      const status = manifest.statuses[index];
      try {
        const bytes = await fetchAssetBytes(task2.asset, signal);
        archiveFiles.push({ path: task2.path, bytes });
        status.status = "complete";
        await rememberAsset(snapshot.offer_id, task2.asset);
      } catch (error2) {
        status.status = "failed";
        status.error = error2 instanceof Error ? error2.message : "濞戞挸顑堝ù鍥ㄥ緞鏉堫偉袝";
      }
      completed += 1;
      notify({ type: "DOWNLOAD_PROGRESS", completed, total: tasks.length, current: task2.path, status: "running", mode: "zip", folder: zipPath });
    }
    manifest.download_finished_at = (/* @__PURE__ */ new Date()).toISOString();
    archiveFiles.push({ path: `${rootName}/manifest.json`, bytes: new TextEncoder().encode(JSON.stringify(manifest, null, 2)) });
    let archiveError;
    let clipboardWarning;
    try {
      signal.throwIfAborted();
      const archiveUrl = bytesToDataUrl(createZipArchive(archiveFiles), "application/zip");
      const downloadId = await chrome.downloads.download({ url: archiveUrl, filename: zipPath, conflictAction: "uniquify", saveAs: false });
      const downloadResult = await waitForDownload(downloadId, signal);
      if (!downloadResult.ok) archiveError = downloadResult.error ?? "ZIP download failed.";
      else {
        try {
          const [file] = await chrome.downloads.search({ id: downloadId });
          if (!file?.filename || !file.exists) throw Error();
          const reply = await chrome.runtime.sendNativeMessage("com.crawlhub.clipboard", { path: file.filename });
          if (!reply?.ok) throw Error();
        } catch {
          clipboardWarning = "ZIP 已保存，文件未复制，请安装本机剪贴板组件或在资源管理器复制";
        }
      }
    } catch (error2) {
      archiveError = error2 instanceof Error ? error2.message : "ZIP creation failed.";
    }
    const failed = manifest.statuses.filter((status) => status.status === "failed");
    const error = archiveError ?? (failed.length > 0 ? `${failed.length} asset(s) failed; the ZIP contains the remaining assets.` : void 0);
    const result = {
      type: "DOWNLOAD_PROGRESS",
      completed: tasks.length,
      total: tasks.length,
      status: archiveError || failed.length > 0 ? "failed" : "complete",
      mode: "zip",
      folder: zipPath,
      error
    };
    notify(result);
    return { ok: !archiveError && failed.length === 0, folder: zipPath, error, clipboardWarning };
  }
  async function downloadImages(snapshot, selectedIds, task, quick, signal) {
    const rootName = productFolder(snapshot).split("/").at(-1) ?? `${snapshot.offer_id}_product`;
    const selected = Object.values(snapshot.assets).flat().filter((asset) => selectedIds.includes(asset.asset_id) && asset.type !== "video");
    if (selected.length === 0) return { ok: false, error: "请至少选择一张图片。" };
    const folder = quick ? "" : `${rootName}/`;
    const now = /* @__PURE__ */ new Date();
    const stamp = new Date(+now - now.getTimezoneOffset() * 6e4).toISOString().replace(/\D/g, "").slice(0, 17);
    const notify = (progress) => {
      if (task) reportProgress(task, progress);
    };
    notify({ type: "DOWNLOAD_PROGRESS", completed: 0, total: selected.length, status: "running", mode: "images", folder });
    let completed = 0;
    const failures = [];
    for (const asset of selected) {
      const filename = asset.filename.split("/").at(-1) ?? asset.filename;
      signal.throwIfAborted();
      const path = quick ? `${snapshot.offer_id}_${stamp}_${filename.replace("main-", "轮播_").replace("detail-", "详情_")}` : folder + filename;
      try {
        const url = canonicalizeUrl(asset.resolved_url || asset.source_url);
        if (!url) throw new Error("图片链接无效。");
        const downloadId = await chrome.downloads.download({ url, filename: path, conflictAction: "uniquify", saveAs: false });
        const result = await waitForDownload(downloadId, signal);
        if (!result.ok) throw new Error(result.error ?? "下载被中断。");
        await rememberAsset(snapshot.offer_id, asset);
      } catch (error2) {
        failures.push(asset.asset_id);
      }
      completed += 1;
      notify({ type: "DOWNLOAD_PROGRESS", completed, total: selected.length, current: path, status: "running", mode: "images", folder });
    }
    const error = failures.length ? `${failures.length} 张图片下载失败，请重试。` : void 0;
    notify({ type: "DOWNLOAD_PROGRESS", completed, total: selected.length, status: error ? "failed" : "complete", mode: "images", folder, error });
    return Object.assign({ ok: !error, folder, error }, { failures });
  }
  async function fetchAssetBytes(asset, signal) {
    const normalized = canonicalizeUrl(asset.resolved_url || asset.source_url);
    if (!normalized) throw new Error("Invalid asset URL.");
    const video = asset.type === "video";
    const response = await fetch(normalized, { credentials: video ? "omit" : "include", signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (video && (bytes.length < 12 || String.fromCharCode(...bytes.subarray(4, 8)) !== "ftyp" && bytes.slice(0, 4).join(",") !== "26,69,223,163")) throw new Error("未取得有效的 MP4 或 WebM 视频");
    return bytes;
  }
  function createZipArchive(entries) {
    const encoder = new TextEncoder();
    const localParts = [];
    const centralParts = [];
    let offset = 0;
    for (const entry of entries) {
      const name = encoder.encode(entry.path);
      const crc = crc32(entry.bytes);
      const local = new Uint8Array(30 + name.length);
      const localView = new DataView(local.buffer);
      localView.setUint32(0, 67324752, true);
      localView.setUint16(4, 20, true);
      localView.setUint16(6, 2048, true);
      localView.setUint16(8, 0, true);
      localView.setUint32(14, crc, true);
      localView.setUint32(18, entry.bytes.length, true);
      localView.setUint32(22, entry.bytes.length, true);
      localView.setUint16(26, name.length, true);
      local.set(name, 30);
      localParts.push(local, entry.bytes);
      const central = new Uint8Array(46 + name.length);
      const centralView = new DataView(central.buffer);
      centralView.setUint32(0, 33639248, true);
      centralView.setUint16(4, 20, true);
      centralView.setUint16(6, 20, true);
      centralView.setUint16(8, 2048, true);
      centralView.setUint16(10, 0, true);
      centralView.setUint32(16, crc, true);
      centralView.setUint32(20, entry.bytes.length, true);
      centralView.setUint32(24, entry.bytes.length, true);
      centralView.setUint16(28, name.length, true);
      centralView.setUint32(42, offset, true);
      central.set(name, 46);
      centralParts.push(central);
      offset += local.length + entry.bytes.length;
    }
    const centralSize = centralParts.reduce((total, part) => total + part.length, 0);
    const end = new Uint8Array(22);
    const endView = new DataView(end.buffer);
    endView.setUint32(0, 101010256, true);
    endView.setUint16(8, entries.length, true);
    endView.setUint16(10, entries.length, true);
    endView.setUint32(12, centralSize, true);
    endView.setUint32(16, offset, true);
    const archive = new Uint8Array(offset + centralSize + end.length);
    let cursor = 0;
    for (const part of localParts) {
      archive.set(part, cursor);
      cursor += part.length;
    }
    for (const part of centralParts) {
      archive.set(part, cursor);
      cursor += part.length;
    }
    archive.set(end, cursor);
    return archive;
  }
  function crc32(bytes) {
    let crc = 4294967295;
    for (const byte of bytes) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit += 1) crc = crc >>> 1 ^ (crc & 1 ? 3988292384 : 0);
    }
    return (crc ^ 4294967295) >>> 0;
  }
  function bytesToDataUrl(bytes, mime) {
    let binary = "";
    const chunkSize = 32768;
    for (let index = 0; index < bytes.length; index += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(index, Math.min(index + chunkSize, bytes.length)));
    }
    return `data:${mime};base64,${btoa(binary)}`;
  }
  function waitForDownload(downloadId, signal) {
    return new Promise((resolve) => {
      const stop = () => void chrome.downloads.cancel(downloadId).catch(() => {
      });
      if (signal.aborted) stop();
      signal.addEventListener("abort", stop, { once: true });
      activeDownloadIds.set(downloadId, { resolve(value) {
        signal.removeEventListener("abort", stop);
        resolve(value);
      } });
      void chrome.downloads.search({ id: downloadId }).then((items) => {
        const item = items[0];
        if (!item) finishDownload(downloadId, { ok: false, error: "无法核对下载记录" });
        else if (item.state === "complete") finishDownload(downloadId, { ok: true });
        else if (item.state === "interrupted") finishDownload(downloadId, { ok: false, error: item.error ?? "Download interrupted." });
      });
    });
  }
  chrome.downloads.onChanged.addListener((delta) => {
    if (!delta.state?.current) return;
    if (delta.state.current === "complete") finishDownload(delta.id, { ok: true });
    if (delta.state.current === "interrupted") finishDownload(delta.id, { ok: false, error: delta.error?.current ?? "Download interrupted." });
  });
  function finishDownload(downloadId, result) {
    const task = activeDownloadIds.get(downloadId);
    if (!task) return;
    activeDownloadIds.delete(downloadId);
    task.resolve(result);
  }
  async function rememberAsset(offerId, asset) {
    const key = `downloaded:${offerId}`;
    const data = await chrome.storage.local.get(key);
    const values = new Set(data[key] ?? []);
    values.add(canonicalizeUrl(asset.resolved_url || asset.source_url));
    await chrome.storage.local.set({ [key]: [...values].slice(-5e3) });
  }
  function renderSourceText(snapshot) {
    if (snapshot.platform === "amazon_uk") {
      const bullets = (snapshot.about_this_item ?? []).map((item) => `- ${item}`).join("\n");
      const assetCounts2 = Object.entries(snapshot.assets).map(([type, items]) => `${type}: ${items.length}`).join(", ");
      const market = snapshot.market_info;
      return [
        `Title: ${snapshot.title_en || "Not identified"}`,
        `ASIN: ${snapshot.offer_id}`,
        `Source URL: ${snapshot.source_url}`,
        ...market?.current_price ? [`Current price: ${market.current_price}`] : [],
        ...market?.reference_price ? [`Reference price: ${market.reference_price}`] : [],
        ...market?.rating !== void 0 ? [`Rating: ${market.rating.toFixed(1)}`] : [],
        ...market?.review_count !== void 0 ? [`Review count: ${market.review_count}`] : [],
        ...market?.bought_past_month_display ? [`Buying heat: ${market.bought_past_month_display}`] : [],
        ...bullets ? ["", "About this item:", bullets] : [],
        "",
        `Assets: ${assetCounts2}`,
        snapshot.warnings.length > 0 ? `
Capture warnings:
${snapshot.warnings.join("\n")}` : ""
      ].join("\n");
    }
    if (snapshot.platform === "pinduoduo") {
      const assetCounts2 = Object.entries(snapshot.assets).map(([type, items]) => `${type}: ${items.length}`).join(", ");
      const skuText2 = snapshot.sku.map((entry) => `${entry.name}: ${entry.values.map((value) => `${value.value}${value.price ? ` ${value.price.display}` : ""}`).join(" / ")}`).join("\n");
      return [
        `商品标题: ${snapshot.title_cn}`,
        `商品 ID: ${snapshot.offer_id}`,
        `来源链接: ${snapshot.source_url}`,
        ...snapshot.commercial.delivery_time ? [`发货时效: ${snapshot.commercial.delivery_time.display}`] : [],
        ...skuText2 ? ["", "SKU:", skuText2] : [],
        "",
        `素材统计: ${assetCounts2}`,
        snapshot.warnings.length > 0 ? `
采集提示:
${snapshot.warnings.join("\n")}` : ""
      ].join("\n");
    }
    const attributeText = snapshot.attributes.map((entry) => `${entry.name}: ${entry.value}`).join("\n");
    const skuText = snapshot.sku.map((entry) => `${entry.name}: ${entry.values.map((value) => value.value).join(" / ")}`).join("\n");
    const assetCounts = Object.entries(snapshot.assets).map(([type, items]) => `${type}: ${items.length}`).join(", ");
    return [
      `商品标题: ${snapshot.title_cn}`,
      `商品 ID: ${snapshot.offer_id}`,
      `来源链接: ${snapshot.source_url}`,
      `类目: ${snapshot.category_cn}`,
      "",
      "选品信息:",
      `采购价: ${snapshot.commercial.price.display || "未识别"}`,
      ...snapshot.commercial.weight ? [`商品重量: ${snapshot.commercial.weight.display}`] : [],
      ...snapshot.commercial.sku_price && (snapshot.commercial.sku_price.min !== snapshot.commercial.price.min || snapshot.commercial.sku_price.max !== snapshot.commercial.price.max) ? [`SKU价格: ${snapshot.commercial.sku_price.display || "未识别"}`] : [],
      `起批量: ${snapshot.commercial.minimum_order.display || "未识别"}`,
      `发货地: ${snapshot.commercial.shipping_origin.display || "未识别"}`,
      `运费: ${snapshot.commercial.shipping.display || "未识别"}`,
      ...snapshot.commercial.sales.sold ? [`已售: ${snapshot.commercial.sales.sold.display}`] : [],
      ...snapshot.commercial.sales.network_sales ? [`全网销量: ${snapshot.commercial.sales.network_sales.display}`] : [],
      "",
      "产品属性:",
      attributeText || "未识别",
      "",
      "SKU:",
      skuText || "未识别",
      "",
      "商品描述:",
      snapshot.description_cn || "未识别",
      "",
      `素材统计: ${assetCounts}`,
      snapshot.warnings.length > 0 ? `
采集提示:
${snapshot.warnings.join("\n")}` : ""
    ].join("\n");
  }
})();

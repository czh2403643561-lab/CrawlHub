(() => {
  // fusion/panel/preview.js
  function bindSnapshot(button, getCard, current, dock) {
    let session, timer;
    function hide() {
      clearTimeout(timer);
      const last = session;
      session = null;
      last?.close?.();
      window.removeEventListener("blur", hide);
      window.removeEventListener("pagehide", hide);
    }
    async function show() {
      if (button.disabled || !button.isConnected) return;
      const token = session = {};
      window.addEventListener("blur", hide);
      window.addEventListener("pagehide", hide);
      const side = button.closest("aside");
      function local(text, blob) {
        if (session !== token) return;
        const box2 = document.createElement("div");
        const bottom = side.getBoundingClientRect().bottom - button.getBoundingClientRect().top + 6;
        box2.style.cssText = "position:absolute;z-index:3;left:6px;right:6px;bottom:" + bottom + "px;max-height:calc(100% - " + (bottom + 10) + "px);background:white;overflow:auto;border-radius:12px;box-shadow:0 3px 25px #14233c40;text-align:center;line-height:3";
        const img = new Image();
        if (blob) {
          img.src = URL.createObjectURL(blob);
          img.style.cssText = "display:block;width:100%;height:auto";
          box2.append(img);
        } else box2.textContent = text;
        side.append(box2);
        token.close = () => {
          box2.remove();
          if (blob) URL.revokeObjectURL(img.src);
        };
        token.scroll = (dy) => box2.scrollTop += dy;
      }
      try {
        const [{ blob }, target] = await Promise.all([getCard(), current()]);
        if (session !== token) return;
        if (dock) {
          const reserved = window.innerWidth - side.getBoundingClientRect().left;
          if (window.innerWidth - reserved < 360) return local("", blob);
          const view = globalThis.crawlHubPreview(reserved);
          token.close = view.close;
          token.scroll = view.scroll;
          await view.show(blob);
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          if (session !== token) return;
          const port = chrome.tabs.connect(target.id, {
            name: "hub-snapshot-preview",
            frameId: 0
          });
          token.close = () => port.disconnect();
          port.onDisconnect.addListener(() => {
            void chrome.runtime.lastError;
            local("", blob);
          });
          token.scroll = (dy) => port.postMessage({ dy });
          port.postMessage({ png: reader.result.split(",")[1] });
        };
        reader.onerror = () => local("", blob);
        reader.readAsDataURL(blob);
      } catch (e) {
        local(e.message || "预览失败");
      }
    }
    button.onmouseenter = () => {
      hide();
      timer = setTimeout(show, 160);
    };
    button.onmouseleave = hide;
    button.onclick = hide;
    button.onwheel = (e) => {
      if (!session?.scroll || e.ctrlKey) return;
      e.preventDefault();
      session.scroll(e.deltaY);
    };
    return hide;
  }

  // fusion/filter.ts
  function reviewReason({ width: w, height: h }) {
    if (!w || !h) return "尺寸未知";
    if (w > 3 * h) return "细横幅";
    if (h > 5 * w) return "超长图";
    return Math.min(w, h) < 280 ? "短边过小" : "";
  }

  // fusion/panel/card.js
  var ink = "#15283f";
  var blue = "#105bb7";
  var muted = "#50667c";
  var width = 1880;
  var url = (a) => a.resolved_url || a.source_url;
  var unique = (values) => [...new Set(values.filter(Boolean))];
  function loadPhoto(src, limit, timeout, detail) {
    return new Promise((resolve) => {
      const image = new Image();
      function finish() {
        clearTimeout(timer);
        image.onload = image.onerror = null;
        if (!image.complete || !image.naturalWidth || !image.naturalHeight)
          return resolve(null);
        const scale = Math.min(
          1,
          limit / (detail ? image.naturalWidth : Math.max(image.naturalWidth, image.naturalHeight)),
          8192 / image.naturalHeight
        );
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(image.naturalWidth * scale));
        c.height = Math.max(1, Math.round(image.naturalHeight * scale));
        const ctx = c.getContext("2d");
        if (!ctx) return resolve(null);
        ctx.imageSmoothingQuality = "high";
        try {
          ctx.drawImage(image, 0, 0, c.width, c.height);
        } catch {
          return resolve(null);
        }
        resolve(c);
      }
      const timer = setTimeout(finish, timeout);
      image.crossOrigin = "anonymous";
      image.referrerPolicy = "no-referrer";
      image.onload = image.onerror = finish;
      image.src = src;
    });
  }
  function layout(s, photos, tiles, rows, compact) {
    const { attributes = [], pack = [], variants } = s.planning || {};
    const c = document.createElement("canvas"), ctx = c.getContext("2d");
    const ops = [];
    function rect(x, y2, w, h, color) {
      ops.push(() => {
        ctx.fillStyle = color;
        ctx.fillRect(x, y2, w, h);
      });
    }
    function draw(value, x, y2, w, size = 32, color = ink, bold = false) {
      const font = (bold ? "bold " : "") + size + 'px "Microsoft YaHei",sans-serif';
      ctx.font = font;
      const lines = [""];
      for (const ch of String(value)) {
        if (ctx.measureText(lines.at(-1) + ch).width > w) lines.push("");
        lines[lines.length - 1] += ch;
      }
      const line = size + 9;
      ops.push(() => {
        ctx.fillStyle = color;
        ctx.font = font;
        lines.forEach((t, i) => ctx.fillText(t, x, y2 + size + line * i));
      });
      return y2 + lines.length * line;
    }
    function photo(u, x, y2, w, h) {
      const image = photos.get(u);
      if (!image) {
        draw("图未获取", x, y2 + 26, w, 24, muted);
        return;
      }
      const k = Math.min(w / image.width, h / image.height);
      ops.push(
        () => ctx.drawImage(
          image,
          x + (w - image.width * k) / 2,
          y2 + (h - image.height * k) / 2,
          image.width * k,
          image.height * k
        )
      );
    }
    const price = s.commercial?.price?.display || "未获取";
    rect(0, 0, width, 8, blue);
    draw(
      "1688    /    https://detail.1688.com/offer/" + s.offer_id + ".html",
      42,
      26,
      1060,
      30,
      muted
    );
    let y = Math.max(
      84,
      draw("页面价  " + price, 1120, 19, 715, 37, blue, true) + 10
    );
    y = draw(s.title_cn, 42, y, 1796, 43, ink, true) + 20;
    const imageH = !tiles.length ? 0 : compact ? 180 : 244;
    const pw = 1796 / Math.max(1, tiles.length);
    tiles.forEach((u, i) => photo(u, 42 + i * pw, y, pw - 8, imageH));
    y += imageH + 15;
    const relevant = attributes.filter(
      ([k]) => !/^(颜色|规格|尺码|是否进口|品牌|货号|是否跨境|主要下游|主要销售地区|有可授权|是否IP|是否属于礼品)/.test(
        k
      )
    );
    const key = /材质|面料|尺寸|长宽|重量|净重|容量|件数|套装|规格|成分|功能|类别|品名|型号|适用|填充|里料/;
    const important = relevant.filter(([k]) => key.test(k));
    const attrs = [
      ...important,
      ...relevant.filter(([k]) => !key.test(k)).slice(0, compact ? 0 : 8)
    ];
    if (!attrs.length) attrs.push(...attributes.slice(0, 4));
    y = draw("商品属性  /  节选", 42, y, 1796, 32, blue, true) + 6;
    y = draw(
      attrs.map((a) => a.join("  ")).join("    ·    ") || "未获取",
      42,
      y,
      1796,
      compact ? 28 : 31
    ) + 17;
    if (rows.length) {
      y = draw(
        "SKU   /   " + variants.names.join(" × ") + "     ·     " + rows.length + " 项",
        42,
        y,
        1796,
        34,
        blue,
        true
      ) + 10;
      const cols = rows.length > 4 ? 3 : 2, cw = 1800 / cols, ph = compact ? 104 : rows.length > 10 ? 128 : 144;
      for (let i = 0; i < rows.length; i += cols) {
        let bottom = y;
        const start = ops.length;
        rows.slice(i, i + cols).forEach((r, j) => {
          const left = 42 + j * cw;
          photo(r.image, left + 7, y + 6, ph, ph);
          const x = left + ph + 18, space = cw - ph - 36;
          const end = draw(
            r.name || "名称未获取",
            x,
            y + 6,
            space,
            compact ? 27 : 30,
            ink,
            true
          );
          bottom = Math.max(
            bottom,
            y + ph + 12,
            draw(
              (r.price ? "¥" + r.price : "价格未获取") + (r.regular ? "   price  ¥" + r.regular : "") + (r.zero ? "   可订量 0" : ""),
              x,
              end + 4,
              space,
              28,
              r.zero ? "#a04717" : blue,
              true
            ) + 9
          );
        });
        const top = y, hh = bottom - y;
        ops.splice(start, 0, () => {
          ctx.fillStyle = "#eff5fc";
          for (let j = 0; j < Math.min(cols, rows.length - i); j++)
            ctx.fillRect(42 + j * cw, top, cw - 9, hh);
        });
        y = bottom + 9;
      }
    } else {
      const dom = (s.sku || []).map((g) => g.name + "  " + g.values.map((v) => v.value).join(" / ")).join("    ");
      y = draw(
        "SKU 组合未获取" + (dom ? "    页面可见规格  " + dom : ""),
        42,
        y,
        1796,
        31,
        "#965008"
      ) + 10;
    }
    y = draw("包装表  /  非商品实测尺寸", 42, y + 6, 1796, 32, blue, true) + 7;
    if (!pack.length) y = draw("未获取", 42, y, 1700, 29, muted);
    for (const [index, row2] of pack.entries()) {
      const cell = 1796 / Math.max(1, row2.length);
      let bottom = y;
      if (index % 2 === 0) rect(42, y, 1796, 40, "#f1f5fa");
      for (const [i, value] of row2.entries()) {
        const text = value.replace(/^(.+)\s+\1$/u, "$1");
        bottom = Math.max(
          bottom,
          draw(
            text || "—",
            50 + i * cell,
            y,
            cell - 16,
            compact ? 27 : 30,
            index ? ink : muted,
            !index
          )
        );
      }
      y = bottom + 3;
    }
    c.width = width;
    c.height = Math.ceil(y + 35);
    if (c.height > 4096) return null;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, c.width, c.height);
    for (const op of ops) op();
    return c;
  }
  function withDetails(header, images, count, slots) {
    const cols = Math.min(images.length, slots);
    const gap = 14;
    const w = Math.floor((1796 - gap * (slots - 1)) / slots);
    const start = Math.round((width - cols * w - (cols - 1) * gap) / 2);
    const heights = images.map(
      (img) => Math.max(1, Math.round(img.height * w / img.width))
    );
    let remaining = heights.reduce((a, b) => a + b, 0);
    const placements = [];
    let i = 0, bottom = 0;
    for (let col = 0; col < cols; col++) {
      const target = remaining / (cols - col);
      let y = 0;
      do {
        placements.push([images[i], start + col * (w + gap), y, w, heights[i]]);
        y += heights[i++];
      } while (i < images.length - (cols - col - 1) && (col === cols - 1 || y + heights[i] / 2 <= target));
      bottom = Math.max(bottom, y);
      remaining -= y;
    }
    const top = header.height + 60;
    if (top + bottom + 30 > 14e3) return null;
    const c = document.createElement("canvas");
    c.width = width;
    c.height = top + bottom + 30;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, width, c.height);
    ctx.drawImage(header, 0, 0);
    ctx.fillStyle = blue;
    ctx.font = 'bold 34px "Microsoft YaHei",sans-serif';
    ctx.fillText(
      "商品详情   /   " + images.length + " / " + count + " 张" + (cols > 1 ? "     ·     先向下，再向右" : ""),
      42,
      top - 20
    );
    ctx.imageSmoothingQuality = "high";
    for (const [image, x, y, w2, h] of placements)
      ctx.drawImage(image, x, top + y, w2, h);
    return c;
  }
  async function encode(header, images, count, isCurrent) {
    for (let cols = Math.min(images.length, 2); cols <= (images.length ? 4 : 0); cols++) {
      if (!isCurrent()) throw Error("商品已切换");
      const canvas = cols ? withDetails(header, images, count, cols) : header;
      if (!canvas) continue;
      const blob = await new Promise(
        (resolve) => canvas.toBlob(resolve, "image/png")
      );
      if (canvas !== header) canvas.width = 0;
      if (blob && blob.size <= 18e6) return blob;
    }
    throw Error("详情图过多，无法清晰拼成一张，请用 Agent 素材包");
  }
  async function makeCard(s, isCurrent, progress = () => {
  }) {
    if (!s.title_cn?.trim()) throw Error("缺少商品标题，请重新识别");
    const rows = s.planning?.variants?.rows || [];
    if (rows.length > 60) throw Error("规格过多，请用 Agent 素材包");
    const candidates = unique(s.assets.main.map(url)).slice(0, 6);
    const detail = unique(s.assets.detail.map(url));
    const detailWidth = detail.length > 36 ? 590 : detail.length > 20 ? 790 : 896;
    const queue = unique([...candidates, ...detail, ...rows.map((r) => r.image)]);
    const photos = /* @__PURE__ */ new Map(), total = queue.length, deadline = Date.now() + Math.min(15e3, 4500 + detail.length * 280);
    let pixels = 0;
    async function worker() {
      while (queue.length && isCurrent() && Date.now() < deadline) {
        const u = queue.shift();
        const image = await loadPhoto(
          u,
          detail.includes(u) ? detailWidth : candidates.includes(u) ? 400 : 200,
          Math.max(1, deadline - Date.now()),
          detail.includes(u)
        );
        if (image) pixels += image.width * image.height;
        if (pixels > 36e6) {
          queue.length = 0;
          throw Error("图片过多，请用 Agent 素材包");
        }
        photos.set(u, image);
        progress("读取图片 " + photos.size + " / " + total);
      }
    }
    await Promise.all(Array.from({ length: Math.min(6, total) }, worker));
    if (!isCurrent()) throw Error("商品已切换");
    const tiles = candidates.filter((u) => photos.get(u));
    const images = detail.map((u) => photos.get(u)).filter(Boolean);
    if (!tiles.length && !images.length) throw Error("图片加载失败，请重试");
    let canvas = layout(s, photos, tiles, rows, false);
    if (!canvas || canvas.height > 2048)
      canvas = layout(s, photos, tiles, rows, true);
    if (!canvas) throw Error("规格过多，请用 Agent 素材包");
    progress("拼接商品快照…");
    const blob = await encode(canvas, images, detail.length, isCurrent);
    if (!isCurrent()) throw Error("商品已切换");
    const missing = [];
    if (!rows.length) missing.push("SKU 组合");
    else if (rows.some((r) => !photos.get(r.image))) missing.push("部分规格图");
    if (!s.commercial?.price?.display) missing.push("价格");
    if (!s.planning?.attributes?.length) missing.push("属性");
    if (!s.planning?.pack?.length) missing.push("包装表");
    const skipped = [...photos.values()].filter((v) => !v).length + queue.length;
    if (!tiles.length || tiles.length < candidates.length)
      missing.push("部分轮播图");
    if (!detail.length) missing.push("详情图");
    else if (images.length < detail.length)
      missing.push("详情图 " + (detail.length - images.length) + " 张");
    return {
      blob,
      skipped,
      warning: missing.length ? "已复制 · " + missing.join("、") + "未获取" : ""
    };
  }

  // fusion/shared/filename.ts
  function sanitizeFilename(value, fallback = "untitled") {
    const normalized = value.replace(/[<>:"/\\|?*\x00-\x1F]/g, " ").replace(/[. ]+$/g, "").replace(/\s+/g, " ").trim().slice(0, 100);
    return normalized || fallback;
  }

  // fusion/panel/library.ts
  var DB_NAME = "store-snapper-library-v1";
  var STORE_NAME = "handles";
  var HANDLE_KEY = "root";
  var LibraryDuplicateError = class extends Error {
    entry;
    constructor(entry) {
      super("该商品已经存在于项目资料库中。");
      this.name = "LibraryDuplicateError";
      this.entry = entry;
    }
  };
  var activeHandle;
  function openDatabase() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("Unable to open local library settings."));
    });
  }
  async function readStoredHandle() {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(HANDLE_KEY);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("Unable to read library settings."));
    });
  }
  async function storeHandle(handle) {
    const db = await openDatabase();
    await new Promise((resolve, reject) => {
      const request = db.transaction(STORE_NAME, "readwrite").objectStore(STORE_NAME).put(handle, HANDLE_KEY);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error ?? new Error("Unable to save library settings."));
    });
  }
  async function hasWritePermission(handle, request) {
    const options = { mode: "readwrite" };
    const writable = handle;
    try {
      if (typeof writable.queryPermission !== "function") return true;
      if (await writable.queryPermission(options) === "granted") return true;
      return request && typeof writable.requestPermission === "function" && await writable.requestPermission(options) === "granted";
    } catch {
      return false;
    }
  }
  async function permissionState(handle) {
    const writable = handle;
    if (typeof writable.queryPermission !== "function") return "granted";
    try {
      return await writable.queryPermission({ mode: "readwrite" });
    } catch {
      return "prompt";
    }
  }
  async function chooseLibraryFolder() {
    const picker = window.showDirectoryPicker;
    if (!picker) throw new Error("当前 Chrome 不支持直接保存到项目文件夹，请使用普通 ZIP 下载。");
    const handle = await picker({ mode: "readwrite" });
    if (!await hasWritePermission(handle, true)) throw new Error("没有获得资料文件夹的写入权限。");
    activeHandle = handle;
    await storeHandle(handle);
    return handle;
  }
  async function getLibraryFolder(requestPermission = false) {
    const handle = activeHandle ?? await readStoredHandle();
    if (!handle) return void 0;
    activeHandle = handle;
    return await hasWritePermission(handle, requestPermission) ? handle : void 0;
  }
  async function getLibraryStatus() {
    const handle = activeHandle ?? await readStoredHandle();
    if (!handle) return { state: "missing" };
    activeHandle = handle;
    const permission = await permissionState(handle);
    return permission === "granted" ? { state: "ready", name: handle.name, handle } : { state: "needs-permission", name: handle.name, handle };
  }
  async function requestLibraryPermission() {
    const handle = activeHandle ?? await readStoredHandle();
    if (!handle) return void 0;
    const writable = handle;
    const granted = typeof writable.requestPermission !== "function" ? true : await writable.requestPermission({ mode: "readwrite" }) === "granted";
    if (!granted) return void 0;
    activeHandle = handle;
    await storeHandle(handle);
    return handle;
  }
  async function writeText(directory, filename, value) {
    await writeBytes(directory, filename, new TextEncoder().encode(value));
  }
  async function writeBytes(directory, filename, bytes) {
    const parts = filename.split("/").filter(Boolean);
    const leaf = parts.pop();
    if (!leaf) throw new Error("Invalid library filename.");
    let current = directory;
    for (const part of parts) current = await current.getDirectoryHandle(part, { create: true });
    const file = await current.getFileHandle(leaf, { create: true });
    const writable = await file.createWritable();
    try {
      await writable.write(bytes);
      await writable.close();
    } catch (error) {
      await writable.abort().catch(() => void 0);
      throw error;
    }
  }
  async function readIndex(directory) {
    try {
      const file = await (await directory.getFileHandle("_index.json")).getFile();
      const parsed = JSON.parse(await file.text());
      if (parsed.version === 1 && Array.isArray(parsed.products)) return parsed;
      throw new Error("索引格式异常，已停止归档");
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "NotFoundError")) throw error;
    }
    return { version: 1, updated_at: (/* @__PURE__ */ new Date()).toISOString(), products: [] };
  }
  async function findLibraryEntry(asin) {
    const handle = await getLibraryFolder(false);
    if (!handle) return void 0;
    const amazonRoot = await handle.getDirectoryHandle("amazon-uk", { create: true });
    const index = await readIndex(amazonRoot);
    return index.products.find((entry) => entry.asin === asin);
  }
  async function removeRelativeEntry(directory, relativePath) {
    const parts = relativePath.split("/").filter(Boolean);
    if (parts[0] === "amazon-uk") parts.shift();
    const leaf = parts.pop();
    if (!leaf || parts.some((part) => part === "." || part === "..")) return;
    try {
      let parent = directory;
      for (const part of parts) parent = await parent.getDirectoryHandle(part);
      await parent.removeEntry(leaf, { recursive: true });
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== "NotFoundError") throw error;
    }
  }
  async function nextCaptureDirectory(day, baseName) {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const name = attempt === 0 ? baseName : `${baseName}-${attempt + 1}`;
      try {
        await day.getDirectoryHandle(name);
      } catch (error) {
        if (!(error instanceof DOMException && error.name === "NotFoundError")) throw error;
        return { directory: await day.getDirectoryHandle(name, { create: true }), name };
      }
    }
    throw new Error("无法创建新的资料文件夹，请稍后重试。");
  }
  function captureName(snapshot) {
    const asin = sanitizeFilename(snapshot.offer_id, "unknown").slice(0, 20);
    const title = sanitizeFilename(snapshot.title_en || snapshot.title_cn, "product").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 55) || "product";
    const time = snapshot.captured_at.slice(11, 19).replace(/:/g, "") || "capture";
    return `${asin}__${title}__${time}`;
  }
  function sourceText(snapshot, assets) {
    const about = (snapshot.about_this_item ?? []).map((item) => `- ${item}`).join("\n");
    const market = snapshot.market_info;
    const counts = assets.reduce((result, asset) => {
      result[asset.type] = (result[asset.type] ?? 0) + 1;
      return result;
    }, {});
    return [
      `Title: ${snapshot.title_en || "Not identified"}`,
      `ASIN: ${snapshot.offer_id}`,
      `Source URL: ${snapshot.source_url}`,
      ...market?.current_price ? [`Current price: ${market.current_price}`] : [],
      ...market?.reference_price ? [`Reference price: ${market.reference_price}`] : [],
      ...market?.rating !== void 0 ? [`Rating: ${market.rating.toFixed(1)}`] : [],
      ...market?.review_count !== void 0 ? [`Review count: ${market.review_count}`] : [],
      ...market?.bought_past_month_display ? [`Buying heat: ${market.bought_past_month_display}`] : [],
      ...about ? ["", "About this item:", about] : [],
      "",
      `Assets: ${Object.entries(counts).map(([type, count]) => `${type}: ${count}`).join(", ")}`,
      `Captured at: ${snapshot.captured_at}`
    ].join("\n");
  }
  async function saveSnapshotToLibrary(snapshot, selectedIds, onProgress, options = {}) {
    if (snapshot.platform !== "amazon_uk") throw new Error("资料库目前只用于 Amazon UK 商品。");
    const handle = await getLibraryFolder(false);
    if (!handle) throw new Error("资料文件夹未设置或授权已失效，请先点击“设置资料文件夹”。");
    const amazonRoot = await handle.getDirectoryHandle("amazon-uk", { create: true });
    const index = await readIndex(amazonRoot);
    const existing = index.products.find((entry) => entry.asin === snapshot.offer_id);
    if (existing && !options.replace) throw new LibraryDuplicateError(existing);
    const dayName = /^\d{4}-\d{2}-\d{2}/.exec(snapshot.captured_at)?.[0] ?? "undated";
    const day = await amazonRoot.getDirectoryHandle(dayName, { create: true });
    const capture = await nextCaptureDirectory(day, captureName(snapshot));
    const allAssets = Object.values(snapshot.assets).flat().filter((asset) => selectedIds.has(asset.asset_id));
    const selectedSnapshot = {
      ...snapshot,
      assets: Object.fromEntries(Object.entries(snapshot.assets).map(([type, assets]) => [type, assets.map((asset) => ({ ...asset, selected: selectedIds.has(asset.asset_id) }))]))
    };
    const manifest = {
      version: 1,
      storage_mode: "direct-folder",
      status: "in_progress",
      platform: snapshot.platform,
      offer_id: snapshot.offer_id,
      source_url: snapshot.source_url,
      captured_at: snapshot.captured_at,
      download_started_at: (/* @__PURE__ */ new Date()).toISOString(),
      files: allAssets.map((asset) => ({ asset_id: asset.asset_id, filename: asset.filename, status: "pending" }))
    };
    await writeText(capture.directory, "source.json", JSON.stringify(selectedSnapshot, null, 2));
    await writeText(capture.directory, "source.txt", sourceText(selectedSnapshot, allAssets));
    await writeText(capture.directory, "manifest.json", JSON.stringify(manifest, null, 2));
    let completed = 0;
    onProgress({ completed, total: allAssets.length });
    for (const asset of allAssets) {
      const fileStatus = manifest.files.find((entry) => entry.asset_id === asset.asset_id);
      try {
        const response = await fetch(asset.resolved_url || asset.source_url, { credentials: "include" });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        await writeBytes(capture.directory, asset.filename, new Uint8Array(await response.arrayBuffer()));
        if (fileStatus) fileStatus.status = "complete";
      } catch (error) {
        if (fileStatus) {
          fileStatus.status = "failed";
          fileStatus.error = error instanceof Error ? error.message : String(error);
        }
      }
      completed += 1;
      await writeText(capture.directory, "manifest.json", JSON.stringify(manifest, null, 2));
      onProgress({ completed, total: allAssets.length, current: asset.filename });
    }
    const failed = manifest.files.filter((entry) => entry.status === "failed");
    manifest.status = failed.length > 0 ? "failed" : "complete";
    manifest.download_finished_at = (/* @__PURE__ */ new Date()).toISOString();
    await writeText(capture.directory, "manifest.json", JSON.stringify(manifest, null, 2));
    if (failed.length > 0) throw new Error(`${failed.length} 个素材保存失败，资料文件夹已保留并标记为未完成。`);
    const relativePath = `amazon-uk/${dayName}/${capture.name}`;
    index.updated_at = (/* @__PURE__ */ new Date()).toISOString();
    index.products = [{ asin: snapshot.offer_id, title: snapshot.title_en || snapshot.title_cn, captured_at: snapshot.captured_at, relative_path: relativePath, source_json: `${relativePath}/source.json`, status: "complete", asset_count: allAssets.length }, ...index.products.filter((entry) => entry.asin !== snapshot.offer_id && entry.relative_path !== relativePath)].slice(0, 1e3);
    await writeText(amazonRoot, "_index.json", JSON.stringify(index, null, 2));
    const verified = (await readIndex(amazonRoot)).products.find((p) => p.asin === snapshot.offer_id);
    if (verified?.relative_path !== relativePath) throw new Error("索引核验失败，已保留旧目录");
    if (existing && options.replace && existing.relative_path !== relativePath) {
      const parts = existing.relative_path.split("/");
      if (parts.length === 3 && parts[0] === "amazon-uk" && /^\d{4}-\d{2}-\d{2}$/.test(parts[1]) && parts[2].startsWith(snapshot.offer_id + "__")) {
        const old = await (await amazonRoot.getDirectoryHandle(parts[1])).getDirectoryHandle(parts[2]);
        const record = JSON.parse(await (await old.getFileHandle("source.json")).getFile().then((f) => f.text()));
        if (record.offer_id === snapshot.offer_id && record.platform === "amazon_uk") await removeRelativeEntry(amazonRoot, existing.relative_path);
      }
    }
    return { relativePath, assetCount: allAssets.length, replaced: Boolean(existing) };
  }

  // fusion/panel/ui.js
  var logo = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg"><defs>
<linearGradient id="blue" x2=".6" y2="1"><stop stop-color="#54caff"/><stop offset=".52" stop-color="#167afe"/><stop offset="1" stop-color="#1244cd"/></linearGradient>
<linearGradient id="ice" x2=".6" y2="1"><stop stop-color="#fff"/><stop offset="1" stop-color="#c1edff"/></linearGradient></defs>
<rect x="1" y="1" width="62" height="62" rx="16" fill="url(#blue)"/><path d="M47 20A19 19 0 1 0 47 44" fill="none" stroke="url(#ice)" stroke-width="8" stroke-linecap="round"/><path d="M29 32h15" stroke="#fff" stroke-width="7" stroke-linecap="round"/><circle cx="49" cy="32" r="4.5" fill="#fff"/></svg>`;
  var paths = {
    refresh: "M20 10a8 8 0 0 0-14-3L3 10m0-6v6h6m-5 4a8 8 0 0 0 14 3l3-3m0 6v-6h-6",
    gear: "M3 7h7m5 0h6M3 17h2m5 0h11M15 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M10 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0",
    x: "M6 6l12 12M6 18 18 6",
    down: "M6 9l6 6 6-6",
    left: "M15 5l-7 7 7 7",
    right: "M9 5l7 7-7 7",
    expand: "M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5",
    lock: "M6 10V7a6 6 0 0 1 12 0v3M5 10h14v11H5zM12 14v3",
    fast: "M14 2 4 14h7l-1 8 10-12h-7z",
    save: "M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4",
    image: "M3 4h18v16H3z M3 16l5-5 5 5 3-3 5 5 M17 9a1 1 0 1 0-2 0 1 1 0 1 0 2 0",
    bag: "M4 8h16l1 13H3zM8 10V7a4 4 0 0 1 8 0v3",
    task: "M3 6l2 2 4-4m-6 9 2 2 4-4m3-5h9m-9 7h9M3 20h18",
    data: "M3 4h18v16H3zM3 10h18M3 15h18M10 10v10",
    more: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
    ok: "M5 12l4 4L19 6",
    find: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6",
    crop: "M6 2v16h16M2 6h16v16",
    folder: "M2 5h8l2 3h10v12H2z",
    panel: "M3 4h18v16H3zM15 4v16",
    minus: "M5 12h14",
    play: "M7 4v16l13-8z",
    info: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v6M12 7v.3"
  };
  function I(k, size = 17) {
    return `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[k]}"/></svg>`;
  }
  var B = (a, t, c = "", d = false, title = "") => `<button data-a="${a}" class="${c}" ${d ? "disabled" : ""} ${title ? 'title="' + title + '" aria-label="' + title + '"' : ""}>${t}</button>`;
  var icon = (a, k, t, d = false) => B(a, I(k, 19), "ico", d, t);
  var btn = (a, t, d = false) => B(a, t, "primary", d);
  var link = (a, t, d = false) => B(a, t, "link", d);
  var note = (t, c = "") => `<div class="note ${c}">${t}</div>`;
  var box = (t) => `<div class="box stack">${t}</div>`;
  var row = (t, c = "row") => `<div class="${c}">${t}</div>`;
  var spread = (t) => row(t, "spread");
  var pair = (a, b) => spread(`<span class="muted">${a}</span><b>${b}</b>`);
  var empty = (k, t, m, act = "") => row(I(k, 36) + "<h3>" + t + "</h3><p>" + m + "</p>" + act, "empty");

  // fusion/panel/app.js
  var esc = (s) => String(s ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
  var send = (type, params = {}) => chrome.runtime.sendMessage({ type, ...params });
  function startPanel(root, dock) {
    const $ = (id) => root.getElementById(id);
    const current = async () => dock ? { url: location.href } : (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
    const isAli = (u) => /^https:\/\/detail\.1688\.com\/offer\/\d+\.html/.test(u);
    let page = {}, tab = "product", sheet = "", snap, expand = false, job, jobs = [], loading = false, auto = true, hover = true, more = false, notice = "", task = "", copying = false, retry, preview, revision = 0, saving = false, library;
    const groups = {
      main: "轮播图",
      detail: "详情图",
      video: "视频",
      sus: "待确认"
    };
    const active = () => tab === "tasks" ? job : snap;
    const assetUrl = (a) => a?.resolved_url || a?.source_url || "";
    const photo = (a, cls = "") => `<img class="${cls}" referrerpolicy="no-referrer" alt="素材" loading="lazy" src="${esc(a?.type === "video" ? a.poster_url : assetUrl(a))}">`;
    function model(s, ids) {
      const fast = s.platform === "1688";
      let { main, detail, video } = s.assets;
      let sus = fast ? detail.filter(reviewReason) : [];
      let lists = {
        main,
        detail: detail.filter((a) => !sus.includes(a)),
        video,
        sus
      };
      let all = Object.values(lists).flat();
      return {
        s,
        lists,
        all,
        picks: new Set(
          ids ?? ((fast ? auto : s.platform === "amazon_uk") ? (fast ? main : all).filter((a) => !sus.includes(a) && a.type !== "video").map((a) => a.asset_id) : [])
        )
      };
    }
    function group(x, k) {
      const arr = x.lists[k];
      if (!arr.length) return "";
      if (k === "video" && x.s.platform === "1688") {
        return box(
          spread(
            "<b>商品视频 · 自动打包</b>" + arr.map(
              (asset, i) => link("zoom:" + x.all.indexOf(asset), "预览" + (i + 1))
            ).join("")
          )
        );
      }
      const n = arr.filter((a) => x.picks.has(a.asset_id)).length;
      return `<section class="group" data-group="${k}">${spread(`<h3>${groups[k]}<span>${n} / ${arr.length}</span></h3>` + link("group:" + k, n === arr.length ? "清空" : "全选"))}<div class="tilegrid ${k === "sus" ? "sus" : ""}">${arr.map((a) => {
        let i = x.all.indexOf(a), on = x.picks.has(a.asset_id);
        return `<div class="tile ${on ? "sel" : ""}">${B("pick:" + i, photo(a) + `<span class="check">${I("ok", 15)}</span>${k === "sus" ? '<span class="why">' + reviewReason(a) + "</span>" : ""}${k === "video" ? '<span class="play">' + I("play") + "</span>" : ""}`, "photo", false, "勾选素材 " + (i + 1))}${B("zoom:" + i, I("expand", 14), "zoom", false, "放大预览")}</div>`;
      }).join("")}</div></section>`;
    }
    function grid(x) {
      return ["main", "detail", "video"].map((k) => group(x, k)).join("") + (x.s.platform === "1688" && !x.s.assets.detail.length ? note("未读取到详情图，请展开网页详情后重试。", "warn") : "") + (x.lists.sus.length ? B(
        "sus",
        "待确认 " + x.lists.sus.length + " 张 · 异常尺寸，可勾回" + I("down"),
        "suspect full"
      ) + `<div id="sus" ${more ? "" : "hidden"}>${group(x, "sus")}</div>` : "");
    }
    const title = (s) => esc(s.title_en || s.title_cn || "标题未识别");
    function product(x) {
      if (!x)
        return loading ? empty("image", "正在识别商品…", "读取轮播图和详情图") : isAli(page.url) ? empty(
          "image",
          "未读取到图片",
          "展开页面详情后可重新识别",
          btn("refresh", "重新识别")
        ) : empty(
          "bag",
          "尚未采集商品",
          "1688 详情页自动识别，拼多多和 Amazon UK 可手动刷新。",
          btn("refresh", "刷新当前页")
        );
      let s = x.s;
      return (tab === "tasks" ? link("back", "‹ 返回任务") : !sameProduct(page.url, s.source_url) ? note(
        "网页已切换，仍保留原快照。" + link("refresh", "刷新当前页"),
        "warn"
      ) : "") + `<div class="box snapshot">${spread(`<span class="tag">${I("lock", 13)} ${{ amazon_uk: "Amazon UK", pinduoduo: "拼多多" }[s.platform] || "1688"} 快照</span><small>${new Date(s.captured_at).toLocaleTimeString()} ${s.platform === "1688" ? "已识别" : "已锁定"}</small>`)}<div class="row">${x.all.length ? photo(x.all[0], "tiny") : ""}<div class="grow"><b>${title(s)}</b><small>ID　${esc(s.offer_id)}</small>${spread("<strong>" + esc(s.market_info?.current_price || s.commercial.price.display || "—") + "</strong>" + link("info", "规格与详情 ›"))}</div></div></div>` + grid(x) + (s.platform === "amazon_uk" ? B(
        "archive",
        I("folder") + "保存已选到资料库",
        "outline",
        !x.picks.size || saving
      ) : "");
    }
    function info(s) {
      let c = s.commercial, m = s.market_info || {};
      let fields = {
        参考价: m.reference_price,
        评分: m.rating,
        评论: m.review_count,
        近月购买: m.bought_past_month_display,
        规格价: c.sku_price?.display,
        起批: c.minimum_order?.display,
        发货地: c.shipping_origin?.display,
        运费: c.shipping?.display,
        时效: c.delivery_time?.display,
        包装重量: c.weight?.display,
        已售: c.sales?.sold?.display,
        全网销量: c.sales?.network_sales?.display
      };
      return "<b>" + title(s) + "</b>" + Object.entries(fields).filter(([, v]) => v != null && v !== "").map(([k, v]) => pair(k, esc(v))).join("") + [
        ...s.sku.map((g) => [
          g.name,
          g.values.map((v) => v.value + " " + (v.price?.display || "")).join(" / ")
        ]),
        ...s.attributes.map((a) => [a.name, a.value])
      ].map(
        ([k, v]) => "<p><small>" + esc(k) + "</small><br>" + esc(v) + "</p>"
      ).join("") + (s.about_this_item || []).map((v) => "<p>" + esc(v) + "</p>").join("") + esc(s.description_cn) + note(esc(s.warnings.join(" · ") || "仅显示网页可见信息"));
    }
    function folder() {
      return box(
        spread(
          "<b>Amazon UK 资料库</b>" + link("folder", library?.name ? "更换" : "设置目录")
        ) + esc(library?.name || "未设置") + (library?.state === "needs-permission" ? btn("grant", "恢复授权") : "")
      );
    }
    function queue() {
      return spread(
        "<h3>Amazon UK · 批量采集</h3>" + link(
          "clear",
          "清空任务",
          saving || jobs.some(
            (j) => ["queued", "capturing"].includes(j.capture_state)
          )
        )
      ) + folder() + (jobs.length ? jobs.map(
        (j) => box(
          row(
            photo({ resolved_url: j.image_url }, "tiny") + '<div class="grow"><b>' + esc(j.title) + "</b><br><small>" + esc(j.asin) + " · " + esc(j.market_info?.current_price || "") + "</small></div>"
          ) + spread(
            "<span>" + esc(
              j.error || {
                queued: "排队中",
                capturing: "采集中",
                ready: j.save_state === "saved" ? "已归档" : "待保存",
                failed: "失败"
              }[j.capture_state]
            ) + "</span>" + row(
              j.snapshot ? link("job:" + j.asin, "选图详情") + link("save:" + j.asin, "全部入库", saving) : j.capture_state === "failed" ? link("retry:" + j.asin, "重试") : link("cancel:" + j.asin, "取消")
            )
          )
        )
      ).join("") : empty(
        "task",
        "暂无任务",
        "在 Amazon UK 搜索页悬停商品图片，点击采集或搜同款。"
      ));
    }
    function tools() {
      let items = tab === "data" ? [
        [
          "collectionMode",
          "data",
          "数据采集",
          "关键词、榜单、通用表格、导出"
        ],
        [
          "productDetailMode",
          "bag",
          "TikTok 商品采集",
          "商品信息、SKU、图片与 JSON"
        ]
      ] : [
        [
          "analysisMode",
          "expand",
          "页面分析",
          "采样、网络线索、analysis.json"
        ],
        [
          "bindingMode",
          "task",
          "商品绑定与提报",
          "扫描、词库同步、单件及批量提报"
        ],
        ["diagnostic", "data", "商机 / 榜单诊断", "在原页面手动启停并导出"]
      ];
      return "<h3>页面工具</h3>" + items.map(
        ([id, k, t, m]) => B(
          "open:" + id,
          I(k, 22) + `<div class="grow"><b>${t}</b><p class="small">${m}</p></div>` + I("right"),
          "box taskbtn"
        )
      ).join("") + note("点击后在当前网页打开原操作面板，保留页面采样和导出设置。");
    }
    function prefSwitch(key, on) {
      return `<button type="button" role="switch" aria-label="${{ expand: "1688 详情页自动展开", auto: "默认勾选轮播图", hover: "TikTok 悬停搜图" }[key]}" aria-checked="${on}" class="prefSwitch" data-a="${key}"></button>`;
    }
    let feedbackTimer;
    function saved(text) {
      const label = $("saved");
      if (!label) return;
      label.textContent = text;
      clearTimeout(feedbackTimer);
      feedbackTimer = setTimeout(() => label.textContent = "", 1600);
    }
    function syncPrefs() {
      for (const [key, on] of Object.entries({ expand, auto, hover }))
        root.querySelector('.prefSwitch[data-a="' + key + '"]')?.setAttribute("aria-checked", String(on));
    }
    async function savePref(key) {
      const button = root.querySelector('.prefSwitch[data-a="' + key + '"]');
      const next = !{ expand, auto, hover }[key];
      button.disabled = true;
      button.setAttribute("aria-checked", String(next));
      saved("保存中…");
      try {
        if (key === "hover") {
          const response = await send(
            "crawlHub:save-tiktok-image-search-setting",
            { enabled: next }
          );
          if (response?.enabled !== next) throw Error("保存失败");
          hover = next;
        } else {
          await chrome.storage.local.set({
            [key === "auto" ? "hubPreselect" : "hubOfferAutoOpen"]: next
          });
          if (key === "auto") auto = next;
          else expand = next;
        }
        saved("✓ 已保存");
      } catch {
        saved("未保存，请重试");
      } finally {
        button.disabled = false;
        syncPrefs();
      }
    }
    function modal() {
      if (!sheet) return "";
      let x = active(), body = "", foot = "", t = "";
      if (sheet === "settings") {
        t = '偏好与保存位置 <small id="saved" role="status"></small>';
        body = box(
          spread("1688 详情页自动展开" + prefSwitch("expand", expand)) + "<small>关闭时显示右侧小图标，点击打开浏览器侧栏。开启时自动显示页内侧栏。</small>" + spread("1688 默认勾选轮播图" + prefSwitch("auto", auto)) + "<small>下次识别时生效。详情图需手动勾选，异常尺寸在待确认中。</small>" + (dock ? "" : spread("TikTok 悬停搜图" + prefSwitch("hover", hover)))
        ) + (dock ? "" : '<div id="prefFolder">' + folder() + "</div>") + note("散图和 ZIP 使用浏览器默认下载位置，数据导出目录在网页面板设置。");
      } else if (sheet === "info") {
        t = "规格与详情";
        body = info(x.s);
      } else {
        t = "下载已选";
        let n = x.all.filter(
          (a) => x.picks.has(a.asset_id) && a.type !== "video"
        ).length;
        body = B("images", "直接下载 " + n + " 张图片 · 商品文件夹", "outline", !n) + (x.s.platform === "1688" ? "" : btn("zip", "ZIP 素材包 · 含商品资料和已选素材")) + note(
          x.s.platform === "1688" ? "仅保存已选图片，重名文件自动编号。" : "视频仅包含在 ZIP。重名文件自动编号。"
        );
      }
      return `<div class="sheet"><article role="dialog"><header><h2>${t}</h2>${icon("close", "x", "关闭")}</header><div id="inner" class="scroll"><div class="stack">${body}</div></div>${foot ? "<footer>" + foot + "</footer>" : ""}</article></div>`;
    }
    function eligible(x) {
      return x.s.platform === "1688" ? [...x.lists.main, ...x.lists.detail] : x.all;
    }
    function footer(x) {
      const count = '<span id="count"></span>';
      if (x.s.platform !== "1688")
        return "<footer>" + row(count + link("all", "全选")) + btn("options", I("save") + "下载已选") + "</footer>";
      return `<footer class="offer-actions">${spread(row(count + link("all", "全选常规")) + link("options", "按商品建文件夹"))}
 ${row(B("card", copying ? "生成中…" : "复制商品快照", "outline") + btn("direct", "快速取图") + B("zip", "Agent 素材包", "outline"))}
 <small id="cardStatus" role="status"></small></footer>`;
    }
    function updateSelection(x) {
      const action2 = (a) => root.querySelector('[data-a="' + a + '"]');
      if (!x || !$("count")) return;
      const list = eligible(x), ali = x.s.platform === "1688";
      const on = list.length && list.every((a) => x.picks.has(a.asset_id));
      const videos = x.lists.video.filter((a) => x.picks.has(a.asset_id)).length;
      const n = x.picks.size - videos;
      $("count").textContent = "已选 " + n + " 张" + (videos ? " + " + videos + " 视频" : "");
      action2("all").textContent = ali ? on ? "清空常规" : "全选常规" : on ? "清空" : "全选";
      action2("all").disabled = !list.length;
      for (const [key, arr] of Object.entries(x.lists)) {
        const el = root.querySelector('[data-group="' + key + '"]');
        if (!el) continue;
        const picked = arr.filter((a) => x.picks.has(a.asset_id)).length;
        el.querySelector("h3 span").textContent = picked + " / " + arr.length;
        el.querySelector(".link").textContent = picked === arr.length ? "清空" : "全选";
      }
      for (const b of root.querySelectorAll('[data-a^="pick:"]')) {
        const a = x.all[Number(b.dataset.a.slice(5))];
        const checked = x.picks.has(a.asset_id);
        if (b.getAttribute("aria-pressed") !== String(checked)) {
          b.setAttribute("aria-pressed", String(checked));
          b.parentNode.classList.toggle("sel", checked);
        }
      }
      if (ali) {
        action2("card").disabled = copying || !!task || loading || !cardPhotos(x).length;
        showCardState(x);
        action2("direct").disabled = copying || !!task || !n;
        action2("zip").disabled = copying || !!task || !x.all.length;
      }
      action2("options").disabled = copying || !!task || !(ali ? n : x.picks.size);
      if (action2("archive")) action2("archive").disabled = saving || !x.picks.size;
    }
    let hideSnapshot;
    function render(reset = false) {
      hideSnapshot?.();
      let pos = reset ? 0 : $("scroll")?.scrollTop, inner = $("inner")?.scrollTop;
      let x = tab === "tasks" ? job : tab === "product" ? snap : null;
      const nav = dock ? [] : [
        ["product", "bag", "商品"],
        ["tasks", "task", "任务"],
        ["data", "data", "采集"],
        ["tools", "more", "工具"]
      ];
      $("side").innerHTML = `<header><div class="brand row">${logo}CrawlHub</div>${row((dock ? icon("native", "panel", "打开浏览器侧栏") : "") + icon("refresh", "refresh", "刷新当前商品", loading) + icon("settings", "gear", "偏好设置") + icon("min", "minus", "关闭侧栏"), "row squeeze")}</header><div class="nav">${nav.map(([a, k, t]) => B("tab:" + a, I(k) + t + (a === "tasks" && jobs.length ? '<span class="count">' + jobs.length + "</span>" : ""), a === tab ? "active" : "")).join("")}</div><div id="scroll" class="scroll"><div class="stack">${tab === "product" || x ? product(x) : tab === "tasks" ? queue() : tools()}</div></div>${x ? footer(x) : ""}${modal()}<div id="msg" aria-live="polite"></div>`;
      updateSelection(x);
      const button = root.querySelector('[data-a="card"]');
      if (button)
        hideSnapshot = bindSnapshot(
          button,
          () => prepare(x).promise,
          current,
          dock
        );
      $("scroll").scrollTop = pos || 0;
      if ($("inner")) $("inner").scrollTop = inner || 0;
      if (sheet)
        for (let e of root.querySelectorAll("#side > :not(.sheet):not(#msg)"))
          e.inert = true;
      status();
    }
    function status(t = notice) {
      notice = t;
      if ($("msg"))
        $("msg").innerHTML = t ? `<div class="toast">${spread("<span>" + esc(t) + "</span>" + (task ? link("stop", "取消") : row((retry ? link("again", "重试失败项") : "") + icon("dismiss", "x", "关闭提示"))))}</div>` : "";
    }
    const offerKey = (u) => isAli(u) ? new URL(u).pathname : "";
    const sameProduct = (a, b) => a === b || !!offerKey(a) && offerKey(a) === offerKey(b);
    let sequence = 0, nativePort;
    async function read(manual = false) {
      const p = manual ? await current() : page;
      if (manual && (loading || copying)) return;
      if (!/^https:\/\/(detail\.1688\.com\/offer\/|mobile\.yangkeduo\.com\/goods\.html|www\.amazon\.co\.uk\/.*(?:dp|gp\/product)\/)/i.test(
        p.url
      ))
        throw Error("请打开支持的商品详情页");
      if (manual && snap?.picks.size && !confirm("重新识别会重置勾选，继续吗？"))
        return;
      const seq = ++sequence;
      loading = true;
      if (!task) {
        notice = "";
        retry = null;
      }
      if (manual) {
        tab = "product";
        job = null;
      }
      render();
      try {
        const res = dock ? await dock.get(manual) : await send("GET_SNAPSHOT", { tabId: p.id, force: manual });
        const now = await current();
        if (seq !== sequence || !(isAli(p.url) && !isAli(now.url)) && (now.id !== p.id || !sameProduct(p.url, now.url)))
          return;
        const s = res?.snapshot;
        if (!s?.offer_id || !s.assets.main.length && !s.assets.detail.length)
          throw Error(res?.error || "未识别到图片，请展开详情后重试");
        if (!sameProduct(s.source_url, p.url) || isAli(p.url) && offerKey(p.url) !== "/offer/" + s.offer_id + ".html")
          throw Error("页面已更换，请重新识别");
        page = p;
        if (!isAli(p.url)) {
          nativePort?.disconnect();
          nativePort = null;
        }
        snap = model(s, res.selected);
        snap.tabId = p.id;
        snap.cardState = res.cardState;
        snap.planning = res.planning;
        if (s.platform === "1688") scheduleCard(snap);
        more = false;
      } catch (e) {
        if (seq === sequence && !task) error(e);
      } finally {
        if (seq === sequence) {
          loading = false;
          render(true);
        }
      }
    }
    function cardPhotos(x) {
      return [...x.s.assets.main.slice(0, 6), ...x.s.assets.detail];
    }
    function showCardState(x) {
      const el = $("cardStatus");
      if (!el || snap !== x) return;
      el.dataset.kind = x.cardState?.kind || "";
      el.textContent = ["failed", "partial"].includes(x.cardState?.kind) ? x.cardState.text : "";
      const b = root.querySelector('[data-a="card"]');
      if (b)
        b.textContent = copying ? "复制中…" : x.cardState?.kind === "done" && Date.now() - x.cardState.at < 1500 ? "已复制" : "复制商品快照";
    }
    function markCard(x, kind, text) {
      if (snap !== x) return;
      const state = { kind, text, dock: !!dock, at: Date.now() };
      if (kind === "done")
        setTimeout(() => {
          if (snap === x && x.cardState === state) showCardState(x);
        }, 1550);
      x.cardState = state;
      showCardState(x);
      if (dock) dock.mark(x.s.offer_id, state);
      else
        try {
          nativePort?.postMessage({
            type: "CARD_STATE",
            id: x.s.offer_id,
            state
          });
        } catch {
        }
    }
    let warmTimer;
    function scheduleCard(x) {
      clearTimeout(warmTimer);
      if (copying || !cardPhotos(x).length) return;
      warmTimer = setTimeout(() => {
        if (snap === x && tab === "product" && !copying && !loading && !task)
          prepare(x);
      }, 350);
    }
    function prepare(x) {
      const photos = cardPhotos(x);
      const key = photos.map((a) => a.asset_id).join(",");
      if (x.card?.key === key) return x.card;
      const card = { key, step: "准备图片…" };
      x.card = card;
      const data = { ...x.s, planning: x.planning };
      card.promise = makeCard(
        data,
        () => snap === x && x.card === card,
        (step) => {
          card.step = step;
          if (card.progress) card.progress(step);
        }
      ).then((result) => {
        card.step = "正在写入剪贴板…";
        if (card.progress) card.progress(card.step);
        return result;
      });
      card.promise.catch(() => {
        if (x.card === card) x.card = null;
      });
      return card;
    }
    async function copyCard(x) {
      if (copying || task || loading || !cardPhotos(x).length) return;
      if (!navigator.clipboard?.write || !globalThis.ClipboardItem)
        throw Error("当前浏览器不支持复制图片");
      clearTimeout(warmTimer);
      const seq = sequence;
      const valid = () => seq === sequence && snap === x && (!dock || sameProduct(location.href, x.s.source_url));
      copying = true;
      retry = null;
      status("");
      const prepared = prepare(x);
      prepared.progress = (text) => {
        if (valid()) markCard(x, "busy", text);
      };
      prepared.progress(prepared.step);
      updateSelection(x);
      root.querySelector('[data-a="card"]').textContent = "复制中…";
      try {
        const result = prepared.promise;
        const png = result.then((r) => {
          if (!valid()) throw Error("商品已切换");
          return r.blob;
        });
        png.catch(() => {
        });
        const item = new ClipboardItem({ "image/png": png });
        const [card] = await Promise.all([
          result,
          navigator.clipboard.write([item])
        ]);
        if (valid())
          markCard(
            x,
            card.warning ? "partial" : "done",
            card.warning || "已复制"
          );
        if (card.skipped && x.card === prepared) x.card = null;
      } catch (e) {
        if (valid())
          markCard(
            x,
            "failed",
            e instanceof DOMException ? "复制失败，请返回面板重试" : e.message
          );
      } finally {
        copying = false;
        prepared.progress = null;
        const button = root.querySelector('[data-a="card"]');
        if (button) button.textContent = "复制商品快照";
        updateSelection(active());
      }
    }
    async function transfer(x, ids, mode) {
      if (task) return;
      sheet = "";
      retry = null;
      task = crypto.randomUUID();
      if (mode === "images" || mode === "zip" && x.s.platform !== "1688")
        render();
      updateSelection(x);
      status("准备下载…");
      try {
        const r = await send("DOWNLOAD_SELECTION", {
          snapshot: {
            ...x.s,
            assets: Object.fromEntries(
              Object.entries(x.s.assets).map(([k, list]) => [
                k,
                list.map((a) => ({ ...a, selected: ids.includes(a.asset_id) }))
              ])
            )
          },
          selected_asset_ids: ids,
          task,
          quick: mode === "direct",
          download_mode: mode === "zip" ? "zip" : "images"
        });
        if (r?.failures?.length && active() === x)
          retry = () => transfer(x, r.failures, mode);
        notice = r?.ok ? r.clipboardWarning || (mode === "zip" ? "ZIP 已保存并复制文件" : "已保存至下载目录 / " + (r.folder || x.s.offer_id + "_*")) : x.s.offer_id + " · " + (r?.error || "下载中断");
      } finally {
        task = "";
        updateSelection(active());
        status();
      }
    }
    async function archive(x) {
      if (saving || !x.picks.size) return;
      saving = true;
      const ids = new Set(x.picks);
      try {
        if (library?.state === "needs-permission")
          await requestLibraryPermission();
        else if (library?.state !== "ready") await chooseLibraryFolder();
        const old = await findLibraryEntry(x.s.offer_id);
        if (old && !confirm(
          "该 ASIN 已归档。新目录写入并核验索引后将移除旧目录 " + old.relative_path + "，是否替代？"
        ))
          return;
        await navigator.locks.request("hub-archive", async () => {
          const latest = await findLibraryEntry(x.s.offer_id);
          if (latest?.relative_path !== old?.relative_path)
            throw Error("资料库已变化，请重新确认");
          const r = await saveSnapshotToLibrary(
            x.s,
            ids,
            (p) => status("归档 " + p.completed + " / " + p.total),
            { replace: !!old }
          );
          if (jobs.some((j) => j.asin === x.s.offer_id))
            await send("UPDATE_AMAZON_CAPTURE_SAVE", {
              asin: x.s.offer_id,
              state: "saved",
              path: r.relativePath
            });
          status("已归档 " + r.relativePath);
        });
      } finally {
        saving = false;
        library = await getLibraryStatus();
        render();
      }
    }
    async function openMode(mode) {
      let target = { tabId: (await current()).id };
      await chrome.scripting.executeScript({ target, files: ["content.js"] });
      await chrome.scripting.executeScript({
        target,
        world: "MAIN",
        files: ["diagnostics.js", "analyzer.js"]
      });
      await chrome.scripting.executeScript({
        target,
        world: "MAIN",
        args: [mode],
        func: (id) => {
          window.__crawlHub.installPanel();
          const root2 = window.__crawlHubPanelHost.shadowRoot;
          root2.getElementById("content").hidden = false;
          if (id === "diagnostic") root2.querySelector("#diagStart")?.focus();
          else root2.getElementById(id)?.click();
        }
      });
      status("已打开网页面板");
    }
    function zoom(i) {
      let x = active(), a = x.all[i];
      preview = i;
      $("light").innerHTML = `<div class="viewer"><div class="spread">${i + 1} / ${x.all.length}　${Number(a.width) || "?"} × ${Number(a.height) || "?"}${icon("exit", "x", "关闭")}</div><div class="frame" data-a="scale">${a.type === "video" ? '<video controls src="' + esc(assetUrl(a)) + '"></video>' : photo(a)}</div>${spread(icon("prev", "left", "上一张") + (a.type === "video" && x.s.platform === "1688" ? "自动加入 Agent 包" : btn("toggle", x.picks.has(a.asset_id) ? "取消勾选" : "勾选这张")) + icon("next", "right", "下一张"))}</div>`;
    }
    async function action(str) {
      let [a, v] = str.split(":"), x = active(), j = jobs.find((j2) => j2.asin === v);
      switch (a) {
        case "min":
          if (dock) dock.close();
          else window.close();
          return;
        case "tab":
          tab = v;
          job = null;
          sheet = "";
          return render(true);
        case "open":
          return openMode(v);
        case "native": {
          const res = await send("OPEN_OFFER_PANEL");
          if (!res?.ok) status("浏览器侧栏不可用，仍可使用当前面板");
          return;
        }
        case "refresh":
          return read(true);
        case "info":
        case "settings":
        case "options":
          sheet = a;
          if (!task) status("");
          $("msg").insertAdjacentHTML("beforebegin", modal());
          for (const el of root.querySelectorAll(
            "#side > :not(.sheet):not(#msg)"
          ))
            el.inert = true;
          return;
        case "close":
          sheet = "";
          root.querySelector("#side > .sheet")?.remove();
          for (const el of root.querySelectorAll("#side > [inert]"))
            el.inert = false;
          return;
        case "sus":
          more = !more;
          $("sus").hidden = !more;
          if (more) $("sus").scrollIntoView({ block: "nearest" });
          return;
        case "all":
        case "group":
        case "pick":
        case "toggle": {
          const list = a === "all" ? eligible(x) : a === "group" ? x.lists[v] : [x.all[a === "toggle" ? preview : +v]];
          const on = list.every((b) => x.picks.has(b.asset_id));
          for (let b of list)
            on ? x.picks.delete(b.asset_id) : x.picks.add(b.asset_id);
          updateSelection(x);
          if (a === "toggle")
            root.querySelector('[data-a="toggle"]').textContent = x.picks.has(
              list[0].asset_id
            ) ? "取消勾选" : "勾选这张";
          if (x.s.platform === "1688") {
            if (dock) dock.save(x.s.offer_id, [...x.picks]);
            else
              chrome.tabs.sendMessage(x.tabId ?? page.id, {
                type: "OFFER_PICKS",
                id: x.s.offer_id,
                ids: [...x.picks]
              }).catch(() => {
              });
          }
          if (x === job)
            await send("UPDATE_AMAZON_CAPTURE_SELECTION", {
              asin: x.s.offer_id,
              selected_asset_ids: [...x.picks]
            });
          return;
        }
        case "zoom":
          return zoom(+v);
        case "scale":
          $("light").querySelector(".frame").classList.toggle("large");
          return;
        case "next":
        case "prev":
          return zoom(
            (preview + (a === "next" ? 1 : -1) + x.all.length) % x.all.length
          );
        case "exit":
          preview = null;
          $("light").innerHTML = "";
          return;
        case "card":
          return copyCard(x);
        case "direct":
        case "images":
        case "zip":
          return transfer(
            x,
            a === "zip" && x.s.platform === "1688" ? x.all.map((item) => item.asset_id) : [...x.picks],
            a
          );
        case "stop":
          await send("STOP_TRANSFER", { task });
          return;
        case "again":
          return retry?.();
        case "dismiss":
          notice = "";
          break;
        case "job":
          job = model(j.snapshot, j.selected_asset_ids);
          return render(true);
        case "back":
          job = null;
          break;
        case "retry":
        case "cancel":
          await send(a === "retry" ? "RETRY_AMAZON_CAPTURE" : "CANCEL_CAPTURE", {
            asin: v
          });
          return;
        case "clear":
          if (confirm("清空所有已结束任务？已归档文件不受影响。"))
            await send("CLEAR_AMAZON_CAPTURE_JOBS");
          return;
        case "archive":
        case "save":
          return archive(a === "save" ? model(j.snapshot) : x);
        case "folder":
        case "grant":
          await (a === "folder" ? chooseLibraryFolder() : requestLibraryPermission());
          library = await getLibraryStatus();
          if ($("prefFolder")) {
            $("prefFolder").innerHTML = folder();
            saved("✓ 已保存");
            return;
          }
          break;
        case "expand":
        case "auto":
        case "hover":
          return savePref(a);
      }
      render();
    }
    const error = (e) => status(e.name === "AbortError" ? "已取消" : e.message || String(e));
    root.addEventListener("click", (e) => {
      if (dock && !e.isTrusted) return;
      const b = e.target.closest("[data-a]");
      if (b) action(b.dataset.a).catch(error);
    });
    root.addEventListener("keydown", (e) => {
      if (e.key === "Escape") action(preview != null ? "exit" : "close");
      else if (preview != null && ["ArrowLeft", "ArrowRight"].includes(e.key))
        action(e.key === "ArrowLeft" ? "prev" : "next");
    });
    chrome.runtime.onMessage.addListener((m, sender) => {
      if (m.type === "DOWNLOAD_PROGRESS" && m.task === task)
        status("下载 " + m.completed + " / " + m.total);
      if (!dock && sender.tab?.id === page.id && m.type === "OFFER_READY")
        sync(false, true).catch(error);
      if (!dock && m.type === "AMAZON_CAPTURE_JOBS_UPDATED") {
        jobs = m.jobs;
        if (job && !jobs.some((j) => j.asin === job.s.offer_id)) {
          job = null;
          sheet = "";
        }
        if (tab === "tasks" && !job) render();
        else {
          const badge = root.querySelector('[data-a="tab:tasks"]');
          if (badge)
            badge.innerHTML = I("task") + "任务" + (jobs.length ? '<span class="count">' + jobs.length + "</span>" : "");
        }
      }
    });
    let ready = false;
    async function sync(first = false, attached = false) {
      if (!ready) return;
      const id = ++revision, p = await current();
      if (id !== revision || !p) return;
      const same = page.id === p.id && sameProduct(page.url, p.url);
      if (same && !first && !attached && (!isAli(p.url) || nativePort || loading))
        return;
      if (!p.url && p.status === "loading") return;
      if (!dock && !isAli(p.url) && (snap?.s.platform === "1688" || loading && isAli(page.url)))
        return;
      if (isAli(p.url) && !dock) {
        if (!nativePort || !same || attached) {
          const old = nativePort;
          const port = chrome.tabs.connect(p.id, { name: "hub-offer-view" });
          port.onDisconnect.addListener(() => {
            void chrome.runtime.lastError;
            if (nativePort === port) nativePort = null;
          });
          nativePort = port;
          old?.disconnect();
        }
      } else if (nativePort) {
        nativePort.disconnect();
        nativePort = null;
      }
      page = p;
      if (isAli(page.url)) {
        if (attached && loading && same) return;
        tab = "product";
        job = null;
        more = false;
        snap = null;
        if (sheet !== "settings") sheet = "";
        preview = null;
        $("light").innerHTML = "";
        return read();
      }
      if (snap?.s.platform === "1688") {
        snap = null;
        preview = null;
        $("light").innerHTML = "";
        if (sheet !== "settings") sheet = "";
      }
      ++sequence;
      loading = false;
      if (first || !snap && !sheet && !job && tab === "product") {
        if (/amazon\.co\.uk\/(s[?/]|gp\/search)/.test(page.url)) tab = "tasks";
        else if (/seller.*tiktok|shop\.tiktok\.com/.test(page.url)) tab = "data";
        else tab = "product";
      }
      render();
    }
    if (!dock) {
      chrome.tabs.onActivated.addListener(() => {
        hideSnapshot?.();
        sync().catch(error);
      });
      chrome.tabs.onUpdated.addListener((id, change) => {
        if (change.url || change.status === "complete") sync().catch(error);
      });
    }
    async function init() {
      const prefs = await chrome.storage.local.get([
        "hubPreselect",
        "hubOfferAutoOpen"
      ]);
      auto = prefs.hubPreselect !== false;
      expand = !!prefs.hubOfferAutoOpen;
      ready = true;
      await sync(true);
      if (!dock) {
        jobs = (await send("GET_AMAZON_CAPTURE_JOBS")).jobs;
        hover = (await send("crawlHub:read-tiktok-image-search-setting")).enabled;
        library = await getLibraryStatus();
        if (sheet === "settings") {
          syncPrefs();
          if ($("prefFolder")) $("prefFolder").innerHTML = folder();
        } else if (tab !== "product") render();
        else if (jobs.length)
          root.querySelector('[data-a="tab:tasks"]').insertAdjacentHTML(
            "beforeend",
            '<span class="count">' + jobs.length + "</span>"
          );
      }
    }
    chrome.storage.onChanged.addListener((c, area) => {
      if (area !== "local") return;
      if (c.hubOfferAutoOpen) expand = c.hubOfferAutoOpen.newValue === true;
      if (c.hubPreselect) auto = c.hubPreselect.newValue !== false;
      const setting = c["crawlHub.tiktokImageSearch.enabled.v1"];
      if (setting) hover = setting.newValue !== false;
      if (sheet === "settings" && (setting || c.hubPreselect || c.hubOfferAutoOpen))
        syncPrefs();
    });
    init().catch(error);
    return () => {
      if (!copying || page.url !== location.href) sync(true).catch(error);
    };
  }

  // fusion/panel/main.js
  startPanel(document);
})();

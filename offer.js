(() => {
  // fusion/planning.js
  function literal(text, key) {
    const match = new RegExp('"' + key + '"\\s*:\\s*([\\[{])').exec(text);
    if (!match) return;
    const start = match.index + match[0].length - 1;
    let quoted = false, depth = 0;
    for (let i = start; i < text.length && i - start < 4e6; i++) {
      const c = text[i];
      if (quoted && c === "\\") {
        i++;
        continue;
      }
      if (c === '"') quoted = !quoted;
      if (quoted) continue;
      if (c === "[" || c === "{") depth++;
      if ((c === "]" || c === "}") && !--depth) {
        try {
          return JSON.parse(text.slice(start, i + 1));
        } catch {
          return;
        }
      }
    }
  }
  function imageUrl(url2) {
    if (typeof url2 !== "string") return "";
    const value = url2.replace(/^\/\//, "https://");
    return /^https:\/\/(?:[\w-]+\.)*(?:alicdn\.com|1688\.com|taobaocdn\.com)\//i.test(
      value
    ) ? value : "";
  }
  function clean(value) {
    return typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
  }
  function readVariants(text) {
    const dims = literal(text, "skuProps"), map = literal(text, "skuInfoMap");
    if (!Array.isArray(dims) || !dims.length || !dims.every((d) => Array.isArray(d?.value)) || !map || Array.isArray(map))
      return;
    const rows = [];
    for (const [key, v] of Object.entries(map)) {
      if (!v || typeof v !== "object") return;
      const parts = (clean(v.specAttrs) || key).split(/&gt;|>/).map(clean);
      const matched = dims.map(
        (d, i) => d.value.filter((o) => clean(o?.name) === parts[i])
      );
      const unique2 = parts.length === dims.length && matched.every((m) => m.length === 1);
      const images = unique2 ? matched.map((m) => imageUrl(m[0].imageUrl)).filter(Boolean) : [];
      const price = clean(v.price), sale = clean(v.discountPrice);
      rows.push({
        name: parts.join(" / "),
        image: images[0] || "",
        price: sale || price,
        regular: sale && price && Number(sale) !== Number(price) ? price : "",
        zero: String(v.canBookCount) === "0"
      });
    }
    if (rows.length) return { names: dims.map((d) => clean(d.prop)), rows };
  }
  function table(sel) {
    return [...document.querySelector(sel)?.rows || []].map(
      (row2) => [...row2.cells].map((c) => c.innerText.trim().replace(/\s+/g, " "))
    );
  }
  function readPlanning() {
    const attributes = [];
    for (const cells of table(".attr-descriptions table")) {
      for (let i = 0; i + 1 < cells.length; i += 2)
        if (cells[i] && cells[i + 1]) attributes.push([cells[i], cells[i + 1]]);
    }
    let variants;
    for (const script of document.scripts) {
      if (script.src) continue;
      const text = script.textContent;
      if (!text.includes('"skuInfoMap"') || !text.includes('"skuProps"'))
        continue;
      const next = readVariants(text);
      if (!next) continue;
      if (variants) {
        variants = void 0;
        break;
      }
      variants = next;
    }
    return { attributes, pack: table(".offer-pack-info-list table"), variants };
  }

  // fusion/shared/constants.ts
  var EXTRACTOR_VERSION = "0.16.2";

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
  function cleanText(value) {
    if (value === null || value === void 0 || typeof value === "object") return "";
    return String(value ?? "").replace(/\u00a0/g, " ").replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, " ").trim();
  }
  function canonicalizeUrl(raw, baseUrl = typeof location !== "undefined" ? location.href : "https://detail.1688.com/") {
    if (!raw || raw.startsWith("data:") || raw.startsWith("blob:")) return "";
    try {
      const url2 = new URL(raw.replace(/^\/\//, "https://"), baseUrl);
      url2.hash = "";
      for (const key of [...url2.searchParams.keys()]) {
        if (RESIZE_PARAM_NAMES.has(key.toLowerCase()) || /^spm|^scene|^from|^wh|^quality|^format/i.test(key)) {
          url2.searchParams.delete(key);
        }
      }
      return url2.toString();
    } catch {
      return "";
    }
  }
  function upgradeImageUrl(raw) {
    const url2 = canonicalizeUrl(raw);
    if (!url2) return "";
    return url2.replace(/_\d+x\d+(?=\.[a-z0-9]+$)/i, "").replace(/_\.webp(?=\?|$)/i, "").replace(/_sum\.jpg(?=\?|$)/i, "").replace(/\?x-oss-process=[^&]+/i, "");
  }
  function inferMime(url2, fallback = "image/jpeg") {
    const path = url2.split("?")[0].toLowerCase();
    if (path.endsWith(".png")) return "image/png";
    if (path.endsWith(".webp")) return "image/webp";
    if (path.endsWith(".gif")) return "image/gif";
    if (path.endsWith(".avif")) return "image/avif";
    if (path.endsWith(".mp4")) return "video/mp4";
    if (path.endsWith(".webm")) return "video/webm";
    return fallback;
  }
  function inferExtension(url2, mime) {
    const path = url2.split("?")[0].toLowerCase();
    const match = path.match(/\.([a-z0-9]{2,5})$/);
    if (match) return match[1] === "jpeg" ? "jpg" : match[1];
    if (mime.includes("png")) return "png";
    if (mime.includes("webp")) return "webp";
    if (mime.includes("avif")) return "avif";
    if (mime.includes("webm")) return "webm";
    if (mime.includes("video")) return "mp4";
    return "jpg";
  }
  function dedupeAssets(assets) {
    const seen = /* @__PURE__ */ new Set();
    return assets.filter((asset) => {
      const key = asset.resolved_url || asset.source_url;
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  // fusion/shared/filename.ts
  function sanitizeFilename(value, fallback = "untitled") {
    const normalized = value.replace(/[<>:"/\\|?*\x00-\x1F]/g, " ").replace(/[. ]+$/g, "").replace(/\s+/g, " ").trim().slice(0, 100);
    return normalized || fallback;
  }
  function assetRelativeFilename(asset, index) {
    const extension = inferExtension(asset.resolved_url || asset.source_url, asset.mime);
    const group = asset.type === "video" ? "video" : `images/${asset.type}`;
    return `${group}/${asset.type}-${String(index + 1).padStart(2, "0")}.${extension}`;
  }

  // fusion/extractor.ts
  var PRODUCT_IMAGE_HOST_HINTS = ["alicdn.com", "1688.com", "taobaocdn.com"];
  var GALLERY_SELECTORS = [
    ".module-od-picture-gallery",
    ".od-gallery-list-wapper",
    ".od-picture-gallery-section",
    '[class*="picture-gallery"]'
  ];
  var DETAIL_SELECTORS = [
    "#offer-detail",
    "#detail",
    ".module-od-detail",
    ".module-od-detail-content",
    ".od-collapse-module",
    ".od-detail",
    ".detail-content",
    ".detail-description",
    '[class*="detail-content"]',
    '[class*="detail-description"]'
  ];
  var EXCLUDED_SELECTORS = [
    ".module-od-sku-selection",
    ".feature-item",
    ".expand-view-list",
    "#shopNavigation",
    ".od-shop-navigation",
    ".module-od-consign",
    ".module-od-recommend",
    '[class*="recommend"]',
    '[class*="service"]',
    '[class*="logo"]'
  ];
  var TITLE_SELECTORS = [
    ".module-od-title .title-content",
    ".module-od-title h1",
    ".title-content",
    '[data-testid*="title"]',
    '[class*="d-title"]',
    '[class*="product-title"]',
    '[class*="offer-title"]'
  ];
  function textOf(element) {
    return cleanText(element?.textContent ?? "");
  }
  function attr(element, names) {
    for (const name of names) {
      const value = element.getAttribute(name);
      if (value) return value;
    }
    return "";
  }
  function isProductMediaUrl(url2) {
    try {
      const parsed = new URL(url2, location.href);
      return PRODUCT_IMAGE_HOST_HINTS.some((hint) => parsed.hostname === hint || parsed.hostname.endsWith("." + hint)) || parsed.hostname === location.hostname;
    } catch {
      return false;
    }
  }
  function imageUrlFromElement(element) {
    const candidates = [
      attr(element, ["data-original", "data-large", "data-full", "data-src", "data-lazy-src", "data-image-url", "data-img"]),
      attr(element, ["srcset", "data-srcset"]).split(",")[0].trim().split(" ")[0],
      attr(element, ["src"]),
      attr(element, ["data-url"])
    ];
    return candidates.map((candidate) => canonicalizeUrl(candidate)).find(Boolean) ?? "";
  }
  function elementDimensions(element) {
    const image = element;
    const rect = element.getBoundingClientRect?.();
    const width2 = Number(image.naturalWidth || image.width || rect?.width || element.getAttribute("width") || 0);
    const height = Number(image.naturalHeight || image.height || rect?.height || element.getAttribute("height") || 0);
    return {
      width: Number.isFinite(width2) ? Math.round(width2) : 0,
      height: Number.isFinite(height) ? Math.round(height) : 0
    };
  }
  function isProductUrl(url2) {
    return isProductMediaUrl(url2) && !/\.svg(?:\?|$)/i.test(url2);
  }
  function isExcludedElement(element, root) {
    let current = element;
    while (current && current !== root) {
      const node = current;
      if (EXCLUDED_SELECTORS.some((selector) => node.matches(selector))) return true;
      current = current.parentElement;
    }
    return false;
  }
  function isRejectedByMediaRules(url2, dimensions, region) {
    if (!isProductUrl(url2)) return true;
    const lower = url2.toLowerCase();
    if (/(?:_sum\.jpg|_b\.(?:jpg|jpeg|png|webp)|_80x80|_60x60|_40x40|icon|logo|taobao|service|return)/i.test(lower)) return true;
    if (/(?:-\d{1,3}-\d{1,3}\.(?:jpg|jpeg|png|webp))(?:\?|$)/i.test(lower)) return true;
    if ((region === "detail" || region === "gallery") && dimensions.width > 0 && dimensions.height > 0 && Math.max(dimensions.width, dimensions.height) < 300) return true;
    return false;
  }
  function descendantElements(root) {
    const result = [];
    const visit = (container) => {
      for (const child of [...container.children]) {
        result.push(child);
        visit(child);
        if (child.shadowRoot) visit(child.shadowRoot);
      }
    };
    visit(root);
    return result;
  }
  function descendantImages(root) {
    return descendantElements(root).filter((element) => element.tagName === "IMG");
  }
  function findGalleryRoot() {
    for (const selector of GALLERY_SELECTORS) {
      const candidate = document.querySelector(selector);
      if (candidate && candidate.querySelector("img,video,source")) return candidate;
    }
    return void 0;
  }
  function exactTextElements(text) {
    return [...document.querySelectorAll("a,button,li,div,span,h1,h2,h3")].filter((element) => textOf(element) === text);
  }
  function findDetailAnchor() {
    const exactCandidates = exactTextElements("商品详情").filter((element) => {
      const descriptor = `${element.tagName} ${element.className} ${attr(element, ["role"])}`.toLowerCase();
      return /^(A|BUTTON|LI)$/.test(element.tagName) || /(tab|nav|anchor|menu|role="tab")/.test(descriptor);
    });
    if (exactCandidates[0]) return exactCandidates[0];
    const containing = [...document.querySelectorAll('a,button,li,[role="tab"],[class*="tab"],[class*="nav"]')].filter((element) => textOf(element).includes("商品详情")).sort((a, b) => textOf(a).length - textOf(b).length);
    return containing[0] ?? exactTextElements("商品详情")[0];
  }
  function detailScore(element) {
    if (element === document.body || element.id === "content") return -1e4;
    const classText = `${element.id} ${element.className}`.toLowerCase();
    const images = element.querySelectorAll("img").length;
    const videos = element.querySelectorAll("video").length;
    const detailHint = /(detail|description|desc|offer-detail)/i.test(classText) || Boolean(element.querySelector("v-detail-l")) || /商品详情/.test(textOf(element.querySelector(".collapse-header, h1"))) ? 1e3 : 0;
    return detailHint + images * 20 + videos * 10 - Math.min(element.textContent?.length ?? 0, 1e3) / 1e3;
  }
  function findDetailRoot() {
    const candidates = [];
    for (const selector of DETAIL_SELECTORS) candidates.push(...document.querySelectorAll(selector));
    for (const candidate of document.querySelectorAll(".od-collapse-module")) {
      const hasDetailHeading = /商品详情/.test(textOf(candidate.querySelector(".collapse-header, h1")));
      const hasDetailComponent = Boolean(candidate.querySelector("v-detail-l"));
      if (hasDetailHeading || hasDetailComponent) candidates.push(candidate);
    }
    const ranked = candidates.filter((candidate, index, all) => all.indexOf(candidate) === index).filter((candidate) => candidate !== document.body && candidate.id !== "content").sort((a, b) => detailScore(b) - detailScore(a));
    return ranked[0];
  }
  async function revealDetailRegion(root) {
    if (!root || typeof window === "undefined") return;
    if (typeof navigator !== "undefined" && /jsdom/i.test(navigator.userAgent)) return;
    const previousX = window.scrollX;
    const previousY = window.scrollY;
    try {
      try {
        root.scrollIntoView?.({ block: "center" });
      } catch {
      }
      await new Promise((resolve) => window.setTimeout(resolve, 300));
      try {
        const targetY = root.getBoundingClientRect().top + (window.scrollY || 0);
        window.scrollTo(0, Math.min(document.body.scrollHeight, targetY + 12e3));
      } catch {
      }
      await new Promise((resolve) => window.setTimeout(resolve, 900));
    } finally {
      try {
        window.scrollTo(previousX, previousY);
      } catch {
      }
    }
    await new Promise((resolve) => window.setTimeout(resolve, 150));
  }
  function collectBackgroundAssets(root, region) {
    if (region === "gallery") return [];
    const assets = [];
    for (const element of [root, ...descendantElements(root)]) {
      if (!(element instanceof HTMLElement) || isExcludedElement(element, root)) continue;
      const background = getComputedStyle(element).backgroundImage;
      const match = background.match(/url\(["']?(.*?)["']?\)/i);
      if (!match) continue;
      const url2 = canonicalizeUrl(match[1]);
      const dimensions = elementDimensions(element);
      if (isRejectedByMediaRules(url2, dimensions, region)) continue;
      assets.push({ url: url2, ...dimensions, mime: inferMime(url2), element, region, evidence: ["dom-region-background"] });
    }
    return assets;
  }
  function collectRegionImages(root, region) {
    if (!root) return [];
    const assets = [];
    const imageElements = descendantImages(root).filter((element) => {
      if (region === "detail") return true;
      return Boolean(element.closest(".od-gallery-list")) || element.matches("img.preview-img");
    });
    for (const element of imageElements) {
      if (isExcludedElement(element, root)) continue;
      const url2 = imageUrlFromElement(element);
      const dimensions = elementDimensions(element);
      if (isRejectedByMediaRules(url2, dimensions, region)) continue;
      assets.push({
        url: url2,
        ...dimensions,
        mime: inferMime(url2, element.currentSrc?.includes(".png") ? "image/png" : "image/jpeg"),
        element,
        region,
        sourceRegion: `${root.id} ${root.className}`.trim().slice(0, 160),
        evidence: [`dom-${region}-region`, element.hasAttribute("data-src") || element.hasAttribute("data-original") ? "lazy-attribute" : "loaded-src"]
      });
    }
    return assets.concat(collectBackgroundAssets(root, region));
  }
  function collectDetailImagesAfterAnchor(anchor) {
    if (!anchor) return [];
    const anchorTop = anchor.getBoundingClientRect().top + (window.scrollY || 0);
    const assets = [];
    for (const element of descendantImages(document.documentElement)) {
      if (isExcludedElement(element, document.body)) continue;
      const rect = element.getBoundingClientRect();
      const absoluteTop = rect.top + (window.scrollY || 0);
      if (absoluteTop + Math.max(rect.height, 1) < anchorTop - 120) continue;
      const url2 = imageUrlFromElement(element);
      const dimensions = elementDimensions(element);
      if (isRejectedByMediaRules(url2, dimensions, "detail")) continue;
      assets.push({ url: url2, ...dimensions, mime: inferMime(url2), element, region: "detail", evidence: ["detail-anchor-following-image"] });
    }
    return assets;
  }
  function collectGalleryVideos(root) {
    if (!root) return [];
    const result = [];
    for (const video of root.querySelectorAll("video")) {
      const sources = [video.currentSrc, video.src, ...[...video.querySelectorAll("source")].map((source) => attr(source, ["src", "data-src"]))];
      const posterUrl = canonicalizeUrl(video.poster);
      for (const raw of sources) {
        const url2 = canonicalizeUrl(raw);
        if (!url2 || !isProductMediaUrl(url2) && !/^https:\/\/cloud\.video\.taobao\.com\/play\//i.test(url2)) continue;
        if (!/\.(mp4|webm)(?:\?|$)/i.test(url2) && !video.querySelector('source[type="video/mp4"]')) continue;
        result.push({ url: url2, width: video.videoWidth, height: video.videoHeight, mime: inferMime(url2, "video/mp4"), element: video, region: "video", evidence: ["gallery-video"], posterUrl });
      }
    }
    return result;
  }
  function parseAttributes() {
    const entries = structuredAttributes();
    const seen = /* @__PURE__ */ new Set();
    entries.forEach((entry) => seen.add(`${entry.name}\0${entry.value}`));
    for (const row2 of [...document.querySelectorAll("table tr")]) {
      const cells = [...row2.querySelectorAll("th,td")].map(textOf).filter(Boolean);
      for (let index = 0; index + 1 < cells.length; index += 2) addAttribute(entries, seen, cells[index], cells[index + 1], "table");
    }
    for (const item of [...document.querySelectorAll("dl")]) {
      for (const term of [...item.querySelectorAll("dt")]) {
        const definition = term.nextElementSibling;
        if (definition) addAttribute(entries, seen, textOf(term), textOf(definition), "dl");
      }
    }
    return entries.slice(0, 200);
  }
  function addAttribute(entries, seen, name, value, source) {
    const key = `${name}\0${value}`;
    if (!name || !value || seen.has(key)) return;
    seen.add(key);
    entries.push({ name, value, source });
  }
  function parseSku() {
    const result = [];
    const seen = /* @__PURE__ */ new Set();
    for (const region of [...document.querySelectorAll('[class*="sku"], [class*="prop"], [class*="variant"], [class*="spec"]')]) {
      const featureItems = [...region.querySelectorAll(".feature-item")];
      for (const feature of featureItems) {
        const label = textOf(feature.querySelector(".feature-item-label h3, .feature-item-label"));
        const values = [...feature.querySelectorAll(".expand-view-item .item-label")].map((item) => cleanText(item.getAttribute("title") || item.textContent)).filter((value) => value && value.length < 100).filter((value, index, all) => all.indexOf(value) === index);
        if (!label || values.length === 0) continue;
        const key = `${label}\0${values.join("|")}`;
        if (seen.has(key)) continue;
        seen.add(key);
        result.push({ name: label, values: values.map((value) => ({ name: label, value })) });
      }
    }
    return result.slice(0, 50);
  }
  function parseWeightNumber(value) {
    const match = value.replace(/,/g, "").match(/\d+(?:\.\d+)?/);
    if (!match) return void 0;
    const weight = Number(match[0]);
    return Number.isFinite(weight) && weight >= 0 ? weight : void 0;
  }
  function formatWeight(weight) {
    return `${Number.isInteger(weight) ? weight : weight.toFixed(2).replace(/0+$/, "").replace(/\.$/, "")}g`;
  }
  function extractProductWeight() {
    const roots = [...document.querySelectorAll('.module-od-product-pack-info, [class*="product-pack-info"]')];
    const variants = [];
    const seen = /* @__PURE__ */ new Set();
    for (const root of roots) {
      for (const table2 of [...root.querySelectorAll("table")]) {
        const rows = [...table2.querySelectorAll("tr")];
        const headerIndex = rows.findIndex((row2) => [...row2.querySelectorAll("th,td")].some((cell) => /重量\s*[（(]?\s*g\s*[）)]?/i.test(textOf(cell))));
        if (headerIndex < 0) continue;
        const headers = [...rows[headerIndex].querySelectorAll("th,td")].map(textOf);
        const weightIndex = headers.findIndex((cell) => /重量\s*[（(]?\s*g\s*[）)]?/i.test(cell));
        if (weightIndex < 0) continue;
        for (const row2 of rows.slice(headerIndex + 1)) {
          const cells = [...row2.querySelectorAll("th,td")].map(textOf).filter(Boolean);
          const weight = parseWeightNumber(cells[weightIndex] ?? "");
          if (weight === void 0) continue;
          const name = weightIndex > 0 ? cells[0] : void 0;
          const key = `${name ?? ""}\0${weight}`;
          if (seen.has(key)) continue;
          seen.add(key);
          variants.push({ ...name ? { name } : {}, weight_g: weight });
        }
      }
    }
    if (variants.length === 0) {
      for (const root of roots) {
        const match = textOf(root).match(/重量\s*[（(]?\s*g\s*[）)]?\s*[:：]?\s*(\d+(?:\.\d+)?)/i);
        const weight = match ? parseWeightNumber(match[1]) : void 0;
        if (weight !== void 0) variants.push({ weight_g: weight });
      }
    }
    if (variants.length === 0) return void 0;
    const values = variants.map((variant) => variant.weight_g);
    const min = Math.min(...values);
    const max = Math.max(...values);
    return {
      display: min === max ? formatWeight(min) : `${formatWeight(min)} ~ ${formatWeight(max)}`,
      min_g: min,
      max_g: max,
      variants,
      source: "packaging-info"
    };
  }
  function extractTitle() {
    const meta = document.querySelector('meta[property="og:title"], meta[name="title"]')?.content;
    if (meta) return cleanText(meta);
    for (const selector of TITLE_SELECTORS) {
      const candidate = textOf(document.querySelector(selector));
      if (candidate.length >= 4 && candidate.length <= 300) return candidate;
    }
    const headings = [...document.querySelectorAll("h1")].map(textOf).filter((candidate) => candidate.length >= 4 && candidate.length <= 300).sort((a, b) => b.length - a.length);
    return headings[0] ?? cleanText(document.title.replace(/[-|].*$/, ""));
  }
  function extractCategory() {
    const shopSummary = [...document.querySelectorAll("*")].map(textOf).find((value) => /^主营[:：]/.test(value) && value.length < 100);
    return shopSummary ?? "";
  }
  function extractDescription() {
    const candidates = [...document.querySelectorAll('[class*="detail"], [class*="description"], [class*="desc"], [id*="detail"], [id*="description"]')].map(textOf).filter((value) => value.length > 40);
    return candidates.sort((a, b) => b.length - a.length)[0]?.slice(0, 5e4) ?? "";
  }
  function extractOfferId() {
    return location.pathname.match(/\/offer\/([^/.]+)/i)?.[1] ?? "";
  }
  function visibleShortTexts() {
    const values = [...document.querySelectorAll("body *")].filter((element) => element.children.length === 0 || textOf(element).length <= 80).filter((element) => {
      const rect = element.getBoundingClientRect?.();
      const isTestDom = typeof navigator !== "undefined" && /jsdom/i.test(navigator.userAgent);
      return isTestDom || !rect || rect.width > 0 && rect.height > 0;
    }).map(textOf).filter((value) => value.length >= 2 && value.length <= 120);
    return [...new Set(values)].sort((a, b) => a.length - b.length);
  }
  function moneyValue(value) {
    const parsed = Number(value.replace(/,/g, ""));
    return Number.isFinite(parsed) ? parsed : void 0;
  }
  var MONEY_PATTERN = /(?:¥|￥)\s*([\d,]+(?:\.\d+)?)/g;
  function moneyValues(value) {
    return [...value.matchAll(MONEY_PATTERN)].map((match) => moneyValue(match[1])).filter((amount) => amount !== void 0);
  }
  function formatMoney(amount) {
    return `¥${amount.toFixed(2)}`;
  }
  function priceFromElements(elements, source) {
    const rawParts = elements.map(textOf).filter(Boolean);
    const values = rawParts.flatMap(moneyValues).filter((value, index, all) => all.indexOf(value) === index);
    if (values.length === 0) return void 0;
    const min = Math.min(...values);
    const max = Math.max(...values);
    return {
      display: min === max ? formatMoney(min) : `${formatMoney(min)} ~ ${formatMoney(max)}`,
      raw_display: rawParts.join(" / "),
      min,
      max,
      currency: "CNY",
      source
    };
  }
  function blankPrice(source) {
    return { display: "", currency: "CNY", source };
  }
  function extractSalesInfo(mainPriceRoot, capturedAt) {
    const salesRoot = mainPriceRoot?.querySelector(".sold-count");
    const salesText = textOf(salesRoot);
    const metrics = {};
    const pattern = /(已售|全网销量)\s*([\d,.]+(?:万|亿)?\+?)\s*(个|件|支|套|箱|包|双|只|条|瓶|片|台|组|张)?/g;
    for (const match of salesText.matchAll(pattern)) {
      const kind = match[1] === "已售" ? "sold" : "network_sales";
      const rawValue = match[2];
      const unit = match[3];
      metrics[kind] = {
        display: `${match[1]}${rawValue}${unit ?? ""}`,
        raw_value: rawValue,
        ...unit ? { unit } : {},
        source: "main-price"
      };
    }
    return { ...metrics, captured_at: capturedAt };
  }
  function extractCommercialInfo(capturedAt) {
    const candidates = visibleShortTexts();
    const mainPriceRoot = document.querySelector("#mainPrice, .module-od-main-price");
    const allMainPriceElements = mainPriceRoot ? [...mainPriceRoot.querySelectorAll(".price-info")] : [];
    const promotionalElements = mainPriceRoot ? [...mainPriceRoot.querySelectorAll(".onhand-price .price-info")] : [];
    const standardElements = mainPriceRoot ? [...mainPriceRoot.querySelectorAll(".od-price-container:not(.od-price-container-onhand) .price-info")] : [];
    const fallbackStandardElements = allMainPriceElements.filter((element) => !element.closest(".onhand-price"));
    const price = priceFromElements(standardElements.length > 0 ? standardElements : fallbackStandardElements, "main-price") ?? blankPrice("main-price");
    const skuPrice = priceFromElements(
      [...document.querySelectorAll(".module-od-sku-selection .item-price-stock")],
      "sku-row"
    );
    const productWeight = extractProductWeight();
    const orderPattern = /(\d+(?:\.\d+)?)\s*(件|个|套|箱|包|双|只|条|瓶|片|台|组|张|支)?\s*起批/;
    const orderCandidate = candidates.find((value) => orderPattern.test(value));
    const orderMatch = orderCandidate?.match(orderPattern);
    const orderUnit = orderMatch?.[2] || "件";
    const shippingCandidate = candidates.find((value) => /运费\s*(?:¥|￥)\s*[\d,]+(?:\.\d+)?/.test(value)) ?? candidates.find((value) => {
      if (!/包邮/.test(value) || /首单|优惠|免运费|退货/.test(value)) return false;
      return /(?:送至|发货)|^(?:包邮|运费包邮)$/.test(value);
    });
    const shippingMatch = shippingCandidate?.match(/运费\s*(?:¥|￥)?\s*([\d,]+(?:\.\d+)?)\s*(起)?/);
    const shippingIsFree = shippingCandidate?.includes("包邮") ?? false;
    const shippingDisplay = shippingIsFree ? "包邮" : shippingMatch?.[0]?.replace(/^运费\s*/u, "") ?? "";
    const originCandidate = candidates.find((value) => /送至/.test(value) && /[\u4e00-\u9fff]{2,12}\s*送至/.test(value)) ?? candidates.find((value) => /发货地/.test(value));
    const originMatch = originCandidate?.match(/([\u4e00-\u9fff]{2,12})\s*送至/);
    const labelledOriginMatch = originCandidate?.match(/发货地\s*[:：]?\s*([^\s，,|｜]{2,20})/);
    const shippingOrigin = originMatch?.[1] ?? labelledOriginMatch?.[1] ?? "";
    return {
      price,
      ...productWeight ? { weight: productWeight } : {},
      ...skuPrice ? { sku_price: skuPrice } : {},
      minimum_order: {
        display: orderMatch?.[0] ?? "",
        ...orderMatch ? { value: Number(orderMatch[1]), unit: orderUnit } : {},
        source: "page-display"
      },
      shipping_origin: {
        display: shippingOrigin,
        source: "page-display"
      },
      shipping: {
        display: shippingDisplay,
        ...shippingIsFree ? { fee_min: 0 } : shippingMatch ? { fee_min: moneyValue(shippingMatch[1]) } : {},
        currency: "CNY",
        source: "page-display"
      },
      sales: extractSalesInfo(mainPriceRoot, capturedAt)
    };
  }
  function structuredDataObjects() {
    const result = [];
    for (const script of [...document.querySelectorAll('script[type="application/ld+json"]')]) {
      try {
        result.push(JSON.parse(script.textContent ?? ""));
      } catch {
      }
    }
    return result;
  }
  function structuredAttributes() {
    const entries = [];
    const seen = /* @__PURE__ */ new Set();
    const walk = (value, depth) => {
      if (depth > 10 || value === null || value === void 0) return;
      if (Array.isArray(value)) {
        value.forEach((item) => walk(item, depth + 1));
        return;
      }
      if (typeof value !== "object") return;
      const record = value;
      const name = cleanText(record.name ?? record.propertyID ?? record.propertyName);
      const attributeValue = cleanText(record.value ?? record.valueName ?? record.attributeValue);
      if (name && attributeValue && name.length < 100 && attributeValue.length < 500) addAttribute(entries, seen, name, attributeValue, "structured-data");
      Object.values(record).forEach((child) => walk(child, depth + 1));
    };
    structuredDataObjects().forEach((value) => walk(value, 0));
    return entries.slice(0, 200);
  }
  function toAssetRecords(rawAssets, typeOverride) {
    const records = [];
    const seen = /* @__PURE__ */ new Set();
    for (const raw of rawAssets) {
      const sourceUrl = canonicalizeUrl(raw.url);
      const resolvedUrl = raw.mime.startsWith("video/") ? sourceUrl : upgradeImageUrl(sourceUrl);
      if (!resolvedUrl || seen.has(resolvedUrl)) continue;
      seen.add(resolvedUrl);
      const type = typeOverride ?? (raw.region === "detail" ? "detail" : raw.region === "gallery" ? "main" : "unknown");
      const confidence = type === "detail" ? 0.95 : 0.92;
      const evidence = [...raw.evidence, raw.region === "detail" ? "detail-region-only" : "gallery-region-only"];
      const filename = assetRelativeFilename({ asset_id: "", type, source_url: sourceUrl, resolved_url: resolvedUrl, width: raw.width, height: raw.height, mime: raw.mime, filename: "", selected: true, confidence, evidence }, records.length);
      records.push({ asset_id: `${type}-${records.length + 1}-${hashString(resolvedUrl)}`, type, source_url: sourceUrl, resolved_url: resolvedUrl, width: raw.width, height: raw.height, mime: raw.mime, filename, selected: true, confidence, evidence, source_region: raw.sourceRegion, poster_url: raw.posterUrl });
    }
    return dedupeAssets(records);
  }
  function hashString(value) {
    let hash = 2166136261;
    for (let index = 0; index < value.length; index += 1) {
      hash ^= value.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(16);
  }
  async function resolveMissingSizes(detail) {
    const pending = detail.filter((a) => (!a.width || !a.height) && /^https:\/\/([\w-]+\.)*alicdn\.com\//i.test(a.resolved_url));
    const deadline = Date.now() + 3500;
    async function worker() {
      while (pending.length && Date.now() < deadline) {
        const asset = pending.shift();
        await new Promise((done) => {
          const image = new Image();
          const finish = () => {
            clearTimeout(timer);
            image.onload = image.onerror = null;
            if (image.naturalWidth && image.naturalHeight) {
              asset.width = image.naturalWidth;
              asset.height = image.naturalHeight;
            }
            done();
          };
          const timer = setTimeout(finish, deadline - Date.now());
          image.onload = image.onerror = finish;
          image.referrerPolicy = "no-referrer";
          image.src = asset.resolved_url;
        });
      }
    }
    await Promise.all(Array.from({ length: Math.min(5, pending.length) }, worker));
  }
  async function extractProductSnapshot(reveal = true) {
    const galleryRoot = findGalleryRoot();
    const detailAnchor = findDetailAnchor();
    const detailRoot = findDetailRoot();
    if (reveal) await revealDetailRegion(detailRoot ?? detailAnchor);
    const main = toAssetRecords(collectRegionImages(galleryRoot, "gallery"));
    const detailRootAssets = collectRegionImages(detailRoot, "detail");
    const detail = toAssetRecords(detailRootAssets.length > 0 ? detailRootAssets : collectDetailImagesAfterAnchor(detailAnchor));
    const video = toAssetRecords(collectGalleryVideos(galleryRoot), "video");
    if (!reveal) await resolveMissingSizes(detail);
    const capturedAt = (/* @__PURE__ */ new Date()).toISOString();
    const warnings = [];
    if (!galleryRoot) warnings.push("main-gallery-region-not-found");
    if (!detailAnchor && !detailRoot) warnings.push("detail-region-not-found");
    if (detail.length === 0) warnings.push("detail-images-not-found");
    if (!video.length && galleryRoot?.querySelector("video")) warnings.push("检测到播放器，未取得可下载视频。请播放后重新识别。");
    if (!extractTitle()) warnings.push("product-title-not-found");
    return {
      platform: "1688",
      offer_id: extractOfferId(),
      source_url: location.href,
      title_cn: extractTitle(),
      category_cn: extractCategory(),
      description_cn: extractDescription(),
      attributes: parseAttributes(),
      sku: parseSku(),
      commercial: extractCommercialInfo(capturedAt),
      assets: { main, sku: [], detail, unknown: [], video },
      captured_at: capturedAt,
      extractor_version: EXTRACTOR_VERSION,
      warnings
    };
  }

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

  // panel.css
  var panel_default = `\r
*{box-sizing:border-box}body{margin:0;font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei",sans-serif;color:#192337;background:#f3f5f8;--blue:#0969ec;--muted:#667488;--line:#e3e8ef;--soft:#eef5ff;--red:#c23f27}button,select,input{font:inherit;color:inherit}button,select{cursor:pointer}button{background:transparent;border:0;display:inline-flex;align-items:center;justify-content:center;gap:6px;border-radius:9px;padding:7px 10px;transition:background .14s,box-shadow .14s,transform .14s}button:hover{background:#e7edf5}button:active{transform:scale(.98)}button:disabled{opacity:.42;cursor:default;transform:none}button:focus-visible,select:focus-visible,input:focus-visible{outline:3px solid #70b5ff;outline-offset:1px}svg,img{display:block;flex-shrink:0}img{width:100%;height:auto;object-fit:cover;border-radius:inherit}input{min-width:0;padding:10px;width:100%;border:1px solid var(--line);border-radius:10px}input[type=checkbox]{width:auto;accent-color:var(--blue)}select{max-width:100%;border:1px solid #d9dfe7;border-radius:9px;background:white;padding:7px}p,h1,h2,h3,h4{margin:0}b,strong,h2,h3,h4{font-weight:600}h2{font-size:19px;letter-spacing:-.45px}h3{font-size:15px}small,.small{font-size:12px;color:var(--muted)}.muted{color:var(--muted)}.row,.spread,.nav,header,footer,.bar,.stack{display:flex;align-items:center;gap:9px}.spread,header,footer,.bar{justify-content:space-between}.grow{flex:1;min-width:0}.stack{align-items:stretch;flex-direction:column;gap:13px}.ellipsis{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.tag,.pill{padding:3px 7px;border-radius:6px;font-size:12px;background:#edf2f8;color:#506078;display:inline-flex;align-items:center;gap:5px;white-space:nowrap}.green{color:#087859;background:#e5f6ef}.orange{background:#fff1e4;color:#a75107}.blue,.link{color:var(--blue)}.link{padding:5px;font-size:13px}.link:hover,.secondary{background:var(--soft)}.primary,.secondary,.outline,.dark{min-height:40px;padding:9px 14px;font-weight:600;border-radius:11px}.primary{background:var(--blue);color:white;box-shadow:0 2px 4px #0066ff18}.primary:hover{background:#0059d6}.secondary{color:#075ed6}.secondary:hover{background:#dfeeff}.outline{border:1px solid #dbe1e9;background:white}.dark{background:#1a2536;color:white}.dark:hover{background:#354257}.danger{color:var(--red)}.full{width:100%}.ico{padding:7px;color:#4f6178}.line{height:1px;background:var(--line)}.box{padding:14px;border-radius:14px;background:white;border:1px solid var(--line)}.note{background:#edf5ff;color:#205890;font-size:13px;padding:11px 13px;border-radius:11px}.warn{background:#fff4e4;color:#8e500d}.bad{background:#fff0ec;color:var(--red)}.positive{background:#e9f9f1;color:#0b7652}.tiny{width:44px;height:44px;border-radius:9px}.squeeze{gap:4px}\r
body{height:100dvh;display:flex;flex-direction:column;overflow:hidden}.bar{min-height:56px;padding:9px 18px;background:#e8ecf2;border-bottom:1px solid #d8dfe7;gap:15px}.bar select{font-size:13px;font-weight:500}.traffic i{width:10px;height:10px;border-radius:50%;background:#f3776e}.traffic i:nth-child(2){background:#f4bd50}.traffic i:last-child{background:#65c677}.address{font:13px "Segoe UI",sans-serif;display:flex;align-items:center;gap:9px;min-width:0;padding:8px 14px;background:#f7f9fc;color:#627187;border-radius:10px;flex:1}.bar .tag{background:#dbe5f5;color:#405c88}.bar .ico{padding:2px}.brand svg{width:34px;height:34px}.bar .brand svg{width:28px;height:28px}main{flex:1;min-height:0;display:flex;position:relative}#web{flex:1;min-width:0;overflow:auto;background:white;position:relative}#site{max-width:1180px;margin:auto;padding:0 clamp(22px,4vw,72px) 64px}.storebar{padding:23px 0;border-bottom:1px solid #eee}.storebar strong{color:#f15b22;font:bold italic 32px Arial;letter-spacing:-2px}.storebar .shop{border-left:1px solid #e4e4e4;padding-left:17px;margin-left:9px}.crumb{margin:23px 0;color:#848385;font-size:13px}.product{display:grid;grid-template-columns:1.13fr 1fr;gap:clamp(24px,3vw,46px)}.hero{position:relative;border-radius:17px;overflow:hidden;cursor:zoom-in;background:#e9e4da}.hero>.tag{position:absolute;bottom:14px;right:14px;border-radius:20px;background:#14151577;color:white;padding:4px 12px}.hero .primary{position:absolute;top:14px;right:14px}.thumbs{display:grid;grid-template-columns:repeat(5,1fr);gap:9px;margin-top:12px}.thumbs button,.photo{padding:0;overflow:hidden;border-radius:11px}.thumbs button.on{outline:2px solid #fb6728;outline-offset:2px}.buy{display:flex;flex-direction:column;gap:19px}.buy h1{font-size:clamp(19px,1.52vw,25px);line-height:1.48;letter-spacing:-.5px}.price{background:linear-gradient(100deg,#fff2e7,#fff8f1);padding:16px;border-radius:13px;color:#e35313}.price strong{font:600 29px "Segoe UI"}.price small{color:#ae6444}.tier{margin-top:7px;display:flex;justify-content:space-between}.buy label{color:#828081;min-width:48px;font-size:13px}.buy .choice{border:1px solid var(--line);padding:6px 11px;gap:6px}.choice.on{border-color:#ed6726;color:#d34a0d;background:#fff8ef}.dot{width:15px;height:15px;border-radius:50%;border:1px solid #0001}.flexwrap{flex-wrap:wrap}.detail{margin-top:37px;border-top:1px solid #eee;padding-top:19px}.detail img{margin:0 auto 8px;width:80%;max-width:660px}.storecards{display:grid;grid-template-columns:repeat(auto-fit,minmax(184px,1fr));gap:17px;margin-top:20px}.storecards section{position:relative}.storecards img{cursor:pointer;border-radius:14px;margin-bottom:10px}.storecards .row{gap:4px;margin-top:8px}.storecards .primary{min-height:35px;padding:6px 10px}.sample{display:grid;grid-template-columns:1.3fr .9fr .8fr .7fr;gap:12px;align-items:center;padding:15px 10px;border-bottom:1px solid var(--line)}.sample:first-child{background:#f4f6fa}\r
aside{position:relative;width:clamp(386px,30vw,444px);display:flex;flex-direction:column;background:#f6f8fb;border-left:1px solid #d8dfe8;box-shadow:-5px 0 22px #1a365508;overflow:hidden;flex-shrink:0}header{padding:17px 18px 12px;background:white}.brand{font:650 20px 'Segoe UI',sans-serif;letter-spacing:-.7px}.nav{background:white;padding:0 14px;gap:3px;border-bottom:1px solid var(--line)}.nav button{position:relative;border-radius:0;flex:1;padding:10px 2px 13px;color:#687589;font-weight:500}.nav button:hover{background:#f8fafc}.nav .active{color:var(--blue);font-weight:600}.nav .active:after{content:'';position:absolute;bottom:-1px;left:12%;right:12%;height:3px;border-radius:4px;background:#0874ff}.count{font-size:11px;color:#0969ec;background:#e9f2ff;padding:1px 5px;border-radius:9px}.scroll{overflow:auto;flex:1;min-height:0;padding:16px;scrollbar-width:thin;scrollbar-color:#dce2eb transparent}.scroll>.stack{gap:16px}.snapshot .tiny{width:67px;height:67px;border-radius:11px}.snapshot b{font-size:15px}.snapshot .spread{margin-bottom:11px}.headline{font:650 18px "Segoe UI";color:#1d2738}.snapshot .secondary{padding:9px}.snapshot .tag{color:#0866dc;background:#e7f2ff}.snapshot .fast{background:#eaf3ff;color:#075fdb}.quick{padding:11px 13px;background:linear-gradient(108deg,#edf6ff,#e6f0ff);border:1px solid #d9e9ff;color:#0c60cf;border-radius:13px;font-size:15px;font-weight:600}.quick small{font-weight:400;color:#4d6b94;font-size:12px}.quick:hover{box-shadow:inset 0 0 0 1px #679bf2;background:#e8f2ff}.tilegrid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:8px}.tile{aspect-ratio:1;position:relative;min-width:0;border-radius:11px;background:#e6eaf0}.tile .photo{width:100%;height:100%;position:relative}.tile .photo img{height:100%}.tile .photo:after{content:'';position:absolute;inset:0;border:1px solid #0001;border-radius:inherit}.tile.sel .photo:after{border:2px solid var(--blue);box-shadow:inset 0 0 0 1.5px #fff}.check{position:absolute;top:6px;right:6px;border:1.4px solid #fff;background:#14274b2b;box-shadow:0 1px 3px #0002;border-radius:50%;color:white;width:19px;height:19px;display:grid;place-items:center}.sel .check{background:var(--blue)}.tile .zoom{position:absolute;bottom:5px;left:5px;background:#101e30a8;color:white;opacity:0;padding:4px;border-radius:7px}.tile:hover .zoom,.tile:focus-within .zoom,.zoom:focus-visible{opacity:1}.tile:hover .photo img{filter:brightness(.93)}.tile .play{position:absolute;left:35%;top:35%;color:white;background:#0006;border-radius:50%;padding:4px}.tile .why{position:absolute;bottom:1px;width:100%;background:#2e271dbd;color:white;font-size:11px;padding:2px 0}.tile:has(.why) .zoom{bottom:22px}.tilegrid.sus{grid-template-columns:repeat(3,1fr)}.sel .check svg{stroke-width:2.8}.group .spread{min-height:26px}.group h3 span{font-size:12px;color:#738096;margin-left:6px;font-weight:400}.group .link{padding:2px 3px}.suspect{display:flex;justify-content:space-between;border:1px solid #e2e5ea;border-radius:10px;background:#fff;padding:10px;font-size:13px}.wrap{word-break:break-word}footer{padding:14px 17px 17px;border-top:1px solid var(--line);background:white;box-shadow:0 -4px 21px #1e2a4504;flex-shrink:0}footer .primary{min-width:48%}.sheet{position:absolute;inset:0;background:#1d2d473b;z-index:4;display:flex;align-items:flex-end}.sheet>article{max-height:97%;width:100%;background:white;display:flex;flex-direction:column;border-radius:21px 21px 0 0;box-shadow:0 -7px 32px #0c254527;animation:enter .2s ease-out}.sheet header{border-bottom:1px solid var(--line);border-radius:21px 21px 0 0}.sheet .scroll{flex:auto;padding:17px}.sheet .stack{gap:15px}.tile .photo img{background:#eef2f6}.sheet .tilegrid{gap:7px}.sheet .box{background:#f7f9fc}.sheet .option{text-align:left;justify-content:flex-start;padding:15px 12px;border:1px solid #dae3ef;border-radius:13px}.sheet .option svg{color:var(--blue)}.mid{display:flex;justify-content:center;align-items:center;gap:10px;padding:20px}.empty{text-align:center;display:grid;justify-items:center;gap:13px;padding:42px 15px;color:var(--muted)}.empty h3{color:#24334c;font-size:17px}.empty>.ic{color:#91a3bc}.empty p{max-width:275px}.spin{display:inline-block;width:22px;height:22px;border:2.5px solid #d0e1fd;border-top-color:var(--blue);border-radius:50%;animation:turn .75s linear infinite}.meter{height:6px;border-radius:5px;background:#dde7f5;overflow:hidden}.meter div{height:100%;background:var(--blue);transition:width .18s}.job{padding:11px}.job .tiny{width:56px;height:56px}.job .row{gap:7px}.job .outline{font-size:13px;padding:6px 10px;min-height:32px}.job button{font-size:13px}.taskbtn{padding:10px;justify-content:flex-start;text-align:left}.toast{position:absolute;bottom:85px;left:15px;right:15px;z-index:12;border-radius:13px;padding:13px 15px;background:#172438f5;color:white;box-shadow:0 5px 25px #0f273521}.toast .link,.toast .ico{color:white}.toast button:hover{background:#ffffff20}.toast .meter{margin-top:9px;background:#50607c}.toast .meter div{background:#72b7ff}\r
#light:not(:empty){position:fixed;inset:0;background:#0b1426d9;backdrop-filter:blur(9px);z-index:22;display:grid;place-items:center;padding:16px}.viewer{max-width:100%;width:min(75vh,660px);color:white}.viewer img{max-height:70vh;object-fit:contain;border-radius:15px}.viewer button:not(.primary){background:#ffffff20;color:white}.viewer button:hover{background:#ffffff36}.viewer .spread{margin:10px 0}.viewer .frame{position:relative;touch-action:none;user-select:none;cursor:crosshair}.region{position:absolute;border:2px solid white;background:#0869ff19;box-shadow:0 0 0 900px #0005;pointer-events:none}.frame{overflow:hidden;border-radius:15px;width:fit-content;margin:auto}#find:not(:empty){position:absolute;left:13px;top:12px;bottom:13px;width:min(570px,calc(100% - 440px));background:#fff;border:1px solid #e3e8f1;box-shadow:0 8px 50px #18274337;border-radius:19px;z-index:5;display:flex;flex-direction:column;overflow:hidden}#find.mini:not(:empty){bottom:auto;width:auto}#find .storecards{grid-template-columns:repeat(2,minmax(0,1fr));margin:0}.offer{display:block;text-align:left;padding:8px;border:1px solid var(--line);border-radius:14px}.offer strong{font-size:18px;color:#d34e19}.offer small{display:block}.offer .tiny{width:42px}.offer img{aspect-ratio:1}.resultbar{padding:12px 14px;background:#f6f8fc}.busy{opacity:.7}.bgwhite{background:white}.hidden{display:none!important}.hint{font-size:12px;color:#617189}.sample.pick{cursor:crosshair}.sample.pick:hover{outline:2px solid var(--blue)}@keyframes turn{to{transform:rotate(360deg)}}@keyframes enter{from{transform:translateY(10px);opacity:.5}}\r
@media(max-width:1110px){.product{grid-template-columns:1fr}.buy{gap:12px}.gallery{max-width:480px}.traffic{display:none}.bar{gap:7px}#site{padding:0 22px 36px}.shop small{display:none}}\r
@media(max-width:810px){.address,.bar .tag,#web{display:none}.bar{padding:8px 10px;min-height:49px}.bar select{max-width:40vw;font-size:12px}.bar .brand{display:none}aside{width:100%;max-width:490px;margin:auto;height:100%}#find:not(:empty){width:calc(100% - 26px)}body.peek #web{display:block}body.peek aside{display:none}.tile .zoom{opacity:.94}.bar .ico{margin-left:auto}#site{padding-inline:15px}.snapshot .tiny{width:55px;height:55px}}\r
@media(max-width:370px){.scroll,.sheet .scroll{padding:12px}.nav{padding:0 7px}.nav button{gap:4px}.bar{gap:4px}.bar select{max-width:39vw}.nav .ic{width:14px}.small,small{font-size:11px}.quick{padding:9px}.tilegrid{gap:6px}.tile .why{font-size:10px}footer{padding:12px}.snapshot .tiny{width:47px;height:47px}}\r
@media(max-height:760px){header{padding:10px 15px 8px}.scroll>.stack{gap:12px}.scroll{padding:13px 15px}.bar{min-height:46px;padding-block:6px}.sheet .tilegrid{grid-template-columns:repeat(4,1fr)}.box{padding:11px}.nav button{padding:8px 1px 10px}.sheet .stack{gap:11px}footer{padding-block:11px}.sheet .scroll{padding-block:13px}}\r
\r
.tile{display:flex}.tile .photo{background:#e9edf2}.tile .photo img{object-fit:contain}.tile .photo:has(.why) img{background:#e1e4e8}\r
.sheet footer{gap:6px}.sheet header{padding-top:14px}\r
.viewer .frame img{width:auto;max-width:100%;margin:auto}\r
.tile .zoom:hover{background:#095ec7}\r
.sideHint{display:none}\r
@media(max-width:810px){.sideHint{display:inline;font-size:11px;font-weight:500;background:#e7f1ff;color:#075dbd;letter-spacing:0;border-radius:5px;padding:2px 4px}.bar .ico{padding:4px}.bar select{max-width:43%}.bar .brand{display:none}header .row{gap:6px}header .ico{padding:5px}.viewer .frame img{max-height:62vh}}\r
@media(max-width:345px){header .brand{font-size:17px}.brand svg{width:28px;height:28px}.nav button{font-size:13px}}\r
#msg:not(:empty){order:4;background:#f6f8fb;flex-shrink:0;padding:0 12px 9px}#msg .toast{position:relative;inset:auto;padding:9px 13px;font-size:13px;box-shadow:none}.sheet ~ #msg:not(:empty){position:absolute;z-index:8;top:4px;left:0;right:0;background:transparent;pointer-events:none}.sheet ~ #msg button{pointer-events:auto}#msg .spread>span{min-width:0;overflow-wrap:anywhere}.sheet .hint{overflow-wrap:anywhere}.tag{align-self:center}.viewer .frame{max-width:100%}.offer .price{display:inline}.sheet .tile .zoom{z-index:1}button.photo{display:flex}.viewer img{background:#202830}.tile .zoom{transition:opacity .12s}.tile .zoom:hover{opacity:1}\r
\r
aside{width:100%;max-width:none;border:none;height:100%;margin:0}#side{display:flex}.brand{display:flex!important}.tile .zoom{opacity:.88} .tile img{height:100%} .viewer{width:100%}.viewer img{max-height:73vh}.frame{overflow:auto} .stack>*{overflow-wrap:anywhere}.snapshot .row .grow{min-width:0}.snapshot b{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}.sheet header{flex-shrink:0}.scroll{overflow-x:hidden}.job{overflow-wrap:anywhere}.viewer video{width:100%} .tile .photo img{object-fit:contain}.viewer .frame.large img{width:100%;height:auto;max-height:none}.viewer .frame.large{max-height:70vh}\r
.tile:not(.sel) .check svg{visibility:hidden}
.offer-actions{display:grid;grid-template-columns:minmax(0,1fr);gap:7px;padding:10px 15px 13px}
.offer-actions>.row>*{flex:1;min-width:0;padding:10px 5px;white-space:nowrap}
.offer-actions .spread{gap:3px}
.offer-actions .link{padding:4px 1px;font-size:12px}
.offer-actions small{font-size:11px;text-align:center}
#count{white-space:nowrap;font-size:13px;font-weight:600}
#sus[hidden]{display:none}
@media(max-width:365px){.offer-actions{padding-inline:10px}.offer-actions .spread>.row{gap:5px}.offer-actions .spread{flex-wrap:wrap}.offer-actions>.row>*{font-size:13px}}\r
button.prefSwitch{position:relative;flex:0 0 44px;height:26px;border:0;border-radius:20px;padding:0;background:#c7cfda;transition:background .18s}
button.prefSwitch[aria-checked=true]{background:#126af4}
.prefSwitch:after{content:"";position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:50%;background:#fff;box-shadow:0 1px 3px #0003;transition:transform .18s}
.prefSwitch[aria-checked=true]:after{transform:translateX(18px)}
button.prefSwitch:disabled{opacity:1}
#saved{display:inline;color:#087b55;font-size:12px}
#cardStatus:empty{display:none}
#cardStatus{font-weight:600;color:#087b55}
#cardStatus[data-kind=failed]{color:#ab490d}
#cardStatus[data-kind=busy]{color:#126af4}
#cardStatus[data-kind=busy]:before{content:"";display:inline-block;width:10px;height:10px;border:2px solid #aecaff;border-top-color:#126af4;border-radius:50%;animation:hubspin .8s linear infinite;vertical-align:middle;margin-right:6px}
@keyframes hubspin{to{transform:rotate(360deg)}}
@media(prefers-reduced-motion:reduce){.prefSwitch,.prefSwitch:after,#cardStatus:before{transition:none!important;animation:none!important}}\r
.sheet>article{animation:none}
.prefSwitch:focus-visible{outline:2px solid #4599ff;outline-offset:3px}\r
#cardStatus[data-kind=partial]{color:#965008}.offer-actions [data-a=card]{font-size:13px;padding-inline:2px}\r
`;

  // fusion/offer.js
  var offerId = () => location.pathname.match(/^\/offer\/(\d+)\.html$/)?.[1];
  if (offerId() && !globalThis.__hubOffer) {
    globalThis.__hubOffer = true;
    install();
  }
  function install() {
    let id = offerId(), cached, cardState, picks, opened = false, mounted, native, optIn = false;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    function get(force = false) {
      if (!cached || force) {
        const key = id, previous = cached;
        const next = (async () => {
          if (!force) {
            for (let i = 0; i < 12 && key === offerId(); i++) {
              if (document.querySelector(".od-gallery-list img,img.preview-img") && document.querySelector(
                "v-detail-l,#detail img,#offer-detail img,.detail-content img,.od-detail img"
              ))
                break;
              await wait(150);
            }
          }
          if (key !== offerId()) throw Error("已换商品");
          let s = await extractProductSnapshot(force);
          if (!force && (!s.assets.main.length || !s.assets.detail.length)) {
            await wait(950);
            if (key !== offerId()) throw Error("已换商品");
            s = await extractProductSnapshot(false);
          }
          if (s.offer_id !== key || key !== offerId()) throw Error("已换商品");
          if (!s.assets.main.length && !s.assets.detail.length)
            throw Error("没有识别到图片，请展开商品详情后重试");
          if (force && cached === next) {
            picks = void 0;
            mark(key, null);
          }
          let planning;
          try {
            planning = readPlanning();
          } catch {
          }
          return { snapshot: s, planning };
        })();
        cached = next;
        next.catch(() => {
          if (cached === next) cached = force ? previous : null;
        });
      }
      return cached.then(({ snapshot, planning }) => ({
        planning,
        ok: true,
        snapshot,
        selected: picks,
        cardState
      }));
    }
    const host = document.createElement("div");
    host.id = "crawlhub-offer";
    host.style.cssText = "all:initial!important;position:fixed!important;z-index:2147483630!important;right:0!important;top:0!important";
    const root = host.attachShadow({ mode: "closed" });
    root.innerHTML = `<style>
 #launch{position:fixed;right:12px;top:40%;padding:3px;width:45px;height:45px;background:white;border:0;box-shadow:0 3px 16px #10377640;border-radius:14px;cursor:pointer;transition:transform .16s}
 #launch:hover,#launch:focus-visible{transform:scale(1.08)}
 #launch:hover:before{content:'打开 CrawlHub';position:absolute;right:52px;top:7px;font:13px/30px sans-serif;white-space:nowrap;background:#182945;color:white;padding:0 10px;border-radius:8px}
 #launch{touch-action:none;user-select:none}
 #launch.drag{cursor:grabbing;transition:none;transform:none}
 #launch.drag:before{display:none}
 #launch[data-state]:after{content:"";position:absolute;right:0;top:0;width:11px;height:11px;border-radius:50%;border:2px solid white;background:#e18925}
 #launch[data-state=done]:after{background:#12ac68}
 #launch[data-state=busy]:after{background:#147af6;animation:pulse .8s infinite alternate}
 @keyframes pulse{to{opacity:.3}}
 #dock{position:fixed;right:0;top:0;width:min(390px,100vw);height:100dvh;box-shadow:-4px 0 22px #12274318}
 [hidden]{display:none!important}
 </style><button id="launch" aria-label="打开 CrawlHub 商品素材">${logo}</button><div id="dock" hidden></div>`;
    const launch = root.getElementById("launch"), wrap = root.getElementById("dock");
    const margin = new CSSStyleSheet();
    let position, drag, moved = false;
    const limit = (v, max) => Math.max(0, Math.min(v, max));
    function reposition() {
      if (!position) return;
      launch.style.right = "auto";
      launch.style.left = Math.round(position.x * Math.max(0, innerWidth - 45)) + "px";
      launch.style.top = Math.round(position.y * Math.max(0, innerHeight - 45)) + "px";
    }
    window.addEventListener("resize", reposition);
    launch.addEventListener("pointerdown", (e) => {
      if (!e.isTrusted || e.button !== 0 || !e.isPrimary) return;
      moved = false;
      drag = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        left: launch.offsetLeft,
        top: launch.offsetTop
      };
      launch.setPointerCapture(e.pointerId);
    });
    launch.addEventListener("pointermove", (e) => {
      if (!e.isTrusted || drag?.id !== e.pointerId) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!moved && Math.hypot(dx, dy) < 5) return;
      moved = true;
      launch.classList.add("drag");
      position = {
        x: limit((drag.left + dx) / Math.max(1, innerWidth - 45), 1),
        y: limit((drag.top + dy) / Math.max(1, innerHeight - 45), 1)
      };
      reposition();
    });
    launch.addEventListener("lostpointercapture", (e) => {
      if (!e.isTrusted || drag?.id !== e.pointerId) return;
      drag = null;
      launch.classList.remove("drag");
      if (moved)
        chrome.storage.local.set({ hubLogoPosition: position }).catch(() => {
          launch.title = "位置未能保存";
        });
    });
    function mark(key, state) {
      if (key !== id) return;
      cardState = state;
      if (state) launch.dataset.state = state.kind;
      else delete launch.dataset.state;
      launch.title = state?.text || "拖动可调整位置";
    }
    margin.replaceSync(
      "@media(min-width:800px){html{margin-right:390px!important}}"
    );
    function place() {
      const visible = !!id && !native;
      launch.hidden = !visible || opened;
      wrap.hidden = !visible || !opened;
      if (!wrap.hidden) {
        if (!document.adoptedStyleSheets.includes(margin))
          document.adoptedStyleSheets.push(margin);
        if (!mounted) {
          const shell = wrap.attachShadow({ mode: "closed" });
          const css = new CSSStyleSheet();
          css.replaceSync(
            panel_default.replaceAll("body{", ".hub-body{") + " .hub-body{width:100%;text-align:left;letter-spacing:normal} #light:not(:empty){position:absolute} .viewer{max-width:100%}"
          );
          shell.adoptedStyleSheets = [css];
          shell.innerHTML = '<div class="hub-body"><aside id="side"></aside><div id="light"></div></div>';
          mounted = startPanel(shell, {
            get,
            save,
            mark,
            close() {
              opened = false;
              place();
            }
          });
        } else mounted();
      } else if (document.adoptedStyleSheets.includes(margin)) {
        document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
          (s) => s !== margin
        );
      }
    }
    function save(key, ids) {
      if (key === id) picks = ids;
    }
    launch.addEventListener("click", async (e) => {
      if (!e.isTrusted || moved && e.detail) return;
      try {
        const result = await chrome.runtime.sendMessage({
          type: "OPEN_OFFER_PANEL"
        });
        if (result?.ok) return;
      } catch {
      }
      opened = true;
      place();
    });
    chrome.runtime.onConnect.addListener((port) => {
      if (port.name !== "hub-offer-view") return;
      native = port;
      port.onMessage.addListener((m) => {
        if (native === port && m.type === "CARD_STATE") mark(m.id, m.state);
      });
      opened = false;
      place();
      port.onDisconnect.addListener(() => {
        if (native === port) {
          if (cardState?.kind === "busy" && !cardState.dock)
            mark(id, { kind: "failed", text: "上次复制未确认完成，请重试" });
          native = void 0;
          place();
        }
      });
    });
    chrome.runtime.onMessage.addListener((m, _, reply) => {
      if (m.type === "OFFER_PICKS") {
        save(m.id, m.ids);
        reply({ ok: true });
        return;
      }
      if (m.type === "REQUEST_SNAPSHOT") {
        update();
        get(!!m.force).then(reply, (e) => reply({ ok: false, error: e.message }));
        return true;
      }
    });
    function update() {
      if (id === offerId()) return;
      id = offerId();
      mark(id, null);
      cached = void 0;
      picks = void 0;
      opened = optIn;
      if (id) get().catch(() => {
      });
      place();
    }
    window.addEventListener("popstate", update);
    window.navigation?.addEventListener("currententrychange", update);
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.hubLogoPosition && !drag) {
        position = changes.hubLogoPosition.newValue;
        reposition();
      }
      if (area === "local" && changes.hubOfferAutoOpen)
        optIn = changes.hubOfferAutoOpen.newValue === true;
    });
    document.documentElement.append(host);
    get().catch(() => {
    });
    chrome.storage.local.get(["hubOfferAutoOpen", "hubLogoPosition"]).then((p) => {
      if (!drag) {
        position = p.hubLogoPosition;
        reposition();
      }
      optIn = p.hubOfferAutoOpen === true;
      opened = optIn && !native;
      place();
    });
    chrome.runtime.sendMessage({ type: "OFFER_READY" }).catch(() => {
    });
  }
})();

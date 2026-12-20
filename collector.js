(() => {
  // fusion/shared/constants.ts
  var EXTRACTOR_VERSION = "0.16.2";
  var SUPPORTED_PAGE_PATTERN = /^https:\/\/(?:detail\.1688\.com\/offer\/[^/]+\.html|mobile\.yangkeduo\.com\/goods\.html(?:[?#]|$)|www\.amazon\.co\.uk\/(?:[^?#/]+\/)?(?:dp|gp\/product)\/[A-Z0-9]{10}(?:[/?#]|$))/i;
  var AMAZON_UK_SEARCH_PAGE_PATTERN = /^https:\/\/www\.amazon\.co\.uk\/(?:s|gp\/search)(?:[/?#]|$)/i;
  var AMAZON_UK_PRODUCT_PAGE_PATTERN = /^https:\/\/www\.amazon\.co\.uk\/(?:[^?#/]+\/)?(?:dp|gp\/product)\/[A-Z0-9]{10}(?:[/?#]|$)/i;
  function isSupportedProductPageUrl(url) {
    return SUPPORTED_PAGE_PATTERN.test(url) || AMAZON_UK_SEARCH_PAGE_PATTERN.test(url);
  }
  function isAmazonUkSearchPageUrl(url) {
    return AMAZON_UK_SEARCH_PAGE_PATTERN.test(url);
  }
  function isAmazonUkProductPageUrl(url) {
    return AMAZON_UK_PRODUCT_PAGE_PATTERN.test(url);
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
  function cleanText(value2) {
    if (value2 === null || value2 === void 0 || typeof value2 === "object") return "";
    return String(value2 ?? "").replace(/\u00a0/g, " ").replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, " ").trim();
  }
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
  function upgradeImageUrl(raw) {
    const url = canonicalizeUrl(raw);
    if (!url) return "";
    return url.replace(/_\d+x\d+(?=\.[a-z0-9]+$)/i, "").replace(/_\.webp(?=\?|$)/i, "").replace(/_sum\.jpg(?=\?|$)/i, "").replace(/\?x-oss-process=[^&]+/i, "");
  }
  function inferMime(url, fallback = "image/jpeg") {
    const path = url.split("?")[0].toLowerCase();
    if (path.endsWith(".png")) return "image/png";
    if (path.endsWith(".webp")) return "image/webp";
    if (path.endsWith(".gif")) return "image/gif";
    if (path.endsWith(".avif")) return "image/avif";
    if (path.endsWith(".mp4")) return "video/mp4";
    if (path.endsWith(".webm")) return "video/webm";
    return fallback;
  }
  function inferExtension(url, mime) {
    const path = url.split("?")[0].toLowerCase();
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
      const value2 = element.getAttribute(name);
      if (value2) return value2;
    }
    return "";
  }
  function isProductMediaUrl(url) {
    try {
      const parsed = new URL(url, location.href);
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
    const width = Number(image.naturalWidth || image.width || rect?.width || element.getAttribute("width") || 0);
    const height = Number(image.naturalHeight || image.height || rect?.height || element.getAttribute("height") || 0);
    return {
      width: Number.isFinite(width) ? Math.round(width) : 0,
      height: Number.isFinite(height) ? Math.round(height) : 0
    };
  }
  function isProductUrl(url) {
    return isProductMediaUrl(url) && !/\.svg(?:\?|$)/i.test(url);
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
  function isRejectedByMediaRules(url, dimensions, region) {
    if (!isProductUrl(url)) return true;
    const lower = url.toLowerCase();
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
      const url = canonicalizeUrl(match[1]);
      const dimensions = elementDimensions(element);
      if (isRejectedByMediaRules(url, dimensions, region)) continue;
      assets.push({ url, ...dimensions, mime: inferMime(url), element, region, evidence: ["dom-region-background"] });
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
      const url = imageUrlFromElement(element);
      const dimensions = elementDimensions(element);
      if (isRejectedByMediaRules(url, dimensions, region)) continue;
      assets.push({
        url,
        ...dimensions,
        mime: inferMime(url, element.currentSrc?.includes(".png") ? "image/png" : "image/jpeg"),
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
      const url = imageUrlFromElement(element);
      const dimensions = elementDimensions(element);
      if (isRejectedByMediaRules(url, dimensions, "detail")) continue;
      assets.push({ url, ...dimensions, mime: inferMime(url), element, region: "detail", evidence: ["detail-anchor-following-image"] });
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
        const url = canonicalizeUrl(raw);
        if (!url || !isProductMediaUrl(url) && !/^https:\/\/cloud\.video\.taobao\.com\/play\//i.test(url)) continue;
        if (!/\.(mp4|webm)(?:\?|$)/i.test(url) && !video.querySelector('source[type="video/mp4"]')) continue;
        result.push({ url, width: video.videoWidth, height: video.videoHeight, mime: inferMime(url, "video/mp4"), element: video, region: "video", evidence: ["gallery-video"], posterUrl });
      }
    }
    return result;
  }
  function parseAttributes() {
    const entries = structuredAttributes();
    const seen = /* @__PURE__ */ new Set();
    entries.forEach((entry) => seen.add(`${entry.name}\0${entry.value}`));
    for (const row of [...document.querySelectorAll("table tr")]) {
      const cells = [...row.querySelectorAll("th,td")].map(textOf).filter(Boolean);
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
  function addAttribute(entries, seen, name, value2, source) {
    const key = `${name}\0${value2}`;
    if (!name || !value2 || seen.has(key)) return;
    seen.add(key);
    entries.push({ name, value: value2, source });
  }
  function parseSku() {
    const result = [];
    const seen = /* @__PURE__ */ new Set();
    for (const region of [...document.querySelectorAll('[class*="sku"], [class*="prop"], [class*="variant"], [class*="spec"]')]) {
      const featureItems = [...region.querySelectorAll(".feature-item")];
      for (const feature of featureItems) {
        const label = textOf(feature.querySelector(".feature-item-label h3, .feature-item-label"));
        const values = [...feature.querySelectorAll(".expand-view-item .item-label")].map((item) => cleanText(item.getAttribute("title") || item.textContent)).filter((value2) => value2 && value2.length < 100).filter((value2, index, all) => all.indexOf(value2) === index);
        if (!label || values.length === 0) continue;
        const key = `${label}\0${values.join("|")}`;
        if (seen.has(key)) continue;
        seen.add(key);
        result.push({ name: label, values: values.map((value2) => ({ name: label, value: value2 })) });
      }
    }
    return result.slice(0, 50);
  }
  function parseWeightNumber(value2) {
    const match = value2.replace(/,/g, "").match(/\d+(?:\.\d+)?/);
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
      for (const table of [...root.querySelectorAll("table")]) {
        const rows = [...table.querySelectorAll("tr")];
        const headerIndex = rows.findIndex((row) => [...row.querySelectorAll("th,td")].some((cell) => /重量\s*[（(]?\s*g\s*[）)]?/i.test(textOf(cell))));
        if (headerIndex < 0) continue;
        const headers = [...rows[headerIndex].querySelectorAll("th,td")].map(textOf);
        const weightIndex = headers.findIndex((cell) => /重量\s*[（(]?\s*g\s*[）)]?/i.test(cell));
        if (weightIndex < 0) continue;
        for (const row of rows.slice(headerIndex + 1)) {
          const cells = [...row.querySelectorAll("th,td")].map(textOf).filter(Boolean);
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
    const shopSummary = [...document.querySelectorAll("*")].map(textOf).find((value2) => /^主营[:：]/.test(value2) && value2.length < 100);
    return shopSummary ?? "";
  }
  function extractDescription() {
    const candidates = [...document.querySelectorAll('[class*="detail"], [class*="description"], [class*="desc"], [id*="detail"], [id*="description"]')].map(textOf).filter((value2) => value2.length > 40);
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
    }).map(textOf).filter((value2) => value2.length >= 2 && value2.length <= 120);
    return [...new Set(values)].sort((a, b) => a.length - b.length);
  }
  function moneyValue(value2) {
    const parsed = Number(value2.replace(/,/g, ""));
    return Number.isFinite(parsed) ? parsed : void 0;
  }
  var MONEY_PATTERN = /(?:¥|￥)\s*([\d,]+(?:\.\d+)?)/g;
  function moneyValues(value2) {
    return [...value2.matchAll(MONEY_PATTERN)].map((match) => moneyValue(match[1])).filter((amount) => amount !== void 0);
  }
  function formatMoney(amount) {
    return `¥${amount.toFixed(2)}`;
  }
  function priceFromElements(elements, source) {
    const rawParts = elements.map(textOf).filter(Boolean);
    const values = rawParts.flatMap(moneyValues).filter((value2, index, all) => all.indexOf(value2) === index);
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
    const orderCandidate = candidates.find((value2) => orderPattern.test(value2));
    const orderMatch = orderCandidate?.match(orderPattern);
    const orderUnit = orderMatch?.[2] || "件";
    const shippingCandidate = candidates.find((value2) => /运费\s*(?:¥|￥)\s*[\d,]+(?:\.\d+)?/.test(value2)) ?? candidates.find((value2) => {
      if (!/包邮/.test(value2) || /首单|优惠|免运费|退货/.test(value2)) return false;
      return /(?:送至|发货)|^(?:包邮|运费包邮)$/.test(value2);
    });
    const shippingMatch = shippingCandidate?.match(/运费\s*(?:¥|￥)?\s*([\d,]+(?:\.\d+)?)\s*(起)?/);
    const shippingIsFree = shippingCandidate?.includes("包邮") ?? false;
    const shippingDisplay = shippingIsFree ? "包邮" : shippingMatch?.[0]?.replace(/^运费\s*/u, "") ?? "";
    const originCandidate = candidates.find((value2) => /送至/.test(value2) && /[\u4e00-\u9fff]{2,12}\s*送至/.test(value2)) ?? candidates.find((value2) => /发货地/.test(value2));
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
    const walk = (value2, depth) => {
      if (depth > 10 || value2 === null || value2 === void 0) return;
      if (Array.isArray(value2)) {
        value2.forEach((item) => walk(item, depth + 1));
        return;
      }
      if (typeof value2 !== "object") return;
      const record = value2;
      const name = cleanText(record.name ?? record.propertyID ?? record.propertyName);
      const attributeValue = cleanText(record.value ?? record.valueName ?? record.attributeValue);
      if (name && attributeValue && name.length < 100 && attributeValue.length < 500) addAttribute(entries, seen, name, attributeValue, "structured-data");
      Object.values(record).forEach((child) => walk(child, depth + 1));
    };
    structuredDataObjects().forEach((value2) => walk(value2, 0));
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
  function hashString(value2) {
    let hash2 = 2166136261;
    for (let index = 0; index < value2.length; index += 1) {
      hash2 ^= value2.charCodeAt(index);
      hash2 = Math.imul(hash2, 16777619);
    }
    return (hash2 >>> 0).toString(16);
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
    const detailAnchor2 = findDetailAnchor();
    const detailRoot = findDetailRoot();
    if (reveal) await revealDetailRegion(detailRoot ?? detailAnchor2);
    const main = toAssetRecords(collectRegionImages(galleryRoot, "gallery"));
    const detailRootAssets = collectRegionImages(detailRoot, "detail");
    const detail = toAssetRecords(detailRootAssets.length > 0 ? detailRootAssets : collectDetailImagesAfterAnchor(detailAnchor2));
    const video = toAssetRecords(collectGalleryVideos(galleryRoot), "video");
    if (!reveal) await resolveMissingSizes(detail);
    const capturedAt = (/* @__PURE__ */ new Date()).toISOString();
    const warnings = [];
    if (!galleryRoot) warnings.push("main-gallery-region-not-found");
    if (!detailAnchor2 && !detailRoot) warnings.push("detail-region-not-found");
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

  // fusion/pinduoduo-extractor.ts
  function textOf2(element) {
    return cleanText(element?.textContent ?? "");
  }
  function attr2(element, names) {
    for (const name of names) {
      const value2 = element.getAttribute(name);
      if (value2) return value2;
    }
    return "";
  }
  function pddImageUrl(element) {
    const raw = attr2(element, ["data-src", "data-original", "data-large", "data-image-url", "src"]);
    const normalized = canonicalizeUrl(raw);
    return normalized.replace(/\?imageMogr2\/.*$/i, "");
  }
  function isPddMaterialImage(url) {
    try {
      const parsed = new URL(url, location.href);
      return parsed.hostname.endsWith("pddpic.com") && /\/mms-material-img\//i.test(parsed.pathname);
    } catch {
      return false;
    }
  }
  function imageDimensions(element) {
    const rect = element.getBoundingClientRect?.();
    return {
      width: Math.round(element.naturalWidth || element.width || rect?.width || 0),
      height: Math.round(element.naturalHeight || element.height || rect?.height || 0)
    };
  }
  function imageAssets(root, region, evidence) {
    const assets = [];
    for (const image of [...root.querySelectorAll("img")]) {
      const url = pddImageUrl(image);
      if (!isPddMaterialImage(url)) continue;
      const dimensions = imageDimensions(image);
      assets.push({
        url,
        ...dimensions,
        region,
        evidence: [evidence, image.hasAttribute("data-src") ? "lazy-attribute" : "loaded-src"],
        sourceRegion: `${root.tagName.toLowerCase()} ${root.className}`.trim().slice(0, 160)
      });
    }
    return assets;
  }
  function galleryCounter() {
    const counters = [...document.querySelectorAll("span,div,p")].map((element) => ({ element, match: textOf2(element).match(/^(\d{1,2})\s*\/\s*(\d{1,2})$/) })).filter((candidate) => Boolean(candidate.match));
    for (const { element, match } of counters) {
      const current = Number(match[1]);
      const total = Number(match[2]);
      if (current < 1 || total < current || total > 30) continue;
      return { element, total };
    }
    return void 0;
  }
  function collectGallery() {
    const counter = galleryCounter();
    if (!counter) return [];
    let root = counter.element.parentElement;
    while (root) {
      const assets = imageAssets(root, "gallery", "pinduoduo-gallery-counter");
      const uniqueUrls = new Set(assets.map((asset) => asset.url));
      if (uniqueUrls.size >= counter.total) {
        const selected = [];
        const seen = /* @__PURE__ */ new Set();
        for (const asset of assets) {
          if (seen.has(asset.url)) continue;
          seen.add(asset.url);
          selected.push(asset);
          if (selected.length === counter.total) break;
        }
        return selected;
      }
      root = root.parentElement;
    }
    return [];
  }
  function detailAnchor() {
    return [...document.querySelectorAll("p,div,span,h1,h2,h3")].find((element) => textOf2(element) === "商品详情");
  }
  function collectDetail(anchor) {
    if (!anchor) return [];
    const assets = [];
    for (const image of [...document.querySelectorAll("img")]) {
      if (!(anchor.compareDocumentPosition(image) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
      const url = pddImageUrl(image);
      if (!isPddMaterialImage(url)) continue;
      const dimensions = imageDimensions(image);
      assets.push({
        url,
        ...dimensions,
        region: "detail",
        evidence: ["pinduoduo-detail-anchor-following-image", image.hasAttribute("data-src") ? "lazy-attribute" : "loaded-src"],
        sourceRegion: "商品详情之后"
      });
    }
    return assets;
  }
  function extractTitle2() {
    const titleRoots = [
      ...document.querySelectorAll('[data-r="1"], .enable-select, h1')
    ];
    for (const element of titleRoots) {
      const title = textOf2(element);
      if (title.length >= 4 && title.length <= 300 && !/^\d+\s*\/\s*\d+$/.test(title)) return title;
    }
    const metaTitle = document.querySelector('meta[property="og:title"], meta[name="title"]')?.content;
    return cleanText(metaTitle ?? "");
  }
  function extractGoodsId() {
    return new URL(location.href).searchParams.get("goods_id") ?? "";
  }
  function numberFromPrice(value2) {
    const match = value2.replace(/,/g, "").match(/\d+(?:\.\d+)?/);
    if (!match) return void 0;
    const parsed = Number(match[0]);
    return Number.isFinite(parsed) ? parsed : void 0;
  }
  function formatCny(value2) {
    return `¥${Number.isInteger(value2) ? value2 : value2.toFixed(2).replace(/0+$/, "").replace(/\.$/, "")}`;
  }
  function priceFromSkuOption(element, text) {
    const raw = attr2(element, ["data-sku-price", "data-price", "data-group-price", "data-sale-price"]) || text.match(/(?:¥|￥)\s*([\d,]+(?:\.\d+)?)/)?.[1] || "";
    const value2 = numberFromPrice(raw);
    if (value2 === void 0) return void 0;
    return { display: formatCny(value2), min: value2, max: value2, currency: "CNY", source: "pinduoduo-sku" };
  }
  function skuGroupName(element) {
    const ownName = attr2(element, ["data-sku-group", "data-group-name", "data-spec-name", "data-property-name"]);
    if (ownName) return cleanText(ownName);
    for (let parent = element.parentElement, depth = 0; parent && depth < 5; parent = parent.parentElement, depth += 1) {
      const name = attr2(parent, ["data-sku-group", "data-group-name", "data-spec-name", "data-property-name"]);
      if (name) return cleanText(name);
      const labelled = attr2(parent, ["aria-label"]);
      const match = labelled.match(/(?:规格|款式|套餐|颜色|尺码|型号|口味)\s*[:：]?\s*([^，,;；]{1,40})/);
      if (match) return cleanText(match[1]);
    }
    return "SKU";
  }
  function skuValueText(element, text) {
    const named = attr2(element, ["data-sku-name", "data-value", "data-name", "title"]);
    const raw = cleanText(named || text).replace(/(?:¥|￥)\s*[\d,]+(?:\.\d+)?/g, "").replace(/(?:价格|价)\s*[:：]?\s*[\d,]+(?:\.\d+)?/g, "").replace(/\s+/g, " ").trim();
    return raw.length <= 100 ? raw : "";
  }
  function extractSku() {
    const selectors = [
      "[data-sku-id]",
      "[data-sku]",
      "[data-sku-name]",
      "[data-sku-price]",
      "[data-price][data-value]",
      '[role="option"]',
      '[role="radio"]',
      '[class*="sku"] button',
      '[class*="spec"] button'
    ];
    const groups = /* @__PURE__ */ new Map();
    const seen = /* @__PURE__ */ new Set();
    for (const element of [...document.querySelectorAll(selectors.join(","))]) {
      const text = textOf2(element);
      const hasSkuMarker = ["data-sku-id", "data-sku", "data-sku-name", "data-sku-price"].some((name2) => element.hasAttribute(name2));
      const price = priceFromSkuOption(element, text);
      if (!hasSkuMarker && !price) continue;
      const value2 = skuValueText(element, text);
      if (!value2 || /^(?:发起拼单|去拼单|立即购买|确认|取消)$/u.test(value2)) continue;
      const name = skuGroupName(element);
      const key = `${name}\0${value2}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const entry = groups.get(name) ?? { name, values: [] };
      entry.values.push({ name, value: value2, ...price ? { price } : {} });
      groups.set(name, entry);
    }
    return [...groups.values()].filter((entry) => entry.values.length > 0).slice(0, 20);
  }
  function extractDeliveryTime() {
    const candidates = [...document.querySelectorAll("body *")].map(textOf2).filter((value2) => value2.length > 0 && value2.length <= 160);
    for (const candidate of candidates) {
      const match = candidate.match(/(\d{1,3})\s*小时(?:内)?发货/);
      if (!match) continue;
      const hours = Number(match[1]);
      if (Number.isFinite(hours)) return { display: match[0], hours };
    }
    return void 0;
  }
  function emptyCommercialInfo(capturedAt, deliveryTime) {
    return {
      price: { display: "", currency: "CNY", source: "main-price" },
      minimum_order: { display: "", source: "page-display" },
      shipping_origin: { display: "", source: "page-display" },
      shipping: { display: "", currency: "CNY", source: "page-display" },
      ...deliveryTime ? { delivery_time: { ...deliveryTime, source: "page-display" } } : {},
      sales: { captured_at: capturedAt }
    };
  }
  function toAssetRecords2(rawAssets, type) {
    const records = [];
    const seen = /* @__PURE__ */ new Set();
    for (const raw of rawAssets) {
      const sourceUrl = canonicalizeUrl(raw.url);
      const resolvedUrl = upgradeImageUrl(sourceUrl);
      if (!resolvedUrl || seen.has(resolvedUrl)) continue;
      seen.add(resolvedUrl);
      const mime = inferMime(resolvedUrl);
      const filename = assetRelativeFilename({
        asset_id: "",
        type,
        source_url: sourceUrl,
        resolved_url: resolvedUrl,
        width: raw.width,
        height: raw.height,
        mime,
        filename: "",
        selected: true,
        confidence: 0.95,
        evidence: raw.evidence
      }, records.length);
      records.push({
        asset_id: `${type}-${records.length + 1}-${hashString2(resolvedUrl)}`,
        type,
        source_url: sourceUrl,
        resolved_url: resolvedUrl,
        width: raw.width,
        height: raw.height,
        mime,
        filename,
        selected: true,
        confidence: 0.95,
        evidence: [...raw.evidence, type === "main" ? "pinduoduo-gallery-only" : "pinduoduo-detail-only"],
        source_region: raw.sourceRegion
      });
    }
    return dedupeAssets(records);
  }
  function hashString2(value2) {
    let hash2 = 2166136261;
    for (let index = 0; index < value2.length; index += 1) {
      hash2 ^= value2.charCodeAt(index);
      hash2 = Math.imul(hash2, 16777619);
    }
    return (hash2 >>> 0).toString(16);
  }
  async function extractPinduoduoProductSnapshot() {
    const anchor = detailAnchor();
    const main = toAssetRecords2(collectGallery(), "main");
    const detail = toAssetRecords2(collectDetail(anchor), "detail");
    const capturedAt = (/* @__PURE__ */ new Date()).toISOString();
    const title = extractTitle2();
    const sku = extractSku();
    const deliveryTime = extractDeliveryTime();
    const warnings = [];
    if (!title) warnings.push("product-title-not-found");
    if (main.length === 0) warnings.push("main-gallery-region-not-found");
    if (!anchor) warnings.push("detail-region-not-found");
    if (detail.length === 0) warnings.push("detail-images-not-found");
    return {
      platform: "pinduoduo",
      offer_id: extractGoodsId(),
      source_url: location.href,
      title_cn: title,
      category_cn: "",
      description_cn: "",
      attributes: [],
      sku,
      commercial: emptyCommercialInfo(capturedAt, deliveryTime),
      assets: { main, sku: [], detail, unknown: [], video: [] },
      captured_at: capturedAt,
      extractor_version: EXTRACTOR_VERSION,
      warnings
    };
  }

  // fusion/amazon-uk-extractor.ts
  function textOf3(element) {
    return cleanText(element?.textContent ?? "");
  }
  function extractAsin() {
    const input = document.querySelector("#ASIN");
    const fromInput = (input?.value ?? "").trim().toUpperCase();
    if (/^[A-Z0-9]{10}$/.test(fromInput)) return fromInput;
    return location.pathname.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})(?:[/?#]|$)/i)?.[1]?.toUpperCase() ?? "";
  }
  function extractTitle3() {
    return textOf3(document.querySelector("#productTitle")) || cleanText(document.querySelector('meta[property="og:title"]')?.content ?? "");
  }
  function parseCount(raw) {
    const match = raw.replace(/,/g, "").match(/(\d+(?:\.\d+)?)\s*([KkMm])?/);
    if (!match) return void 0;
    const multiplier = match[2]?.toLowerCase() === "m" ? 1e6 : match[2]?.toLowerCase() === "k" ? 1e3 : 1;
    const value2 = Number(match[1]) * multiplier;
    return Number.isFinite(value2) ? Math.round(value2) : void 0;
  }
  function parseRating(text) {
    const match = text.match(/([0-5](?:\.\d+)?)\s*out of\s*5/i) || text.match(/\b([0-5](?:\.\d+)?)\b/);
    if (!match) return void 0;
    const value2 = Number(match[1]);
    return value2 >= 0 && value2 <= 5 ? value2 : void 0;
  }
  function extractAmazonMarketInfo(capturedAt) {
    const bodyText = textOf3(document.body);
    const currentPrice = textOf3(document.querySelector("#corePriceDisplay_desktop_feature_div .a-offscreen, #corePrice_feature_div .a-offscreen, #price_inside_buybox, #priceblock_ourprice")) || bodyText.match(/£\s*[\d,.]+/)?.[0];
    const referencePrice = textOf3(document.querySelector(".basisPrice .a-offscreen, .a-price.a-text-price .a-offscreen")) || bodyText.match(/(?:Was|RRP):\s*(£\s*[\d,.]+)/i)?.[1];
    const ratingText = document.querySelector('#acrPopover, [data-hook="average-star-rating"], .reviewCountTextLinkedHistogram')?.getAttribute("title") || document.querySelector("#acrPopover")?.getAttribute("aria-label") || bodyText;
    const reviewCountText = textOf3(document.querySelector('#acrCustomerReviewText, [data-hook="total-review-count"]'));
    const boughtMatch = bodyText.match(/(\d[\d,.]*\s*[KkMm]?)\+?\s+bought\s+in\s+past\s+month/i);
    return {
      captured_at: capturedAt,
      source: "product-page",
      ...currentPrice ? { current_price: currentPrice.replace(/\s+/g, " ").trim() } : {},
      ...referencePrice ? { reference_price: referencePrice.replace(/\s+/g, " ").trim() } : {},
      ...parseRating(ratingText) !== void 0 ? { rating: parseRating(ratingText) } : {},
      ...reviewCountText && parseCount(reviewCountText) !== void 0 ? { review_count: parseCount(reviewCountText) } : {},
      ...boughtMatch ? { bought_past_month: parseCount(boughtMatch[1]), bought_past_month_display: boughtMatch[0].replace(/\s+/g, " ").trim() } : {}
    };
  }
  function normalizeAboutItems(items) {
    const values = items.map((item) => textOf3(item.querySelector(".a-list-item") ?? item)).map((item) => item.replace(/^About this item\s*/i, "").replace(/[›»]\s*See more.*$/i, "").trim()).filter((item) => item && !/^See more(?: product details)?$/i.test(item));
    return [...new Set(values)].slice(0, 30);
  }
  function listItemsIn(scope) {
    if (!scope) return [];
    const items = [...scope.querySelectorAll("ul li, ol li")];
    if (scope.matches("li")) items.unshift(scope);
    return items;
  }
  function isAboutThisItemHeading(element) {
    return /^about this item$/i.test(textOf3(element));
  }
  function itemsFollowingHeading(heading) {
    const headingBlock = heading.parentElement;
    const candidates = [
      heading,
      headingBlock
    ];
    for (const scope of candidates) {
      const items = listItemsIn(scope);
      if (normalizeAboutItems(items).length > 0) return items;
    }
    for (const start of [heading, headingBlock]) {
      let sibling = start?.nextElementSibling ?? null;
      for (let checked = 0; sibling && checked < 4; checked += 1, sibling = sibling.nextElementSibling) {
        if (/^(?:top highlights|item details|product details)$/i.test(textOf3(sibling))) break;
        const items = listItemsIn(sibling);
        if (normalizeAboutItems(items).length > 0) return items;
      }
    }
    return [];
  }
  function extractAboutThisItem() {
    const knownContainers = [
      "#feature-bullets",
      "#featureBullets_feature_div",
      "#feature-bullets_feature_div",
      '[data-feature-name="featurebullets"]',
      '#productFactsDesktopExpander [data-csa-c-content-id*="feature" i]'
    ];
    for (const selector of knownContainers) {
      const values = normalizeAboutItems([...document.querySelectorAll(selector)].flatMap((container) => listItemsIn(container)));
      if (values.length > 0) return values;
    }
    for (const heading of [...document.querySelectorAll('h1, h2, h3, h4, h5, h6, [role="heading"], span, div')]) {
      if (!isAboutThisItemHeading(heading)) continue;
      const values = normalizeAboutItems(itemsFollowingHeading(heading));
      if (values.length > 0) return values;
    }
    return [];
  }
  async function waitForAboutThisItem(timeoutMs = 1200) {
    const immediate = extractAboutThisItem();
    if (immediate.length > 0 || !document.documentElement || typeof MutationObserver === "undefined") return immediate;
    return new Promise((resolve) => {
      let settled = false;
      const finish = (value2) => {
        if (settled) return;
        settled = true;
        observer3.disconnect();
        window.clearTimeout(timeout);
        resolve(value2);
      };
      const observer3 = new MutationObserver(() => {
        const values = extractAboutThisItem();
        if (values.length > 0) finish(values);
      });
      const timeout = window.setTimeout(() => finish([]), timeoutMs);
      observer3.observe(document.documentElement, { childList: true, subtree: true });
    });
  }
  function decodeJsonString(value2) {
    try {
      return JSON.parse(value2);
    } catch {
      return void 0;
    }
  }
  function parsedImageBlockData() {
    const results = [];
    for (const script of [...document.scripts]) {
      const text = script.textContent ?? "";
      if (!text.includes("colorImages")) continue;
      for (const match of text.matchAll(/parseJSON\('((?:\\.|[^'])*)'\)/g)) {
        const encoded = match[1].replace(/\\'/g, "'");
        const unescaped = encoded.replace(/\\"/g, '"').replace(/\\\\/g, "\\");
        const parsed = decodeJsonString(unescaped);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) results.push(parsed);
      }
    }
    return results;
  }
  function currentVariantName() {
    for (const script of [...document.scripts]) {
      const text = script.textContent ?? "";
      const match = text.match(/landingAsinColor\\?"\s*:\s*\\?"([^"\\]+)|landingAsinColor\s*:\s*'([^']+)'/);
      const value2 = match?.[1] ?? match?.[2] ?? "";
      if (value2) return cleanText(value2);
    }
    return "";
  }
  function rawImagesFromImageBlock() {
    const variant = currentVariantName();
    const images = [];
    for (const data of parsedImageBlockData()) {
      const colorImages = data.colorImages;
      if (!colorImages || typeof colorImages !== "object" || Array.isArray(colorImages)) continue;
      const entries = colorImages;
      const selected = entries[variant] ?? entries.initial;
      if (Array.isArray(selected)) images.push(...selected.filter((value2) => Boolean(value2 && typeof value2 === "object")));
    }
    return images.map((image) => {
      const mainEntries = Object.entries(image.main ?? {});
      const biggest = mainEntries.sort(([, a], [, b]) => Number(b[0]) * Number(b[1]) - Number(a[0]) * Number(a[1]))[0];
      const url = image.hiRes || image.large || biggest?.[0] || "";
      const size = biggest?.[1] ?? [0, 0];
      return { url, width: Number(size[0]) || 0, height: Number(size[1]) || 0, evidence: ["amazon-imageblock", image.hiRes ? "hi-res" : "imageblock-fallback"] };
    }).filter((image) => Boolean(image.url));
  }
  function rawImageFromLandingImage() {
    const image = document.querySelector("#landingImage");
    if (!image) return [];
    const dynamic = decodeJsonString(image.getAttribute("data-a-dynamic-image") ?? "");
    if (dynamic && typeof dynamic === "object" && !Array.isArray(dynamic)) {
      const entries = Object.entries(dynamic).filter(([, size2]) => Array.isArray(size2)).sort(([, a], [, b]) => Number(b[0]) * Number(b[1]) - Number(a[0]) * Number(a[1]));
      const [url, size] = entries[0] ?? [];
      if (url) return [{ url, width: Number(size[0]) || 0, height: Number(size[1]) || 0, evidence: ["amazon-landing-image-fallback"] }];
    }
    return image.currentSrc || image.src ? [{ url: image.currentSrc || image.src, width: image.naturalWidth, height: image.naturalHeight, evidence: ["amazon-landing-image-fallback"] }] : [];
  }
  function amazonOriginalImageUrl(raw) {
    const url = canonicalizeUrl(raw);
    if (!url) return "";
    return url.replace(/\._[A-Z0-9][A-Z0-9_,-]*(?=\.(?:jpe?g|png|webp)(?:[?#]|$))/i, "");
  }
  function rawImagesFromThumbnailGallery() {
    const result = [];
    for (const item of [...document.querySelectorAll("#altImages li")]) {
      if (item.classList.contains("videoThumbnail") || item.querySelector(".videoThumbnail")) continue;
      const action = item.querySelector("[data-thumb-action]")?.getAttribute("data-thumb-action") ?? "";
      if (action && !/"type"\s*:\s*"image"/i.test(action)) continue;
      const image = item.querySelector("img");
      const url = amazonOriginalImageUrl(image?.getAttribute("data-src") || image?.getAttribute("src") || "");
      if (!url) continue;
      result.push({ url, width: image?.naturalWidth || 0, height: image?.naturalHeight || 0, evidence: ["amazon-thumbnail-gallery", "thumbnail-upgraded-to-original"] });
    }
    return result;
  }
  function toAssets(rawImages, type) {
    const records = [];
    for (const raw of rawImages) {
      const url = canonicalizeUrl(raw.url);
      if (!url) continue;
      const mime = inferMime(url);
      const filename = assetRelativeFilename({ asset_id: "", type, source_url: url, resolved_url: url, width: raw.width, height: raw.height, mime, filename: "", selected: true, confidence: 0.98, evidence: raw.evidence }, records.length);
      records.push({ asset_id: `${type}-${records.length + 1}-${hash(url)}`, type, source_url: url, resolved_url: url, width: raw.width, height: raw.height, mime, filename, selected: true, confidence: 0.98, evidence: raw.evidence, source_region: "Amazon ImageBlock gallery" });
    }
    return dedupeAssets(records);
  }
  function hash(value2) {
    let result = 2166136261;
    for (let index = 0; index < value2.length; index += 1) result = Math.imul(result ^ value2.charCodeAt(index), 16777619);
    return (result >>> 0).toString(16);
  }
  function emptyCommercialInfo2(capturedAt) {
    return { price: { display: "", currency: "CNY", source: "main-price" }, minimum_order: { display: "", source: "page-display" }, shipping_origin: { display: "", source: "page-display" }, shipping: { display: "", currency: "CNY", source: "page-display" }, sales: { captured_at: capturedAt } };
  }
  async function extractAmazonUkProductSnapshot() {
    const capturedAt = (/* @__PURE__ */ new Date()).toISOString();
    const title = extractTitle3();
    const asin = extractAsin();
    const marketInfo2 = extractAmazonMarketInfo(capturedAt);
    const about = await waitForAboutThisItem();
    const blockImages = rawImagesFromImageBlock();
    const thumbnailImages = rawImagesFromThumbnailGallery();
    const main = toAssets([...blockImages, ...thumbnailImages], "main");
    const assets = main.length > 0 ? main : toAssets(rawImageFromLandingImage(), "main");
    const warnings = [];
    if (!asin) warnings.push("amazon-asin-not-found");
    if (!title) warnings.push("product-title-not-found");
    if (about.length === 0) warnings.push("about-this-item-not-found");
    if (assets.length === 0) warnings.push("amazon-main-gallery-not-found");
    return { platform: "amazon_uk", offer_id: asin, source_url: location.href, title_cn: "", title_en: title, about_this_item: about, market_info: marketInfo2, category_cn: "", description_cn: "", attributes: [], sku: [], commercial: emptyCommercialInfo2(capturedAt), assets: { main: assets, sku: [], detail: [], unknown: [], video: [] }, captured_at: capturedAt, extractor_version: EXTRACTOR_VERSION, warnings };
  }

  // fusion/amazon-uk-sourcing.ts
  var NOTICE_KEY = "storesnapper-1688-direct-search-notice-v1";
  var host;
  var shadow;
  var currentJob;
  var cropMode = false;
  var cropSource = "";
  var showNotice = false;
  function escapeHtml(value2) {
    return value2.replace(/[&<>'"]/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[character] ?? character);
  }
  function stateText(job) {
    if (!job) return "选择Amazon商品开始搜图";
    if (job.state === "preparing-image") return "正在准备图片…";
    if (job.state === "uploading") return "正在提交1688官方图搜…";
    if (job.enrichment_state === "running" && job.results.length) return "正在匹配同款货源…";
    if (job.state === "searching") return job.results.length ? "正在匹配官方结果…" : "正在匹配同款货源…";
    if (job.state === "ready") return job.results.length ? `找到 ${job.results.length} 条1688货源` : "1688本次没有返回货源";
    if (job.state === "needs-auth") return job.auth_issue === "challenge" ? "1688暂时限制访问" : "需要连接1688";
    if (job.state === "failed") return job.diagnostics?.raw_offer_count ? "1688已返回数据，但解析失败" : "搜索失败";
    return "搜索已取消";
  }
  function value(raw, fallback = "—") {
    return escapeHtml(raw || fallback);
  }
  function cardMarkup(result, index) {
    const optionalFacts = [
      result.shipping_time ? `<span>发货 <b>${value(result.shipping_time)}</b></span>` : "",
      result.supplier_years ? `<span>店龄 <b>${value(result.supplier_years)}</b></span>` : ""
    ].join("");
    return `<article class="source-card" data-offer-id="${result.offer_id}" tabindex="0" role="link">
    <div class="rank">${index + 1}</div>
    <div class="image-wrap">${result.image_url ? `<img src="${escapeHtml(result.image_url)}" alt="" loading="lazy" />` : '<span class="image-missing">图片未返回</span>'}</div>
    <h3>${escapeHtml(result.title)}</h3>
    <div class="price">${value(result.price?.display)} <small>页面参考价</small></div>
    <div class="facts">
      <span>销量 <b>${value(result.sales)}</b></span><span>起批 <b>${value(result.minimum_order)}</b></span>
      <span>回头率 <b>${value(result.repurchase_rate)}</b></span>${optionalFacts}
    </div>
    ${result.badges.length ? `<div class="badges">${result.badges.map((badge) => `<i>${escapeHtml(badge)}</i>`).join("")}</div>` : ""}
    <footer title="${value(result.supplier_name)}"><span>${value(result.supplier_name, "供应商未显示")}</span><b>↗</b></footer>
  </article>`;
  }
  var STYLE = `
  :host{all:initial}*{box-sizing:border-box}.panel{position:fixed;inset:0 auto 0 0;width:min(1120px,calc(100vw - 54px));background:#262626;color:#f4f4f4;box-shadow:18px 0 45px rgba(0,0,0,.38);font:14px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei",sans-serif;display:flex;flex-direction:column;overflow:hidden}
  button{font:inherit}.header{height:66px;display:flex;align-items:center;padding:0 18px;border-bottom:1px solid #414141;background:#2d2d2d}.brand{font-size:21px;font-weight:800;color:#ff6a1a;letter-spacing:.02em}.brand small{font-size:12px;color:#a9a9a9;margin-left:7px;font-weight:500}.header-status{margin-left:22px;color:#b9c0bd;font-size:13px}.header-status:before{content:"";display:inline-block;width:8px;height:8px;border-radius:50%;background:#28bd84;margin-right:7px;box-shadow:0 0 0 4px rgba(40,189,132,.12)}.header-actions{margin-left:auto;display:flex;gap:8px}.icon{width:36px;height:36px;border:1px solid #505050;border-radius:9px;background:#363636;color:#ddd;cursor:pointer}.icon:hover{border-color:#ff6a1a;color:#ff6a1a}
  .workspace{display:flex;min-height:0;flex:1}.query-side{width:236px;flex:none;padding:18px;background:#292929;border-right:1px solid #414141;overflow:auto}.query-image{width:200px;height:200px;display:block;object-fit:contain;background:#fff;border-radius:5px}.query-title{margin:12px 0 4px;font-size:13px;color:#eee;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.query-asin{color:#8f9995;font-size:11px}.side-btn{width:100%;margin-top:10px;padding:10px;border:1px solid #555;border-radius:6px;background:#393939;color:#eee;cursor:pointer;font-weight:700}.side-btn.primary{background:#ff6a1a;border-color:#ff6a1a}.side-btn:hover{filter:brightness(1.08)}.notice{margin-top:13px;padding:10px;border-radius:7px;background:#3a3328;color:#e3c793;font-size:11px}
  .results{min-width:0;flex:1;display:flex;flex-direction:column}.toolbar{min-height:67px;display:flex;align-items:center;gap:7px;padding:12px 18px;border-bottom:1px solid #414141;background:#2b2b2b}.sort{padding:8px 13px;border:1px solid transparent;border-radius:6px;background:transparent;color:#d3d3d3;cursor:default}.sort.active{color:#ff6a1a;border-color:#5a4638;background:#352f2b}.result-count{margin-left:auto;color:#929a97;font-size:12px}.grid-scroll{flex:1;overflow:auto;padding:16px 18px 28px;overscroll-behavior:contain}.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}.source-card{position:relative;min-width:0;padding:12px;border:1px solid #3e3e3e;border-radius:7px;background:#343434;cursor:pointer;transition:.16s}.source-card:hover{border-color:#ff6a1a;transform:translateY(-2px);box-shadow:0 9px 22px rgba(0,0,0,.22)}.rank{position:absolute;z-index:2;top:20px;left:20px;width:27px;height:27px;display:grid;place-items:center;border-radius:50%;background:rgba(255,255,255,.9);color:#777}.image-wrap{height:190px;background:#fff;border-radius:3px;overflow:hidden;display:grid;place-items:center}.image-wrap img{width:100%;height:100%;object-fit:contain}.image-missing{color:#8b8b8b;font-size:12px}.source-card h3{height:40px;margin:10px 0 7px;font-size:13px;line-height:20px;font-weight:600;color:#e8e8e8;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.price{color:#ff6a1a;font-size:18px;font-weight:800}.price small{color:#969696;font-size:10px;font-weight:500;margin-left:5px}.facts{display:grid;grid-template-columns:1fr 1fr;gap:5px 9px;margin-top:8px;color:#929997;font-size:11px}.facts span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.facts b{color:#c8cecb;font-weight:500}.badges{display:flex;gap:4px;margin-top:8px;overflow:hidden}.badges i{font-style:normal;font-size:10px;padding:2px 5px;border-radius:3px;background:#513924;color:#ffb17d;white-space:nowrap}.source-card footer{display:flex;align-items:center;gap:6px;margin-top:9px;padding-top:8px;border-top:1px solid #484848;color:#b2b8b5;font-size:11px}.source-card footer span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.source-card footer b{margin-left:auto;color:#ff6a1a}.empty{margin:60px auto;padding:28px;text-align:center;color:#a3aaa7}.error{margin:30px auto;max-width:520px;padding:18px;border:1px solid #75522f;border-radius:8px;background:#3b3328;color:#f1c993}.error p{line-height:1.6}.error button{display:block;width:100%;margin-top:12px;padding:10px;border:0;border-radius:6px;background:#ff6a1a;color:#fff;cursor:pointer;font-weight:700}.error button.secondary{background:#51463a;color:#f1c993;border:1px solid #8b6b47}.warning{margin:0 0 14px;padding:10px 12px;border:1px solid #6d573b;border-radius:6px;background:#393228;color:#e7c18f;font-size:12px}
  .loading{display:grid;place-items:center;gap:14px;min-height:280px;color:#aeb5b2}.spinner{width:42px;height:42px;border:4px solid #484848;border-top-color:#ff6a1a;border-radius:50%;animation:spin .85s linear infinite}.loading strong{color:#eceeed;font-size:15px}.loading small{color:#838b88}.crop{padding:12px;background:#303030;border:1px solid #4b4b4b;border-radius:7px}.canvas-wrap{position:relative;line-height:0;background:#fff;overflow:hidden}.crop canvas{display:block;width:100%;height:auto;touch-action:none;cursor:crosshair}.selection{position:absolute;display:none;border:2px solid #ff6a1a;background:rgba(255,106,26,.18);pointer-events:none}.crop p{font-size:11px;color:#aaa}.collapsed{position:fixed;left:0;top:42%;padding:14px 10px;border:0;border-radius:0 9px 9px 0;background:#ff6a1a;color:#fff;cursor:pointer;writing-mode:vertical-rl;letter-spacing:.1em;box-shadow:3px 5px 18px rgba(0,0,0,.3)}@keyframes spin{to{transform:rotate(360deg)}}
  @media(max-width:900px){.panel{width:calc(100vw - 25px)}.query-side{width:190px}.query-image{width:154px;height:154px}.grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
`;
  function ensureHost() {
    if (host?.isConnected && shadow) return;
    host = document.createElement("aside");
    host.id = "storesnapper-1688-sourcing";
    host.style.cssText = "position:fixed;inset:0 auto 0 0;z-index:2147483646;";
    shadow = host.attachShadow({ mode: "open" });
    document.documentElement.appendChild(host);
  }
  async function firstUseNotice() {
    const stored = await chrome.storage.local.get(NOTICE_KEY).catch(() => ({}));
    if (stored[NOTICE_KEY]) return false;
    await chrome.storage.local.set({ [NOTICE_KEY]: true }).catch(() => void 0);
    return true;
  }
  async function startSourcingSearch(product, queryImageDataUrl) {
    ensureHost();
    cropMode = false;
    showNotice = await firstUseNotice();
    const timestamp = (/* @__PURE__ */ new Date()).toISOString();
    currentJob = { id: `pending-${Date.now()}`, source_asin: product.asin, source_title: product.title, source_image_url: product.image_url, query_image_data_url: queryImageDataUrl ?? "", state: "preparing-image", results: [], next_page: 1, has_more: false, official_search_url: "", created_at: timestamp, updated_at: timestamp };
    render();
    const response = await chrome.runtime.sendMessage({ type: "START_1688_IMAGE_SEARCH", product, query_image_data_url: queryImageDataUrl }).catch((error) => ({ ok: false, error: String(error) }));
    if (!response?.ok && currentJob) {
      currentJob.state = "failed";
      currentJob.error = response?.error || "无法启动1688图搜。";
      render();
    }
  }
  function handleSourcingJobUpdate(job) {
    if (!host?.isConnected && job.state !== "cancelled") ensureHost();
    currentJob = job;
    render();
  }
  function render() {
    if (!shadow) return;
    const image = currentJob?.query_image_data_url || currentJob?.source_image_url || "";
    const results = currentJob?.results ?? [];
    const working = Boolean(currentJob && (["preparing-image", "uploading", "searching"].includes(currentJob.state) || currentJob.enrichment_state === "running" && results.length > 0));
    const previousScrollTop = shadow.querySelector(".grid-scroll")?.scrollTop ?? 0;
    const errorState = currentJob?.state === "failed";
    const authState = currentJob?.state === "needs-auth";
    const challengeState = authState && currentJob?.auth_issue === "challenge";
    shadow.innerHTML = `<style>${STYLE}</style><section class="panel">
    <header class="header"><div class="brand">StoreSnapper <small>1688官方图搜</small></div><div class="header-status">${escapeHtml(stateText(currentJob))}</div><div class="header-actions"><button class="icon" data-collapse title="折叠">‹</button><button class="icon" data-close title="关闭">×</button></div></header>
    <div class="workspace"><aside class="query-side">
      ${cropMode ? '<div class="crop"><div class="canvas-wrap"><canvas></canvas><div class="selection"></div></div><p>拖动框选商品主体</p><button class="side-btn primary" data-crop-apply>用框选区域重搜</button><button class="side-btn" data-crop-cancel>取消</button></div>' : `${image ? `<img class="query-image" src="${escapeHtml(image)}" alt="搜索图片" />` : '<div class="query-image"></div>'}<div class="query-title">${escapeHtml(currentJob?.source_title || "尚未选择商品")}</div><div class="query-asin">${escapeHtml(currentJob?.source_asin || "")}</div><button class="side-btn" data-crop ${!image || working ? "disabled" : ""}>框选主体</button><button class="side-btn primary" data-retry ${!currentJob || working ? "disabled" : ""}>重新搜索</button>${showNotice ? '<div class="notice">图片只提交给1688官方图搜，不会发送给AiPrice或写入资料库。</div>' : ""}`}
    </aside><main class="results">
      <div class="toolbar"><span class="sort active official-order">1688推荐顺序</span><span class="result-count">${results.length ? `${results.length} 条结果${currentJob?.enrichment_state === "running" ? " · 正在补充…" : currentJob?.enrichment_state === "partial" ? " · 更多结果暂不可用" : ""}` : ""}</span></div>
      <div class="grid-scroll">
        ${!cropMode && authState ? `<div class="error"><strong>${challengeState ? "1688暂时限制访问" : "需要连接1688"}</strong><p>${challengeState ? "1688当前返回了安全验证或访问限制。请在已有的1688页面完成验证，插件不会反复弹出登录窗口。" : "插件没有检测到当前浏览器可用的1688登录状态。点击下方按钮后，会优先使用已经打开的1688页面；登录完成后插件会自动继续本次搜图。"}</p><small>${escapeHtml(currentJob?.error || (challengeState ? "请在1688页面完成验证后重新检测。" : "请先在当前浏览器登录1688。"))}</small><button data-recheck>${challengeState ? "我已完成验证，重新检测" : "我已登录，重新检测"}</button><button class="secondary" data-reopen-login>${challengeState ? "打开已有1688页面" : "连接1688"}</button></div>` : ""}
        ${!cropMode && errorState ? `<div class="error">${escapeHtml(currentJob?.error || "1688图搜暂时失败。")}<button data-official>打开1688官方搜图页</button></div>` : ""}
        ${!cropMode && !errorState && working ? `<div class="loading"><div class="spinner"></div><strong>${escapeHtml(stateText(currentJob))}</strong><small>${results.length ? "正在整理官方结果，完成后显示完整卡片" : "Amazon 页面不会跳转，请稍候"}</small></div>` : ""}
        ${!cropMode && !errorState && !working && !results.length ? `<div class="empty">${escapeHtml(currentJob?.error || "1688本次确实没有返回相似货源，可以框选商品主体后重新搜索。")}</div>` : ""}
        ${!cropMode && !errorState && results.length && (currentJob?.error || currentJob?.enrichment_error) ? `<div class="warning">${escapeHtml(currentJob.enrichment_error || currentJob.error || "")}</div>` : ""}
        ${!cropMode && !working && results.length ? `<div class="grid">${results.map(cardMarkup).join("")}</div>` : ""}
      </div>
    </main></div>
  </section>`;
    bindEvents();
    const nextScroll = shadow.querySelector(".grid-scroll");
    if (nextScroll && previousScrollTop > 0) nextScroll.scrollTop = previousScrollTop;
    if (cropMode) void initializeCropCanvas();
  }
  function bindEvents() {
    if (!shadow) return;
    shadow.querySelector("[data-close]")?.addEventListener("click", () => {
      void chrome.runtime.sendMessage({ type: "CANCEL_1688_IMAGE_SEARCH" });
      host?.remove();
      host = void 0;
      shadow = void 0;
      currentJob = void 0;
    });
    shadow.querySelector("[data-collapse]")?.addEventListener("click", () => {
      if (!shadow) return;
      shadow.innerHTML = `<style>${STYLE}</style><button class="collapsed">1688货源 ›</button>`;
      shadow.querySelector("button")?.addEventListener("click", render);
    });
    shadow.querySelector("[data-retry]")?.addEventListener("click", () => {
      if (currentJob) void startSourcingSearch({ asin: currentJob.source_asin, title: currentJob.source_title, image_url: currentJob.source_image_url }, currentJob.query_image_data_url || void 0);
    });
    shadow.querySelector("[data-crop]")?.addEventListener("click", () => {
      void openCrop();
    });
    shadow.querySelector("[data-crop-cancel]")?.addEventListener("click", () => {
      cropMode = false;
      render();
    });
    shadow.querySelector("[data-recheck]")?.addEventListener("click", () => {
      void chrome.runtime.sendMessage({ type: "RECHECK_1688_LOGIN" });
    });
    shadow.querySelector("[data-reopen-login]")?.addEventListener("click", () => {
      void chrome.runtime.sendMessage({ type: "REOPEN_1688_LOGIN" });
    });
    shadow.querySelector("[data-official]")?.addEventListener("click", () => {
      void chrome.runtime.sendMessage({ type: "OPEN_1688_OFFICIAL_SEARCH" });
    });
    for (const card of shadow.querySelectorAll(".source-card")) {
      const open = () => {
        if (card.dataset.offerId) void chrome.runtime.sendMessage({ type: "OPEN_1688_OFFER", offer_id: card.dataset.offerId });
      };
      card.addEventListener("click", open);
      card.addEventListener("keydown", (event) => {
        if (event.key === "Enter") open();
      });
    }
  }
  async function openCrop() {
    if (!currentJob) return;
    cropSource = currentJob.query_image_data_url;
    if (!cropSource) {
      const response = await chrome.runtime.sendMessage({ type: "PREPARE_SOURCE_IMAGE", image_url: currentJob.source_image_url });
      if (!response?.ok) {
        currentJob.error = response?.error || "无法读取原图。";
        currentJob.state = "failed";
        render();
        return;
      }
      cropSource = response.data_url;
    }
    cropMode = true;
    render();
  }
  async function initializeCropCanvas() {
    const canvas = shadow?.querySelector("canvas");
    const selection = shadow?.querySelector(".selection");
    if (!canvas || !selection || !cropSource) return;
    const image = new Image();
    image.src = cropSource;
    await image.decode().catch(() => void 0);
    canvas.width = image.naturalWidth || image.width;
    canvas.height = image.naturalHeight || image.height;
    canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
    let sx = 0;
    let sy = 0;
    let ex = 0;
    let ey = 0;
    let dragging = false;
    const point = (event) => {
      const rect = canvas.getBoundingClientRect();
      return { x: Math.max(0, Math.min(rect.width, event.clientX - rect.left)), y: Math.max(0, Math.min(rect.height, event.clientY - rect.top)) };
    };
    const paint = () => {
      selection.style.display = "block";
      selection.style.left = `${Math.min(sx, ex)}px`;
      selection.style.top = `${Math.min(sy, ey)}px`;
      selection.style.width = `${Math.abs(ex - sx)}px`;
      selection.style.height = `${Math.abs(ey - sy)}px`;
    };
    canvas.addEventListener("pointerdown", (event) => {
      const p = point(event);
      sx = ex = p.x;
      sy = ey = p.y;
      dragging = true;
      canvas.setPointerCapture(event.pointerId);
      paint();
    });
    canvas.addEventListener("pointermove", (event) => {
      if (!dragging) return;
      const p = point(event);
      ex = p.x;
      ey = p.y;
      paint();
    });
    canvas.addEventListener("pointerup", (event) => {
      dragging = false;
      canvas.releasePointerCapture(event.pointerId);
    });
    shadow?.querySelector("[data-crop-apply]")?.addEventListener("click", () => {
      const rect = canvas.getBoundingClientRect();
      const x = Math.min(sx, ex) * canvas.width / rect.width;
      const y = Math.min(sy, ey) * canvas.height / rect.height;
      const width = Math.abs(ex - sx) * canvas.width / rect.width;
      const height = Math.abs(ey - sy) * canvas.height / rect.height;
      if (width < 20 || height < 20 || !currentJob) return;
      const output = document.createElement("canvas");
      output.width = Math.round(width);
      output.height = Math.round(height);
      output.getContext("2d")?.drawImage(canvas, x, y, width, height, 0, 0, output.width, output.height);
      void startSourcingSearch({ asin: currentJob.source_asin, title: currentJob.source_title, image_url: currentJob.source_image_url }, output.toDataURL("image/jpeg", 0.88));
    });
  }
  if (typeof chrome !== "undefined" && chrome.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener((message) => {
      if (message?.type === "SOURCING_JOB_UPDATED" && message.job) handleSourcingJobUpdate(message.job);
    });
    void chrome.runtime.sendMessage({ type: "GET_1688_IMAGE_SEARCH_JOB" }).then((response) => {
      if (response?.job && !["cancelled", "idle"].includes(response.job.state)) handleSourcingJobUpdate(response.job);
    }).catch(() => void 0);
  }

  // fusion/amazon-uk-search-extractor.ts
  function textOf4(element) {
    return cleanText(element?.textContent ?? "");
  }
  function parseCount2(raw) {
    const match = raw.replace(/,/g, "").match(/(\d+(?:\.\d+)?)\s*([KkMm])?/);
    if (!match) return void 0;
    const multiplier = match[2]?.toLowerCase() === "m" ? 1e6 : match[2]?.toLowerCase() === "k" ? 1e3 : 1;
    const value2 = Number(match[1]) * multiplier;
    return Number.isFinite(value2) ? Math.round(value2) : void 0;
  }
  function parseRating2(text) {
    const match = text.match(/([0-5](?:\.\d+)?)\s*out of\s*5/i) || text.match(/\b([0-5](?:\.\d+)?)\b/);
    if (!match) return void 0;
    const value2 = Number(match[1]);
    return value2 >= 0 && value2 <= 5 ? value2 : void 0;
  }
  function marketInfo(card, capturedAt) {
    const cardText = textOf4(card);
    const currentPrice = textOf4(card.querySelector(".a-price .a-offscreen")) || cardText.match(/£\s*[\d,.]+/)?.[0] || void 0;
    const referencePrice = textOf4(card.querySelector(".a-price.a-text-price .a-offscreen")) || cardText.match(/(?:Was|RRP):\s*(£\s*[\d,.]+)/i)?.[1];
    const ratingText = card.querySelector('[aria-label*="out of 5 stars"], .a-icon-star-small')?.getAttribute("aria-label") || cardText;
    const reviewLink = card.querySelector('a[href*="#customerReviews"], a[href*="customerReviews"]');
    const reviewCount = parseCount2(textOf4(reviewLink) || reviewLink?.getAttribute("aria-label") || "");
    const boughtMatch = cardText.match(/(\d[\d,.]*\s*[KkMm]?)\+?\s+bought\s+in\s+past\s+month/i);
    const info = {
      captured_at: capturedAt,
      source: "search-card",
      ...currentPrice ? { current_price: currentPrice.replace(/\s+/g, " ").trim() } : {},
      ...referencePrice ? { reference_price: referencePrice.replace(/\s+/g, " ").trim() } : {},
      ...parseRating2(ratingText) !== void 0 ? { rating: parseRating2(ratingText) } : {},
      ...reviewCount !== void 0 ? { review_count: reviewCount } : {},
      ...boughtMatch ? { bought_past_month: parseCount2(boughtMatch[1]), bought_past_month_display: boughtMatch[0].replace(/\s+/g, " ").trim() } : {}
    };
    return info;
  }
  function originalSearchImageUrl(image) {
    if (!image) return "";
    const srcset = image.getAttribute("srcset") || image.getAttribute("data-srcset") || "";
    const largestSrcsetUrl = srcset.split(",").map((entry) => entry.trim().split(/\s+/)[0]).filter(Boolean).at(-1);
    const url = canonicalizeUrl(largestSrcsetUrl || image.currentSrc || image.getAttribute("data-src") || image.getAttribute("src") || "");
    return url.replace(/\._[A-Z0-9][A-Z0-9_,-]*(?=\.(?:jpe?g|png|webp)(?:[?#]|$))/i, "");
  }
  function cardElements() {
    const cards = [...document.querySelectorAll('div[data-component-type="s-search-result"][data-asin]')];
    return cards.filter((card, index, all) => {
      const asin = card.dataset.asin?.trim() ?? "";
      return /^[A-Z0-9]{10}$/i.test(asin) && all.indexOf(card) === index;
    });
  }
  function cardProduct(card) {
    const asin = (card.dataset.asin ?? "").trim().toUpperCase();
    if (!/^[A-Z0-9]{10}$/.test(asin)) return void 0;
    const title = textOf4(card.querySelector("h2 span, h2"));
    const image = card.querySelector("img.s-image, img[data-image-latency]");
    if (!title && !image) return void 0;
    return {
      asin,
      title: title || image?.alt || asin,
      image_url: originalSearchImageUrl(image),
      source_url: `https://www.amazon.co.uk/dp/${asin}`,
      market_info: marketInfo(card, (/* @__PURE__ */ new Date()).toISOString())
    };
  }
  var buttonStates = /* @__PURE__ */ new Map();
  var hosts = /* @__PURE__ */ new WeakMap();
  var observer;
  function stateLabel(state) {
    if (state === "queued") return "排队中";
    if (state === "capturing") return "采集中";
    if (state === "ready") return "已采集";
    if (state === "failed") return "重试采集";
    return "采集";
  }
  function updateHost(host2, card, image) {
    const cardRect = card.getBoundingClientRect();
    const imageRect = image.getBoundingClientRect();
    host2.style.top = `${Math.max(4, imageRect.bottom - cardRect.top - 10)}px`;
    host2.style.left = `${Math.max(4, imageRect.right - cardRect.left - 10)}px`;
    host2.style.transform = "translate(-100%, -100%)";
  }
  function createHost(card, product) {
    if (hosts.has(card)) return;
    const image = card.querySelector("img.s-image, img[data-image-latency]");
    if (!image) return;
    if (getComputedStyle(card).position === "static") card.style.position = "relative";
    const host2 = document.createElement("span");
    host2.dataset.storesnapperCapture = product.asin;
    host2.style.cssText = "position:absolute;z-index:20;display:none;pointer-events:auto;";
    const shadow2 = host2.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = `
    .buttons { display:flex; align-items:center; gap:6px; }
    button { border: 0; border-radius: 7px; padding: 7px 10px; color: #fff; background: #138a60; box-shadow: 0 3px 12px rgba(0,0,0,.24); cursor: pointer; font: 600 12px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif; white-space: nowrap; }
    button:hover { background: #0d704d; }
    button:disabled { opacity: .7; cursor: wait; }
    .search { display:grid; place-items:center; width:34px; height:34px; padding:0; border-radius:50%; background:#fff; color:#087a55; border:2px solid #15956a; }
    .search:hover { background:#e8f8f1; }
    svg { width:18px; height:18px; fill:none; stroke:currentColor; stroke-width:2.2; }
  `;
    const buttons = document.createElement("span");
    buttons.className = "buttons";
    const searchButton = document.createElement("button");
    searchButton.type = "button";
    searchButton.className = "search";
    searchButton.dataset.action = "sourcing";
    searchButton.title = "搜索1688同款货源";
    searchButton.setAttribute("aria-label", "搜索1688同款货源");
    searchButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8"></circle><path d="m16 16 5 5"></path></svg>';
    searchButton.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      void startSourcingSearch(product);
    });
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.action = "capture";
    button.textContent = stateLabel(buttonStates.get(product.asin) ?? "idle");
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (buttonStates.get(product.asin) === "queued" || buttonStates.get(product.asin) === "capturing") return;
      buttonStates.set(product.asin, "queued");
      button.textContent = stateLabel("queued");
      void chrome.runtime.sendMessage({ type: "START_AMAZON_CAPTURE", product }).catch(() => void 0);
    });
    buttons.append(searchButton, button);
    shadow2.append(style, buttons);
    card.appendChild(host2);
    hosts.set(card, host2);
    const show = () => {
      host2.style.display = "block";
      updateHost(host2, card, image);
    };
    const hide = () => {
      if (!host2.matches(":focus-within")) host2.style.display = "none";
    };
    card.addEventListener("mouseenter", show);
    card.addEventListener("mouseleave", hide);
    card.addEventListener("focusin", show);
    card.addEventListener("focusout", hide);
    window.addEventListener("resize", () => {
      if (host2.style.display !== "none") updateHost(host2, card, image);
    }, { passive: true });
  }
  function renderExistingButtons() {
    for (const card of cardElements()) {
      const product = cardProduct(card);
      if (product) createHost(card, product);
    }
  }
  function updateButtonStates(jobs) {
    for (const job of jobs) buttonStates.set(job.asin, job.capture_state);
    for (const card of cardElements()) {
      const asin = card.dataset.asin?.toUpperCase() ?? "";
      const host2 = hosts.get(card);
      if (!host2) continue;
      const button = host2.shadowRoot?.querySelector('button[data-action="capture"]');
      if (button) {
        const state = buttonStates.get(asin) ?? "idle";
        button.textContent = stateLabel(state);
        button.disabled = state === "queued" || state === "capturing";
      }
    }
  }
  function installAmazonCaptureButtons() {
    if (!isAmazonUkSearchPageUrl(location.href)) return;
    renderExistingButtons();
    observer?.disconnect();
    observer = new MutationObserver(() => renderExistingButtons());
    observer.observe(document.body, { childList: true, subtree: true });
    void chrome.runtime.sendMessage({ type: "GET_AMAZON_CAPTURE_JOBS" }).then((response) => updateButtonStates(response.jobs ?? [])).catch(() => void 0);
  }
  function stopAmazonCaptureButtons() {
    observer?.disconnect();
    observer = void 0;
  }
  if (typeof chrome !== "undefined" && chrome.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener((message) => {
      if (message?.type === "AMAZON_CAPTURE_JOBS_UPDATED") updateButtonStates(message.jobs ?? []);
    });
  }

  // fusion/amazon-uk-detail-sourcing.ts
  var hosts2 = /* @__PURE__ */ new WeakMap();
  var observer2;
  function asinFromUrl() {
    return location.pathname.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})(?:[/?]|$)/i)?.[1]?.toUpperCase() ?? "";
  }
  function currentProduct(image) {
    const asin = asinFromUrl();
    if (!asin) return void 0;
    const imageUrl = canonicalizeUrl(image.getAttribute("data-old-hires") || image.currentSrc || image.getAttribute("src") || "");
    if (!imageUrl) return void 0;
    const title = cleanText(document.querySelector("#productTitle")?.textContent || document.title) || asin;
    return { asin, title, image_url: imageUrl };
  }
  function renderHost(wrapper, image) {
    if (hosts2.has(wrapper)) return;
    if (getComputedStyle(wrapper).position === "static") wrapper.style.position = "relative";
    const host2 = document.createElement("span");
    host2.dataset.storesnapperDetailSourcing = "true";
    host2.style.cssText = "position:absolute;z-index:30;right:14px;bottom:14px;display:none;pointer-events:auto;";
    const shadow2 = host2.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = `
    button { display:grid; place-items:center; width:42px; height:42px; padding:0; border-radius:50%; border:2px solid #15956a; background:#fff; color:#087a55; box-shadow:0 3px 12px rgba(0,0,0,.28); cursor:pointer; }
    button:hover { background:#e8f8f1; } button:disabled { opacity:.55; cursor:not-allowed; }
    svg { width:21px; height:21px; fill:none; stroke:currentColor; stroke-width:2.2; }
  `;
    const button = document.createElement("button");
    button.type = "button";
    button.title = "搜索1688同款货源";
    button.setAttribute("aria-label", "搜索1688同款货源");
    button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8"></circle><path d="m16 16 5 5"></path></svg>';
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const product = currentProduct(image);
      if (product) void startSourcingSearch(product);
    });
    shadow2.append(style, button);
    wrapper.appendChild(host2);
    hosts2.set(wrapper, host2);
    const show = () => {
      host2.style.display = "block";
    };
    const hide = () => {
      if (!host2.matches(":focus-within")) host2.style.display = "none";
    };
    wrapper.addEventListener("mouseenter", show);
    wrapper.addEventListener("mouseleave", hide);
    wrapper.addEventListener("focusin", show);
    wrapper.addEventListener("focusout", hide);
  }
  function renderExistingDetailButton() {
    if (!isAmazonUkProductPageUrl(location.href)) return;
    const image = document.querySelector("#landingImage");
    const wrapper = image?.closest("#imgTagWrapperId") ?? image?.parentElement;
    if (image && wrapper) renderHost(wrapper, image);
  }
  function installAmazonDetailSourcingButton() {
    if (!isAmazonUkProductPageUrl(location.href)) return;
    renderExistingDetailButton();
    observer2?.disconnect();
    observer2 = new MutationObserver(() => renderExistingDetailButton());
    observer2.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["src", "data-old-hires"] });
  }
  function stopAmazonDetailSourcingButton() {
    observer2?.disconnect();
    observer2 = void 0;
    for (const wrapper of [...document.querySelectorAll("[data-storesnapper-detail-sourcing]")]) wrapper.remove();
  }

  // fusion/content.ts
  void chrome.runtime.sendMessage({ type: "CONTENT_READY" }).catch(() => void 0);
  function isSupportedPage() {
    return isSupportedProductPageUrl(location.href);
  }
  function isPinduoduoPage() {
    return /^https:\/\/mobile\.yangkeduo\.com\/goods\.html(?:[?#]|$)/i.test(location.href);
  }
  function isAmazonUkPage() {
    return /^https:\/\/www\.amazon\.co\.uk\/(?:[^?#/]+\/)?(?:dp|gp\/product)\/[A-Z0-9]{10}(?:[/?#]|$)/i.test(location.href);
  }
  function isAmazonUkSearchPage() {
    return /^https:\/\/www\.amazon\.co\.uk\/(?:s|gp\/search|gp\/bestsellers|gp\/new-releases|gp\/goldbox)(?:[/?#]|$)/i.test(location.href);
  }
  function pageMode() {
    if (isAmazonUkPage() || /^https:\/\/detail\.1688\.com\/offer\//i.test(location.href) || isPinduoduoPage()) return "product";
    if (isAmazonUkSearchPage()) return "search";
    return "unsupported";
  }
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "REQUEST_PAGE_MODE") {
      sendResponse({ ok: true, mode: pageMode() });
      return true;
    }
    if (message?.type !== "REQUEST_SNAPSHOT") return void 0;
    if (!isSupportedPage()) {
      const response = { ok: false, error: "Current page is not a supported 1688, Pinduoduo, or Amazon UK product page." };
      sendResponse(response);
      return true;
    }
    const extract = isAmazonUkPage() ? extractAmazonUkProductSnapshot : isPinduoduoPage() ? extractPinduoduoProductSnapshot : extractProductSnapshot;
    void extract().then((snapshot) => sendResponse({ ok: true, snapshot })).catch((error) => sendResponse({ ok: false, error: error instanceof Error ? error.message : "Page extraction failed." }));
    return true;
  });
  if (isAmazonUkSearchPageUrl(location.href)) {
    installAmazonCaptureButtons();
    stopAmazonDetailSourcingButton();
  } else if (isAmazonUkPage()) {
    stopAmazonCaptureButtons();
    installAmazonDetailSourcingButton();
  } else {
    stopAmazonCaptureButtons();
    stopAmazonDetailSourcingButton();
  }
})();

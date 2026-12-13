(() => {
  const seller = /^seller(?:[.-][a-z0-9-]+)*\.(?:tiktok\.com|tiktokshopglobalselling\.com|tiktokshop\.com)$/i;
  const visible = el => el.getClientRects().length && getComputedStyle(el).visibility !== "hidden";
  const text = el => el.innerText.trim().replace(/\s+/g, " ");
  const headers = /^(?:关键词|参考图片|类目|线索来源|潜在商品来源|搜索次数|在售商品|操作|排名|商品|商品名称|商品信息|商品图片|商品数|店铺|店铺名称|店铺信息|GMV|销量|销售额|成交额|商品销量|点击次数|点击率|同款商品数|直播账号|带货达人|表现最佳的视频|子类目|在售商品数|近30天销量|价格|keyword|category|product source|searches|search volume|products? for sale|rank|product|shop|units sold|sales|clicks|ctr|action)$/i;
  const tabs = /^(?:热门关键词|高潜力商品|热门子类目|商品榜|店铺榜|总榜|商品卡|新品榜?|直播榜?|短视频榜?|达人榜?|近\d{1,3}天|过去\d{1,3}天|trending keywords|popular (?:products|subcategories|keywords))$/i;
  const numeric = /^[-–—~+.,%£$€¥\d\s万千亿kKmMbB<>至/]+$/;
  const metricKey = /^(?:(?:search|selling|sold|sale|sales|product|online_product|active_product|on_sale_product|item|view|click|order|sku|impression|show|shop|total|page|rank|query|pay|trade|available_product|market_product|related_product|pv|gmv|ctr|price|unit|units)(?:_(?:cnt|count|num|number|total|amount|value|range|volume|pv|uv|sold|quantity|size|index|no|id_str|30d|7d|28d|price|rank|rate|times|min|max|display|str|text)){0,3}|page_size|offset|limit|has_more|has_next|total_pages|total_items|currency|currency_code|min|max|value|count|amount|display_value|start_date|end_date)$/;
  const labelKey = /^(?:(?:search|hot|product|category|leaf_category|opportunity|potential_product|shop|keyword|query|source|clue|recommend|item|sub_category|sub_category_name|brand|tag|first_category|second_category|third_category)(?:_(?:word|keyword|title|name|source|type|id|id_str|text|label)){0,2}|word|title|name)$/;
  const secret = /token|auth|cookie|secret|session|sign|password|credential|account|address|login|passcode|email|phone|csrf|headers?|request|fingerprint|device|user|buyer|payment|passport|tracking/i;
  const keyName = key => key.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();

  function session(update) {
    const report = { schema: "seller-diagnostic/1", started: new Date().toISOString(), frames: [], responses: [], events: [],
      counters: { json: 0, errors: 0, skippedLarge: 0, truncated: 0, pending: 0 } };
    const counts = report.counters;
    const aliases = new Map();
    const alias = s => {
      if (!s) return "";
      if (!aliases.has(s)) {
        if (aliases.size >= 20000 || s.length > 500) return "omitted";
        aliases.set(s, "ref" + (aliases.size + 1));
      }
      return aliases.get(s);
    };
    // Untrusted strings (including names and IDs) never leave the tab verbatim.
    function field(v, metric = false) {
      const s = String(v ?? "").trim().replace(/\s+/g, " ");
      if (!s) return "";
      if (/^(热门视频|未满足需求|热搜商品|飙升关键词|GBP|USD|EUR)$/i.test(s)) return s;
      if (metric && s.length <= 48 && !/\d{14}/.test(s) && numeric.test(s)) return s;
      return alias(s.replace(/^#\s*/, ""));
    }
    const since = () => Math.round(performance.now() - start);
    const start = performance.now();
    let active = true;
    function sample(data, via, status, url) {
      if (!active) return;
      counts.json++;
      const fields = [];
      let budget = 12000;
      function walk(obj, path, depth, relevant = false) {
        if (!obj || typeof obj !== "object" || depth > 10 || budget-- <= 0 || fields.length >= 400) return;
        if (Array.isArray(obj)) {
          obj.slice(0, 24).forEach((item, i) => walk(item, path + "[" + i + "]", depth + 1, relevant));
          if (obj.length > 24) counts.truncated++;
          return;
        }
        for (const [key, value] of Object.entries(obj)) {
          if (--budget < 0 || fields.length >= 400) break;
          if (secret.test(key) || !/^[a-zA-Z_][a-zA-Z_0-9]{0,48}$/.test(key)) continue;
          const k = keyName(key);
          const metric = metricKey.test(k);
          const label = labelKey.test(k);
          const group = /^(?:data|result|list|pagination|page_info|items|records|info|metrics|products|keywords|categories|opportunities|(?:product|shop|rank|category|keyword|opportunity|search|item|market|metric|stat|trend|recommend|hot|business|sales|page|source|price|gmv|display|value|range|sub_category)(?:_(?:list|info|data|stats|stat|metrics|detail|items|range|result|page|rank|opportunity|products|keywords)){1,3})$/.test(k);
          const child = path + "." + (metric || label || group ? key : "_");
          if (value && typeof value === "object") walk(value, child, depth + 1, relevant || group || metric);
          else if ((metric || label) && (relevant || !/^(name|value|title|amount|min|max|count)$/.test(k))) {
            fields.push([child, value == null ? null : typeof value === "boolean" ? value : field(value, metric)]);
          }
        }
      }
      walk(data, "$", 0);
      if (budget <= 0 || fields.length >= 400) counts.truncated++;
      if (fields.some(([path]) => /keyword|word|product|category|rank|gmv|sale|sold|search|click|shop|opportunity/i.test(path))) {
        const endpoint = alias(new URL(url).pathname);
        if (report.responses.length < 24) report.responses.push({ ms: since(), via, endpoint, status, fields });
        else counts.truncated++;
      }
    }
    function snapshot() {
      if (!active) return;
      const selected = [...document.querySelectorAll('[aria-selected="true"],[class*="active"],[aria-current="page"]')]
        .filter(visible).map(text).filter(s => tabs.test(s)).slice(0, 8);
      const tables = [];
      const nodes = [...document.querySelectorAll('table,[role="table"],[role="grid"],.core-table-body')].filter(visible);
      for (const table of nodes.slice(0, 8)) {
        const core = table.matches(".core-table-body");
        const parent = core ? table.closest(".core-table-container") || table.parentElement : table;
        const names = [...parent.querySelectorAll('thead th,[role="columnheader"]')].slice(0, 30).map(text);
        const columns = names.map(s => headers.test(s) ? s : alias(s));
        const rows = [...table.querySelectorAll('tbody tr,.core-table-tr,[role="row"]')].filter(visible);
        const examples = [...new Set([...rows.slice(0, 15), ...rows.slice(-2)])].map(row => {
          const cells = [...row.children].filter(el => el.matches('td,.core-table-td,[role="cell"],[role="gridcell"]'));
          const values = cells.slice(0, 30).map((cell, i) => field(text(cell), headers.test(names[i]) && !/关键词|商品名称|keyword|店铺|^商品$|类目|shop|^product$/i.test(names[i])));
          const links = [...row.querySelectorAll("a[href]")].slice(0, 6).map(a => {
            const url = new URL(a.href, location.href);
            const id = url.pathname.match(/\/(?:product|products|item)\/(\d+)(?:\/|$)/)?.[1] || url.searchParams.get("product_id");
            return id && /^\d+$/.test(id) ? alias(id) : "other";
          });
          return { values, links, height: row.offsetHeight, top: row.offsetTop };
        });
        tables.push({ layout: core ? "core" : table.tagName, columns, count: rows.length, examples,
          scroll: [table.scrollTop, table.clientHeight, table.scrollHeight] });
      }
      const pages = [...document.querySelectorAll('[class*="pagination"],[aria-current="page"]')].filter(visible)
        .map(text).filter(s => /^[\d\s,~–—/页共条到.-]{1,45}$/.test(s)).slice(0, 8);
      const cards = [...document.querySelectorAll('main [class*="card"],[role="listitem"],[class*="product-card"]')]
        .filter(visible).slice(0, 12).map(el => ({
          tag: el.tagName, children: el.childElementCount, images: el.querySelectorAll("img").length,
          labels: [...el.querySelectorAll("span,bdi")].slice(0, 30).map(text)
            .map(s => headers.test(s) ? s : field(s, /[£$€%万+]|[kKmM]$/.test(s)))
        }));
      const frame = { selected, tables, cards, pages, collected: window.__crawlHubCollectionPreview?.item_count };
      if (!Number.isSafeInteger(frame.collected)) delete frame.collected;
      const signature = JSON.stringify(frame);
      if (signature !== last) {
        last = signature;
        if (report.frames.length >= 32) { report.frames.splice(1, 1); counts.truncated++; }
        report.frames.push({ ms: since(), ...frame });
      }
      update(report);
    }
    let last;
    const capture = () => { try { snapshot(); } catch { counts.errors++; } };
    const ok = url => {
      const u = new URL(url, location.href);
      return u.protocol === "https:" && (seller.test(u.hostname) || /^(?:[\w-]+\.)*tiktokshopglobalselling\.com$/.test(u.hostname))
        && !secret.test(u.pathname);
    };
    const cap = 3000000;
    const parse = body => {
      if (body.length > cap) { counts.skippedLarge++; return; }
      // Preserve unquoted long product IDs before JS rounds them.
      return JSON.parse(body.replace(/("(?:product|item)_?id"\s*:\s*)(\d{16,})(?=\s*[,}])/gi, '$1"$2"'));
    };
    const originalFetch = window.fetch;
    async function read(response) {
      if (!active || !ok(response.url) || !/json/i.test(response.headers.get("content-type") || "")) return;
      if (+response.headers.get("content-length") > cap) { counts.skippedLarge++; return; }
      const reader = response.clone().body.getReader();
      const decoder = new TextDecoder();
      let body = "";
      counts.pending++;
      try {
        while (active) {
          const { done, value } = await reader.read();
          if (done) { sample(parse(body + decoder.decode()), "fetch", response.status, response.url); return; }
          body += decoder.decode(value, { stream: true });
          if (body.length > cap) { counts.skippedLarge++; break; }
        }
        void reader.cancel().catch(() => {});
      } finally { counts.pending--; }
    }
    function observeFetch(...args) {
      const result = originalFetch.apply(this, args);
      result.then(response => read(response).catch(() => counts.errors++), () => counts.errors++);
      return result;
    }
    const originalSend = XMLHttpRequest.prototype.send;
    function observeSend(...args) {
      this.addEventListener("loadend", function () {
        if (!active) return;
        try {
          if (!ok(this.responseURL) || !/json/i.test(this.getResponseHeader("content-type") || "")) return;
          if (this.responseType === "json") sample(this.response, "xhr", this.status, this.responseURL);
          else if (!this.responseType || this.responseType === "text") sample(parse(this.responseText), "xhr", this.status, this.responseURL);
        } catch { counts.errors++; }
      }, { once: true });
      return originalSend.apply(this, args);
    }
    window.fetch = observeFetch;
    XMLHttpRequest.prototype.send = observeSend;
    const log = ({ detail }) => {
      if (report.events.length >= 500 || !["scanning", "loading", "stopped", "completed", "failed"].includes(detail?.phase)) return;
      const entry = { ms: since(), phase: detail.phase };
      for (const key of ["total_count", "added_count", "scroll_top", "scroll_height"]) {
        if (Number.isFinite(detail[key])) entry[key] = detail[key];
      }
      report.events.push(entry);
    };
    document.addEventListener("crawlHub:scan-progress", log);
    capture();
    const timer = setInterval(capture, 1000);
    return () => {
      capture();
      active = false;
      document.removeEventListener("crawlHub:scan-progress", log);
      clearInterval(timer);
      if (window.fetch === observeFetch) window.fetch = originalFetch;
      if (XMLHttpRequest.prototype.send === observeSend) XMLHttpRequest.prototype.send = originalSend;
      aliases.clear();
      return report;
    };
  }

  window.__crawlHubMountDiagnostics = shadow => {
    if (!seller.test(location.hostname) || location.protocol !== "https:") return;
    const get = id => shadow.getElementById(id);
    get("sellerDiagnostic").hidden = false;
    const info = get("diagInfo");
    let finish;
    function buttons(running) {
      get("diagStart").hidden = running;
      get("diagCancel").hidden = get("diagExport").hidden = !running;
      get("observe").disabled = running;
    }
    function stop(save = false) {
      if (!finish) return;
      const report = finish();
      finish = null;
      buttons(false);
      if (!save) { info.textContent = "已停止并放弃样本"; return; }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([JSON.stringify(report)], { type: "application/json" }));
      a.download = "CrawlHub-diagnostic-" + Date.now() + ".json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      info.textContent = "已停止，已请求下载。业务响应 " + report.responses.length + " 条。";
    }
    get("diagStart").onclick = () => {
      if (finish) return;
      buttons(true);
      finish = session(r => {
        info.textContent = "诊断中 · 快照 " + r.frames.length + " · 业务响应 " + r.responses.length +
          " · 解析中 " + r.counters.pending + "。请翻页或切换筛选，勿刷新网页。";
      });
    };
    get("diagCancel").onclick = () => stop();
    get("diagExport").onclick = () => stop(true);
    return () => stop();
  };
})();

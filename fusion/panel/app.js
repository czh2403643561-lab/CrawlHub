import { bindSnapshot } from "./preview";
import { reviewReason } from "../filter";
import { makeCard } from "./card";
import * as lib from "./library";
const esc = (s) =>
  String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const send = (type, params = {}) =>
  chrome.runtime.sendMessage({ type, ...params });
export function startPanel(root, dock) {
  const $ = (id) => root.getElementById(id);
  const current = async () =>
    dock
      ? { url: location.href }
      : (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
  const isAli = (u) => /^https:\/\/detail\.1688\.com\/offer\/\d+\.html/.test(u);
  let page = {},
    tab = "product",
    sheet = "",
    snap,
    expand = false,
    job,
    jobs = [],
    loading = false,
    auto = true,
    hover = true,
    more = false,
    notice = "",
    task = "",
    copying = false,
    retry,
    preview,
    revision = 0,
    saving = false,
    library;
  const groups = {
    main: "轮播图",
    detail: "详情图",
    video: "视频",
    sus: "待确认",
  };
  const active = () => (tab === "tasks" ? job : snap);
  const assetUrl = (a) => a?.resolved_url || a?.source_url || "";
  const photo = (a, cls = "") =>
    `<img class="${cls}" referrerpolicy="no-referrer" alt="素材" loading="lazy" src="${esc(a?.type === "video" ? a.poster_url : assetUrl(a))}">`;
  function model(s, ids) {
    const fast = s.platform === "1688";
    let { main, detail, video } = s.assets;
    let sus = fast ? detail.filter(reviewReason) : [];
    let lists = {
      main,
      detail: detail.filter((a) => !sus.includes(a)),
      video,
      sus,
    };
    let all = Object.values(lists).flat();
    return {
      s,
      lists,
      all,
      picks: new Set(
        ids ??
          ((fast ? auto : s.platform === "amazon_uk")
            ? (fast ? main : all)
                .filter((a) => !sus.includes(a) && a.type !== "video")
                .map((a) => a.asset_id)
            : []),
      ),
    };
  }
  function group(x, k) {
    const arr = x.lists[k];
    if (!arr.length) return "";
    if (k === "video" && x.s.platform === "1688") {
      return box(
        spread(
          "<b>商品视频 · 自动打包</b>" +
            arr
              .map((asset, i) =>
                link("zoom:" + x.all.indexOf(asset), "预览" + (i + 1)),
              )
              .join(""),
        ),
      );
    }
    const n = arr.filter((a) => x.picks.has(a.asset_id)).length;
    return `<section class="group" data-group="${k}">${spread(`<h3>${groups[k]}<span>${n} / ${arr.length}</span></h3>` + link("group:" + k, n === arr.length ? "清空" : "全选"))}<div class="tilegrid ${k === "sus" ? "sus" : ""}">${arr
      .map((a) => {
        let i = x.all.indexOf(a),
          on = x.picks.has(a.asset_id);
        return `<div class="tile ${on ? "sel" : ""}">${B("pick:" + i, photo(a) + `<span class="check">${I("ok", 15)}</span>${k === "sus" ? '<span class="why">' + reviewReason(a) + "</span>" : ""}${k === "video" ? '<span class="play">' + I("play") + "</span>" : ""}`, "photo", false, "勾选素材 " + (i + 1))}${B("zoom:" + i, I("expand", 14), "zoom", false, "放大预览")}</div>`;
      })
      .join("")}</div></section>`;
  }
  function grid(x) {
    return (
      ["main", "detail", "video"].map((k) => group(x, k)).join("") +
      (x.s.platform === "1688" && !x.s.assets.detail.length
        ? note("未读取到详情图，请展开网页详情后重试。", "warn")
        : "") +
      (x.lists.sus.length
        ? B(
            "sus",
            "待确认 " +
              x.lists.sus.length +
              " 张 · 异常尺寸，可勾回" +
              I("down"),
            "suspect full",
          ) + `<div id="sus" ${more ? "" : "hidden"}>${group(x, "sus")}</div>`
        : "")
    );
  }
  const title = (s) => esc(s.title_en || s.title_cn || "标题未识别");
  function product(x) {
    if (!x)
      return loading
        ? empty("image", "正在识别商品…", "读取轮播图和详情图")
        : isAli(page.url)
          ? empty(
              "image",
              "未读取到图片",
              "展开页面详情后可重新识别",
              btn("refresh", "重新识别"),
            )
          : empty(
              "bag",
              "尚未采集商品",
              "1688 详情页自动识别，拼多多和 Amazon UK 可手动刷新。",
              btn("refresh", "刷新当前页"),
            );
    let s = x.s;
    return (
      (tab === "tasks"
        ? link("back", "‹ 返回任务")
        : !sameProduct(page.url, s.source_url)
          ? note(
              "网页已切换，仍保留原快照。" + link("refresh", "刷新当前页"),
              "warn",
            )
          : "") +
      `<div class="box snapshot">${spread(`<span class="tag">${I("lock", 13)} ${{ amazon_uk: "Amazon UK", pinduoduo: "拼多多" }[s.platform] || "1688"} 快照</span><small>${new Date(s.captured_at).toLocaleTimeString()} ${s.platform === "1688" ? "已识别" : "已锁定"}</small>`)}<div class="row">${x.all.length ? photo(x.all[0], "tiny") : ""}<div class="grow"><b>${title(s)}</b><small>ID　${esc(s.offer_id)}</small>${spread("<strong>" + esc(s.market_info?.current_price || s.commercial.price.display || "—") + "</strong>" + link("info", "规格与详情 ›"))}</div></div></div>` +
      grid(x) +
      (s.platform === "amazon_uk"
        ? B(
            "archive",
            I("folder") + "保存已选到资料库",
            "outline",
            !x.picks.size || saving,
          )
        : "")
    );
  }
  function info(s) {
    let c = s.commercial,
      m = s.market_info || {};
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
      全网销量: c.sales?.network_sales?.display,
    };
    return (
      "<b>" +
      title(s) +
      "</b>" +
      Object.entries(fields)
        .filter(([, v]) => v != null && v !== "")
        .map(([k, v]) => pair(k, esc(v)))
        .join("") +
      [
        ...s.sku.map((g) => [
          g.name,
          g.values
            .map((v) => v.value + " " + (v.price?.display || ""))
            .join(" / "),
        ]),
        ...s.attributes.map((a) => [a.name, a.value]),
      ]
        .map(
          ([k, v]) => "<p><small>" + esc(k) + "</small><br>" + esc(v) + "</p>",
        )
        .join("") +
      (s.about_this_item || []).map((v) => "<p>" + esc(v) + "</p>").join("") +
      esc(s.description_cn) +
      note(esc(s.warnings.join(" · ") || "仅显示网页可见信息"))
    );
  }
  function folder() {
    return box(
      spread(
        "<b>Amazon UK 资料库</b>" +
          link("folder", library?.name ? "更换" : "设置目录"),
      ) +
        esc(library?.name || "未设置") +
        (library?.state === "needs-permission" ? btn("grant", "恢复授权") : ""),
    );
  }
  function queue() {
    return (
      spread(
        "<h3>Amazon UK · 批量采集</h3>" +
          link(
            "clear",
            "清空任务",
            saving ||
              jobs.some((j) =>
                ["queued", "capturing"].includes(j.capture_state),
              ),
          ),
      ) +
      folder() +
      (jobs.length
        ? jobs
            .map((j) =>
              box(
                row(
                  photo({ resolved_url: j.image_url }, "tiny") +
                    '<div class="grow"><b>' +
                    esc(j.title) +
                    "</b><br><small>" +
                    esc(j.asin) +
                    " · " +
                    esc(j.market_info?.current_price || "") +
                    "</small></div>",
                ) +
                  spread(
                    "<span>" +
                      esc(
                        j.error ||
                          {
                            queued: "排队中",
                            capturing: "采集中",
                            ready:
                              j.save_state === "saved" ? "已归档" : "待保存",
                            failed: "失败",
                          }[j.capture_state],
                      ) +
                      "</span>" +
                      row(
                        j.snapshot
                          ? link("job:" + j.asin, "选图详情") +
                              link("save:" + j.asin, "全部入库", saving)
                          : j.capture_state === "failed"
                            ? link("retry:" + j.asin, "重试")
                            : link("cancel:" + j.asin, "取消"),
                      ),
                  ),
              ),
            )
            .join("")
        : empty(
            "task",
            "暂无任务",
            "在 Amazon UK 搜索页悬停商品图片，点击采集或搜同款。",
          ))
    );
  }
  function tools() {
    let items =
      tab === "data"
        ? [
            [
              "collectionMode",
              "data",
              "数据采集",
              "关键词、榜单、通用表格、导出",
            ],
            [
              "productDetailMode",
              "bag",
              "TikTok 商品采集",
              "商品信息、SKU、图片与 JSON",
            ],
          ]
        : [
            [
              "analysisMode",
              "expand",
              "页面分析",
              "采样、网络线索、analysis.json",
            ],
            [
              "bindingMode",
              "task",
              "商品绑定与提报",
              "扫描、词库同步、单件及批量提报",
            ],
            ["diagnostic", "data", "商机 / 榜单诊断", "在原页面手动启停并导出"],
          ];
    return (
      "<h3>页面工具</h3>" +
      items
        .map(([id, k, t, m]) =>
          B(
            "open:" + id,
            I(k, 22) +
              `<div class="grow"><b>${t}</b><p class="small">${m}</p></div>` +
              I("right"),
            "box taskbtn",
          ),
        )
        .join("") +
      note("点击后在当前网页打开原操作面板，保留页面采样和导出设置。")
    );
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
    feedbackTimer = setTimeout(() => (label.textContent = ""), 1600);
  }
  function syncPrefs() {
    for (const [key, on] of Object.entries({ expand, auto, hover }))
      root
        .querySelector('.prefSwitch[data-a="' + key + '"]')
        ?.setAttribute("aria-checked", String(on));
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
          { enabled: next },
        );
        if (response?.enabled !== next) throw Error("保存失败");
        hover = next;
      } else {
        await chrome.storage.local.set({
          [key === "auto" ? "hubPreselect" : "hubOfferAutoOpen"]: next,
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
    let x = active(),
      body = "",
      foot = "",
      t = "";
    if (sheet === "settings") {
      t = '偏好与保存位置 <small id="saved" role="status"></small>';
      body =
        box(
          spread("1688 详情页自动展开" + prefSwitch("expand", expand)) +
            "<small>关闭时显示右侧小图标，点击打开浏览器侧栏。开启时自动显示页内侧栏。</small>" +
            spread("1688 默认勾选轮播图" + prefSwitch("auto", auto)) +
            "<small>下次识别时生效。详情图需手动勾选，异常尺寸在待确认中。</small>" +
            (dock
              ? ""
              : spread("TikTok 悬停搜图" + prefSwitch("hover", hover))),
        ) +
        (dock ? "" : '<div id="prefFolder">' + folder() + "</div>") +
        note("散图和 ZIP 使用浏览器默认下载位置，数据导出目录在网页面板设置。");
    } else if (sheet === "info") {
      t = "规格与详情";
      body = info(x.s);
    } else {
      t = "下载已选";
      let n = x.all.filter(
        (a) => x.picks.has(a.asset_id) && a.type !== "video",
      ).length;
      body =
        B("images", "直接下载 " + n + " 张图片 · 商品文件夹", "outline", !n) +
        (x.s.platform === "1688"
          ? ""
          : btn("zip", "ZIP 素材包 · 含商品资料和已选素材")) +
        note(
          x.s.platform === "1688"
            ? "仅保存已选图片，重名文件自动编号。"
            : "视频仅包含在 ZIP。重名文件自动编号。",
        );
    }
    return `<div class="sheet"><article role="dialog"><header><h2>${t}</h2>${icon("close", "x", "关闭")}</header><div id="inner" class="scroll"><div class="stack">${body}</div></div>${foot ? "<footer>" + foot + "</footer>" : ""}</article></div>`;
  }
  function eligible(x) {
    return x.s.platform === "1688"
      ? [...x.lists.main, ...x.lists.detail]
      : x.all;
  }
  function footer(x) {
    const count = '<span id="count"></span>';
    if (x.s.platform !== "1688")
      return (
        "<footer>" +
        row(count + link("all", "全选")) +
        btn("options", I("save") + "下载已选") +
        "</footer>"
      );
    return `<footer class="offer-actions">${spread(row(count + link("all", "全选常规")) + link("options", "按商品建文件夹"))}
 ${row(B("card", copying ? "生成中…" : "复制商品快照", "outline") + btn("direct", "快速取图") + B("zip", "Agent 素材包", "outline"))}
 <small id="cardStatus" role="status"></small></footer>`;
  }
  function updateSelection(x) {
    const action = (a) => root.querySelector('[data-a="' + a + '"]');
    if (!x || !$("count")) return;
    const list = eligible(x),
      ali = x.s.platform === "1688";
    const on = list.length && list.every((a) => x.picks.has(a.asset_id));
    const videos = x.lists.video.filter((a) => x.picks.has(a.asset_id)).length;
    const n = x.picks.size - videos;
    $("count").textContent =
      "已选 " + n + " 张" + (videos ? " + " + videos + " 视频" : "");
    action("all").textContent = ali
      ? on
        ? "清空常规"
        : "全选常规"
      : on
        ? "清空"
        : "全选";
    action("all").disabled = !list.length;
    for (const [key, arr] of Object.entries(x.lists)) {
      const el = root.querySelector('[data-group="' + key + '"]');
      if (!el) continue;
      const picked = arr.filter((a) => x.picks.has(a.asset_id)).length;
      el.querySelector("h3 span").textContent = picked + " / " + arr.length;
      el.querySelector(".link").textContent =
        picked === arr.length ? "清空" : "全选";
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
      action("card").disabled =
        copying || !!task || loading || !cardPhotos(x).length;
      showCardState(x);
      action("direct").disabled = copying || !!task || !n;
      action("zip").disabled = copying || !!task || !x.all.length;
    }
    action("options").disabled = copying || !!task || !(ali ? n : x.picks.size);
    if (action("archive")) action("archive").disabled = saving || !x.picks.size;
  }
  let hideSnapshot;
  function render(reset = false) {
    hideSnapshot?.();
    let pos = reset ? 0 : $("scroll")?.scrollTop,
      inner = $("inner")?.scrollTop;
    let x = tab === "tasks" ? job : tab === "product" ? snap : null;
    const nav = dock
      ? []
      : [
          ["product", "bag", "商品"],
          ["tasks", "task", "任务"],
          ["data", "data", "采集"],
          ["tools", "more", "工具"],
        ];
    $("side").innerHTML =
      `<header><div class="brand row">${logo}CrawlHub</div>${row((dock ? icon("native", "panel", "打开浏览器侧栏") : "") + icon("refresh", "refresh", "刷新当前商品", loading) + icon("settings", "gear", "偏好设置") + icon("min", "minus", "关闭侧栏"), "row squeeze")}</header><div class="nav">${nav.map(([a, k, t]) => B("tab:" + a, I(k) + t + (a === "tasks" && jobs.length ? '<span class="count">' + jobs.length + "</span>" : ""), a === tab ? "active" : "")).join("")}</div><div id="scroll" class="scroll"><div class="stack">${tab === "product" || x ? product(x) : tab === "tasks" ? queue() : tools()}</div></div>${x ? footer(x) : ""}${modal()}<div id="msg" aria-live="polite"></div>`;
    updateSelection(x);
    const button = root.querySelector('[data-a="card"]');
    if (button)
      hideSnapshot = bindSnapshot(
        button,
        () => prepare(x).promise,
        current,
        dock,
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
      $("msg").innerHTML = t
        ? `<div class="toast">${spread("<span>" + esc(t) + "</span>" + (task ? link("stop", "取消") : row((retry ? link("again", "重试失败项") : "") + icon("dismiss", "x", "关闭提示"))))}</div>`
        : "";
  }
  const offerKey = (u) => (isAli(u) ? new URL(u).pathname : "");
  const sameProduct = (a, b) =>
    a === b || (!!offerKey(a) && offerKey(a) === offerKey(b));
  let sequence = 0,
    nativePort;
  async function read(manual = false) {
    const p = manual ? await current() : page;
    if (manual && (loading || copying)) return;
    if (
      !/^https:\/\/(detail\.1688\.com\/offer\/|mobile\.yangkeduo\.com\/goods\.html|www\.amazon\.co\.uk\/.*(?:dp|gp\/product)\/)/i.test(
        p.url,
      )
    )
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
      const res = dock
        ? await dock.get(manual)
        : await send("GET_SNAPSHOT", { tabId: p.id, force: manual });
      const now = await current();
      if (
        seq !== sequence ||
        (!(isAli(p.url) && !isAli(now.url)) &&
          (now.id !== p.id || !sameProduct(p.url, now.url)))
      )
        return;
      const s = res?.snapshot;
      if (!s?.offer_id || (!s.assets.main.length && !s.assets.detail.length))
        throw Error(res?.error || "未识别到图片，请展开详情后重试");
      if (
        !sameProduct(s.source_url, p.url) ||
        (isAli(p.url) && offerKey(p.url) !== "/offer/" + s.offer_id + ".html")
      )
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
    el.textContent = ["failed", "partial"].includes(x.cardState?.kind)
      ? x.cardState.text
      : "";
    const b = root.querySelector('[data-a="card"]');
    if (b)
      b.textContent = copying
        ? "复制中…"
        : x.cardState?.kind === "done" && Date.now() - x.cardState.at < 1500
          ? "已复制"
          : "复制商品快照";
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
          state,
        });
      } catch {}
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
      },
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
    const valid = () =>
      seq === sequence &&
      snap === x &&
      (!dock || sameProduct(location.href, x.s.source_url));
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
      png.catch(() => {});
      const item = new ClipboardItem({ "image/png": png });
      const [card] = await Promise.all([
        result,
        navigator.clipboard.write([item]),
      ]);
      if (valid())
        markCard(
          x,
          card.warning ? "partial" : "done",
          card.warning || "已复制",
        );
      if (card.skipped && x.card === prepared) x.card = null;
    } catch (e) {
      if (valid())
        markCard(
          x,
          "failed",
          e instanceof DOMException ? "复制失败，请返回面板重试" : e.message,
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
    if (mode === "images" || (mode === "zip" && x.s.platform !== "1688"))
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
              list.map((a) => ({ ...a, selected: ids.includes(a.asset_id) })),
            ]),
          ),
        },
        selected_asset_ids: ids,
        task,
        quick: mode === "direct",
        download_mode: mode === "zip" ? "zip" : "images",
      });
      if (r?.failures?.length && active() === x)
        retry = () => transfer(x, r.failures, mode);
      notice = r?.ok
        ? (r.clipboardWarning || (mode === "zip" ? "ZIP 已保存并复制文件" : "已保存至下载目录 / " + (r.folder || x.s.offer_id + "_*")))
        : x.s.offer_id + " · " + (r?.error || "下载中断");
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
        await lib.requestLibraryPermission();
      else if (library?.state !== "ready") await lib.chooseLibraryFolder();
      const old = await lib.findLibraryEntry(x.s.offer_id);
      if (
        old &&
        !confirm(
          "该 ASIN 已归档。新目录写入并核验索引后将移除旧目录 " +
            old.relative_path +
            "，是否替代？",
        )
      )
        return;
      await navigator.locks.request("hub-archive", async () => {
        const latest = await lib.findLibraryEntry(x.s.offer_id);
        if (latest?.relative_path !== old?.relative_path)
          throw Error("资料库已变化，请重新确认");
        const r = await lib.saveSnapshotToLibrary(
          x.s,
          ids,
          (p) => status("归档 " + p.completed + " / " + p.total),
          { replace: !!old },
        );
        if (jobs.some((j) => j.asin === x.s.offer_id))
          await send("UPDATE_AMAZON_CAPTURE_SAVE", {
            asin: x.s.offer_id,
            state: "saved",
            path: r.relativePath,
          });
        status("已归档 " + r.relativePath);
      });
    } finally {
      saving = false;
      library = await lib.getLibraryStatus();
      render();
    }
  }
  async function openMode(mode) {
    let target = { tabId: (await current()).id };
    await chrome.scripting.executeScript({ target, files: ["content.js"] });
    await chrome.scripting.executeScript({
      target,
      world: "MAIN",
      files: ["diagnostics.js", "analyzer.js"],
    });
    await chrome.scripting.executeScript({
      target,
      world: "MAIN",
      args: [mode],
      func: (id) => {
        window.__crawlHub.installPanel();
        const root = window.__crawlHubPanelHost.shadowRoot;
        root.getElementById("content").hidden = false;
        if (id === "diagnostic") root.querySelector("#diagStart")?.focus();
        else root.getElementById(id)?.click();
      },
    });
    status("已打开网页面板");
  }
  function zoom(i) {
    let x = active(),
      a = x.all[i];
    preview = i;
    $("light").innerHTML =
      `<div class="viewer"><div class="spread">${i + 1} / ${x.all.length}　${Number(a.width) || "?"} × ${Number(a.height) || "?"}${icon("exit", "x", "关闭")}</div><div class="frame" data-a="scale">${a.type === "video" ? '<video controls src="' + esc(assetUrl(a)) + '"></video>' : photo(a)}</div>${spread(icon("prev", "left", "上一张") + (a.type === "video" && x.s.platform === "1688" ? "自动加入 Agent 包" : btn("toggle", x.picks.has(a.asset_id) ? "取消勾选" : "勾选这张")) + icon("next", "right", "下一张"))}</div>`;
  }
  async function action(str) {
    let [a, v] = str.split(":"),
      x = active(),
      j = jobs.find((j) => j.asin === v);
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
          "#side > :not(.sheet):not(#msg)",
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
        const list =
          a === "all"
            ? eligible(x)
            : a === "group"
              ? x.lists[v]
              : [x.all[a === "toggle" ? preview : +v]];
        const on = list.every((b) => x.picks.has(b.asset_id));
        for (let b of list)
          on ? x.picks.delete(b.asset_id) : x.picks.add(b.asset_id);
        updateSelection(x);
        if (a === "toggle")
          root.querySelector('[data-a="toggle"]').textContent = x.picks.has(
            list[0].asset_id,
          )
            ? "取消勾选"
            : "勾选这张";
        if (x.s.platform === "1688") {
          if (dock) dock.save(x.s.offer_id, [...x.picks]);
          else
            chrome.tabs
              .sendMessage(x.tabId ?? page.id, {
                type: "OFFER_PICKS",
                id: x.s.offer_id,
                ids: [...x.picks],
              })
              .catch(() => {});
        }
        if (x === job)
          await send("UPDATE_AMAZON_CAPTURE_SELECTION", {
            asin: x.s.offer_id,
            selected_asset_ids: [...x.picks],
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
          (preview + (a === "next" ? 1 : -1) + x.all.length) % x.all.length,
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
          a === "zip" && x.s.platform === "1688"
            ? x.all.map((item) => item.asset_id)
            : [...x.picks],
          a,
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
          asin: v,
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
        await (a === "folder"
          ? lib.chooseLibraryFolder()
          : lib.requestLibraryPermission());
        library = await lib.getLibraryStatus();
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
  const error = (e) =>
    status(e.name === "AbortError" ? "已取消" : e.message || String(e));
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
          badge.innerHTML =
            I("task") +
            "任务" +
            (jobs.length
              ? '<span class="count">' + jobs.length + "</span>"
              : "");
      }
    }
  });
  let ready = false;
  async function sync(first = false, attached = false) {
    if (!ready) return;
    const id = ++revision,
      p = await current();
    if (id !== revision || !p) return;
    const same = page.id === p.id && sameProduct(page.url, p.url);
    if (same && !first && !attached && (!isAli(p.url) || nativePort || loading))
      return;
    if (!p.url && p.status === "loading") return;
    // Keep the source tab and its in-flight capture while viewing ordinary pages.
    if (
      !dock &&
      !isAli(p.url) &&
      (snap?.s.platform === "1688" || (loading && isAli(page.url)))
    )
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
    if (first || (!snap && !sheet && !job && tab === "product")) {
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
      "hubOfferAutoOpen",
    ]);
    auto = prefs.hubPreselect !== false;
    expand = !!prefs.hubOfferAutoOpen;
    ready = true;
    await sync(true);
    if (!dock) {
      jobs = (await send("GET_AMAZON_CAPTURE_JOBS")).jobs;
      hover = (await send("crawlHub:read-tiktok-image-search-setting")).enabled;
      library = await lib.getLibraryStatus();
      if (sheet === "settings") {
        syncPrefs();
        if ($("prefFolder")) $("prefFolder").innerHTML = folder();
      } else if (tab !== "product") render();
      else if (jobs.length)
        root
          .querySelector('[data-a="tab:tasks"]')
          .insertAdjacentHTML(
            "beforeend",
            '<span class="count">' + jobs.length + "</span>",
          );
    }
  }
  chrome.storage.onChanged.addListener((c, area) => {
    if (area !== "local") return;
    if (c.hubOfferAutoOpen) expand = c.hubOfferAutoOpen.newValue === true;
    if (c.hubPreselect) auto = c.hubPreselect.newValue !== false;
    const setting = c["crawlHub.tiktokImageSearch.enabled.v1"];
    if (setting) hover = setting.newValue !== false;
    if (
      sheet === "settings" &&
      (setting || c.hubPreselect || c.hubOfferAutoOpen)
    )
      syncPrefs();
  });
  init().catch(error);
  return () => {
    if (!copying || page.url !== location.href) sync(true).catch(error);
  };
}
import {
  logo,
  I,
  B,
  icon,
  btn,
  link,
  note,
  box,
  row,
  spread,
  pair,
  empty,
} from "./ui";

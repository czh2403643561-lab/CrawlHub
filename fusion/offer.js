import { extractProductSnapshot } from "./extractor";
import { startPanel } from "./panel/app";
import { logo } from "./panel/ui";
import styles from "../panel.css";

const offerId = () => location.pathname.match(/^\/offer\/(\d+)\.html$/)?.[1];
if (offerId() && !globalThis.__hubOffer) {
  globalThis.__hubOffer = true;
  install();
}
function install() {
  // The document owns a single in-flight read and one set of picks. Both panels use it.
  let id = offerId(),
    cached,
    picks,
    opened = false,
    mounted,
    native,
    optIn = false;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  function get(force = false) {
    if (!cached || force) {
      const key = id,
        previous = cached;
      const next = (async () => {
        if (!force) {
          // Let the storefront finish hydrating. Never scroll a page the user is reading.
          for (let i = 0; i < 12 && key === offerId(); i++) {
            if (
              document.querySelector(".od-gallery-list img,img.preview-img") &&
              document.querySelector(
                "v-detail-l,#detail img,#offer-detail img,.detail-content img,.od-detail img",
              )
            )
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
        if (force && cached === next) picks = undefined;
        return s;
      })();
      cached = next;
      next.catch(() => {
        if (cached === next) cached = force ? previous : null;
      });
    }
    return cached.then((snapshot) => ({ ok: true, snapshot, selected: picks }));
  }
  const host = document.createElement("div");
  host.id = "crawlhub-offer";
  host.style.cssText =
    "all:initial!important;position:fixed!important;z-index:2147483630!important;right:0!important;top:0!important";
  const root = host.attachShadow({ mode: "closed" });
  root.innerHTML = `<style>
 #launch{position:fixed;right:12px;top:40%;padding:3px;width:45px;height:45px;background:white;border:0;box-shadow:0 3px 16px #10377640;border-radius:14px;cursor:pointer;transition:transform .16s}
 #launch:hover,#launch:focus-visible{transform:scale(1.08)}
 #launch:hover:before{content:'打开 CrawlHub';position:absolute;right:52px;top:7px;font:13px/30px sans-serif;white-space:nowrap;background:#182945;color:white;padding:0 10px;border-radius:8px}
 #dock{position:fixed;right:0;top:0;width:min(390px,100vw);height:100dvh;box-shadow:-4px 0 22px #12274318}
 [hidden]{display:none!important}
 </style><button id="launch" aria-label="打开 CrawlHub 商品素材">${logo}</button><div id="dock" hidden></div>`;
  const launch = root.getElementById("launch"),
    wrap = root.getElementById("dock");
  const margin = new CSSStyleSheet();
  margin.replaceSync(
    "@media(min-width:800px){html{margin-right:390px!important}}",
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
          styles.replaceAll("body{", ".hub-body{") +
            " .hub-body{width:100%;text-align:left;letter-spacing:normal} #light:not(:empty){position:absolute} .viewer{max-width:100%}",
        );
        shell.adoptedStyleSheets = [css];
        shell.innerHTML =
          '<div class="hub-body"><aside id="side"></aside><div id="light"></div></div>';
        mounted = startPanel(shell, {
          get,
          save,
          close() {
            opened = false;
            place();
          },
        });
      } else mounted();
    } else if (document.adoptedStyleSheets.includes(margin)) {
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
        (s) => s !== margin,
      );
    }
  }
  function save(key, ids) {
    if (key === id) picks = ids;
  }
  launch.addEventListener("click", async (e) => {
    if (!e.isTrusted) return;
    try {
      const result = await chrome.runtime.sendMessage({
        type: "OPEN_OFFER_PANEL",
      });
      if (result?.ok) return;
    } catch {}
    opened = true;
    place();
  });
  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== "hub-offer-view") return;
    native = port;
    opened = false;
    place();
    port.onDisconnect.addListener(() => {
      if (native === port) {
        native = undefined;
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
    cached = undefined;
    picks = undefined;
    opened = optIn;
    if (id) get().catch(() => {});
    place();
  }
  window.addEventListener("popstate", update);
  window.navigation?.addEventListener("currententrychange", update);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.hubOfferAutoOpen)
      optIn = changes.hubOfferAutoOpen.newValue === true;
  });
  document.documentElement.append(host);
  get().catch(() => {});
  chrome.storage.local.get("hubOfferAutoOpen").then((p) => {
    optIn = p.hubOfferAutoOpen === true;
    opened = optIn && !native;
    place();
  });
  chrome.runtime.sendMessage({ type: "OFFER_READY" }).catch(() => {});
}

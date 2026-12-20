import { readPlanning } from "./planning";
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
    cardState,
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
        if (force && cached === next) {
          picks = undefined;
          mark(key, null);
        }
        let planning;
        try {
          planning = readPlanning();
        } catch {
          /* Keep downloads available on changed layouts. */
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
      cardState,
    }));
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
  const launch = root.getElementById("launch"),
    wrap = root.getElementById("dock");
  const margin = new CSSStyleSheet();
  let position,
    drag,
    moved = false;
  const limit = (v, max) => Math.max(0, Math.min(v, max));
  function reposition() {
    if (!position) return;
    launch.style.right = "auto";
    launch.style.left =
      Math.round(position.x * Math.max(0, innerWidth - 45)) + "px";
    launch.style.top =
      Math.round(position.y * Math.max(0, innerHeight - 45)) + "px";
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
      top: launch.offsetTop,
    };
    launch.setPointerCapture(e.pointerId);
  });
  launch.addEventListener("pointermove", (e) => {
    if (!e.isTrusted || drag?.id !== e.pointerId) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (!moved && Math.hypot(dx, dy) < 5) return;
    moved = true;
    launch.classList.add("drag");
    position = {
      x: limit((drag.left + dx) / Math.max(1, innerWidth - 45), 1),
      y: limit((drag.top + dy) / Math.max(1, innerHeight - 45), 1),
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
          mark,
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
    if (!e.isTrusted || (moved && e.detail)) return;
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
    port.onMessage.addListener((m) => {
      if (native === port && m.type === "CARD_STATE") mark(m.id, m.state);
    });
    opened = false;
    place();
    port.onDisconnect.addListener(() => {
      if (native === port) {
        if (cardState?.kind === "busy" && !cardState.dock)
          mark(id, { kind: "failed", text: "上次复制未确认完成，请重试" });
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
    mark(id, null);
    cached = undefined;
    picks = undefined;
    opened = optIn;
    if (id) get().catch(() => {});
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
  get().catch(() => {});
  chrome.storage.local
    .get(["hubOfferAutoOpen", "hubLogoPosition"])
    .then((p) => {
      if (!drag) {
        position = p.hubLogoPosition;
        reposition();
      }
      optIn = p.hubOfferAutoOpen === true;
      opened = optIn && !native;
      place();
    });
  chrome.runtime.sendMessage({ type: "OFFER_READY" }).catch(() => {});
}

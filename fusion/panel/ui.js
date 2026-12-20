const logo = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg"><defs>
<linearGradient id="blue" x2=".6" y2="1"><stop stop-color="#54caff"/><stop offset=".52" stop-color="#167afe"/><stop offset="1" stop-color="#1244cd"/></linearGradient>
<linearGradient id="ice" x2=".6" y2="1"><stop stop-color="#fff"/><stop offset="1" stop-color="#c1edff"/></linearGradient></defs>
<rect x="1" y="1" width="62" height="62" rx="16" fill="url(#blue)"/><path d="M47 20A19 19 0 1 0 47 44" fill="none" stroke="url(#ice)" stroke-width="8" stroke-linecap="round"/><path d="M29 32h15" stroke="#fff" stroke-width="7" stroke-linecap="round"/><circle cx="49" cy="32" r="4.5" fill="#fff"/></svg>`;
const paths = {
  refresh:
    "M20 10a8 8 0 0 0-14-3L3 10m0-6v6h6m-5 4a8 8 0 0 0 14 3l3-3m0 6v-6h-6",
  gear: "M3 7h7m5 0h6M3 17h2m5 0h11M15 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M10 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0",
  x: "M6 6l12 12M6 18 18 6",
  down: "M6 9l6 6 6-6",
  left: "M15 5l-7 7 7 7",
  right: "M9 5l7 7-7 7",
  expand: "M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5",
  lock: "M6 10V7a6 6 0 0 1 12 0v3M5 10h14v11H5zM12 14v3",
  fast: "M14 2 4 14h7l-1 8 10-12h-7z",
  save: "M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4",
  image:
    "M3 4h18v16H3z M3 16l5-5 5 5 3-3 5 5 M17 9a1 1 0 1 0-2 0 1 1 0 1 0 2 0",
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
  info: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v6M12 7v.3",
};
function I(k, size = 17) {
  return `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[k]}"/></svg>`;
}

const $ = (id) => document.getElementById(id),
  B = (a, t, c = "", d = false, title = "") =>
    `<button data-a="${a}" class="${c}" ${d ? "disabled" : ""} ${title ? 'title="' + title + '" aria-label="' + title + '"' : ""}>${t}</button>`,
  icon = (a, k, t, d = false) => B(a, I(k, 19), "ico", d, t),
  btn = (a, t, d = false) => B(a, t, "primary", d),
  link = (a, t, d = false) => B(a, t, "link", d),
  note = (t, c = "") => `<div class="note ${c}">${t}</div>`,
  box = (t) => `<div class="box stack">${t}</div>`,
  row = (t, c = "row") => `<div class="${c}">${t}</div>`,
  spread = (t) => row(t, "spread"),
  pair = (a, b) => spread(`<span class="muted">${a}</span><b>${b}</b>`),
  empty = (k, t, m, act = "") =>
    row(I(k, 36) + "<h3>" + t + "</h3><p>" + m + "</p>" + act, "empty");
export { logo, I, $, B, icon, btn, link, note, box, row, spread, pair, empty };

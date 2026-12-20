// Read only JSON literals shipped with the offer. Never execute storefront scripts.
function literal(text, key) {
  const match = new RegExp('"' + key + '"\\s*:\\s*([\\[{])').exec(text);
  if (!match) return;
  const start = match.index + match[0].length - 1;
  let quoted = false,
    depth = 0;
  for (let i = start; i < text.length && i - start < 4000000; i++) {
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
function imageUrl(url) {
  if (typeof url !== "string") return "";
  const value = url.replace(/^\/\//, "https://");
  return /^https:\/\/(?:[\w-]+\.)*(?:alicdn\.com|1688\.com|taobaocdn\.com)\//i.test(
    value,
  )
    ? value
    : "";
}
function clean(value) {
  return typeof value === "string" || typeof value === "number"
    ? String(value).trim()
    : "";
}
export function readVariants(text) {
  const dims = literal(text, "skuProps"),
    map = literal(text, "skuInfoMap");
  if (
    !Array.isArray(dims) ||
    !dims.length ||
    !dims.every((d) => Array.isArray(d?.value)) ||
    !map ||
    Array.isArray(map)
  )
    return;
  const rows = [];
  for (const [key, v] of Object.entries(map)) {
    if (!v || typeof v !== "object") return;
    const parts = (clean(v.specAttrs) || key).split(/&gt;|>/).map(clean);
    const matched = dims.map((d, i) =>
      d.value.filter((o) => clean(o?.name) === parts[i]),
    );
    const unique =
      parts.length === dims.length && matched.every((m) => m.length === 1);
    const images = unique
      ? matched.map((m) => imageUrl(m[0].imageUrl)).filter(Boolean)
      : [];
    const price = clean(v.price),
      sale = clean(v.discountPrice);
    rows.push({
      name: parts.join(" / "),
      image: images[0] || "",
      price: sale || price,
      regular: sale && price && Number(sale) !== Number(price) ? price : "",
      zero: String(v.canBookCount) === "0",
    });
  }
  if (rows.length) return { names: dims.map((d) => clean(d.prop)), rows };
}
function table(sel) {
  return [...(document.querySelector(sel)?.rows || [])].map((row) =>
    [...row.cells].map((c) => c.innerText.trim().replace(/\s+/g, " ")),
  );
}
export function readPlanning() {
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
      variants = undefined;
      break;
    }
    variants = next;
  }
  return { attributes, pack: table(".offer-pack-info-list table"), variants };
}

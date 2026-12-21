const ink = "#15283f",
  blue = "#105bb7",
  muted = "#50667c",
  width = 1880;
const url = (a) => a.resolved_url || a.source_url;
const unique = (values) => [...new Set(values.filter(Boolean))];

// Keep thumbnails, not dozens of full-resolution SKU images, in the layout pass.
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
        limit /
          (detail
            ? image.naturalWidth
            : Math.max(image.naturalWidth, image.naturalHeight)),
        8192 / image.naturalHeight,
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
  const c = document.createElement("canvas"),
    ctx = c.getContext("2d");
  const ops = [];
  function rect(x, y, w, h, color) {
    ops.push(() => {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
    });
  }
  function draw(value, x, y, w, size = 32, color = ink, bold = false) {
    const font =
      (bold ? "bold " : "") + size + 'px "Microsoft YaHei",sans-serif';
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
      lines.forEach((t, i) => ctx.fillText(t, x, y + size + line * i));
    });
    return y + lines.length * line;
  }
  function photo(u, x, y, w, h) {
    const image = photos.get(u);
    if (!image) {
      draw("图未获取", x, y + 26, w, 24, muted);
      return;
    }
    const k = Math.min(w / image.width, h / image.height);
    ops.push(() =>
      ctx.drawImage(
        image,
        x + (w - image.width * k) / 2,
        y + (h - image.height * k) / 2,
        image.width * k,
        image.height * k,
      ),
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
    muted,
  );
  let y = Math.max(
    84,
    draw("页面价  " + price, 1120, 19, 715, 37, blue, true) + 10,
  );
  y = draw(s.title_cn, 42, y, 1796, 43, ink, true) + 20;
  const imageH = !tiles.length ? 0 : compact ? 180 : 244;
  const pw = 1796 / Math.max(1, tiles.length);
  tiles.forEach((u, i) => photo(u, 42 + i * pw, y, pw - 8, imageH));
  y += imageH + 15;
  const relevant = attributes.filter(
    ([k]) =>
      !/^(颜色|规格|尺码|是否进口|品牌|货号|是否跨境|主要下游|主要销售地区|有可授权|是否IP|是否属于礼品)/.test(
        k,
      ),
  );
  const key =
    /材质|面料|尺寸|长宽|重量|净重|容量|件数|套装|规格|成分|功能|类别|品名|型号|适用|填充|里料/;
  const important = relevant.filter(([k]) => key.test(k));
  const attrs = [
    ...important,
    ...relevant.filter(([k]) => !key.test(k)).slice(0, compact ? 0 : 8),
  ];
  if (!attrs.length) attrs.push(...attributes.slice(0, 4));
  y = draw("商品属性  /  节选", 42, y, 1796, 32, blue, true) + 6;
  y =
    draw(
      attrs.map((a) => a.join("  ")).join("    ·    ") || "未获取",
      42,
      y,
      1796,
      compact ? 28 : 31,
    ) + 17;
  if (rows.length) {
    y =
      draw(
        "SKU   /   " +
          variants.names.join(" × ") +
          "     ·     " +
          rows.length +
          " 项",
        42,
        y,
        1796,
        34,
        blue,
        true,
      ) + 10;
    const cols = rows.length > 4 ? 3 : 2,
      cw = 1800 / cols,
      ph = compact ? 104 : rows.length > 10 ? 128 : 144;
    for (let i = 0; i < rows.length; i += cols) {
      let bottom = y;
      const start = ops.length;
      rows.slice(i, i + cols).forEach((r, j) => {
        const left = 42 + j * cw;
        photo(r.image, left + 7, y + 6, ph, ph);
        const x = left + ph + 18,
          space = cw - ph - 36;
        const end = draw(
          r.name || "名称未获取",
          x,
          y + 6,
          space,
          compact ? 27 : 30,
          ink,
          true,
        );
        bottom = Math.max(
          bottom,
          y + ph + 12,
          draw(
            (r.price ? "¥" + r.price : "价格未获取") +
              (r.regular ? "   price  ¥" + r.regular : "") +
              (r.zero ? "   可订量 0" : ""),
            x,
            end + 4,
            space,
            28,
            r.zero ? "#a04717" : blue,
            true,
          ) + 9,
        );
      });
      const top = y,
        hh = bottom - y;
      ops.splice(start, 0, () => {
        ctx.fillStyle = "#eff5fc";
        for (let j = 0; j < Math.min(cols, rows.length - i); j++)
          ctx.fillRect(42 + j * cw, top, cw - 9, hh);
      });
      y = bottom + 9;
    }
  } else {
    const dom = (s.sku || [])
      .map((g) => g.name + "  " + g.values.map((v) => v.value).join(" / "))
      .join("    ");
    y =
      draw(
        "SKU 组合未获取" + (dom ? "    页面可见规格  " + dom : ""),
        42,
        y,
        1796,
        31,
        "#965008",
      ) + 10;
  }
  y = draw("包装表  /  非商品实测尺寸", 42, y + 6, 1796, 32, blue, true) + 7;
  if (!pack.length) y = draw("未获取", 42, y, 1700, 29, muted);
  for (const [index, row] of pack.entries()) {
    const cell = 1796 / Math.max(1, row.length);
    let bottom = y;
    if (index % 2 === 0) rect(42, y, 1796, 40, "#f1f5fa");
    for (const [i, value] of row.entries()) {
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
          !index,
        ),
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

// Keep neighbouring slices of a seller's long poster together. Read each
// column from top to bottom, then continue in the column to its right.
function withDetails(header, images, count, slots) {
  const cols = Math.min(images.length, slots);
  const gap = 14;
  const w = Math.floor((1796 - gap * (slots - 1)) / slots);
  const start = Math.round((width - cols * w - (cols - 1) * gap) / 2);
  const heights = images.map((img) =>
    Math.max(1, Math.round((img.height * w) / img.width)),
  );
  let remaining = heights.reduce((a, b) => a + b, 0);
  const placements = [];
  let i = 0,
    bottom = 0;
  for (let col = 0; col < cols; col++) {
    const target = remaining / (cols - col);
    let y = 0;
    do {
      placements.push([images[i], start + col * (w + gap), y, w, heights[i]]);
      y += heights[i++];
    } while (
      i < images.length - (cols - col - 1) &&
      (col === cols - 1 || y + heights[i] / 2 <= target)
    );
    bottom = Math.max(bottom, y);
    remaining -= y;
  }
  const top = header.height + 60;
  if (top + bottom + 30 > 14000) return null;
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
    "商品详情   /   " +
      images.length +
      " / " +
      count +
      " 张" +
      (cols > 1 ? "     ·     先向下，再向右" : ""),
    42,
    top - 20,
  );
  ctx.imageSmoothingQuality = "high";
  for (const [image, x, y, w, h] of placements)
    ctx.drawImage(image, x, top + y, w, h);
  return c;
}

async function encode(header, images, count, isCurrent) {
  for (
    let cols = Math.min(images.length, 2);
    cols <= (images.length ? 4 : 0);
    cols++
  ) {
    if (!isCurrent()) throw Error("商品已切换");
    const canvas = cols ? withDetails(header, images, count, cols) : header;
    if (!canvas) continue;
    const blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, "image/png"),
    );
    if (canvas !== header) canvas.width = 0;
    if (blob && blob.size <= 18000000) return blob;
  }
  throw Error("详情图过多，无法清晰拼成一张，请用 Agent 素材包");
}

export async function makeCard(s, isCurrent, progress = () => {}) {
  if (!s.title_cn?.trim()) throw Error("缺少商品标题，请重新识别");
  const rows = s.planning?.variants?.rows || [];
  if (rows.length > 60) throw Error("规格过多，请用 Agent 素材包");
  const candidates = unique(s.assets.main.map(url)).slice(0, 6);
  const detail = unique(s.assets.detail.map(url));
  const detailWidth = detail.length > 36 ? 590 : detail.length > 20 ? 790 : 896;
  const queue = unique([...candidates, ...detail, ...rows.map((r) => r.image)]);
  const photos = new Map(),
    total = queue.length,
    deadline = Date.now() + Math.min(15000, 4500 + detail.length * 280);
  let pixels = 0;
  async function worker() {
    while (queue.length && isCurrent() && Date.now() < deadline) {
      const u = queue.shift();
      const image = await loadPhoto(
        u,
        detail.includes(u) ? detailWidth : candidates.includes(u) ? 400 : 200,
        Math.max(1, deadline - Date.now()),
        detail.includes(u),
      );
      if (image) pixels += image.width * image.height;
      if (pixels > 36000000) {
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
    warning: missing.length ? "已复制 · " + missing.join("、") + "未获取" : "",
  };
}

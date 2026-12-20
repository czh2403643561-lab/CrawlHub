// Compose decoded carousel pixels without resizing. Leave room for clipboard re-encoding.
const MAX_BYTES = 18_000_000;
const MAX_PIXELS = 26_000_000;

function loadPhoto(asset) {
  return new Promise((resolve) => {
    const image = new Image();
    const finish = (result) => {
      clearTimeout(timer);
      image.onload = image.onerror = null;
      resolve(result);
    };
    const timer = setTimeout(() => finish(null), 4500);
    image.crossOrigin = "anonymous";
    image.referrerPolicy = "no-referrer";
    image.onload = () =>
      finish(image.naturalWidth && image.naturalHeight ? image : null);
    image.onerror = () => finish(null);
    image.src = asset.resolved_url || asset.source_url;
  });
}

async function compose(title, images, price) {
  const columns = images.length > 4 ? 3 : Math.ceil(Math.sqrt(images.length));
  const rows = [];
  for (let i = 0; i < images.length; i += columns) {
    const items = images.slice(i, i + columns);
    rows.push({
      items,
      width: items.reduce((w, a) => w + a.naturalWidth, 0),
      height: Math.max(...items.map((a) => a.naturalHeight)),
    });
  }
  const width = Math.max(720, ...rows.map((r) => r.width));
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  const size = Math.round(Math.min(108, Math.max(32, width / 40)));
  const font = `bold ${size}px "Microsoft YaHei",sans-serif`;
  ctx.font = font;
  const lines = [""];
  for (const ch of title) {
    if (ctx.measureText(lines.at(-1) + ch).width > width - size * 2)
      lines.push("");
    lines[lines.length - 1] += ch;
  }
  let top = Math.ceil(size * (1 + (lines.length + 1) * 1.4));
  const height = rows.reduce((h, r) => h + r.height, top);
  if (width * height > MAX_PIXELS || Math.max(width, height) > 12000) return;
  canvas.width = width;
  canvas.height = height;
  try {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, width, height);
    ctx.font = font;
    ctx.fillStyle = "#15181c";
    lines.forEach((line, i) => ctx.fillText(line, size, size * 1.4 * (i + 1)));
    ctx.fillStyle = "#1361c4";
    ctx.fillText(
      "参考价  " + price,
      size,
      size * 1.4 * (lines.length + 1),
      width - size * 2,
    );
    for (const row of rows) {
      let left = Math.floor((width - row.width) / 2);
      for (const image of row.items) {
        ctx.drawImage(
          image,
          left,
          top + Math.floor((row.height - image.naturalHeight) / 2),
        );
        left += image.naturalWidth;
      }
      top += row.height;
    }
    return await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  } finally {
    canvas.width = canvas.height = 0;
  }
}

export async function makeCard(snapshot, isCurrent, progress = () => {}) {
  const title = snapshot.title_cn?.trim();
  if (!title) throw Error("缺少商品标题，请重新识别");
  const first = snapshot.assets.main.slice(0, 6);
  const price =
    snapshot.market_info?.current_price ||
    snapshot.commercial?.price?.display ||
    "未识别";
  let done = 0;
  progress("读取轮播图 0 / " + first.length);
  const images = (
    await Promise.all(
      first.map(async (asset) => {
        const image = await loadPhoto(asset);
        progress("读取轮播图 " + ++done + " / " + first.length);
        return image;
      }),
    )
  ).filter(Boolean);
  if (!images.length)
    throw Error("轮播图读取失败，请检查网络或打开浏览器侧栏重试");
  const loaded = images.length;
  while (images.length && isCurrent()) {
    progress(
      (images.length === loaded ? "正在拼图 · " : "调整大小 · ") +
        images.length +
        " 张",
    );
    const blob = await compose(title, images, price);
    if (!isCurrent()) break;
    if (blob && blob.size <= MAX_BYTES)
      return {
        blob,
        count: images.length,
        skipped: first.length - loaded,
        reduced: loaded - images.length,
      };
    const target =
      blob?.size > MAX_BYTES
        ? Math.max(1, Math.floor((images.length * MAX_BYTES) / blob.size))
        : images.length - 1;
    images.length = Math.min(target, images.length - 1);
  }
  throw Error(
    isCurrent() ? "原图过大，无法无损复制" : "商品已切换，已取消复制",
  );
}

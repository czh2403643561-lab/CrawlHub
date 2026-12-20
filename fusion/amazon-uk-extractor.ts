import { EXTRACTOR_VERSION } from './shared/constants';
import { assetRelativeFilename } from './shared/filename';
import { canonicalizeUrl, cleanText, dedupeAssets, inferMime } from './shared/normalize';
import type { AssetRecord, AssetType, AmazonMarketInfo, CommercialInfo, ProductSnapshot } from './shared/types';

interface AmazonImage {
  hiRes?: string;
  large?: string;
  main?: Record<string, [number, number] | string[]>;
}

interface RawImage {
  url: string;
  width: number;
  height: number;
  evidence: string[];
}

function textOf(element: Element | null | undefined): string {
  return cleanText(element?.textContent ?? '');
}

function extractAsin(): string {
  const input = document.querySelector<HTMLInputElement>('#ASIN');
  const fromInput = (input?.value ?? '').trim().toUpperCase();
  if (/^[A-Z0-9]{10}$/.test(fromInput)) return fromInput;
  return location.pathname.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})(?:[/?#]|$)/i)?.[1]?.toUpperCase() ?? '';
}

function extractTitle(): string {
  return textOf(document.querySelector('#productTitle'))
    || cleanText(document.querySelector<HTMLMetaElement>('meta[property="og:title"]')?.content ?? '');
}

function parseCount(raw: string): number | undefined {
  const match = raw.replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*([KkMm])?/);
  if (!match) return undefined;
  const multiplier = match[2]?.toLowerCase() === 'm' ? 1_000_000 : match[2]?.toLowerCase() === 'k' ? 1_000 : 1;
  const value = Number(match[1]) * multiplier;
  return Number.isFinite(value) ? Math.round(value) : undefined;
}

function parseRating(text: string): number | undefined {
  const match = text.match(/([0-5](?:\.\d+)?)\s*out of\s*5/i) || text.match(/\b([0-5](?:\.\d+)?)\b/);
  if (!match) return undefined;
  const value = Number(match[1]);
  return value >= 0 && value <= 5 ? value : undefined;
}

function extractAmazonMarketInfo(capturedAt: string): AmazonMarketInfo {
  const bodyText = textOf(document.body);
  const currentPrice = textOf(document.querySelector('#corePriceDisplay_desktop_feature_div .a-offscreen, #corePrice_feature_div .a-offscreen, #price_inside_buybox, #priceblock_ourprice'))
    || bodyText.match(/£\s*[\d,.]+/)?.[0];
  const referencePrice = textOf(document.querySelector('.basisPrice .a-offscreen, .a-price.a-text-price .a-offscreen'))
    || bodyText.match(/(?:Was|RRP):\s*(£\s*[\d,.]+)/i)?.[1];
  const ratingText = document.querySelector('#acrPopover, [data-hook="average-star-rating"], .reviewCountTextLinkedHistogram')?.getAttribute('title')
    || document.querySelector('#acrPopover')?.getAttribute('aria-label') || bodyText;
  const reviewCountText = textOf(document.querySelector('#acrCustomerReviewText, [data-hook="total-review-count"]'));
  const boughtMatch = bodyText.match(/(\d[\d,.]*\s*[KkMm]?)\+?\s+bought\s+in\s+past\s+month/i);
  return {
    captured_at: capturedAt,
    source: 'product-page',
    ...(currentPrice ? { current_price: currentPrice.replace(/\s+/g, ' ').trim() } : {}),
    ...(referencePrice ? { reference_price: referencePrice.replace(/\s+/g, ' ').trim() } : {}),
    ...(parseRating(ratingText) !== undefined ? { rating: parseRating(ratingText) } : {}),
    ...(reviewCountText && parseCount(reviewCountText) !== undefined ? { review_count: parseCount(reviewCountText) } : {}),
    ...(boughtMatch ? { bought_past_month: parseCount(boughtMatch[1]), bought_past_month_display: boughtMatch[0].replace(/\s+/g, ' ').trim() } : {}),
  };
}

function normalizeAboutItems(items: Element[]): string[] {
  const values = items
    .map((item) => textOf(item.querySelector('.a-list-item') ?? item))
    .map((item) => item.replace(/^About this item\s*/i, '').replace(/[›»]\s*See more.*$/i, '').trim())
    .filter((item) => item && !/^See more(?: product details)?$/i.test(item));
  return [...new Set(values)].slice(0, 30);
}

function listItemsIn(scope: Element | null | undefined): Element[] {
  if (!scope) return [];
  const items = [...scope.querySelectorAll('ul li, ol li')];
  if (scope.matches('li')) items.unshift(scope);
  return items;
}

function isAboutThisItemHeading(element: Element): boolean {
  return /^about this item$/i.test(textOf(element));
}

function itemsFollowingHeading(heading: Element): Element[] {
  // Amazon now uses several layouts. In the current Product details layout,
  // the heading and its bullet list are sibling blocks rather than the old
  // #feature-bullets container. Search only the immediate neighbourhood of
  // the heading so Top highlights and product-detail tables are never mixed in.
  const headingBlock = heading.parentElement;
  const candidates: Array<Element | null | undefined> = [
    heading,
    headingBlock,
  ];

  for (const scope of candidates) {
    const items = listItemsIn(scope);
    if (normalizeAboutItems(items).length > 0) return items;
  }

  for (const start of [heading, headingBlock]) {
    let sibling = start?.nextElementSibling ?? null;
    for (let checked = 0; sibling && checked < 4; checked += 1, sibling = sibling.nextElementSibling) {
      if (/^(?:top highlights|item details|product details)$/i.test(textOf(sibling))) break;
      const items = listItemsIn(sibling);
      if (normalizeAboutItems(items).length > 0) return items;
    }
  }

  return [];
}

function extractAboutThisItem(): string[] {
  // Old Amazon pages put the bullets in #feature-bullets. Newer pages often
  // wrap them in Product details with camel-case feature container ids.
  const knownContainers = [
    '#feature-bullets',
    '#featureBullets_feature_div',
    '#feature-bullets_feature_div',
    '[data-feature-name="featurebullets"]',
    '#productFactsDesktopExpander [data-csa-c-content-id*="feature" i]',
  ];
  for (const selector of knownContainers) {
    const values = normalizeAboutItems([...document.querySelectorAll(selector)].flatMap((container) => listItemsIn(container)));
    if (values.length > 0) return values;
  }

  // Final fallback deliberately anchors to the literal heading instead of a
  // broad Product details wrapper: that keeps nearby care instructions and
  // specification tables out of the product introduction.
  for (const heading of [...document.querySelectorAll('h1, h2, h3, h4, h5, h6, [role="heading"], span, div')]) {
    if (!isAboutThisItemHeading(heading)) continue;
    const values = normalizeAboutItems(itemsFollowingHeading(heading));
    if (values.length > 0) return values;
  }
  return [];
}

async function waitForAboutThisItem(timeoutMs = 1200): Promise<string[]> {
  const immediate = extractAboutThisItem();
  if (immediate.length > 0 || !document.documentElement || typeof MutationObserver === 'undefined') return immediate;

  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: string[]) => {
      if (settled) return;
      settled = true;
      observer.disconnect();
      window.clearTimeout(timeout);
      resolve(value);
    };
    const observer = new MutationObserver(() => {
      const values = extractAboutThisItem();
      if (values.length > 0) finish(values);
    });
    const timeout = window.setTimeout(() => finish([]), timeoutMs);
    observer.observe(document.documentElement, { childList: true, subtree: true });
  });
}

function decodeJsonString(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

function parsedImageBlockData(): Array<Record<string, unknown>> {
  const results: Array<Record<string, unknown>> = [];
  for (const script of [...document.scripts]) {
    const text = script.textContent ?? '';
    if (!text.includes('colorImages')) continue;
    for (const match of text.matchAll(/parseJSON\('((?:\\.|[^'])*)'\)/g)) {
      const encoded = match[1].replace(/\\'/g, "'");
      // ImageBlockBTF stores a JSON object as an escaped JavaScript string;
      // ImageBlockATF may already expose plain JSON. Normalize both forms.
      const unescaped = encoded.replace(/\\"/g, '"').replace(/\\\\/g, '\\');
      const parsed = decodeJsonString(unescaped);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) results.push(parsed as Record<string, unknown>);
    }
  }
  return results;
}

function currentVariantName(): string {
  for (const script of [...document.scripts]) {
    const text = script.textContent ?? '';
    const match = text.match(/landingAsinColor\\?"\s*:\s*\\?"([^"\\]+)|landingAsinColor\s*:\s*'([^']+)'/);
    const value = match?.[1] ?? match?.[2] ?? '';
    if (value) return cleanText(value);
  }
  return '';
}

function rawImagesFromImageBlock(): RawImage[] {
  const variant = currentVariantName();
  const images: AmazonImage[] = [];
  for (const data of parsedImageBlockData()) {
    const colorImages = data.colorImages;
    if (!colorImages || typeof colorImages !== 'object' || Array.isArray(colorImages)) continue;
    const entries = colorImages as Record<string, unknown>;
    const selected = entries[variant] ?? entries.initial;
    if (Array.isArray(selected)) images.push(...selected.filter((value): value is AmazonImage => Boolean(value && typeof value === 'object')));
  }
  return images.map((image) => {
    const mainEntries = Object.entries(image.main ?? {});
    const biggest = mainEntries.sort(([, a], [, b]) => Number(b[0]) * Number(b[1]) - Number(a[0]) * Number(a[1]))[0];
    const url = image.hiRes || image.large || biggest?.[0] || '';
    const size = biggest?.[1] ?? [0, 0];
    return { url, width: Number(size[0]) || 0, height: Number(size[1]) || 0, evidence: ['amazon-imageblock', image.hiRes ? 'hi-res' : 'imageblock-fallback'] };
  }).filter((image) => Boolean(image.url));
}

function rawImageFromLandingImage(): RawImage[] {
  const image = document.querySelector<HTMLImageElement>('#landingImage');
  if (!image) return [];
  const dynamic = decodeJsonString(image.getAttribute('data-a-dynamic-image') ?? '');
  if (dynamic && typeof dynamic === 'object' && !Array.isArray(dynamic)) {
    const entries = Object.entries(dynamic as Record<string, unknown>)
      .filter(([, size]) => Array.isArray(size))
      .sort(([, a], [, b]) => Number((b as unknown[])[0]) * Number((b as unknown[])[1]) - Number((a as unknown[])[0]) * Number((a as unknown[])[1]));
    const [url, size] = entries[0] ?? [];
    if (url) return [{ url, width: Number((size as unknown[])[0]) || 0, height: Number((size as unknown[])[1]) || 0, evidence: ['amazon-landing-image-fallback'] }];
  }
  return image.currentSrc || image.src ? [{ url: image.currentSrc || image.src, width: image.naturalWidth, height: image.naturalHeight, evidence: ['amazon-landing-image-fallback'] }] : [];
}

function amazonOriginalImageUrl(raw: string): string {
  const url = canonicalizeUrl(raw);
  if (!url) return '';
  // Amazon thumbnail URLs use suffixes such as ._AC_US40_.jpg or
  // ._SS40_BG85,85,85_BR-120_.jpg. Removing that rendition suffix keeps
  // the same physical image while requesting the original asset.
  return url.replace(/\._[A-Z0-9][A-Z0-9_,-]*(?=\.(?:jpe?g|png|webp)(?:[?#]|$))/i, '');
}

function rawImagesFromThumbnailGallery(): RawImage[] {
  const result: RawImage[] = [];
  for (const item of [...document.querySelectorAll<HTMLElement>('#altImages li')]) {
    if (item.classList.contains('videoThumbnail') || item.querySelector('.videoThumbnail')) continue;
    const action = item.querySelector('[data-thumb-action]')?.getAttribute('data-thumb-action') ?? '';
    if (action && !/"type"\s*:\s*"image"/i.test(action)) continue;
    const image = item.querySelector<HTMLImageElement>('img');
    const url = amazonOriginalImageUrl(image?.getAttribute('data-src') || image?.getAttribute('src') || '');
    if (!url) continue;
    result.push({ url, width: image?.naturalWidth || 0, height: image?.naturalHeight || 0, evidence: ['amazon-thumbnail-gallery', 'thumbnail-upgraded-to-original'] });
  }
  return result;
}

function toAssets(rawImages: RawImage[], type: AssetType): AssetRecord[] {
  const records: AssetRecord[] = [];
  for (const raw of rawImages) {
    const url = canonicalizeUrl(raw.url);
    if (!url) continue;
    const mime = inferMime(url);
    const filename = assetRelativeFilename({ asset_id: '', type, source_url: url, resolved_url: url, width: raw.width, height: raw.height, mime, filename: '', selected: true, confidence: 0.98, evidence: raw.evidence }, records.length);
    records.push({ asset_id: `${type}-${records.length + 1}-${hash(url)}`, type, source_url: url, resolved_url: url, width: raw.width, height: raw.height, mime, filename, selected: true, confidence: 0.98, evidence: raw.evidence, source_region: 'Amazon ImageBlock gallery' });
  }
  return dedupeAssets(records);
}

function hash(value: string): string {
  let result = 2166136261;
  for (let index = 0; index < value.length; index += 1) result = Math.imul(result ^ value.charCodeAt(index), 16777619);
  return (result >>> 0).toString(16);
}

function emptyCommercialInfo(capturedAt: string): CommercialInfo {
  return { price: { display: '', currency: 'CNY', source: 'main-price' }, minimum_order: { display: '', source: 'page-display' }, shipping_origin: { display: '', source: 'page-display' }, shipping: { display: '', currency: 'CNY', source: 'page-display' }, sales: { captured_at: capturedAt } };
}

export async function extractAmazonUkProductSnapshot(): Promise<ProductSnapshot> {
  const capturedAt = new Date().toISOString();
  const title = extractTitle();
  const asin = extractAsin();
  const marketInfo = extractAmazonMarketInfo(capturedAt);
  const about = await waitForAboutThisItem();
  const blockImages = rawImagesFromImageBlock();
  const thumbnailImages = rawImagesFromThumbnailGallery();
  const main = toAssets([...blockImages, ...thumbnailImages], 'main');
  const assets = main.length > 0 ? main : toAssets(rawImageFromLandingImage(), 'main');
  const warnings: string[] = [];
  if (!asin) warnings.push('amazon-asin-not-found');
  if (!title) warnings.push('product-title-not-found');
  if (about.length === 0) warnings.push('about-this-item-not-found');
  if (assets.length === 0) warnings.push('amazon-main-gallery-not-found');
  return { platform: 'amazon_uk', offer_id: asin, source_url: location.href, title_cn: '', title_en: title, about_this_item: about, market_info: marketInfo, category_cn: '', description_cn: '', attributes: [], sku: [], commercial: emptyCommercialInfo(capturedAt), assets: { main: assets, sku: [], detail: [], unknown: [], video: [] }, captured_at: capturedAt, extractor_version: EXTRACTOR_VERSION, warnings };
}

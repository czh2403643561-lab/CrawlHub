import { EXTRACTOR_VERSION } from './shared/constants';
import { assetRelativeFilename } from './shared/filename';
import { canonicalizeUrl, cleanText, dedupeAssets, inferMime, upgradeImageUrl } from './shared/normalize';
import type { AssetRecord, AssetType, CommercialInfo, ProductPrice, ProductSnapshot, SkuEntry } from './shared/types';

interface PddRawAsset {
  url: string;
  width: number;
  height: number;
  region: 'gallery' | 'detail';
  evidence: string[];
  sourceRegion: string;
}

function textOf(element: Element | null | undefined): string {
  return cleanText(element?.textContent ?? '');
}

function attr(element: Element, names: string[]): string {
  for (const name of names) {
    const value = element.getAttribute(name);
    if (value) return value;
  }
  return '';
}

function pddImageUrl(element: HTMLImageElement): string {
  const raw = attr(element, ['data-src', 'data-original', 'data-large', 'data-image-url', 'src']);
  const normalized = canonicalizeUrl(raw);
  return normalized.replace(/\?imageMogr2\/.*$/i, '');
}

function isPddMaterialImage(url: string): boolean {
  try {
    const parsed = new URL(url, location.href);
    return parsed.hostname.endsWith('pddpic.com') && /\/mms-material-img\//i.test(parsed.pathname);
  } catch {
    return false;
  }
}

function imageDimensions(element: HTMLImageElement): { width: number; height: number } {
  const rect = element.getBoundingClientRect?.();
  return {
    width: Math.round(element.naturalWidth || element.width || rect?.width || 0),
    height: Math.round(element.naturalHeight || element.height || rect?.height || 0),
  };
}

function imageAssets(root: Element, region: 'gallery' | 'detail', evidence: string): PddRawAsset[] {
  const assets: PddRawAsset[] = [];
  for (const image of [...root.querySelectorAll<HTMLImageElement>('img')]) {
    const url = pddImageUrl(image);
    if (!isPddMaterialImage(url)) continue;
    const dimensions = imageDimensions(image);
    assets.push({
      url,
      ...dimensions,
      region,
      evidence: [evidence, image.hasAttribute('data-src') ? 'lazy-attribute' : 'loaded-src'],
      sourceRegion: `${root.tagName.toLowerCase()} ${root.className}`.trim().slice(0, 160),
    });
  }
  return assets;
}

function galleryCounter(): { element: Element; total: number } | undefined {
  const counters = [...document.querySelectorAll('span,div,p')]
    .map((element) => ({ element, match: textOf(element).match(/^(\d{1,2})\s*\/\s*(\d{1,2})$/) }))
    .filter((candidate): candidate is { element: Element; match: RegExpMatchArray } => Boolean(candidate.match));
  for (const { element, match } of counters) {
    const current = Number(match[1]);
    const total = Number(match[2]);
    if (current < 1 || total < current || total > 30) continue;
    return { element, total };
  }
  return undefined;
}

function collectGallery(): PddRawAsset[] {
  const counter = galleryCounter();
  if (!counter) return [];
  let root: Element | null = counter.element.parentElement;
  while (root) {
    const assets = imageAssets(root, 'gallery', 'pinduoduo-gallery-counter');
    const uniqueUrls = new Set(assets.map((asset) => asset.url));
    if (uniqueUrls.size >= counter.total) {
      const selected: PddRawAsset[] = [];
      const seen = new Set<string>();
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

function detailAnchor(): Element | undefined {
  return [...document.querySelectorAll('p,div,span,h1,h2,h3')]
    .find((element) => textOf(element) === '商品详情');
}

function collectDetail(anchor: Element | undefined): PddRawAsset[] {
  if (!anchor) return [];
  const assets: PddRawAsset[] = [];
  for (const image of [...document.querySelectorAll<HTMLImageElement>('img')]) {
    if (!(anchor.compareDocumentPosition(image) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
    const url = pddImageUrl(image);
    if (!isPddMaterialImage(url)) continue;
    const dimensions = imageDimensions(image);
    assets.push({
      url,
      ...dimensions,
      region: 'detail',
      evidence: ['pinduoduo-detail-anchor-following-image', image.hasAttribute('data-src') ? 'lazy-attribute' : 'loaded-src'],
      sourceRegion: '商品详情之后',
    });
  }
  return assets;
}

function extractTitle(): string {
  const titleRoots = [
    ...document.querySelectorAll('[data-r="1"], .enable-select, h1'),
  ];
  for (const element of titleRoots) {
    const title = textOf(element);
    if (title.length >= 4 && title.length <= 300 && !/^\d+\s*\/\s*\d+$/.test(title)) return title;
  }
  const metaTitle = document.querySelector<HTMLMetaElement>('meta[property="og:title"], meta[name="title"]')?.content;
  return cleanText(metaTitle ?? '');
}

function extractGoodsId(): string {
  return new URL(location.href).searchParams.get('goods_id') ?? '';
}

function numberFromPrice(value: string): number | undefined {
  const match = value.replace(/,/g, '').match(/\d+(?:\.\d+)?/);
  if (!match) return undefined;
  const parsed = Number(match[0]);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function formatCny(value: number): string {
  return `¥${Number.isInteger(value) ? value : value.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')}`;
}

function priceFromSkuOption(element: Element, text: string): ProductPrice | undefined {
  const raw = attr(element, ['data-sku-price', 'data-price', 'data-group-price', 'data-sale-price']) || text.match(/(?:¥|￥)\s*([\d,]+(?:\.\d+)?)/)?.[1] || '';
  const value = numberFromPrice(raw);
  if (value === undefined) return undefined;
  return { display: formatCny(value), min: value, max: value, currency: 'CNY', source: 'pinduoduo-sku' };
}

function skuGroupName(element: Element): string {
  const ownName = attr(element, ['data-sku-group', 'data-group-name', 'data-spec-name', 'data-property-name']);
  if (ownName) return cleanText(ownName);
  for (let parent: Element | null = element.parentElement, depth = 0; parent && depth < 5; parent = parent.parentElement, depth += 1) {
    const name = attr(parent, ['data-sku-group', 'data-group-name', 'data-spec-name', 'data-property-name']);
    if (name) return cleanText(name);
    const labelled = attr(parent, ['aria-label']);
    const match = labelled.match(/(?:规格|款式|套餐|颜色|尺码|型号|口味)\s*[:：]?\s*([^，,;；]{1,40})/);
    if (match) return cleanText(match[1]);
  }
  return 'SKU';
}

function skuValueText(element: Element, text: string): string {
  const named = attr(element, ['data-sku-name', 'data-value', 'data-name', 'title']);
  const raw = cleanText(named || text)
    .replace(/(?:¥|￥)\s*[\d,]+(?:\.\d+)?/g, '')
    .replace(/(?:价格|价)\s*[:：]?\s*[\d,]+(?:\.\d+)?/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return raw.length <= 100 ? raw : '';
}

function extractSku(): SkuEntry[] {
  const selectors = [
    '[data-sku-id]',
    '[data-sku]',
    '[data-sku-name]',
    '[data-sku-price]',
    '[data-price][data-value]',
    '[role="option"]',
    '[role="radio"]',
    '[class*="sku"] button',
    '[class*="spec"] button',
  ];
  const groups = new Map<string, SkuEntry>();
  const seen = new Set<string>();
  for (const element of [...document.querySelectorAll(selectors.join(','))]) {
    const text = textOf(element);
    const hasSkuMarker = ['data-sku-id', 'data-sku', 'data-sku-name', 'data-sku-price'].some((name) => element.hasAttribute(name));
    const price = priceFromSkuOption(element, text);
    if (!hasSkuMarker && !price) continue;
    const value = skuValueText(element, text);
    if (!value || /^(?:发起拼单|去拼单|立即购买|确认|取消)$/u.test(value)) continue;
    const name = skuGroupName(element);
    const key = `${name}\u0000${value}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const entry = groups.get(name) ?? { name, values: [] };
    entry.values.push({ name, value, ...(price ? { price } : {}) });
    groups.set(name, entry);
  }
  return [...groups.values()].filter((entry) => entry.values.length > 0).slice(0, 20);
}

function extractDeliveryTime(): { display: string; hours: number } | undefined {
  const candidates = [...document.querySelectorAll('body *')]
    .map(textOf)
    .filter((value) => value.length > 0 && value.length <= 160);
  for (const candidate of candidates) {
    const match = candidate.match(/(\d{1,3})\s*小时(?:内)?发货/);
    if (!match) continue;
    const hours = Number(match[1]);
    if (Number.isFinite(hours)) return { display: match[0], hours };
  }
  return undefined;
}

function emptyCommercialInfo(capturedAt: string, deliveryTime?: { display: string; hours: number }): CommercialInfo {
  return {
    price: { display: '', currency: 'CNY', source: 'main-price' },
    minimum_order: { display: '', source: 'page-display' },
    shipping_origin: { display: '', source: 'page-display' },
    shipping: { display: '', currency: 'CNY', source: 'page-display' },
    ...(deliveryTime ? { delivery_time: { ...deliveryTime, source: 'page-display' as const } } : {}),
    sales: { captured_at: capturedAt },
  };
}

function toAssetRecords(rawAssets: PddRawAsset[], type: AssetType): AssetRecord[] {
  const records: AssetRecord[] = [];
  const seen = new Set<string>();
  for (const raw of rawAssets) {
    const sourceUrl = canonicalizeUrl(raw.url);
    const resolvedUrl = upgradeImageUrl(sourceUrl);
    if (!resolvedUrl || seen.has(resolvedUrl)) continue;
    seen.add(resolvedUrl);
    const mime = inferMime(resolvedUrl);
    const filename = assetRelativeFilename({
      asset_id: '', type, source_url: sourceUrl, resolved_url: resolvedUrl,
      width: raw.width, height: raw.height, mime, filename: '', selected: true,
      confidence: 0.95, evidence: raw.evidence,
    }, records.length);
    records.push({
      asset_id: `${type}-${records.length + 1}-${hashString(resolvedUrl)}`,
      type,
      source_url: sourceUrl,
      resolved_url: resolvedUrl,
      width: raw.width,
      height: raw.height,
      mime,
      filename,
      selected: true,
      confidence: 0.95,
      evidence: [...raw.evidence, type === 'main' ? 'pinduoduo-gallery-only' : 'pinduoduo-detail-only'],
      source_region: raw.sourceRegion,
    });
  }
  return dedupeAssets(records);
}

function hashString(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

export async function extractPinduoduoProductSnapshot(): Promise<ProductSnapshot> {
  const anchor = detailAnchor();
  const main = toAssetRecords(collectGallery(), 'main');
  const detail = toAssetRecords(collectDetail(anchor), 'detail');
  const capturedAt = new Date().toISOString();
  const title = extractTitle();
  const sku = extractSku();
  const deliveryTime = extractDeliveryTime();
  const warnings: string[] = [];
  if (!title) warnings.push('product-title-not-found');
  if (main.length === 0) warnings.push('main-gallery-region-not-found');
  if (!anchor) warnings.push('detail-region-not-found');
  if (detail.length === 0) warnings.push('detail-images-not-found');
  return {
    platform: 'pinduoduo',
    offer_id: extractGoodsId(),
    source_url: location.href,
    title_cn: title,
    category_cn: '',
    description_cn: '',
    attributes: [],
    sku,
    commercial: emptyCommercialInfo(capturedAt, deliveryTime),
    assets: { main, sku: [], detail, unknown: [], video: [] },
    captured_at: capturedAt,
    extractor_version: EXTRACTOR_VERSION,
    warnings,
  };
}

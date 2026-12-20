import { EXTRACTOR_VERSION } from './shared/constants';
import type { AssetRecord, AssetType, AttributeEntry, CommercialInfo, ProductPrice, ProductSnapshot, ProductWeight, ProductWeightVariant, SalesInfo, SalesMetric, SkuEntry } from './shared/types';
import { canonicalizeUrl, cleanText, dedupeAssets, inferMime, upgradeImageUrl } from './shared/normalize';
import { assetRelativeFilename } from './shared/filename';

interface RawAsset {
  url: string;
  width: number;
  height: number;
  mime: string;
  element?: Element;
  evidence: string[];
  region: 'gallery' | 'detail' | 'video';
  sourceRegion?: string;
  posterUrl?: string;
}

const PRODUCT_IMAGE_HOST_HINTS = ['alicdn.com', '1688.com', 'taobaocdn.com'];
const GALLERY_SELECTORS = [
  '.module-od-picture-gallery',
  '.od-gallery-list-wapper',
  '.od-picture-gallery-section',
  '[class*="picture-gallery"]',
];
const DETAIL_SELECTORS = [
  '#offer-detail',
  '#detail',
  '.module-od-detail',
  '.module-od-detail-content',
  '.od-collapse-module',
  '.od-detail',
  '.detail-content',
  '.detail-description',
  '[class*="detail-content"]',
  '[class*="detail-description"]',
];
const EXCLUDED_SELECTORS = [
  '.module-od-sku-selection',
  '.feature-item',
  '.expand-view-list',
  '#shopNavigation',
  '.od-shop-navigation',
  '.module-od-consign',
  '.module-od-recommend',
  '[class*="recommend"]',
  '[class*="service"]',
  '[class*="logo"]',
];
const TITLE_SELECTORS = [
  '.module-od-title .title-content',
  '.module-od-title h1',
  '.title-content',
  '[data-testid*="title"]',
  '[class*="d-title"]',
  '[class*="product-title"]',
  '[class*="offer-title"]',
];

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

function isProductMediaUrl(url: string): boolean {
  try {
    const parsed = new URL(url, location.href);
    return PRODUCT_IMAGE_HOST_HINTS.some((hint) => parsed.hostname === hint || parsed.hostname.endsWith('.'+hint)) || parsed.hostname === location.hostname;
  } catch {
    return false;
  }
}

function imageUrlFromElement(element: Element): string {
  const candidates = [
    attr(element, ['data-original', 'data-large', 'data-full', 'data-src', 'data-lazy-src', 'data-image-url', 'data-img']),
    attr(element, ['srcset', 'data-srcset']).split(',')[0].trim().split(' ')[0],
    attr(element, ['src']),
    attr(element, ['data-url']),
  ];
  return candidates.map((candidate) => canonicalizeUrl(candidate)).find(Boolean) ?? '';
}

function elementDimensions(element: Element): { width: number; height: number } {
  const image = element as HTMLImageElement;
  const rect = (element as HTMLElement).getBoundingClientRect?.();
  const width = Number(image.naturalWidth || image.width || rect?.width || element.getAttribute('width') || 0);
  const height = Number(image.naturalHeight || image.height || rect?.height || element.getAttribute('height') || 0);
  return {
    width: Number.isFinite(width) ? Math.round(width) : 0,
    height: Number.isFinite(height) ? Math.round(height) : 0,
  };
}

function isProductUrl(url: string): boolean {
  return isProductMediaUrl(url) && !/\.svg(?:\?|$)/i.test(url);
}

function isExcludedElement(element: Element, root: Element): boolean {
  let current: Element | null = element;
  while (current && current !== root) {
    const node = current;
    if (EXCLUDED_SELECTORS.some((selector) => node.matches(selector))) return true;
    current = current.parentElement;
  }
  return false;
}

function isRejectedByMediaRules(url: string, dimensions: { width: number; height: number }, region: 'gallery' | 'detail'): boolean {
  if (!isProductUrl(url)) return true;
  const lower = url.toLowerCase();
  if (/(?:_sum\.jpg|_b\.(?:jpg|jpeg|png|webp)|_80x80|_60x60|_40x40|icon|logo|taobao|service|return)/i.test(lower)) return true;
  if (/(?:-\d{1,3}-\d{1,3}\.(?:jpg|jpeg|png|webp))(?:\?|$)/i.test(lower)) return true;
  if ((region === 'detail' || region === 'gallery') && dimensions.width > 0 && dimensions.height > 0 && Math.max(dimensions.width, dimensions.height) < 300) return true;
  return false;
}

function descendantElements(root: Element | ShadowRoot): Element[] {
  const result: Element[] = [];
  const visit = (container: Element | ShadowRoot): void => {
    for (const child of [...container.children]) {
      result.push(child);
      visit(child);
      if (child.shadowRoot) visit(child.shadowRoot);
    }
  };
  visit(root);
  return result;
}

function descendantImages(root: Element): HTMLImageElement[] {
  return descendantElements(root).filter((element): element is HTMLImageElement => element.tagName === 'IMG');
}

function findGalleryRoot(): HTMLElement | undefined {
  for (const selector of GALLERY_SELECTORS) {
    const candidate = document.querySelector<HTMLElement>(selector);
    if (candidate && candidate.querySelector('img,video,source')) return candidate;
  }
  return undefined;
}

function exactTextElements(text: string): Element[] {
  return [...document.querySelectorAll('a,button,li,div,span,h1,h2,h3')].filter((element) => textOf(element) === text);
}

function findDetailAnchor(): Element | undefined {
  const exactCandidates = exactTextElements('商品详情').filter((element) => {
    const descriptor = `${element.tagName} ${element.className} ${attr(element, ['role'])}`.toLowerCase();
    return /^(A|BUTTON|LI)$/.test(element.tagName) || /(tab|nav|anchor|menu|role="tab")/.test(descriptor);
  });
  if (exactCandidates[0]) return exactCandidates[0];
  const containing = [...document.querySelectorAll('a,button,li,[role="tab"],[class*="tab"],[class*="nav"]')]
    .filter((element) => textOf(element).includes('商品详情'))
    .sort((a, b) => textOf(a).length - textOf(b).length);
  return containing[0] ?? exactTextElements('商品详情')[0];
}

function detailPanelForTab(tab: Element): Element | undefined {
  const controlledId = attr(tab, ['aria-controls']).replace(/^#/, '');
  if (controlledId) return document.getElementById(controlledId) ?? undefined;
  const href = attr(tab, ['href']);
  if (href.startsWith('#')) return document.getElementById(href.slice(1)) ?? undefined;
  const tabPanel = tab.closest('[role="tabpanel"], section');
  if (tabPanel && tabPanel.querySelector('img')) return tabPanel;
  const parent = tab.parentElement;
  if (parent) {
    const sibling = [...parent.children].find((child) => child !== tab && child.querySelector('img'));
    if (sibling) return sibling;
  }
  return undefined;
}

function detailScore(element: Element): number {
  if (element === document.body || element.id === 'content') return -10000;
  const classText = `${element.id} ${element.className}`.toLowerCase();
  const images = element.querySelectorAll('img').length;
  const videos = element.querySelectorAll('video').length;
  const detailHint = /(detail|description|desc|offer-detail)/i.test(classText)
    || Boolean(element.querySelector('v-detail-l'))
    || /商品详情/.test(textOf(element.querySelector('.collapse-header, h1')))
    ? 1000
    : 0;
  return detailHint + images * 20 + videos * 10 - Math.min(element.textContent?.length ?? 0, 1000) / 1000;
}

function findDetailRoot(): HTMLElement | undefined {
  const candidates: Element[] = [];
  for (const selector of DETAIL_SELECTORS) candidates.push(...document.querySelectorAll(selector));
  for (const candidate of document.querySelectorAll('.od-collapse-module')) {
    const hasDetailHeading = /商品详情/.test(textOf(candidate.querySelector('.collapse-header, h1')));
    const hasDetailComponent = Boolean(candidate.querySelector('v-detail-l'));
    if (hasDetailHeading || hasDetailComponent) candidates.push(candidate);
  }
  const ranked = candidates
    .filter((candidate, index, all) => all.indexOf(candidate) === index)
    .filter((candidate) => candidate !== document.body && candidate.id !== 'content')
    .sort((a, b) => detailScore(b) - detailScore(a));
  return ranked[0] as HTMLElement | undefined;
}

async function revealDetailRegion(root: Element | undefined): Promise<void> {
  if (!root || typeof window === 'undefined') return;
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) return;
  const previousX = window.scrollX;
  const previousY = window.scrollY;
  try {
    try { root.scrollIntoView?.({ block: 'center' }); } catch { /* jsdom and restricted pages may not expose scrolling. */ }
    await new Promise((resolve) => window.setTimeout(resolve, 300));
    try {
      const targetY = root.getBoundingClientRect().top + (window.scrollY || 0);
      window.scrollTo(0, Math.min(document.body.scrollHeight, targetY + 12000));
    } catch { /* Keep extraction usable when scrolling is unavailable. */ }
    await new Promise((resolve) => window.setTimeout(resolve, 900));
  } finally {
    try { window.scrollTo(previousX, previousY); } catch { /* Keep extraction usable when scrolling is unavailable. */ }
  }
  await new Promise((resolve) => window.setTimeout(resolve, 150));
}

function collectBackgroundAssets(root: Element, region: 'gallery' | 'detail'): RawAsset[] {
  if (region === 'gallery') return [];
  const assets: RawAsset[] = [];
  for (const element of [root, ...descendantElements(root)]) {
    if (!(element instanceof HTMLElement) || isExcludedElement(element,root)) continue;
    const background = getComputedStyle(element).backgroundImage;
    const match = background.match(/url\(["']?(.*?)["']?\)/i);
    if (!match) continue;
    const url = canonicalizeUrl(match[1]);
    const dimensions = elementDimensions(element);
    if (isRejectedByMediaRules(url, dimensions, region)) continue;
    assets.push({ url, ...dimensions, mime: inferMime(url), element, region, evidence: ['dom-region-background'] });
  }
  return assets;
}

function collectRegionImages(root: Element | undefined, region: 'gallery' | 'detail'): RawAsset[] {
  if (!root) return [];
  const assets: RawAsset[] = [];
  const imageElements = descendantImages(root).filter((element) => {
    if (region === 'detail') return true;
    return Boolean(element.closest('.od-gallery-list')) || element.matches('img.preview-img');
  });
  for (const element of imageElements) {
    if (isExcludedElement(element, root)) continue;
    const url = imageUrlFromElement(element);
    const dimensions = elementDimensions(element);
    if (isRejectedByMediaRules(url, dimensions, region)) continue;
    assets.push({
      url,
      ...dimensions,
      mime: inferMime(url, element.currentSrc?.includes('.png') ? 'image/png' : 'image/jpeg'),
      element,
      region,
      sourceRegion: `${root.id} ${root.className}`.trim().slice(0, 160),
      evidence: [`dom-${region}-region`, element.hasAttribute('data-src') || element.hasAttribute('data-original') ? 'lazy-attribute' : 'loaded-src'],
    });
  }
  return assets.concat(collectBackgroundAssets(root, region));
}

function collectDetailImagesAfterAnchor(anchor: Element | undefined): RawAsset[] {
  if (!anchor) return [];
  const anchorTop = anchor.getBoundingClientRect().top + (window.scrollY || 0);
  const assets: RawAsset[] = [];
  for (const element of descendantImages(document.documentElement)) {
    if (isExcludedElement(element, document.body)) continue;
    const rect = element.getBoundingClientRect();
    const absoluteTop = rect.top + (window.scrollY || 0);
    if (absoluteTop + Math.max(rect.height, 1) < anchorTop - 120) continue;
    const url = imageUrlFromElement(element);
    const dimensions = elementDimensions(element);
    if (isRejectedByMediaRules(url, dimensions, 'detail')) continue;
    assets.push({ url, ...dimensions, mime: inferMime(url), element, region: 'detail', evidence: ['detail-anchor-following-image'] });
  }
  return assets;
}

function collectDetailDataUrls(): RawAsset[] {
  const assets: RawAsset[] = [];
  for (const script of [...document.scripts]) {
    const pageText = (script.textContent ?? '').replace(/\\\//g, '/').replace(/\\u0026/g, '&');
    for (const match of pageText.matchAll(/https?:\/\/[^"'\\\s<>]+/g)) {
      const url = canonicalizeUrl(match[0]);
      if (!url || !isProductUrl(url)) continue;
      const start = Math.max(0, (match.index ?? 0) - 500);
      const context = pageText.slice(start, (match.index ?? 0) + 500);
      if (!/(detail|description|descImage|detailImage|detailUrl|图文|详情)/i.test(context)) continue;
      if (/(sku|skuMap|variant|recommend|service|logo)/i.test(context)) continue;
      assets.push({ url, width: 0, height: 0, mime: inferMime(url), region: 'detail', evidence: ['detail-page-data'] });
    }
  }
  return assets;
}

function collectGalleryVideos(root: Element | undefined): RawAsset[] {
  if (!root) return [];
  const result: RawAsset[] = [];
  for (const video of root.querySelectorAll<HTMLVideoElement>('video')) {
    const sources = [video.currentSrc, video.src, ...[...video.querySelectorAll('source')].map((source) => attr(source, ['src', 'data-src']))];
    const posterUrl = canonicalizeUrl(video.poster);
    for (const raw of sources) {
      const url = canonicalizeUrl(raw);
      if (!url || (!isProductMediaUrl(url) && !/^https:\/\/cloud\.video\.taobao\.com\/play\//i.test(url))) continue;
      if (!/\.(mp4|webm)(?:\?|$)/i.test(url) && !video.querySelector('source[type="video/mp4"]')) continue;
      result.push({ url, width: video.videoWidth, height: video.videoHeight, mime: inferMime(url, 'video/mp4'), element: video, region: 'video', evidence: ['gallery-video'], posterUrl });
    }
  }
  return result;
}

function parseAttributes(): AttributeEntry[] {
  const entries: AttributeEntry[] = structuredAttributes();
  const seen = new Set<string>();
  entries.forEach((entry) => seen.add(`${entry.name}\u0000${entry.value}`));
  for (const row of [...document.querySelectorAll('table tr')]) {
    const cells = [...row.querySelectorAll('th,td')].map(textOf).filter(Boolean);
    for (let index = 0; index + 1 < cells.length; index += 2) addAttribute(entries, seen, cells[index], cells[index + 1], 'table');
  }
  for (const item of [...document.querySelectorAll('dl')]) {
    for (const term of [...item.querySelectorAll('dt')]) {
      const definition = term.nextElementSibling;
      if (definition) addAttribute(entries, seen, textOf(term), textOf(definition), 'dl');
    }
  }
  return entries.slice(0, 200);
}

function addAttribute(entries: AttributeEntry[], seen: Set<string>, name: string, value: string, source: string): void {
  const key = `${name}\u0000${value}`;
  if (!name || !value || seen.has(key)) return;
  seen.add(key);
  entries.push({ name, value, source });
}

function parseSku(): SkuEntry[] {
  const result: SkuEntry[] = [];
  const seen = new Set<string>();
  for (const region of [...document.querySelectorAll<HTMLElement>('[class*="sku"], [class*="prop"], [class*="variant"], [class*="spec"]')]) {
    const featureItems = [...region.querySelectorAll<HTMLElement>('.feature-item')];
    for (const feature of featureItems) {
      const label = textOf(feature.querySelector('.feature-item-label h3, .feature-item-label'));
      const values = [...feature.querySelectorAll<HTMLElement>('.expand-view-item .item-label')]
        .map((item) => cleanText(item.getAttribute('title') || item.textContent))
        .filter((value) => value && value.length < 100)
        .filter((value, index, all) => all.indexOf(value) === index);
      if (!label || values.length === 0) continue;
      const key = `${label}\u0000${values.join('|')}`;
      if (seen.has(key)) continue;
      seen.add(key);
      result.push({ name: label, values: values.map((value) => ({ name: label, value })) });
    }
  }
  return result.slice(0, 50);
}

function parseWeightNumber(value: string): number | undefined {
  const match = value.replace(/,/g, '').match(/\d+(?:\.\d+)?/);
  if (!match) return undefined;
  const weight = Number(match[0]);
  return Number.isFinite(weight) && weight >= 0 ? weight : undefined;
}

function formatWeight(weight: number): string {
  return `${Number.isInteger(weight) ? weight : weight.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')}g`;
}

function extractProductWeight(): ProductWeight | undefined {
  const roots = [...document.querySelectorAll<HTMLElement>('.module-od-product-pack-info, [class*="product-pack-info"]')];
  const variants: ProductWeightVariant[] = [];
  const seen = new Set<string>();

  for (const root of roots) {
    for (const table of [...root.querySelectorAll('table')]) {
      const rows = [...table.querySelectorAll('tr')];
      const headerIndex = rows.findIndex((row) => [...row.querySelectorAll('th,td')].some((cell) => /重量\s*[（(]?\s*g\s*[）)]?/i.test(textOf(cell))));
      if (headerIndex < 0) continue;
      const headers = [...rows[headerIndex].querySelectorAll('th,td')].map(textOf);
      const weightIndex = headers.findIndex((cell) => /重量\s*[（(]?\s*g\s*[）)]?/i.test(cell));
      if (weightIndex < 0) continue;
      for (const row of rows.slice(headerIndex + 1)) {
        const cells = [...row.querySelectorAll('th,td')].map(textOf).filter(Boolean);
        const weight = parseWeightNumber(cells[weightIndex] ?? '');
        if (weight === undefined) continue;
        const name = weightIndex > 0 ? cells[0] : undefined;
        const key = `${name ?? ''}\u0000${weight}`;
        if (seen.has(key)) continue;
        seen.add(key);
        variants.push({ ...(name ? { name } : {}), weight_g: weight });
      }
    }
  }

  if (variants.length === 0) {
    for (const root of roots) {
      const match = textOf(root).match(/重量\s*[（(]?\s*g\s*[）)]?\s*[:：]?\s*(\d+(?:\.\d+)?)/i);
      const weight = match ? parseWeightNumber(match[1]) : undefined;
      if (weight !== undefined) variants.push({ weight_g: weight });
    }
  }

  if (variants.length === 0) return undefined;
  const values = variants.map((variant) => variant.weight_g);
  const min = Math.min(...values);
  const max = Math.max(...values);
  return {
    display: min === max ? formatWeight(min) : `${formatWeight(min)} ~ ${formatWeight(max)}`,
    min_g: min,
    max_g: max,
    variants,
    source: 'packaging-info',
  };
}

function extractTitle(): string {
  const meta = document.querySelector<HTMLMetaElement>('meta[property="og:title"], meta[name="title"]')?.content;
  if (meta) return cleanText(meta);
  for (const selector of TITLE_SELECTORS) {
    const candidate = textOf(document.querySelector(selector));
    if (candidate.length >= 4 && candidate.length <= 300) return candidate;
  }
  const headings = [...document.querySelectorAll('h1')].map(textOf).filter((candidate) => candidate.length >= 4 && candidate.length <= 300).sort((a, b) => b.length - a.length);
  return headings[0] ?? cleanText(document.title.replace(/[-|].*$/, ''));
}

function extractCategory(): string {
  const shopSummary = [...document.querySelectorAll<HTMLElement>('*')].map(textOf).find((value) => /^主营[:：]/.test(value) && value.length < 100);
  return shopSummary ?? '';
}

function extractDescription(): string {
  const candidates = [...document.querySelectorAll<HTMLElement>('[class*="detail"], [class*="description"], [class*="desc"], [id*="detail"], [id*="description"]')]
    .map(textOf)
    .filter((value) => value.length > 40);
  return candidates.sort((a, b) => b.length - a.length)[0]?.slice(0, 50000) ?? '';
}

function extractOfferId(): string {
  return location.pathname.match(/\/offer\/([^/.]+)/i)?.[1] ?? '';
}

function visibleShortTexts(): string[] {
  const values = [...document.querySelectorAll<HTMLElement>('body *')]
    .filter((element) => element.children.length === 0 || textOf(element).length <= 80)
    .filter((element) => {
      const rect = element.getBoundingClientRect?.();
      const isTestDom = typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent);
      return isTestDom || !rect || (rect.width > 0 && rect.height > 0);
    })
    .map(textOf)
    .filter((value) => value.length >= 2 && value.length <= 120);
  return [...new Set(values)].sort((a, b) => a.length - b.length);
}

function moneyValue(value: string): number | undefined {
  const parsed = Number(value.replace(/,/g, ''));
  return Number.isFinite(parsed) ? parsed : undefined;
}

const MONEY_PATTERN = /(?:¥|￥)\s*([\d,]+(?:\.\d+)?)/g;

function moneyValues(value: string): number[] {
  return [...value.matchAll(MONEY_PATTERN)]
    .map((match) => moneyValue(match[1]))
    .filter((amount): amount is number => amount !== undefined);
}

function formatMoney(amount: number): string {
  return `¥${amount.toFixed(2)}`;
}

function priceFromElements(elements: Element[], source: 'main-price' | 'sku-row'): ProductPrice | undefined {
  const rawParts = elements.map(textOf).filter(Boolean);
  const values = rawParts
    .flatMap(moneyValues)
    .filter((value, index, all) => all.indexOf(value) === index);
  if (values.length === 0) return undefined;
  const min = Math.min(...values);
  const max = Math.max(...values);
  return {
    display: min === max ? formatMoney(min) : `${formatMoney(min)} ~ ${formatMoney(max)}`,
    raw_display: rawParts.join(' / '),
    min,
    max,
    currency: 'CNY',
    source,
  };
}

function blankPrice(source: 'main-price' | 'sku-row'): ProductPrice {
  return { display: '', currency: 'CNY', source };
}

function extractSalesInfo(mainPriceRoot: Element | null, capturedAt: string): SalesInfo {
  const salesRoot = mainPriceRoot?.querySelector('.sold-count');
  const salesText = textOf(salesRoot);
  const metrics: Partial<Record<'sold' | 'network_sales', SalesMetric>> = {};
  const pattern = /(已售|全网销量)\s*([\d,.]+(?:万|亿)?\+?)\s*(个|件|支|套|箱|包|双|只|条|瓶|片|台|组|张)?/g;

  for (const match of salesText.matchAll(pattern)) {
    const kind = match[1] === '已售' ? 'sold' : 'network_sales';
    const rawValue = match[2];
    const unit = match[3];
    metrics[kind] = {
      display: `${match[1]}${rawValue}${unit ?? ''}`,
      raw_value: rawValue,
      ...(unit ? { unit } : {}),
      source: 'main-price',
    };
  }

  return { ...metrics, captured_at: capturedAt };
}

function extractCommercialInfo(capturedAt: string): CommercialInfo {
  const candidates = visibleShortTexts();
  const mainPriceRoot = document.querySelector<HTMLElement>('#mainPrice, .module-od-main-price');
  const allMainPriceElements = mainPriceRoot ? [...mainPriceRoot.querySelectorAll<HTMLElement>('.price-info')] : [];
  const promotionalElements = mainPriceRoot
    ? [...mainPriceRoot.querySelectorAll<HTMLElement>('.onhand-price .price-info')]
    : [];
  const standardElements = mainPriceRoot
    ? [...mainPriceRoot.querySelectorAll<HTMLElement>('.od-price-container:not(.od-price-container-onhand) .price-info')]
    : [];
  const fallbackStandardElements = allMainPriceElements.filter((element) => !element.closest('.onhand-price'));
  const price = priceFromElements(standardElements.length > 0 ? standardElements : fallbackStandardElements, 'main-price')
    ?? blankPrice('main-price');
  const skuPrice = priceFromElements(
    [...document.querySelectorAll<HTMLElement>('.module-od-sku-selection .item-price-stock')],
    'sku-row',
  );
  const productWeight = extractProductWeight();

  const orderPattern = /(\d+(?:\.\d+)?)\s*(件|个|套|箱|包|双|只|条|瓶|片|台|组|张|支)?\s*起批/;
  const orderCandidate = candidates.find((value) => orderPattern.test(value));
  const orderMatch = orderCandidate?.match(orderPattern);
  const orderUnit = orderMatch?.[2] || '件';

  // 1688 often renders unrelated service labels such as “退货包运费” and
  // “首单免运费” next to the actual freight amount. Prefer the value-bearing
  // shipping label so those service labels cannot mask “运费¥x起”.
  const shippingCandidate = candidates.find((value) => /运费\s*(?:¥|￥)\s*[\d,]+(?:\.\d+)?/.test(value))
    ?? candidates.find((value) => {
      if (!/包邮/.test(value) || /首单|优惠|免运费|退货/.test(value)) return false;
      return /(?:送至|发货)|^(?:包邮|运费包邮)$/.test(value);
    });
  const shippingMatch = shippingCandidate?.match(/运费\s*(?:¥|￥)?\s*([\d,]+(?:\.\d+)?)\s*(起)?/);
  const shippingIsFree = shippingCandidate?.includes('包邮') ?? false;
  const shippingDisplay = shippingIsFree
    ? '包邮'
    : shippingMatch?.[0]?.replace(/^运费\s*/u, '') ?? '';

  const originCandidate = candidates.find((value) => /送至/.test(value) && /[\u4e00-\u9fff]{2,12}\s*送至/.test(value))
    ?? candidates.find((value) => /发货地/.test(value));
  const originMatch = originCandidate?.match(/([\u4e00-\u9fff]{2,12})\s*送至/);
  const labelledOriginMatch = originCandidate?.match(/发货地\s*[:：]?\s*([^\s，,|｜]{2,20})/);
  const shippingOrigin = originMatch?.[1] ?? labelledOriginMatch?.[1] ?? '';

  return {
    price,
    ...(productWeight ? { weight: productWeight } : {}),
    ...(skuPrice ? { sku_price: skuPrice } : {}),
    minimum_order: {
      display: orderMatch?.[0] ?? '',
      ...(orderMatch ? { value: Number(orderMatch[1]), unit: orderUnit } : {}),
      source: 'page-display',
    },
    shipping_origin: {
      display: shippingOrigin,
      source: 'page-display',
    },
    shipping: {
      display: shippingDisplay,
      ...(shippingIsFree ? { fee_min: 0 } : shippingMatch ? { fee_min: moneyValue(shippingMatch[1]) } : {}),
      currency: 'CNY',
      source: 'page-display',
    },
    sales: extractSalesInfo(mainPriceRoot, capturedAt),
  };
}

function structuredDataObjects(): unknown[] {
  const result: unknown[] = [];
  for (const script of [...document.querySelectorAll('script[type="application/ld+json"]')]) {
    try { result.push(JSON.parse(script.textContent ?? '')); } catch { /* DOM fallback remains available. */ }
  }
  return result;
}

function structuredAttributes(): AttributeEntry[] {
  const entries: AttributeEntry[] = [];
  const seen = new Set<string>();
  const walk = (value: unknown, depth: number): void => {
    if (depth > 10 || value === null || value === undefined) return;
    if (Array.isArray(value)) { value.forEach((item) => walk(item, depth + 1)); return; }
    if (typeof value !== 'object') return;
    const record = value as Record<string, unknown>;
    const name = cleanText(record.name ?? record.propertyID ?? record.propertyName);
    const attributeValue = cleanText(record.value ?? record.valueName ?? record.attributeValue);
    if (name && attributeValue && name.length < 100 && attributeValue.length < 500) addAttribute(entries, seen, name, attributeValue, 'structured-data');
    Object.values(record).forEach((child) => walk(child, depth + 1));
  };
  structuredDataObjects().forEach((value) => walk(value, 0));
  return entries.slice(0, 200);
}

function toAssetRecords(rawAssets: RawAsset[], typeOverride?: AssetType): AssetRecord[] {
  const records: AssetRecord[] = [];
  const seen = new Set<string>();
  for (const raw of rawAssets) {
    const sourceUrl = canonicalizeUrl(raw.url);
    const resolvedUrl = raw.mime.startsWith('video/') ? sourceUrl : upgradeImageUrl(sourceUrl);
    if (!resolvedUrl || seen.has(resolvedUrl)) continue;
    seen.add(resolvedUrl);
    const type = typeOverride ?? (raw.region === 'detail' ? 'detail' : raw.region === 'gallery' ? 'main' : 'unknown');
    const confidence = type === 'detail' ? 0.95 : 0.92;
    const evidence = [...raw.evidence, raw.region === 'detail' ? 'detail-region-only' : 'gallery-region-only'];
    const filename = assetRelativeFilename({ asset_id: '', type, source_url: sourceUrl, resolved_url: resolvedUrl, width: raw.width, height: raw.height, mime: raw.mime, filename: '', selected: true, confidence, evidence }, records.length);
    records.push({ asset_id: `${type}-${records.length + 1}-${hashString(resolvedUrl)}`, type, source_url: sourceUrl, resolved_url: resolvedUrl, width: raw.width, height: raw.height, mime: raw.mime, filename, selected: true, confidence, evidence, source_region: raw.sourceRegion, poster_url: raw.posterUrl });
  }
  return dedupeAssets(records);
}

function hashString(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) { hash ^= value.charCodeAt(index); hash = Math.imul(hash, 16777619); }
  return (hash >>> 0).toString(16);
}

// Lazy detail images often have no height until scrolled into view. Resolve only
// the missing dimensions, without moving the reader or mutating a saved snapshot.
async function resolveMissingSizes(detail: AssetRecord[]): Promise<void> {
  const pending = detail.filter(a => (!a.width || !a.height) && /^https:\/\/([\w-]+\.)*alicdn\.com\//i.test(a.resolved_url));
  const deadline = Date.now() + 3500;
  async function worker() {
    while (pending.length && Date.now() < deadline) {
      const asset = pending.shift()!;
      await new Promise<void>(done => {
        const image = new Image();
        const finish = () => {
          clearTimeout(timer);
          image.onload = image.onerror = null;
          if (image.naturalWidth && image.naturalHeight) {
            asset.width = image.naturalWidth;
            asset.height = image.naturalHeight;
          }
          done();
        };
        const timer = setTimeout(finish, deadline - Date.now());
        image.onload = image.onerror = finish;
        image.referrerPolicy = 'no-referrer';
        image.src = asset.resolved_url;
      });
    }
  }
  await Promise.all(Array.from({ length: Math.min(5, pending.length) }, worker));
}

export async function extractProductSnapshot(reveal = true): Promise<ProductSnapshot> {
  const galleryRoot = findGalleryRoot();
  const detailAnchor = findDetailAnchor();
  const detailRoot = findDetailRoot();
  if (reveal) await revealDetailRegion(detailRoot ?? detailAnchor);
  const main = toAssetRecords(collectRegionImages(galleryRoot, 'gallery'));
  const detailRootAssets = collectRegionImages(detailRoot, 'detail');
  const detail = toAssetRecords(detailRootAssets.length > 0 ? detailRootAssets : collectDetailImagesAfterAnchor(detailAnchor));
  const video = toAssetRecords(collectGalleryVideos(galleryRoot), 'video');
  if (!reveal) await resolveMissingSizes(detail);
  const capturedAt = new Date().toISOString();
  const warnings: string[] = [];
  if (!galleryRoot) warnings.push('main-gallery-region-not-found');
  if (!detailAnchor && !detailRoot) warnings.push('detail-region-not-found');
  if (detail.length === 0) warnings.push('detail-images-not-found');
  if (!video.length && galleryRoot?.querySelector('video')) warnings.push('检测到播放器，未取得可下载视频。请播放后重新识别。');
  if (!extractTitle()) warnings.push('product-title-not-found');
  return {
    platform: '1688',
    offer_id: extractOfferId(),
    source_url: location.href,
    title_cn: extractTitle(),
    category_cn: extractCategory(),
    description_cn: extractDescription(),
    attributes: parseAttributes(),
    sku: parseSku(),
    commercial: extractCommercialInfo(capturedAt),
    assets: { main, sku: [], detail, unknown: [], video },
    captured_at: capturedAt,
    extractor_version: EXTRACTOR_VERSION,
    warnings,
  };
}

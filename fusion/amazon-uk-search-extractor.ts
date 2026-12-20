import { isAmazonUkSearchPageUrl } from './shared/constants';
import { canonicalizeUrl, cleanText } from './shared/normalize';
import type { AmazonCaptureJob, AmazonMarketInfo } from './shared/types';
import { startSourcingSearch } from './amazon-uk-sourcing';

export interface AmazonSearchCard {
  asin: string;
  title: string;
  image_url: string;
  source_url: string;
  market_info: AmazonMarketInfo;
}

function textOf(element: Element | null | undefined): string {
  return cleanText(element?.textContent ?? '');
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

function marketInfo(card: HTMLElement, capturedAt: string): AmazonMarketInfo {
  const cardText = textOf(card);
  const currentPrice = textOf(card.querySelector('.a-price .a-offscreen')) || cardText.match(/£\s*[\d,.]+/)?.[0] || undefined;
  const referencePrice = textOf(card.querySelector('.a-price.a-text-price .a-offscreen'))
    || cardText.match(/(?:Was|RRP):\s*(£\s*[\d,.]+)/i)?.[1];
  const ratingText = card.querySelector('[aria-label*="out of 5 stars"], .a-icon-star-small')?.getAttribute('aria-label') || cardText;
  const reviewLink = card.querySelector<HTMLAnchorElement>('a[href*="#customerReviews"], a[href*="customerReviews"]');
  const reviewCount = parseCount(textOf(reviewLink) || reviewLink?.getAttribute('aria-label') || '');
  const boughtMatch = cardText.match(/(\d[\d,.]*\s*[KkMm]?)\+?\s+bought\s+in\s+past\s+month/i);
  const info: AmazonMarketInfo = {
    captured_at: capturedAt,
    source: 'search-card',
    ...(currentPrice ? { current_price: currentPrice.replace(/\s+/g, ' ').trim() } : {}),
    ...(referencePrice ? { reference_price: referencePrice.replace(/\s+/g, ' ').trim() } : {}),
    ...(parseRating(ratingText) !== undefined ? { rating: parseRating(ratingText) } : {}),
    ...(reviewCount !== undefined ? { review_count: reviewCount } : {}),
    ...(boughtMatch ? { bought_past_month: parseCount(boughtMatch[1]), bought_past_month_display: boughtMatch[0].replace(/\s+/g, ' ').trim() } : {}),
  };
  return info;
}

function originalSearchImageUrl(image?: HTMLImageElement | null): string {
  if (!image) return '';
  const srcset = image.getAttribute('srcset') || image.getAttribute('data-srcset') || '';
  const largestSrcsetUrl = srcset.split(',').map((entry) => entry.trim().split(/\s+/)[0]).filter(Boolean).at(-1);
  const url = canonicalizeUrl(largestSrcsetUrl || image.currentSrc || image.getAttribute('data-src') || image.getAttribute('src') || '');
  return url.replace(/\._[A-Z0-9][A-Z0-9_,-]*(?=\.(?:jpe?g|png|webp)(?:[?#]|$))/i, '');
}

function cardElements(): HTMLElement[] {
  const cards = [...document.querySelectorAll<HTMLElement>('div[data-component-type="s-search-result"][data-asin]')];
  return cards.filter((card, index, all) => {
    const asin = card.dataset.asin?.trim() ?? '';
    return /^[A-Z0-9]{10}$/i.test(asin) && all.indexOf(card) === index;
  });
}

function cardProduct(card: HTMLElement): AmazonSearchCard | undefined {
  const asin = (card.dataset.asin ?? '').trim().toUpperCase();
  if (!/^[A-Z0-9]{10}$/.test(asin)) return undefined;
  const title = textOf(card.querySelector('h2 span, h2'));
  const image = card.querySelector<HTMLImageElement>('img.s-image, img[data-image-latency]');
  if (!title && !image) return undefined;
  return {
    asin,
    title: title || image?.alt || asin,
    image_url: originalSearchImageUrl(image),
    source_url: `https://www.amazon.co.uk/dp/${asin}`,
    market_info: marketInfo(card, new Date().toISOString()),
  };
}

export function scanAmazonSearchCards(): AmazonSearchCard[] {
  if (!isAmazonUkSearchPageUrl(location.href)) return [];
  const seen = new Set<string>();
  const products: AmazonSearchCard[] = [];
  for (const card of cardElements()) {
    const product = cardProduct(card);
    if (!product || seen.has(product.asin)) continue;
    seen.add(product.asin);
    products.push(product);
  }
  return products;
}

type ButtonState = AmazonCaptureJob['capture_state'] | 'idle';
const buttonStates = new Map<string, ButtonState>();
const hosts = new WeakMap<HTMLElement, HTMLElement>();
let observer: MutationObserver | undefined;

function stateLabel(state: ButtonState): string {
  if (state === 'queued') return '排队中';
  if (state === 'capturing') return '采集中';
  if (state === 'ready') return '已采集';
  if (state === 'failed') return '重试采集';
  return '采集';
}

function updateHost(host: HTMLElement, card: HTMLElement, image: HTMLImageElement): void {
  const cardRect = card.getBoundingClientRect();
  const imageRect = image.getBoundingClientRect();
  host.style.top = `${Math.max(4, imageRect.bottom - cardRect.top - 10)}px`;
  host.style.left = `${Math.max(4, imageRect.right - cardRect.left - 10)}px`;
  host.style.transform = 'translate(-100%, -100%)';
}

function createHost(card: HTMLElement, product: AmazonSearchCard): void {
  if (hosts.has(card)) return;
  const image = card.querySelector<HTMLImageElement>('img.s-image, img[data-image-latency]');
  if (!image) return;
  if (getComputedStyle(card).position === 'static') card.style.position = 'relative';
  const host = document.createElement('span');
  host.dataset.storesnapperCapture = product.asin;
  host.style.cssText = 'position:absolute;z-index:20;display:none;pointer-events:auto;';
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = `
    .buttons { display:flex; align-items:center; gap:6px; }
    button { border: 0; border-radius: 7px; padding: 7px 10px; color: #fff; background: #138a60; box-shadow: 0 3px 12px rgba(0,0,0,.24); cursor: pointer; font: 600 12px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif; white-space: nowrap; }
    button:hover { background: #0d704d; }
    button:disabled { opacity: .7; cursor: wait; }
    .search { display:grid; place-items:center; width:34px; height:34px; padding:0; border-radius:50%; background:#fff; color:#087a55; border:2px solid #15956a; }
    .search:hover { background:#e8f8f1; }
    svg { width:18px; height:18px; fill:none; stroke:currentColor; stroke-width:2.2; }
  `;
  const buttons = document.createElement('span');
  buttons.className = 'buttons';
  const searchButton = document.createElement('button');
  searchButton.type = 'button';
  searchButton.className = 'search';
  searchButton.dataset.action = 'sourcing';
  searchButton.title = '搜索1688同款货源';
  searchButton.setAttribute('aria-label', '搜索1688同款货源');
  searchButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8"></circle><path d="m16 16 5 5"></path></svg>';
  searchButton.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    void startSourcingSearch(product);
  });
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.action = 'capture';
  button.textContent = stateLabel(buttonStates.get(product.asin) ?? 'idle');
  button.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (buttonStates.get(product.asin) === 'queued' || buttonStates.get(product.asin) === 'capturing') return;
    buttonStates.set(product.asin, 'queued');
    button.textContent = stateLabel('queued');
    void chrome.runtime.sendMessage({ type: 'START_AMAZON_CAPTURE', product }).catch(() => undefined);
  });
  buttons.append(searchButton, button);
  shadow.append(style, buttons);
  card.appendChild(host);
  hosts.set(card, host);
  const show = () => { host.style.display = 'block'; updateHost(host, card, image); };
  const hide = () => { if (!host.matches(':focus-within')) host.style.display = 'none'; };
  card.addEventListener('mouseenter', show);
  card.addEventListener('mouseleave', hide);
  card.addEventListener('focusin', show);
  card.addEventListener('focusout', hide);
  window.addEventListener('resize', () => { if (host.style.display !== 'none') updateHost(host, card, image); }, { passive: true });
}

function renderExistingButtons(): void {
  for (const card of cardElements()) {
    const product = cardProduct(card);
    if (product) createHost(card, product);
  }
}

function updateButtonStates(jobs: AmazonCaptureJob[]): void {
  for (const job of jobs) buttonStates.set(job.asin, job.capture_state);
  for (const card of cardElements()) {
    const asin = card.dataset.asin?.toUpperCase() ?? '';
    const host = hosts.get(card);
    if (!host) continue;
    const button = host.shadowRoot?.querySelector<HTMLButtonElement>('button[data-action="capture"]');
    if (button) {
      const state = buttonStates.get(asin) ?? 'idle';
      button.textContent = stateLabel(state);
      button.disabled = state === 'queued' || state === 'capturing';
    }
  }
}

export function installAmazonCaptureButtons(): void {
  if (!isAmazonUkSearchPageUrl(location.href)) return;
  renderExistingButtons();
  observer?.disconnect();
  observer = new MutationObserver(() => renderExistingButtons());
  observer.observe(document.body, { childList: true, subtree: true });
  void chrome.runtime.sendMessage({ type: 'GET_AMAZON_CAPTURE_JOBS' }).then((response: { jobs?: AmazonCaptureJob[] }) => updateButtonStates(response.jobs ?? [])).catch(() => undefined);
}

export function stopAmazonCaptureButtons(): void {
  observer?.disconnect();
  observer = undefined;
}

if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type === 'AMAZON_CAPTURE_JOBS_UPDATED') updateButtonStates((message.jobs ?? []) as AmazonCaptureJob[]);
  });
}

import { canonicalizeUrl, cleanText } from './shared/normalize';
import { startSourcingSearch, type SourcingProduct } from './amazon-uk-sourcing';
import { isAmazonUkProductPageUrl } from './shared/constants';

const hosts = new WeakMap<HTMLElement, HTMLElement>();
let observer: MutationObserver | undefined;

function asinFromUrl(): string {
  return location.pathname.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})(?:[/?]|$)/i)?.[1]?.toUpperCase() ?? '';
}

function currentProduct(image: HTMLImageElement): SourcingProduct | undefined {
  const asin = asinFromUrl();
  if (!asin) return undefined;
  const imageUrl = canonicalizeUrl(image.getAttribute('data-old-hires') || image.currentSrc || image.getAttribute('src') || '');
  if (!imageUrl) return undefined;
  const title = cleanText(document.querySelector('#productTitle')?.textContent || document.title) || asin;
  return { asin, title, image_url: imageUrl };
}

function renderHost(wrapper: HTMLElement, image: HTMLImageElement): void {
  if (hosts.has(wrapper)) return;
  if (getComputedStyle(wrapper).position === 'static') wrapper.style.position = 'relative';
  const host = document.createElement('span');
  host.dataset.storesnapperDetailSourcing = 'true';
  host.style.cssText = 'position:absolute;z-index:30;right:14px;bottom:14px;display:none;pointer-events:auto;';
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = `
    button { display:grid; place-items:center; width:42px; height:42px; padding:0; border-radius:50%; border:2px solid #15956a; background:#fff; color:#087a55; box-shadow:0 3px 12px rgba(0,0,0,.28); cursor:pointer; }
    button:hover { background:#e8f8f1; } button:disabled { opacity:.55; cursor:not-allowed; }
    svg { width:21px; height:21px; fill:none; stroke:currentColor; stroke-width:2.2; }
  `;
  const button = document.createElement('button');
  button.type = 'button'; button.title = '搜索1688同款货源'; button.setAttribute('aria-label', '搜索1688同款货源');
  button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8"></circle><path d="m16 16 5 5"></path></svg>';
  button.addEventListener('click', (event) => {
    event.preventDefault(); event.stopPropagation();
    const product = currentProduct(image);
    if (product) void startSourcingSearch(product);
  });
  shadow.append(style, button); wrapper.appendChild(host); hosts.set(wrapper, host);
  const show = () => { host.style.display = 'block'; };
  const hide = () => { if (!host.matches(':focus-within')) host.style.display = 'none'; };
  wrapper.addEventListener('mouseenter', show); wrapper.addEventListener('mouseleave', hide);
  wrapper.addEventListener('focusin', show); wrapper.addEventListener('focusout', hide);
}

function renderExistingDetailButton(): void {
  if (!isAmazonUkProductPageUrl(location.href)) return;
  const image = document.querySelector<HTMLImageElement>('#landingImage');
  const wrapper = image?.closest<HTMLElement>('#imgTagWrapperId') ?? image?.parentElement;
  if (image && wrapper) renderHost(wrapper, image);
}

export function installAmazonDetailSourcingButton(): void {
  if (!isAmazonUkProductPageUrl(location.href)) return;
  renderExistingDetailButton();
  observer?.disconnect();
  observer = new MutationObserver(() => renderExistingDetailButton());
  observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'data-old-hires'] });
}

export function stopAmazonDetailSourcingButton(): void {
  observer?.disconnect(); observer = undefined;
  for (const wrapper of [...document.querySelectorAll<HTMLElement>('[data-storesnapper-detail-sourcing]')]) wrapper.remove();
}

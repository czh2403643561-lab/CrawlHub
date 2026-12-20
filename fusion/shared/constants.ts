import type { ProductPlatform } from './types';

export const EXTRACTOR_VERSION = '0.16.2';
export const DOWNLOAD_ROOT = '1688-products';
export const PINDUODUO_DOWNLOAD_ROOT = 'pinduoduo-products';
// Relative to Chrome's configured download directory. Keep this stable so
// the project can use one dedicated collected-data root.
export const AMAZON_UK_DOWNLOAD_ROOT = 'amazon-uk';
export const SUPPORTED_PAGE_PATTERN = /^https:\/\/(?:detail\.1688\.com\/offer\/[^/]+\.html|mobile\.yangkeduo\.com\/goods\.html(?:[?#]|$)|www\.amazon\.co\.uk\/(?:[^?#/]+\/)?(?:dp|gp\/product)\/[A-Z0-9]{10}(?:[/?#]|$))/i;
export const AMAZON_UK_SEARCH_PAGE_PATTERN = /^https:\/\/www\.amazon\.co\.uk\/(?:s|gp\/search)(?:[/?#]|$)/i;
export const AMAZON_UK_PRODUCT_PAGE_PATTERN = /^https:\/\/www\.amazon\.co\.uk\/(?:[^?#/]+\/)?(?:dp|gp\/product)\/[A-Z0-9]{10}(?:[/?#]|$)/i;

export function isSupportedProductPageUrl(url: string): boolean {
  return SUPPORTED_PAGE_PATTERN.test(url) || AMAZON_UK_SEARCH_PAGE_PATTERN.test(url);
}

export function isAmazonUkSearchPageUrl(url: string): boolean {
  return AMAZON_UK_SEARCH_PAGE_PATTERN.test(url);
}

export function isAmazonUkProductPageUrl(url: string): boolean {
  return AMAZON_UK_PRODUCT_PAGE_PATTERN.test(url);
}

export function downloadRootForPlatform(platform: ProductPlatform): string {
  if (platform === 'pinduoduo') return PINDUODUO_DOWNLOAD_ROOT;
  if (platform === 'amazon_uk') return AMAZON_UK_DOWNLOAD_ROOT;
  return DOWNLOAD_ROOT;
}

export const ASSET_TYPES = ['main', 'detail', 'video'] as const;

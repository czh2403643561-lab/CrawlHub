import type { AssetRecord, ProductSnapshot } from './types';
import { downloadRootForPlatform } from './constants';
import { inferExtension } from './normalize';

export function sanitizeFilename(value: string, fallback = 'untitled'): string {
  const normalized = value
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, ' ')
    .replace(/[. ]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
  return normalized || fallback;
}

export function productFolder(snapshot: ProductSnapshot): string {
  const productName = `${sanitizeFilename(snapshot.offer_id, 'unknown-offer')}_${sanitizeFilename(snapshot.title_en || snapshot.title_cn, 'product')}`;
  if (snapshot.platform === 'amazon_uk') {
    const date = /^\d{4}-\d{2}-\d{2}/.exec(snapshot.captured_at)?.[0] ?? 'undated';
    return `${downloadRootForPlatform(snapshot.platform)}/${date}/${productName}`;
  }
  return `${downloadRootForPlatform(snapshot.platform)}/${productName}`;
}

export function assetRelativeFilename(asset: AssetRecord, index: number): string {
  const extension = inferExtension(asset.resolved_url || asset.source_url, asset.mime);
  const group = asset.type === 'video' ? 'video' : `images/${asset.type}`;
  return `${group}/${asset.type}-${String(index + 1).padStart(2, '0')}.${extension}`;
}

export function sourceFilename(snapshot: ProductSnapshot): string {
  return `${productFolder(snapshot)}/source.json`;
}

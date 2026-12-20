import type { AssetRecord } from './types';

const RESIZE_PARAM_NAMES = new Set([
  'x-oss-process',
  'x-oss-process=image',
  'width',
  'height',
  'w',
  'h',
  'size',
]);

export function cleanText(value: unknown): string {
  // Display helpers must never stringify response objects as "[object Object]".
  // Callers that support structured fields extract a known child first.
  if (value === null || value === undefined || typeof value === 'object') return '';
  return String(value ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, ' ')
    .trim();
}

export function canonicalizeUrl(raw: string, baseUrl = typeof location !== 'undefined' ? location.href : 'https://detail.1688.com/') : string {
  if (!raw || raw.startsWith('data:') || raw.startsWith('blob:')) return '';

  try {
    const url = new URL(raw.replace(/^\/\//, 'https://'), baseUrl);
    url.hash = '';

    for (const key of [...url.searchParams.keys()]) {
      if (RESIZE_PARAM_NAMES.has(key.toLowerCase()) || /^spm|^scene|^from|^wh|^quality|^format/i.test(key)) {
        url.searchParams.delete(key);
      }
    }

    return url.toString();
  } catch {
    return '';
  }
}

export function upgradeImageUrl(raw: string): string {
  const url = canonicalizeUrl(raw);
  if (!url) return '';

  return url
    .replace(/_\d+x\d+(?=\.[a-z0-9]+$)/i, '')
    .replace(/_\.webp(?=\?|$)/i, '')
    .replace(/_sum\.jpg(?=\?|$)/i, '')
    .replace(/\?x-oss-process=[^&]+/i, '');
}

export function inferMime(url: string, fallback = 'image/jpeg'): string {
  const path = url.split('?')[0].toLowerCase();
  if (path.endsWith('.png')) return 'image/png';
  if (path.endsWith('.webp')) return 'image/webp';
  if (path.endsWith('.gif')) return 'image/gif';
  if (path.endsWith('.avif')) return 'image/avif';
  if (path.endsWith('.mp4')) return 'video/mp4';
  if (path.endsWith('.webm')) return 'video/webm';
  return fallback;
}

export function inferExtension(url: string, mime: string): string {
  const path = url.split('?')[0].toLowerCase();
  const match = path.match(/\.([a-z0-9]{2,5})$/);
  if (match) return match[1] === 'jpeg' ? 'jpg' : match[1];
  if (mime.includes('png')) return 'png';
  if (mime.includes('webp')) return 'webp';
  if (mime.includes('avif')) return 'avif';
  if (mime.includes('webm')) return 'webm';
  if (mime.includes('video')) return 'mp4';
  return 'jpg';
}

export function dedupeAssets(assets: AssetRecord[]): AssetRecord[] {
  const seen = new Set<string>();
  return assets.filter((asset) => {
    const key = asset.resolved_url || asset.source_url;
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

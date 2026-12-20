import { sanitizeFilename } from '../shared/filename';
import type { AssetRecord, ProductSnapshot } from '../shared/types';

const DB_NAME = 'store-snapper-library-v1';
const STORE_NAME = 'handles';
const HANDLE_KEY = 'root';

export interface LibraryProgress {
  completed: number;
  total: number;
  current?: string;
}

export interface LibrarySaveResult {
  relativePath: string;
  assetCount: number;
  replaced: boolean;
}

export interface LibraryFolderStatus {
  state: 'missing' | 'needs-permission' | 'ready';
  name?: string;
  handle?: FileSystemDirectoryHandle;
}

export interface LibrarySaveOptions {
  replace?: boolean;
}

export class LibraryDuplicateError extends Error {
  readonly entry: LibraryIndexEntry;

  constructor(entry: LibraryIndexEntry) {
    super('该商品已经存在于项目资料库中。');
    this.name = 'LibraryDuplicateError';
    this.entry = entry;
  }
}

export interface LibraryIndexEntry {
  asin: string;
  title: string;
  captured_at: string;
  relative_path: string;
  source_json: string;
  status: 'complete';
  asset_count: number;
}

export interface LibraryIndex {
  version: 1;
  updated_at: string;
  products: LibraryIndexEntry[];
}

interface DirectoryPickerWindow extends Window {
  showDirectoryPicker?: (options?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
}

type WritableDirectoryHandle = FileSystemDirectoryHandle & {
  queryPermission: (options?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
  requestPermission: (options?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
};

let activeHandle: FileSystemDirectoryHandle | undefined;

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Unable to open local library settings.'));
  });
}

async function readStoredHandle(): Promise<FileSystemDirectoryHandle | undefined> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(HANDLE_KEY);
    request.onsuccess = () => resolve(request.result as FileSystemDirectoryHandle | undefined);
    request.onerror = () => reject(request.error ?? new Error('Unable to read library settings.'));
  });
}

async function storeHandle(handle: FileSystemDirectoryHandle): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const request = db.transaction(STORE_NAME, 'readwrite').objectStore(STORE_NAME).put(handle, HANDLE_KEY);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error ?? new Error('Unable to save library settings.'));
  });
}

async function hasWritePermission(handle: FileSystemDirectoryHandle, request: boolean): Promise<boolean> {
  const options = { mode: 'readwrite' as const };
  const writable = handle as WritableDirectoryHandle;
  try {
    if (typeof writable.queryPermission !== 'function') return true;
    if ((await writable.queryPermission(options)) === 'granted') return true;
    return request && typeof writable.requestPermission === 'function' && (await writable.requestPermission(options)) === 'granted';
  } catch {
    return false;
  }
}

async function permissionState(handle: FileSystemDirectoryHandle): Promise<PermissionState> {
  const writable = handle as WritableDirectoryHandle;
  if (typeof writable.queryPermission !== 'function') return 'granted';
  try {
    return await writable.queryPermission({ mode: 'readwrite' });
  } catch {
    return 'prompt';
  }
}

export async function chooseLibraryFolder(): Promise<FileSystemDirectoryHandle> {
  const picker = (window as DirectoryPickerWindow).showDirectoryPicker;
  if (!picker) throw new Error('当前 Chrome 不支持直接保存到项目文件夹，请使用普通 ZIP 下载。');
  const handle = await picker({ mode: 'readwrite' });
  if (!(await hasWritePermission(handle, true))) throw new Error('没有获得资料文件夹的写入权限。');
  activeHandle = handle;
  await storeHandle(handle);
  return handle;
}

export async function getLibraryFolder(requestPermission = false): Promise<FileSystemDirectoryHandle | undefined> {
  const handle = activeHandle ?? await readStoredHandle();
  if (!handle) return undefined;
  activeHandle = handle;
  return (await hasWritePermission(handle, requestPermission)) ? handle : undefined;
}

export async function getLibraryStatus(): Promise<LibraryFolderStatus> {
  const handle = activeHandle ?? await readStoredHandle();
  if (!handle) return { state: 'missing' };
  activeHandle = handle;
  const permission = await permissionState(handle);
  return permission === 'granted'
    ? { state: 'ready', name: handle.name, handle }
    : { state: 'needs-permission', name: handle.name, handle };
}

export async function requestLibraryPermission(): Promise<FileSystemDirectoryHandle | undefined> {
  const handle = activeHandle ?? await readStoredHandle();
  if (!handle) return undefined;
  const writable = handle as WritableDirectoryHandle;
  const granted = typeof writable.requestPermission !== 'function'
    ? true
    : await writable.requestPermission({ mode: 'readwrite' }) === 'granted';
  if (!granted) return undefined;
  activeHandle = handle;
  await storeHandle(handle);
  return handle;
}

async function writeText(directory: FileSystemDirectoryHandle, filename: string, value: string): Promise<void> {
  await writeBytes(directory, filename, new TextEncoder().encode(value));
}

async function writeBytes(directory: FileSystemDirectoryHandle, filename: string, bytes: Uint8Array): Promise<void> {
  const parts = filename.split('/').filter(Boolean);
  const leaf = parts.pop();
  if (!leaf) throw new Error('Invalid library filename.');
  let current = directory;
  for (const part of parts) current = await current.getDirectoryHandle(part, { create: true });
  const file = await current.getFileHandle(leaf, { create: true });
  const writable = await file.createWritable();
  try {
    await writable.write(bytes as unknown as ArrayBuffer);
    await writable.close();
  } catch (error) {
    await writable.abort().catch(() => undefined);
    throw error;
  }
}

async function readIndex(directory: FileSystemDirectoryHandle): Promise<LibraryIndex> {
  try {
    const file = await (await directory.getFileHandle('_index.json')).getFile();
    const parsed = JSON.parse(await file.text()) as Partial<LibraryIndex>;
    if (parsed.version === 1 && Array.isArray(parsed.products)) return parsed as LibraryIndex;
    throw new Error('索引格式异常，已停止归档');
  } catch (error) {
    if(!(error instanceof DOMException && error.name==='NotFoundError')) throw error;
  }
  return { version: 1, updated_at: new Date().toISOString(), products: [] };
}

export async function findLibraryEntry(asin: string): Promise<LibraryIndexEntry | undefined> {
  const handle = await getLibraryFolder(false);
  if (!handle) return undefined;
  const amazonRoot = await handle.getDirectoryHandle('amazon-uk', { create: true });
  const index = await readIndex(amazonRoot);
  return index.products.find((entry) => entry.asin === asin);
}

async function removeRelativeEntry(directory: FileSystemDirectoryHandle, relativePath: string): Promise<void> {
  const parts = relativePath.split('/').filter(Boolean);
  if (parts[0] === 'amazon-uk') parts.shift();
  const leaf = parts.pop();
  if (!leaf || parts.some((part) => part === '.' || part === '..')) return;
  try {
    let parent = directory;
    for (const part of parts) parent = await parent.getDirectoryHandle(part);
    await parent.removeEntry(leaf, { recursive: true });
  } catch (error) {
    if (!(error instanceof DOMException) || error.name !== 'NotFoundError') throw error;
  }
}

async function nextCaptureDirectory(day: FileSystemDirectoryHandle, baseName: string): Promise<{ directory: FileSystemDirectoryHandle; name: string }> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const name = attempt === 0 ? baseName : `${baseName}-${attempt + 1}`;
    try {
      await day.getDirectoryHandle(name);
    } catch (error) {
      if(!(error instanceof DOMException && error.name==='NotFoundError'))throw error;
      return {directory:await day.getDirectoryHandle(name,{create:true}),name};
    }
  }
  throw new Error('无法创建新的资料文件夹，请稍后重试。');
}

function captureName(snapshot: ProductSnapshot): string {
  const asin = sanitizeFilename(snapshot.offer_id, 'unknown').slice(0, 20);
  const title = sanitizeFilename(snapshot.title_en || snapshot.title_cn, 'product')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 55) || 'product';
  const time = snapshot.captured_at.slice(11, 19).replace(/:/g, '') || 'capture';
  return `${asin}__${title}__${time}`;
}

function sourceText(snapshot: ProductSnapshot, assets: AssetRecord[]): string {
  const about = (snapshot.about_this_item ?? []).map((item) => `- ${item}`).join('\n');
  const market = snapshot.market_info;
  const counts = assets.reduce<Record<string, number>>((result, asset) => {
    result[asset.type] = (result[asset.type] ?? 0) + 1;
    return result;
  }, {});
  return [
    `Title: ${snapshot.title_en || 'Not identified'}`,
    `ASIN: ${snapshot.offer_id}`,
    `Source URL: ${snapshot.source_url}`,
    ...(market?.current_price ? [`Current price: ${market.current_price}`] : []),
    ...(market?.reference_price ? [`Reference price: ${market.reference_price}`] : []),
    ...(market?.rating !== undefined ? [`Rating: ${market.rating.toFixed(1)}`] : []),
    ...(market?.review_count !== undefined ? [`Review count: ${market.review_count}`] : []),
    ...(market?.bought_past_month_display ? [`Buying heat: ${market.bought_past_month_display}`] : []),
    ...(about ? ['', 'About this item:', about] : []),
    '',
    `Assets: ${Object.entries(counts).map(([type, count]) => `${type}: ${count}`).join(', ')}`,
    `Captured at: ${snapshot.captured_at}`,
  ].join('\n');
}

export async function saveSnapshotToLibrary(
  snapshot: ProductSnapshot,
  selectedIds: Set<string>,
  onProgress: (progress: LibraryProgress) => void,
  options: LibrarySaveOptions = {},
): Promise<LibrarySaveResult> {
  if (snapshot.platform !== 'amazon_uk') throw new Error('资料库目前只用于 Amazon UK 商品。');
  const handle = await getLibraryFolder(false);
  if (!handle) throw new Error('资料文件夹未设置或授权已失效，请先点击“设置资料文件夹”。');

  const amazonRoot = await handle.getDirectoryHandle('amazon-uk', { create: true });
  const index = await readIndex(amazonRoot);
  const existing = index.products.find((entry) => entry.asin === snapshot.offer_id);
  if (existing && !options.replace) throw new LibraryDuplicateError(existing);
  const dayName = /^\d{4}-\d{2}-\d{2}/.exec(snapshot.captured_at)?.[0] ?? 'undated';
  const day = await amazonRoot.getDirectoryHandle(dayName, { create: true });
  const capture = await nextCaptureDirectory(day, captureName(snapshot));
  const allAssets = Object.values(snapshot.assets).flat().filter((asset) => selectedIds.has(asset.asset_id));
  const selectedSnapshot: ProductSnapshot = {
    ...snapshot,
    assets: Object.fromEntries(Object.entries(snapshot.assets).map(([type, assets]) => [type, assets.map((asset) => ({ ...asset, selected: selectedIds.has(asset.asset_id) }))])) as ProductSnapshot['assets'],
  };
  const manifest = {
    version: 1,
    storage_mode: 'direct-folder',
    status: 'in_progress' as 'in_progress' | 'complete' | 'failed',
    platform: snapshot.platform,
    offer_id: snapshot.offer_id,
    source_url: snapshot.source_url,
    captured_at: snapshot.captured_at,
    download_started_at: new Date().toISOString(),
    files: allAssets.map((asset) => ({ asset_id: asset.asset_id, filename: asset.filename, status: 'pending' as 'pending' | 'complete' | 'failed' })),
  };
  await writeText(capture.directory, 'source.json', JSON.stringify(selectedSnapshot, null, 2));
  await writeText(capture.directory, 'source.txt', sourceText(selectedSnapshot, allAssets));
  await writeText(capture.directory, 'manifest.json', JSON.stringify(manifest, null, 2));

  let completed = 0;
  onProgress({ completed, total: allAssets.length });
  for (const asset of allAssets) {
    const fileStatus = manifest.files.find((entry) => entry.asset_id === asset.asset_id);
    try {
      const response = await fetch(asset.resolved_url || asset.source_url, { credentials: 'include' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      await writeBytes(capture.directory, asset.filename, new Uint8Array(await response.arrayBuffer()));
      if (fileStatus) fileStatus.status = 'complete';
    } catch (error) {
      if (fileStatus) {
        fileStatus.status = 'failed';
        (fileStatus as { error?: string }).error = error instanceof Error ? error.message : String(error);
      }
    }
    completed += 1;
    await writeText(capture.directory, 'manifest.json', JSON.stringify(manifest, null, 2));
    onProgress({ completed, total: allAssets.length, current: asset.filename });
  }

  const failed = manifest.files.filter((entry) => entry.status === 'failed');
  manifest.status = failed.length > 0 ? 'failed' : 'complete';
  (manifest as { download_finished_at?: string }).download_finished_at = new Date().toISOString();
  await writeText(capture.directory, 'manifest.json', JSON.stringify(manifest, null, 2));
  if (failed.length > 0) throw new Error(`${failed.length} 个素材保存失败，资料文件夹已保留并标记为未完成。`);

  const relativePath = `amazon-uk/${dayName}/${capture.name}`;
  index.updated_at = new Date().toISOString();
  index.products = [{ asin: snapshot.offer_id, title: snapshot.title_en || snapshot.title_cn, captured_at: snapshot.captured_at, relative_path: relativePath, source_json: `${relativePath}/source.json`, status: 'complete' as const, asset_count: allAssets.length }, ...index.products.filter((entry) => entry.asin !== snapshot.offer_id && entry.relative_path !== relativePath)].slice(0, 1000);
  await writeText(amazonRoot, '_index.json', JSON.stringify(index, null, 2));
  const verified=(await readIndex(amazonRoot)).products.find(p=>p.asin===snapshot.offer_id);
  if(verified?.relative_path!==relativePath) throw new Error('索引核验失败，已保留旧目录');
  if(existing && options.replace && existing.relative_path!==relativePath){
    const parts=existing.relative_path.split('/');
    if(parts.length===3 && parts[0]==='amazon-uk' && /^\d{4}-\d{2}-\d{2}$/.test(parts[1]) && parts[2].startsWith(snapshot.offer_id+'__')){
      const old=await (await amazonRoot.getDirectoryHandle(parts[1])).getDirectoryHandle(parts[2]);
      const record=JSON.parse(await (await old.getFileHandle('source.json')).getFile().then(f=>f.text()));
      if(record.offer_id===snapshot.offer_id && record.platform==='amazon_uk') await removeRelativeEntry(amazonRoot,existing.relative_path);
    }
  }
  return { relativePath, assetCount: allAssets.length, replaced: Boolean(existing) };
}

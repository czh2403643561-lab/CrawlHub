import type { AmazonCaptureJob } from './shared/types';

const DB_NAME = 'store-snapper-capture-jobs-v1';
const STORE_NAME = 'jobs';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME, { keyPath: 'asin' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('无法打开采集任务数据库。'));
  });
}

export async function listCaptureJobs(): Promise<AmazonCaptureJob[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).getAll();
    request.onsuccess = () => resolve((request.result as AmazonCaptureJob[]).sort((a, b) => b.updated_at.localeCompare(a.updated_at)));
    request.onerror = () => reject(request.error ?? new Error('无法读取采集任务。'));
  });
}

export async function getCaptureJob(asin: string): Promise<AmazonCaptureJob | undefined> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(asin);
    request.onsuccess = () => resolve(request.result as AmazonCaptureJob | undefined);
    request.onerror = () => reject(request.error ?? new Error('无法读取采集任务。'));
  });
}

export async function saveCaptureJob(job: AmazonCaptureJob): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const request = db.transaction(STORE_NAME, 'readwrite').objectStore(STORE_NAME).put(job);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error ?? new Error('无法保存采集任务。'));
  });
}

export async function clearCaptureJobs(): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const request = db.transaction(STORE_NAME, 'readwrite').objectStore(STORE_NAME).clear();
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error ?? new Error('无法清空采集任务。'));
  });
}

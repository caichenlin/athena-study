// 生成中的暫時狀態（串流的半截內容、出題進度）。只存在記憶體，不寫進資料庫、不改資料結構。
import { useSyncExternalStore } from 'react';

const data = new Map();
const subs = new Map();

export function setLive(key, value) {
  if (value == null) data.delete(key); else data.set(key, value);
  subs.get(key)?.forEach((fn) => fn());
}
export const getLive = (key) => data.get(key);

function subscribe(key, fn) {
  if (!subs.has(key)) subs.set(key, new Set());
  subs.get(key).add(fn);
  return () => subs.get(key)?.delete(fn);
}

export function useLive(key) {
  return useSyncExternalStore((fn) => subscribe(key, fn), () => data.get(key));
}

// 以科目為單位建立 BM25 索引（快取在記憶體），提供檢索與「出處標記」轉換
import { db } from '../db.js';
import { BM25 } from './bm25.js';

const cache = new Map(); // subjectId -> {sig, index, names}

async function getIndex(subjectId) {
  const [chunks, mats] = await Promise.all([
    db.chunks.where('subjectId').equals(subjectId).toArray(),
    db.materials.where('subjectId').equals(subjectId).toArray(),
  ]);
  const sig = `${chunks.length}:${mats.map((m) => m.id + m.status).join(',')}`;
  const hit = cache.get(subjectId);
  if (hit && hit.sig === sig) return hit;
  const names = Object.fromEntries(mats.map((m) => [m.id, m.name]));
  const docs = chunks.filter((c) => c.text?.trim()).sort((a, b) => (a.materialId === b.materialId ? a.page - b.page : a.materialId < b.materialId ? -1 : 1));
  const entry = { sig, index: new BM25(docs), names, docs };
  cache.set(subjectId, entry);
  return entry;
}

const toPassage = (names) => (c, score = 0) => ({ id: c.id, materialId: c.materialId, materialName: names[c.materialId] || '講義', page: c.page, text: c.text, kind: c.kind, score });

/**
 * 檢索講義段落
 * @param {object} opts
 * @param {string[]} [opts.kinds]  預設只找講義（不含考古題）
 * @param {string[]} [opts.chunkIds]  限定在某些段落內（例如某幾章）
 */
export async function searchMaterials(subjectId, query, { k = 6, kinds = ['lecture'], chunkIds } = {}) {
  const { index, names } = await getIndex(subjectId);
  const allow = chunkIds ? new Set(chunkIds) : null;
  const hits = index.search(query, { k, filter: (d) => kinds.includes(d.kind || 'lecture') && (!allow || allow.has(d.id)) });
  return hits.map((h) => toPassage(names)(h.doc, h.score));
}

/** 取得指定段落（依原始順序），例如一整章 */
export async function getPassages(subjectId, chunkIds) {
  const { docs, names } = await getIndex(subjectId);
  const want = new Set(chunkIds);
  return docs.filter((d) => want.has(d.id)).map((d) => toPassage(names)(d));
}

/** 所有講義段落（依檔案、頁碼排序） */
export async function getAllLecturePassages(subjectId) {
  const { docs, names } = await getIndex(subjectId);
  return docs.filter((d) => (d.kind || 'lecture') === 'lecture').map((d) => toPassage(names)(d));
}

/**
 * 把段落編號成 [#1] [#2]… 給 LLM 讀，並回傳編號 → chunkId 對照表
 * 超過 maxChars 就截斷較後面的段落，避免 prompt 過長
 */
export function formatPassages(passages, { maxChars = 14000, perPassage = 1800 } = {}) {
  const map = {};
  let total = 0;
  const parts = [];
  passages.forEach((p, i) => {
    if (total > maxChars) return;
    const n = i + 1;
    const body = p.text.length > perPassage ? `${p.text.slice(0, perPassage)}…` : p.text;
    map[n] = p.id;
    const s = `[#${n}]《${p.materialName}》第 ${p.page} 頁\n${body}`;
    total += s.length;
    parts.push(s);
  });
  return { text: parts.join('\n\n---\n\n'), map };
}

export const CITE_RULE = '引用講義時，在句子後面用 [#編號] 標註出處（例如：樣本平均數是母體平均數的不偏估計量 [#3]）。只能引用上面提供的編號，不要編造。';

/** 把 LLM 輸出中的 [#3]、[#1, #4]、【#2】 轉成內部格式 [[c:chunkId]]；不存在的編號直接移除 */
export function resolveCitations(text, map) {
  if (typeof text !== 'string') return text;
  return text.replace(/[[【]\s*#\s*(\d+(?:\s*[,，、]\s*#?\s*\d+)*)\s*[\]】]/g, (_, nums) => nums
    .split(/[,，、]/)
    .map((x) => map[parseInt(x.replace(/[#\s]/g, ''), 10)])
    .filter(Boolean)
    .map((id) => `[[c:${id}]]`)
    .join(''));
}

/** 遞迴處理物件中的所有字串 */
export function resolveCitationsDeep(obj, map) {
  if (typeof obj === 'string') return resolveCitations(obj, map);
  if (Array.isArray(obj)) return obj.map((x) => resolveCitationsDeep(x, map));
  if (obj && typeof obj === 'object') return Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, resolveCitationsDeep(v, map)]));
  return obj;
}

/** 取出文字中引用到的所有 chunkId */
export function citedChunkIds(text) {
  return [...String(text || '').matchAll(/\[\[c:([^\]]+)\]\]/g)].map((m) => m[1]);
}

export function invalidateIndex(subjectId) { cache.delete(subjectId); }

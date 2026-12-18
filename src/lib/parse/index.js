// 上傳檔案 → 解析 → 依頁切段寫入 IndexedDB
import { db, uid } from '../db.js';

export const ACCEPT = '.pdf,.pptx,application/pdf,application/vnd.openxmlformats-officedocument.presentationml.presentation';

export function detectKind(file) {
  const n = file.name.toLowerCase();
  if (n.endsWith('.pdf') || file.type === 'application/pdf') return 'pdf';
  if (n.endsWith('.pptx')) return 'pptx';
  if (n.endsWith('.ppt')) return 'ppt-legacy';
  return null;
}

export async function parseFile(file, onProgress) {
  const type = detectKind(file);
  if (type === 'ppt-legacy') throw new Error('舊版 .ppt 不支援，請在 PowerPoint 另存為 .pptx');
  if (!type) throw new Error('只支援 PDF 與 PPTX');
  const buf = await file.arrayBuffer();
  if (type === 'pdf') {
    const { parsePdf } = await import('./pdf.js'); // pdf.js 很大，用到才載入
    return { type, pages: await parsePdf(buf, onProgress) };
  }
  const { parsePptx } = await import('./pptx.js');
  return { type, pages: await parsePptx(buf) };
}

/**
 * 新增一份講義 / 考古題：先寫入「解析中」狀態，解析完成再更新，介面會即時反映。
 * @param {'lecture'|'pastexam'} kind
 */
export async function addMaterial(subjectId, file, kind = 'lecture') {
  const id = uid('m_');
  await db.materials.put({ id, subjectId, kind, name: file.name, size: file.size, fileType: detectKind(file), status: 'parsing', progress: 0, pageCount: 0, createdAt: Date.now() });
  try {
    const { type, pages } = await parseFile(file, (i, n) => db.materials.update(id, { progress: i / n, pageCount: n }));
    const chunks = pages.map((p) => ({ id: `${id}_p${p.page}`, subjectId, materialId: id, page: p.page, text: p.text, kind }));
    const textPages = chunks.filter((c) => c.text.replace(/\s/g, '').length > 0).length;
    await db.transaction('rw', db.materials, db.chunks, async () => {
      await db.chunks.bulkPut(chunks);
      await db.materials.update(id, {
        status: 'ready', fileType: type, pageCount: pages.length, textPages, progress: 1,
        chars: chunks.reduce((s, c) => s + c.text.length, 0),
        warning: textPages === 0 ? '沒有讀到文字，可能是掃描檔（圖片），目前不支援 OCR' : textPages < pages.length / 2 ? `只有 ${textPages} 頁有文字，部分頁面可能是圖片` : null,
      });
    });
  } catch (e) {
    await db.materials.update(id, { status: 'error', error: e.message || String(e) });
  }
  return id;
}

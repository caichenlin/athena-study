// IndexedDB（Dexie）。所有主鍵都是字串 id，方便匯出 / 匯入與內建示範資料。
import Dexie from 'dexie';

export const db = new Dexie('athena');

db.version(1).stores({
  subjects: 'id, createdAt',
  materials: 'id, subjectId, kind, createdAt',
  chunks: 'id, subjectId, materialId, [materialId+page]',
  chapters: 'id, subjectId, order',
  styles: 'subjectId',
  exams: 'id, subjectId, createdAt',
  attempts: 'id, examId, subjectId, submittedAt',
  wrongs: 'id, subjectId, chapterId, createdAt',
  chats: 'id, updatedAt',
  plans: 'id, subjectId, createdAt',
});

export const TABLES = ['subjects', 'materials', 'chunks', 'chapters', 'styles', 'exams', 'attempts', 'wrongs', 'chats', 'plans'];

export const uid = (prefix = '') => prefix + (globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now().toString(36));

/** 刪除科目與其下所有資料 */
export async function deleteSubjectCascade(subjectId) {
  await db.transaction('rw', db.tables, async () => {
    for (const t of ['materials', 'chunks', 'chapters', 'exams', 'attempts', 'wrongs', 'plans']) {
      await db.table(t).where('subjectId').equals(subjectId).delete();
    }
    await db.styles.delete(subjectId);
    await db.subjects.delete(subjectId);
  });
}

/** 刪除單一檔案與其切段 */
export async function deleteMaterialCascade(materialId) {
  await db.transaction('rw', db.materials, db.chunks, async () => {
    await db.chunks.where('materialId').equals(materialId).delete();
    await db.materials.delete(materialId);
  });
}

export async function exportAll() {
  const out = { app: 'athena', version: 1, exportedAt: new Date().toISOString(), tables: {} };
  for (const t of TABLES) out.tables[t] = await db.table(t).toArray();
  return out;
}

export async function importAll(data, { replace = true } = {}) {
  if (data?.app !== 'athena' || !data.tables) throw new Error('這不是 Athena 匯出的資料檔');
  await db.transaction('rw', db.tables, async () => {
    for (const t of TABLES) {
      if (replace) await db.table(t).clear();
      if (Array.isArray(data.tables[t])) await db.table(t).bulkPut(data.tables[t]);
    }
  });
}

export async function clearAll() {
  await db.transaction('rw', db.tables, async () => {
    for (const t of TABLES) await db.table(t).clear();
  });
}

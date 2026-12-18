// 示範模式：第一次開啟時把兩個示範科目（含預先產生的重點、考題、作答紀錄）寫入 IndexedDB
import { db, TABLES } from '../lib/db.js';
import { statsLecture, statsPastExam } from './stats.js';
import { dsLecture, dsPastExam } from './ds.js';

const FLAG = 'athena.demoSeeded.v1';

export const DEMO_SUBJECTS = [
  { id: 'demo-stats', name: '統計學', emblem: 'Σ', color: '#1F3BD6', desc: '示範科目・敘述統計、機率分配、抽樣與信賴區間', files: [['demo-stats-lec', 'lecture', statsLecture], ['demo-stats-exam', 'pastexam', statsPastExam]] },
  { id: 'demo-ds', name: '資料結構', emblem: 'λ', color: '#0F7B6C', desc: '示範科目・複雜度與線性結構、堆疊佇列、樹', files: [['demo-ds-lec', 'lecture', dsLecture], ['demo-ds-exam', 'pastexam', dsPastExam]] },
];

/** 講義原文 → 科目 / 檔案 / 切段 資料列 */
export function buildDemoBase(now = Date.now()) {
  const out = { subjects: [], materials: [], chunks: [] };
  DEMO_SUBJECTS.forEach((s, si) => {
    out.subjects.push({ id: s.id, name: s.name, emblem: s.emblem, color: s.color, desc: s.desc, demo: true, createdAt: now - (10 - si) * 1000 });
    s.files.forEach(([mid, kind, f], fi) => {
      const chunks = f.pages.map((text, i) => ({ id: `${mid}_p${i + 1}`, subjectId: s.id, materialId: mid, page: i + 1, text, kind }));
      out.chunks.push(...chunks);
      out.materials.push({ id: mid, subjectId: s.id, kind, name: f.name, fileType: f.fileType, status: 'ready', progress: 1, pageCount: f.pages.length, textPages: f.pages.length, chars: f.pages.join('').length, size: new Blob([f.pages.join('\n')]).size * 6, demo: true, createdAt: now - (10 - si) * 1000 + fi });
    });
  });
  return out;
}

async function loadGenerated() {
  // 由 scripts/generate-demo.mjs 預先產生；檔案不存在時就只載入講義
  const mods = import.meta.glob('./generated/demo-data.json');
  const loader = Object.values(mods)[0];
  if (!loader) return null;
  try { return (await loader()).default; } catch { return null; }
}

export async function seedDemo({ force = false } = {}) {
  let seeded = false;
  try { seeded = localStorage.getItem(FLAG) === '1'; } catch { /* ignore */ }
  if (seeded && !force) return false;
  const base = buildDemoBase();
  const gen = await loadGenerated();
  await db.transaction('rw', db.tables, async () => {
    if (force) {
      for (const s of DEMO_SUBJECTS) {
        for (const t of TABLES) {
          if (['subjects', 'chats'].includes(t)) continue;
          if (t === 'styles') { await db.styles.delete(s.id); continue; }
          await db.table(t).where('subjectId').equals(s.id).delete();
        }
        await db.subjects.delete(s.id);
      }
    }
    for (const [t, rows] of Object.entries(base)) await db.table(t).bulkPut(rows);
    if (gen?.tables) {
      for (const [t, rows] of Object.entries(gen.tables)) {
        if (TABLES.includes(t) && Array.isArray(rows)) await db.table(t).bulkPut(rows);
      }
    }
  });
  try { localStorage.setItem(FLAG, '1'); } catch { /* ignore */ }
  return true;
}

export const DEMO_FLAG = FLAG;

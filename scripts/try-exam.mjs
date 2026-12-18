// 在 Node 測試出題流程（fake-indexeddb + 示範講義 + 真實 Gemini）
import 'fake-indexeddb/auto';
import { db } from '../src/lib/db.js';
import { buildDemoBase } from '../src/demo/seed.js';
import { createExam } from '../src/lib/features/exam.js';
import { loadEnv } from './env.mjs';

const config = { provider: 'gemini', key: loadEnv().GEMINI_API_KEY };
const base = buildDemoBase();
for (const [t, rows] of Object.entries(base)) await db.table(t).bulkPut(rows);
// 依講義「第X章」標題手動切章（省一次 API）
const subjectId = process.argv[2] || 'demo-stats';
const lec = base.chunks.filter((c) => c.subjectId === subjectId && c.kind === 'lecture');
const chapters = [];
for (const c of lec) {
  if (/^(第.章|Chapter \d)/.test(c.text)) chapters.push({ id: `ch${chapters.length + 1}`, subjectId, order: chapters.length + 1, title: c.text.split('\n')[0].replace(/^(第.章|Chapter \d)\s*/, ''), chunkIds: [], status: 'ready' });
  chapters.at(-1).chunkIds.push(c.id);
}
await db.chapters.bulkPut(chapters);
const t0 = Date.now();
const exam = await createExam({ subjectId, types: { choice: 3, tf: 2, fill: 2, calc: 1, essay: 1 }, difficulty: 'mixed', timeLimit: 30 }, { config, onStep: (s) => s && console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${s}`) });
console.log('\nSTATS', exam.reviewLog.stats);
for (const r of exam.reviewLog.rounds) {
  console.log(`\n--- round ${r.round} (${r.model}) ---`);
  for (const it of r.items) console.log(`#${it.slot} ${it.type} ${it.verdict.toUpperCase()} ${it.verdict === 'fail' ? '→ ' + it.issues.slice(0, 120) : ''}\n   ${it.stem.slice(0, 70)}`);
}
console.log('\nDROPPED', exam.reviewLog.dropped);
const q = exam.questions;
console.log('\nPOINTS', q.map((x) => `${x.type}:${x.points}`).join(' '), '= ', q.reduce((s, x) => s + x.points, 0));
console.log('SOURCES per q', q.map((x) => x.sources.length).join(','));
console.log('\nSAMPLE choice:', JSON.stringify(q.find((x) => x.type === 'choice'), null, 1).slice(0, 900));
console.log('\nSAMPLE fill:', JSON.stringify(q.find((x) => x.type === 'fill'), ['stem', 'answer', 'accept'], 1));
console.log('\nSAMPLE calc rubric:', JSON.stringify(q.find((x) => x.type === 'calc')?.rubric));

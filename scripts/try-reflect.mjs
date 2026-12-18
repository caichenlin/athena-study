// 故意餵壞題目，確認 Reflection 抓得到
import 'fake-indexeddb/auto';
import { reflect } from '../src/lib/features/exam.js';
import { formatPassages } from '../src/lib/rag/retrieve.js';
import { statsLecture } from '../src/demo/stats.js';
import { loadEnv } from './env.mjs';
const config = { provider: 'gemini', key: loadEnv().GEMINI_API_KEY };
const passages = statsLecture.pages.slice(7, 13).map((t, i) => ({ id: `p${i + 8}`, materialName: statsLecture.name, page: i + 8, text: t }));
const { text } = formatPassages(passages);
const base = { difficulty: 'medium' };
const qs = [
  { ...base, slot: 1, type: 'choice', stem: 'X ~ B(20, 0.3)，Var(X) 為何？', options: ['6', '4.2', '2.05', '14'], answer: 'A' }, // 錯：應為 B 4.2
  { ...base, slot: 2, type: 'choice', stem: '依貝氏定理，若 P(A)=0.01、P(B|A)=0.9、P(B|Aᶜ)=0.05，P(A|B) 約為？', options: ['0.154', '0.9', '0.01', '0.5'], answer: 'A' }, // 超出範圍
  { ...base, slot: 3, type: 'tf', stem: '常態分配的平均數比較大。', answer: false }, // 題意模糊
  { ...base, slot: 4, type: 'choice', stem: '若 Z ~ N(0,1)，P(Z < 1.96) 約為？', options: ['0.95', '0.975', '0.995', '0.9332'], answer: 'B' }, // 正確
  { ...base, slot: 5, type: 'fill', stem: '若 Z ~ N(0,1)，則 P(Z < 1.96) ≈ ____。', answer: '0.975', accept: [] }, // 與第 4 題重複
];
const r = await reflect({ questions: qs, passageText: text, config });
for (const x of r.reviews) console.log(`#${x.slot} ${x.verdict.toUpperCase().padEnd(4)} inScope=${x.inScope} correct=${x.answerCorrect} clear=${x.clear} unique=${x.unique} | ${x.issues.slice(0, 90)}`);

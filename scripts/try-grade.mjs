import 'fake-indexeddb/auto';
import { gradeSubjective } from '../src/lib/features/grade.js';
import { loadEnv } from './env.mjs';
const config = { provider: 'gemini', key: loadEnv().GEMINI_API_KEY };
const q = { type: 'calc', points: 20, stem: '飲料容量 X ~ N(500, 8²) 毫升。(a) 隨機抽一杯，容量少於 488 的機率？(b) 抽 16 杯，平均容量少於 496 的機率？',
  answer: '(a) Z = (488−500)/8 = −1.5，P = 0.0668。(b) SE = 8/√16 = 2，Z = (496−500)/2 = −2，P = 0.0228。',
  rubric: [{ point: '(a) 正確標準化 Z = −1.5', score: 3 }, { point: '(a) 機率 0.0668', score: 2 }, { point: '(b) 標準誤 SE = 2', score: 3 }, { point: '(b) 機率 0.0228', score: 2 }] };
const cases = {
  '全對': '(a) Z=(488-500)/8=-1.5，P(Z<-1.5)=0.0668\n(b) SE=8/4=2，Z=(496-500)/2=-2，P=0.0228',
  '(b) 用錯標準差': '(a) Z=(488-500)/8=-1.5，機率 0.0668\n(b) Z=(496-500)/8=-0.5，P(Z<-0.5)=0.3085',
  '算錯數字': '(a) Z=(488-500)/8=-1.25，P=0.1056\n(b) SE=2，Z=-2，P=0.0228',
  '空白': '',
};
for (const [name, ans] of Object.entries(cases)) {
  const r = await gradeSubjective(q, ans, { config });
  console.log(`\n【${name}】${r.earned}/${r.max}（${Math.round(r.ratio * 100)}%）工具呼叫：${r.trace.map((t) => t.name + (t.name === 'calculate' ? `(${t.args.expression}=${t.result.value})` : '')).join(' → ') || '無'}`);
  console.log('  ' + r.rubricScores.map((x) => `${x.score}/${x.max}`).join(' ') + '｜' + r.feedback.slice(0, 110));
}

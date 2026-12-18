// 錯題本：AI 回頭講解（引用講義原文）、再練一題類似的
import { db } from '../db.js';
import { chatJSON } from '../llm/provider.js';
import { searchMaterials, getPassages, formatPassages, resolveCitationsDeep, CITE_RULE } from '../rag/retrieve.js';
import { createExam, answerText } from './exam.js';
import { QTYPES } from '../qtypes.js';

const strip = (t) => String(t || '').replace(/\[\[c:[^\]]+\]\]/g, '');

export async function explainWrong(wrongId, { config, signal, onPartial } = {}) {
  const w = await db.wrongs.get(wrongId);
  const q = w.question;
  // 題目當初引用的頁 + 用題幹檢索到的頁
  const cited = q.sources?.length ? await getPassages(w.subjectId, q.sources) : [];
  const hits = await searchMaterials(w.subjectId, `${strip(q.stem)} ${q.options?.join(' ') || ''}`, { k: 4 });
  const seen = new Set();
  const passages = [...cited, ...hits].filter((p) => !seen.has(p.id) && seen.add(p.id)).slice(0, 6);
  const { text, map } = formatPassages(passages, { maxChars: 9000 });
  const { data } = await chatJSON({
    config, signal, onPartial,
    messages: [
      { role: 'system', content: '你是耐心的大學助教，幫學生搞懂答錯的題目。使用繁體中文，語氣像學長姐在旁邊講解，具體、不說教。' },
      { role: 'user', content: `題目（${QTYPES[q.type].label}）：${strip(q.stem)}
${q.options ? q.options.map((o, i) => `(${'ABCD'[i]}) ${o}`).join('\n') : ''}
正確答案：${answerText(q)}
學生的答案：${answerText(q, w.userAnswer)}
${w.result?.feedback ? `批改回饋：${w.result.feedback}` : ''}

講義段落：
${text}

請回頭講解這題。${CITE_RULE}
"quote" 必須是從講義段落「逐字複製」的一句原文（30–80 字），不要改寫。

輸出 JSON：
{
  "diagnosis": "學生可能錯在哪個觀念（1–2 句，具體指出迷思）",
  "concept": "這題考的觀念，用講義的說法重新講一次（80–150 字，附 [#編號]）",
  "quote": "講義原文逐字引用",
  "quoteRef": "[#編號]",
  "steps": ["正確的解題步驟或思路，3–5 步"],
  "remember": "一句話記憶口訣或提醒"
}` },
    ],
    validate: (d) => (!d?.concept || !Array.isArray(d.steps) ? '缺少 concept 或 steps' : null),
  });
  const exp = resolveCitationsDeep({ ...data, steps: data.steps.map(String) }, map);
  // 檢查引用的原文是否真的出現在講義中（避免模型編造）
  // 兩邊用同樣方式正規化（去空白與標點）再比對；在所有提供的段落中找，找到就把出處修正為實際出現的那一頁
  const normalize = (t) => String(t || '').normalize('NFKC').replace(/[\s「」『』"'“”‘’，。、；：！？,.;:!?（）()]/g, '');
  const needle = normalize(exp.quote);
  const src = needle.length >= 8 ? passages.find((p) => normalize(p.text).includes(needle)) : null;
  exp.quoteVerified = Boolean(src);
  if (src) exp.quoteRef = `[[c:${src.id}]]`;
  exp.generatedAt = Date.now();
  await db.wrongs.update(wrongId, { explanation: exp });
  return exp;
}

/** 再練一題類似的：用同一套出題 + 審題流程出 1 題，建立成練習卷 */
export async function practiceSimilar(wrongId, { config, onStep, signal } = {}) {
  const w = await db.wrongs.get(wrongId);
  const q = w.question;
  const exam = await createExam({
    subjectId: w.subjectId,
    chapterIds: w.chapterId ? [w.chapterId] : [],
    types: { [q.type]: 1 },
    difficulty: q.difficulty || 'medium',
    timeLimit: q.type === 'calc' || q.type === 'essay' ? 10 : 3,
    title: `類似題練習：${strip(q.stem).slice(0, 18)}…`,
    kind: 'practice',
    focus: strip(q.stem),
    extra: `出一題和這題「考同一個觀念」的${QTYPES[q.type].label}，但要換情境或數字，不能和原題一樣：「${strip(q.stem).slice(0, 200)}」`,
  }, { config, onStep, signal });
  await db.wrongs.update(wrongId, { practiceExamIds: [...(w.practiceExamIds || []), exam.id] });
  return exam;
}

// 功能 D：考古題風格分析 → 科目的「出題風格檔」，出題時參考
import { db } from '../db.js';
import { chatJSON } from '../llm/provider.js';
import { QTYPES, QTYPE_KEYS } from '../qtypes.js';

/** 沒有考古題時使用的預設風格：台灣大學期中 / 期末考常見樣貌 */
export const DEFAULT_STYLE = {
  source: 'default',
  summary: '台灣大學期中／期末考的常見樣貌：選擇與是非題測觀念，計算題要求寫出過程，申論題考概念比較與實例應用。',
  typeDistribution: [
    { type: 'choice', ratio: 0.35, note: '單選四選一，常考定義辨析與「下列何者錯誤」' },
    { type: 'tf', ratio: 0.1, note: '常要求「錯誤的請說明原因」' },
    { type: 'fill', ratio: 0.1, note: '公式中的關鍵值或專有名詞' },
    { type: 'calc', ratio: 0.3, note: '數字設計成好算，分小題（a）（b）（c）逐步引導' },
    { type: 'essay', ratio: 0.15, note: '比較兩個概念、舉生活例子說明' },
  ],
  difficulty: 'medium',
  difficultyNote: '以講義觀念為主，約兩成題目需要結合兩個以上的觀念。',
  tone: '正式書面語，題幹簡潔；計算題給出情境（例如：某飲料店、某班成績），常附「請寫出計算過程」。',
  focusAreas: ['定義與觀念辨析', '公式的使用條件', '常見迷思（例如解讀錯誤）', '概念間的比較'],
  frequentTopics: [],
  formatNotes: ['選擇題用 (A)(B)(C)(D) 標示', '計算題配分較高，部分給分', '是非題錯誤時需說明原因'],
  advice: '每章至少一題觀念題；計算題要能從講義公式直接解出，不要超出講義範圍。',
};

const SYSTEM = '你是熟悉台灣大學考試文化的出題分析師，使用繁體中文。只根據提供的考古題內容分析，不要臆測。';

export async function analyzeStyle(subjectId, { config, signal } = {}) {
  const mats = await db.materials.where('subjectId').equals(subjectId).filter((m) => m.kind === 'pastexam' && m.status === 'ready').toArray();
  if (!mats.length) throw new Error('這個科目還沒有上傳考古題');
  const chunks = (await db.chunks.where('subjectId').equals(subjectId).filter((c) => c.kind === 'pastexam').toArray())
    .sort((a, b) => (a.materialId === b.materialId ? a.page - b.page : a.materialId < b.materialId ? -1 : 1));
  const names = Object.fromEntries(mats.map((m) => [m.id, m.name]));
  let text = '';
  for (const c of chunks) {
    const s = `《${names[c.materialId]}》第 ${c.page} 頁\n${c.text}\n\n`;
    if (text.length + s.length > 24000) break;
    text += s;
  }

  const { data } = await chatJSON({
    config, signal,
    messages: [
      { role: 'system', content: SYSTEM },
      { role: 'user', content: `以下是某科目的考古題（共 ${mats.length} 份）。請分析出題風格，之後要用來模仿出題。

題型代碼只能用：choice（選擇）、tf（是非）、fill（填空）、calc（計算）、essay（申論）。考古題的「簡答題」請依性質歸為 fill 或 essay；「實作／畫圖／寫過程」歸為 calc。
ratio 依「配分」估算（沒有配分就依題數），總和為 1。

輸出 JSON：
{
  "summary": "一段話總結這位老師的出題風格（60 字內）",
  "typeDistribution": [{"type":"choice","ratio":0.25,"count":5,"note":"這類題目的特色"}],
  "difficulty": "easy | medium | hard",
  "difficultyNote": "難度觀察（例如：計算題需要兩步以上推導）",
  "tone": "出題語氣與題幹寫法（例如：常用情境題、會附『請寫出過程』）",
  "focusAreas": ["常考的能力或方向，3–6 項"],
  "frequentTopics": [{"topic":"常考主題","evidence":"在哪一題看到（例如：一-3、三-1）"}],
  "formatNotes": ["格式慣例，例如選項標示方式、是否要說明原因"],
  "advice": "給出題者的建議：要怎麼出才像這位老師（80 字內）"
}

考古題：
${text}` },
    ],
    validate: (d) => (!Array.isArray(d?.typeDistribution) || !d.typeDistribution.length ? '缺少 typeDistribution' : null),
  });

  // 整理題型分布：只保留合法代碼、合併重複、正規化比例
  const dist = {};
  for (const t of data.typeDistribution) {
    if (!QTYPE_KEYS.includes(t.type)) continue;
    dist[t.type] ??= { type: t.type, ratio: 0, count: 0, note: '' };
    dist[t.type].ratio += Math.max(0, Number(t.ratio) || 0);
    dist[t.type].count += Number(t.count) || 0;
    dist[t.type].note = dist[t.type].note || String(t.note || '');
  }
  const total = Object.values(dist).reduce((s, t) => s + t.ratio, 0) || 1;
  const typeDistribution = Object.values(dist).map((t) => ({ ...t, ratio: Math.round((t.ratio / total) * 100) / 100 })).sort((a, b) => b.ratio - a.ratio);

  const style = {
    subjectId,
    source: 'pastexam',
    summary: String(data.summary || ''),
    typeDistribution,
    difficulty: ['easy', 'medium', 'hard'].includes(data.difficulty) ? data.difficulty : 'medium',
    difficultyNote: String(data.difficultyNote || ''),
    tone: String(data.tone || ''),
    focusAreas: (data.focusAreas || []).map(String).slice(0, 8),
    frequentTopics: (data.frequentTopics || []).map((t) => ({ topic: String(t.topic || t), evidence: String(t.evidence || '') })).slice(0, 10),
    formatNotes: (data.formatNotes || []).map(String).slice(0, 8),
    advice: String(data.advice || ''),
    materialIds: mats.map((m) => m.id),
    analyzedAt: Date.now(),
  };
  await db.styles.put(style);
  return style;
}

/** 取得科目的出題風格（沒有就用預設） */
export async function getStyle(subjectId) {
  return (await db.styles.get(subjectId)) || { ...DEFAULT_STYLE, subjectId };
}

/** 轉成給出題 prompt 用的文字 */
export function styleToPrompt(style) {
  const lines = [
    `出題風格（${style.source === 'pastexam' ? '依本科考古題分析' : '台灣大學期中期末考預設風格'}）：`,
    style.summary && `- 總結：${style.summary}`,
    style.tone && `- 語氣與題幹：${style.tone}`,
    style.difficultyNote && `- 難度觀察：${style.difficultyNote}`,
    style.typeDistribution?.length && `- 各題型特色：${style.typeDistribution.map((t) => `${QTYPES[t.type]?.short}：${t.note}`).filter((x) => !x.endsWith('：')).join('；')}`,
    style.focusAreas?.length && `- 常考方向：${style.focusAreas.join('、')}`,
    style.frequentTopics?.length && `- 常考主題：${style.frequentTopics.map((t) => t.topic).join('、')}`,
    style.formatNotes?.length && `- 格式慣例：${style.formatNotes.join('；')}`,
    style.advice && `- 建議：${style.advice}`,
  ];
  return lines.filter(Boolean).join('\n');
}

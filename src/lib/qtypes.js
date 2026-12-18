// 題型定義（全站共用）
export const QTYPES = {
  choice: { label: '選擇題', short: '選擇', auto: true },
  tf: { label: '是非題', short: '是非', auto: true },
  fill: { label: '填空題', short: '填空', auto: true },
  calc: { label: '計算題', short: '計算', auto: false },
  essay: { label: '申論題', short: '申論', auto: false },
};
export const QTYPE_KEYS = Object.keys(QTYPES);
export const DIFFICULTIES = { easy: '基礎', medium: '中等', hard: '困難' };

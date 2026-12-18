import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db.js';
import { analyzeStyle, DEFAULT_STYLE } from '../lib/features/style.js';
import { QTYPES, DIFFICULTIES } from '../lib/qtypes.js';
import { AiButton, ErrorNote, Skeleton } from './ui.jsx';

const TYPE_COLORS = { choice: '#1F3BD6', tf: '#6B85F0', fill: '#B8913A', calc: '#0D1B66', essay: '#8C7A55' };

function DistBar({ dist }) {
  return (
    <>
      <div className="dist-bar" role="img" aria-label={dist.map((t) => `${QTYPES[t.type].short} ${Math.round(t.ratio * 100)}%`).join('、')}>
        {dist.map((t) => <span key={t.type} style={{ flex: t.ratio, background: TYPE_COLORS[t.type] }} title={`${QTYPES[t.type].label} ${Math.round(t.ratio * 100)}%`} />)}
      </div>
      <div className="stack" style={{ gap: 8, marginTop: 14 }}>
        {dist.map((t) => (
          <div key={t.type} className="dist-row">
            <span className="swatch-sm" style={{ background: TYPE_COLORS[t.type] }} />
            <strong style={{ width: 56 }}>{QTYPES[t.type].short}</strong>
            <span className="mono" style={{ width: 44 }}>{Math.round(t.ratio * 100)}%</span>
            <span className="small muted" style={{ flex: 1 }}>{t.count ? `${t.count} 題・` : ''}{t.note}</span>
          </div>
        ))}
      </div>
    </>
  );
}

export default function StyleTab({ subject }) {
  const saved = useLiveQuery(() => db.styles.get(subject.id), [subject.id]);
  const examCount = useLiveQuery(() => db.materials.where('subjectId').equals(subject.id).filter((m) => m.kind === 'pastexam' && m.status === 'ready').count(), [subject.id]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const run = async () => {
    setBusy(true); setErr(null);
    try { await analyzeStyle(subject.id); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  if (saved === undefined && examCount === undefined) return (
    <div className="card" aria-busy="true" aria-label="載入中" style={{ display: 'grid', gap: 12 }}>
      <Skeleton w={140} h={20} /><Skeleton h={14} /><Skeleton w="60%" h={14} /><Skeleton h={180} r={10} />
    </div>
  );
  const style = saved || DEFAULT_STYLE;
  const isDefault = !saved;
  const stale = saved && examCount != null && saved.materialIds?.length !== examCount;

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className={`notice ${isDefault ? 'warn' : ''}`}>
        {isDefault
          ? (examCount ? `已上傳 ${examCount} 份考古題，按下「分析考古題」讓 AI 學會這位老師的出題方式。目前出題使用預設的台灣大學期中期末考風格。` : '這個科目沒有考古題，出題會使用預設的「台灣大學期中期末考」風格。到「講義與考古題」上傳考古題後可以分析老師的出題方式。')
          : `依 ${saved.materialIds?.length || 0} 份考古題分析・${new Date(saved.analyzedAt).toLocaleString('zh-TW')}。之後的模擬考會參考這份風格檔出題。`}
        {stale && ' 考古題有變動，建議重新分析。'}
      </div>
      {examCount > 0 && (
        <div><AiButton onClick={run} loading={busy}>{busy ? 'AI 分析中…' : isDefault ? '分析考古題' : '重新分析'}</AiButton></div>
      )}
      <ErrorNote error={err} />

      <div className="card style-hero">
        <div className="eyebrow">{isDefault ? 'Default style' : 'Exam style profile'}</div>
        <h2 style={{ margin: '4px 0 8px' }}>{isDefault ? '台灣大學期中期末考（預設）' : `${subject.name}・出題風格檔`}</h2>
        <p className="lead" style={{ margin: 0 }}>{style.summary}</p>
      </div>

      <div className="grid cols-2" style={{ alignItems: 'start' }}>
        <section className="card">
          <h3>題型分布</h3>
          <DistBar dist={style.typeDistribution} />
        </section>
        <section className="card stack">
          <div>
            <h3>難度</h3>
            <div className="row"><span className={`badge ${style.difficulty === 'hard' ? 'bad' : style.difficulty === 'easy' ? 'ok' : 'warn'}`}>{DIFFICULTIES[style.difficulty]}</span></div>
            <p className="small" style={{ marginTop: 6 }}>{style.difficultyNote}</p>
          </div>
          <div><h3>出題語氣</h3><p className="small">{style.tone}</p></div>
        </section>
      </div>

      <div className="grid cols-3" style={{ alignItems: 'start' }}>
        <section className="card"><h3>常考方向</h3><ul className="plain">{style.focusAreas.map((x, i) => <li key={i}>{x}</li>)}</ul></section>
        <section className="card"><h3>常考主題</h3>{style.frequentTopics.length ? <ul className="plain">{style.frequentTopics.map((t, i) => <li key={i}>{t.topic}{t.evidence && <span className="small muted">（{t.evidence}）</span>}</li>)}</ul> : <p className="small muted">需要考古題才能分析</p>}</section>
        <section className="card"><h3>格式慣例</h3><ul className="plain">{style.formatNotes.map((x, i) => <li key={i}>{x}</li>)}</ul></section>
      </div>
      {style.advice && <div className="card tips-card"><h3>⚑ 出題建議</h3><p style={{ margin: 0 }}>{style.advice}</p></div>}
    </div>
  );
}

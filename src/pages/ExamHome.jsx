import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db.js';
import { createExam, distributeByStyle } from '../lib/features/exam.js';
import { getStyle } from '../lib/features/style.js';
import { QTYPES, QTYPE_KEYS, DIFFICULTIES } from '../lib/qtypes.js';
import { PageHead, AiButton, ErrorNote, Empty, GenProgress, KeyHint, PageSkeleton } from '../components/ui.jsx';

function Stepper({ value, onChange, min = 0, max = 20 }) {
  return (
    <div className="stepper">
      <button type="button" onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label="減少">−</button>
      <span className="mono">{value}</span>
      <button type="button" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label="增加">+</button>
    </div>
  );
}

function ExamForm({ subjects }) {
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const [subjectId, setSubjectId] = useState(sp.get('subject') || subjects[0]?.id);
  const chapters = useLiveQuery(() => (subjectId ? db.chapters.where('subjectId').equals(subjectId).sortBy('order') : []), [subjectId]) || [];
  const [chapterIds, setChapterIds] = useState([]);
  const [types, setTypes] = useState({ choice: 4, tf: 2, fill: 2, calc: 1, essay: 1 });
  const [difficulty, setDifficulty] = useState('mixed');
  const [timeLimit, setTimeLimit] = useState(30);
  const [step, setStep] = useState(null);
  const [err, setErr] = useState(null);
  const [styleSource, setStyleSource] = useState(null);
  const total = Object.values(types).reduce((a, b) => a + b, 0);

  // 換科目：預設全選章節、依出題風格分配題型
  useEffect(() => { setChapterIds([]); }, [subjectId]);
  useEffect(() => {
    if (!subjectId) return;
    getStyle(subjectId).then((st) => {
      setStyleSource(st.source);
      const d = distributeByStyle(st, 10);
      if (Object.keys(d).length) setTypes({ choice: 0, tf: 0, fill: 0, calc: 0, essay: 0, ...d });
    });
  }, [subjectId]);
  const selected = chapterIds.length ? chapterIds : chapters.map((c) => c.id);
  const toggleCh = (id) => setChapterIds((cur) => {
    const base = cur.length ? cur : chapters.map((c) => c.id);
    const next = base.includes(id) ? base.filter((x) => x !== id) : [...base, id];
    return next.length ? next : base;
  });
  const reStyle = async () => { const st = await getStyle(subjectId); setTypes({ choice: 0, tf: 0, fill: 0, calc: 0, essay: 0, ...distributeByStyle(st, total || 10) }); };

  const submit = async () => {
    setErr(null);
    try {
      const exam = await createExam({ subjectId, chapterIds: selected, types, difficulty, timeLimit }, { onStep: (text, info) => setStep(text ? { text, ...info } : null) });
      nav(`/app/exam/${exam.id}`);
    } catch (e) { setErr(e); setStep(null); }
  };

  return (
    <div className="card exam-form">
      <div className="form-grid">
        <div className="field">
          <label htmlFor="subj">科目</label>
          <select id="subj" className="select" value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
            {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="time">考試時間</label>
          <select id="time" className="select" value={timeLimit} onChange={(e) => setTimeLimit(+e.target.value)}>
            {[10, 15, 20, 30, 45, 60, 90, 120].map((m) => <option key={m} value={m}>{m} 分鐘</option>)}
          </select>
        </div>
      </div>

      <div className="field">
        <span className="label">範圍（章節）</span>
        {chapters.length ? (
          <div className="chips">
            {chapters.map((c) => <button type="button" key={c.id} className={`chip ${selected.includes(c.id) ? 'on' : ''}`} onClick={() => toggleCh(c.id)}>{String(c.order).padStart(2, '0')} {c.title}</button>)}
          </div>
        ) : (
          <div className="notice warn">這個科目還沒分章，會以全部講義為範圍。想依章節出題，請先到科目的 <Link to={`/app/subjects/${subjectId}?tab=learn`}>快速學習</Link> 整理重點。</div>
        )}
      </div>

      <div className="field">
        <div className="row between"><span className="label">題型與題數（共 {total} 題）</span><button type="button" className="btn sm ghost" onClick={reStyle}>依{styleSource === 'pastexam' ? '考古題' : '預設'}風格分配</button></div>
        <div className="type-grid">
          {QTYPE_KEYS.map((t) => (
            <div key={t} className={`type-cell ${types[t] ? 'on' : ''}`}>
              <div><strong>{QTYPES[t].label}</strong><div className="hint">{QTYPES[t].auto ? '自動批改' : 'AI 依評分標準批改'}</div></div>
              <Stepper value={types[t]} onChange={(v) => setTypes((x) => ({ ...x, [t]: v }))} max={15} />
            </div>
          ))}
        </div>
        {total > 30 && <div className="hint" style={{ color: 'var(--bad)' }}>一次最多 30 題</div>}
      </div>

      <div className="field">
        <span className="label">難度</span>
        <div className="chips">
          {[['mixed', '混合（依考試比例）'], ...Object.entries(DIFFICULTIES)].map(([k, v]) => <button type="button" key={k} className={`chip ${difficulty === k ? 'on' : ''}`} onClick={() => setDifficulty(k)}>{v}</button>)}
        </div>
      </div>

      <div className="row" style={{ marginTop: 6 }}>
        <AiButton onClick={submit} loading={!!step} disabled={!total || total > 30 || !subjectId}>{step ? '出題中…' : `產生考卷（${total} 題・${timeLimit} 分鐘）`}</AiButton>
        {step && <span className="small muted">不合格的題目會帶著審查意見重出，約需 20–60 秒</span>}
      </div>
      <GenProgress step={step} />
      <KeyHint />
      <ErrorNote error={err} onRetry={submit} />
    </div>
  );
}

export default function ExamHome() {
  const subjects = useLiveQuery(() => db.subjects.orderBy('createdAt').toArray(), []);
  const exams = useLiveQuery(() => db.exams.orderBy('createdAt').reverse().toArray(), []);
  const attempts = useLiveQuery(() => db.attempts.toArray(), []);
  const subjMap = useMemo(() => Object.fromEntries((subjects || []).map((s) => [s.id, s])), [subjects]);
  const byExam = useMemo(() => {
    const m = {};
    for (const a of attempts || []) (m[a.examId] ??= []).push(a);
    return m;
  }, [attempts]);

  if (!subjects) return <PageSkeleton />;
  return (
    <div className="page">
      <PageHead eyebrow="Mock exam" title="模擬考" desc="依講義與老師的出題風格出題，每一題都經過 AI 審題才會出現在考卷上。" />
      {subjects.length ? <ExamForm subjects={subjects} /> : <Empty statue={2} title="先建立科目並上傳講義" action={<Link className="btn primary" to="/app/subjects">建立科目</Link>}>模擬考會依你的講義出題，所以要先有科目與講義。</Empty>}

      <div className="section-title"><h2>考卷</h2><span className="muted small">{exams?.length || 0} 份</span></div>
      {exams && !exams.length && <Empty statue={2} compact title="還沒有考卷">在上面設定範圍與題型，產生第一份模擬考。</Empty>}
      <div className="stack" style={{ gap: 10 }}>
        {exams?.map((e) => {
          const as = (byExam[e.id] || []).sort((a, b) => b.startedAt - a.startedAt);
          const graded = as.filter((a) => a.status === 'graded');
          const best = graded.length ? Math.max(...graded.map((a) => a.score)) : null;
          const s = subjMap[e.subjectId];
          return (
            <Link key={e.id} to={`/app/exam/${e.id}`} className="card hover exam-row">
              <span className="exam-swatch" style={{ background: s?.color || 'var(--cobalt)' }}>{s?.emblem}</span>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div className="row" style={{ gap: 8 }}><strong>{e.title}</strong>{e.config.kind === 'practice' && <span className="badge gold">練習卷</span>}{e.config.planId && <span className="badge blue">下一輪</span>}</div>
                <div className="small muted">{new Date(e.createdAt).toLocaleString('zh-TW', { dateStyle: 'medium', timeStyle: 'short' })}・{e.questions.length} 題・{e.config.timeLimit} 分鐘・審題首輪通過 {e.reviewLog?.stats?.firstPass ?? '-'}/{e.reviewLog?.stats?.requested ?? '-'}</div>
              </div>
              {best != null ? <span className={`score-pill ${best >= 60 ? 'ok' : 'bad'}`}>{Math.round(best)}</span> : as.some((a) => a.status === 'in_progress') ? <span className="badge warn">作答中</span> : <span className="badge">未作答</span>}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

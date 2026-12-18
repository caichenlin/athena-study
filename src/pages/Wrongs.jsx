import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db.js';
import { explainWrong, practiceSimilar } from '../lib/features/wrongs.js';
import { QTYPES } from '../lib/qtypes.js';
import { PageHead, Empty, AiButton, ErrorNote } from '../components/ui.jsx';
import QuestionReview from '../components/QuestionReview.jsx';
import { RichText } from '../components/Sources.jsx';
import { startAttempt } from './ExamDetail.jsx';

const strip = (t) => String(t || '').replace(/\[\[c:[^\]]+\]\]/g, '');

function Explanation({ exp }) {
  return (
    <div className="ai-explain">
      <div className="eyebrow">AI 回頭講解</div>
      {exp.diagnosis && <p><b>你可能卡在：</b>{exp.diagnosis}</p>}
      <RichText text={exp.concept} />
      {exp.quote && (
        <blockquote className="quote">
          <RichText as="span" text={`「${exp.quote.replace(/^「|」$/g, '')}」 ${exp.quoteRef || ''}`} />
          <div className="small" style={{ marginTop: 4 }}>{exp.quoteVerified ? <span className="badge ok">✓ 已核對為講義原文</span> : <span className="badge warn">⚠ 未能在講義中逐字找到，請點出處對照</span>}</div>
        </blockquote>
      )}
      {exp.steps?.length > 0 && <><div className="label" style={{ marginTop: 10 }}>正確思路</div><ol className="steps">{exp.steps.map((s, i) => <li key={i}><RichText as="span" text={s} /></li>)}</ol></>}
      {exp.remember && <div className="notice" style={{ marginTop: 10 }}>💡 {exp.remember}</div>}
    </div>
  );
}

function WrongItem({ w, subject, open, onToggle }) {
  const nav = useNavigate();
  const [busy, setBusy] = useState(null);
  const [step, setStep] = useState(null);
  const [err, setErr] = useState(null);
  const q = w.question;
  const explain = async () => { setBusy('explain'); setErr(null); try { await explainWrong(w.id); } catch (e) { setErr(e.message); } finally { setBusy(null); } };
  const similar = async () => {
    setBusy('similar'); setErr(null);
    try { const exam = await practiceSimilar(w.id, { onStep: setStep }); nav(`/app/exam/${exam.id}/take?attempt=${await startAttempt(exam)}`); } catch (e) { setErr(e.message); setBusy(null); setStep(null); }
  };
  const mastered = w.status === 'mastered';
  return (
    <div className={`card wrong-card ${mastered ? 'mastered' : ''}`}>
      <button className="wrong-head" onClick={onToggle} aria-expanded={open}>
        <span className="wrong-dot" style={{ background: subject?.color }} />
        <span style={{ flex: 1, minWidth: 0 }}>
          <span className="row small muted" style={{ gap: 6 }}>
            <span>{subject?.name}</span>·<span>{w.chapterTitle}</span>·<span>{QTYPES[q.type].short}</span>·<span>{new Date(w.createdAt).toLocaleDateString('zh-TW')}</span>
            {mastered && <span className="badge ok">已掌握</span>}
            {w.explanation && <span className="badge blue">已講解</span>}
          </span>
          <span className="wrong-stem">{strip(q.stem)}</span>
        </span>
        <span className="mono small muted">{w.result?.earned ?? 0}/{w.result?.max}</span>
        <span className={`chev ${open ? 'open' : ''}`}>›</span>
      </button>
      {open && (
        <div style={{ marginTop: 12 }}>
          <QuestionReview q={q} answer={w.userAnswer} r={w.result}>
            {w.explanation && <Explanation exp={w.explanation} />}
            <div className="row" style={{ marginTop: 14 }}>
              <AiButton className="btn" onClick={explain} loading={busy === 'explain'} disabled={!!busy}>{w.explanation ? '重新講解' : 'AI 回頭講解'}</AiButton>
              <AiButton className="btn primary" onClick={similar} loading={busy === 'similar'} disabled={!!busy}>{step || '再練一題類似的'}</AiButton>
              <button className="btn ghost sm" onClick={() => db.wrongs.update(w.id, { status: mastered ? 'open' : 'mastered' })}>{mastered ? '改回待複習' : '標記已掌握'}</button>
              <span className="small muted">來自 <Link to={`/app/attempt/${w.attemptId}`}>{w.examTitle}</Link></span>
            </div>
            {w.practiceExamIds?.length > 0 && <div className="small muted" style={{ marginTop: 6 }}>已練過 {w.practiceExamIds.length} 題類似題</div>}
            <ErrorNote error={err} />
          </QuestionReview>
        </div>
      )}
    </div>
  );
}

export default function Wrongs() {
  const [sp, setSp] = useSearchParams();
  const subjectId = sp.get('subject') || '';
  const chapterId = sp.get('chapter') || '';
  const status = sp.get('status') || 'open';
  const [openId, setOpenId] = useState(null);
  const subjects = useLiveQuery(() => db.subjects.orderBy('createdAt').toArray(), []);
  const all = useLiveQuery(() => db.wrongs.orderBy('createdAt').reverse().toArray(), []);
  const subjMap = useMemo(() => Object.fromEntries((subjects || []).map((s) => [s.id, s])), [subjects]);
  const set = (k, v) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); if (k === 'subject') n.delete('chapter'); setSp(n, { replace: true }); };

  const inSubject = (all || []).filter((w) => !subjectId || w.subjectId === subjectId);
  const chapterOpts = useMemo(() => {
    const m = new Map();
    for (const w of inSubject) m.set(w.chapterId || '_', { id: w.chapterId || '_', title: w.chapterTitle, n: (m.get(w.chapterId || '_')?.n || 0) + (w.status !== 'mastered' ? 1 : 0) });
    return [...m.values()];
  }, [inSubject]);
  const list = inSubject.filter((w) => (!chapterId || (w.chapterId || '_') === chapterId) && (status === 'all' || (status === 'open' ? w.status !== 'mastered' : w.status === 'mastered')));
  const openCount = (all || []).filter((w) => w.status !== 'mastered').length;

  return (
    <div className="page">
      <PageHead eyebrow="Mistake notebook" title="錯題本" desc={`考試中得分率低於 60% 的題目會自動收進來。目前待複習 ${openCount} 題。`} />
      <div className="filters">
        <select className="select" value={subjectId} onChange={(e) => set('subject', e.target.value)} aria-label="科目">
          <option value="">全部科目</option>
          {subjects?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <select className="select" value={chapterId} onChange={(e) => set('chapter', e.target.value)} aria-label="章節">
          <option value="">全部章節</option>
          {chapterOpts.map((c) => <option key={c.id} value={c.id}>{c.title}（{c.n}）</option>)}
        </select>
        <div className="chips">
          {[['open', '待複習'], ['mastered', '已掌握'], ['all', '全部']].map(([k, l]) => <button key={k} className={`chip ${status === k ? 'on' : ''}`} onClick={() => set('status', k === 'open' ? '' : k)}>{l}</button>)}
        </div>
      </div>
      {all && !list.length && <Empty mark="✓" title={all.length ? '這個篩選條件下沒有錯題' : '錯題本是空的'}>{all.length ? '換個科目或章節看看。' : '考完模擬考後，答錯的題目會自動出現在這裡。'}</Empty>}
      <div className="stack" style={{ gap: 10 }}>
        {list.map((w) => <WrongItem key={w.id} w={w} subject={subjMap[w.subjectId]} open={openId === w.id} onToggle={() => setOpenId(openId === w.id ? null : w.id)} />)}
      </div>
    </div>
  );
}

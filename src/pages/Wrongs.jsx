import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db.js';
import { explainWrong, practiceSimilar } from '../lib/features/wrongs.js';
import { QTYPES } from '../lib/qtypes.js';
import { PageHead, Empty, AiButton, ErrorNote, KeyHint, GenProgress, Caret, streamText, PageSkeleton } from '../components/ui.jsx';
import QuestionReview from '../components/QuestionReview.jsx';
import { RichText } from '../components/Sources.jsx';
import { startAttempt } from './ExamDetail.jsx';

const strip = (t) => String(t || '').replace(/\[\[c:[^\]]+\]\]/g, '');

/** 串流中的講解：各欄位逐字出現（出處在完成後才會轉成可點的頁碼） */
function StreamingExplanation({ exp }) {
  const steps = (exp?.steps || []).filter(Boolean);
  const last = exp?.remember ? 'remember' : steps.length ? 'steps' : exp?.quote ? 'quote' : exp?.concept ? 'concept' : 'diagnosis';
  return (
    <div className="ai-explain stream" aria-busy="true" aria-live="polite">
      <div className="eyebrow">AI 回頭講解</div>
      {!exp?.diagnosis && <div className="row small muted"><span className="spinner" aria-hidden="true" />查講義、找出你卡住的觀念…</div>}
      {exp?.diagnosis && <p><b>你可能卡在：</b>{streamText(exp.diagnosis)}{last === 'diagnosis' && <Caret />}</p>}
      {exp?.concept && <p>{streamText(exp.concept)}{last === 'concept' && <Caret />}</p>}
      {exp?.quote && <blockquote className="quote">「{exp.quote.replace(/^「|」$/g, '')}{last === 'quote' && <Caret />}」</blockquote>}
      {steps.length > 0 && <><div className="label" style={{ marginTop: 10 }}>正確思路</div><ol className="steps">{steps.map((s, i) => <li key={i}>{streamText(s)}{last === 'steps' && i === steps.length - 1 && <Caret />}</li>)}</ol></>}
      {exp?.remember && <div className="notice" style={{ marginTop: 10 }}>{streamText(exp.remember)}<Caret /></div>}
    </div>
  );
}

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
      {exp.remember && <div className="notice remember" style={{ marginTop: 10 }}><b>記住：</b>{exp.remember}</div>}
    </div>
  );
}

function WrongItem({ w, subject, open, onToggle }) {
  const nav = useNavigate();
  const [busy, setBusy] = useState(null);
  const [step, setStep] = useState(null);
  const [err, setErr] = useState(null);
  const [partial, setPartial] = useState(null);
  const q = w.question;
  const explain = async () => {
    setBusy('explain'); setErr(null); setPartial({});
    try { await explainWrong(w.id, { onPartial: setPartial }); } catch (e) { setErr({ error: e, retry: explain }); } finally { setBusy(null); setPartial(null); }
  };
  const similar = async () => {
    setBusy('similar'); setErr(null);
    try {
      const exam = await practiceSimilar(w.id, { onStep: (text, info) => setStep(text ? { text, ...info } : null) });
      nav(`/app/exam/${exam.id}/take?attempt=${await startAttempt(exam)}`);
    } catch (e) { setErr({ error: e, retry: similar }); setBusy(null); setStep(null); }
  };
  const mastered = w.status === 'mastered';
  const meta = [subject?.name, w.chapterTitle, QTYPES[q.type].short, new Date(w.createdAt).toLocaleDateString('zh-TW')].filter(Boolean);
  return (
    <div className={`card wrong-card ${mastered ? 'mastered' : ''} ${open ? 'open' : ''}`}>
      <button className="wrong-head" onClick={onToggle} aria-expanded={open}>
        <span className="wrong-dot" style={{ background: subject?.color }} aria-hidden="true" />
        <span style={{ flex: 1, minWidth: 0 }}>
          <span className="wrong-meta">
            {meta.map((m, i) => <span key={i}>{m}</span>)}
            {mastered && <span className="badge ok">已掌握</span>}
            {w.explanation && <span className="badge blue">已講解</span>}
          </span>
          <span className="wrong-stem">{strip(q.stem)}</span>
        </span>
        <span className="wrong-score" aria-label={`得分 ${w.result?.earned ?? 0} / ${w.result?.max}`}>{w.result?.earned ?? 0}<small>/{w.result?.max}</small></span>
        <span className={`chev ${open ? 'open' : ''}`} aria-hidden="true">›</span>
      </button>
      {open && (
        <div>
          <QuestionReview q={q} answer={w.userAnswer} r={w.result}>
            {partial ? <StreamingExplanation exp={partial} /> : w.explanation && <Explanation exp={w.explanation} />}
            <div className="row wrong-actions">
              <AiButton className="btn" onClick={explain} loading={busy === 'explain'} disabled={!!busy}>{w.explanation ? '重新講解' : 'AI 回頭講解'}</AiButton>
              <AiButton className="btn primary" onClick={similar} loading={busy === 'similar'} disabled={!!busy}>再練一題類似的</AiButton>
              <button className="btn ghost" onClick={() => db.wrongs.update(w.id, { status: mastered ? 'open' : 'mastered' })}>{mastered ? '改回待複習' : '標記已掌握'}</button>
              <span className="small muted">來自 <Link to={`/app/attempt/${w.attemptId}`}>{w.examTitle}</Link></span>
            </div>
            <GenProgress step={step} />
            <KeyHint />
            {w.practiceExamIds?.length > 0 && <div className="small muted" style={{ marginTop: 6 }}>已練過 {w.practiceExamIds.length} 題類似題</div>}
            <ErrorNote error={err?.error} onRetry={busy ? undefined : err?.retry} />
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

  if (!all || !subjects) return <PageSkeleton />;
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
      {!list.length && (
        all.length
          ? <Empty statue={3} title={status === 'open' ? '這裡的錯題都複習完了' : '這個篩選條件下沒有錯題'} action={<button className="btn" onClick={() => setSp(new URLSearchParams(), { replace: true })}>看全部錯題</button>}>換個科目、章節或狀態看看。</Empty>
          : <Empty statue={3} title="錯題本是空的" action={<Link className="btn primary" to="/app/exam">去考一份模擬考</Link>}>考完模擬考後，得分率低於 60% 的題目會自動收進這裡，附上講解與類似題練習。</Empty>
      )}
      <div className="stack" style={{ gap: 10 }}>
        {list.map((w) => <WrongItem key={w.id} w={w} subject={subjMap[w.subjectId]} open={openId === w.id} onToggle={() => setOpenId(openId === w.id ? null : w.id)} />)}
      </div>
    </div>
  );
}

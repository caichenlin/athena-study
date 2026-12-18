import { useEffect, useRef, useState } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db.js';
import { gradeAttempt, WRONG_THRESHOLD } from '../lib/features/grade.js';

import { PageHead, Empty, ErrorNote, Progress, AiButton, PageSkeleton, StatueArt, CountUp } from '../components/ui.jsx';
import QuestionReview from '../components/QuestionReview.jsx';
import ReviewLog from '../components/ReviewLog.jsx';
import { startAttempt } from './ExamDetail.jsx';
import { prefersReducedMotion } from '../lib/motion.js';

/**
 * 成績區：分數滾動到最終值；及格或比上次進步時，有一圈克制的金色光芒（只在剛交卷時播一次，
 * 減少動態時不播）。各章得分條在分數滾完後依序長出來。
 */
function ScoreHero({ attempt, prev, fresh, qs, wrongCount, minutes, exam }) {
  const score = Math.round(attempt.score ?? 0);
  const pass = score >= 60;
  const delta = prev ? Math.round(attempt.score - prev.score) : null;
  const celebrate = fresh && (pass || delta > 0) && !prefersReducedMotion();
  const verdict = pass
    ? delta > 0 ? `及格，而且比上次進步了 ${delta} 分。` : '及格了！把待加強的題目看完，下一輪會更穩。'
    : delta > 0 ? `還沒及格，但比上次進步了 ${delta} 分，方向是對的。` : '這次還沒及格。先看下面的逐題檢討，錯題已經幫你收進錯題本。';
  return (
    <div className={`card score-hero ${pass ? 'is-pass' : 'is-fail'} ${celebrate ? 'celebrate' : ''}`}>
      <div className="score-medal">
        {celebrate && <span className="score-rays" aria-hidden="true">{Array.from({ length: 12 }, (_, i) => <i key={i} style={{ '--i': i }} />)}</span>}
        <div className="score-big" aria-label={`${score} 分（滿分 100）`}>
          <span className={pass ? 'pass' : 'fail'}><CountUp value={score} duration={fresh ? 1200 : 700} /></span>
          <small>/ 100</small>
        </div>
      </div>
      <div className="stack" style={{ gap: 8, flex: 1, minWidth: 220 }}>
        <p className="score-verdict">{verdict}</p>
        <div className="row" style={{ gap: 8 }}>
          <span className="badge ok">答對 {qs.length - wrongCount} 題</span>
          <span className="badge bad">待加強 {wrongCount} 題</span>
          <span className="badge">用時 {minutes} 分鐘</span>
          {delta != null && delta !== 0 && <span className={`badge ${delta > 0 ? 'ok' : 'warn'}`}>比上次 {delta > 0 ? '+' : ''}{delta} 分</span>}
          {attempt.autoSubmitted && <span className="badge warn">時間到自動交卷</span>}
        </div>
        {Object.entries(attempt.byChapter || {}).map(([k, c], i) => (
          <div key={k} className="ch-bar">
            <span className="small ch-bar-name" title={c.title}>{c.title}</span>
            <div className="bar grow" style={{ flex: 1, '--d': `${0.5 + i * 0.12}s` }}><span style={{ transform: `scaleX(${c.earned / c.max})`, background: c.earned / c.max >= 0.6 ? 'var(--ok)' : 'var(--bad)' }} /></div>
            <span className="mono small" style={{ width: 44, textAlign: 'right' }}>{Math.round((c.earned / c.max) * 100)}%</span>
          </div>
        ))}
        {wrongCount > 0 && <div className="small muted">得分率低於 60% 的 {wrongCount} 題已自動寫入<Link to={`/app/wrongs?subject=${exam.subjectId}`}>錯題本</Link>。</div>}
      </div>
    </div>
  );
}

export default function AttemptResult() {
  const { id } = useParams();
  const nav = useNavigate();
  const attempt = useLiveQuery(() => db.attempts.get(id).then((x) => x ?? null), [id]);
  const exam = useLiveQuery(() => (attempt ? db.exams.get(attempt.examId).then((x) => x ?? null) : undefined), [attempt?.examId]);
  // 同科目的上一次成績（用來顯示「比上次 +8 分」）
  const prev = useLiveQuery(async () => {
    if (!attempt?.subjectId || attempt.status !== 'graded') return null;
    const list = await db.attempts.where('subjectId').equals(attempt.subjectId).filter((a) => a.status === 'graded' && a.id !== attempt.id && a.submittedAt < attempt.submittedAt).toArray();
    return list.sort((a, b) => b.submittedAt - a.submittedAt)[0] || null;
  }, [attempt?.id, attempt?.status]);
  const [prog, setProg] = useState(null);
  const [err, setErr] = useState(null);
  const [filter, setFilter] = useState('all');
  const started = useRef(false);
  // 這次是不是剛剛才批改完（剛交卷進來才播慶祝，之後回來看不再重播）
  const [fresh, setFresh] = useState(false);

  const grade = async () => {
    setErr(null);
    try { await gradeAttempt(id, { onProgress: setProg }); setFresh(true); } catch (e) { setErr(e); } finally { setProg(null); }
  };
  useEffect(() => {
    if (attempt?.status === 'submitted' && !started.current) { started.current = true; grade(); }
  }, [attempt?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  if (attempt === undefined || (attempt && exam === undefined)) return <PageSkeleton />;
  if (!attempt || !exam) return <div className="page"><Empty statue={2} title="找不到這次作答" action={<Link className="btn" to="/app/exam">回到模擬考</Link>}>這筆紀錄可能已經被刪除。</Empty></div>;
  if (attempt.status === 'in_progress') return <div className="page"><Empty statue={2} title="這份考卷還在作答中" action={<Link className="btn primary" to={`/app/exam/${exam.id}/take?attempt=${attempt.id}`}>回到考試</Link>}>交卷後才會出現成績與檢討。</Empty></div>;

  const results = attempt.results || {};
  const gradingNow = attempt.status === 'submitted' && (prog || !results || !Object.keys(results).length);
  const pending = Object.values(results).some((r) => r.pending || r.error);
  const qs = exam.questions;
  const wrongCount = qs.filter((q) => results[q.id] && !results[q.id].pending && !results[q.id].error && results[q.id].ratio < WRONG_THRESHOLD).length;
  const shown = qs.filter((q) => filter === 'all' || (filter === 'wrong' ? (results[q.id]?.ratio ?? 0) < WRONG_THRESHOLD : (results[q.id]?.ratio ?? 0) >= WRONG_THRESHOLD));
  const minutes = Math.max(1, Math.round((attempt.submittedAt - attempt.startedAt) / 60000));

  return (
    <div className="page narrow">
      <PageHead back={{ to: `/app/exam/${exam.id}`, label: exam.title }} eyebrow="Result" title="成績與檢討" />
      {gradingNow ? (
        <div className="card grading" role="status" aria-live="polite">
          <StatueArt n={3} size={84} />
          <div className="row" style={{ justifyContent: 'center' }}><span className="spinner" aria-hidden="true" />批改中…</div>
          {prog?.total > 0
            ? <><div className="small muted">選擇、是非、填空已自動批改；AI 正依評分標準批改計算與申論題（{prog.done}/{prog.total}）</div><div style={{ maxWidth: 320, margin: '0 auto', width: '100%' }}><Progress value={prog.done / prog.total} label="批改進度" /></div></>
            : <div className="small muted">選擇、是非、填空題自動批改中</div>}
        </div>
      ) : (
        <>
          <ScoreHero attempt={attempt} prev={prev} fresh={fresh} qs={qs} wrongCount={wrongCount} minutes={minutes} exam={exam} />
          {pending && <div className="notice warn row between" style={{ marginTop: 12 }}><span>有題目尚未完成 AI 批改。</span><AiButton className="btn sm" onClick={grade}>重新批改</AiButton></div>}
          <ErrorNote error={err} onRetry={grade} />

          <div className="row between" style={{ margin: '28px 0 12px' }}>
            <h2 style={{ margin: 0 }}>逐題檢討</h2>
            <div className="chips">
              {[['all', `全部 ${qs.length}`], ['wrong', `待加強 ${wrongCount}`], ['right', `答對 ${qs.length - wrongCount}`]].map(([k, l]) => <button key={k} className={`chip ${filter === k ? 'on' : ''}`} onClick={() => setFilter(k)}>{l}</button>)}
            </div>
          </div>
          <div className="stack" style={{ gap: 14 }}>
            {shown.map((q) => <QuestionReview key={q.id} q={q} index={q.no} answer={attempt.answers?.[q.id]} r={results[q.id]} />)}
          </div>
          <div className="row" style={{ marginTop: 24 }}>
            <button className="btn" onClick={async () => nav(`/app/exam/${exam.id}/take?attempt=${await startAttempt(exam)}`)}>再考一次</button>
            <Link className="btn" to={`/app/wrongs?subject=${exam.subjectId}`}>到錯題本</Link>
            <Link className="btn primary" to="/app">看弱點分析</Link>
          </div>
          <div style={{ marginTop: 24 }}><ReviewLog log={exam.reviewLog} reveal /></div>
        </>
      )}
    </div>
  );
}


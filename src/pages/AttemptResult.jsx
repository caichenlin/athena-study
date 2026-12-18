import { useEffect, useRef, useState } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db.js';
import { gradeAttempt, WRONG_THRESHOLD } from '../lib/features/grade.js';

import { PageHead, Empty, ErrorNote, Progress, AiButton } from '../components/ui.jsx';
import QuestionReview from '../components/QuestionReview.jsx';
import ReviewLog from '../components/ReviewLog.jsx';
import { startAttempt } from './ExamDetail.jsx';

export default function AttemptResult() {
  const { id } = useParams();
  const nav = useNavigate();
  const attempt = useLiveQuery(() => db.attempts.get(id), [id]);
  const exam = useLiveQuery(() => (attempt ? db.exams.get(attempt.examId) : undefined), [attempt?.examId]);
  const [prog, setProg] = useState(null);
  const [err, setErr] = useState(null);
  const [filter, setFilter] = useState('all');
  const started = useRef(false);

  const grade = async () => {
    setErr(null);
    try { await gradeAttempt(id, { onProgress: setProg }); } catch (e) { setErr(e.message); } finally { setProg(null); }
  };
  useEffect(() => {
    if (attempt?.status === 'submitted' && !started.current) { started.current = true; grade(); }
  }, [attempt?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  if (attempt === undefined || (attempt && exam === undefined)) return <div className="page"><span className="spinner" /></div>;
  if (!attempt || !exam) return <div className="page"><Empty title="找不到這次作答" /></div>;
  if (attempt.status === 'in_progress') return <div className="page"><Empty title="這份考卷還在作答中"><Link to={`/app/exam/${exam.id}/take?attempt=${attempt.id}`}>回到考試</Link></Empty></div>;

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
        <div className="card stack" style={{ textAlign: 'center', padding: 40 }}>
          <div className="row" style={{ justifyContent: 'center' }}><span className="spinner" />批改中…</div>
          {prog?.total > 0 && <><div className="small muted">AI 依評分標準批改計算 / 申論題（{prog.done}/{prog.total}）</div><div style={{ maxWidth: 320, margin: '0 auto', width: '100%' }}><Progress value={prog.done / prog.total} /></div></>}
        </div>
      ) : (
        <>
          <div className="card score-hero">
            <div className="score-big">
              <span className={attempt.score >= 60 ? 'pass' : 'fail'}>{Math.round(attempt.score ?? 0)}</span>
              <small>/ 100</small>
            </div>
            <div className="stack" style={{ gap: 6, flex: 1, minWidth: 220 }}>
              <div className="row" style={{ gap: 8 }}>
                <span className="badge ok">答對 {qs.length - wrongCount} 題</span>
                <span className="badge bad">待加強 {wrongCount} 題</span>
                <span className="badge">用時 {minutes} 分鐘</span>
                {attempt.autoSubmitted && <span className="badge warn">時間到自動交卷</span>}
              </div>
              {Object.entries(attempt.byChapter || {}).map(([k, c]) => (
                <div key={k} className="ch-bar">
                  <span className="small" style={{ width: 130, flex: 'none', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.title}</span>
                  <div className="bar" style={{ flex: 1 }}><span style={{ width: `${(c.earned / c.max) * 100}%`, background: c.earned / c.max >= 0.6 ? 'var(--ok)' : 'var(--bad)' }} /></div>
                  <span className="mono small" style={{ width: 44, textAlign: 'right' }}>{Math.round((c.earned / c.max) * 100)}%</span>
                </div>
              ))}
              {wrongCount > 0 && <div className="small muted">得分率低於 60% 的 {wrongCount} 題已自動寫入<Link to={`/app/wrongs?subject=${exam.subjectId}`}>錯題本</Link>。</div>}
            </div>
          </div>
          {pending && <div className="notice warn row between" style={{ marginTop: 12 }}><span>有題目尚未完成 AI 批改。</span><AiButton className="btn sm" onClick={grade}>重新批改</AiButton></div>}
          <ErrorNote error={err} />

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


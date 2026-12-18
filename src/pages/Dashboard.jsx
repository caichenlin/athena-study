import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db.js';
import { subjectAnalytics, planNextRound, examFromPlan, normalizeTypes } from '../lib/features/plan.js';
import { QTYPES, DIFFICULTIES } from '../lib/qtypes.js';
import { PageHead, Empty, AiButton, ErrorNote, KeyHint, GenProgress, PageSkeleton, Skeleton } from '../components/ui.jsx';
import { ChapterChart, TrendChart, TypeChart } from '../components/Charts.jsx';

function StatTile({ label, value, sub }) {
  return (
    <div className="card stat-tile">
      <div className="stat-tile-l">{label}</div>
      <div className="stat-tile-v">{value}</div>
      {sub && <div className="small muted">{sub}</div>}
    </div>
  );
}

function PlanCard({ subjectId, analytics }) {
  const nav = useNavigate();
  const plan = useLiveQuery(() => db.plans.where('subjectId').equals(subjectId).reverse().sortBy('createdAt').then((p) => p[0] || null), [subjectId]);
  const [busy, setBusy] = useState(null);
  const [step, setStep] = useState(null);
  const [err, setErr] = useState(null);
  const [counts, setCounts] = useState(null);
  useEffect(() => { setCounts(plan ? Object.fromEntries(plan.chapters.map((c) => [c.chapterId, c.questions])) : null); }, [plan?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const make = async () => { setBusy('plan'); setErr(null); try { await planNextRound(subjectId); } catch (e) { setErr({ error: e, retry: make }); } finally { setBusy(null); } };
  const confirm = async () => {
    setBusy('exam'); setErr(null);
    try {
      // 使用者若調整了題數，先寫回計畫再出題
      const chapters = plan.chapters.map((c) => ({ ...c, questions: counts[c.chapterId] ?? c.questions }));
      const total = chapters.reduce((s, c) => s + c.questions, 0);
      await db.plans.update(plan.id, { chapters, total, types: normalizeTypes(plan.types, total) });
      const exam = await examFromPlan(plan.id, { onStep: (text, info) => setStep(text ? { text, ...info } : null) });
      nav(`/app/exam/${exam.id}`);
    } catch (e) { setErr({ error: e, retry: confirm }); setBusy(null); setStep(null); }
  };

  const stale = plan && analytics.trend.at(-1)?.date > (plan.basedOn?.lastAttemptAt || 0);
  if (plan === undefined) return null;
  return (
    <section className="card plan-card">
      <div className="row between">
        <div><div className="eyebrow">Next round</div><h2 style={{ margin: 0 }}>規劃下一輪</h2></div>
        {plan && <AiButton className="btn sm" onClick={make} loading={busy === 'plan'} disabled={!!busy}>重新規劃</AiButton>}
      </div>
      {!plan && (
        <div style={{ padding: '18px 0 4px' }}>
          <p className="muted">AI 會依各章得分率、題型表現、成績趨勢和錯題，安排下一輪的章節比重與難度，並說明理由。確認後一鍵產生考卷。</p>
          <AiButton onClick={make} loading={busy === 'plan'}>{busy === 'plan' ? 'AI 規劃中…' : '規劃下一輪'}</AiButton>
        </div>
      )}
      {plan && counts && (
        <>
          {stale && plan.status === 'draft' && <div className="notice warn" style={{ marginTop: 12 }}>這份計畫之後又有新的考試紀錄，建議重新規劃。</div>}
          <p className="lead" style={{ margin: '14px 0' }}>{plan.summary}</p>
          <div className="plan-table">
            <div className="plan-row head"><span>章節</span><span>目前</span><span>題數</span><span>難度</span><span>理由</span></div>
            {plan.chapters.map((c) => (
              <div className="plan-row" key={c.chapterId}>
                <span><b>{c.title}</b></span>
                <span className="mono">{c.accuracy == null ? '—' : `${c.accuracy}%`}</span>
                <span>
                  {plan.status === 'draft' ? (
                    <span className="stepper">
                      <button onClick={() => setCounts((x) => ({ ...x, [c.chapterId]: Math.max(0, x[c.chapterId] - 1) }))} aria-label={`減少${c.title}題數`}>−</button>
                      <span className="mono">{counts[c.chapterId]}</span>
                      <button onClick={() => setCounts((x) => ({ ...x, [c.chapterId]: Math.min(8, x[c.chapterId] + 1) }))} aria-label={`增加${c.title}題數`}>+</button>
                    </span>
                  ) : <span className="mono">{c.questions}</span>}
                </span>
                <span><span className={`badge ${c.difficulty === 'easy' ? 'ok' : c.difficulty === 'hard' ? 'bad' : 'warn'}`}>{DIFFICULTIES[c.difficulty]}</span></span>
                <span className="small">{c.reason}</span>
              </div>
            ))}
          </div>
          <div className="row small" style={{ gap: 8, marginTop: 12 }}>
            <span className="muted">題型：</span>
            {Object.entries(normalizeTypes(plan.types, Object.values(counts).reduce((a, b) => a + b, 0))).map(([t, n]) => <span key={t} className="badge">{QTYPES[t].short} {n}</span>)}
            <span className="badge">{plan.timeLimit} 分鐘</span>
          </div>
          {plan.focus?.length > 0 && <div style={{ marginTop: 12 }}><div className="label">這輪重點</div><ul className="plain">{plan.focus.map((f, i) => <li key={i}>{f}</li>)}</ul></div>}
          {plan.rationale && <details className="disclosure" style={{ marginTop: 12 }}><summary>AI 的整體理由</summary><div className="body small">{plan.rationale}</div></details>}
          <div className="row" style={{ marginTop: 16 }}>
            {plan.status === 'draft'
              ? <AiButton onClick={confirm} loading={busy === 'exam'} disabled={!!busy || !Object.values(counts).some((n) => n > 0)}>{step ? '出題中…' : `確認並產生考卷（${Object.values(counts).reduce((a, b) => a + b, 0)} 題）`}</AiButton>
              : <Link className="btn primary" to={`/app/exam/${plan.examId}`}>已依此計畫出題 → 查看考卷</Link>}
          </div>
          <GenProgress step={step} />
        </>
      )}
      <KeyHint />
      <ErrorNote error={err?.error} onRetry={err?.retry} />
    </section>
  );
}

export default function Dashboard() {
  const [sp, setSp] = useSearchParams();
  const subjects = useLiveQuery(() => db.subjects.orderBy('createdAt').toArray(), []);
  const attempts = useLiveQuery(() => db.attempts.filter((a) => a.status === 'graded').toArray(), []);
  const openWrongs = useLiveQuery(() => db.wrongs.filter((w) => w.status !== 'mastered').count(), []);
  const subjectId = sp.get('subject') || subjects?.find((s) => attempts?.some((a) => a.subjectId === s.id))?.id || subjects?.[0]?.id;
  // 依作答紀錄即時重算（attempts 變動時更新）
  const analytics = useLiveQuery(() => (subjectId ? subjectAnalytics(subjectId) : null), [subjectId, attempts?.length]);
  const recent = useMemo(() => (attempts || []).sort((a, b) => b.submittedAt - a.submittedAt).slice(0, 5), [attempts]);
  const avg = recent.length ? Math.round(recent.reduce((s, a) => s + a.score, 0) / recent.length) : null;

  if (!subjects) return <PageSkeleton variant="grid" />;
  return (
    <div className="page">
      <PageHead eyebrow="Dashboard" title="學習儀表板" desc="各章答對率、成績趨勢與題型表現，並讓 AI 依弱點規劃下一輪。" art={1} />
      <div className="stat-grid">
        <StatTile label="最近 5 次平均" value={avg == null ? '—' : avg} sub={avg == null ? '還沒有考試紀錄' : '分（滿分 100）'} />
        <StatTile label="完成的模擬考" value={attempts?.length ?? '—'} sub="次" />
        <StatTile label="待複習錯題" value={openWrongs ?? '—'} sub={<Link to="/app/wrongs">打開錯題本 →</Link>} />
        <StatTile label="科目" value={subjects.length} sub={<Link to="/app/subjects">管理科目 →</Link>} />
      </div>

      <div className="filters">
        <div className="chips" role="tablist" aria-label="選擇科目">
          {subjects.map((s) => <button key={s.id} role="tab" aria-selected={s.id === subjectId} className={`chip ${s.id === subjectId ? 'on' : ''}`} onClick={() => setSp({ subject: s.id }, { replace: true })}>{s.name}</button>)}
        </div>
      </div>

      {analytics === undefined ? (
        <div className="dash-grid">{[0, 1, 2].map((k) => <div key={k} className={`card ${k === 0 ? 'dash-wide' : ''}`}><Skeleton w="30%" h={18} /><Skeleton h={160} r={10} style={{ marginTop: 16 }} /></div>)}</div>
      ) : !analytics?.attempts ? (
        <div className="card"><Empty statue={2} title="這個科目還沒有考試紀錄" action={<Link className="btn primary" to={`/app/exam?subject=${subjectId}`}>去考一份模擬考</Link>}>完成一次模擬考後，這裡會出現各章答對率、成績趨勢與題型分析。</Empty></div>
      ) : (
        <>
          <div className="dash-summary">
            <span>已批改 <b>{analytics.attempts}</b> 次</span>
            <span>整體得分率 <b>{analytics.overallAccuracy}%</b></span>
            {analytics.weakest.length > 0 && <span>最弱：<b>{analytics.weakest[0]}</b></span>}
          </div>
          <div className="dash-grid">
            <section className="card dash-wide"><h2 className="card-title">歷次成績</h2>{analytics.trend.length > 1 ? <TrendChart trend={analytics.trend} /> : <div className="trend-single"><div className="stat-tile-v">{Math.round(analytics.trend[0].score)}</div><div className="small muted">目前只有 1 次成績，再考一次就能看到趨勢</div></div>}</section>
            <section className="card"><h2 className="card-title">各章節得分率</h2><ChapterChart chapters={analytics.chapters} /></section>
            <section className="card"><h2 className="card-title">題型表現</h2><TypeChart types={analytics.types} /></section>
            <PlanCard subjectId={subjectId} analytics={analytics} />
          </div>
        </>
      )}
    </div>
  );
}

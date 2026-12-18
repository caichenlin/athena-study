import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, uid } from '../lib/db.js';
import { QTYPES, DIFFICULTIES } from '../lib/qtypes.js';
import { PageHead, Empty, Modal, PageSkeleton } from '../components/ui.jsx';
import ReviewLog from '../components/ReviewLog.jsx';

export async function startAttempt(exam) {
  const existing = await db.attempts.where('examId').equals(exam.id).filter((a) => a.status === 'in_progress').first();
  if (existing) return existing.id;
  const id = uid('a_');
  await db.attempts.put({ id, examId: exam.id, subjectId: exam.subjectId, status: 'in_progress', startedAt: Date.now(), deadline: Date.now() + exam.config.timeLimit * 60000, answers: {}, flags: {} });
  return id;
}

export default function ExamDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  // 找不到時回傳 null（否則 useLiveQuery 一直是 undefined，畫面會永遠停在載入中）
  const exam = useLiveQuery(() => db.exams.get(id).then((x) => x ?? null), [id]);
  const subject = useLiveQuery(() => (exam ? db.subjects.get(exam.subjectId) : undefined), [exam?.subjectId]);
  const attempts = useLiveQuery(() => db.attempts.where('examId').equals(id).reverse().sortBy('startedAt'), [id]);
  const chapters = useLiveQuery(() => (exam ? db.chapters.bulkGet(exam.config.chapterIds || []) : []), [exam?.id]);
  const [del, setDel] = useState(false);
  if (exam === undefined) return <PageSkeleton />;
  if (!exam) return <div className="page"><Empty statue={2} title="找不到這份考卷" action={<Link className="btn primary" to="/app/exam">回到模擬考</Link>}>這份考卷可能已經被刪除，或網址不完整。</Empty></div>;

  const counts = {};
  exam.questions.forEach((q) => { counts[q.type] = (counts[q.type] || 0) + 1; });
  const inProgress = attempts?.find((a) => a.status === 'in_progress');
  const graded = attempts?.filter((a) => a.status === 'graded') || [];
  const start = async () => nav(`/app/exam/${exam.id}/take?attempt=${await startAttempt(exam)}`);

  return (
    <div className="page narrow">
      <PageHead back={{ to: '/app/exam', label: '模擬考' }} eyebrow={subject?.name} title={exam.title}
        desc={`${new Date(exam.createdAt).toLocaleString('zh-TW')} 產生`} />
      <div className="card exam-cover">
        <div className="stat-strip">
          <div className="stat"><div className="stat-v">{exam.questions.length}</div><div className="stat-l">題數</div></div>
          <div className="stat"><div className="stat-v">{exam.config.timeLimit}</div><div className="stat-l">分鐘</div></div>
          <div className="stat"><div className="stat-v">100</div><div className="stat-l">總分</div></div>
          <div className="stat"><div className="stat-v">{exam.config.difficulty === 'mixed' ? '混合' : DIFFICULTIES[exam.config.difficulty]}</div><div className="stat-l">難度</div></div>
        </div>
        <div className="divider" />
        <div className="stack small" style={{ gap: 6 }}>
          <div><span className="muted">範圍：</span>{chapters?.filter(Boolean).map((c) => c.title).join('、') || '全部講義'}</div>
          <div><span className="muted">題型：</span>{Object.entries(counts).map(([t, n]) => `${QTYPES[t].label} ${n} 題（每題 ${exam.questions.find((q) => q.type === t).points} 分）`).join('、')}</div>
          <div><span className="muted">注意：</span>作答中不會顯示答案；可標記待檢查的題目；時間到會自動交卷。關掉網頁再回來可以繼續作答（時間照算）。</div>
        </div>
        <div className="row" style={{ marginTop: 18 }}>
          <button className="btn primary" onClick={start}>{inProgress ? '繼續作答' : graded.length ? '再考一次' : '開始作答'}</button>
          <button className="btn ghost danger" onClick={() => setDel(true)}>刪除考卷</button>
        </div>
      </div>

      {graded.length > 0 && (
        <>
          <div className="section-title"><h2>作答紀錄</h2></div>
          <div className="stack" style={{ gap: 8 }}>
            {graded.map((a) => (
              <Link key={a.id} to={`/app/attempt/${a.id}`} className="card hover row between attempt-row">
                <span><span className="attempt-date">{new Date(a.submittedAt).toLocaleString('zh-TW', { dateStyle: 'medium', timeStyle: 'short' })}</span><span className="muted small">・用時 {Math.round((a.submittedAt - a.startedAt) / 60000)} 分鐘</span></span>
                <span className={`score-pill ${a.score >= 60 ? 'ok' : 'bad'}`}>{Math.round(a.score)}</span>
              </Link>
            ))}
          </div>
        </>
      )}
      <div style={{ marginTop: 24 }}><ReviewLog log={exam.reviewLog} reveal={graded.length > 0} /></div>

      <Modal open={del} onClose={() => setDel(false)} title="刪除這份考卷？"
        footer={<><button className="btn" onClick={() => setDel(false)}>取消</button><button className="btn danger" onClick={async () => { await db.transaction('rw', db.exams, db.attempts, async () => { await db.attempts.where('examId').equals(id).delete(); await db.exams.delete(id); }); nav('/app/exam'); }}>刪除</button></>}>
        <p>考卷與它的作答紀錄會被刪除；已寫入錯題本的題目會保留。</p>
      </Modal>
    </div>
  );
}

// 考試介面：倒數計時、題號導覽、標記待檢查、交卷確認。考試中不顯示答案、幾乎沒有動畫。
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db.js';
import { QTYPES } from '../lib/qtypes.js';
import { Modal, Empty, Skeleton } from '../components/ui.jsx';
import { IconFlag } from '../components/Icons.jsx';

const fmt = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h ? `${h}:` : ''}${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
};
// 題幹裡的出處標記在考試中不顯示（避免洩題）
const clean = (t) => String(t || '').replace(/\[\[c:[^\]]+\]\]/g, '');
const isAnswered = (v) => v !== undefined && v !== null && String(v).trim() !== '';

function Answer({ q, value, onChange }) {
  if (q.type === 'choice') {
    return (
      <div className="options" role="radiogroup">
        {q.options.map((o, i) => {
          const L = 'ABCD'[i];
          return (
            <label key={L} className={`option ${value === L ? 'on' : ''}`}>
              <input type="radio" name={q.id} checked={value === L} onChange={() => onChange(L)} />
              <span className="opt-letter">{L}</span><span>{clean(o)}</span>
            </label>
          );
        })}
      </div>
    );
  }
  if (q.type === 'tf') {
    return (
      <div className="row" role="radiogroup">
        {[[true, '○ 正確'], [false, '✕ 錯誤']].map(([v, l]) => (
          <label key={l} className={`option tf ${value === v ? 'on' : ''}`}>
            <input type="radio" name={q.id} checked={value === v} onChange={() => onChange(v)} />{l}
          </label>
        ))}
      </div>
    );
  }
  if (q.type === 'fill') {
    return <input className="input" style={{ maxWidth: 420 }} placeholder="填入答案" value={value || ''} onChange={(e) => onChange(e.target.value)} aria-label="填空答案" />;
  }
  return (
    <>
      <textarea className="textarea" rows={q.type === 'calc' ? 9 : 11} placeholder={q.type === 'calc' ? '請寫出計算過程與答案（公式可用純文字，例如 Z = (85 − 70) / 10 = 1.5）' : '請寫下你的回答'} value={value || ''} onChange={(e) => onChange(e.target.value)} aria-label="作答區" />
      <div className="hint">{(value || '').length} 字・本題由 AI 依評分標準批改</div>
    </>
  );
}

export default function ExamTake() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const exam = useLiveQuery(() => db.exams.get(id), [id]);
  const attempt = useLiveQuery(() => db.attempts.get(sp.get('attempt') || ''), [sp]);
  const [cur, setCur] = useState(0);
  const [answers, setAnswers] = useState(null);
  const [flags, setFlags] = useState({});
  const [now, setNow] = useState(Date.now());
  const [confirm, setConfirm] = useState(false);
  const submitting = useRef(false);

  useEffect(() => { if (attempt && answers === null) { setAnswers(attempt.answers || {}); setFlags(attempt.flags || {}); } }, [attempt, answers]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t); }, []);

  const submit = useCallback(async (auto = false) => {
    if (submitting.current || !attempt) return;
    submitting.current = true;
    await db.attempts.update(attempt.id, { answers: answers || {}, flags, status: 'submitted', submittedAt: Math.min(Date.now(), attempt.deadline), autoSubmitted: auto });
    nav(`/app/attempt/${attempt.id}`, { replace: true });
  }, [attempt, answers, flags, nav]);

  // 時間到自動交卷
  const left = attempt ? attempt.deadline - now : 1;
  useEffect(() => { if (attempt?.status === 'in_progress' && left <= 0) submit(true); }, [left, attempt, submit]);

  // 每次作答都存檔（關掉網頁可以接續）
  const save = (patch) => attempt && db.attempts.update(attempt.id, patch);
  const setAns = (qid, v) => { const next = { ...answers, [qid]: v }; setAnswers(next); save({ answers: next }); };
  const toggleFlag = (qid) => { const next = { ...flags, [qid]: !flags[qid] }; setFlags(next); save({ flags: next }); };

  // 作答頁保持極簡：骨架只畫出題目卡的輪廓
  if (exam === undefined || attempt === undefined) return (
    <div className="page" aria-busy="true" aria-label="載入中" style={{ maxWidth: 760, margin: '0 auto' }}>
      <Skeleton w={160} h={14} />
      <div className="card" style={{ marginTop: 24, display: 'grid', gap: 14 }}>
        <Skeleton w={90} h={12} /><Skeleton h={20} /><Skeleton w="70%" h={20} />
        {[0, 1, 2, 3].map((i) => <Skeleton key={i} h={44} r={10} />)}
      </div>
    </div>
  );
  if (!exam || !attempt) return <div className="page"><Empty title="找不到這次作答" /></div>;
  if (attempt.status !== 'in_progress') { nav(`/app/attempt/${attempt.id}`, { replace: true }); return null; }
  if (answers === null) return null;

  const qs = exam.questions;
  const q = qs[cur];
  const answered = qs.filter((x) => isAnswered(answers[x.id])).length;
  const flagged = qs.filter((x) => flags[x.id]).length;
  const urgent = left < 5 * 60000;

  return (
    <div className="exam-take">
      <header className="exam-bar">
        <div style={{ minWidth: 0 }}>
          <div className="exam-title">{exam.title}</div>
          <div className="small muted">已作答 {answered}/{qs.length}{flagged ? `・待檢查 ${flagged}` : ''}</div>
        </div>
        <div className={`timer ${urgent ? 'urgent' : ''}`} role="timer" aria-live={urgent ? 'polite' : 'off'}>⏱ {fmt(left)}</div>
        <button className="btn primary" onClick={() => setConfirm(true)}>交卷</button>
      </header>

      <div className="exam-body">
        <nav className="qnav" aria-label="題號導覽">
          {qs.map((x, i) => (
            <button key={x.id} className={`qn ${i === cur ? 'cur' : ''} ${isAnswered(answers[x.id]) ? 'done' : ''} ${flags[x.id] ? 'flag' : ''}`} onClick={() => setCur(i)} aria-label={`第 ${i + 1} 題${isAnswered(answers[x.id]) ? '（已作答）' : ''}${flags[x.id] ? '（待檢查）' : ''}`}>
              {i + 1}
            </button>
          ))}
          <div className="qnav-legend small muted"><span><i className="lg done" />已答</span><span><i className="lg flag" />待檢查</span></div>
        </nav>

        <main className="qpanel">
          <div className="row between" style={{ marginBottom: 14 }}>
            <div className="row" style={{ gap: 8 }}>
              <span className="qno">第 {cur + 1} 題</span>
              <span className="badge">{QTYPES[q.type].label}</span>
              <span className="badge">{q.points} 分</span>
            </div>
            <button className={`btn sm ${flags[q.id] ? 'gold' : ''}`} onClick={() => toggleFlag(q.id)} aria-pressed={!!flags[q.id]}><IconFlag />{flags[q.id] ? '已標記' : '標記待檢查'}</button>
          </div>
          <div className="qstem">{clean(q.stem)}</div>
          <Answer q={q} value={answers[q.id]} onChange={(v) => setAns(q.id, v)} />
          <div className="row between" style={{ marginTop: 28 }}>
            <button className="btn" disabled={cur === 0} onClick={() => setCur(cur - 1)}>‹ 上一題</button>
            {cur < qs.length - 1 ? <button className="btn" onClick={() => setCur(cur + 1)}>下一題 ›</button> : <button className="btn primary" onClick={() => setConfirm(true)}>檢查並交卷</button>}
          </div>
        </main>
      </div>

      <Modal open={confirm} onClose={() => setConfirm(false)} title="確定交卷？"
        footer={<><button className="btn" onClick={() => setConfirm(false)}>繼續作答</button><button className="btn primary" onClick={() => submit(false)}>確定交卷</button></>}>
        <div className="stack">
          <div className="grid cols-3" style={{ gap: 10 }}>
            <div className="stat"><div className="stat-v">{answered}</div><div className="stat-l">已作答</div></div>
            <div className="stat"><div className="stat-v" style={{ color: qs.length - answered ? 'var(--bad)' : undefined }}>{qs.length - answered}</div><div className="stat-l">未作答</div></div>
            <div className="stat"><div className="stat-v" style={{ color: flagged ? 'var(--warn)' : undefined }}>{flagged}</div><div className="stat-l">待檢查</div></div>
          </div>
          {qs.length - answered > 0 && <div className="small">未作答：第 {qs.map((x, i) => (!isAnswered(answers[x.id]) ? i + 1 : null)).filter(Boolean).join('、')} 題</div>}
          {flagged > 0 && <div className="small">待檢查：第 {qs.map((x, i) => (flags[x.id] ? i + 1 : null)).filter(Boolean).join('、')} 題</div>}
          <p className="small muted" style={{ margin: 0 }}>交卷後選擇、是非、填空會立即批改；計算與申論由 AI 依評分標準給分。</p>
        </div>
      </Modal>
    </div>
  );
}

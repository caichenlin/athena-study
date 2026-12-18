// 單題檢討：題目、你的答案、正確答案、詳解（附出處）、AI 批改明細與工具呼叫過程
import { QTYPES } from '../lib/qtypes.js';
import { answerText } from '../lib/features/exam.js';
import { RichText, SourceList } from './Sources.jsx';

export function ResultBadge({ r }) {
  if (!r) return <span className="badge">未批改</span>;
  if (r.pending) return <span className="badge warn">待 AI 批改</span>;
  if (r.error) return <span className="badge bad">批改失敗</span>;
  if (r.by === 'ai') return <span className={`badge ${r.ratio >= 0.6 ? 'ok' : 'bad'}`}>{r.ratio >= 0.999 ? '✓ 滿分' : r.ratio >= 0.6 ? '△ 部分得分' : '✕ 得分偏低'}</span>;
  return <span className={`badge ${r.correct ? 'ok' : 'bad'}`}>{r.correct ? '✓ 正確' : '✕ 錯誤'}</span>;
}

export function ToolTrace({ trace }) {
  if (!trace?.length) return null;
  return (
    <details className="disclosure" style={{ marginTop: 8 }}>
      <summary>AI 批改過程（呼叫了 {trace.length} 次工具）</summary>
      <div className="body">
        <ol className="trace">
          {trace.map((t, i) => (
            <li key={i}>
              <span className="mono tool-name">{t.name}</span>
              <span className="mono small">{t.name === 'calculate' ? `${t.args.expression} = ${t.result?.value ?? t.result?.error}` : t.name === 'submit_grade' ? `送出 ${t.args.items?.length || 0} 項分數` : JSON.stringify(t.args).slice(0, 120)}</span>
            </li>
          ))}
        </ol>
      </div>
    </details>
  );
}

export default function QuestionReview({ q, answer, r, index, children }) {
  const correctLetter = q.type === 'choice' ? q.answer : null;
  return (
    <article className={`qreview ${r?.pending || r?.error ? '' : r && (r.by === 'ai' ? r.ratio >= 0.6 : r.correct) ? 'right' : 'wrong'}`}>
      <div className="row between" style={{ gap: 8 }}>
        <div className="row" style={{ gap: 8 }}>
          {index != null && <span className="qno">第 {index} 題</span>}
          <span className="badge">{QTYPES[q.type].label}</span>
          <span className="badge">{q.chapterTitle}</span>
          <ResultBadge r={r} />
        </div>
        {r && <span className="mono">{r.earned ?? 0} / {r.max ?? q.points} 分</span>}
      </div>
      <RichText className="qstem-sm" text={q.stem} />
      {q.type === 'choice' && (
        <ul className="opt-review">
          {q.options.map((o, i) => {
            const L = 'ABCD'[i];
            return (
              <li key={L} className={`${L === correctLetter ? 'is-answer' : ''} ${L === answer && L !== correctLetter ? 'is-wrong' : ''}`}>
                <span className="opt-letter">{L}</span><span style={{ flex: 1, minWidth: 0 }}>{o}</span>
                {L === correctLetter && <span className="badge ok">正解</span>}
                {L === answer && <span className="badge blue">你的答案</span>}
              </li>
            );
          })}
        </ul>
      )}
      {q.type !== 'choice' && (
        <div className="ans-compare">
          <div><div className="label">你的答案</div><div className="ans-box mine">{answerText(q, answer)}</div></div>
          <div><div className="label">{q.type === 'calc' || q.type === 'essay' ? '參考答案' : '正確答案'}</div><div className="ans-box key"><RichText text={answerText(q)} />{q.accept?.length > 0 && <div className="hint">也接受：{q.accept.join('、')}</div>}</div></div>
        </div>
      )}
      {r?.rubricScores && (
        <div className="table-scroll">
          <table className="rubric">
            <thead><tr><th>評分項目</th><th style={{ width: 70 }}>得分</th><th>評語</th></tr></thead>
            <tbody>{r.rubricScores.map((x, i) => <tr key={i}><td>{x.point}</td><td className="mono">{x.score}/{x.max}</td><td className="small">{x.comment}</td></tr>)}</tbody>
          </table>
        </div>
      )}
      {r?.feedback && <div className="notice" style={{ marginTop: 10 }}><b>AI 回饋：</b>{r.feedback}</div>}
      <ToolTrace trace={r?.trace} />
      {q.explanation && (
        <div className="explain">
          <div className="label">詳解</div>
          <RichText text={q.explanation} query={q.stem.replace(/\[\[c:[^\]]+\]\]/g, '')} />
          {q.sources?.length > 0 && <div className="small muted" style={{ marginTop: 6 }}>出處：<SourceList ids={q.sources} query={q.stem.replace(/\[\[c:[^\]]+\]\]/g, '')} /></div>}
        </div>
      )}
      {children}
    </article>
  );
}

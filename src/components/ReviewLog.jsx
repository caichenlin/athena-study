// AI 審題紀錄：每一輪審了哪些題、哪一項沒過、為什麼
import { QTYPES } from '../lib/qtypes.js';

const Check = ({ v, label }) => (
  <span className={`chk ${v === true ? 'ok' : v === false ? 'bad' : 'na'}`} title={label}>{v === true ? '✓' : v === false ? '✕' : '–'} {label}</span>
);

export default function ReviewLog({ log, reveal, open = false }) {
  if (!log) return null;
  const s = log.stats || {};
  return (
    <details className="disclosure review-log" open={open}>
      <summary>
        🔍 AI 審題紀錄
        <span className="spacer" />
        <span className="badge ok">首輪通過 {s.firstPass}/{s.requested}</span>
        {s.regenerated > 0 && <span className="badge warn">重新生成 {s.regenerated} 題</span>}
        {s.dropped > 0 && <span className="badge bad">移除 {s.dropped} 題</span>}
      </summary>
      <div className="body stack">
        <p className="small muted" style={{ margin: 0 }}>
          每一題生成後，會由第二個 AI 呼叫逐題檢查：<b>是否超出講義範圍</b>、<b>答案是否正確</b>、<b>題意是否清楚</b>、<b>是否與其他題重複</b>。
          不合格的題目帶著審查意見重新生成，最多 2 次；仍不合格就不出這題。
          出題風格：{log.style === 'pastexam' ? '依考古題分析' : '預設風格'}・參考講義 {log.passages?.length || 0} 頁・共花 {s.seconds} 秒。
          {!reveal && ' 題目與答案在交卷後才會顯示。'}
        </p>
        {log.rounds.map((r) => (
          <div key={r.round}>
            <div className="label" style={{ margin: '6px 0' }}>{r.round === 0 ? '第 1 輪：初次生成' : `第 ${r.round + 1} 輪：重新生成第 ${r.items.map((i) => i.slot).join('、')} 題`}{r.model && <span className="mono muted">（審題模型 {r.model}）</span>}</div>
            <div className="review-items">
              {r.items.map((it) => (
                <div key={`${r.round}-${it.slot}`} className={`review-item ${it.verdict}`}>
                  <div className="row" style={{ gap: 8 }}>
                    <span className="mono">#{it.slot}</span>
                    <span className="badge">{QTYPES[it.type]?.short}</span>
                    <span className={`badge ${it.verdict === 'pass' ? 'ok' : 'bad'}`}>{it.verdict === 'pass' ? '通過' : '退回'}</span>
                    <span className="spacer" />
                    <Check v={it.inScope} label="範圍" /><Check v={it.answerCorrect} label="答案" /><Check v={it.clear} label="題意" /><Check v={it.unique} label="不重複" />
                  </div>
                  {reveal && <div className="small" style={{ marginTop: 4 }}>{it.stem}</div>}
                  {it.issues && <div className="small" style={{ marginTop: 4, color: it.verdict === 'pass' ? 'var(--ink-3)' : 'var(--bad)' }}>{it.issues}{it.suggestion ? `　→ ${it.suggestion}` : ''}</div>}
                </div>
              ))}
            </div>
          </div>
        ))}
        {log.dropped?.length > 0 && (
          <div className="notice bad">以下題目重新生成 2 次仍未通過，已從考卷移除：{log.dropped.map((d) => `#${d.slot}（${d.reason}）`).join('；')}</div>
        )}
      </div>
    </details>
  );
}

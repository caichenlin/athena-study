import { useEffect, useState, useCallback } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db.js';
import { buildStudyGuide, generateChapter, isBuilding } from '../lib/features/learn.js';
import { AiButton, Empty, ErrorNote } from './ui.jsx';
import { RichText, SourceList } from './Sources.jsx';

function CardDeck({ cards, chapterTitle }) {
  const [i, setI] = useState(0);
  const [all, setAll] = useState(false);
  const n = cards.length;
  const go = useCallback((d) => setI((x) => Math.min(n - 1, Math.max(0, x + d))), [n]);
  useEffect(() => setI(0), [chapterTitle]);
  useEffect(() => {
    const onKey = (e) => {
      if (all || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.querySelector('.modal')) return;
      if (e.key === 'ArrowRight') go(1);
      if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, all]);

  // 手機左右滑動
  const [touchX, setTouchX] = useState(null);
  const onTouchEnd = (e) => {
    if (touchX == null) return;
    const dx = e.changedTouches[0].clientX - touchX;
    if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
    setTouchX(null);
  };

  if (all) {
    return (
      <>
        <div className="row between" style={{ marginBottom: 12 }}><span className="label">重點卡片（{n}）</span><button className="btn sm" onClick={() => setAll(false)}>一張一張看</button></div>
        <div className="grid cols-2">
          {cards.map((c, k) => (
            <article key={k} className="card flat study-card-mini">
              <div className="eyebrow">{String(k + 1).padStart(2, '0')}</div>
              <h3>{c.title}</h3>
              <RichText text={c.body} query={c.title} />
            </article>
          ))}
        </div>
      </>
    );
  }
  const c = cards[i];
  return (
    <>
      <div className="row between" style={{ marginBottom: 12 }}>
        <span className="label">重點卡片 {i + 1} / {n}</span>
        <button className="btn sm" onClick={() => setAll(true)}>全部展開</button>
      </div>
      <div className="deck" onTouchStart={(e) => setTouchX(e.touches[0].clientX)} onTouchEnd={onTouchEnd}>
        <article className="study-card" key={`${chapterTitle}-${i}`} aria-live="polite">
          <div className="study-card-num">{String(i + 1).padStart(2, '0')}</div>
          <h3 className="study-card-title">{c.title}</h3>
          <RichText text={c.body} query={c.title} />
        </article>
      </div>
      <div className="row" style={{ justifyContent: 'center', marginTop: 14, gap: 14 }}>
        <button className="btn icon" onClick={() => go(-1)} disabled={i === 0} aria-label="上一張">‹</button>
        <div className="dots">{cards.map((_, k) => <button key={k} className={`dot ${k === i ? 'on' : ''}`} onClick={() => setI(k)} aria-label={`第 ${k + 1} 張`} />)}</div>
        <button className="btn icon" onClick={() => go(1)} disabled={i === n - 1} aria-label="下一張">›</button>
      </div>
      <p className="hint" style={{ textAlign: 'center', marginTop: 6 }}>可用鍵盤 ← → 或在手機上左右滑動翻頁</p>
    </>
  );
}

function ChapterView({ ch, subjectId }) {
  if (ch.status === 'generating' || ch.status === 'pending') {
    return <div className="card"><div className="row"><span className="spinner" />{ch.status === 'pending' ? '排隊中…' : `AI 正在整理「${ch.title}」…`}</div></div>;
  }
  if (ch.status === 'error') {
    return (
      <div className="card stack">
        <ErrorNote error={`這章整理失敗：${ch.error}`} />
        <div><AiButton className="btn" onClick={() => generateChapter(subjectId, ch)}>重試這一章</AiButton></div>
      </div>
    );
  }
  const pages = ch.chunkIds.map((id) => +id.match(/_p(\d+)$/)[1]);
  return (
    <div className="stack" style={{ gap: 24 }}>
      <div>
        <div className="eyebrow">Chapter {ch.order}</div>
        <h2 style={{ marginBottom: 6 }}>{ch.title}</h2>
        <div className="row small muted" style={{ gap: 8, marginBottom: 10 }}>
          <span>講義 p.{Math.min(...pages)}–{Math.max(...pages)}・{ch.chunkIds.length} 頁</span>
          <SourceList ids={[ch.chunkIds[0]]} />
        </div>
        <RichText text={ch.overview} className="lead" />
      </div>
      <CardDeck cards={ch.cards || []} chapterTitle={ch.title} />
      <div className="grid cols-2" style={{ alignItems: 'start' }}>
        <section className="card">
          <h3>關鍵名詞</h3>
          <dl className="terms">
            {(ch.terms || []).map((t, k) => (
              <div key={k} className="term">
                <dt>{t.term}</dt>
                <dd><RichText as="span" text={`${t.definition} ${t.ref || ''}`} query={t.term} /></dd>
              </div>
            ))}
          </dl>
        </section>
        <section className="card tips-card">
          <h3>⚑ 容易考</h3>
          <ul className="tips">
            {(ch.tips || []).map((t, k) => (
              <li key={k}>
                <strong>{t.tip}</strong>
                <div className="small muted"><RichText as="span" text={`${t.why} ${t.ref || ''}`} query={t.tip} /></div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

export default function LearnTab({ subject }) {
  const chapters = useLiveQuery(() => db.chapters.where('subjectId').equals(subject.id).sortBy('order'), [subject.id]);
  const lectureCount = useLiveQuery(() => db.materials.where('subjectId').equals(subject.id).filter((m) => m.kind === 'lecture' && m.status === 'ready').count(), [subject.id]);
  const [sel, setSel] = useState(0);
  const [step, setStep] = useState(null);
  const [err, setErr] = useState(null);
  const busy = Boolean(step) || isBuilding(subject.id);

  const build = async () => {
    setErr(null);
    try { await buildStudyGuide(subject.id, { onStep: setStep }); setSel(0); } catch (e) { setErr(e.message); } finally { setStep(null); }
  };

  if (chapters === undefined) return <span className="spinner" />;
  if (!chapters.length) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: '48px 20px' }}>
        <div className="eyebrow">Quick study</div>
        <h2>讓 AI 幫你把講義整理成重點</h2>
        <p className="muted" style={{ maxWidth: 520, margin: '0 auto 20px' }}>依內容主題自動分章，每章產生重點卡片、關鍵名詞與「容易考」提示，每一點都附上講義頁碼可以點開對照。</p>
        {lectureCount === 0 ? <p className="notice warn" style={{ display: 'inline-block' }}>請先在「講義與考古題」上傳講義</p> : <AiButton onClick={build} loading={busy}>{step || '開始整理重點'}</AiButton>}
        <div style={{ marginTop: 16 }}><ErrorNote error={err} /></div>
      </div>
    );
  }
  const cur = chapters[Math.min(sel, chapters.length - 1)];
  const doneCount = chapters.filter((c) => c.status === 'ready').length;
  return (
    <div className="learn-layout">
      <aside className="chapter-list">
        <div className="label" style={{ marginBottom: 8 }}>章節（{doneCount}/{chapters.length} 完成）</div>
        {chapters.map((c, k) => (
          <button key={c.id} className={`chapter-item ${k === sel ? 'on' : ''}`} onClick={() => setSel(k)}>
            <span className="num">{String(c.order).padStart(2, '0')}</span>
            <span className="t">{c.title}</span>
            {c.status === 'ready' ? null : c.status === 'error' ? <span className="badge bad">失敗</span> : <span className="spinner" style={{ width: 12, height: 12 }} />}
          </button>
        ))}
        <div className="divider" />
        <AiButton className="btn sm" onClick={build} loading={busy}>{step ? '整理中…' : '重新整理全部'}</AiButton>
        {step && <div className="hint" style={{ marginTop: 6 }}>{step}</div>}
        <ErrorNote error={err} />
      </aside>
      <div style={{ minWidth: 0 }}><ChapterView ch={cur} subjectId={subject.id} key={cur.id} /></div>
    </div>
  );
}


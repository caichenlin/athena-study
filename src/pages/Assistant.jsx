import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, uid } from '../lib/db.js';
import { askAssistant } from '../lib/features/assistant.js';
import { useHasKey } from '../lib/hooks.js';
import { RichText } from '../components/Sources.jsx';
import { IconPlus, IconTool } from '../components/Icons.jsx';
import { startAttempt } from './ExamDetail.jsx';
import { Link } from 'react-router-dom';
import { ErrorNote, GenProgress, Caret, StatueArt } from '../components/ui.jsx';
import { Emblem } from '../components/Brand.jsx';
import { stripLinks } from '../lib/text.js';

const TOOL_LABEL = {
  list_subjects: '列出科目', search_materials: '檢索講義', get_wrong_answers: '查詢錯題', get_chapter_stats: '查詢各章答對率', create_practice_quiz: '建立練習卷',
};
const SUGGESTIONS = ['我統計學哪裡最弱？幫我出 5 題練習', '資料結構我最近錯了哪些題？幫我整理要複習的觀念', '用講義的內容解釋中央極限定理', '環狀佇列怎麼判斷滿和空？'];

function ToolCalls({ trace, live }) {
  if (!trace?.length) return null;
  return (
    <details className="tool-calls" open={live}>
      <summary><span style={{ width: 14, display: 'inline-flex' }}><IconTool /></span> 使用了 {trace.length} 個工具：{trace.map((t) => TOOL_LABEL[t.name] || t.name).join(' → ')}</summary>
      <ol>
        {trace.map((t, i) => (
          <li key={i}>
            <div className="row" style={{ gap: 6 }}>
              <span className="mono tool-name">{t.name}</span>
              {t.pending ? <span className="spinner" style={{ width: 11, height: 11 }} /> : <span className={`badge ${t.ok ? 'ok' : 'bad'}`}>{t.ok ? `${t.ms ?? ''}ms` : '失敗'}</span>}
            </div>
            <div className="mono small muted">{JSON.stringify(t.args)}</div>
            {t.summary && <div className="small">→ {t.summary}</div>}
          </li>
        ))}
      </ol>
    </details>
  );
}

function QuizCard({ quiz }) {
  const nav = useNavigate();
  const exam = useLiveQuery(() => db.exams.get(quiz.examId), [quiz.examId]);
  if (!exam) return <div className="quiz-card muted small">（這份練習卷已被刪除）</div>;
  return (
    <div className="quiz-card">
      <div>
        <div className="eyebrow">Practice quiz</div>
        <strong>{exam.title}</strong>
        <div className="small muted">{exam.questions.length} 題・{exam.config.timeLimit} 分鐘・審題首輪通過 {exam.reviewLog.stats.firstPass}/{exam.reviewLog.stats.requested}</div>
      </div>
      <div className="row" style={{ gap: 6 }}>
        <Link className="btn sm" to={`/app/exam/${exam.id}`}>查看</Link>
        <button className="btn sm primary" onClick={async () => nav(`/app/exam/${exam.id}/take?attempt=${await startAttempt(exam)}`)}>開始練習</button>
      </div>
    </div>
  );
}

export default function Assistant() {
  const hasKey = useHasKey();
  const chats = useLiveQuery(() => db.chats.orderBy('updatedAt').reverse().toArray(), []);
  const [chatId, setChatId] = useState(null);
  const chat = chats?.find((c) => c.id === chatId) || null;
  const [input, setInput] = useState('');
  const [live, setLive] = useState(null); // 進行中的工具呼叫
  const [stream, setStream] = useState(''); // 串流中的回答
  const [progress, setProgress] = useState(null); // 建立練習卷時的出題進度
  const [err, setErr] = useState(null);
  const endRef = useRef(null);
  const scrollRef = useRef(null);
  const ctrl = useRef(null);

  useEffect(() => { if (chatId === null && chats?.length) setChatId(chats[0].id); }, [chats, chatId]);
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [chat?.messages?.length, live?.length]);
  // 串流時：使用者停在底部才自動跟著捲動，往上看舊訊息時不打擾
  useEffect(() => {
    const el = scrollRef.current;
    if (el && stream && el.scrollHeight - el.scrollTop - el.clientHeight < 120) el.scrollTop = el.scrollHeight;
  }, [stream]);

  const send = async (text) => {
    const q = (text ?? input).trim();
    if (!q || live) return;
    setErr(null); setInput('');
    let id = chat?.id;
    const userMsg = { role: 'user', content: q, at: Date.now() };
    if (!id) {
      id = uid('chat_');
      await db.chats.put({ id, title: q.slice(0, 24), messages: [userMsg], updatedAt: Date.now() });
      setChatId(id);
    } else {
      await db.chats.update(id, { messages: [...chat.messages, userMsg], updatedAt: Date.now() });
    }
    const history = [...(chat?.id === id ? chat.messages : []), userMsg];
    setLive([]);
    ctrl.current = new AbortController();
    try {
      const steps = [];
      const res = await askAssistant(history, {
        signal: ctrl.current.signal,
        onEvent: (ev) => {
          if (ev.type === 'delta') { setStream(ev.text); return; }
          if (ev.type === 'progress') { setProgress(ev.text ? ev : null); return; }
          if (ev.type === 'tool_call') { setStream(''); steps.push({ name: ev.name, args: ev.args, pending: true }); }
          if (ev.type === 'tool_result') { setProgress(null); const s = steps.findLast((x) => x.name === ev.name && x.pending); if (s) Object.assign(s, { pending: false, ok: ev.ok, ms: ev.ms }); }
          setLive([...steps]);
        },
      });
      const cur = await db.chats.get(id);
      await db.chats.update(id, { messages: [...cur.messages, { role: 'assistant', content: res.content, trace: res.trace, quiz: res.quiz, at: Date.now() }], updatedAt: Date.now() });
    } catch (e) {
      if (e.name !== 'AbortError') setErr({ error: e, retry: () => send(q) });
    } finally { setLive(null); setStream(''); setProgress(null); ctrl.current = null; }
  };

  const newChat = () => { setChatId(''); setInput(''); setErr(null); };
  const delChat = async (id) => { await db.chats.delete(id); if (id === chatId) setChatId(''); };
  const msgs = chat?.messages || [];

  return (
    <div className="assistant">
      <aside className="chat-list">
        <button className="btn sm primary" onClick={newChat} style={{ width: '100%' }}><IconPlus />新對話</button>
        <div className="stack" style={{ gap: 2, marginTop: 12 }}>
          {chats?.map((c) => (
            <div key={c.id} className={`chat-item ${c.id === chatId ? 'on' : ''}`}>
              <button onClick={() => setChatId(c.id)} title={c.title}>{c.demo && <span className="badge gold" style={{ marginRight: 4 }}>示範</span>}{c.title}</button>
              <button className="x" onClick={() => delChat(c.id)} aria-label={`刪除對話 ${c.title}`}>✕</button>
            </div>
          ))}
        </div>
      </aside>
      <section className="chat-main">
        <div className="chat-scroll" ref={scrollRef}>
          {!msgs.length && (
            <div className="chat-empty">
              <StatueArt n={4} size={96} />
              <div className="eyebrow">Study assistant</div>
              <h1>今天想讀什麼？</h1>
              <p className="muted">助理會自己決定要查講義、查錯題、看各章答對率，或直接幫你出練習卷。每一步用了哪些工具都看得到。</p>
              <div className="suggest">{SUGGESTIONS.map((s) => <button key={s} className="chip" onClick={() => send(s)} disabled={!hasKey}>{s}</button>)}</div>
            </div>
          )}
          {msgs.map((m, i) => (
            <div key={i} className={`msg ${m.role}`}>
              {m.role === 'assistant' && <Emblem size={32} className="avatar" />}
              <div className="bubble">
                {m.role === 'assistant' && <ToolCalls trace={m.trace} />}
                {/* 舊對話存下的內容也過濾一次（修正前可能已存了假連結） */}
                {m.role === 'assistant' ? <RichText text={stripLinks(m.content)} /> : m.content}
                {m.quiz && <QuizCard quiz={m.quiz} />}
              </div>
            </div>
          ))}
          {live && (
            <div className="msg assistant">
              <Emblem size={32} className="avatar" />
              <div className="bubble" aria-live="polite" aria-busy="true">
                <ToolCalls trace={live} live />
                {progress && <GenProgress step={progress} />}
                {stream
                  ? <div className="stream"><RichText text={stripLinks(stream.replace(/\[\[c:[^\]]*\]?\]?/g, ''))} /><Caret /></div>
                  : !progress && <div className="row small muted thinking"><span className="spinner" aria-hidden="true" />{live.length ? (live.at(-1).pending ? `正在${TOOL_LABEL[live.at(-1).name] || live.at(-1).name}…` : '整理答案中…') : '思考中…'}</div>}
              </div>
            </div>
          )}
          <ErrorNote error={err?.error} onRetry={err?.retry} />
          <div ref={endRef} />
        </div>
        <form className="chat-input" onSubmit={(e) => { e.preventDefault(); send(); }}>
          {hasKey ? (
            <>
              <textarea className="textarea" rows={1} placeholder="問問題、查弱點、要求出練習題…（Enter 送出，Shift+Enter 換行）" value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
              {live ? <button type="button" className="btn" onClick={() => ctrl.current?.abort()}>停止</button> : <button className="btn primary" disabled={!input.trim()}>送出</button>}
            </>
          ) : (
            <Link className="btn primary locked" to="/app/settings" style={{ width: '100%' }}>請於設定輸入 API key 才能和助理對話</Link>
          )}
        </form>
      </section>
    </div>
  );
}

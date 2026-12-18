// 出處：[[c:chunkId]] → 可點擊的「檔名 p.5」標籤，點了打開原文段落
import { createContext, useContext, useState, useMemo, Fragment } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db.js';
import { highlightTerms } from '../lib/rag/bm25.js';
import { Modal, Skeleton } from './ui.jsx';

const Ctx = createContext({ open: () => {} });
export const useSource = () => useContext(Ctx);

const pageOf = (id) => +(String(id).match(/_p(\d+)$/)?.[1] || 0);
// 「統計學講義_第1-3章.pptx」→「統計學講義」：取第一個分隔符號前的部分，最多 6 字
const shortName = (n = '') => { const b = n.replace(/\.(pdf|pptx)$/i, '').split(/[_\s]/)[0]; return b.length > 6 ? `${b.slice(0, 5)}…` : b; };

function Highlighted({ text, terms }) {
  if (!terms?.length) return text;
  const re = new RegExp(`(${terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
  return text.split(re).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : <Fragment key={i}>{part}</Fragment>));
}

function SourceModal({ state, onClose, onNav }) {
  // 找不到時 get() 回傳 undefined，和「載入中」分不出來，所以轉成 null
  const chunk = useLiveQuery(() => db.chunks.get(state.id).then((x) => x ?? null), [state.id]);
  const mat = useLiveQuery(() => (chunk ? db.materials.get(chunk.materialId) : undefined), [chunk?.materialId]);
  const terms = useMemo(() => (state.query ? highlightTerms(state.query) : []), [state.query]);
  const go = (d) => chunk && onNav(`${chunk.materialId}_p${chunk.page + d}`);
  return (
    <Modal open onClose={onClose} title="講義原文" wide>
      {chunk === undefined ? <div aria-busy="true" style={{ display: 'grid', gap: 10 }}><Skeleton w="40%" /><Skeleton /><Skeleton /><Skeleton w="75%" /></div> :!chunk ? <p className="muted">找不到這段原文（檔案可能已被刪除）。</p> : (
        <>
          <div className="row between" style={{ marginBottom: 10 }}>
            <div className="row" style={{ gap: 8 }}>
              <span className="badge gold">{mat?.name || '講義'}</span>
              <span className="badge">第 {chunk.page}{mat?.pageCount ? ` / ${mat.pageCount}` : ''} {mat?.fileType === 'pptx' ? '張' : '頁'}</span>
            </div>
            <div className="row" style={{ gap: 6 }}>
              <button className="btn sm" disabled={chunk.page <= 1} onClick={() => go(-1)}>‹ 上一頁</button>
              <button className="btn sm" disabled={mat && chunk.page >= mat.pageCount} onClick={() => go(1)}>下一頁 ›</button>
            </div>
          </div>
          <div className="source-text"><Highlighted text={chunk.text || '（這一頁沒有文字）'} terms={terms} /></div>
        </>
      )}
    </Modal>
  );
}

export function SourceProvider({ children }) {
  const [state, setState] = useState(null);
  const value = useMemo(() => ({ open: (id, query) => setState({ id, query }) }), []);
  return (
    <Ctx.Provider value={value}>
      {children}
      {state && <SourceModal state={state} onClose={() => setState(null)} onNav={(id) => setState((s) => ({ ...s, id }))} />}
    </Ctx.Provider>
  );
}

function useMaterialNames() {
  return useLiveQuery(async () => Object.fromEntries((await db.materials.toArray()).map((m) => [m.id, m.name])), []) || {};
}

export function Cite({ id, names, query }) {
  const { open } = useSource();
  const matId = String(id).replace(/_p\d+$/, '');
  const name = names?.[matId];
  return (
    <button type="button" className="cite" title={`${name || '講義'} 第 ${pageOf(id)} 頁（點擊查看原文）`} onClick={(e) => { e.stopPropagation(); open(id, query); }}>
      {name ? `${shortName(name)} ` : ''}p.{pageOf(id)}
    </button>
  );
}

/** 渲染行內格式：**粗體**、`程式碼`、[[c:id]] 出處 */
function inline(text, names, query, keyBase, seen = new Set()) {
  const out = [];
  const re = /\[\[c:([^\]]+)\]\]|\*\*([^*]+)\*\*|`([^`]+)`/g;
  let last = 0; let m; let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1]) {
      if (!seen.has(m[1])) { seen.add(m[1]); out.push(<Cite key={`${keyBase}-${i++}`} id={m[1]} names={names} query={query} />); }
      else if (typeof out[out.length - 1] === 'string') out[out.length - 1] = out[out.length - 1].trimEnd();
    }
    else if (m[2]) out.push(<strong key={`${keyBase}-${i++}`}>{m[2]}</strong>);
    else if (m[3]) out.push(<code key={`${keyBase}-${i++}`} className="mono" style={{ background: 'var(--marble-2)', padding: '1px 5px', borderRadius: 4 }}>{m[3]}</code>);
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** 簡易富文字：段落、清單（- / • / 1.）、標題（#），以及出處標籤 */
export function RichText({ text, query, className, as: Tag = 'div' }) {
  const names = useMaterialNames();
  if (!text) return null;
  const lines = String(text).split(/\n/);
  const blocks = [];
  const seen = new Set(); // 同一段文字中重複引用同一頁只顯示一次
  let list = null;
  lines.forEach((raw, idx) => {
    const line = raw.trimEnd();
    const li = line.match(/^\s*(?:[-•*]|\d+[.)、])\s+(.*)$/);
    if (li) {
      if (!list) { list = { ordered: /^\s*\d/.test(line), items: [] }; blocks.push(list); }
      list.items.push(inline(li[1], names, query, `l${idx}`, seen));
      return;
    }
    list = null;
    if (!line.trim()) return;
    const h = line.match(/^#{1,4}\s+(.*)$/);
    if (h) blocks.push({ h: inline(h[1], names, query, `h${idx}`, seen) });
    else blocks.push({ p: inline(line, names, query, `p${idx}`, seen) });
  });
  return (
    <Tag className={`rich ${className || ''}`}>
      {blocks.map((b, i) => {
        if (b.items) { const L = b.ordered ? 'ol' : 'ul'; return <L key={i}>{b.items.map((it, j) => <li key={j}>{it}</li>)}</L>; }
        if (b.h) return <h4 key={i}>{b.h}</h4>;
        return <p key={i}>{b.p}</p>;
      })}
    </Tag>
  );
}

/** 只列出引用到的來源（用在卡片下方） */
export function SourceList({ ids, query }) {
  const names = useMaterialNames();
  const uniq = [...new Set(ids || [])];
  if (!uniq.length) return null;
  return <span className="row" style={{ gap: 4, display: 'inline-flex' }}>{uniq.map((id) => <Cite key={id} id={id} names={names} query={query} />)}</span>;
}

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import { useHasKey } from '../lib/hooks.js';
import { getFallback, subscribeFallback } from '../lib/llm/provider.js';
import { prefersReducedMotion } from '../lib/motion.js';

const BASE = import.meta.env.BASE_URL;

export function Modal({ open, onClose, title, children, wide, footer }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const prev = document.activeElement;
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', onKey);
    // 開啟時把焦點移進對話框，關閉後還給原本的按鈕
    requestAnimationFrame(() => ref.current?.querySelector('button, [href], input, select, textarea')?.focus());
    return () => { window.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div ref={ref} className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="btn ghost icon" onClick={onClose} aria-label="關閉">✕</button>
        </div>
        {children}
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function PageHead({ eyebrow, title, desc, back, actions, art }) {
  return (
    <header className={`page-head ${art ? 'with-art' : ''}`}>
      {art && <StatueArt n={art} size={92} className="page-head-art" eager />}
      <div>
        {back && <Link className="back" to={back.to}>← {back.label}</Link>}
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {desc && <p>{desc}</p>}
      </div>
      {actions && <div className="row">{actions}</div>}
    </header>
  );
}

/**
 * 需要 API key 的按鈕。沒有 key 時保留原本的文字並加上鎖頭，點了帶去設定頁；
 * 不再把每個按鈕都換成同一句「請於設定輸入 API key」，使用者才看得出原本是什麼功能。
 */
export function AiButton({ children, loading, className = 'btn primary', disabled, onClick, ...rest }) {
  const hasKey = useHasKey();
  if (!hasKey) {
    return (
      <Link className={`${className} locked`} to="/app/settings" title="需要 API key：點此前往設定" aria-label={`${textOf(children)}（需要 API key，前往設定）`}>
        <LockIcon />{children}
      </Link>
    );
  }
  return (
    <button className={className} disabled={disabled || loading} aria-busy={loading || undefined} onClick={onClick} {...rest}>
      {loading && <span className="spinner" aria-hidden="true" />}
      {children}
    </button>
  );
}
const textOf = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.map(textOf).join('') : c?.props?.children ? textOf(c.props.children) : '');
const LockIcon = () => (
  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
);

/** 一行提示：沒有 key 時，說明鎖頭按鈕的意思（整頁只放一次） */
export function KeyHint() {
  const hasKey = useHasKey();
  if (hasKey) return null;
  return <p className="key-hint"><LockIcon /><span>有鎖頭的按鈕需要 AI 即時生成：<Link to="/app/settings">請於設定輸入 API key</Link>。</span></p>;
}

/**
 * 出題進度：檢索講義 → 生成題目 3/10 → AI 審題 3/10。
 * step = { text, phase, done, total }（createExam 的 onStep 第二個參數），舊的純文字也能顯示。
 */
const PHASES = [['retrieve', '檢索講義'], ['generate', '生成題目'], ['review', 'AI 審題']];
export function GenProgress({ step }) {
  if (!step) return null;
  const info = typeof step === 'string' ? { text: step } : step;
  const cur = PHASES.findIndex(([k]) => k === info.phase);
  return (
    <div className="gen-progress" role="status" aria-live="polite">
      {cur >= 0 && (
        <ol className="gen-steps">
          {PHASES.map(([k, label], i) => (
            <li key={k} className={i < cur ? 'done' : i === cur ? 'on' : ''}>
              <span className="gen-dot" aria-hidden="true">{i < cur ? '✓' : i + 1}</span>
              {label}{i === cur && info.total ? <b> {info.done}/{info.total}</b> : null}
            </li>
          ))}
        </ol>
      )}
      {cur >= 0 && info.total ? <Progress value={(info.done || 0) / info.total} label={info.text} /> : null}
      <div className="gen-text"><span className="spinner" aria-hidden="true" />{info.text}</div>
    </div>
  );
}

/** 串流中的文字：結尾加上閃爍游標，[#3] 這類還沒轉換的出處標記先隱藏 */
export const streamText = (t) => String(t || '').replace(/\[#\d+\]|\[#?\d*$/g, '');
export function Caret() { return <span className="caret" aria-hidden="true" />; }

/** 把技術性錯誤轉成看得懂的中文，並提供重試 */
export function friendlyError(error) {
  const m = String(error?.message ?? error ?? '');
  if (/API key|金鑰|401|403/i.test(m)) return { title: 'API key 無法使用', detail: '請到設定確認金鑰是否正確，或重新貼上一次。', settings: true };
  if (/429|頻繁|額度|quota/i.test(m)) return { title: 'AI 暫時忙不過來', detail: '免費額度每分鐘有上限，等十幾秒再試一次通常就好了。' };
  if (/503|忙碌|overloaded/i.test(m)) return { title: 'AI 服務暫時忙碌', detail: '這是 Google 端的暫時狀況，稍後再試即可。' };
  if (/逾時|timeout/i.test(m)) return { title: 'AI 回應太久', detail: '可能是內容較多或網路較慢，再試一次看看。' };
  if (/連線失敗|network|Failed to fetch/i.test(m)) return { title: '連不上網路', detail: '請確認網路連線後再試。' };
  // 其他錯誤（例如匯入檔格式不對）本身已是給人看的中文訊息，直接當標題
  return { title: m || '發生了一點問題', detail: '' };
}

/** 主模型過載、正在用備援模型時，在畫面角落用小字說明（5 分鐘後自動回到主模型，提示也跟著消失） */
export function FallbackNote({ floating = false }) {
  const fb = useSyncExternalStore(subscribeFallback, getFallback);
  const [, tick] = useState(0);
  // 浮動版（手機）只在剛切換時出現 8 秒；內嵌版（桌機側欄）一直留到 5 分鐘後回主模型
  const end = fb ? (floating ? Math.min(fb.until, fb.since + 8000) : fb.until) : 0;
  useEffect(() => {
    if (!fb) return undefined;
    const t = setTimeout(() => tick((n) => n + 1), Math.max(0, end - Date.now()) + 50);
    return () => clearTimeout(t);
  }, [fb, end]);
  if (!fb || Date.now() > end) return null;
  return (
    // 兩個位置只會顯示其中一個（CSS 依螢幕寬度切換）；display:none 的那個螢幕閱讀器不會念，所以不會播報兩次
    <div className={`fallback-note ${floating ? 'floating' : 'inline'}`} role="status" aria-live="polite">
      <span className="fb-dot" aria-hidden="true" />已改用備援模型 <code>{fb.to}</code>
      <span className="fb-why">{fb.status === 429 ? '主模型額度用完' : '主模型暫時忙碌'}</span>
    </div>
  );
}

export function ErrorNote({ error, onRetry }) {
  if (!error) return null;
  const f = friendlyError(error);
  return (
    <div className="notice bad error-note" role="alert">
      <div>
        <strong>{f.title}</strong>
        {f.detail && <div className="small">{f.detail}</div>}
      </div>
      <div className="row" style={{ gap: 8 }}>
        {f.settings && <Link className="btn sm" to="/app/settings">前往設定</Link>}
        {onRetry && <button className="btn sm" onClick={onRetry}>重試</button>}
      </div>
    </div>
  );
}

/** 小尺寸雕像插圖（App 內頁用，240px WebP，約 15 KB） */
// eager：首屏可見的位置（頁首）要立刻載入——延遲載入會讓它成為很晚才出現的 LCP 元素
export function StatueArt({ n = 1, className = '', size = 120, eager = false }) {
  return (
    <picture className={`statue-art ${className}`}>
      <source type="image/webp" srcSet={`${BASE}assets/statue-${n}-240.webp`} />
      <img src={`${BASE}assets/statue-${n}.png`} alt="" width={size} height={Math.round(size * 1.3)} loading={eager ? 'eager' : 'lazy'} decoding="async" {...(eager ? { fetchpriority: 'high' } : {})} />
    </picture>
  );
}

/** 空狀態：雕像插圖＋一句話＋行動按鈕 */
export function Empty({ statue = 2, mark, title, children, action, compact }) {
  return (
    <div className={`empty ${compact ? 'compact' : ''}`}>
      {mark ? <div className="big" aria-hidden="true">{mark}</div> : <StatueArt n={statue} size={compact ? 72 : 104} />}
      <div className="empty-title">{title}</div>
      {children && <div className="empty-body">{children}</div>}
      {action && <div className="empty-action">{action}</div>}
    </div>
  );
}

export function Progress({ value, label }) {
  const pct = Math.round((value || 0) * 100);
  return <div className="bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label}><span style={{ transform: `scaleX(${pct / 100})` }} /></div>;
}

/** 骨架屏：資料載入時顯示版面輪廓，取代空白或轉圈 */
export function Skeleton({ w = '100%', h = 14, r = 6, style }) {
  return <span className="skel" style={{ width: w, height: h, borderRadius: r, ...style }} aria-hidden="true" />;
}
export function PageSkeleton({ variant = 'list' }) {
  return (
    <div className="page" aria-busy="true" aria-label="載入中">
      <div className="page-head" style={{ display: 'block' }}>
        <Skeleton w={90} h={11} />
        <Skeleton w={220} h={34} style={{ marginTop: 12 }} />
        <Skeleton w="min(520px, 80%)" h={14} style={{ marginTop: 14 }} />
      </div>
      {variant === 'grid' ? (
        <div className="grid cols-3">{[0, 1, 2].map((i) => <div key={i} className="card"><Skeleton w="60%" h={18} /><Skeleton h={12} style={{ marginTop: 14 }} /><Skeleton w="70%" h={12} style={{ marginTop: 8 }} /></div>)}</div>
      ) : (
        <div className="stack">{[0, 1, 2, 3].map((i) => <div key={i} className="card"><Skeleton w="35%" h={12} /><Skeleton w="85%" h={16} style={{ marginTop: 12 }} /></div>)}</div>
      )}
    </div>
  );
}

/** 數字滾動（成績頁）。減少動態時直接顯示結果 */
export function CountUp({ value, duration = 1100, decimals = 0 }) {
  const [shown, setShown] = useState(() => (prefersReducedMotion() ? value : 0));
  useEffect(() => {
    if (prefersReducedMotion()) { setShown(value); return undefined; }
    let raf; const t0 = performance.now();
    const step = (t) => {
      const p = Math.min(1, (t - t0) / duration);
      setShown(value * (1 - (1 - p) ** 3)); // easeOutCubic
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);
  return <>{shown.toFixed(decimals)}</>;
}

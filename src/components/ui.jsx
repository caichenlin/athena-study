import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useHasKey } from '../lib/hooks.js';

export function Modal({ open, onClose, title, children, wide, footer }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="row between" style={{ marginBottom: 14 }}>
          <h2 style={{ margin: 0 }}>{title}</h2>
          <button className="btn ghost icon" onClick={onClose} aria-label="關閉">✕</button>
        </div>
        {children}
        {footer && <div className="row" style={{ justifyContent: 'flex-end', marginTop: 20 }}>{footer}</div>}
      </div>
    </div>
  );
}

export function PageHead({ eyebrow, title, desc, back, actions }) {
  return (
    <header className="page-head">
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

/** 需要 API key 的按鈕：沒 key 時停用並提示 */
export function AiButton({ children, loading, className = 'btn primary', disabled, onClick, ...rest }) {
  const hasKey = useHasKey();
  if (!hasKey) {
    return (
      <Link className={`${className}`} to="/app/settings" aria-disabled="true" title="請於設定輸入 API key" style={{ opacity: 0.6 }}>
        🔒 請於設定輸入 API key
      </Link>
    );
  }
  return (
    <button className={className} disabled={disabled || loading} onClick={onClick} {...rest}>
      {loading && <span className="spinner" />}
      {children}
    </button>
  );
}

export function ErrorNote({ error }) {
  if (!error) return null;
  return <div className="notice bad" role="alert">⚠ {error}</div>;
}

export function Empty({ mark = '∅', title, children }) {
  return (
    <div className="empty">
      <div className="big">{mark}</div>
      <div style={{ fontWeight: 500, color: 'var(--ink-2)' }}>{title}</div>
      {children && <div className="small" style={{ marginTop: 6 }}>{children}</div>}
    </div>
  );
}

export function Progress({ value }) {
  return <div className="bar"><span style={{ width: `${Math.round((value || 0) * 100)}%` }} /></div>;
}

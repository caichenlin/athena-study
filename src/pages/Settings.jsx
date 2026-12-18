import { useRef, useState } from 'react';
import { PageHead, ErrorNote, Modal } from '../components/ui.jsx';
import { useSettings } from '../lib/hooks.js';
import { PROVIDERS, saveSettings, clearSettings } from '../lib/settings.js';
import { listModels, testConnection } from '../lib/llm/provider.js';
import { exportAll, importAll, clearAll } from '../lib/db.js';
import { DEMO_FLAG, seedDemo } from '../demo/seed.js';

function ProviderCard({ id, s, active }) {
  const p = PROVIDERS[id];
  const [key, setKey] = useState(s.keys[id] || '');
  const [show, setShow] = useState(false);
  const [models, setModels] = useState(null);
  const [status, setStatus] = useState(null); // {ok, text}
  const [busy, setBusy] = useState(false);
  const m = s.models[id];
  const options = Array.from(new Set([...(models || p.suggestions), m.main, m.reflect]));

  const saveKey = () => {
    saveSettings({ keys: { ...s.keys, [id]: key.trim() } });
    setStatus({ ok: true, text: key.trim() ? '已儲存在這台裝置的瀏覽器中' : '已清除金鑰' });
  };
  const setModel = (role, value) => saveSettings({ models: { ...s.models, [id]: { ...m, [role]: value } } });

  const test = async () => {
    setBusy(true); setStatus(null);
    try {
      if (key.trim() !== (s.keys[id] || '')) saveSettings({ keys: { ...s.keys, [id]: key.trim() } });
      const r = await testConnection({ provider: id, key, model: m.main });
      let text = `連線成功：${r.model} 回應 ${(r.ms / 1000).toFixed(1)} 秒`;
      try { setModels(await listModels(id, key)); text += '，已更新模型清單'; } catch { /* 清單非必要 */ }
      setStatus({ ok: true, text });
    } catch (e) {
      setStatus({ ok: false, text: e.message });
    } finally { setBusy(false); }
  };

  return (
    <div className="card" style={active ? { borderColor: 'var(--cobalt)', boxShadow: '0 0 0 3px rgba(31,59,214,.08)' } : {}}>
      <div className="row between" style={{ marginBottom: 14 }}>
        <div className="row">
          <h3 style={{ margin: 0 }}>{p.label}</h3>
          {active ? <span className="badge blue">使用中</span> : <button className="btn sm" onClick={() => saveSettings({ provider: id })}>改用這個</button>}
        </div>
        <a className="small" href={p.keyUrl} target="_blank" rel="noreferrer">取得 API key ↗</a>
      </div>
      <div className="stack">
        <div className="field">
          <label htmlFor={`key-${id}`}>API key</label>
          <div className="row" style={{ flexWrap: 'nowrap' }}>
            <input id={`key-${id}`} className="input mono" type={show ? 'text' : 'password'} autoComplete="off" spellCheck="false"
              placeholder={id === 'gemini' ? 'AIza… 或 AQ.…' : 'gsk_…'} value={key} onChange={(e) => setKey(e.target.value)} onBlur={saveKey} />
            <button className="btn sm" type="button" onClick={() => setShow((v) => !v)}>{show ? '隱藏' : '顯示'}</button>
          </div>
        </div>
        <div className="grid cols-2" style={{ gap: 12 }}>
          {[['main', '主模型（出題、講解、批改）'], ['reflect', 'Reflection 審題模型']].map(([role, label]) => (
            <div className="field" key={role}>
              <label>{label}</label>
              <select className="select mono" value={m[role]} onChange={(e) => setModel(role, e.target.value)}>
                {options.map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            </div>
          ))}
        </div>
        <div className="row">
          <button className="btn" onClick={test} disabled={busy || !key.trim()}>{busy && <span className="spinner" />}測試連線</button>
          <button className="btn ghost sm" onClick={() => saveSettings({ models: { ...s.models, [id]: { ...p.defaultModels } } })}>模型恢復預設</button>
        </div>
        {status && <div className={`notice ${status.ok ? 'ok' : 'bad'}`}>{status.text}</div>}
      </div>
    </div>
  );
}

export default function Settings() {
  const s = useSettings();
  const fileRef = useRef(null);
  const [msg, setMsg] = useState(null);
  const [err, setErr] = useState(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const doExport = async () => {
    const data = await exportAll();
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `athena-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    setMsg('已匯出（不包含 API key）');
  };
  const doImport = async (file) => {
    setErr(null); setMsg(null);
    try {
      let data;
      try { data = JSON.parse(await file.text()); } catch { throw new Error('檔案不是有效的 JSON，請選擇 Athena 匯出的備份檔'); }
      if (!data || typeof data !== 'object' || !data.tables) throw new Error('這不是 Athena 的備份檔（找不到資料表）');
      await importAll(data);
      setMsg('匯入完成');
    } catch (e) { setErr(`匯入失敗：${e.message}`); }
  };
  const doClear = async () => {
    await clearAll();
    clearSettings();
    try { localStorage.removeItem(DEMO_FLAG); } catch { /* ignore */ }
    setConfirmClear(false);
    setMsg('已清除所有資料與設定。重新整理後會重新載入示範科目。');
  };

  return (
    <div className="page narrow">
      <PageHead eyebrow="Settings" title="設定" desc="API key 只存在這台裝置的瀏覽器（localStorage），不會上傳到任何伺服器，也不會包含在匯出檔中。" />

      <h2>AI 供應商</h2>
      <div className="stack" style={{ marginBottom: 32 }}>
        {Object.keys(PROVIDERS).map((id) => <ProviderCard key={id} id={id} s={s} active={s.provider === id} />)}
        <p className="hint">預設使用 Gemini。Groq 免費額度較少（每個模型每日約 100 次），適合當備用。</p>
      </div>

      <h2>資料</h2>
      <div className="card stack">
        <div className="row between">
          <div><strong>匯出資料</strong><div className="hint">科目、講義解析結果、考試、錯題、對話紀錄，存成 JSON</div></div>
          <button className="btn" onClick={doExport}>匯出 JSON</button>
        </div>
        <div className="divider" style={{ margin: 0 }} />
        <div className="row between">
          <div><strong>匯入資料</strong><div className="hint">會取代目前所有資料</div></div>
          <button className="btn" onClick={() => fileRef.current?.click()}>選擇檔案…</button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => { if (e.target.files[0]) doImport(e.target.files[0]); e.target.value = ''; }} />
        </div>
        <div className="divider" style={{ margin: 0 }} />
        <div className="row between">
          <div><strong>重新載入示範科目</strong><div className="hint">把「統計學」「資料結構」恢復成原始示範內容（不影響你自己的科目）</div></div>
          <button className="btn" onClick={async () => { await seedDemo({ force: true }); setMsg('示範科目已恢復'); }}>恢復示範</button>
        </div>
        <div className="divider" style={{ margin: 0 }} />
        <div className="row between">
          <div><strong>清除所有資料</strong><div className="hint">刪除所有科目、紀錄與 API key，無法復原</div></div>
          <button className="btn danger" onClick={() => setConfirmClear(true)}>清除…</button>
        </div>
        {msg && <div className="notice ok">{msg}</div>}
        <ErrorNote error={err} />
      </div>

      <Modal open={confirmClear} onClose={() => setConfirmClear(false)} title="確定清除所有資料？"
        footer={<><button className="btn" onClick={() => setConfirmClear(false)}>取消</button><button className="btn primary" style={{ background: 'var(--bad)', borderColor: 'var(--bad)' }} onClick={doClear}>確定清除</button></>}>
        <p>這會刪除所有科目、講義、考試紀錄、錯題本、助理對話，以及儲存的 API key。建議先匯出備份。</p>
      </Modal>
    </div>
  );
}

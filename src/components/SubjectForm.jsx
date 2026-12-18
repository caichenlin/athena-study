import { useState } from 'react';
import { Modal } from './ui.jsx';

export const COLORS = ['#1F3BD6', '#0F7B6C', '#B8913A', '#B3322D', '#6B3FA0', '#C45A1C', '#2F5D8A', '#16161D'];
export const EMBLEMS = ['Σ', 'π', 'λ', '∫', '§', '¶', '$', '⚖', '🧬', '💻', '📈', '🏛', '🧪', '🌏', '✒', '♪'];

export default function SubjectForm({ open, onClose, initial, onSubmit }) {
  const [name, setName] = useState(initial?.name || '');
  const [color, setColor] = useState(initial?.color || COLORS[0]);
  const [emblem, setEmblem] = useState(initial?.emblem || EMBLEMS[0]);
  const [desc, setDesc] = useState(initial?.desc || '');
  const valid = name.trim().length > 0;
  const submit = (e) => { e?.preventDefault(); if (valid) onSubmit({ name: name.trim(), color, emblem, desc: desc.trim() }); };
  return (
    <Modal open={open} onClose={onClose} title={initial ? '編輯科目' : '新增科目'}
      footer={<><button className="btn" onClick={onClose}>取消</button><button className="btn primary" disabled={!valid} onClick={submit}>{initial ? '儲存' : '建立科目'}</button></>}>
      <form className="stack" onSubmit={submit}>
        <div className="row" style={{ flexWrap: 'nowrap' }}>
          <div className="subject-emblem" style={{ background: color, flex: 'none' }}>{emblem}</div>
          <div className="field" style={{ flex: 1 }}>
            <label htmlFor="sname">科目名稱</label>
            <input id="sname" className="input" autoFocus maxLength={40} placeholder="例如：統計學、會計學、資料結構" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
        </div>
        <div className="field">
          <label htmlFor="sdesc">說明（選填）</label>
          <input id="sdesc" className="input" maxLength={80} placeholder="例如：大二必修，王老師，期中考 11/5" value={desc} onChange={(e) => setDesc(e.target.value)} />
        </div>
        <div className="field">
          <span className="label">顏色</span>
          <div className="row" style={{ gap: 8 }}>
            {COLORS.map((c) => <button type="button" key={c} className={`color-dot ${c === color ? 'on' : ''}`} style={{ background: c }} onClick={() => setColor(c)} aria-label={`顏色 ${c}`} />)}
          </div>
        </div>
        <div className="field">
          <span className="label">代表符號</span>
          <div className="row" style={{ gap: 6 }}>
            {EMBLEMS.map((e) => <button type="button" key={e} className={`emoji-pick ${e === emblem ? 'on' : ''}`} onClick={() => setEmblem(e)}>{e}</button>)}
          </div>
        </div>
      </form>
    </Modal>
  );
}

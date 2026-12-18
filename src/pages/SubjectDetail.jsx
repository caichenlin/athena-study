import { useRef, useState } from 'react';
import { Link, useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, deleteSubjectCascade, deleteMaterialCascade } from '../lib/db.js';
import { addMaterial, ACCEPT } from '../lib/parse/index.js';
import { PageHead, Empty, Modal, Progress, PageSkeleton } from '../components/ui.jsx';
import SubjectForm from '../components/SubjectForm.jsx';
import { IconEdit, IconTrash, IconUpload } from '../components/Icons.jsx';
import LearnTab from '../components/LearnTab.jsx';
import StyleTab from '../components/StyleTab.jsx';

const fmtSize = (b) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

function Dropzone({ onFiles, label }) {
  const ref = useRef(null);
  const [over, setOver] = useState(false);
  return (
    <div className={`dropzone ${over ? 'over' : ''}`} role="button" tabIndex={0}
      onClick={() => ref.current?.click()}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && ref.current?.click()}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); onFiles([...e.dataTransfer.files]); }}>
      <div style={{ color: 'var(--cobalt)', width: 28, margin: '0 auto 6px' }}><IconUpload /></div>
      <div><strong>點擊選擇</strong>或把檔案拖曳到這裡</div>
      <div className="hint">{label}・PDF / PPTX，可一次多選</div>
      <input ref={ref} type="file" accept={ACCEPT} multiple hidden onChange={(e) => { onFiles([...e.target.files]); e.target.value = ''; }} />
    </div>
  );
}

function PagePreview({ material, onClose }) {
  const [page, setPage] = useState(1);
  const chunk = useLiveQuery(() => db.chunks.where('[materialId+page]').equals([material.id, page]).first(), [material.id, page]);
  return (
    <Modal open onClose={onClose} title={material.name} wide>
      <div className="row between" style={{ marginBottom: 10 }}>
        <span className="badge">第 {page} / {material.pageCount} {material.fileType === 'pptx' ? '張投影片' : '頁'}</span>
        <div className="row">
          <button className="btn sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>上一頁</button>
          <button className="btn sm" disabled={page >= material.pageCount} onClick={() => setPage((p) => p + 1)}>下一頁</button>
        </div>
      </div>
      <div className="source-text">{chunk ? (chunk.text || <span className="muted">（這一頁沒有文字）</span>) : '…'}</div>
    </Modal>
  );
}

function MaterialRow({ m, onPreview, onDelete }) {
  const pageWord = m.fileType === 'pptx' ? '張投影片' : '頁';
  return (
    <div className="file-row">
      <div className={`file-icon ${m.fileType === 'pptx' ? 'pptx' : 'pdf'}`} aria-hidden="true">{m.fileType === 'pptx' ? 'PPTX' : 'PDF'}</div>
      <div className="file-body">
        <div className="file-name" title={m.name}>{m.name}</div>
        <div className="meta-list small muted">
          {m.status === 'parsing' && <><span className="badge blue"><span className="spinner" style={{ width: 10, height: 10 }} aria-hidden="true" />解析中</span>{m.pageCount > 0 && <span>{Math.round(m.progress * m.pageCount)} / {m.pageCount} {pageWord}</span>}</>}
          {m.status === 'ready' && <><span className="badge ok">✓ 已解析</span><span>{m.pageCount} {pageWord}</span><span>{(m.chars || 0).toLocaleString()} 字</span></>}
          {m.status === 'error' && <span className="badge bad">解析失敗</span>}
          {m.size > 0 && <span>{fmtSize(m.size)}</span>}
        </div>
        {m.status === 'parsing' && m.pageCount > 0 && <div style={{ marginTop: 6, maxWidth: 280 }}><Progress value={m.progress} label={`${m.name} 解析進度`} /></div>}
        {m.status === 'error' && <div className="small" style={{ color: 'var(--bad)', marginTop: 4 }}>{m.error}</div>}
        {m.warning && <div className="small" style={{ color: 'var(--warn)', marginTop: 4 }}>⚠ {m.warning}</div>}
      </div>
      <div className="file-actions">
        {m.status === 'ready' && <button className="btn sm" onClick={() => onPreview(m)}>查看內容</button>}
        <button className="btn sm ghost danger icon" onClick={() => onDelete(m)} aria-label={`刪除 ${m.name}`} title="刪除"><IconTrash /></button>
      </div>
    </div>
  );
}

function MaterialsTab({ subject }) {
  const mats = useLiveQuery(() => db.materials.where('subjectId').equals(subject.id).sortBy('createdAt'), [subject.id]);
  const [preview, setPreview] = useState(null);
  const [del, setDel] = useState(null);
  const upload = (kind) => (files) => files.forEach((f) => addMaterial(subject.id, f, kind));
  const lectures = mats?.filter((m) => m.kind === 'lecture') || [];
  const exams = mats?.filter((m) => m.kind === 'pastexam') || [];

  return (
    <>
      <div className="grid cols-2" style={{ alignItems: 'start' }}>
        <section className="card">
          <div className="row between"><h2 className="card-title">講義</h2><span className="badge">{lectures.length} 份</span></div>
          <p className="small muted">老師的上課投影片或講義，用來整理重點與出題。</p>
          <Dropzone onFiles={upload('lecture')} label="上傳講義" />
          <div style={{ marginTop: 8 }}>
            {lectures.map((m) => <MaterialRow key={m.id} m={m} onPreview={setPreview} onDelete={setDel} />)}
          </div>
        </section>
        <section className="card">
          <div className="row between"><h2 className="card-title">考古題</h2><span className="badge">{exams.length} 份</span></div>
          <p className="small muted">選填。上傳後 AI 會分析題型與出題風格，之後出題會模仿它。</p>
          <Dropzone onFiles={upload('pastexam')} label="上傳考古題" />
          <div style={{ marginTop: 8 }}>
            {exams.map((m) => <MaterialRow key={m.id} m={m} onPreview={setPreview} onDelete={setDel} />)}
          </div>
        </section>
      </div>
      {preview && <PagePreview material={preview} onClose={() => setPreview(null)} />}
      <Modal open={!!del} onClose={() => setDel(null)} title="刪除檔案？"
        footer={<><button className="btn" onClick={() => setDel(null)}>取消</button><button className="btn danger" onClick={async () => { await deleteMaterialCascade(del.id); setDel(null); }}>刪除</button></>}>
        <p>「{del?.name}」與它的解析內容會被刪除。已產生的重點與考題不受影響。</p>
      </Modal>
    </>
  );
}

const TABS = [
  { id: 'materials', label: '講義與考古題' },
  { id: 'learn', label: '快速學習' },
  { id: 'style', label: '出題風格' },
];

export default function SubjectDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const tab = TABS.some((t) => t.id === sp.get('tab')) ? sp.get('tab') : 'materials';
  // 找不到時回傳 null（之前回傳 undefined，畫面會永遠停在轉圈）
  const subject = useLiveQuery(() => db.subjects.get(id).then((s) => s ?? null), [id]);
  const [edit, setEdit] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);

  if (subject === undefined) return <PageSkeleton />;
  if (!subject) return <div className="page"><Empty statue={2} title="找不到這個科目" action={<Link className="btn primary" to="/app/subjects">回到所有科目</Link>}>它可能已經被刪除，或網址不完整。</Empty></div>;

  return (
    <div className="page">
      <PageHead back={{ to: '/app/subjects', label: '所有科目' }} eyebrow={subject.demo ? 'Demo subject' : 'Subject'}
        title={<span className="row" style={{ gap: 14 }}><span className="subject-emblem" style={{ background: subject.color, width: 40, height: 40, fontSize: 20 }}>{subject.emblem}</span>{subject.name}</span>}
        desc={subject.desc}
        actions={<>
          <button className="btn sm" onClick={() => setEdit(true)}><IconEdit />編輯</button>
          <button className="btn sm danger" onClick={() => setConfirmDel(true)}><IconTrash />刪除</button>
        </>} />
      <div className="tabs" role="tablist" aria-label="科目內容">
        {TABS.map((t) => <button key={t.id} role="tab" aria-selected={tab === t.id} className={`tab ${tab === t.id ? 'on' : ''}`} onClick={() => setSp({ tab: t.id }, { replace: true })}>{t.label}</button>)}
      </div>
      <div className="tab-panel" key={tab}>
      {tab === 'materials' && <MaterialsTab subject={subject} />}
      {tab === 'learn' && <LearnTab subject={subject} />}
      {tab === 'style' && <StyleTab subject={subject} />}
      </div>

      {edit && <SubjectForm open initial={subject} onClose={() => setEdit(false)} onSubmit={async (d) => { await db.subjects.update(id, d); setEdit(false); }} />}
      <Modal open={confirmDel} onClose={() => setConfirmDel(false)} title={`刪除「${subject.name}」？`}
        footer={<><button className="btn" onClick={() => setConfirmDel(false)}>取消</button><button className="btn danger solid" onClick={async () => { await deleteSubjectCascade(id); nav('/app/subjects'); }}>永久刪除</button></>}>
        <p>這個科目的講義、重點、考試紀錄與錯題都會一起刪除，無法復原。</p>
      </Modal>
    </div>
  );
}

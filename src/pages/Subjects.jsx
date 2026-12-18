import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, uid } from '../lib/db.js';
import { PageHead, Empty, Skeleton } from '../components/ui.jsx';
import SubjectForm from '../components/SubjectForm.jsx';
import { IconPlus } from '../components/Icons.jsx';

export default function Subjects() {
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const subjects = useLiveQuery(() => db.subjects.orderBy('createdAt').toArray(), []);
  const counts = useLiveQuery(async () => {
    const mats = await db.materials.toArray();
    const ch = await db.chapters.toArray();
    const out = {};
    for (const m of mats) { out[m.subjectId] ??= { files: 0, pages: 0, chapters: 0 }; out[m.subjectId].files++; out[m.subjectId].pages += m.pageCount || 0; }
    for (const c of ch) { out[c.subjectId] ??= { files: 0, pages: 0, chapters: 0 }; out[c.subjectId].chapters++; }
    return out;
  }, []);

  const create = async (data) => {
    const id = uid('s_');
    await db.subjects.put({ id, ...data, createdAt: Date.now() });
    setOpen(false);
    nav(`/app/subjects/${id}`);
  };

  return (
    <div className="page">
      <PageHead eyebrow="Subjects" title="科目" desc="每個科目放自己的講義與考古題，Athena 會依內容整理重點、出題。"
        actions={<button className="btn primary" onClick={() => setOpen(true)}><IconPlus />新增科目</button>} />
      {!subjects && <div className="grid cols-3">{[0, 1].map((k) => <div key={k} className="card" style={{ minHeight: 190 }}><Skeleton w={46} h={46} r={12} /><Skeleton w="50%" h={20} style={{ marginTop: 14 }} /><Skeleton w="80%" h={12} style={{ marginTop: 10 }} /></div>)}</div>}
      {subjects && subjects.length === 0 && (
        <Empty statue={1} title="還沒有科目" action={<button className="btn primary" onClick={() => setOpen(true)}><IconPlus />新增第一個科目</button>}>新增一個科目，然後上傳老師的 PDF 或 PPTX 講義，Athena 會幫你整理重點、出模擬考。</Empty>
      )}
      {subjects?.length > 0 && (
        <div className="grid cols-3">
          {subjects.map((s) => {
            const c = counts?.[s.id] || { files: 0, pages: 0, chapters: 0 };
            return (
              <Link key={s.id} to={`/app/subjects/${s.id}`} className="card hover subject-card">
                <span className="swatch" style={{ background: s.color }} aria-hidden="true" />
                <div className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
                  <div className="subject-emblem" style={{ background: s.color }} aria-hidden="true">{s.emblem}</div>
                  <div style={{ minWidth: 0 }}>
                    <h3 style={{ margin: 0 }}>{s.name}</h3>
                    {s.demo && <span className="badge gold" style={{ marginTop: 4 }}>示範科目</span>}
                  </div>
                </div>
                {s.desc && <p className="subject-desc">{s.desc.replace(/^示範科目・/, '')}</p>}
                <dl className="subject-stats">
                  <div><dt>檔案</dt><dd>{c.files}</dd></div>
                  <div><dt>頁數</dt><dd>{c.pages}</dd></div>
                  <div><dt>章節</dt><dd>{c.chapters || '—'}</dd></div>
                </dl>
              </Link>
            );
          })}
          <button type="button" className="card add-card" onClick={() => setOpen(true)}>
            <span className="add-card-plus" aria-hidden="true"><IconPlus /></span>
            <span>新增科目</span>
            <span className="small muted">上傳講義後就能開始</span>
          </button>
        </div>
      )}
      {open && <SubjectForm open onClose={() => setOpen(false)} onSubmit={create} />}
    </div>
  );
}

import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, uid } from '../lib/db.js';
import { PageHead, Empty } from '../components/ui.jsx';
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
      {subjects && subjects.length === 0 && (
        <Empty mark="Σ" title="還沒有科目">新增一個科目，然後上傳老師的 PDF 或 PPTX 講義。</Empty>
      )}
      <div className="grid cols-3">
        {subjects?.map((s) => {
          const c = counts?.[s.id] || { files: 0, pages: 0, chapters: 0 };
          return (
            <Link key={s.id} to={`/app/subjects/${s.id}`} className="card hover subject-card">
              <span className="swatch" style={{ background: s.color }} />
              <div className="row" style={{ flexWrap: 'nowrap' }}>
                <div className="subject-emblem" style={{ background: s.color }}>{s.emblem}</div>
                <div style={{ minWidth: 0 }}>
                  <h3 style={{ margin: 0 }}>{s.name}</h3>
                  {s.desc && <div className="small muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.desc}</div>}
                </div>
              </div>
              <div className="meta">
                {s.demo && <span className="badge gold">示範</span>}
                <span className="badge">{c.files} 份檔案</span>
                <span className="badge">{c.pages} 頁</span>
                {c.chapters > 0 && <span className="badge blue">{c.chapters} 章</span>}
              </div>
            </Link>
          );
        })}
      </div>
      {open && <SubjectForm open onClose={() => setOpen(false)} onSubmit={create} />}
    </div>
  );
}

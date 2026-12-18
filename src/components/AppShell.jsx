// App 外殼：第一次進入 App 時寫入示範資料（原本在 main.jsx，會拖慢首頁），之後才顯示內頁。
import { useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { seedDemo } from '../demo/seed.js';
import { SourceProvider } from './Sources.jsx';
import { PageSkeleton } from './ui.jsx';

let seeding = null;
const ensureSeeded = () => (seeding ??= seedDemo().catch((e) => console.error('示範資料載入失敗', e)));

export default function AppShell() {
  const [ready, setReady] = useState(false);
  useEffect(() => { let alive = true; ensureSeeded().finally(() => alive && setReady(true)); return () => { alive = false; }; }, []);
  if (!ready) return <div className="app-boot"><PageSkeleton variant="grid" /></div>;
  return <SourceProvider><Outlet /></SourceProvider>;
}

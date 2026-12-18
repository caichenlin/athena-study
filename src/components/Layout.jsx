import { Suspense } from 'react';
import { NavLink, Outlet, Link, useLocation } from 'react-router-dom';
import { IconHome, IconBook, IconExam, IconWrong, IconChat, IconGear } from './Icons.jsx';
import { useSettings } from '../lib/hooks.js';
import { PROVIDERS, hasApiKey } from '../lib/settings.js';
import { PageSkeleton, FallbackNote } from './ui.jsx';

const NAV = [
  { to: '/app', label: '儀表板', icon: IconHome, end: true },
  { to: '/app/subjects', label: '科目', icon: IconBook },
  { to: '/app/exam', label: '模擬考', icon: IconExam },
  { to: '/app/wrongs', label: '錯題本', icon: IconWrong },
  { to: '/app/assistant', label: '學習助理', icon: IconChat },
  { to: '/app/settings', label: '設定', icon: IconGear },
];

const skeletonFor = (path) => (/\/app\/?$|subjects\/?$/.test(path) ? 'grid' : 'list');

export default function Layout() {
  const s = useSettings();
  const keyOn = hasApiKey(s);
  const { pathname } = useLocation();
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">跳到主要內容</a>
      <aside className="sidenav">
        <Link to="/" className="brand" title="回到首頁">
          <span className="brand-mark" aria-hidden="true">A</span>
          <span><span className="brand-name">Athena</span><span className="brand-sub">AI 讀書夥伴</span></span>
        </Link>
        <nav aria-label="主選單">
          {NAV.map(({ to, label, icon: I, end }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => `navlink ${isActive ? 'active' : ''}`}>
              <I aria-hidden="true" /><span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidenav-foot">
          <div><span className={`key-dot ${keyOn ? 'on' : ''}`} />{keyOn ? `${PROVIDERS[s.provider].label.replace('（備用）', '')} 已連線` : '尚未設定 API key'}</div>
          {keyOn && <div className="mono" style={{ marginTop: 4, fontSize: 11 }}>{s.models[s.provider].main}</div>}
          {/* 桌機：備援提示放在這裡（側欄底部，本來就是顯示模型的地方，不擋內容） */}
          <FallbackNote />
        </div>
      </aside>
      <main className="main" id="main" tabIndex={-1}>
        {!keyOn && (
          <div className="demo-banner">
            <span>示範模式：可瀏覽內建科目的完整流程。要上傳自己的講義、即時出題，請先<Link to="/app/settings">設定 API key</Link>。</span>
          </div>
        )}
        {/* 切頁：側邊欄不動，只有內容區淡入（key 讓每次換頁重新播放 180ms 轉場）；頁面 chunk 載入中顯示骨架屏 */}
        <div className="page-enter" key={pathname}>
          <Suspense fallback={<PageSkeleton variant={skeletonFor(pathname)} />}>
            <Outlet />
          </Suspense>
        </div>
        {/* 手機：側欄底部隱藏，改在畫面頂端浮出 */}
        <FallbackNote floating />
      </main>
    </div>
  );
}

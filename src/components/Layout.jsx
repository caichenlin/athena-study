import { Suspense, useEffect, useState } from 'react';
import { NavLink, Outlet, Link, useLocation } from 'react-router-dom';
import { IconHome, IconBook, IconExam, IconWrong, IconChat, IconGear } from './Icons.jsx';
import { useSettings } from '../lib/hooks.js';
import { PROVIDERS, hasApiKey } from '../lib/settings.js';
import { PageSkeleton, FallbackNote } from './ui.jsx';
import Brand, { Emblem } from './Brand.jsx';

const NAV = [
  { to: '/app', label: '儀表板', icon: IconHome, end: true },
  { to: '/app/subjects', label: '科目', icon: IconBook },
  { to: '/app/exam', label: '模擬考', icon: IconExam },
  { to: '/app/wrongs', label: '錯題本', icon: IconWrong },
  { to: '/app/assistant', label: '學習助理', icon: IconChat },
  { to: '/app/settings', label: '設定', icon: IconGear },
];

/**
 * 手機版頂部列（只在 ≤860px 顯示，桌機有側邊欄）：徽章＋Athena。
 * sticky 佔自己的位置，不會永久蓋住內容；往下捲超過 56px 就收起，往上捲立刻出現。
 */
function MobileTopBar() {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const y = window.scrollY;
        const d = y - last;
        if (y < 56) setHidden(false);
        else if (d > 6) setHidden(true);
        else if (d < -6) setHidden(false);
        if (Math.abs(d) > 6 || y < 56) last = y;
        ticking = false;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  return (
    <header className={`m-topbar ${hidden ? 'hide' : ''}`}>
      <Link to="/" className="m-brand" aria-label="Athena，回到首頁">
        <Emblem size={28} />
        <span className="brand-name">Athena</span>
      </Link>
    </header>
  );
}

const skeletonFor = (path) => (/\/app\/?$|subjects\/?$/.test(path) ? 'grid' : 'list');

export default function Layout() {
  const s = useSettings();
  const keyOn = hasApiKey(s);
  const { pathname } = useLocation();
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">跳到主要內容</a>
      <aside className="sidenav">
        <Link to="/" className="brand" title="回到首頁" aria-label="Athena AI 讀書夥伴，回到首頁">
          <Brand />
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
        <MobileTopBar />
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

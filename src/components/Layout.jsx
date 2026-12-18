import { NavLink, Outlet, Link } from 'react-router-dom';
import { IconHome, IconBook, IconExam, IconWrong, IconChat, IconGear } from './Icons.jsx';
import { useSettings } from '../lib/hooks.js';
import { PROVIDERS, hasApiKey } from '../lib/settings.js';
import { SourceProvider } from './Sources.jsx';

const NAV = [
  { to: '/app', label: '儀表板', icon: IconHome, end: true },
  { to: '/app/subjects', label: '科目', icon: IconBook },
  { to: '/app/exam', label: '模擬考', icon: IconExam },
  { to: '/app/wrongs', label: '錯題本', icon: IconWrong },
  { to: '/app/assistant', label: '學習助理', icon: IconChat },
  { to: '/app/settings', label: '設定', icon: IconGear },
];

export default function Layout() {
  const s = useSettings();
  const keyOn = hasApiKey(s);
  return (
    <SourceProvider>
    <div className="app-shell">
      <aside className="sidenav">
        <Link to="/" className="brand" title="回到首頁">
          <span className="brand-mark">A</span>
          <span><div className="brand-name">Athena</div><div className="brand-sub">AI 讀書夥伴</div></span>
        </Link>
        <nav aria-label="主選單">
          {NAV.map(({ to, label, icon: I, end }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => `navlink ${isActive ? 'active' : ''}`}>
              <I />{label}
            </NavLink>
          ))}
        </nav>
        <div className="sidenav-foot">
          <div><span className={`key-dot ${keyOn ? 'on' : ''}`} />{keyOn ? `${PROVIDERS[s.provider].label.replace('（備用）', '')} 已連線` : '尚未設定 API key'}</div>
          {keyOn && <div className="mono" style={{ marginTop: 4, fontSize: 11 }}>{s.models[s.provider].main}</div>}
        </div>
      </aside>
      <main className="main">
        {!keyOn && (
          <div className="demo-banner">
            <span>👁 示範模式：可瀏覽內建科目的完整流程。要上傳自己的講義、即時出題，請先<Link to="/app/settings">設定 API key</Link>。</span>
          </div>
        )}
        <Outlet />
      </main>
    </div>
    </SourceProvider>
  );
}

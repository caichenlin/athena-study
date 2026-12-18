import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import { lazy, Suspense } from 'react';

// 路由層級 code splitting：首頁只下載首頁（含 GSAP / Lenis）；
// App 外殼（Dexie、示範資料、側邊欄）與每一頁都是獨立的 chunk，進到該頁才載入。
// pdf.js、JSZip 在上傳時才動態載入；Chart.js 只在儀表板。
const Landing = lazy(() => import('./pages/Landing.jsx'));
const AppShell = lazy(() => import('./components/AppShell.jsx'));
const Layout = lazy(() => import('./components/Layout.jsx'));
const Dashboard = lazy(() => import('./pages/Dashboard.jsx'));
const Subjects = lazy(() => import('./pages/Subjects.jsx'));
const SubjectDetail = lazy(() => import('./pages/SubjectDetail.jsx'));
const ExamHome = lazy(() => import('./pages/ExamHome.jsx'));
const ExamDetail = lazy(() => import('./pages/ExamDetail.jsx'));
const ExamTake = lazy(() => import('./pages/ExamTake.jsx'));
const AttemptResult = lazy(() => import('./pages/AttemptResult.jsx'));
const Wrongs = lazy(() => import('./pages/Wrongs.jsx'));
const Assistant = lazy(() => import('./pages/Assistant.jsx'));
const Settings = lazy(() => import('./pages/Settings.jsx'));

export default function App() {
  return (
    <HashRouter>
      <Suspense fallback={<div className="boot" aria-busy="true" />}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/app" element={<AppShell />}>
            {/* 考試頁不放側邊欄，減少干擾 */}
            <Route path="exam/:id/take" element={<ExamTake />} />
            <Route element={<Layout />}>
              <Route index element={<Dashboard />} />
              <Route path="subjects" element={<Subjects />} />
              <Route path="subjects/:id" element={<SubjectDetail />} />
              <Route path="exam" element={<ExamHome />} />
              <Route path="exam/:id" element={<ExamDetail />} />
              <Route path="attempt/:id" element={<AttemptResult />} />
              <Route path="wrongs" element={<Wrongs />} />
              <Route path="assistant" element={<Assistant />} />
              <Route path="settings" element={<Settings />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </HashRouter>
  );
}

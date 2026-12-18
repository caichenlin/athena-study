import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import { lazy, Suspense } from 'react';
import Layout from './components/Layout.jsx';
import { SourceProvider } from './components/Sources.jsx';
import Settings from './pages/Settings.jsx';
import Subjects from './pages/Subjects.jsx';
import SubjectDetail from './pages/SubjectDetail.jsx';
import ExamHome from './pages/ExamHome.jsx';
import ExamDetail from './pages/ExamDetail.jsx';
import ExamTake from './pages/ExamTake.jsx';
import AttemptResult from './pages/AttemptResult.jsx';
import Wrongs from './pages/Wrongs.jsx';
import Assistant from './pages/Assistant.jsx';

const Landing = lazy(() => import('./pages/Landing.jsx'));
const Dashboard = lazy(() => import('./pages/Dashboard.jsx')); // Chart.js 只在儀表板載入

export default function App() {
  return (
    <HashRouter>
      <Suspense fallback={<div className="empty"><span className="spinner" /></div>}>
        <Routes>
          <Route path="/" element={<Landing />} />
          {/* 考試頁不放側邊欄，減少干擾 */}
          <Route path="/app/exam/:id/take" element={<SourceProvider><ExamTake /></SourceProvider>} />
          <Route path="/app" element={<Layout />}>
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
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </HashRouter>
  );
}

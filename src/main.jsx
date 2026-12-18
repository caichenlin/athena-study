import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import './styles/base.css';
import './styles/app.css';

// 示範資料改由 App 外殼（components/AppShell.jsx）在進入 App 時寫入，首頁不必等待
ReactDOM.createRoot(document.getElementById('root')).render(<App />);

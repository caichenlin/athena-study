import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import { seedDemo } from './demo/seed.js';
import './styles/base.css';
import './styles/app.css';

const root = ReactDOM.createRoot(document.getElementById('root'));
seedDemo()
  .catch((e) => console.error('示範資料載入失敗', e))
  .finally(() => root.render(<App />));

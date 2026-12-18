// 雕像圖：優先讀取 public/assets/statue-N.png（換檔即生效），檔案不存在時改畫 SVG 半身像佔位。
import { useState } from 'react';

const BASE = import.meta.env.BASE_URL;

function Placeholder({ n, tone }) {
  const g = `marble-${n}`;
  const dark = tone === 'dark';
  return (
    <svg viewBox="0 0 240 320" className="statue-svg" role="img" aria-label="古典半身像（佔位圖）">
      <defs>
        <linearGradient id={g} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={dark ? '#dfe4ff' : '#ffffff'} />
          <stop offset=".55" stopColor={dark ? '#a9b4ef' : '#e9e4d8'} />
          <stop offset="1" stopColor={dark ? '#5d6bc4' : '#b9b2a2'} />
        </linearGradient>
        <radialGradient id={`${g}-halo`} cx=".5" cy=".38" r=".5">
          <stop offset="0" stopColor="#f3e9cf" stopOpacity={dark ? '.55' : '.9'} />
          <stop offset="1" stopColor="#f3e9cf" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="120" cy="118" r="112" fill={`url(#${g}-halo)`} />
      {/* 月桂冠 */}
      <g fill="none" stroke="#b8913a" strokeWidth="3" strokeLinecap="round" opacity=".9">
        <path d="M78 82 C84 58 100 44 120 42 C140 44 156 58 162 82" />
        {[0, 1, 2, 3, 4].map((i) => <ellipse key={`l${i}`} cx={84 + i * 6} cy={74 - i * 7.5} rx="7" ry="3.2" transform={`rotate(${-60 + i * 12} ${84 + i * 6} ${74 - i * 7.5})`} />)}
        {[0, 1, 2, 3, 4].map((i) => <ellipse key={`r${i}`} cx={156 - i * 6} cy={74 - i * 7.5} rx="7" ry="3.2" transform={`rotate(${60 - i * 12} ${156 - i * 6} ${74 - i * 7.5})`} />)}
      </g>
      {/* 頸、肩（披著長袍） */}
      <path fill={`url(#${g})`} d="M106 150 L104 182 C72 186 44 202 34 238 L28 268 L212 268 L206 238 C196 202 168 186 136 182 L134 150 Z" />
      {/* 頭髮（後方蓬鬆的髮量，垂到頸側） */}
      <path fill={`url(#${g})`} stroke={dark ? '#8d98dc' : '#cfc7b4'} strokeWidth="1.2" d="M120 40 C156 40 172 66 170 98 C169 122 164 146 150 166 C146 150 148 132 152 116 L88 116 C92 132 94 150 90 166 C76 146 71 122 70 98 C68 66 84 40 120 40 Z" />
      {/* 臉：略側的橢圓，帶下巴與鼻樑的細線 */}
      <path fill={`url(#${g})`} d="M120 62 C142 62 153 80 152 104 C151 128 140 148 120 150 C100 148 89 128 88 104 C87 80 98 62 120 62 Z" />
      <g fill="none" stroke={dark ? '#7f8bd6' : '#bfb6a1'} strokeWidth="1.4" strokeLinecap="round" opacity=".9">
        <path d="M112 100 C114 98 118 98 120 100" /><path d="M128 100 C130 98 134 98 136 100" />
        <path d="M124 104 L121 122 L127 123" /><path d="M115 132 C120 135 126 135 131 132" />
      </g>
      {/* 瀏海髮捲 */}
      <g fill={`url(#${g})`} stroke={dark ? '#8d98dc' : '#cfc7b4'} strokeWidth="1.2">
        {[[94, 74], [104, 64], [116, 60], [128, 60], [140, 65], [149, 75]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="8.5" />)}
      </g>
      {/* 衣褶 */}
      <g fill="none" stroke={dark ? '#7f8bd6' : '#c9c1ae'} strokeWidth="1.6" opacity=".8">
        <path d="M70 214 C96 230 126 236 160 220" /><path d="M58 240 C96 256 140 258 184 240" /><path d="M150 186 C140 210 112 236 84 262" />
      </g>
      {/* 底座 */}
      <rect x="40" y="268" width="160" height="16" rx="2" fill={dark ? '#2a3487' : '#d9d2c2'} />
      <rect x="28" y="284" width="184" height="22" rx="2" fill={dark ? '#1d2670' : '#cbc3b0'} />
      <text x="120" y="300" textAnchor="middle" fontFamily="Cormorant Garamond, serif" fontSize="13" letterSpacing="4" fill={dark ? '#c9d0ff' : '#7d7563'}>{['ATHENA', 'SOPHIA', 'MNEME', 'KAIROS'][(n - 1) % 4]}</text>
    </svg>
  );
}

export default function Statue({ n = 1, tone = 'light', className = '' }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className={`statue ${className}`}>
      {failed
        ? <Placeholder n={n} tone={tone} />
        : <img src={`${BASE}assets/statue-${n}.png`} alt="" onError={() => setFailed(true)} draggable="false" />}
    </div>
  );
}

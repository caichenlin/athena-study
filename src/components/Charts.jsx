// 儀表板圖表（Chart.js）。依 dataviz 規範：單一系列用單一色相、細線條、資料端 4px 圓角、
// 實線髮絲格線、及格線為 1.5px 虛線參考線（附名稱與數值）、每張圖都有表格檢視。
import {
  Chart as ChartJS, CategoryScale, LinearScale, BarElement, PointElement, LineElement, Tooltip, Filler,
} from 'chart.js';
import { Bar, Line } from 'react-chartjs-2';
import { prefersReducedMotion } from '../lib/motion.js';

ChartJS.register(CategoryScale, LinearScale, BarElement, PointElement, LineElement, Tooltip, Filler);

// 品牌色：鈷藍（資料）、金（參考線）、大理石灰（格線）。與 base.css 的 CSS 變數同值
const T = {
  mark: '#1F3BD6', markSoft: 'rgba(31,59,214,.55)', wash: 'rgba(31,59,214,.08)', text: '#3c3c48', text2: '#62626e', grid: '#ebe7dd', surface: '#fffdf8',
  ref: '#b8913a', refText: '#7a5c17',
  font: "'Noto Sans TC', system-ui, sans-serif",
};
ChartJS.defaults.font.family = T.font;
ChartJS.defaults.color = T.text2;

const PASS = 60;
// 減少動態時圖表不做進場動畫
const anim = () => (prefersReducedMotion() ? false : { duration: 500, easing: 'easeOutQuart' });

/**
 * 參考線：1.5px 虛線（金色，和品牌的金色細線一致），標籤放在圖表區外側的留白，
 * 不會壓到長條（之前「及格 60」會疊在最後一根長條上）。
 */
const refLine = {
  id: 'refLine',
  afterDatasetsDraw(chart, _args, opts) {
    if (opts?.value == null) return;
    const { ctx, chartArea: a, scales } = chart;
    const horizontal = opts.axis !== 'x';
    const scale = horizontal ? scales.y : scales.x;
    const p = scale.getPixelForValue(opts.value);
    ctx.save();
    ctx.strokeStyle = T.ref; ctx.lineWidth = 1.5; ctx.setLineDash([6, 4]);
    ctx.beginPath();
    if (horizontal) { ctx.moveTo(a.left, p); ctx.lineTo(a.right, p); } else { ctx.moveTo(p, a.top); ctx.lineTo(p, a.bottom); }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = T.refText; ctx.font = `500 11.5px ${T.font}`;
    if (horizontal) {
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(opts.label, a.right + 6, p - 7);
      ctx.fillText(String(opts.value), a.right + 6, p + 8);
    } else {
      ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.fillText(`${opts.label} ${opts.value}`, p, a.top - 4);
    }
    ctx.restore();
  },
};
ChartJS.register(refLine);

/**
 * 自訂 HTML tooltip：紙色底、金色細邊、襯線標題、柔和陰影，和介面其他卡片同一個語彙。
 * （Chart.js 內建 tooltip 畫在 canvas 上，做不出陰影與字體層次）
 */
function htmlTooltip({ chart, tooltip: tt }) {
  const host = chart.canvas.parentNode;
  let el = host.querySelector('.chart-tip');
  if (!el) {
    el = document.createElement('div');
    el.className = 'chart-tip';
    el.setAttribute('aria-hidden', 'true');
    host.appendChild(el);
  }
  if (tt.opacity === 0) { el.style.opacity = '0'; return; }
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const title = (tt.title || []).map(esc).join(' ');
  const lines = (tt.body || []).flatMap((b) => b.lines).map(esc);
  el.innerHTML = `${title ? `<div class="chart-tip-t">${title}</div>` : ''}${lines.map((l, i) => `<div class="${i === 0 ? 'chart-tip-main' : 'chart-tip-sub'}">${l}</div>`).join('')}`;
  const w = el.offsetWidth;
  const x = Math.min(Math.max(tt.caretX, w / 2 + 4), host.clientWidth - w / 2 - 4);
  el.style.opacity = '1';
  el.style.transform = `translate(${x - w / 2}px, ${tt.caretY - el.offsetHeight - 12}px)`;
}
const tooltip = { enabled: false, external: htmlTooltip };
const axisTicks = { color: T.text2, font: { size: 12 } };
const gridOn = { color: T.grid, lineWidth: 1, drawTicks: false };

function TableView({ columns, rows }) {
  return (
    <details className="table-view">
      <summary>以表格檢視</summary>
      <table>
        <thead><tr>{columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j}>{v}</td>)}</tr>)}</tbody>
      </table>
    </details>
  );
}

export function ChapterChart({ chapters }) {
  const rows = chapters.filter((c) => c.chapterId !== '_all' || c.accuracy != null);
  const data = {
    labels: rows.map((c) => c.title),
    datasets: [{
      data: rows.map((c) => c.accuracy ?? 0), backgroundColor: T.mark, maxBarThickness: 22,
      borderRadius: { topRight: 4, bottomRight: 4, topLeft: 0, bottomLeft: 0 }, borderSkipped: false,
    }],
  };
  const height = Math.max(140, rows.length * 44 + 50);
  return (
    <>
      <div className="chart-box" style={{ height }}>
        <Bar data={data} options={{
          indexAxis: 'y', responsive: true, maintainAspectRatio: false, animation: anim(),
          layout: { padding: { top: 20, right: 8 } },
          scales: {
            x: { min: 0, max: 100, grid: gridOn, border: { display: false }, ticks: { ...axisTicks, stepSize: 20, callback: (v) => `${v}%` } },
            y: { grid: { display: false }, border: { color: T.grid }, ticks: { ...axisTicks, color: T.text, font: { size: 13 } } },
          },
          plugins: {
            legend: { display: false },
            tooltip: { ...tooltip, callbacks: { label: (c) => { const r = rows[c.dataIndex]; return r.accuracy == null ? '尚未考過' : [`得分率 ${r.accuracy}%`, `答對 ${r.correct}/${r.questions} 題`, `未掌握錯題 ${r.openWrongs} 題`]; } } },
            refLine: { value: PASS, axis: 'x', label: '及格' },
          },
        }} aria-label="各章節得分率長條圖" role="img" />
      </div>
      <TableView columns={['章節', '得分率', '答對 / 題數', '未掌握錯題']} rows={rows.map((r) => [r.title, r.accuracy == null ? '尚未考過' : `${r.accuracy}%${r.accuracy < PASS ? '（未及格）' : ''}`, `${r.correct}/${r.questions}`, r.openWrongs])} />
    </>
  );
}

export function TrendChart({ trend }) {
  const fmt = (d) => new Date(d).toLocaleDateString('zh-TW', { month: 'numeric', day: 'numeric' });
  const last = trend.length - 1;
  const data = {
    labels: trend.map((t, i) => `#${i + 1} ${fmt(t.date)}`),
    datasets: [{
      data: trend.map((t) => Math.round(t.score)), borderColor: T.mark, backgroundColor: T.wash, fill: true, borderWidth: 2, tension: 0.25,
      pointRadius: trend.map((_, i) => (i === last ? 5 : 4)), pointHoverRadius: 6, pointBackgroundColor: T.mark, pointBorderColor: T.surface, pointBorderWidth: 2, pointHitRadius: 14,
      borderCapStyle: 'round', borderJoinStyle: 'round',
    }],
  };
  return (
    <>
      <div className="chart-box" style={{ height: 220 }}>
        <Line data={data} options={{
          responsive: true, maintainAspectRatio: false, animation: anim(),
          interaction: { mode: 'index', intersect: false },
          layout: { padding: { top: 18, right: 40 } },
          scales: {
            y: { min: 0, max: 100, grid: gridOn, border: { display: false }, ticks: { ...axisTicks, stepSize: 20 } },
            x: { grid: { display: false }, border: { color: T.grid }, ticks: { ...axisTicks, maxRotation: 0, autoSkip: true, maxTicksLimit: 8 } },
          },
          plugins: {
            legend: { display: false },
            tooltip: { ...tooltip, callbacks: { title: (c) => trend[c[0].dataIndex].title, label: (c) => `${c.parsed.y} 分・${new Date(trend[c.dataIndex].date).toLocaleString('zh-TW', { dateStyle: 'short', timeStyle: 'short' })}` } },
            refLine: { value: PASS, axis: 'y', label: '及格' },
          },
        }} aria-label="歷次成績折線圖" role="img" />
      </div>
      <TableView columns={['#', '日期', '考卷', '分數']} rows={trend.map((t, i) => [i + 1, new Date(t.date).toLocaleString('zh-TW', { dateStyle: 'short', timeStyle: 'short' }), t.title, Math.round(t.score)])} />
    </>
  );
}

export function TypeChart({ types }) {
  const data = {
    labels: types.map((t) => t.label),
    datasets: [{ data: types.map((t) => t.accuracy), backgroundColor: T.mark, maxBarThickness: 24, borderRadius: { topLeft: 4, topRight: 4 }, borderSkipped: false }],
  };
  return (
    <>
      <div className="chart-box" style={{ height: 220 }}>
        <Bar data={data} options={{
          responsive: true, maintainAspectRatio: false, animation: anim(),
          layout: { padding: { top: 18, right: 40 } },
          scales: {
            y: { min: 0, max: 100, grid: gridOn, border: { display: false }, ticks: { ...axisTicks, stepSize: 25, callback: (v) => `${v}%` } },
            x: { grid: { display: false }, border: { color: T.grid }, ticks: { ...axisTicks, color: T.text } },
          },
          plugins: {
            legend: { display: false },
            tooltip: { ...tooltip, callbacks: { label: (c) => [`得分率 ${types[c.dataIndex].accuracy}%`, `共 ${types[c.dataIndex].n} 題，答對 ${types[c.dataIndex].correct} 題`] } },
            refLine: { value: PASS, axis: 'y', label: '及格' },
          },
        }} aria-label="各題型得分率長條圖" role="img" />
      </div>
      <TableView columns={['題型', '得分率', '答對 / 題數']} rows={types.map((t) => [t.label, `${t.accuracy}%`, `${t.correct}/${t.n}`])} />
    </>
  );
}

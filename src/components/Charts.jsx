// 儀表板圖表（Chart.js）。依 dataviz 規範：單一系列用單一色相、細線條、資料端 4px 圓角、
// 實線髮絲格線、及格線為 1.5px 虛線參考線（附名稱與數值）、每張圖都有表格檢視。
import {
  Chart as ChartJS, CategoryScale, LinearScale, BarElement, PointElement, LineElement, Tooltip, Filler,
} from 'chart.js';
import { Bar, Line } from 'react-chartjs-2';

ChartJS.register(CategoryScale, LinearScale, BarElement, PointElement, LineElement, Tooltip, Filler);

const T = {
  mark: '#1F3BD6', wash: 'rgba(31,59,214,.10)', text: '#3c3c48', text2: '#6b6b78', grid: '#ebe7dd', surface: '#fffdf8',
  font: "'Noto Sans TC', system-ui, sans-serif",
};
ChartJS.defaults.font.family = T.font;
ChartJS.defaults.color = T.text2;

const PASS = 60;

/** 參考線：1.5px 虛線、次要文字色，線尾標示名稱與數值 */
const refLine = {
  id: 'refLine',
  afterDatasetsDraw(chart, _args, opts) {
    if (opts?.value == null) return;
    const { ctx, chartArea: a, scales } = chart;
    const horizontal = opts.axis !== 'x';
    const scale = horizontal ? scales.y : scales.x;
    const p = scale.getPixelForValue(opts.value);
    ctx.save();
    ctx.strokeStyle = T.text2; ctx.lineWidth = 1.5; ctx.setLineDash([6, 4]);
    ctx.beginPath();
    if (horizontal) { ctx.moveTo(a.left, p); ctx.lineTo(a.right, p); } else { ctx.moveTo(p, a.top); ctx.lineTo(p, a.bottom); }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = T.text2; ctx.font = `12px ${T.font}`;
    if (horizontal) { ctx.textAlign = 'right'; ctx.textBaseline = 'top'; ctx.fillText(`${opts.label} ${opts.value}`, a.right, p + 4); } else { ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillText(`${opts.label} ${opts.value}`, p + 4, a.top - 16 < 0 ? a.top : a.top - 16); }
    ctx.restore();
  },
};
ChartJS.register(refLine);

const tooltip = {
  backgroundColor: '#16161d', titleFont: { family: T.font, weight: '500' }, bodyFont: { family: T.font }, padding: 10, cornerRadius: 8, displayColors: false,
};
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
      <div style={{ height }}>
        <Bar data={data} options={{
          indexAxis: 'y', responsive: true, maintainAspectRatio: false, animation: { duration: 400 },
          layout: { padding: { top: 18, right: 8 } },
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
      <div style={{ height: 240 }}>
        <Line data={data} options={{
          responsive: true, maintainAspectRatio: false, animation: { duration: 400 },
          interaction: { mode: 'index', intersect: false },
          layout: { padding: { top: 18, right: 12 } },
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
      <div style={{ height: 220 }}>
        <Bar data={data} options={{
          responsive: true, maintainAspectRatio: false, animation: { duration: 400 },
          layout: { padding: { top: 18 } },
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

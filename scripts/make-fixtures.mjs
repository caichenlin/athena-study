// 產生測試用的 PPTX（中文）與 PDF（英文，pdf 內嵌中文字型太大，故用 Helvetica）
import fs from 'node:fs';
import JSZip from 'jszip';

const slide = (lines) => `<?xml version="1.0" encoding="UTF-8"?><p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree>${lines.map((l) => `<a:p><a:r><a:t>${l}</a:t></a:r></a:p>`).join('')}</p:spTree></p:cSld></p:sld>`;
const zip = new JSZip();
const slides = [
  ['第三章 機率分配', '隨機變數 X 的期望值 E(X) = Σ x·p(x)'],
  ['二項分配 B(n, p)', '平均數 np，變異數 np(1−p)', '條件：n 次獨立試驗、每次成功機率 p 相同'],
  ['常態分配 N(μ, σ²)', '68–95–99.7 法則', '標準化 Z = (X − μ) / σ'],
];
slides.forEach((s, i) => zip.file(`ppt/slides/slide${i + 1}.xml`, slide(s)));
zip.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>');
fs.writeFileSync('tests/fixtures/機率分配.pptx', await zip.generateAsync({ type: 'nodebuffer' }));

function pdf(pages) {
  const objs = [];
  const add = (s) => { objs.push(s); return objs.length; };
  const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const pagesId = objs.length + 1 + pages.length * 2;
  const kids = [];
  for (const lines of pages) {
    const stream = 'BT /F1 14 Tf 72 720 Td 18 TL ' + lines.map((l) => `(${l.replace(/[()\\]/g, '\\$&')}) Tj T*`).join(' ') + ' ET';
    const c = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${c} 0 R >>`));
  }
  add(`<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`);
  const catalog = add(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
  let out = '%PDF-1.4\n';
  const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return out;
}
fs.writeFileSync('tests/fixtures/sorting-notes.pdf', pdf([
  ['Chapter 4: Sorting', 'Insertion sort is O(n^2) in the worst case.'],
  ['Merge sort: divide and conquer', 'T(n) = 2T(n/2) + O(n) = O(n log n)'],
  ['Quick sort', 'Average O(n log n), worst case O(n^2) with bad pivots.'],
]));
console.log('fixtures written');

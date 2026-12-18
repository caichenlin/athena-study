// PPTX 解析：PPTX 其實是 zip，每張投影片是 ppt/slides/slideN.xml，文字在 <a:t>，段落是 <a:p>。
// 用正規表達式而非 DOMParser，讓同一份程式也能在 Node 測試中執行。
import JSZip from 'jszip';

const decode = (s) => s
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&amp;/g, '&');

export function xmlToText(xml) {
  const paras = xml.split(/<\/a:p>/);
  const lines = [];
  for (const p of paras) {
    const runs = [...p.matchAll(/<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>/g)].map((m) => decode(m[1]));
    const line = runs.join('').trim();
    if (line) lines.push(line);
  }
  return lines.join('\n');
}

/** @returns {Promise<Array<{page:number, text:string}>>} 依投影片順序，page 從 1 開始 */
export async function parsePptx(arrayBuffer) {
  let zip;
  try { zip = await JSZip.loadAsync(arrayBuffer); } catch { throw new Error('檔案損毀或不是有效的 PPTX（無法解壓縮）'); }
  const slideFiles = Object.keys(zip.files)
    .map((name) => ({ name, m: name.match(/^ppt\/slides\/slide(\d+)\.xml$/) }))
    .filter((x) => x.m)
    .sort((a, b) => +a.m[1] - +b.m[1]);
  if (!slideFiles.length) throw new Error('找不到投影片內容，檔案可能不是有效的 PPTX');

  // 依 presentation.xml 的實際播放順序排序（若有）
  let order = null;
  try {
    const pres = await zip.file('ppt/presentation.xml')?.async('string');
    const rels = await zip.file('ppt/_rels/presentation.xml.rels')?.async('string');
    if (pres && rels) {
      const relMap = Object.fromEntries([...rels.matchAll(/<Relationship\b[^>]*>/g)].map((m) => {
        const id = m[0].match(/Id="([^"]+)"/)?.[1];
        const target = m[0].match(/Target="([^"]+)"/)?.[1];
        return [id, target];
      }));
      order = [...pres.matchAll(/<p:sldId\b[^>]*r:id="([^"]+)"/g)]
        .map((m) => relMap[m[1]]?.replace(/^\/?(ppt\/)?/, 'ppt/'))
        .filter(Boolean);
    }
  } catch { order = null; }
  const names = order?.length ? order.filter((n) => zip.file(n)) : slideFiles.map((s) => s.name);

  const pages = [];
  for (let i = 0; i < names.length; i++) {
    const xml = await zip.file(names[i]).async('string');
    let text = xmlToText(xml);
    // 備忘稿（講者備註）常有老師補充，一起收進來
    const num = names[i].match(/slide(\d+)\.xml$/)?.[1];
    const notes = await zip.file(`ppt/notesSlides/notesSlide${num}.xml`)?.async('string');
    if (notes) {
      const nt = xmlToText(notes).split('\n').filter((l) => !/^\d+$/.test(l)).join('\n');
      if (nt.trim()) text += `\n【備註】${nt}`;
    }
    pages.push({ page: i + 1, text });
  }
  return pages;
}

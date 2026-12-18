import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { parsePptx, xmlToText } from '../src/lib/parse/pptx.js';

const slide = (paras) => `<?xml version="1.0"?><p:sld xmlns:a="a" xmlns:p="p"><p:cSld><p:spTree>${paras.map((runs) => `<a:p>${runs.map((r) => `<a:r><a:t>${r}</a:t></a:r>`).join('')}</a:p>`).join('')}</p:spTree></p:cSld></p:sld>`;

export async function makePptx() {
  const zip = new JSZip();
  zip.file('ppt/slides/slide1.xml', slide([['第一章 ', '敘述統計'], ['平均數 &amp; 中位數']]));
  zip.file('ppt/slides/slide2.xml', slide([['標準差 σ = √(Σ(x−μ)²/N)'], ['x &lt; 3']]));
  zip.file('ppt/slides/slide10.xml', slide([['第十張']]));
  zip.file('ppt/notesSlides/notesSlide2.xml', slide([['老師補充：母體 vs 樣本'], ['2']]));
  // 播放順序：slide2 → slide1 → slide10
  zip.file('ppt/presentation.xml', '<p:presentation><p:sldIdLst><p:sldId id="1" r:id="rId3"/><p:sldId id="2" r:id="rId2"/><p:sldId id="3" r:id="rId4"/></p:sldIdLst></p:presentation>');
  zip.file('ppt/_rels/presentation.xml.rels', '<Relationships><Relationship Id="rId2" Target="slides/slide1.xml"/><Relationship Id="rId3" Target="slides/slide2.xml"/><Relationship Id="rId4" Target="slides/slide10.xml"/></Relationships>');
  return zip.generateAsync({ type: 'arraybuffer' });
}

test('xmlToText joins runs per paragraph and decodes entities', () => {
  assert.equal(xmlToText(slide([['A', 'B'], ['C &amp; D']])), 'AB\nC & D');
});

test('parsePptx follows presentation order, numbers pages, includes notes', async () => {
  const pages = await parsePptx(await makePptx());
  assert.equal(pages.length, 3);
  assert.deepEqual(pages.map((p) => p.page), [1, 2, 3]);
  assert.match(pages[0].text, /^標準差/);
  assert.match(pages[0].text, /x < 3/);
  assert.match(pages[0].text, /【備註】老師補充：母體 vs 樣本/);
  assert.doesNotMatch(pages[0].text, /\n2$/); // 備註頁碼數字被濾掉
  assert.equal(pages[1].text, '第一章 敘述統計\n平均數 & 中位數');
  assert.equal(pages[2].text, '第十張');
});

test('parsePptx rejects a zip without slides', async () => {
  const zip = new JSZip(); zip.file('hello.txt', 'x');
  await assert.rejects(parsePptx(await zip.generateAsync({ type: 'arraybuffer' })), /找不到投影片/);
});

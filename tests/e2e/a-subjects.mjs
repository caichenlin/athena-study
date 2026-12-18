import path from 'node:path';
import { launch, BASE, sleep, clickText, waitText } from './helpers.mjs';
import { loadEnv } from '../../scripts/env.mjs';

const fx = (f) => path.resolve('tests/fixtures', f);
const { browser, page, errors } = await launch();
const log = (...a) => console.log('✔', ...a);
try {
  // ---- 設定頁：輸入 key、測試連線 ----
  await page.goto(BASE + '#/app/settings');
  await waitText(page, 'AI 供應商');
  const key = loadEnv().GEMINI_API_KEY;
  await page.type('#key-gemini', key);
  await page.click('h1'); // blur → 存檔
  await clickText(page, '測試連線');
  await page.waitForFunction(() => /連線成功|失敗|無效|忙碌|逾時/.test(document.body.innerText), { timeout: 90000 });
  const status = await page.$eval('.notice', (n) => n.textContent);
  log('settings test connection →', status);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('athena.settings.v1')).keys.gemini.length);
  log('key stored in localStorage, length', stored, '| masked input type =', await page.$eval('#key-gemini', (n) => n.type));

  // ---- A：新增科目 ----
  await page.goto(BASE + '#/app/subjects');
  await waitText(page, '新增科目'); // 頁面改成路由層級分割，chunk 載入後才出現
  await clickText(page, '新增科目');
  await page.type('#sname', '測試統計');
  await page.type('#sdesc', '大二必修');
  await clickText(page, '建立科目');
  await waitText(page, '講義與考古題');
  log('subject created, url', page.url().split('#')[1]);

  // ---- 上傳講義 PPTX + PDF、考古題 PDF ----
  await page.waitForFunction(() => document.querySelectorAll('input[type=file]').length === 2);
  const inputs = await page.$$('input[type=file]');
  await inputs[0].uploadFile(fx('機率分配.pptx'), fx('sorting-notes.pdf'));
  await inputs[1].uploadFile(fx('sorting-notes.pdf'));
  await page.waitForFunction(() => document.querySelectorAll('.badge.ok').length === 3, { timeout: 30000 });
  const rows = await page.$$eval('.file-row', (rs) => rs.map((r) => r.innerText.replace(/\s+/g, ' ').trim()));
  rows.forEach((r) => log('file:', r));

  // ---- 查看內容 ----
  await clickText(page, '查看內容');
  await waitText(page, '第 1 /');
  log('preview p1:', (await page.$eval('.source-text', (n) => n.innerText)).replace(/\n/g, ' | '));
  await clickText(page, '下一頁');
  await sleep(300);
  log('preview p2:', (await page.$eval('.source-text', (n) => n.innerText)).replace(/\n/g, ' | '));
  await page.keyboard.press('Escape');

  // ---- 錯誤檔案 ----
  const fs = await import('node:fs');
  fs.writeFileSync('tests/fixtures/bad.pptx', 'not a zip');
  await (await page.$$('input[type=file]'))[0].uploadFile(fx('bad.pptx'));
  await waitText(page, '解析失敗');
  log('bad file →', await page.$eval('.badge.bad', (n) => n.closest('.file-row').innerText.replace(/\s+/g, ' ')));

  // ---- 重新整理後資料仍在 ----
  await page.reload();
  await waitText(page, '機率分配.pptx');
  log('after reload, files:', await page.$$eval('.file-row', (r) => r.length));

  // ---- 刪除一份檔案 ----
  const delBtns = await page.$$('button[aria-label^="刪除 bad.pptx"]');
  await delBtns[0].click();
  await clickText(page, '刪除', '.modal button');
  await sleep(400);
  log('after delete file, files:', await page.$$eval('.file-row', (r) => r.length));

  // ---- 編輯科目 ----
  await clickText(page, '編輯');
  await page.$eval('#sname', (n) => (n.value = ''));
  await page.click('#sname', { clickCount: 3 });
  await page.keyboard.press('Backspace');
  await page.type('#sname', '統計學（改名）');
  await clickText(page, '儲存', '.modal button');
  await waitText(page, '統計學（改名）');
  log('renamed');

  // ---- 科目列表 ----
  await page.goto(BASE + '#/app/subjects');
  await waitText(page, '統計學（改名）');
  log('list card:', await page.$eval('.subject-card', (n) => n.innerText.replace(/\s+/g, ' ')));
  await page.screenshot({ path: 'tests/e2e/shot-subjects.png' });

  // ---- 刪除科目（cascade）----
  // 示範模式會先建立兩個示範科目，所以要點「這個測試建立的」那張卡片，而不是第一張
  await clickText(page, '統計學（改名）', '.subject-card');
  await waitText(page, '講義與考古題');
  await clickText(page, '刪除', '.page-head button');
  await clickText(page, '永久刪除', '.modal button');
  await page.waitForFunction(() => location.hash.endsWith('/app/subjects') && document.querySelector('.subject-card') && !document.body.innerText.includes('統計學（改名）'), { timeout: 15000 });
  const left = await page.evaluate(() => new Promise((res) => { const r = indexedDB.open('athena'); r.onsuccess = () => { const tx = r.result.transaction(['materials', 'chunks'], 'readonly'); const a = tx.objectStore('materials').count(); const b = tx.objectStore('chunks').count(); tx.oncomplete = () => res({ materials: a.result, chunks: b.result }); }; }));
  log('after cascade delete, remaining rows:', JSON.stringify(left));

  // ---- 手機版 ----
  await page.setViewport({ width: 390, height: 844, isMobile: true });
  await page.goto(BASE + '#/app/subjects');
  await sleep(300);
  const nav = await page.$eval('.sidenav', (n) => { const r = n.getBoundingClientRect(); return { top: Math.round(r.top), h: Math.round(r.height) }; });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  log('mobile bottom nav', JSON.stringify(nav), 'horizontal overflow:', overflow);
  await page.screenshot({ path: 'tests/e2e/shot-mobile.png' });
} catch (e) {
  console.log('✖ FAILED:', e.message);
  await page.screenshot({ path: 'tests/e2e/shot-fail.png' });
  process.exitCode = 1;
} finally {
  console.log('page errors:', errors.length ? errors : 'none');
  await browser.close();
}

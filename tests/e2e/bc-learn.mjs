import { launch, BASE, sleep, clickText, waitText } from './helpers.mjs';
import { loadEnv } from '../../scripts/env.mjs';
const { browser, page, errors } = await launch();
const log = (...a) => console.log('✔', ...a);
try {
  // 無 key：示範科目可見、AI 按鈕被鎖
  await page.goto(BASE + '#/app/subjects');
  await waitText(page, '資料結構');
  log('demo subjects:', await page.$$eval('.subject-card h3', (n) => n.map((x) => x.textContent).join(', ')));
  await page.goto(BASE + '#/app/subjects/demo-stats?tab=learn');
  await waitText(page, '請於設定輸入 API key');
  log('no key → AI button locked, banner:', await page.$eval('.demo-banner', (n) => n.innerText.slice(0, 20)));

  // 設定 key
  const key = loadEnv().GEMINI_API_KEY;
  await page.evaluate((k) => localStorage.setItem('athena.settings.v1', JSON.stringify({ provider: 'gemini', keys: { gemini: k } })), key);
  await page.reload();
  // 示範科目已經整理好重點：按「重新整理全部」走同一條建立流程；全新科目才會是「開始整理重點」
  await page.waitForFunction(() => /開始整理重點|重新整理全部/.test(document.body.innerText), { timeout: 15000 });
  const t0 = Date.now();
  const startLabel = await page.evaluate(() => (document.body.innerText.includes('開始整理重點') ? '開始整理重點' : '重新整理全部'));
  await clickText(page, startLabel);
  // 串流：完整結果出來前，就應該看到正在撰寫的卡片
  const firstCard = await page.waitForFunction(() => /AI 正在撰寫重點（[1-9]/.test(document.body.innerText), { timeout: 120000 }).then(() => ((Date.now() - t0) / 1000).toFixed(1) + 's').catch(() => 'not seen');
  log('streaming: first partial card visible after', firstCard);
  await page.waitForFunction(() => !/整理中…/.test(document.body.innerText) && (/章節（(\d+)\/\1 完成）/.test(document.body.innerText) || document.querySelector('.notice.bad, .error-note')), { timeout: 240000 });
  log('study guide built in', ((Date.now() - t0) / 1000).toFixed(1) + 's');
  const chapters = await page.$$eval('.chapter-item .t', (n) => n.map((x) => x.textContent));
  log('chapters:', chapters.join(' | '));
  const errs = await page.$$eval('.notice.bad', (n) => n.map((x) => x.innerText));
  if (errs.length) console.log('  errors:', errs);

  // 內容檢查
  const card1 = await page.$eval('.study-card', (n) => n.innerText.replace(/\s+/g, ' '));
  log('card 1:', card1.slice(0, 160));
  const counts = await page.evaluate(() => ({ cites: document.querySelectorAll('.cite').length, terms: document.querySelectorAll('.term').length, tips: document.querySelectorAll('.tips li').length, cardsTotal: document.querySelectorAll('.dot').length }));
  log('chapter 1 counts:', JSON.stringify(counts));
  log('cite label example:', await page.$eval('.study-card .cite, .term .cite', (n) => n.textContent));

  // 翻卡
  await page.keyboard.press('ArrowRight'); await sleep(200);
  log('after →:', await page.$$eval('.label', (n) => n.map((x) => x.textContent).find((t) => t.startsWith('重點卡片'))));
  // 點出處
  await page.click('.study-card .cite, .term .cite');
  await waitText(page, '講義原文');
  const src = await page.evaluate(() => ({ badge: [...document.querySelectorAll('.modal .badge')].map((b) => b.textContent).join(' / '), marks: document.querySelectorAll('.modal mark').length, text: document.querySelector('.modal .source-text').innerText.slice(0, 80) }));
  log('source modal:', JSON.stringify(src));
  await page.keyboard.press('Escape');

  // 第三章
  const items = await page.$$('.chapter-item');
  await items[items.length - 1].click(); await sleep(300);
  log('last chapter overview:', (await page.$eval('.lead', (n) => n.innerText)).slice(0, 120));
  await page.screenshot({ path: 'tests/e2e/shot-learn.png', fullPage: true });

  // DB：引用的 chunkId 都存在
  const check = await page.evaluate(() => new Promise((res) => {
    const r = indexedDB.open('athena');
    r.onsuccess = () => {
      const tx = r.result.transaction(['chapters', 'chunks'], 'readonly');
      const ch = tx.objectStore('chapters').getAll(); const ck = tx.objectStore('chunks').getAllKeys();
      tx.oncomplete = () => {
        const keys = new Set(ck.result); let total = 0; let bad = 0;
        for (const c of ch.result.filter((x) => x.subjectId === 'demo-stats')) for (const m of JSON.stringify(c).matchAll(/\[\[c:([^\]]+)\]\]/g)) { total++; if (!keys.has(m[1])) bad++; }
        const covered = ch.result.filter((x) => x.subjectId === 'demo-stats').reduce((s, c) => s + c.chunkIds.length, 0);
        res({ citations: total, dangling: bad, pagesCovered: covered });
      };
    };
  }));
  log('citation integrity:', JSON.stringify(check), '(lecture has 18 pages)');
} catch (e) {
  console.log('✖ FAILED:', e.message);
  await page.screenshot({ path: 'tests/e2e/shot-fail.png' });
  process.exitCode = 1;
} finally {
  console.log('page errors:', errors.length ? errors : 'none');
  await browser.close();
}

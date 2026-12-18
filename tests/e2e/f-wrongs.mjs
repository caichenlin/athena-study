// 錯題本：先跑一次考試產生錯題，再測篩選、AI 回頭講解、再練一題類似的
import { launch, BASE, sleep, clickText, waitText, setKey, idb } from './helpers.mjs';
import { loadEnv } from '../../scripts/env.mjs';
const { browser, page, errors } = await launch({ noDemo: true });
const log = (...a) => console.log('✔', ...a);
try {
  await page.goto(BASE + '#/app/wrongs');
  await waitText(page, '錯題本是空的');
  log('empty state ok');
  await setKey(page, loadEnv().GEMINI_API_KEY);
  // 統計學：選擇 3 + 計算 1，全部亂答 → 產生錯題
  await page.goto(BASE + '#/app/exam?subject=demo-stats');
  await page.reload();
  await waitText(page, '產生考卷');
  for (const cell of await page.$$('.type-cell')) {
    const label = await cell.$eval('strong', (n) => n.textContent);
    const want = { 選擇題: 3, 計算題: 1 }[label] || 0;
    let cur = +(await cell.$eval('.stepper span', (n) => n.textContent));
    const [m, p] = await cell.$$('.stepper button');
    while (cur > want) { await m.click(); cur--; } while (cur < want) { await p.click(); cur++; }
  }
  await clickText(page, '產生考卷');
  await page.waitForFunction(() => /#\/app\/exam\/e_/.test(location.hash), { timeout: 180000 });
  await waitText(page, '開始作答'); await clickText(page, '開始作答'); await waitText(page, '第 1 題');
  const exam = (await idb(page, 'exams'))[0];
  for (let i = 0; i < exam.questions.length; i++) {
    const q = exam.questions[i];
    if (q.type === 'choice') await page.click(`.option:nth-child(${'ABCD'.indexOf('ABCD'.replace(q.answer, '')[0]) + 1})`);
    if (q.type === 'calc') await page.type('textarea', '不會');
    if (i < exam.questions.length - 1) await clickText(page, '下一題');
  }
  await clickText(page, '交卷'); await waitText(page, '確定交卷？'); await clickText(page, '確定交卷', '.modal button');
  await page.waitForFunction(() => document.querySelector('.score-big'), { timeout: 120000 });
  log('exam submitted, score', await page.$eval('.score-big', (n) => n.getAttribute('aria-label')));

  await clickText(page, '到錯題本');
  await waitText(page, '待複習');
  log('wrongs list:', await page.$$eval('.wrong-card', (c) => c.length), 'items | header:', await page.$eval('.page-head p', (n) => n.textContent));
  log('chapter filter options:', await page.$$eval('.filters select:nth-child(2) option', (o) => o.map((x) => x.textContent).join(' / ')));
  // 篩選：切到資料結構 → 0
  await page.select('.filters select', 'demo-ds'); await sleep(300);
  log('filter subject=資料結構 →', await page.$$eval('.wrong-card', (c) => c.length), 'items');
  await page.select('.filters select', 'demo-stats'); await sleep(300);

  // 展開第一題 → AI 回頭講解
  await page.click('.wrong-head');
  await waitText(page, 'AI 回頭講解');
  const t0 = Date.now();
  await clickText(page, 'AI 回頭講解', '.wrong-card button');
  // 講解改成串流：逐字產生時的外框是 .ai-explain.stream，要等完整結果（不帶 .stream）出來
  await page.waitForFunction(() => document.querySelector('.ai-explain:not(.stream)') || document.querySelector('.wrong-card .notice.bad, .wrong-card .error-note'), { timeout: 120000 });
  log(`explain in ${((Date.now() - t0) / 1000).toFixed(1)}s:`, (await page.$eval('.ai-explain', (n) => n.innerText.replace(/\s+/g, ' '))).slice(0, 260));
  log('quote verified badge:', await page.$eval('.quote .badge', (n) => n.textContent), '| cites in explanation:', await page.$$eval('.ai-explain .cite', (c) => c.length));
  await page.screenshot({ path: 'tests/e2e/shot-wrongs.png', fullPage: true });

  // 標記已掌握 → 從待複習消失
  const before = await page.$$eval('.wrong-card', (c) => c.length);
  await clickText(page, '標記已掌握'); await sleep(400);
  log('mark mastered:', before, '→', await page.$$eval('.wrong-card', (c) => c.length));
  await clickText(page, '已掌握', '.chip'); await sleep(300);
  log('mastered tab:', await page.$$eval('.wrong-card', (c) => c.length));
  await clickText(page, '待複習', '.chip'); await sleep(300);

  // 再練一題類似的
  await page.click('.wrong-head'); await waitText(page, '再練一題類似的');
  const orig = await page.$eval('.wrong-card .qstem-sm', (n) => n.innerText);
  const t1 = Date.now();
  await clickText(page, '再練一題類似的', '.wrong-card button');
  await page.waitForFunction(() => location.hash.includes('/take'), { timeout: 120000 });
  await waitText(page, '第 1 題');
  const sim = await page.$eval('.qstem', (n) => n.innerText);
  log(`similar question in ${((Date.now() - t1) / 1000).toFixed(1)}s`);
  console.log('   original:', orig.slice(0, 90), '\n   similar :', sim.slice(0, 90));
  log('practice exam:', await page.$eval('.exam-title', (n) => n.textContent), '| timer', await page.$eval('.timer', (n) => n.textContent));
} catch (e) { console.log('✖ FAILED:', e.message); process.exitCode = 1; await page.screenshot({ path: 'tests/e2e/shot-fail.png', fullPage: true }); }
finally { const real = errors.filter((e) => !/status of 503/.test(e)); console.log('page errors:', real.length ? real : 'none'); await browser.close(); }

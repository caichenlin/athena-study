import { launch, BASE, sleep, clickText, waitText, setKey, idb, idbPut } from './helpers.mjs';
import { loadEnv } from '../../scripts/env.mjs';
const { browser, page, errors } = await launch();
const log = (...a) => console.log('✔', ...a);
try {
  await page.goto(BASE + '#/app/exam?subject=demo-ds');
  await waitText(page, '題型與題數');
  log('no key → button:', await page.$eval('.exam-form a.btn, .exam-form button.btn.primary', (n) => n.innerText));
  await setKey(page, loadEnv().GEMINI_API_KEY);
  await page.reload();
  await waitText(page, '產生考卷');
  log('form defaults (by default style):', await page.$$eval('.type-cell', (c) => c.map((x) => x.innerText.split('\n')[0] + '=' + x.querySelector('.stepper span').textContent).join(' ')));
  // 設定：選擇2 是非1 填空1 計算1 申論0
  const want = { 選擇題: 2, 是非題: 1, 填空題: 1, 計算題: 1, 申論題: 0 };
  for (const cell of await page.$$('.type-cell')) {
    const label = await cell.$eval('strong', (n) => n.textContent);
    let cur = +(await cell.$eval('.stepper span', (n) => n.textContent));
    const [minus, plus] = await cell.$$('.stepper button');
    while (cur > want[label]) { await minus.click(); cur--; }
    while (cur < want[label]) { await plus.click(); cur++; }
  }
  await page.select('#time', '15');
  await clickText(page, '產生考卷');
  const t0 = Date.now();
  const steps = new Set();
  while (!page.url().match(/#\/app\/exam\/e_/)) {
    const s = await page.$eval('.exam-form .btn.primary', (b) => b.innerText).catch(() => '');
    if (s) steps.add(s.trim());
    const e = await page.$('.notice.bad'); if (e) throw new Error(await e.evaluate((n) => n.innerText));
    if (Date.now() - t0 > 180000) throw new Error('timeout generating');
    await sleep(500);
  }
  log(`exam generated in ${((Date.now() - t0) / 1000).toFixed(1)}s; steps shown:`, [...steps].join(' → '));
  await waitText(page, '開始作答');
  log('cover:', await page.$eval('.exam-cover', (n) => n.innerText.replace(/\s+/g, ' ').slice(0, 200)));
  // 審題紀錄：交卷前不顯示題目
  await page.click('.review-log summary');
  const logText = await page.$eval('.review-log', (n) => n.innerText);
  // 示範模式已有考卷：用網址上的 id 找這次產生的那份，而不是資料庫第一筆
  const examId = decodeURIComponent(await page.evaluate(() => location.hash.match(/exam\/([^/?]+)/)[1]));
  const exam = (await idb(page, 'exams')).find((e) => e.id === examId);
  const leaked = exam.questions.some((q) => logText.includes(q.stem.slice(0, 15)));
  log('review log before submit:', logText.split('\n')[0], '| stems leaked:', leaked);

  // 開始作答
  await clickText(page, '開始作答');
  await waitText(page, '第 1 題');
  log('take page timer:', await page.$eval('.timer', (n) => n.textContent), '| sidebar hidden:', !(await page.$('.sidenav')));
  const pageText = await page.evaluate(() => document.body.innerText);
  const answerLeak = exam.questions.some((q) => q.explanation && pageText.includes(q.explanation.slice(0, 20)));
  log('answers/explanations visible during exam:', answerLeak, '| cite chips visible:', !!(await page.$('.cite')));
  // 作答計畫：choice#1 對、choice#2 錯、tf 對、fill 空白、calc 只寫一半
  const qs = exam.questions;
  const plan = {};
  for (const q of qs) {
    if (q.type === 'choice') plan[q.id] = Object.keys(plan).filter((k) => qs.find((x) => x.id === k).type === 'choice').length === 0 ? q.answer : 'ABCD'.replace(q.answer, '')[0];
    if (q.type === 'tf') plan[q.id] = q.answer;
    if (q.type === 'calc') plan[q.id] = '我只會第一步：' + String(q.answer).split(/[。\n]/)[0];
  }
  for (let i = 0; i < qs.length; i++) {
    const q = qs[i]; const a = plan[q.id];
    if (q.type === 'choice') await page.click(`.option:nth-child(${'ABCD'.indexOf(a) + 1})`);
    if (q.type === 'tf') await clickText(page, a ? '○ 正確' : '✕ 錯誤', 'label');
    if (q.type === 'calc') await page.type('textarea', a);
    if (i === 1) await clickText(page, '標記待檢查');
    if (i < qs.length - 1) await clickText(page, '下一題');
  }
  // 重新整理 → 答案還在
  await page.reload();
  await waitText(page, '已作答');
  log('after reload:', await page.$eval('.exam-bar', (n) => n.innerText.replace(/\s+/g, ' ')), '| nav states:', await page.$$eval('.qn', (b) => b.map((x) => x.className.replace('qn', '').trim() || '-').join(',')));
  await clickText(page, '交卷');
  await waitText(page, '確定交卷？');
  log('confirm modal:', await page.$eval('.modal', (n) => n.innerText.replace(/\s+/g, ' ').slice(0, 120)));
  await clickText(page, '確定交卷', '.modal button');
  await page.waitForFunction(() => document.querySelector('.score-big'), { timeout: 120000 });
  const att = (await idb(page, 'attempts')).find((a) => a.examId === exam.id);
  log('score:', await page.$eval('.score-big', (n) => n.getAttribute('aria-label')), '| per question:', qs.map((q) => `${q.type}:${att.results[q.id].earned}/${q.points}`).join(' '));
  const wrongs = await idb(page, 'wrongs');
  log('wrongs written:', wrongs.length, wrongs.map((w) => w.question.type).join(','));
  log('result badges:', await page.$$eval('.qreview .badge.ok, .qreview .badge.bad', (b) => b.map((x) => x.textContent).filter((t) => /[✓✕△]/.test(t)).join(' ')));
  log('tool trace shown:', await page.$$eval('.qreview summary', (s) => s.map((x) => x.textContent).join(' | ')));
  await page.$eval('.review-log', (n) => { n.open = true; });
  const revealed = await page.$eval('.review-log', (n, stem) => n.innerText.includes(stem), exam.questions[0].stem.slice(0, 12));
  log('review log reveals stems after submit:', revealed);
  await page.screenshot({ path: 'tests/e2e/shot-result.png', fullPage: true });

  // 時間到自動交卷
  await page.goto(BASE + `#/app/exam/${exam.id}`);
  await waitText(page, '再考一次');
  await clickText(page, '再考一次');
  await waitText(page, '第 1 題');
  const a2 = (await idb(page, 'attempts')).find((a) => a.status === 'in_progress');
  await idbPut(page, 'attempts', { ...a2, deadline: Date.now() + 2500 });
  await page.reload();
  await page.waitForFunction(() => location.hash.includes('/app/attempt/'), { timeout: 15000 });
  await page.waitForFunction(() => document.querySelector('.score-big'), { timeout: 60000 });
  log('auto-submit on timeout:', await page.$eval('.score-hero', (n) => n.innerText.includes('時間到自動交卷')), '| score', await page.$eval('.score-big', (n) => n.innerText.replace(/\s+/g, '')));
} catch (e) {
  console.log('✖ FAILED:', e.message); process.exitCode = 1; await page.screenshot({ path: 'tests/e2e/shot-fail.png', fullPage: true });
} finally {
  const real = errors.filter((e) => !/status of 503/.test(e));
  console.log('page errors:', real.length ? real : 'none', `(503 retried: ${errors.length - real.length})`);
  await browser.close();
}

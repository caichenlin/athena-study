// 儀表板 + 下一輪規劃：先產生兩次作答紀錄（第 3 章都答錯），再看圖表與 AI 規劃
import { launch, BASE, sleep, clickText, waitText, setKey, idb } from './helpers.mjs';
import { loadEnv } from '../../scripts/env.mjs';
const { browser, page, errors } = await launch({ noDemo: true });
const log = (...a) => console.log('✔', ...a);

async function takeExam(chapters, wrongChapterId, n = 6) {
  await page.goto(BASE + '#/app/exam?subject=demo-stats');
  await waitText(page, '產生考卷');
  for (const cell of await page.$$('.type-cell')) {
    const label = await cell.$eval('strong', (x) => x.textContent);
    const want = label === '選擇題' ? n - 2 : label === '是非題' ? 2 : 0;
    let cur = +(await cell.$eval('.stepper span', (x) => x.textContent));
    const [m, p] = await cell.$$('.stepper button');
    while (cur > want) { await m.click(); cur--; } while (cur < want) { await p.click(); cur++; }
  }
  const before = (await idb(page, 'exams')).length;
  await clickText(page, '產生考卷');
  await page.waitForFunction(() => /#\/app\/exam\/e_/.test(location.hash), { timeout: 180000 });
  await waitText(page, '開始作答'); await clickText(page, '開始作答'); await waitText(page, '第 1 題');
  const exam = (await idb(page, 'exams')).sort((a, b) => b.createdAt - a.createdAt)[0];
  if ((await idb(page, 'exams')).length !== before + 1) throw new Error('exam not created');
  for (let i = 0; i < exam.questions.length; i++) {
    const q = exam.questions[i];
    const wrong = q.chapterId === wrongChapterId;
    if (q.type === 'choice') await page.click(`.option:nth-child(${'ABCD'.indexOf(wrong ? 'ABCD'.replace(q.answer, '')[0] : q.answer) + 1})`);
    if (q.type === 'tf') await clickText(page, (wrong ? !q.answer : q.answer) ? '○ 正確' : '✕ 錯誤', 'label');
    if (i < exam.questions.length - 1) await clickText(page, '下一題');
  }
  await clickText(page, '交卷'); await waitText(page, '確定交卷？'); await clickText(page, '確定交卷', '.modal button');
  await page.waitForFunction(() => document.querySelector('.score-big'), { timeout: 60000 });
  return page.$eval('.score-big', (x) => x.getAttribute('aria-label')); // 分數會滾動，讀最終值
}

try {
  await page.goto(BASE + '#/app');
  await waitText(page, '學習儀表板');
  log('empty dashboard:', (await page.$eval('.card .empty', (n) => n.innerText.replace(/\s+/g, ' '))).slice(0, 40));
  await setKey(page, loadEnv().GEMINI_API_KEY);
  await page.goto(BASE + '#/app/subjects/demo-stats?tab=learn'); await page.reload();
  await waitText(page, '開始整理重點'); await clickText(page, '開始整理重點');
  await page.waitForFunction(() => /章節（(\d+)\/\1 完成）/.test(document.body.innerText), { timeout: 240000 });
  const chapters = (await idb(page, 'chapters')).sort((a, b) => a.order - b.order);
  const weak = chapters.at(-1);
  log('chapters ready; weak chapter will be', weak.title);
  log('exam 1 score', await takeExam(chapters, weak.id));
  log('exam 2 score', await takeExam(chapters, weak.id));

  await page.goto(BASE + '#/app?subject=demo-stats');
  await page.waitForFunction(() => document.querySelectorAll('canvas').length >= 3, { timeout: 20000 });
  await sleep(800);
  log('stat tiles:', await page.$$eval('.stat-tile', (t) => t.map((x) => x.innerText.replace(/\s+/g, ' ')).join(' | ')));
  log('canvases:', await page.$$eval('canvas', (c) => c.map((x) => `${x.width}x${x.height}`).join(', ')));
  for (const d of await page.$$('.table-view')) await d.evaluate((n) => { n.open = true; });
  log('chapter table:', await page.$eval('.table-view tbody', (n) => n.innerText.replace(/\t/g, ' ').replace(/\n/g, ' | ')));
  log('type table:', await page.$$eval('.table-view tbody', (n) => n.at(-1).innerText.replace(/\t/g, ' ').replace(/\n/g, ' | ')));
  await page.screenshot({ path: 'tests/e2e/shot-dashboard.png', fullPage: true });

  // 規劃下一輪
  const t0 = Date.now();
  await clickText(page, '規劃下一輪', '.plan-card button');
  await page.waitForFunction(() => document.querySelector('.plan-row:not(.head)') || document.querySelector('.plan-card .notice.bad'), { timeout: 90000 });
  log(`plan in ${((Date.now() - t0) / 1000).toFixed(1)}s:`, await page.$eval('.plan-card .lead', (n) => n.innerText));
  const plan = (await idb(page, 'plans'))[0];
  for (const c of plan.chapters) console.log(`   ${c.title}: ${c.questions} 題 ${c.difficulty} (目前 ${c.accuracy}%) — ${c.reason.slice(0, 70)}`);
  console.log('   types', JSON.stringify(plan.types), 'total', plan.total, 'time', plan.timeLimit, '| focus:', plan.focus.join('；').slice(0, 120));
  const weakRow = plan.chapters.find((c) => c.chapterId === weak.id);
  log('weak chapter gets the most questions:', weakRow && weakRow.questions === Math.max(...plan.chapters.map((c) => c.questions)));
  // 使用者微調：弱章 +1
  const idx = plan.chapters.findIndex((c) => c.chapterId === weak.id);
  const rows = await page.$$('.plan-row:not(.head)');
  await (await rows[idx].$$('.stepper button'))[1].click();
  log('after +1 on weak chapter:', await page.$eval('.plan-card button.btn.primary', (b) => b.innerText));
  await page.screenshot({ path: 'tests/e2e/shot-plan.png', fullPage: true });
  await clickText(page, '確認並產生考卷');
  await page.waitForFunction(() => /#\/app\/exam\/e_/.test(location.hash), { timeout: 240000 });
  const exams = (await idb(page, 'exams')).sort((a, b) => b.createdAt - a.createdAt);
  const pe = exams[0];
  const byCh = {};
  pe.questions.forEach((q) => { byCh[q.chapterTitle] = (byCh[q.chapterTitle] || 0) + 1; });
  log('planned exam:', pe.title, '| per chapter:', JSON.stringify(byCh), '| planned:', JSON.stringify(Object.fromEntries((await idb(page, 'plans', plan.id)).chapters.map((c) => [c.title, c.questions]))));
  log('difficulty by chapter:', JSON.stringify(Object.fromEntries(pe.questions.map((q) => [q.chapterTitle, q.difficulty]))), '| plan status:', (await idb(page, 'plans', plan.id)).status);
} catch (e) { console.log('✖ FAILED:', e.message); process.exitCode = 1; await page.screenshot({ path: 'tests/e2e/shot-fail.png', fullPage: true }); }
finally { const real = errors.filter((e) => !/status of (503|429)/.test(e)); console.log('page errors:', real.length ? real : 'none', `(retried 429/503: ${errors.length - real.length})`); await browser.close(); }

import { launch, BASE, sleep, clickText, waitText, setKey, idb } from './helpers.mjs';
import { loadEnv } from '../../scripts/env.mjs';
const { browser, page, errors } = await launch({ noDemo: true });
const log = (...a) => console.log('✔', ...a);
try {
  await page.goto(BASE + '#/app/assistant');
  await waitText(page, '今天想讀什麼');
  log('no key → input locked:', !!(await page.$('.chat-input a.btn')));
  await setKey(page, loadEnv().GEMINI_API_KEY);
  // 準備資料：分章
  await page.goto(BASE + '#/app/subjects/demo-stats?tab=learn'); await page.reload();
  await waitText(page, '開始整理重點'); await clickText(page, '開始整理重點');
  await page.waitForFunction(() => /章節（(\d+)\/\1 完成）/.test(document.body.innerText), { timeout: 240000 });
  const chapters = (await idb(page, 'chapters')).sort((a, b) => a.order - b.order);
  log('chapters:', chapters.map((c) => c.title).join(' | '));
  // 考一份 6 題選擇，最後一章全錯，其他全對
  await page.goto(BASE + '#/app/exam?subject=demo-stats'); await waitText(page, '產生考卷');
  for (const cell of await page.$$('.type-cell')) {
    const label = await cell.$eval('strong', (n) => n.textContent);
    const want = label === '選擇題' ? 6 : 0;
    let cur = +(await cell.$eval('.stepper span', (n) => n.textContent));
    const [m, p] = await cell.$$('.stepper button');
    while (cur > want) { await m.click(); cur--; } while (cur < want) { await p.click(); cur++; }
  }
  await clickText(page, '產生考卷');
  await page.waitForFunction(() => /#\/app\/exam\/e_/.test(location.hash), { timeout: 180000 });
  await waitText(page, '開始作答'); await clickText(page, '開始作答'); await waitText(page, '第 1 題');
  const exam = (await idb(page, 'exams'))[0];
  const weak = chapters.at(-1).id;
  for (let i = 0; i < exam.questions.length; i++) {
    const q = exam.questions[i];
    const pick = q.chapterId === weak ? 'ABCD'.replace(q.answer, '')[0] : q.answer;
    await page.click(`.option:nth-child(${'ABCD'.indexOf(pick) + 1})`);
    if (i < exam.questions.length - 1) await clickText(page, '下一題');
  }
  await clickText(page, '交卷'); await waitText(page, '確定交卷？'); await clickText(page, '確定交卷', '.modal button');
  await page.waitForFunction(() => document.querySelector('.score-big'), { timeout: 60000 });
  log('exam:', exam.questions.map((q) => chapters.find((c) => c.id === q.chapterId)?.title.slice(0, 4)).join(','), '| score', await page.$eval('.score-big', (n) => n.getAttribute('aria-label')), '| weak chapter =', chapters.at(-1).title);

  // 助理：規格中的例子
  await page.goto(BASE + '#/app/assistant'); await waitText(page, '今天想讀什麼');
  const t0 = Date.now();
  await page.type('.chat-input textarea', '我統計學哪裡最弱？幫我出 5 題練習');
  await page.keyboard.press('Enter');
  let liveSeen = '';
  while (!(await page.$('.msg.assistant .tool-calls:not([open])')) && Date.now() - t0 < 200000) {
    const l = await page.$$eval('.msg.assistant .bubble', (n) => n.at(-1)?.innerText || '').catch(() => '');
    if (/正在/.test(l)) liveSeen = l.split('\n').find((x) => x.includes('正在')) || liveSeen;
    await sleep(400);
  }
  await page.waitForFunction(() => !document.querySelector('.chat-input button.btn:not(.primary)'), { timeout: 200000 });
  const chat = (await idb(page, 'chats'))[0];
  const reply = chat.messages.at(-1);
  log(`answered in ${((Date.now() - t0) / 1000).toFixed(1)}s; live status seen: "${liveSeen}"`);
  log('tool sequence:', reply.trace.map((t) => `${t.name}(${JSON.stringify(t.args)})`).join(' → '));
  console.log('   summaries:', reply.trace.map((t) => t.summary).join(' | '));
  console.log('   reply:', reply.content.replace(/\s+/g, ' ').slice(0, 300));
  log('quiz card:', await page.$eval('.quiz-card', (n) => n.innerText.replace(/\s+/g, ' ')).catch(() => 'NONE'));
  const quizExam = reply.quiz && (await idb(page, 'exams', reply.quiz.examId));
  if (quizExam) log('quiz questions by chapter:', quizExam.questions.map((q) => q.chapterTitle).join(', '));

  // 第二個問題：觀念 + 出處
  await page.type('.chat-input textarea', '用講義的內容解釋中央極限定理，跟標準誤有什麼關係？');
  await page.keyboard.press('Enter');
  await sleep(1500);
  await page.waitForFunction(() => !document.querySelector('.chat-input button.btn:not(.primary)'), { timeout: 200000 });
  const r2 = (await idb(page, 'chats'))[0].messages.at(-1);
  log('2nd tools:', r2.trace.map((t) => `${t.name}(${t.args.query || ''})`).join(' → '), '| cites rendered:', await page.$$eval('.msg.assistant', (m) => [...m.at(-1).querySelectorAll('.cite')].map((x) => x.textContent).join(', ')));
  console.log('   reply:', r2.content.replace(/\s+/g, ' ').slice(0, 260));
  log('LaTeX left in reply:', /\$|\\(bar|frac|ge|approx)/.test(r2.content));
  // 不可有假網址或 Markdown 連結：存下的內容與畫面上都檢查；練習卷只能用卡片開
  const linkRe = /https?:\/\/|www\.|\]\(/i;
  const shown = await page.$$eval('.msg.assistant .rich', (n) => n.map((x) => x.innerText).join('\n'));
  const anchors = await page.$$eval('.msg.assistant .rich a[href]', (n) => n.map((a) => a.getAttribute('href')));
  const linkFree = !linkRe.test(reply.content) && !linkRe.test(r2.content) && !linkRe.test(shown) && anchors.length === 0;
  log('no links/URLs in replies:', linkFree, linkFree ? '' : JSON.stringify({ q1: reply.content.match(linkRe)?.input?.slice(0, 160), anchors }));
  if (!linkFree) process.exitCode = 1;
  log('quiz opened only via card:', await page.$$eval('.msg.assistant', (m) => m.filter((x) => x.querySelector('.quiz-card')).length));
  await page.screenshot({ path: 'tests/e2e/shot-assistant.png' });
  // 開始練習
  await clickText(page, '開始練習');
  await page.waitForFunction(() => location.hash.includes('/take'), { timeout: 15000 });
  log('開始練習 → take page:', await page.$eval('.exam-title', (n) => n.textContent));
} catch (e) { console.log('✖ FAILED:', e.message); process.exitCode = 1; await page.screenshot({ path: 'tests/e2e/shot-fail.png', fullPage: true }); }
finally { const real = errors.filter((e) => !/status of 503/.test(e)); console.log('page errors:', real.length ? real : 'none'); await browser.close(); }

// 示範模式：全新瀏覽器、沒有 API key，逛完整流程
import { launch, BASE, sleep, clickText, waitText, idb } from './helpers.mjs';
const { browser, page, errors } = await launch();
const log = (...a) => console.log('✔', ...a);
const text = () => page.evaluate(() => document.body.innerText);
try {
  await page.goto(BASE + '#/app');
  await page.waitForFunction(() => document.querySelectorAll('canvas').length >= 3, { timeout: 20000 });
  log('dashboard charts with no key; tiles:', await page.$$eval('.stat-tile', (t) => t.map((x) => x.innerText.split('\n').slice(0, 2).join(' ')).join(' | ')));
  log('banner:', (await page.$eval('.demo-banner', (n) => n.innerText)).slice(0, 50));
  const plan = await page.$eval('.plan-card', (n) => n.innerText.replace(/\s+/g, ' ').slice(0, 160));
  log('plan card:', plan);
  log('locked confirm button:', await page.$$eval('.plan-card a, .plan-card button', (b) => b.map((x) => x.innerText.trim()).filter(Boolean).join(' / ')));
  await page.screenshot({ path: 'tests/e2e/shot-demo-dash.png', fullPage: true });

  await page.goto(BASE + '#/app/subjects/demo-ds?tab=learn');
  await waitText(page, '章節');
  await sleep(500);
  log('ds learn:', (await text()).match(/章節（[^）]+）/)?.[0], '| cards:', await page.$$eval('.deck-dots button, .dots button', (d) => d.length));
  await page.goto(BASE + '#/app/subjects/demo-stats?tab=style'); await sleep(800);
  log('style tab has distribution:', /計算|申論/.test(await text()));

  await page.goto(BASE + '#/app/exam'); await sleep(800);
  log('exam list:', await page.$$eval('.exam-row', (r) => r.map((x) => x.innerText.replace(/\s+/g, ' ').slice(0, 50)).join(' || ')));
  const attempts = await idb(page, 'attempts');
  await page.goto(BASE + `#/app/attempt/${attempts[0].id}`);
  await page.waitForFunction(() => document.querySelector('.score-big'), { timeout: 15000 });
  log('attempt result:', await page.$eval('.score-big', (n) => n.innerText.replace(/\s+/g, '')), '| AI-graded with trace:', (await page.$$('.qreview')).length, 'questions');

  await page.goto(BASE + '#/app/wrongs'); await sleep(800);
  const wr = await page.$$('.wrong-card');
  log('wrongs:', wr.length);
  // 打開一題有講解的
  const all = await idb(page, 'wrongs');
  const explained = all.find((w) => w.explanation);
  await page.goto(BASE + `#/app/wrongs?subject=${explained.subjectId}`); await sleep(600);
  for (const c of await page.$$('.wrong-head')) { await c.click(); await sleep(150); if (await page.$('.ai-explain')) break; }
  log('explanation visible:', Boolean(await page.$('.ai-explain')), '| locked buttons:', (await text()).includes('請於設定輸入 API key'));

  await page.goto(BASE + '#/app/assistant'); await sleep(800);
  const chats = await page.$$('.chat-item');
  if (chats.length) await (await chats[0].$('button')).click();
  await sleep(600);
  log('assistant chat msgs:', (await page.$$('.msg')).length, '| tool panels:', (await page.$$('.tool-calls')).length, '| quiz card:', Boolean(await page.$('.quiz-card')));
  await page.screenshot({ path: 'tests/e2e/shot-demo-chat.png' });

  // 示範考卷不需要 key 也能作答與批改客觀題
  const exams = await idb(page, 'exams');
  await page.goto(BASE + `#/app/exam/${exams[0].id}`); await waitText(page, '開始作答');
  log('can start an exam without key:', true);
} catch (e) { console.log('✖ FAILED:', e.message); process.exitCode = 1; await page.screenshot({ path: 'tests/e2e/shot-fail.png', fullPage: true }); }
finally { console.log('page errors:', errors.length ? errors : 'none'); await browser.close(); }

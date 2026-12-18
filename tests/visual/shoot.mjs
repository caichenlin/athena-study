// 逐頁截圖：桌機 1440 與手機 390 各一套（全新瀏覽器、示範模式、沒有 API key）
// 用法：node tests/visual/shoot.mjs <label> [baseURL]   → tests/visual/<label>/{desktop,mobile}/*.webp
import fs from 'node:fs';
import path from 'node:path';
import { launch, sleep, idb } from '../e2e/helpers.mjs';

const label = process.argv[2] || 'run';
const BASE = process.argv[3] || 'https://caichenlin.github.io/athena-study/';
const only = process.argv[4]; // 可只拍某幾頁，逗號分隔
const VIEWPORTS = { desktop: { width: 1440, height: 900 }, mobile: { width: 390, height: 844, isMobile: true, hasTouch: true } };

const { browser, page, errors } = await launch();
const ready = (sel, t = 15000) => page.waitForSelector(sel, { timeout: t }).catch(() => null);
async function shot(dir, name, { full = true } = {}) {
  await sleep(700); // 讓轉場與圖表動畫結束
  await page.screenshot({ path: path.join(dir, `${name}.webp`), type: 'webp', quality: 72, fullPage: full });
}

for (const [vp, size] of Object.entries(VIEWPORTS)) {
  const dir = path.join('tests/visual', label, vp);
  fs.mkdirSync(dir, { recursive: true });
  await page.setViewport(size);
  const want = (n) => !only || only.split(',').includes(n);

  // 首頁：hero + 各段（捲動驅動，用視窗截圖）
  if (want('landing')) {
    await page.goto(BASE + '#/', { waitUntil: 'networkidle2' });
    await sleep(2500);
    await shot(dir, '00-landing-hero', { full: false });
    const ys = await page.$$eval('.chapter, .finale', (s) => s.map((x) => x.offsetTop));
    for (let i = 0; i < ys.length; i++) {
      await page.evaluate((y) => scrollTo(0, y), ys[i] + 40); await sleep(1600);
      await page.evaluate((y) => scrollTo(0, y), ys[i] + 40); await sleep(600);
      await shot(dir, `0${i + 1}-landing-${i + 1}`, { full: false });
    }
  }

  const go = async (hash, sel) => { await page.goto(BASE + hash, { waitUntil: 'networkidle2' }); await ready(sel); };
  if (want('dashboard')) { await go('#/app', 'canvas'); await sleep(800); await shot(dir, '10-dashboard'); }
  if (want('subjects')) { await go('#/app/subjects', '.subject-card, .card'); await shot(dir, '11-subjects'); }
  if (want('materials')) { await go('#/app/subjects/demo-stats', '.tabs'); await shot(dir, '12-subject-materials'); }
  if (want('learn')) { await go('#/app/subjects/demo-stats?tab=learn', '.deck, .learn'); await shot(dir, '13-learn'); }
  if (want('examhome')) { await go('#/app/exam', '.exam-row, form'); await shot(dir, '14-exam-setup'); }
  if (want('take') || want('result')) {
    const exams = await idb(page, 'exams');
    const attempts = await idb(page, 'attempts');
    if (want('take')) {
      const e = exams.find((x) => x.config?.kind !== 'practice') || exams[0];
      await go(`#/app/exam/${e.id}`, 'button'); await shot(dir, '15-exam-detail');
      const btn = await page.$$('button, a');
      for (const b of btn) { if ((await b.evaluate((n) => n.textContent)).includes('開始作答')) { await b.click(); break; } }
      await ready('.qstem'); await shot(dir, '16-exam-take', { full: false });
    }
    if (want('result')) {
      const a = attempts.filter((x) => x.status === 'graded').sort((x, y) => x.submittedAt - y.submittedAt)[0];
      await go(`#/app/attempt/${a.id}`, '.score-big'); await sleep(1200); await shot(dir, '17-result');
    }
  }
  if (want('wrongs')) {
    await go('#/app/wrongs', '.wrong-card');
    const heads = await page.$$('.wrong-head');
    for (const h of heads.slice(0, 6)) { await h.click(); await sleep(120); if (await page.$('.ai-explain')) break; }
    await shot(dir, '18-wrongs');
  }
  if (want('assistant')) {
    await go('#/app/assistant', '.chat-main');
    const c = await page.$('.chat-item button'); if (c) { await c.click(); await sleep(500); }
    await shot(dir, '19-assistant', { full: false });
  }
  if (want('settings')) { await go('#/app/settings', 'input'); await shot(dir, '20-settings'); }
  if (want('empty')) {
    // 空狀態：新增一個空科目後看各頁
    await go('#/app/subjects/none', 'body'); await shot(dir, '21-not-found');
  }
  console.log(`✔ ${vp}: ${fs.readdirSync(dir).length} shots`);
}
console.log('page errors:', errors.filter((e) => !/429|503/.test(e)).length ? errors : 'none');
await browser.close();

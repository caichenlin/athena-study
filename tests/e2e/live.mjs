// 部署後檢查線上版（全新瀏覽器、沒有 key）
import { launch, sleep } from './helpers.mjs';
const URL = process.argv[2] || 'https://caichenlin.github.io/athena-study/';
const { browser, page, errors } = await launch();
const log = (...a) => console.log('✔', ...a);
try {
  await page.goto(URL, { waitUntil: 'networkidle2' });
  await page.waitForSelector('.hero-title', { timeout: 20000 });
  log('landing:', await page.$eval('.hero-title', (n) => n.innerText.replace(/\n/g, '')));
  await page.goto(URL + '#/app', { waitUntil: 'networkidle2' });
  await page.waitForFunction(() => document.querySelectorAll('canvas').length >= 3, { timeout: 20000 });
  log('dashboard charts:', await page.$$eval('canvas', (c) => c.length), '| tiles:', await page.$$eval('.stat-tile-v', (t) => t.map((x) => x.innerText).join(' / ')));
  await page.goto(URL + '#/app/subjects/demo-stats?tab=learn'); await sleep(1500);
  log('learn:', (await page.evaluate(() => document.body.innerText)).match(/章節（[^）]+）/)?.[0]);
  await page.goto(URL + '#/app/subjects/demo-stats'); await sleep(1500);
  const pdfBtn = await page.$('.file-row, .file');
  log('materials listed:', Boolean(pdfBtn));
  await page.goto(URL + '#/app/wrongs'); await sleep(1200);
  log('wrongs:', (await page.$$('.wrong-card')).length);
} catch (e) { console.log('✖ FAILED:', e.message); process.exitCode = 1; }
finally { console.log('page errors:', errors.filter((e) => !/statue-\d\.png|hero\.mp4|404/.test(e)).length ? errors : 'none (missing placeholder assets ignored)'); await browser.close(); }

import { launch, BASE, clickText, waitText } from './helpers.mjs';
import { loadEnv } from '../../scripts/env.mjs';
const { browser, page, errors } = await launch({ noDemo: true });
const log = (...a) => console.log('✔', ...a);
try {
  await page.goto(BASE + '#/app/subjects/demo-stats?tab=style');
  await waitText(page, '台灣大學期中期末考（預設）');
  log('before analysis shows default style; notice:', (await page.$eval('.notice', (n) => n.innerText)).slice(0, 40));
  await page.evaluate((k) => localStorage.setItem('athena.settings.v1', JSON.stringify({ provider: 'gemini', keys: { gemini: k } })), loadEnv().GEMINI_API_KEY);
  await page.reload();
  await waitText(page, '分析考古題');
  const t0 = Date.now();
  await clickText(page, '分析考古題');
  await page.waitForFunction(() => document.body.innerText.includes('出題風格檔') || document.querySelector('.notice.bad'), { timeout: 120000 });
  log('analyzed in', ((Date.now() - t0) / 1000).toFixed(1) + 's');
  const info = await page.evaluate(() => ({
    summary: document.querySelector('.style-hero .lead')?.innerText,
    dist: [...document.querySelectorAll('.dist-row')].map((r) => r.innerText.replace(/\s+/g, ' ')),
    difficulty: document.querySelector('.badge.bad, .badge.ok, .badge.warn')?.innerText,
    topics: [...document.querySelectorAll('.card')].find((c) => c.innerText.startsWith('常考主題'))?.innerText.replace(/\s+/g, ' '),
  }));
  console.log(JSON.stringify(info, null, 1));
  await page.screenshot({ path: 'tests/e2e/shot-style.png', fullPage: true });
  // 資料結構（只看預設是否正確顯示 → 不分析）
  await page.goto(BASE + '#/app/subjects/demo-ds?tab=style');
  await waitText(page, '分析考古題');
  log('ds subject shows analyze button with 1 past exam');
} catch (e) { console.log('✖ FAILED:', e.message); process.exitCode = 1; await page.screenshot({ path: 'tests/e2e/shot-fail.png' }); }
finally { console.log('page errors:', errors.filter((e) => !/503/.test(e)).length ? errors : 'none (excluding retried 503s)'); await browser.close(); }

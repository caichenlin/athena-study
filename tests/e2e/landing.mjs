// 首頁：桌機捲動截圖、手機寬度、減少動態模式
import { launch, BASE, sleep } from './helpers.mjs';
const { browser, page, errors } = await launch();
const log = (...a) => console.log('✔', ...a);
try {
  await page.setViewport({ width: 1366, height: 820 });
  await page.goto(BASE + '#/');
  await page.waitForSelector('.hero-title');
  await sleep(1800);
  await page.screenshot({ path: 'tests/e2e/shot-l-hero.png' });
  const sections = await page.$$eval('.chapter, .finale', (s) => s.map((x) => x.offsetTop));
  for (let i = 0; i < sections.length; i++) {
    await page.evaluate((y) => window.scrollTo(0, y), sections[i] + 120);
    await sleep(1600);
    await page.screenshot({ path: `tests/e2e/shot-l-${i + 1}.png` });
  }
  log('sections:', sections.length, '| bg after last:', await page.$eval('.bg-layer', (n) => getComputedStyle(n).backgroundColor));
  log('ctas:', await page.$$eval('.finale-cta a', (a) => a.map((x) => `${x.innerText}→${x.getAttribute('href')}`).join(', ')));
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  log('desktop horizontal overflow px:', overflow);

  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await page.goto(BASE + '#/'); await sleep(1500);
  await page.screenshot({ path: 'tests/e2e/shot-l-m-hero.png' });
  const y = await page.$eval('.ch-exam', (n) => n.offsetTop);
  await page.evaluate((v) => window.scrollTo(0, v), y + 60); await sleep(1600);
  await page.screenshot({ path: 'tests/e2e/shot-l-m-exam.png' });
  log('mobile overflow px:', await page.evaluate(() => document.documentElement.scrollWidth - innerWidth));

  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.setViewport({ width: 1366, height: 820 });
  await page.goto(BASE + '#/'); await sleep(800);
  log('reduced motion static class:', await page.$eval('.landing', (n) => n.classList.contains('static')),
    '| mock checks visible:', await page.$eval('.mock-check', (n) => getComputedStyle(n).opacity));

  // 從首頁點「瀏覽示範」進 App，再回首頁不殘留 lenis class
  await page.emulateMediaFeatures([]);
  await page.goto(BASE + '#/'); await sleep(800);
  await page.click('.hero-cta a:nth-child(2)'); await sleep(1500);
  log('demo link ->', await page.evaluate(() => location.hash), '| html classes:', await page.evaluate(() => document.documentElement.className || '(none)'));
} catch (e) { console.log('✖ FAILED:', e.message); process.exitCode = 1; }
finally { console.log('page errors:', errors.filter((e) => !/statue-\d\.png|hero\.mp4|404/.test(e)).length ? errors : 'none (missing placeholder assets ignored)'); await browser.close(); }

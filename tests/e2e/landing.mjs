// 首頁：素材載入、標題列不重疊、桌機逐段截圖、手機寬度、減少動態模式
import { launch, BASE, sleep } from './helpers.mjs';
const URL = process.argv[2] || BASE;
const { browser, page, errors } = await launch();
const log = (...a) => console.log('✔', ...a);
const shots = async (prefix) => {
  const ys = await page.$$eval('.chapter, .finale', (s) => s.map((x) => x.offsetTop));
  for (let i = 0; i < ys.length; i++) {
    await page.evaluate((y) => window.scrollTo(0, y), ys[i] + 60);
    await sleep(1700);
    await page.screenshot({ path: `tests/e2e/shot-${prefix}-${i + 1}.png` });
  }
};
try {
  await page.setViewport({ width: 1440, height: 860 });
  await page.goto(URL + '#/', { waitUntil: 'networkidle2' });
  await page.waitForSelector('.hero-title');
  await sleep(2200);
  const video = await page.$eval('video.hero-bg', (v) => ({ playing: !v.paused, muted: v.muted, loop: v.loop, inline: v.playsInline, poster: v.poster.split('/').pop(), ready: v.readyState, w: v.videoWidth, dur: Math.round(v.duration) }));
  log('hero video:', JSON.stringify(video));
  await page.screenshot({ path: 'tests/e2e/shot-l-hero.png' });

  // 雕像圖都載入成功
  for (const y of await page.$$eval('.chapter', (s) => s.map((x) => x.offsetTop))) { await page.evaluate((v) => window.scrollTo(0, v), y); await sleep(400); }
  log('statues:', await page.$$eval('.statue img', (imgs) => imgs.map((i) => `${i.src.split('/').pop()} ${i.naturalWidth}x${i.naturalHeight}${i.complete && i.naturalWidth ? '' : ' ✗'}`).join(', ')));

  // 第二段時標題列與「I / V」是否重疊：標題列要有不透明的底，或兩者不相交
  const sec2 = await page.$eval('.ch-learn', (n) => n.offsetTop);
  for (const dy of [-260, -140, 0]) {
    await page.evaluate((y) => window.scrollTo(0, y), sec2 + dy); await sleep(900);
    const r = await page.evaluate(() => {
      const head = document.querySelector('.l-head').getBoundingClientRect();
      const bg = getComputedStyle(document.querySelector('.l-head')).backgroundColor;
      const hits = [...document.querySelectorAll('.ch-no, .ch-eyebrow, .chapter h2')].filter((n) => { const b = n.getBoundingClientRect(); return b.bottom > head.top && b.top < head.bottom && b.height; }).map((n) => n.innerText.slice(0, 8));
      return { headH: Math.round(head.height), bg, under: hits };
    });
    log(`scroll sec2${dy >= 0 ? '+' : ''}${dy}: header ${r.headH}px bg=${r.bg} | text under header: ${r.under.join(',') || 'none'}`);
  }
  await page.screenshot({ path: 'tests/e2e/shot-l-header.png' });
  await shots('l');
  log('desktop overflow px:', await page.evaluate(() => document.documentElement.scrollWidth - innerWidth));

  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await page.goto(URL + '#/', { waitUntil: 'networkidle2' }); await sleep(2000);
  await page.screenshot({ path: 'tests/e2e/shot-l-m-hero.png' });
  await shots('l-m');
  log('mobile overflow px:', await page.evaluate(() => document.documentElement.scrollWidth - innerWidth));

  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.setViewport({ width: 1440, height: 860 });
  await page.goto(URL + '#/', { waitUntil: 'networkidle2' }); await sleep(1000);
  log('reduced motion: static', await page.$eval('.landing', (n) => n.classList.contains('static')),
    '| video present:', Boolean(await page.$('video')), '| hero img:', await page.$eval('img.hero-bg', (i) => `${i.src.split('/').pop()} ${i.naturalWidth}px`));
  await page.screenshot({ path: 'tests/e2e/shot-l-reduced.png' });
  await page.emulateMediaFeatures([]);
} catch (e) { console.log('✖ FAILED:', e.message); process.exitCode = 1; }
finally { console.log('page errors:', errors.length ? errors : 'none'); await browser.close(); }

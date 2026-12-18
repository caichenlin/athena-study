// 效能量測：Lighthouse（桌機＋手機），每頁跑 N 次取中位數，加上前 10 大資源與無障礙失敗項目
// 需要先安裝量測工具（不寫進 package.json，避免 CI 變重）：
//   npm i --no-save lighthouse
// 用法：node scripts/perf.mjs <label> [baseURL] [runs=3]
//   結果寫到 tests/visual/<label>/perf.json
import fs from 'node:fs';
import path from 'node:path';
import lighthouse from 'lighthouse';
import * as chromeLauncher from 'chrome-launcher';

const label = process.argv[2] || 'run';
const base = process.argv[3] || 'https://caichenlin.github.io/athena-study/';
const RUNS = Number(process.argv[4] || 3);
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PAGES = { landing: base, dashboard: base + '#/app' };
const outDir = path.join('tests/visual', label);
fs.mkdirSync(outDir, { recursive: true });

const kb = (b) => Math.round(b / 1024);
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
const DESKTOP = { formFactor: 'desktop', screenEmulation: { mobile: false, width: 1440, height: 900, deviceScaleFactor: 1, disabled: false }, throttling: { rttMs: 40, throughputKbps: 10240, cpuSlowdownMultiplier: 1, requestLatencyMs: 0, downloadThroughputKbps: 0, uploadThroughputKbps: 0 } };

const result = {};
for (const [name, url] of Object.entries(PAGES)) {
  for (const formFactor of ['desktop', 'mobile']) {
    const runs = [];
    for (let i = 0; i < RUNS; i++) {
      // 每次用全新的 Chrome，避免快取讓後幾次變快
      const chrome = await chromeLauncher.launch({ chromePath: CHROME, chromeFlags: ['--headless=new', '--no-first-run'] });
      const config = formFactor === 'desktop' ? { extends: 'lighthouse:default', settings: DESKTOP } : undefined;
      const r = await lighthouse(url, { port: chrome.port, output: 'json', onlyCategories: ['performance', 'accessibility', 'best-practices'] }, config);
      await chrome.kill();
      runs.push(r.lhr);
    }
    const num = (id) => median(runs.map((l) => l.audits[id].numericValue));
    const score = (c) => median(runs.map((l) => Math.round(l.categories[c].score * 100)));
    const last = runs[runs.length - 1];
    const items = last.audits['network-requests']?.details?.items || [];
    const failed = Object.values(last.audits).filter((x) => last.categories.accessibility.auditRefs.some((ref) => ref.id === x.id) && x.score === 0);
    const s = result[`${name}-${formFactor}`] = {
      performance: score('performance'),
      performanceRuns: runs.map((l) => Math.round(l.categories.performance.score * 100)),
      accessibility: score('accessibility'),
      bestPractices: score('best-practices'),
      FCP: +(num('first-contentful-paint') / 1000).toFixed(2),
      LCP: +(num('largest-contentful-paint') / 1000).toFixed(2),
      CLS: +num('cumulative-layout-shift').toFixed(3),
      TBT: Math.round(num('total-blocking-time')),
      SI: +(num('speed-index') / 1000).toFixed(2),
      totalKB: kb(num('total-byte-weight')),
      requests: items.length,
      byType: items.reduce((o, i) => { o[i.resourceType] = (o[i.resourceType] || 0) + kb(i.transferSize || 0); return o; }, {}),
      top: [...items].sort((x, y) => (y.transferSize || 0) - (x.transferSize || 0)).slice(0, 10)
        .map((i) => ({ url: i.url.replace(base, '').replace(/^https:\/\//, '').slice(0, 90), type: i.resourceType, kb: kb(i.transferSize || 0) })),
      a11yFails: Object.fromEntries(failed.map((x) => [x.id, (x.details?.items || []).slice(0, 6).map((i) => `${i.node?.snippet?.slice(0, 70)} ${i.node?.explanation?.split('\n')[1]?.slice(0, 110) || ''}`)])),
    };
    console.log(`${name.padEnd(9)} ${formFactor.padEnd(7)} perf ${s.performance} (${s.performanceRuns.join('/')})  a11y ${s.accessibility}  FCP ${s.FCP}s  LCP ${s.LCP}s  CLS ${s.CLS}  TBT ${s.TBT}ms  ${s.totalKB} KB / ${s.requests} req  ${JSON.stringify(s.byType)}`);
  }
}
fs.writeFileSync(path.join(outDir, 'perf.json'), JSON.stringify(result, null, 2));
for (const k of ['landing-mobile', 'dashboard-mobile']) {
  console.log(`\nTop 10 (${k}):`); result[k].top.forEach((x) => console.log(`  ${String(x.kb).padStart(6)} KB  ${(x.type || '').padEnd(10)} ${x.url}`));
}
for (const [k, v] of Object.entries(result)) for (const [id, nodes] of Object.entries(v.a11yFails)) nodes.forEach((n) => console.log(`a11y ${k} [${id}] ${n}`));

// 用本機已安裝的 Chrome 做 headless 端對端測試（不下載瀏覽器）
import puppeteer from 'puppeteer-core';
export const BASE = process.env.BASE || 'http://localhost:5173/athena-study/';
// noDemo：只放兩個示範科目與講義原文（buildDemoBase），不放預先產生的重點、考卷、作答紀錄。
// 功能 B–H 的測試寫在「完整示範資料」之前，流程假設這些科目還沒有任何 AI 產出。
// 需要 Vite 開發伺服器（直接載入 src/ 的模組，寫進和 App 同一個 Dexie 資料庫）。
export async function launch({ noDemo = false } = {}) {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true,
    args: ['--no-first-run', '--window-size=1280,900'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });
  if (noDemo) await page.evaluateOnNewDocument(() => { try { localStorage.setItem('athena.demoSeeded.v1', '1'); } catch { /* ignore */ } });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  // 統計每個模型被呼叫幾次與失敗幾次（看得出主模型過載時有沒有換到備援模型）
  const usage = {};
  const reqModel = new Map();
  page.on('request', (r) => {
    if (!r.url().includes('/chat/completions')) return;
    try { const m = JSON.parse(r.postData()).model; reqModel.set(r, m); (usage[m] ||= { calls: 0, failed: 0 }).calls++; } catch { /* ignore */ }
  });
  page.on('response', (r) => { const m = reqModel.get(r.request()); if (m && !r.ok()) usage[m].failed++; });
  process.on('exit', () => { if (Object.keys(usage).length) console.log('model usage:', JSON.stringify(usage)); });
  if (noDemo) {
    await page.goto(BASE + '#/app/settings', { waitUntil: 'networkidle2' });
    await page.evaluate(async (root) => {
      const { buildDemoBase } = await import(root + 'src/demo/seed.js');
      const { db } = await import(root + 'src/lib/db.js');
      const base = buildDemoBase();
      await db.transaction('rw', db.tables, async () => { for (const [t, rows] of Object.entries(base)) await db.table(t).bulkPut(rows); });
    }, new URL(BASE).pathname);
  }
  return { browser, page, errors };
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function clickText(page, text, selector = 'button, a') {
  const els = await page.$$(selector);
  for (const el of els) {
    const t = await el.evaluate((n) => n.textContent.trim());
    if (t.includes(text)) { await el.click(); return true; }
  }
  throw new Error(`找不到含「${text}」的 ${selector}`);
}
export async function waitText(page, text, timeout = 15000) {
  await page.waitForFunction((t) => document.body.innerText.includes(t), { timeout }, text);
}
export async function setKey(page, key) {
  await page.evaluate((k) => localStorage.setItem('athena.settings.v1', JSON.stringify({ provider: 'gemini', keys: { gemini: k } })), key);
}
/** 在頁面內讀 IndexedDB（測試用） */
export async function idb(page, store, key) {
  return page.evaluate((s, k) => new Promise((res, rej) => {
    const r = indexedDB.open('athena');
    r.onsuccess = () => { const q = k ? r.result.transaction(s).objectStore(s).get(k) : r.result.transaction(s).objectStore(s).getAll(); q.onsuccess = () => res(q.result); q.onerror = rej; };
  }), store, key ?? null);
}
export async function idbPut(page, store, value) {
  return page.evaluate((s, v) => new Promise((res) => { const r = indexedDB.open('athena'); r.onsuccess = () => { const tx = r.result.transaction(s, 'readwrite'); tx.objectStore(s).put(v); tx.oncomplete = res; }; }), store, value);
}

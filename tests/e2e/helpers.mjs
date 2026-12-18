// 用本機已安裝的 Chrome 做 headless 端對端測試（不下載瀏覽器）
import puppeteer from 'puppeteer-core';
export const BASE = process.env.BASE || 'http://localhost:5173/athena-study/';
export async function launch() {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true,
    args: ['--no-first-run', '--window-size=1280,900'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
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

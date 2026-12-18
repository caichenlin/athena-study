// 設定：匯出（攔截下載內容）→ 清除 → 匯入還原 → 恢復示範
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { launch, BASE, sleep, clickText, waitText, setKey, idb } from './helpers.mjs';
const { browser, page, errors } = await launch();
const log = (...a) => console.log('✔', ...a);
const count = async () => Object.fromEntries(await Promise.all(['subjects', 'exams', 'attempts', 'wrongs', 'chapters'].map(async (t) => [t, (await idb(page, t)).length])));
try {
  await page.goto(BASE + '#/app/settings');
  await waitText(page, '匯出');
  await setKey(page, 'AIzaFAKE-test-key-0000000000000000');
  await page.reload(); await waitText(page, '匯出');
  const before = await count();
  log('before:', JSON.stringify(before));
  // 攔截 <a download> 的 blob 內容
  await page.evaluate(() => {
    const orig = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { if (this.download) { fetch(this.href).then((r) => r.text()).then((t) => { window.__exported = { name: this.download, text: t }; }); return; } return orig.call(this); };
  });
  await clickText(page, '匯出');
  await page.waitForFunction(() => window.__exported, { timeout: 5000 });
  const exp = await page.evaluate(() => window.__exported);
  log('exported', exp.name, `${(exp.text.length / 1024).toFixed(0)} KB`, '| contains key:', exp.text.includes('AIzaFAKE'));
  const file = path.join(os.tmpdir(), exp.name); fs.writeFileSync(file, exp.text);

  await clickText(page, '清除…'); await waitText(page, '確定清除所有資料？');
  await clickText(page, '確定清除', '.modal button'); await sleep(600);
  log('after clear:', JSON.stringify(await count()), '| key cleared:', !(await page.evaluate(() => localStorage.getItem('athena.settings.v1') || '')).includes('AIzaFAKE'));

  const input = await page.$('input[type=file][accept*=json]');
  await input.uploadFile(file); await waitText(page, '匯入完成');
  const after = await count();
  log('after import:', JSON.stringify(after), '| identical:', JSON.stringify(after) === JSON.stringify(before));

  // 壞檔
  const bad = path.join(os.tmpdir(), 'bad.json'); fs.writeFileSync(bad, '{ not json');
  await input.uploadFile(bad); await waitText(page, '匯入失敗');
  log('bad file message:', await page.$eval('.notice.bad, .error', (n) => n.innerText).catch(() => 'shown'));

  // 刪掉一個示範科目再恢復
  await page.evaluate(() => new Promise((res) => { const r = indexedDB.open('athena'); r.onsuccess = () => { const tx = r.result.transaction('subjects', 'readwrite'); tx.objectStore('subjects').delete('demo-ds'); tx.oncomplete = res; }; }));
  await clickText(page, '恢復示範'); await waitText(page, '示範科目已恢復');
  log('restore demo -> subjects:', (await idb(page, 'subjects')).map((s) => s.name).join('、'), '| ds exams:', (await idb(page, 'exams')).filter((e) => e.subjectId === 'demo-ds').length);
} catch (e) { console.log('✖ FAILED:', e.message); process.exitCode = 1; }
finally { console.log('page errors:', errors.length ? errors : 'none'); await browser.close(); }

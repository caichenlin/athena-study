// 產生首屏標題專用的字型子集：只包含 hero 標題用到的字（思源宋體 Bold），幾 KB 而已，可以 preload。
// 其餘文字仍由 Google Fonts 依 unicode-range 分段載入。
// 用法：node scripts/hero-font.mjs   → public/fonts/hero-serif-700.woff2
// 改了首頁 hero 標題文字後要重跑。字型授權：SIL Open Font License（Noto Serif TC）。
import fs from 'node:fs';

const TEXT = '把講義，變成考場上的把握。';
const chars = [...new Set(TEXT)].join('');
// 用現代瀏覽器的 User-Agent，Google 才會回傳 woff2
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const css = await (await fetch(`https://fonts.googleapis.com/css2?family=Noto+Serif+TC:wght@700&text=${encodeURIComponent(chars)}`, { headers: { 'User-Agent': UA } })).text();
const url = css.match(/url\((https:[^)]+)\)/)?.[1];
if (!url) throw new Error('找不到字型網址：\n' + css);
const buf = Buffer.from(await (await fetch(url)).arrayBuffer());
fs.mkdirSync('public/fonts', { recursive: true });
fs.writeFileSync('public/fonts/hero-serif-700.woff2', buf);
console.log(`hero-serif-700.woff2：${chars.length} 字，${(buf.length / 1024).toFixed(1)} KB`);

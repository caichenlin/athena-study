// Logo：PNG → WebP（保留透明），PNG 留在原處當後備
// 用法：node scripts/optimize-logo.mjs   （需要 npm i --no-save sharp）
import sharp from 'sharp';

const dir = 'public/assets/';
const jobs = [
  // 徽章：側欄／標題列顯示約 40px，96px 給高解析螢幕；聊天頭像 30px 也用這張
  ['athena-emblem.png', 'athena-emblem-96.webp', 96],
  ['athena-emblem.png', 'athena-emblem-256.webp', 256],
  // 徽章＋文字整組（目前未用於版面，先備好）
  ['logo-full.png', 'logo-full.webp', null],
];
for (const [src, out, w] of jobs) {
  let img = sharp(dir + src);
  if (w) img = img.resize({ width: w, height: w, fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } });
  const info = await img.webp({ quality: 88, alphaQuality: 95, effort: 6 }).toFile(dir + out);
  console.log(`${out.padEnd(26)} ${info.width}x${info.height}  ${(info.size / 1024).toFixed(1)} KB`);
}

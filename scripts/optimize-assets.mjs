// 首頁素材最佳化：雕像 → 多尺寸 WebP（保留透明），封面／靜態圖 → WebP，影片重新壓縮＋手機版
// 需要（不寫進 package.json）：npm i --no-save sharp ffmpeg-static
// 用法：node scripts/optimize-assets.mjs
// 原始檔留在原處當後備（PNG / JPG）；影片原檔另存為 hero-source.mp4 不部署（.gitignore）
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
import ffmpeg from 'ffmpeg-static';

const DIR = 'public/assets';
const kb = (f) => `${Math.round(fs.statSync(f).size / 1024)} KB`;
const out = [];

// 雕像：240（App 內小插圖）、560（手機與一般桌機）、原寸（高解析螢幕）
for (const n of [1, 2, 3, 4]) {
  const src = path.join(DIR, `statue-${n}.png`);
  const meta = await sharp(src).metadata();
  for (const w of [240, 560, meta.width]) {
    const name = w === meta.width ? `statue-${n}-full.webp` : `statue-${n}-${w}.webp`;
    const dst = path.join(DIR, name);
    await sharp(src).resize({ width: w, withoutEnlargement: true }).webp({ quality: 80, alphaQuality: 90, effort: 6, smartSubsample: true }).toFile(dst);
    const m = await sharp(dst).metadata();
    out.push([name, `${m.width}×${m.height}`, kb(dst), `原 PNG ${kb(src)}`]);
  }
}

// 影片封面（首屏 LCP）與減少動態用的靜態圖
for (const [src, base] of [['hero-poster.jpg', 'hero-poster'], ['hero.png', 'hero']]) {
  for (const w of [1280, 1920]) {
    const dst = path.join(DIR, `${base}-${w}.webp`);
    await sharp(path.join(DIR, src)).resize({ width: w }).webp({ quality: 72, effort: 6 }).toFile(dst);
    out.push([path.basename(dst), `${w}w`, kb(dst), `原 ${src} ${kb(path.join(DIR, src))}`]);
  }
}

// 影片：保留原檔為 hero-source.mp4，重新壓縮成 1080p 與 720p（H.264、無音軌、faststart 讓瀏覽器邊下載邊播）
const source = path.join(DIR, 'hero-source.mp4');
if (!fs.existsSync(source)) fs.copyFileSync(path.join(DIR, 'hero.mp4'), source);
const encode = (dst, height, crf) => execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', source,
  '-an', '-c:v', 'libx264', '-preset', 'veryslow', '-crf', String(crf), '-profile:v', 'high', '-pix_fmt', 'yuv420p',
  '-vf', `scale=-2:${height}:flags=lanczos`, '-movflags', '+faststart', dst]);
// CRF 30：實測 1080p 從 1,941 KB 降到約 1,466 KB，與原檔逐格比較 PSNR 39.3 dB（肉眼幾乎看不出差異）。
// 畫面有大量漂浮光點，降噪（hqdn3d）反而會把光點抹掉且壓縮效果有限，所以不用。
encode(path.join(DIR, 'hero.mp4'), 1080, 30);
encode(path.join(DIR, 'hero-720.mp4'), 720, 30);
out.push(['hero.mp4', '1080p', kb(path.join(DIR, 'hero.mp4')), `原檔 ${kb(source)}`]);
out.push(['hero-720.mp4', '720p', kb(path.join(DIR, 'hero-720.mp4')), '手機用']);

console.table(out.map(([file, size, kbs, note]) => ({ file, size, kb: kbs, note })));

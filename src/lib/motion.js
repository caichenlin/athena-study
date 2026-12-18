// 動畫等級：減少動態 / 低階裝置自動降級
export const prefersReducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * 低階裝置或省電／省流量模式：CPU 核心 ≤ 4、記憶體 ≤ 4 GB、開啟省流量（Save-Data），或 2G/3G 網路。
 * 這些情況下首頁不播背景影片、不開平滑捲動與視差，只保留簡單的淡入。
 */
export function isLowEndDevice() {
  if (typeof navigator === 'undefined') return false;
  const c = navigator.connection;
  return (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4)
    || (navigator.deviceMemory && navigator.deviceMemory <= 4)
    || Boolean(c?.saveData)
    || /(^|-)2g|3g/.test(c?.effectiveType || '');
}

// 品牌標誌：徽章（WebP，PNG 後備）＋「Athena」＋小字「AI 讀書夥伴」。
// 首頁標題列與 App 側邊欄共用；不引用其他模組，首頁不會因此多載入 App 的程式。
// 文字顏色跟著父元素（currentColor），深色背景時自動變淺；徽章維持原樣。
const BASE = import.meta.env.BASE_URL;

export function Emblem({ size = 40, className = '' }) {
  return (
    <picture className={`emblem ${className}`}>
      <source type="image/webp" srcSet={`${BASE}assets/athena-emblem-96.webp 96w, ${BASE}assets/athena-emblem-256.webp 256w`} sizes={`${size}px`} />
      <img src={`${BASE}assets/athena-emblem.png`} alt="" width={size} height={size} decoding="async" />
    </picture>
  );
}

export default function Brand({ size = 40 }) {
  return (
    <span className="brand-lockup">
      <Emblem size={size} />
      <span className="brand-text">
        {/* 兩段之間的空白讓螢幕閱讀器念成「Athena AI 讀書夥伴」而不是黏在一起 */}
        <span className="brand-name">Athena</span>{' '}
        <span className="brand-sub">AI 讀書夥伴</span>
      </span>
    </span>
  );
}

// 首頁：古典學院 × 電影感。GSAP + ScrollTrigger 驅動捲動敘事，Lenis 平滑捲動。
// prefers-reduced-motion 時：不載入平滑捲動、不做任何位移動畫，內容直接完整顯示。
// 低階裝置（核心數/記憶體少、省流量）：不開平滑捲動與視差，只保留一次性的淡入。
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { prefersReducedMotion, isLowEndDevice } from '../lib/motion.js';
import Brand from '../components/Brand.jsx';
import '../styles/landing.css';

gsap.registerPlugin(ScrollTrigger);
const BASE = import.meta.env.BASE_URL;
const A = (f) => `${BASE}assets/${f}`;

/** 標題逐行淡入：每行包在遮罩裡 */
function Lines({ as: Tag = 'h2', lines, className = '' }) {
  return <Tag className={`lines ${className}`}>{lines.map((l, i) => <span className="line" key={i}><span>{l}</span></span>)}</Tag>;
}

/**
 * Hero 背景：
 * 1. 先顯示封面（WebP，依螢幕寬度選 1280 / 1920），它就是首屏最大的元素（LCP），index.html 已預先載入
 * 2. 頁面載入完、瀏覽器閒下來後才開始下載影片（手機用 720p），可以播放時再用 0.8 秒淡入
 * 減少動態、省流量、或影片失敗時，只顯示靜態圖。
 */
function HeroMedia() {
  const [still] = useState(() => prefersReducedMotion() || Boolean(navigator.connection?.saveData));
  const [videoSrc, setVideoSrc] = useState(null);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (still) return undefined;
    let idle;
    const start = () => { idle = (window.requestIdleCallback || setTimeout)(() => setVideoSrc(A(innerWidth < 900 ? 'hero-720.mp4' : 'hero.mp4')), { timeout: 1500 }); };
    if (document.readyState === 'complete') start(); else addEventListener('load', start, { once: true });
    return () => { removeEventListener('load', start); (window.cancelIdleCallback || clearTimeout)(idle); };
  }, [still]);
  return (
    <div className="hero-media" aria-hidden="true">
      <picture>
        <source type="image/webp" srcSet={still ? `${A('hero-1280.webp')} 1280w, ${A('hero-1920.webp')} 1920w` : `${A('hero-poster-1280.webp')} 1280w, ${A('hero-poster-1920.webp')} 1920w`} sizes="100vw" />
        <img className="hero-bg" src={A(still ? 'hero.png' : 'hero-poster.jpg')} alt="" width="1920" height="1080" fetchpriority="high" decoding="async" />
      </picture>
      {videoSrc && (
        <video className={`hero-bg hero-video ${playing ? 'on' : ''}`} src={videoSrc} autoPlay muted loop playsInline preload="auto"
          onPlaying={() => setPlaying(true)} onError={() => setVideoSrc(null)} />
      )}
      <div className="hero-shade" />
    </div>
  );
}

/** 雕像：WebP（560 / 原寸，依螢幕密度挑），PNG 當後備；寫明寬高避免版面跳動 */
const STATUE_SIZE = { 1: [741, 1010], 2: [815, 991], 3: [743, 965], 4: [793, 1004] };
function StatueImg({ n, eager }) {
  const [w, h] = STATUE_SIZE[n];
  return (
    <picture>
      <source type="image/webp" srcSet={`${A(`statue-${n}-560.webp`)} 560w, ${A(`statue-${n}-full.webp`)} ${w}w`} sizes="(max-width: 860px) 320px, 480px" />
      <img src={A(`statue-${n}.png`)} alt="" width={w} height={h} draggable="false" loading={eager ? 'eager' : 'lazy'} decoding="async" />
    </picture>
  );
}

const CHAPTERS = [
  {
    no: 'I', key: 'upload', bg: 'marble', statue: 1,
    eyebrow: 'Upload',
    title: ['把講義交給我，', '不管是哪一科。'],
    body: '上傳 PPT 或 PDF 講義與考古題，逐頁解析、標好頁碼。之後每一句重點、每一道題，都能點回原文那一頁。',
    mock: (
      <div className="mock mock-files">
        {[['統計學講義_第1-3章.pptx', '18 頁'], ['112學年期中考古題.pdf', '2 頁'], ['資料結構_上課講義.pdf', '17 頁']].map(([n, p], i) => (
          <div className="mock-file" key={n} style={{ '--i': i }}>
            <span className="mock-ext">{n.split('.').pop().toUpperCase()}</span>
            <span className="mock-name">{n}</span>
            <span className="mock-ok">✓ {p}</span>
            <span className="mock-bar"><i /></span>
          </div>
        ))}
      </div>
    ),
  },
  {
    no: 'II', key: 'learn', bg: 'cobalt', statue: 2, mirror: true,
    eyebrow: 'Quick learn',
    title: ['先抓重點，', '再談熟練。'],
    body: '自動切成章節，每章整理成可翻的重點卡、關鍵名詞與「容易考」提醒。每一點都附出處，懷疑時點一下就看到講義原文。',
    mock: (
      <div className="mock mock-card">
        <div className="mock-card-no">03</div>
        <div className="mock-card-t">中央極限定理</div>
        <ul>
          <li>n 夠大時，x̄ 的抽樣分配近似常態 <span className="mock-cite">講義 p.16</span></li>
          <li>標準誤 SE = σ / √n，n 變 4 倍 SE 減半</li>
          <li>是「樣本平均數」變常態，不是資料本身</li>
        </ul>
        <div className="mock-tip">⚑ 容易考：CLT 的條件與誤用</div>
      </div>
    ),
  },
  {
    no: 'III', key: 'exam', bg: 'ink', statue: 3, mirror: true,
    eyebrow: 'Mock exam',
    title: ['出題的 AI，', '旁邊坐著審題的 AI。'],
    body: '依考古題風格出台灣大學式的考卷：選擇、是非、填空、計算、申論。每題由第二個 AI 檢查是否超出範圍、答案是否正確、題意是否模糊，不合格就重出。',
    mock: (
      <div className="mock mock-review">
        <div className="mock-review-h">AI 審題紀錄</div>
        {[['範圍內', 'ok'], ['答案正確', 'ok'], ['題意清楚', 'bad'], ['重新生成 → 通過', 'ok']].map(([t, s], i) => (
          <div className={`mock-check ${s}`} key={t} style={{ '--i': i }}><span>{s === 'ok' ? '✓' : '✕'}</span>{t}</div>
        ))}
        <div className="mock-timer">⏱ 49:12　第 4 / 10 題</div>
      </div>
    ),
  },
  {
    no: 'IV', key: 'weak', bg: 'marble', statue: 4,
    eyebrow: 'Mistakes & weakness',
    title: ['錯過的題，', '會回頭教你。'],
    body: '交卷後自動批改，計算與申論題由 AI 依評分標準給部分分數。錯題自動進錯題本，AI 引用講義原文講解，還能再練一題類似的。',
    mock: (
      <div className="mock mock-bars">
        {[['敘述統計', 100], ['機率分配', 75], ['抽樣與信賴區間', 20]].map(([t, v]) => (
          <div className="mock-bar-row" key={t}><span>{t}</span><span className="mock-track"><i style={{ '--w': `${v}%` }} className={v < 60 ? 'low' : ''} /></span><b>{v}%</b></div>
        ))}
        <div className="mock-explain">「標準誤用錯了：抽 16 杯時應該用 σ/√n = 2，而不是 σ = 8。」<span className="mock-cite">講義 p.16</span></div>
      </div>
    ),
  },
  {
    no: 'V', key: 'plan', bg: 'cobalt', statue: null,
    eyebrow: 'Next round',
    title: ['下一輪，', '只練你需要的。'],
    body: '依各章得分率、題型表現與錯題，AI 規劃下一輪的章節比重和難度，每一項都說明理由。你確認之後，一鍵出題。',
    mock: (
      <div className="mock mock-plan">
        {[['抽樣與信賴區間', 6, '基礎', '得分率 20%，錯題集中在 SE'], ['機率分配', 3, '中等', '得分率 75%，維持手感'], ['敘述統計', 2, '困難', '得分率 100%，提高難度']].map(([t, n, d, r]) => (
          <div className="mock-plan-row" key={t}><b>{t}</b><span className="mock-n">{n} 題</span><span className="mock-d">{d}</span><small>{r}</small></div>
        ))}
        <div className="mock-go">確認並產生考卷 →</div>
      </div>
    ),
  },
];

export default function Landing() {
  const root = useRef(null);

  useEffect(() => {
    const reduce = prefersReducedMotion();
    const lite = isLowEndDevice();
    document.documentElement.classList.add('landing-html');
    // 捲動後標題列加上半透明底，內容捲到下面時不會和標誌疊在一起
    const onScroll = () => root.current?.classList.toggle('scrolled', scrollY > 24);
    addEventListener('scroll', onScroll, { passive: true }); onScroll();
    if (reduce) {
      root.current.classList.add('static');
      return () => { removeEventListener('scroll', onScroll); document.documentElement.classList.remove('landing-html'); };
    }
    if (lite) root.current.classList.add('lite');

    // 平滑捲動：duration 0.9＋指數減速，滾輪停下時收得乾脆，不會有「黏」的拖尾；觸控裝置用原生捲動
    let lenis = null;
    let tick = null;
    if (!lite) {
      lenis = new Lenis({ duration: 0.9, easing: (t) => Math.min(1, 1.001 - 2 ** (-10 * t)), smoothWheel: true, wheelMultiplier: 1, touchMultiplier: 1.2 });
      lenis.on('scroll', ScrollTrigger.update);
      tick = (t) => lenis.raf(t * 1000);
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);
    }
    // scrub 用一點點延遲（0.6 秒追上），比 true（完全同步）更柔順，又不會感覺落後
    const SCRUB = 0.6;

    const ctx = gsap.context(() => {
      // Hero：逐行浮現、捲動時文字上移淡出、背景放大（全部只動 transform / opacity）
      gsap.from('.hero .line > span', { yPercent: 110, duration: 1.2, ease: 'power4.out', stagger: 0.12, delay: 0.15 });
      // 副標是首頁的 LCP 元素（最大的文字區塊）：不能從透明淡入，否則 LCP 要等動畫才記錄，
      // 而且會把同時下載完的中文字型（約 1.6 MB）算進 LCP 的相依資源，手機 Lighthouse 會從 2 秒跳到 12 秒。
      // 只做位移；按鈕與捲動提示照樣淡入
      gsap.from('.hero-sub', { y: 16, duration: 1, ease: 'power2.out', delay: 0.7 });
      gsap.from('.hero-cta, .scroll-cue', { opacity: 0, y: 16, duration: 1, ease: 'power2.out', stagger: 0.1, delay: 0.8 });
      if (!lite) {
        gsap.to('.hero-copy', { yPercent: -30, opacity: 0, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: SCRUB } });
        gsap.to('.hero-media', { scale: 1.12, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: SCRUB } });
      }

      // 色塊轉場：固定背景層裡疊了四種顏色，切換時只改各層的 opacity（CSS transition），不重畫背景色。
      // 每次捲動都重新判斷「目前在畫面 55% 高度的那一段」，快速跳轉（點連結、拖捲軸）也不會停在錯的顏色。
      const blocks = gsap.utils.toArray('.hero, .chapter, .finale');
      let current = null;
      // 先存下節點：離開首頁時 ScrollTrigger 可能在元件卸載後還觸發一次 onRefresh，那時 root.current 已是 null
      const landingEl = root.current;
      const syncBg = () => {
        const line = innerHeight * 0.55;
        const sec = blocks.find((b) => { const r = b.getBoundingClientRect(); return r.top <= line && r.bottom > line; }) || blocks.at(-1);
        const tone = sec.dataset.bg || 'night';
        if (tone === current) return;
        current = tone;
        if (landingEl) landingEl.dataset.tone = tone;
      };
      ScrollTrigger.create({ start: 0, end: 'max', onUpdate: syncBg, onRefresh: syncBg });
      syncBg();
      gsap.utils.toArray('.chapter').forEach((sec) => {
        // 逐行淡入
        gsap.from(sec.querySelectorAll('.line > span'), { yPercent: 110, duration: 1, ease: 'power4.out', stagger: 0.1, scrollTrigger: { trigger: sec, start: 'top 70%' } });
        gsap.from(sec.querySelectorAll('.ch-body, .ch-no, .ch-eyebrow'), { opacity: 0, y: 24, duration: 1, ease: 'power2.out', stagger: 0.08, scrollTrigger: { trigger: sec, start: 'top 68%' } });
        const statue = sec.querySelector('.statue');
        if (statue) {
          // 換場：雕像淡入＋微微放大（原本還有 brightness 濾鏡，會每格重繪，拿掉）
          gsap.from(statue.querySelector('img'), { opacity: 0, scale: 0.94, duration: 1.4, ease: 'power2.out', scrollTrigger: { trigger: sec, start: 'top 75%' } });
          if (!lite) gsap.fromTo(statue, { yPercent: 10 }, { yPercent: -10, ease: 'none', scrollTrigger: { trigger: sec, start: 'top bottom', end: 'bottom top', scrub: SCRUB } });
        }
        if (lite) {
          gsap.from(sec.querySelector('.mock'), { opacity: 0, y: 30, duration: 0.9, ease: 'power2.out', scrollTrigger: { trigger: sec, start: 'top 70%' } });
        } else {
          // 視差：雕像慢、介面卡片快
          gsap.fromTo(sec.querySelector('.mock'), { yPercent: 18, opacity: 0 }, { yPercent: -6, opacity: 1, ease: 'none', scrollTrigger: { trigger: sec, start: 'top 85%', end: 'center 45%', scrub: SCRUB } });
          gsap.fromTo(sec.querySelector('.ch-numeral'), { yPercent: 30 }, { yPercent: -30, ease: 'none', scrollTrigger: { trigger: sec, start: 'top bottom', end: 'bottom top', scrub: SCRUB } });
        }
        // 卡片內的小動畫在進場時播一次
        ScrollTrigger.create({ trigger: sec, start: 'top 55%', once: true, onEnter: () => sec.classList.add('play') });
      });

      // 結尾
      gsap.from('.finale .line > span', { yPercent: 110, duration: 1.1, ease: 'power4.out', stagger: 0.1, scrollTrigger: { trigger: '.finale', start: 'top 65%' } });
      gsap.from('.finale-cta > *', { opacity: 0, y: 20, duration: 0.9, stagger: 0.1, ease: 'power2.out', scrollTrigger: { trigger: '.finale', start: 'top 55%' } });
    }, root);

    return () => {
      ctx.revert();
      if (tick) gsap.ticker.remove(tick);
      lenis?.destroy();
      removeEventListener('scroll', onScroll);
      document.documentElement.classList.remove('landing-html');
    };
  }, []);

  return (
    <div className="landing" ref={root} data-tone="night">
      <div className="bg-layer" aria-hidden="true">{['night', 'marble', 'cobalt', 'ink'].map((t) => <i key={t} data-t={t} />)}</div>
      <header className="l-head">
        <Link to="/" className="l-logo" aria-label="Athena AI 讀書夥伴，回到首頁"><Brand /></Link>
        <nav className="l-nav">
          <Link to="/app?subject=demo-stats">瀏覽示範</Link>
          <Link className="l-enter" to="/app">進入 App →</Link>
        </nav>
      </header>

      <section className="hero">
        <HeroMedia />
        <div className="hero-copy">
          <div className="hero-eyebrow">ATHENA · AI STUDY COMPANION</div>
          <Lines as="h1" className="hero-title" lines={['把講義，', '變成考場上的把握。']} />
          <p className="hero-sub">上傳任何一科的講義與考古題——速學重點、模擬考、批改、錯題本、弱點分析，一路陪你到下一輪。</p>
          <div className="hero-cta">
            <Link className="btn l-btn primary" to="/app/subjects">開始使用</Link>
            <Link className="btn l-btn ghost-light" to="/app?subject=demo-stats">瀏覽示範</Link>
          </div>
        </div>
        <div className="scroll-cue" aria-hidden="true"><span>SCROLL</span><i /></div>
      </section>

      {CHAPTERS.map((c, i) => (
        <section key={c.key} className={`chapter ch-${c.key} tone-${c.bg} ${i % 2 ? 'flip' : ''}`} data-bg={c.bg}>
          {/* 背景大羅馬數字是裝飾：用 CSS ::before 畫，不算頁面文字（無障礙檢查也不會把它當低對比內文） */}
          <div className="ch-numeral" data-n={c.no} aria-hidden="true" />
          <div className="ch-text">
            <div className="ch-no">{c.no} / V</div>
            <div className="ch-eyebrow">{c.eyebrow}</div>
            <Lines lines={c.title} />
            <p className="ch-body">{c.body}</p>
          </div>
          <div className={`ch-visual ${c.statue ? '' : 'no-statue'}`}>
            {c.statue && (
              // 三層分工：.statue 做視差、.statue-flip 做左右翻轉、img 做進場淡入，互不覆蓋 transform
              <div className={`statue statue-${c.statue}`}>
                <div className={`statue-flip ${c.mirror ? 'mirror' : ''}`}>
                  <StatueImg n={c.statue} eager={i === 0} />
                </div>
              </div>
            )}
            {c.mock}
          </div>
        </section>
      ))}

      <section className="finale">
        <div className="finale-inner">
          <div className="ch-eyebrow">Begin</div>
          <Lines lines={['今晚就開始，', '下一次考試見真章。']} />
          <div className="finale-cta">
            <Link className="btn l-btn gold-cta" to="/app/subjects">開始使用</Link>
            <Link className="btn l-btn ghost-light" to="/app?subject=demo-stats">瀏覽示範</Link>
          </div>
          <p className="finale-note">不需要註冊。資料只存在你的瀏覽器；AI 功能使用你自己的 Gemini API key。</p>
        </div>
      </section>
      <footer className="l-foot">Athena · 政大 TAICA 生成式 AI 期末專題</footer>
    </div>
  );
}

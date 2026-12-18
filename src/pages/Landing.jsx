// 首頁：古典學院 × 電影感。GSAP + ScrollTrigger 驅動捲動敘事，Lenis 平滑捲動。
// prefers-reduced-motion 時：不載入平滑捲動、不做任何位移動畫，內容直接完整顯示。
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import Statue from '../components/Statue.jsx';
import '../styles/landing.css';

gsap.registerPlugin(ScrollTrigger);
const BASE = import.meta.env.BASE_URL;

/** 標題逐行淡入：每行包在遮罩裡 */
function Lines({ as: Tag = 'h2', lines, className = '' }) {
  return <Tag className={`lines ${className}`}>{lines.map((l, i) => <span className="line" key={i}><span>{l}</span></span>)}</Tag>;
}

/** 沒有 hero.mp4 時的背景：漂浮的金色光點 */
function Particles() {
  const ref = useRef(null);
  useEffect(() => {
    const cv = ref.current; const ctx = cv.getContext('2d');
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let w, h, raf; const dpr = Math.min(2, devicePixelRatio || 1);
    const resize = () => { w = cv.clientWidth; h = cv.clientHeight; cv.width = w * dpr; cv.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
    resize(); addEventListener('resize', resize);
    const N = Math.round(Math.min(90, (w * h) / 14000));
    const ps = Array.from({ length: N }, () => ({ x: Math.random() * w, y: Math.random() * h, r: Math.random() * 1.6 + 0.4, v: Math.random() * 0.25 + 0.05, a: Math.random() * Math.PI * 2 }));
    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      for (const p of ps) {
        p.y -= p.v; p.a += 0.01; p.x += Math.sin(p.a) * 0.15;
        if (p.y < -5) { p.y = h + 5; p.x = Math.random() * w; }
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(243,233,207,${0.25 + 0.35 * Math.abs(Math.sin(p.a))})`; ctx.fill();
      }
      if (!reduce) raf = requestAnimationFrame(draw);
    };
    draw();
    return () => { cancelAnimationFrame(raf); removeEventListener('resize', resize); };
  }, []);
  return <canvas ref={ref} className="particles" aria-hidden="true" />;
}

function HeroMedia() {
  const [video, setVideo] = useState(true);
  return (
    <div className="hero-media" aria-hidden="true">
      <div className="hero-glow" />
      {video
        ? <video className="hero-video" src={`${BASE}assets/hero.mp4`} autoPlay muted loop playsInline onError={() => setVideo(false)} />
        : <Particles />}
      <div className="hero-vignette" />
    </div>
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
    no: 'II', key: 'learn', bg: 'cobalt', statue: 2,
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
    no: 'III', key: 'exam', bg: 'ink', statue: 3,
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
    no: 'V', key: 'plan', bg: 'cobalt', statue: 1,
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
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.documentElement.classList.add('landing-html');
    if (reduce) { root.current.classList.add('static'); return () => document.documentElement.classList.remove('landing-html'); }

    const lenis = new Lenis({ duration: 1.1, smoothWheel: true });
    lenis.on('scroll', ScrollTrigger.update);
    const tick = (t) => lenis.raf(t * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    const ctx = gsap.context(() => {
      // Hero：逐行浮現、捲動時文字上移淡出、背景放大
      gsap.from('.hero .line > span', { yPercent: 110, duration: 1.2, ease: 'power4.out', stagger: 0.12, delay: 0.15 });
      gsap.from('.hero-sub, .hero-cta, .scroll-cue', { opacity: 0, y: 16, duration: 1, ease: 'power2.out', stagger: 0.1, delay: 0.7 });
      gsap.to('.hero-copy', { yPercent: -30, opacity: 0, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true } });
      gsap.to('.hero-media', { scale: 1.12, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true } });

      // 色塊轉場：固定背景層隨「目前在畫面 55% 高度的那一段」換色。
      // 每次捲動都重新判斷，而不是靠各段 enter/leave 事件，快速跳轉（點連結、拖捲軸）也不會停在錯的顏色。
      const COLORS = { marble: '#f6f3ec', cobalt: '#1f3bd6', ink: '#101018', night: '#0d1b66' };
      const blocks = gsap.utils.toArray('.hero, .chapter, .finale');
      let current = null;
      const syncBg = () => {
        const line = innerHeight * 0.55;
        const sec = blocks.find((b) => { const r = b.getBoundingClientRect(); return r.top <= line && r.bottom > line; }) || blocks.at(-1);
        const tone = sec.dataset.bg || 'night';
        if (tone === current) return;
        current = tone;
        gsap.to('.bg-layer', { backgroundColor: COLORS[tone], duration: 0.7, ease: 'power2.inOut', overwrite: true });
      };
      ScrollTrigger.create({ start: 0, end: 'max', onUpdate: syncBg, onRefresh: syncBg });
      syncBg();
      gsap.utils.toArray('.chapter').forEach((sec) => {
        // 逐行淡入
        gsap.from(sec.querySelectorAll('.line > span'), { yPercent: 110, duration: 1, ease: 'power4.out', stagger: 0.1, scrollTrigger: { trigger: sec, start: 'top 70%' } });
        gsap.from(sec.querySelectorAll('.ch-body, .ch-no, .ch-eyebrow'), { opacity: 0, y: 24, duration: 1, ease: 'power2.out', stagger: 0.08, scrollTrigger: { trigger: sec, start: 'top 68%' } });
        // 視差：雕像慢、介面卡片快
        gsap.fromTo(sec.querySelector('.statue'), { yPercent: 12 }, { yPercent: -12, ease: 'none', scrollTrigger: { trigger: sec, start: 'top bottom', end: 'bottom top', scrub: true } });
        gsap.fromTo(sec.querySelector('.mock'), { yPercent: 18, opacity: 0 }, { yPercent: -6, opacity: 1, ease: 'none', scrollTrigger: { trigger: sec, start: 'top 85%', end: 'center 45%', scrub: true } });
        gsap.fromTo(sec.querySelector('.ch-numeral'), { yPercent: 30 }, { yPercent: -30, ease: 'none', scrollTrigger: { trigger: sec, start: 'top bottom', end: 'bottom top', scrub: true } });
        // 卡片內的小動畫在進場時播一次
        ScrollTrigger.create({ trigger: sec, start: 'top 55%', once: true, onEnter: () => sec.classList.add('play') });
      });

      // 結尾
      gsap.from('.finale .line > span', { yPercent: 110, duration: 1.1, ease: 'power4.out', stagger: 0.1, scrollTrigger: { trigger: '.finale', start: 'top 65%' } });
      gsap.from('.finale-cta > *', { opacity: 0, y: 20, duration: 0.9, stagger: 0.1, ease: 'power2.out', scrollTrigger: { trigger: '.finale', start: 'top 55%' } });
    }, root);

    return () => {
      ctx.revert(); gsap.ticker.remove(tick); lenis.destroy();
      document.documentElement.classList.remove('landing-html');
    };
  }, []);

  return (
    <div className="landing" ref={root}>
      <div className="bg-layer" aria-hidden="true" />
      <header className="l-head">
        <Link to="/" className="l-logo"><span className="brand-mark">A</span> Athena</Link>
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
          <div className="ch-numeral" aria-hidden="true">{c.no}</div>
          <div className="ch-text">
            <div className="ch-no">{c.no} / V</div>
            <div className="ch-eyebrow">{c.eyebrow}</div>
            <Lines lines={c.title} />
            <p className="ch-body">{c.body}</p>
          </div>
          <div className="ch-visual">
            <Statue n={c.statue} tone={c.bg === 'marble' ? 'light' : 'dark'} />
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

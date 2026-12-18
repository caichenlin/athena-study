# Athena — AI 讀書夥伴

政大 TAICA「生成式 AI：文字與圖像生成」期末專題。

上傳任何一科的講義（PPT / PDF）與考古題 → 快速學習重點 → 台灣大學風格模擬考（AI 出題 + AI 審題）→ 批改 → 錯題本 → 弱點分析 → 規劃下一輪。

**線上版**：https://caichenlin.github.io/athena-study/

## 功能

| | 功能 | 生成式 AI 技術 |
|---|---|---|
| A | 科目管理、上傳講義與考古題（pdf.js / JSZip 逐頁解析） | |
| B | 講義檢索，所有生成內容附可點的出處頁碼 | RAG（BM25 + 中文二字詞） |
| C | 快速學習：自動分章、重點卡、關鍵名詞、容易考 | 結構化輸出（JSON） |
| D | 考古題出題風格分析 | |
| E | 模擬考：出題 → 第二個 AI 審題 → 不合格重出（最多 2 次），審題紀錄可查看 | Reflection |
| F | 批改（計算/申論由 AI 依評分標準給分，會用計算機工具驗算）、錯題本、AI 回頭講解、再練一題類似的 | Tool Use |
| G | 學習助理：多步驟呼叫工具（查講義、查錯題、查各章表現、出練習卷） | Tool Use Agent |
| H | 儀表板（各章得分率、成績趨勢、題型表現）、AI 規劃下一輪 | Planning |
| I | 示範模式：沒有 API key 也能逛完整流程 | |
| J | 設定：Gemini / Groq、模型、匯出匯入、清除資料 | |

開發過程、遇到的問題與設計取捨記錄在 [DEVLOG.md](DEVLOG.md)。

## 使用

1. 打開網站，按「瀏覽示範」可以直接看兩個內建科目。
2. 要用自己的講義：到「設定」輸入 [Gemini API key](https://aistudio.google.com/apikey)。Key 只存在你的瀏覽器（localStorage），不會上傳到任何伺服器，只會直接送到 Google 的 API。

## 本機開發

```bash
npm install
npm run dev        # http://localhost:5173/athena-study/
npm test           # 單元測試
npm run build
```

重新產生示範資料（需要在 `.env` 設定 `GEMINI_API_KEY`，`.env` 不會被 commit）：

```bash
node scripts/generate-demo.mjs
```

首頁的影片與雕像圖可以替換，說明見 [public/assets/README.md](public/assets/README.md)。

## 技術

Vite + React、Dexie（IndexedDB）、pdf.js、JSZip、Chart.js、GSAP + ScrollTrigger、Lenis。純前端，部署在 GitHub Pages。

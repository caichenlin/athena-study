import test from 'node:test';
import assert from 'node:assert/strict';
import { delatex, stripLinks } from '../src/lib/text.js';
test('stripLinks removes made-up links and URLs, keeps cites', () => {
  // 回報的實例：整行只有連結 → 整行拿掉
  assert.equal(stripLinks('練習卷準備好了！\n[開始統計學練習卷](https://athena.exam.mock/stats-123)'), '練習卷準備好了！');
  assert.equal(stripLinks('練習卷好了：\n👉 [開始練習](https://athena.app/exam/1)'), '練習卷好了：');
  assert.equal(stripLinks('- [點我作答](https://x.test/a)\n- 第二點'), '- 第二點');
  // 句中連結只留文字
  assert.equal(stripLinks('可以參考[信賴區間講義](https://fake.edu/ci)複習。'), '可以參考信賴區間講義複習。');
  // 裸網址與角括號網址
  assert.equal(stripLinks('詳見 https://athena.exam.mock/abc 這份。'), '詳見 這份。');
  assert.equal(stripLinks('網址 <https://a.b/c> 在這'), '網址 在這');
  assert.equal(stripLinks('（www.fake.com）請看下方卡片'), '請看下方卡片');
  // 圖片語法
  assert.equal(stripLinks('圖：![示意](https://img.x/y.png)'), '圖：');
  // 串流中尚未完成的連結
  assert.equal(stripLinks('點這裡 [開始練習](https://athena.ex'), '點這裡 開始練習');
  // 出處標記與一般方括號不受影響
  assert.equal(stripLinks('定義如下 [[c:abc_p3]]。'), '定義如下 [[c:abc_p3]]。');
  assert.equal(stripLinks('區間 [a, b] 的長度'), '區間 [a, b] 的長度');
  assert.equal(stripLinks('沒有連結'), '沒有連結');
});
test('delatex converts common math to readable text', () => {
  assert.equal(delatex('則 $n_0$ 與 $n_2$ 的關係為 $n_0 = n_2 + 1$'), '則 n₀ 與 n₂ 的關係為 n₀ = n₂ + 1');
  assert.equal(delatex('$\\frac{\\sigma}{\\sqrt{n}}$'), 'σ/√n');
  assert.equal(delatex('$O(n^2)$ 與 $2^{n}$ 與 $x^{n-1}$'), 'O(n²) 與 2ⁿ 與 x⁽ⁿ⁻¹⁾'.replace('⁽ⁿ⁻¹⁾', 'ⁿ⁻¹'));
  assert.equal(delatex('$\\lfloor i/2 \\rfloor$'), '⌊ i/2 ⌋');
  assert.equal(delatex('$a \\times b \\le c$'), 'a × b ≤ c');
  assert.equal(delatex('價格 $100 元'), '價格 $100 元');          // 單一 $ 不動
  assert.equal(delatex('沒有數學'), '沒有數學');
});

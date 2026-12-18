// 安全的數學運算式求值（不用 eval），給 AI 批改時的 calculate 工具使用
// 支援：+ - * / ^ ( )、! 階乘、sqrt abs ln log exp round、C(n,k) / P(n,k)、phi(z) 標準常態累積機率、pi、e
const FUNCS = {
  sqrt: Math.sqrt, abs: Math.abs, ln: Math.log, log: Math.log10, log2: Math.log2, exp: Math.exp,
  floor: Math.floor, ceil: Math.ceil, sin: Math.sin, cos: Math.cos, tan: Math.tan,
  round: (x, d = 0) => Math.round(x * 10 ** d) / 10 ** d,
  min: Math.min, max: Math.max,
  C: (n, k) => comb(n, k), comb: (n, k) => comb(n, k),
  P: (n, k) => fact(n) / fact(n - k), perm: (n, k) => fact(n) / fact(n - k),
  fact: (n) => fact(n),
  phi: (z) => normCdf(z), normcdf: (z) => normCdf(z),
};
const CONSTS = { pi: Math.PI, e: Math.E };

function fact(n) {
  if (!Number.isInteger(n) || n < 0 || n > 170) throw new Error('階乘只接受 0–170 的整數');
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
}
function comb(n, k) {
  if (!Number.isInteger(n) || !Number.isInteger(k) || k < 0 || k > n) throw new Error('C(n,k) 需要 0 ≤ k ≤ n 的整數');
  let r = 1;
  for (let i = 1; i <= Math.min(k, n - k); i++) r = (r * (n - i + 1)) / i;
  return Math.round(r);
}
// Abramowitz–Stegun 7.1.26 近似，誤差 < 1.5e-7
function normCdf(z) {
  const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(z * z) / 2);
  return z >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}

function normalize(src) {
  // 上標要在 NFKC 之前處理，否則 NFKC 會把 ² 變成普通的 2
  return String(src).replace(/²/g, '^2').replace(/³/g, '^3').normalize('NFKC')
    .replace(/[×✕]/g, '*').replace(/÷/g, '/').replace(/[−–—]/g, '-')
    .replace(/√\s*\(/g, 'sqrt(').replace(/√\s*([\d.]+)/g, 'sqrt($1)')
    .replace(/π/g, 'pi')
    .replace(/(\d),(?=\d{3}\b)/g, '$1'); // 1,000 → 1000
}

export function evaluate(src) {
  const s = normalize(src);
  if (s.length > 300) throw new Error('運算式太長');
  let i = 0;
  const peek = () => s[i];
  const skip = () => { while (s[i] === ' ') i++; };
  const expect = (c) => { skip(); if (s[i] !== c) throw new Error(`預期「${c}」，位置 ${i}`); i++; };

  function primary() {
    skip();
    const c = peek();
    if (c === '(') { i++; const v = expr(); expect(')'); return v; }
    if (c === '-') { i++; return -power(); }
    if (c === '+') { i++; return power(); }
    const num = s.slice(i).match(/^\d*\.?\d+(?:e[+-]?\d+)?/i);
    if (num) { i += num[0].length; return parseFloat(num[0]); }
    const id = s.slice(i).match(/^[a-zA-Z_]\w*/);
    if (id) {
      i += id[0].length;
      skip();
      if (peek() === '(') {
        // 用 hasOwn 避免取到原型鏈上的 constructor / toString 等
        const name = Object.hasOwn(FUNCS, id[0]) ? id[0] : id[0].toLowerCase();
        const fn = Object.hasOwn(FUNCS, name) ? FUNCS[name] : null;
        if (!fn) throw new Error(`不支援的函數：${id[0]}`);
        i++;
        const args = [];
        skip();
        if (peek() !== ')') { args.push(expr()); skip(); while (peek() === ',') { i++; args.push(expr()); skip(); } }
        expect(')');
        return fn(...args);
      }
      const k = id[0].toLowerCase();
      if (Object.hasOwn(CONSTS, k)) return CONSTS[k];
      throw new Error(`未知的名稱：${id[0]}`);
    }
    throw new Error(`無法解析，位置 ${i}`);
  }
  function postfix() {
    let v = primary();
    skip();
    while (peek() === '!') { i++; v = fact(v); skip(); }
    return v;
  }
  function power() {
    const base = postfix();
    skip();
    if (peek() === '^') { i++; return base ** unaryPow(); }
    return base;
  }
  function unaryPow() { skip(); if (peek() === '-') { i++; return -power(); } return power(); }
  function term() {
    let v = power();
    for (;;) {
      skip();
      const c = peek();
      if (c === '*') { i++; v *= power(); } else if (c === '/') { i++; v /= power(); } else if (c === '(' || /[a-z\d]/i.test(c || '')) { v *= power(); } else return v; // 隱含乘法 2(3+4)、2pi
    }
  }
  function expr() {
    let v = term();
    for (;;) {
      skip();
      if (peek() === '+') { i++; v += term(); } else if (peek() === '-') { i++; v -= term(); } else return v;
    }
  }
  const v = expr();
  skip();
  if (i < s.length) throw new Error(`多餘的字元：「${s.slice(i)}」`);
  if (!Number.isFinite(v)) throw new Error('結果不是有限數值（可能除以 0）');
  return v;
}

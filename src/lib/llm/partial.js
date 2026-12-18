// 串流中的「半截 JSON」解析：把目前收到的文字補上缺的引號與括號後解析。
// 例：'{"cards":[{"title":"樣本平均","body":"中央極限' → {cards:[{title:'樣本平均', body:'中央極限'}]}
// 補不起來（例如停在 key 一半、true 只到 tru）就往回退到上一個逗號或左括號再試。

function scan(str) {
  const stack = [];
  const cuts = []; // 可以安全截斷的位置（字串外的逗號之前、左括號之後）
  let inStr = false;
  let esc = false;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === '{' || ch === '[') { stack.push(ch === '{' ? '}' : ']'); cuts.push(i + 1); }
    else if (ch === '}' || ch === ']') stack.pop();
    else if (ch === ',') cuts.push(i);
  }
  return { stack, cuts, inStr, esc };
}

function close(str) {
  const { stack, inStr, esc } = scan(str);
  let out = str;
  if (inStr) {
    if (esc) out = out.slice(0, -1);
    // 避免截在 \u 跳脫序列中間
    out = out.replace(/\\u[0-9a-fA-F]{0,3}$/, '');
    out += '"';
  }
  out = out.replace(/[\s,]+$/, '');
  return out + stack.reverse().join('');
}

export function parsePartialJSON(text) {
  let t = String(text || '').replace(/^\s*```(?:json)?\s*/i, '');
  const start = t.search(/[{[]/);
  if (start < 0) return null;
  t = t.slice(start);
  for (let i = 0; i < 12 && t; i++) {
    try { return JSON.parse(close(t)); } catch { /* 往回退 */ }
    const { cuts } = scan(t);
    const prev = cuts.filter((c) => c < t.length).pop();
    if (prev == null || prev <= 0) return null;
    t = t.slice(0, prev);
  }
  return null;
}

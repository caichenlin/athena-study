// 多步驟工具迴圈（function calling）。批改（F）與學習助理（G）共用。
// 流程：模型回 tool_calls → 程式執行工具 → 把結果以 role:"tool" 回傳 → 再問模型 … 直到模型直接回答或呼叫結束工具。
import { chat } from './provider.js';

/**
 * @param {object} opts
 * @param {Array} opts.messages
 * @param {Array<{name, description, parameters, run:(args)=>any}>} opts.tools
 * @param {string} [opts.finishTool]  呼叫到這個工具就結束（例如 submit_grade）
 * @param {number} [opts.maxSteps]
 * @param {(ev)=>void} [opts.onEvent]  {type:'tool_call'|'tool_result'|'message'|'delta', ...}
 * @param {boolean} [opts.stream]  串流：模型直接回答時，文字以 {type:'delta', text} 逐段回報
 * @returns {Promise<{content:string, messages:Array, trace:Array, finish:object|null, steps:number}>}
 */
export async function runToolLoop({ messages, tools, finishTool, maxSteps = 6, onEvent = () => {}, role = 'main', config, signal, temperature, stream = false }) {
  const schemas = tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } }));
  const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
  const msgs = [...messages];
  const trace = [];
  for (let step = 1; step <= maxSteps; step++) {
    // 最後一步若還沒結束，強制呼叫結束工具
    const force = finishTool && step === maxSteps ? { type: 'function', function: { name: finishTool } } : undefined;
    const onDelta = stream ? (_, full) => onEvent({ type: 'delta', step, text: full }) : undefined;
    const res = await chat({ messages: msgs, tools: schemas, toolChoice: force, role, config, signal, temperature, onDelta });
    const msg = { role: 'assistant', ...res.message };
    if (msg.content == null) msg.content = '';
    const calls = (msg.tool_calls || []).map((tc, i) => ({ ...tc, id: tc.id || `call_${step}_${i}` }));
    if (calls.length) msg.tool_calls = calls;
    msgs.push(msg);
    if (!calls.length) {
      onEvent({ type: 'message', content: res.content });
      return { content: res.content, messages: msgs, trace, finish: null, steps: step };
    }
    let finish = null;
    for (const tc of calls) {
      const name = tc.function?.name;
      let args = {};
      try { args = JSON.parse(tc.function?.arguments || '{}'); } catch { args = { _raw: tc.function?.arguments }; }
      const entry = { step, name, args, startedAt: Date.now() };
      onEvent({ type: 'tool_call', ...entry });
      let result;
      try {
        if (!byName[name]) throw new Error(`沒有這個工具：${name}`);
        result = await byName[name].run(args, { signal });
        entry.ok = true;
      } catch (e) {
        result = { error: e.message };
        entry.ok = false;
      }
      entry.result = result;
      entry.ms = Date.now() - entry.startedAt;
      trace.push(entry);
      onEvent({ type: 'tool_result', ...entry });
      msgs.push({ role: 'tool', tool_call_id: tc.id, name, content: JSON.stringify(result ?? null).slice(0, 12000) });
      if (name === finishTool && entry.ok) finish = args;
    }
    if (finish) return { content: '', messages: msgs, trace, finish, steps: step };
  }
  return { content: '', messages: msgs, trace, finish: null, steps: maxSteps, exhausted: true };
}

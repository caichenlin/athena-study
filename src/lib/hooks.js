import { useEffect, useState } from 'react';
import { getSettings, subscribeSettings, hasApiKey } from './settings.js';

export function useSettings() {
  const [s, set] = useState(getSettings);
  useEffect(() => subscribeSettings(set), []);
  return s;
}

export function useHasKey() {
  return hasApiKey(useSettings());
}

/** 包一個非同步動作：loading / error 狀態 */
export function useAsyncAction(fn) {
  const [state, setState] = useState({ loading: false, error: null });
  const run = async (...args) => {
    setState({ loading: true, error: null });
    try {
      const r = await fn(...args);
      setState({ loading: false, error: null });
      return r;
    } catch (e) {
      console.error(e);
      setState({ loading: false, error: e.message || String(e) });
      return undefined;
    }
  };
  return [run, state, setState];
}

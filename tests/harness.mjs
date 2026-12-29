
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export function loadApp(opts = {}) {
  const html = opts.html || readFileSync(join(ROOT, 'index.html'), 'utf8');
  const re = new RegExp('<script id="kdp-app">([\\s\\S]*?)</' + 'script>');
  const m = html.match(re);
  if (!m) throw new Error('kdp-app script block not found');
  const map = new Map();
  const ls = opts.ls || {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    clear: () => { map.clear(); },
    __dump: () => Object.fromEntries(map),
  };
  const doc = opts.doc || { getElementById: () => null, addEventListener: () => {}, querySelectorAll: () => [], readyState: 'complete' };
  const fetchImpl = opts.fetch || (async () => { throw new Error('fetch not stubbed'); });
  const fakeWindow = {};
  const fn = new Function('window', 'document', 'localStorage', 'fetch', m[1]);
  fn(fakeWindow, doc, ls, fetchImpl);
  if (!fakeWindow.FPS) throw new Error('window.FPS was not set');
  return { FPS: fakeWindow.FPS, ls, doc };
}
export const okFetch = (content) => async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content } }] }) });
export const failFetch = (status) => async () => ({ ok: false, status, json: async () => ({}) });

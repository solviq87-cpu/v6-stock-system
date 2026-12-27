// 只装载候选页隔离测试的浏览器 API。页面照常通过主工程 client.js 读取会话，
// 只在 fetch 边界提供测试回包，不替换页面的权限检查或放行匿名请求。
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';

export function installOwnerPageFixture(Element, routes, calls, { fallbackPath = false } = {}) {
  const device = randomUUID();
  const data = new Map([['qd_device', device], ['qd_role', 'edit']]);
  const storage = {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: key => data.delete(key),
  };
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
  window.localStorage = storage;
  document.removeEventListener ??= () => {};
  window.removeEventListener ??= () => {};
  location.origin = 'https://fayo.test';
  location.replace = path => { location.pathname = path; };
  document.createElement = name => Object.assign(new Element(), { tagName: name.toUpperCase() });
  globalThis.Option = class extends Element {
    constructor(text, value) { super(); this.textContent = text; this.value = value; }
  };
  Element.prototype.replaceChildren = function (...nodes) {
    this.innerHTML = '';
    this.textContent = '';
    this.children = [];
    this.append(...nodes);
  };
  Element.prototype.append = function (...nodes) {
    (this.children ??= []).push(...nodes);
    for (const node of nodes) this.textContent += node.textContent ?? String(node);
  };
  globalThis.fetch = async (input, { method, headers } = {}) => {
    const url = new URL(input, location.origin);
    const key = url.pathname + url.search;
    calls.push(key);
    assert.equal(url.origin, location.origin);
    assert.equal(method, 'GET');
    assert.equal(headers?.Authorization, 'Bearer ' + device);
    assert.equal(headers?.['X-QD-Token'], device);
    const body = routes[key] ?? (fallbackPath ? routes[url.pathname] : undefined)
      ?? (key === '/api/lock/status' ? { role: 'edit', local: false, hasPassword: true } : undefined);
    if (body === 401) return { status: 401, ok: false, json: async () => ({ error: 'unauthorized' }) };
    if (body === undefined) return { status: 500, ok: false, json: async () => ({ error: 'stub-500' }) };
    return { status: 200, ok: true, json: async () => body };
  };
}

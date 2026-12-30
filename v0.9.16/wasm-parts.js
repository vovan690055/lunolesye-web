// Local static transport adapter for official Godot 4.8 non-threaded WASM only.
// This does not change compiled engine/game bytes. No persistent fetch override.
(function (global) {
  'use strict';
  const spec = Object.freeze({"bytes":32012415,"sha256":"ff9a6dd128625680e56144c68144397c3ae8118f7b4af23ade85e5adee4446e0","parts":[{"name":"index.wasm.part-01.bin","bytes":16006208,"sha256":"cecb4d7cf8503d686c96c89e24c54840fd459a6e3620acc674f1601daa060e04"},{"name":"index.wasm.part-02.bin","bytes":16006207,"sha256":"2b1bfa9355e09420a5e623a287a68039b0840350475aaa7f5485be3f34408af7"}]});
  function hex(buffer) { return Array.from(new Uint8Array(buffer), n => n.toString(16).padStart(2, '0')).join(''); }
  async function reconstruct(fetchNative, base, notify, signal) {
    if (!global.crypto || !global.crypto.subtle) throw new Error('Для проверки движка требуется защищённое HTTPS-соединение.');
    const bytes = new Uint8Array(spec.bytes);
    let offset = 0;
    for (const part of spec.parts) {
      const url = new URL(part.name, base);
      if (url.origin !== base.origin) throw new Error('Некорректный адрес части игры.');
      const response = await fetchNative(url.href, { method:'GET', credentials:'omit', cache:'default', redirect:'error', signal });
      if (!response.ok) throw new Error(`Не удалось загрузить часть движка ${part.name}: HTTP ${response.status}`);
      const chunk = await response.arrayBuffer();
      if (chunk.byteLength !== part.bytes || hex(await global.crypto.subtle.digest('SHA-256', chunk)) !== part.sha256) {
        throw new Error(`Проверка части движка ${part.name} не прошла. Обновите страницу.`);
      }
      bytes.set(new Uint8Array(chunk), offset); offset += chunk.byteLength;
      if (typeof notify === 'function') notify(offset, spec.bytes);
    }
    if (offset !== spec.bytes || hex(await global.crypto.subtle.digest('SHA-256', bytes)) !== spec.sha256) {
      throw new Error('Проверка целостности движка не прошла. Обновите страницу.');
    }
    return new Response(bytes, { status:200, headers:{ 'Content-Type':'application/wasm', 'Content-Length':String(spec.bytes) } });
  }
  async function load(Engine, executable, baseURI, notify) {
    if (executable !== 'index') throw new Error('Некорректное имя движка.');
    const base = new URL(baseURI);
    const target = new URL('index.wasm', base).href;
    const original = global.fetch;
    const fetchNative = original.bind(global);
    let matched = 0;
    const wrapper = function(input, init) {
      const request = typeof Request !== 'undefined' && input instanceof Request ? input : null;
      let url;
      try { url = new URL(request ? request.url : input, base).href; } catch (_) { return fetchNative(input, init); }
      const method = String(init?.method || request?.method || 'GET').toUpperCase();
      const headers = new Headers(init?.headers || request?.headers || {});
      if (url !== target || method !== 'GET' || headers.has('range')) return fetchNative(input, init);
      matched++;
      return reconstruct(fetchNative, base, notify, init?.signal || request?.signal);
    };
    global.fetch = wrapper;
    try {
      // Official Engine.load requests precisely <executable>.wasm; it caches
      // the response for subsequent startGame/init. Keep the scope through retry.
      const response = await Engine.load(executable, spec.bytes);
      if (matched < 1) throw new Error('Движок не запросил необходимые части WASM.');
      return response;
    } finally {
      // Preserve other wrappers if an embedding environment replaced fetch.
      if (global.fetch === wrapper) global.fetch = original;
    }
  }
  global.LunolesyeWasm = Object.freeze({load, spec});
})(globalThis);

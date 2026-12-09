(function (root) {
  'use strict';
  const kinds = Object.freeze(['cutterCompensation', 'toolLengthCompensation', 'toolLibrary', 'materialRemoval3D']);
  function createRegistry() {
    const providers = new Map();
    return Object.freeze({
      kinds,
      register(kind, provider) {
        if (!kinds.includes(kind)) throw new TypeError(`未知模組類型：${kind}`);
        if (!provider || typeof provider.version !== 'string' || typeof provider.evaluate !== 'function') throw new TypeError('模組需提供 version 與 evaluate(context)');
        providers.set(kind, provider);
      },
      has(kind) { return providers.has(kind); },
      get(kind) { return providers.get(kind) || null; },
      capabilities() { return Object.fromEntries(kinds.map(kind => [kind, providers.has(kind)])); }
    });
  }
  const registry = createRegistry();
  root.CNCExtensions = registry;
  if (typeof module !== 'undefined' && module.exports) module.exports = {createRegistry, registry, kinds};
})(typeof window !== 'undefined' ? window : globalThis);

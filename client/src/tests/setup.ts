import '@testing-library/jest-dom';

// jsdom can leave `localStorage` undefined (opaque origin), but the app reads it
// during render. Provide a minimal in-memory Storage-compatible shim so tests
// mirror a real browser without coupling individual components to the test.
if (typeof globalThis.localStorage === 'undefined') {
  const store = new Map<string, string>();

  const localStorageShim: Storage = {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
  };

  Object.defineProperty(globalThis, 'localStorage', {
    value: localStorageShim,
    writable: true,
    configurable: true,
  });
}

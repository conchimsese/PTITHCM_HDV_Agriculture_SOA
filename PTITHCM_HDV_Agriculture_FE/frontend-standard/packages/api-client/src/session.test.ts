import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TokenPair } from '@agri/contracts';

const sampleTokens: TokenPair = {
  accountId: '11111111-1111-4111-8111-111111111111',
  role: 'FARMER',
  accessToken: 'access-token-example',
  refreshToken: 'refresh-token-example',
  tokenType: 'Bearer',
  expiresIn: 900,
};

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => store.get(key) ?? null,
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
  };
}

const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');

function setGlobalSessionStorage(storage: Storage | undefined) {
  if (storage === undefined) {
    Reflect.deleteProperty(globalThis, 'sessionStorage');
    return;
  }
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    writable: true,
    value: storage,
  });
}

afterEach(() => {
  vi.resetModules();
  if (originalDescriptor) {
    Object.defineProperty(globalThis, 'sessionStorage', originalDescriptor);
  } else {
    Reflect.deleteProperty(globalThis, 'sessionStorage');
  }
});

describe('sessionStorage persistence', () => {
  it('persists session via setTokenPair and hydrates on module reload', async () => {
    const storage = createMemoryStorage();
    setGlobalSessionStorage(storage);
    vi.resetModules();

    const firstImport = await import('./session');
    expect(firstImport.getSession()).toBeNull();

    firstImport.setTokenPair(sampleTokens);
    const storedRaw = storage.getItem(firstImport.SESSION_STORAGE_KEY);
    expect(storedRaw).toBeTruthy();

    vi.resetModules();
    const secondImport = await import('./session');
    expect(secondImport.getSession()).toEqual({
      accountId: sampleTokens.accountId,
      role: sampleTokens.role,
      tokens: sampleTokens,
      isDemo: false,
    });
  });

  it('removes stored session when setSession(null) is called', async () => {
    const storage = createMemoryStorage();
    setGlobalSessionStorage(storage);
    vi.resetModules();

    const sessionMod = await import('./session');
    sessionMod.setTokenPair(sampleTokens);
    expect(storage.getItem(sessionMod.SESSION_STORAGE_KEY)).not.toBeNull();

    sessionMod.setSession(null);
    expect(sessionMod.getSession()).toBeNull();
    expect(storage.getItem(sessionMod.SESSION_STORAGE_KEY)).toBeNull();
  });

  it('hydrates as null and clears corrupted or invalid stored data', async () => {
    const storage = createMemoryStorage();
    setGlobalSessionStorage(storage);

    storage.setItem('agri.soa.session', '{not-valid-json');
    vi.resetModules();
    const afterBadJson = await import('./session');
    expect(afterBadJson.getSession()).toBeNull();
    expect(storage.getItem(afterBadJson.SESSION_STORAGE_KEY)).toBeNull();

    storage.setItem(
      'agri.soa.session',
      JSON.stringify({ accountId: 'not-a-uuid', role: 'UNKNOWN', tokens: {}, isDemo: 'yes' }),
    );
    vi.resetModules();
    const afterInvalidShape = await import('./session');
    expect(afterInvalidShape.getSession()).toBeNull();
    expect(storage.getItem(afterInvalidShape.SESSION_STORAGE_KEY)).toBeNull();
  });

  it('works in memory without throwing when sessionStorage is undefined', async () => {
    setGlobalSessionStorage(undefined);
    vi.resetModules();

    const sessionMod = await import('./session');
    expect(sessionMod.getSession()).toBeNull();

    sessionMod.setTokenPair(sampleTokens);
    expect(sessionMod.getSession()?.accountId).toBe(sampleTokens.accountId);

    sessionMod.setSession(null);
    expect(sessionMod.getSession()).toBeNull();
  });
});

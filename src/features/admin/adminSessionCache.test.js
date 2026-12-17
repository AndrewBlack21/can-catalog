import { describe, expect, it } from 'vitest';
import {
  cacheAdmin,
  clearCachedAdmin,
  getCachedAdmin,
} from './adminSessionCache.js';

function createStorage() {
  const values = new Map();
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key),
  };
}

describe('admin session cache', () => {
  it('keeps authorization for the same user throughout the tab session', () => {
    const storage = createStorage();
    cacheAdmin('admin-1', storage);

    expect(getCachedAdmin('admin-1', storage)).toBe(true);
  });

  it('does not reuse an admin entry for a different user', () => {
    const storage = createStorage();
    cacheAdmin('admin-1', storage);

    expect(getCachedAdmin('user-2', storage)).toBe(false);
  });

  it('clears the cached authorization entry on sign-out', () => {
    const storage = createStorage();
    cacheAdmin('admin-1', storage);

    clearCachedAdmin(storage);

    expect(getCachedAdmin('admin-1', storage)).toBe(false);
  });

  it('fails closed when storage contains invalid JSON', () => {
    const storage = createStorage();
    storage.setItem('can-admin-session-v1', '{invalid');

    expect(getCachedAdmin('admin-1', storage)).toBe(false);
  });
});

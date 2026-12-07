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
  it('accepts a fresh cache entry for the same user', () => {
    const storage = createStorage();
    cacheAdmin('admin-1', storage, 10_000);

    expect(getCachedAdmin('admin-1', storage, 10_001)).toBe(true);
  });

  it('does not reuse an admin entry for a different user', () => {
    const storage = createStorage();
    cacheAdmin('admin-1', storage, 10_000);

    expect(getCachedAdmin('user-2', storage, 10_001)).toBe(false);
  });

  it('expires entries after the five-minute cache window', () => {
    const storage = createStorage();
    cacheAdmin('admin-1', storage, 10_000);

    expect(getCachedAdmin('admin-1', storage, 310_000)).toBe(false);
    expect(storage.getItem('can-admin-session-v1')).toBeNull();
  });

  it('rejects timestamps in the future', () => {
    const storage = createStorage();
    cacheAdmin('admin-1', storage, 20_000);

    expect(getCachedAdmin('admin-1', storage, 19_999)).toBe(false);
  });

  it('clears the cached authorization entry on sign-out', () => {
    const storage = createStorage();
    cacheAdmin('admin-1', storage, 10_000);

    clearCachedAdmin(storage);

    expect(getCachedAdmin('admin-1', storage, 10_001)).toBe(false);
  });

  it('fails closed when storage contains invalid JSON', () => {
    const storage = createStorage();
    storage.setItem('can-admin-session-v1', '{invalid');

    expect(getCachedAdmin('admin-1', storage, 10_001)).toBe(false);
  });
});

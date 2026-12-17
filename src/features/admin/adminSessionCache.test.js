import { describe, expect, it } from 'vitest';
import {
  cacheAdmin,
  clearCachedAdmin,
  getCachedAdmin,
  getCachedAdminUserId,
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
  it('keeps authorization for the same user and exposes the cached user id', () => {
    const storage = createStorage();
    cacheAdmin('admin-1', storage);

    expect(getCachedAdmin('admin-1', storage)).toBe(true);
    expect(getCachedAdminUserId(storage)).toBe('admin-1');
  });

  it('does not reuse an admin entry for a different user', () => {
    const storage = createStorage();
    cacheAdmin('admin-1', storage);

    expect(getCachedAdmin('user-2', storage)).toBe(false);
    expect(getCachedAdminUserId(storage)).toBeNull();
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

    expect(getCachedAdminUserId(storage)).toBeNull();
  });
});

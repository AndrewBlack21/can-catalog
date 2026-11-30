import test from 'node:test';
import assert from 'node:assert/strict';
import { cacheAdmin, clearCachedAdmin, getCachedAdmin } from '../src/features/admin/adminSessionCache.js';

function createStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
}

test('admin cache is reused only for the same user within five minutes', () => {
  const storage = createStorage();
  cacheAdmin('user-1', storage, 1_000);

  assert.equal(getCachedAdmin('user-1', storage, 2_000), true);
  assert.equal(getCachedAdmin('user-2', storage, 2_000), false);
  assert.equal(getCachedAdmin('user-1', storage, 302_000), false);
});

test('admin cache can be cleared on sign-out or failed authorization', () => {
  const storage = createStorage();
  cacheAdmin('user-1', storage, 1_000);
  clearCachedAdmin(storage);

  assert.equal(getCachedAdmin('user-1', storage, 2_000), false);
});

test('invalid cache data fails closed', () => {
  const storage = createStorage();
  storage.setItem('can-admin-session-v1', '{invalid');

  assert.equal(getCachedAdmin('user-1', storage, 2_000), false);
});

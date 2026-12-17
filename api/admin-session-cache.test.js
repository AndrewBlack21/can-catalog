import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cacheAdmin,
  clearCachedAdmin,
  getCachedAdmin,
  getCachedAdminUserId,
} from '../src/features/admin/adminSessionCache.js';

function createStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
}

test('admin cache is reused across tabs for the same user', () => {
  const storage = createStorage();
  cacheAdmin('user-1', storage);

  assert.equal(getCachedAdmin('user-1', storage), true);
  assert.equal(getCachedAdminUserId(storage), 'user-1');
  assert.equal(getCachedAdmin('user-2', storage), false);
});

test('admin cache can be cleared on sign-out', () => {
  const storage = createStorage();
  cacheAdmin('user-1', storage);
  clearCachedAdmin(storage);

  assert.equal(getCachedAdmin('user-1', storage), false);
});

test('invalid cache data fails closed', () => {
  const storage = createStorage();
  storage.setItem('can-admin-session-v1', '{invalid');

  assert.equal(getCachedAdminUserId(storage), null);
});

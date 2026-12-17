const CACHE_KEY = 'can-admin-session-v1';

function getStorage() {
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

export function getCachedAdminUserId(storage = getStorage()) {
  if (!storage) return null;

  try {
    const cached = JSON.parse(storage.getItem(CACHE_KEY) || 'null');
    return typeof cached?.userId === 'string' && cached.userId
      ? cached.userId
      : null;
  } catch {
    return null;
  }
}

export function getCachedAdmin(userId, storage = getStorage()) {
  if (!userId || !storage) return false;

  const cachedUserId = getCachedAdminUserId(storage);
  if (cachedUserId !== userId) {
    if (cachedUserId) clearCachedAdmin(storage);
    return false;
  }

  return true;
}

export function cacheAdmin(userId, storage = getStorage()) {
  if (!userId || !storage) return;

  try {
    // Shared across tabs in the same browser; cleared on sign-out/user change.
    storage.setItem(CACHE_KEY, JSON.stringify({ userId }));
  } catch {
    // Storage can be unavailable; authorization will still be checked remotely.
  }
}

export function clearCachedAdmin(storage = getStorage()) {
  if (!storage) return;

  try {
    storage.removeItem(CACHE_KEY);
  } catch {
    // Ignore unavailable browser storage.
  }
}

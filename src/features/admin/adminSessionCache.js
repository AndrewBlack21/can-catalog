const CACHE_KEY = 'can-admin-session-v1';
const CACHE_TTL_MS = 5 * 60 * 1000;

export function getCachedAdmin(userId, storage = globalThis.sessionStorage, now = Date.now()) {
  if (!userId || !storage) return false;

  try {
    const cached = JSON.parse(storage.getItem(CACHE_KEY) || 'null');
    const isValid = cached?.userId === userId
      && Number.isFinite(cached.checkedAt)
      && now >= cached.checkedAt
      && now - cached.checkedAt < CACHE_TTL_MS;

    if (!isValid && cached) storage.removeItem(CACHE_KEY);
    return isValid;
  } catch {
    return false;
  }
}

export function cacheAdmin(userId, storage = globalThis.sessionStorage, now = Date.now()) {
  if (!userId || !storage) return;

  try {
    storage.setItem(CACHE_KEY, JSON.stringify({ userId, checkedAt: now }));
  } catch {
    // Storage can be unavailable; authorization will still be checked remotely.
  }
}

export function clearCachedAdmin(storage = globalThis.sessionStorage) {
  if (!storage) return;

  try {
    storage.removeItem(CACHE_KEY);
  } catch {
    // Ignore unavailable browser storage.
  }
}

const CACHE_KEY = 'can-admin-session-v1';

export function getCachedAdmin(userId, storage = globalThis.sessionStorage) {
  if (!userId || !storage) return false;

  try {
    const cached = JSON.parse(storage.getItem(CACHE_KEY) || 'null');
    const isValid = cached?.userId === userId;

    if (!isValid && cached) storage.removeItem(CACHE_KEY);
    return isValid;
  } catch {
    return false;
  }
}

export function cacheAdmin(userId, storage = globalThis.sessionStorage) {
  if (!userId || !storage) return;

  try {
    // Keep authorization for this browser tab's session, not for a time window.
    storage.setItem(CACHE_KEY, JSON.stringify({ userId }));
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

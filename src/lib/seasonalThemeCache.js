const CACHE_KEY = 'can-seasonal-theme-v1';
const CACHE_TTL = 5 * 60 * 1000;

let memoryCache = null;
let pendingRequest = null;

function readSessionCache() {
  try {
    const raw = window.sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const cached = JSON.parse(raw);
    if (!cached?.data || cached.expiresAt <= Date.now()) {
      window.sessionStorage.removeItem(CACHE_KEY);
      return null;
    }
    return cached.data;
  } catch {
    return null;
  }
}

export function getSeasonalThemeCache() {
  if (memoryCache && memoryCache.expiresAt > Date.now()) return memoryCache.data;
  const data = readSessionCache();
  if (!data) {
    memoryCache = null;
    return null;
  }
  memoryCache = { data, expiresAt: Date.now() + CACHE_TTL };
  return data;
}

export function setSeasonalThemeCache(data) {
  if (!data) return;
  const cached = { data, expiresAt: Date.now() + CACHE_TTL };
  memoryCache = cached;
  try {
    window.sessionStorage.setItem(CACHE_KEY, JSON.stringify(cached));
  } catch {
    // O cache em memória continua funcionando se o armazenamento estiver indisponível.
  }
}

export async function fetchSeasonalTheme(loader, { force = false } = {}) {
  if (!force) {
    const cached = getSeasonalThemeCache();
    if (cached) return cached;
  }
  if (pendingRequest) return pendingRequest;

  pendingRequest = (async () => {
    const data = await loader();
    if (data) setSeasonalThemeCache(data);
    return data;
  })();

  try {
    return await pendingRequest;
  } finally {
    pendingRequest = null;
  }
}

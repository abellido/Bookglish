import { File, Paths } from 'expo-file-system';

const CACHE_FILE_NAME = 'translation-cache.json';
const MAX_ENTRIES = 4000;

let cache: Record<string, string> | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;

const getCacheFile = () => new File(Paths.document, CACHE_FILE_NAME);

const loadCache = async (): Promise<Record<string, string>> => {
  if (cache) return cache;
  try {
    const file = getCacheFile();
    if (file.exists) {
      const parsed = JSON.parse(await file.text());
      cache = parsed && typeof parsed === 'object' ? parsed : {};
    } else {
      cache = {};
    }
  } catch {
    cache = {};
  }
  return cache!;
};

const persist = () => {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      const data = cache ?? {};
      const keys = Object.keys(data);
      if (keys.length > MAX_ENTRIES) {
        const trimmed: Record<string, string> = {};
        for (const key of keys.slice(-Math.floor(MAX_ENTRIES * 0.75))) {
          trimmed[key] = data[key];
        }
        cache = trimmed;
      }
      getCacheFile().write(JSON.stringify(cache ?? {}));
    } catch (error) {
      console.warn('No se pudo guardar la caché de traducciones:', error);
    }
  }, 400);
};

export const makeTranslationCacheKey = (
  text: string,
  fromLang = 'en',
  toLang = 'es'
): string => `${fromLang}|${toLang}|${text.trim()}`;

export const getCachedTranslation = async (key: string): Promise<string | null> => {
  const data = await loadCache();
  return data[key] ?? null;
};

export const setCachedTranslation = async (key: string, translatedText: string): Promise<void> => {
  const data = await loadCache();
  data[key] = translatedText;
  persist();
};

export const clearTranslationCache = async (): Promise<void> => {
  cache = {};
  try {
    const file = getCacheFile();
    if (file.exists) file.delete();
  } catch {}
};

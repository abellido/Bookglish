import { TranslationResult } from '../types';
import { getCachedTranslation, makeTranslationCacheKey, setCachedTranslation } from './translationCache';
import { isOfflineTranslationEnabled, translateOffline } from './offlineModelService';

const MYMEMORY_API = 'https://api.mymemory.translated.net/get';
const REQUEST_TIMEOUT_MS = 15000;

function normalizeText(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/\u2014/g, '-')
    .replace(/\u2013/g, '-');
}

export const translateText = async (
  word: string,
  sentence?: string,
  fromLang: string = 'en',
  toLang: string = 'es'
): Promise<TranslationResult> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    // Translate the whole sentence so the translation keeps its context
    const textToTranslate = (sentence || word).slice(0, 450);
    const normalizedText = normalizeText(textToTranslate);
    const encodedText = encodeURIComponent(normalizedText);
    const url = `${MYMEMORY_API}?q=${encodedText}&langpair=${fromLang}|${toLang}`;

    const controller = new AbortController();
    timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(`Error de red (${response.status})`);
    }
    const data = await response.json();

    if (Number(data?.responseStatus) === 200 && data?.responseData?.translatedText) {
      let translatedText: string = data.responseData.translatedText;
      try {
        translatedText = decodeURIComponent(translatedText);
      } catch (e) {
        translatedText = data.responseData.translatedText;
      }
      return {
        translatedText,
        originalText: word,
        sentence,
      };
    } else {
      throw new Error(data?.responseDetails || 'Translation failed');
    }
  } catch (error: any) {
    if (error?.name === 'AbortError') {
      throw new Error('Tiempo de espera agotado');
    }
    console.error('Translation error details:', error);
    throw new Error(error?.message || 'Failed to translate text');
  } finally {
    if (timer) clearTimeout(timer);
  }
};

/**
 * Translates with the local Opus-MT model when available, otherwise uses MyMemory.
 * Results are cached on disk so repeated lookups are instant and work offline.
 */
export const translatePreferred = async (
  word: string,
  sentence?: string,
  fromLang: string = 'en',
  toLang: string = 'es'
): Promise<TranslationResult> => {
  const textToTranslate = (sentence || word).slice(0, 450);
  const normalizedText = normalizeText(textToTranslate);
  const cacheKey = makeTranslationCacheKey(normalizedText, fromLang, toLang);

  const cached = await getCachedTranslation(cacheKey);
  if (cached) {
    return { translatedText: cached, originalText: word, sentence };
  }

  if (isOfflineTranslationEnabled()) {
    try {
      const translated = (await translateOffline(normalizedText)).trim();
      if (translated) {
        await setCachedTranslation(cacheKey, translated);
        return { translatedText: translated, originalText: word, sentence };
      }
    } catch (error) {
      console.warn('Traducción offline falló, usando MyMemory:', error);
    }
  }

  const result = await translateText(word, sentence, fromLang, toLang);
  await setCachedTranslation(cacheKey, result.translatedText);
  return result;
};

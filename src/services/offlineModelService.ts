import { useSyncExternalStore } from 'react';
import { Directory, File, Paths } from 'expo-file-system';
import {
  createMarianTranslator,
  models,
  setTelemetryEnabled,
  type MarianTranslator,
  type MarianTranslatorModel,
} from 'react-native-executorch';
import { extractArchive } from 'react-native-sherpa-onnx/extraction';
import { createStreamingTTS, type StreamingTtsEngine } from 'react-native-sherpa-onnx/tts';
import { getSettings, loadSettings, updateSetting } from './settingsService';

export const TRANSLATION_MODEL_SIZE_MB = 114;
export const TTS_MODEL_SIZE_MB = 132;

const TTS_MODEL_ID = 'kokoro-int8-multi-lang-v1_0';
const TTS_ARCHIVE_URL = `https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/${TTS_MODEL_ID}.tar.bz2`;

export type ModelStatus =
  | 'idle'
  | 'downloading'
  | 'extracting'
  | 'loading'
  | 'ready'
  | 'error';

export type ModelState = {
  status: ModelStatus;
  progress: number;
  error?: string;
};

export type OfflineModelsState = {
  translation: ModelState;
  tts: ModelState;
};

let state: OfflineModelsState = {
  translation: { status: 'idle', progress: 0 },
  tts: { status: 'idle', progress: 0 },
};

const listeners = new Set<() => void>();

const emit = () => {
  listeners.forEach((listener) => listener());
};

const setTranslationState = (next: ModelState) => {
  state = { ...state, translation: next };
  emit();
};

const setTtsState = (next: ModelState) => {
  state = { ...state, tts: next };
  emit();
};

const clampProgress = (value: number) => Math.max(0, Math.min(100, value));

export const subscribeOfflineModels = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const getOfflineModelsSnapshot = (): OfflineModelsState => state;

export const useOfflineModels = (): OfflineModelsState =>
  useSyncExternalStore(subscribeOfflineModels, getOfflineModelsSnapshot, getOfflineModelsSnapshot);

const getModelsDir = () => new Directory(Paths.document, 'models');

const ensureModelsDir = (): Directory => {
  const dir = getModelsDir();
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  return dir;
};

const toFsPath = (uri: string): string => {
  let path = uri.startsWith('file://') ? uri.slice('file://'.length) : uri;
  try {
    path = decodeURIComponent(path);
  } catch {}
  return path;
};

const downloadWithProgress = async (
  url: string,
  destination: File,
  onFraction: (fraction: number) => void
): Promise<File> => {
  if (destination.exists) destination.delete();
  const task = File.createDownloadTask(url, destination, {
    sessionType: 'foreground',
    onProgress: ({ bytesWritten, totalBytes }) => {
      if (totalBytes > 0) {
        onFraction(Math.max(0, Math.min(1, bytesWritten / totalBytes)));
      }
    },
  });
  const result = await task.downloadAsync();
  if (!result) throw new Error('Descarga cancelada');
  return result;
};

/* -------------------------------------------------------------------------- */
/*                         Traducción offline (Opus-MT)                       */
/* -------------------------------------------------------------------------- */

const TRANSLATION_DIR_NAME = 'opus-mt-en-es';
const TRANSLATION_MODEL_FILE = 'opus_mt_en_es_xnnpack_int8.pte';
const TRANSLATION_TOKENIZER_FILE = 'tokenizer.json';
const TRANSLATION_MARKER_FILE = 'ready.marker';

let translator: MarianTranslator | null = null;
let translatorPromise: Promise<MarianTranslator> | null = null;
let translationConfig: MarianTranslatorModel | null = null;
let translationQueue: Promise<unknown> = Promise.resolve();

const getTranslationDir = () => new Directory(getModelsDir(), TRANSLATION_DIR_NAME);
const getTranslationMarker = () => new File(getTranslationDir(), TRANSLATION_MARKER_FILE);

const readLocalTranslationConfig = (): MarianTranslatorModel | null => {
  try {
    const dir = getTranslationDir();
    const marker = getTranslationMarker();
    if (!dir.exists || !marker.exists) return null;
    const modelFile = new File(dir, TRANSLATION_MODEL_FILE);
    const tokenizerFile = new File(dir, TRANSLATION_TOKENIZER_FILE);
    if (!modelFile.exists || !tokenizerFile.exists) return null;
    if (modelFile.size <= 0 || tokenizerFile.size <= 0) return null;

    const remote = models.translation.OPUS_MT_EN_ES.DEFAULT;
    return {
      ...remote,
      modelPath: toFsPath(modelFile.uri),
      tokenizerPath: toFsPath(tokenizerFile.uri),
    };
  } catch {
    return null;
  }
};

const ensureTranslator = async (): Promise<MarianTranslator> => {
  if (translator) return translator;
  if (!translatorPromise) {
    translatorPromise = (async () => {
      if (!translationConfig) {
        translationConfig = readLocalTranslationConfig();
      }
      if (!translationConfig) {
        setTranslationState({
          status: 'error',
          progress: 0,
          error: 'El modelo de traducción no está descargado',
        });
        throw new Error('El modelo de traducción no está descargado');
      }
      setTranslationState({ status: 'loading', progress: 100 });
      const created = await createMarianTranslator(translationConfig);
      translator = created;
      setTranslationState({ status: 'ready', progress: 100 });
      return created;
    })().catch((error) => {
      translatorPromise = null;
      setTranslationState({
        status: 'error',
        progress: 0,
        error: error?.message ?? 'No se pudo cargar el modelo de traducción',
      });
      throw error;
    });
  }
  return translatorPromise;
};

export const downloadTranslationModel = async (): Promise<void> => {
  if (translator) {
    setTranslationState({ status: 'ready', progress: 100 });
    await updateSetting('offlineTranslation', true);
    return;
  }
  if (
    state.translation.status === 'downloading' ||
    state.translation.status === 'loading'
  ) {
    return;
  }

  try {
    translatorPromise = null;
    translationConfig = null;
    setTranslationState({ status: 'downloading', progress: 0 });

    const dir = getTranslationDir();
    if (!dir.exists) {
      dir.create({ intermediates: true, idempotent: true });
    }
    const marker = getTranslationMarker();
    if (marker.exists) marker.delete();

    const remote = models.translation.OPUS_MT_EN_ES.DEFAULT;
    const modelUrl = String(remote.modelPath);
    const tokenizerUrl = String(remote.tokenizerPath);
    const modelFile = new File(dir, TRANSLATION_MODEL_FILE);
    const tokenizerFile = new File(dir, TRANSLATION_TOKENIZER_FILE);

    await downloadWithProgress(modelUrl, modelFile, (fraction) => {
      setTranslationState({
        status: 'downloading',
        progress: clampProgress(fraction * 98),
      });
    });
    await downloadWithProgress(tokenizerUrl, tokenizerFile, (fraction) => {
      setTranslationState({
        status: 'downloading',
        progress: clampProgress(98 + fraction * 2),
      });
    });

    if (modelFile.size <= 0 || tokenizerFile.size <= 0) {
      throw new Error('La descarga del modelo quedó incompleta');
    }

    marker.write(JSON.stringify({ downloadedAt: new Date().toISOString() }));
    translationConfig = readLocalTranslationConfig();
    if (!translationConfig) {
      throw new Error('No se pudo leer el modelo descargado');
    }

    setTranslationState({ status: 'loading', progress: 100 });
    translator = await createMarianTranslator(translationConfig);
    await updateSetting('offlineTranslation', true);
    setTranslationState({ status: 'ready', progress: 100 });
  } catch (error: any) {
    setTranslationState({
      status: 'error',
      progress: 0,
      error: error?.message ?? 'Error descargando el modelo de traducción',
    });
    throw error;
  }
};

export const deleteTranslationModel = async (): Promise<void> => {
  try {
    translator?.dispose();
  } catch {}
  translator = null;
  translatorPromise = null;
  translationConfig = null;

  try {
    const dir = getTranslationDir();
    if (dir.exists) dir.delete();
  } catch (error) {
    console.warn('No se pudo borrar el modelo de traducción:', error);
  }
  await updateSetting('offlineTranslation', false);
  setTranslationState({ status: 'idle', progress: 0 });
};

export const isOfflineTranslationEnabled = (): boolean =>
  getSettings().offlineTranslation;

export const translateOffline = async (text: string): Promise<string> => {
  const engine = await ensureTranslator();
  const run = translationQueue.then(() =>
    engine.translate(text, { sourceLanguage: 'en', targetLanguage: 'es' })
  );
  translationQueue = run.catch(() => undefined);
  return run;
};

/* -------------------------------------------------------------------------- */
/*                           TTS offline (Kokoro ONNX)                        */
/* -------------------------------------------------------------------------- */

const TTS_MARKER_FILE = 'kokoro.ready';

let kokoroEngine: StreamingTtsEngine | null = null;
let kokoroPromise: Promise<StreamingTtsEngine> | null = null;
let kokoroSampleRate = 24000;
let kokoroModelPath: string | null = null;
let playbackToken = 0;
let stopPlaybackTimer: ReturnType<typeof setTimeout> | null = null;
let activeStreamDone: Promise<void> | null = null;
let naturalSerial: Promise<void> = Promise.resolve();
let latestSpeechRequest = 0;

const getTtsMarker = () => new File(getModelsDir(), TTS_MARKER_FILE);
const getTtsArchive = () => new File(Paths.cache, `${TTS_MODEL_ID}.tar.bz2`);

const readLocalTtsModelPath = async (): Promise<string | null> => {
  try {
    const marker = getTtsMarker();
    if (!marker.exists) return null;
    const stored = (await marker.text()).trim();
    if (!stored) return null;
    const dir = new Directory(stored);
    if (!dir.exists) return null;
    const hasOnnx = dir
      .list()
      .some((entry) => entry instanceof File && entry.name.endsWith('.onnx'));
    return hasOnnx ? stored : null;
  } catch {
    return null;
  }
};

const writeTtsMarker = (path: string): void => {
  ensureModelsDir();
  getTtsMarker().write(path);
};

const findExtractedKokoroDir = (modelsDir: Directory): Directory | null => {
  try {
    const preferred = new Directory(modelsDir, TTS_MODEL_ID);
    if (preferred.exists) {
      const hasOnnx = preferred
        .list()
        .some((entry) => entry instanceof File && entry.name.endsWith('.onnx'));
      if (hasOnnx) return preferred;
    }
    for (const entry of modelsDir.list()) {
      if (entry instanceof Directory) {
        const hasOnnx = entry
          .list()
          .some((child) => child instanceof File && child.name.endsWith('.onnx'));
        if (hasOnnx) return entry;
      }
    }
  } catch (error) {
    console.warn('No se pudo localizar el modelo Kokoro extraído:', error);
  }
  return null;
};

const reserveKokoroEngine = async (
  localPath: string
): Promise<StreamingTtsEngine> => {
  setTtsState({ status: 'loading', progress: 100 });
  const engine = await createStreamingTTS({
    modelPath: { type: 'file', path: localPath },
    modelType: 'kokoro',
    numThreads: 2,
  });
  kokoroSampleRate = (await engine.getSampleRate()) || 24000;
  kokoroModelPath = localPath;
  kokoroEngine = engine;
  writeTtsMarker(localPath);
  return engine;
};

const ensureKokoroEngine = async (): Promise<StreamingTtsEngine> => {
  if (kokoroEngine) return kokoroEngine;
  if (!kokoroPromise) {
    kokoroPromise = (async () => {
      const localPath = kokoroModelPath ?? (await readLocalTtsModelPath());
      if (!localPath) {
        throw new Error('El modelo de voz no está descargado');
      }
      return reserveKokoroEngine(localPath);
    })().catch((error) => {
      kokoroPromise = null;
      kokoroModelPath = null;
      setTtsState({
        status: 'error',
        progress: 0,
        error: error?.message ?? 'No se pudo cargar el modelo de voz',
      });
      throw error;
    });
  }
  return kokoroPromise;
};

export const downloadTtsModel = async (): Promise<void> => {
  if (kokoroEngine) {
    setTtsState({ status: 'ready', progress: 100 });
    await updateSetting('naturalVoice', true);
    return;
  }
  if (
    state.tts.status === 'downloading' ||
    state.tts.status === 'extracting' ||
    state.tts.status === 'loading'
  ) {
    return;
  }

  try {
    kokoroPromise = null;
    setTtsState({ status: 'downloading', progress: 0 });

    ensureModelsDir();
    const archiveFile = getTtsArchive();
    await downloadWithProgress(TTS_ARCHIVE_URL, archiveFile, (fraction) => {
      setTtsState({ status: 'downloading', progress: clampProgress(fraction * 100) });
    });

    setTtsState({ status: 'extracting', progress: 0 });
    const modelsDir = ensureModelsDir();
    const extractResult = await extractArchive(
      {
        modelId: TTS_MODEL_ID,
        archivePath: toFsPath(archiveFile.uri),
        format: 'tar.bz2',
      },
      toFsPath(modelsDir.uri),
      {
        force: true,
        showNotificationsEnabled: false,
        onProgress: (event) => {
          setTtsState({ status: 'extracting', progress: clampProgress(event.percent) });
        },
      }
    );
    if (!extractResult.success) {
      throw new Error('La extracción del modelo de voz se pausó inesperadamente');
    }

    const modelDir = findExtractedKokoroDir(modelsDir);
    if (!modelDir) {
      throw new Error('No se encontró el modelo Kokoro tras extraer el archivo');
    }
    const modelPath = toFsPath(modelDir.uri);
    writeTtsMarker(modelPath);

    await reserveKokoroEngine(modelPath);
    await updateSetting('naturalVoice', true);
    setTtsState({ status: 'ready', progress: 100 });

    try {
      if (archiveFile.exists) archiveFile.delete();
    } catch {}
  } catch (error: any) {
    setTtsState({
      status: 'error',
      progress: 0,
      error: error?.message ?? 'Error descargando el modelo de voz',
    });
    throw error;
  }
};

export const isNaturalVoiceEnabled = (): boolean => getSettings().naturalVoice;

export type KokoroVoice = {
  id: number;
  name: string;
  label: string;
};

// Speaker IDs 0-27 of the Kokoro v1.0 voices.bin (English voices).
export const KOKORO_ENGLISH_VOICES: KokoroVoice[] = [
  { id: 0, name: 'af_alloy', label: 'EE. UU. ♀' },
  { id: 1, name: 'af_aoede', label: 'EE. UU. ♀' },
  { id: 2, name: 'af_bella', label: 'EE. UU. ♀ ⭐' },
  { id: 3, name: 'af_heart', label: 'EE. UU. ♀ ⭐' },
  { id: 4, name: 'af_jessica', label: 'EE. UU. ♀' },
  { id: 5, name: 'af_kore', label: 'EE. UU. ♀' },
  { id: 6, name: 'af_nicole', label: 'EE. UU. ♀' },
  { id: 7, name: 'af_nova', label: 'EE. UU. ♀' },
  { id: 8, name: 'af_river', label: 'EE. UU. ♀' },
  { id: 9, name: 'af_sarah', label: 'EE. UU. ♀' },
  { id: 10, name: 'af_sky', label: 'EE. UU. ♀' },
  { id: 11, name: 'am_adam', label: 'EE. UU. ♂' },
  { id: 12, name: 'am_echo', label: 'EE. UU. ♂' },
  { id: 13, name: 'am_eric', label: 'EE. UU. ♂' },
  { id: 14, name: 'am_fenrir', label: 'EE. UU. ♂' },
  { id: 15, name: 'am_liam', label: 'EE. UU. ♂' },
  { id: 16, name: 'am_michael', label: 'EE. UU. ♂' },
  { id: 17, name: 'am_onyx', label: 'EE. UU. ♂' },
  { id: 18, name: 'am_puck', label: 'EE. UU. ♂' },
  { id: 19, name: 'am_santa', label: 'EE. UU. ♂' },
  { id: 20, name: 'bf_alice', label: 'Reino Unido ♀' },
  { id: 21, name: 'bf_emma', label: 'Reino Unido ♀' },
  { id: 22, name: 'bf_isabella', label: 'Reino Unido ♀' },
  { id: 23, name: 'bf_lily', label: 'Reino Unido ♀' },
  { id: 24, name: 'bm_daniel', label: 'Reino Unido ♂' },
  { id: 25, name: 'bm_fable', label: 'Reino Unido ♂' },
  { id: 26, name: 'bm_george', label: 'Reino Unido ♂' },
  { id: 27, name: 'bm_lewis', label: 'Reino Unido ♂' },
];

export const getSelectedVoiceId = (): number => {
  const id = getSettings().ttsVoiceId;
  return Number.isFinite(id) && id >= 0 && id <= 53 ? id : 3;
};

export const setSelectedVoiceId = async (voiceId: number): Promise<void> => {
  await updateSetting('ttsVoiceId', voiceId);
};

const cancelCurrentNatural = async (): Promise<void> => {
  playbackToken += 1;
  if (stopPlaybackTimer) {
    clearTimeout(stopPlaybackTimer);
    stopPlaybackTimer = null;
  }

  const engine = kokoroEngine;
  const done = activeStreamDone;
  if (engine && done) {
    try {
      await engine.cancelSpeechStream();
    } catch {}
    await Promise.race([
      done,
      new Promise<void>((resolve) => setTimeout(resolve, 500)),
    ]);
    // Native clears its "stream running" flag right after emitting stream end
    await new Promise<void>((resolve) => setTimeout(resolve, 25));
  }
  if (engine) {
    try {
      await engine.stopPcmPlayer();
    } catch {}
  }
  activeStreamDone = null;
};

export const stopNaturalSpeech = async (): Promise<void> => {
  latestSpeechRequest += 1;
  await cancelCurrentNatural();
};

export const speakNatural = (
  text: string,
  speed = 1,
  voiceId?: number
): Promise<void> => {
  const value = text?.trim();
  if (!value) return Promise.resolve();
  const sid = voiceId ?? getSelectedVoiceId();

  // Newest request wins; older queued/active utterances are cancelled.
  const requestId = ++latestSpeechRequest;

  const task = async () => {
    const engine = await ensureKokoroEngine();
    if (requestId !== latestSpeechRequest) return;

    await cancelCurrentNatural();
    if (requestId !== latestSpeechRequest) return;

    const token = (playbackToken += 1);
    await engine.startPcmPlayer(kokoroSampleRate, 1);
    if (requestId !== latestSpeechRequest) {
      try {
        await engine.stopPcmPlayer();
      } catch {}
      return;
    }

    let resolveDone!: () => void;
    const done = new Promise<void>((resolve) => {
      resolveDone = resolve;
    });
    let finished = false;
    const markFinished = () => {
      if (finished) return;
      finished = true;
      resolveDone();
    };
    activeStreamDone = done;

    let totalSamples = 0;
    let writeChain: Promise<unknown> = Promise.resolve();

    const handlers = {
      onChunk: (chunk: { samples: number[] }) => {
        totalSamples += chunk.samples.length;
        writeChain = writeChain
          .then(async () => {
            if (token === playbackToken) {
              await engine.writePcmChunk(chunk.samples);
            }
          })
          .catch(() => {});
      },
      onEnd: () => {
        if (token === playbackToken) {
          const durationMs = kokoroSampleRate > 0 ? (totalSamples / kokoroSampleRate) * 1000 : 0;
          void writeChain.finally(() => {
            if (token !== playbackToken) return;
            if (stopPlaybackTimer) clearTimeout(stopPlaybackTimer);
            stopPlaybackTimer = setTimeout(() => {
              if (token === playbackToken) {
                stopPlaybackTimer = null;
                void engine.stopPcmPlayer().catch(() => {});
              }
            }, durationMs + 350);
          });
        }
        markFinished();
      },
      onError: (event: unknown) => {
        console.warn('Kokoro TTS stream error:', event);
        if (token === playbackToken) {
          void engine.stopPcmPlayer().catch(() => {});
        }
        markFinished();
      },
    };

    let started = false;
    let lastError: unknown;
    for (let attempt = 0; attempt < 6; attempt++) {
      if (requestId !== latestSpeechRequest) {
        markFinished();
        try {
          await engine.stopPcmPlayer();
        } catch {}
        return;
      }
      try {
        // Streaming rejects if the previous cancelled stream has not fully stopped yet.
        await engine.generateSpeechStream(value, { speed, sid }, handlers);
        started = true;
        break;
      } catch (error) {
        lastError = error;
        const message = String((error as any)?.message ?? error);
        if (/already in progress/i.test(message)) {
          await new Promise<void>((resolve) => setTimeout(resolve, 80 * (attempt + 1)));
          continue;
        }
        markFinished();
        throw error;
      }
    }

    if (!started) {
      markFinished();
      throw lastError instanceof Error
        ? lastError
        : new Error('No se pudo iniciar la síntesis de voz');
    }
    if (requestId !== latestSpeechRequest) {
      try {
        await engine.cancelSpeechStream();
      } catch {}
    }
  };

  const run = naturalSerial.then(task, task);
  naturalSerial = run.catch(() => {});
  return run;
};

export const deleteTtsModel = async (): Promise<void> => {
  await stopNaturalSpeech();
  const engine = kokoroEngine;
  const modelPath = kokoroModelPath;
  kokoroEngine = null;
  kokoroPromise = null;
  kokoroModelPath = null;
  if (engine) {
    try {
      await engine.destroy();
    } catch {}
  }

  try {
    const marker = getTtsMarker();
    if (marker.exists) marker.delete();
    if (modelPath) {
      const dir = new Directory(modelPath);
      if (dir.exists) dir.delete();
    }
    const archive = getTtsArchive();
    if (archive.exists) archive.delete();
  } catch (error) {
    console.warn('No se pudo borrar el modelo TTS:', error);
  }

  await updateSetting('naturalVoice', false);
  setTtsState({ status: 'idle', progress: 0 });
};

/* -------------------------------------------------------------------------- */
/*                                Inicialización                              */
/* -------------------------------------------------------------------------- */

let initPromise: Promise<void> | null = null;

export const initOfflineModels = (): Promise<void> => {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    try {
      setTelemetryEnabled(false);
    } catch {}

    const settings = await loadSettings();

    if (settings.offlineTranslation) {
      const localConfig = readLocalTranslationConfig();
      if (localConfig) {
        translationConfig = localConfig;
        setTranslationState({ status: 'loading', progress: 100 });
        void ensureTranslator().catch((error) => {
          console.warn('No se pudo inicializar la traducción offline:', error);
        });
      } else {
        await updateSetting('offlineTranslation', false);
      }
    }

    if (settings.naturalVoice) {
      const localPath = await readLocalTtsModelPath();
      if (localPath) {
        kokoroModelPath = localPath;
        setTtsState({ status: 'loading', progress: 100 });
        // Warm up the voice engine in the background so the first tap is fast
        void ensureKokoroEngine()
          .then(() => {
            setTtsState({ status: 'ready', progress: 100 });
          })
          .catch((error) => {
            console.warn('No se pudo precargar la voz natural:', error);
          });
      } else {
        await updateSetting('naturalVoice', false);
      }
    }
  })();
  return initPromise;
};

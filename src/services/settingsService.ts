import { File, Paths } from 'expo-file-system';

export type AppSettings = {
  offlineTranslation: boolean;
  naturalVoice: boolean;
  ttsVoiceId: number;
};

const DEFAULT_SETTINGS: AppSettings = {
  offlineTranslation: false,
  naturalVoice: false,
  ttsVoiceId: 3, // af_heart
};

const getSettingsFile = () => new File(Paths.document, 'settings.json');

let currentSettings: AppSettings | null = null;

export const loadSettings = async (): Promise<AppSettings> => {
  if (currentSettings) return currentSettings;
  try {
    const file = getSettingsFile();
    if (file.exists) {
      const parsed = JSON.parse(await file.text());
      currentSettings = { ...DEFAULT_SETTINGS, ...(parsed ?? {}) };
    } else {
      currentSettings = { ...DEFAULT_SETTINGS };
    }
  } catch (error) {
    console.warn('No se pudo leer settings.json:', error);
    currentSettings = { ...DEFAULT_SETTINGS };
  }
  return currentSettings ?? { ...DEFAULT_SETTINGS };
};

export const getSettings = (): AppSettings => currentSettings ?? { ...DEFAULT_SETTINGS };

export const updateSetting = async <K extends keyof AppSettings>(
  key: K,
  value: AppSettings[K]
): Promise<void> => {
  const next = { ...getSettings(), [key]: value };
  currentSettings = next;
  try {
    getSettingsFile().write(JSON.stringify(next, null, 2));
  } catch (error) {
    console.warn('No se pudo guardar settings.json:', error);
  }
};

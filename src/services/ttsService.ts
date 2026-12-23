import * as Speech from 'expo-speech';

type SpeakOptions = {
  language?: string;
  rate?: number;
};

/**
 * Reads English text aloud using the device's built-in text-to-speech engine.
 * This works locally (no API key / no internet required).
 */
export const speakEnglish = (text: string, options: SpeakOptions = {}): void => {
  const value = text?.trim();
  if (!value) return;

  // Stop any previous utterance before starting a new one
  void Speech.stop();
  Speech.speak(value, {
    language: options.language ?? 'en-US',
    rate: options.rate ?? 0.9,
    pitch: 1.0,
  });
};

export const stopSpeaking = (): void => {
  void Speech.stop();
};

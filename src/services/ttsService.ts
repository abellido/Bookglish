import * as Speech from 'expo-speech';
import { isNaturalVoiceEnabled, speakNatural, stopNaturalSpeech } from './offlineModelService';

type SpeakOptions = {
  language?: string;
  rate?: number;
};

/**
 * Reads English text aloud using the device's built-in text-to-speech engine.
 * This works locally (no API key / no internet required) and has zero latency.
 */
export const speakEnglish = (text: string, options: SpeakOptions = {}): void => {
  const value = text?.trim();
  if (!value) return;

  // Stop any previous utterance before starting a new one
  void stopNaturalSpeech();
  void Speech.stop();
  Speech.speak(value, {
    language: options.language ?? 'en-US',
    rate: options.rate ?? 0.9,
    pitch: 1.0,
  });
};

/**
 * Uses the downloaded Kokoro neural voice when enabled, falling back to the
 * system voice if the model is not ready or fails.
 */
export const speakPreferred = async (
  text: string,
  options: SpeakOptions = {}
): Promise<void> => {
  const value = text?.trim();
  if (!value) return;

  if (isNaturalVoiceEnabled()) {
    try {
      await Speech.stop();
      await speakNatural(value, options.rate ?? 0.95);
      return;
    } catch (error) {
      console.warn('Voz natural no disponible, usando voz del sistema:', error);
    }
  }

  speakEnglish(value, options);
};

export const stopSpeaking = (): void => {
  void Speech.stop();
  void stopNaturalSpeech();
};

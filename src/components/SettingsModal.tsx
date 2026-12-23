import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  KOKORO_ENGLISH_VOICES,
  TTS_MODEL_SIZE_MB,
  TRANSLATION_MODEL_SIZE_MB,
  deleteTranslationModel,
  deleteTtsModel,
  downloadTranslationModel,
  downloadTtsModel,
  getSelectedVoiceId,
  setSelectedVoiceId,
  translateOffline,
  useOfflineModels,
  type ModelState,
} from '../services/offlineModelService';
import { speakPreferred } from '../services/ttsService';

type Props = {
  visible: boolean;
  onClose: () => void;
};

const statusLabel = (state: ModelState): string => {
  switch (state.status) {
    case 'downloading':
      return `Descargando… ${Math.round(state.progress)}%`;
    case 'extracting':
      return `Extrayendo… ${Math.round(state.progress)}%`;
    case 'loading':
      return 'Cargando modelo…';
    case 'ready':
      return 'Listo ✓';
    case 'error':
      return `Error: ${state.error ?? 'desconocido'}`;
    default:
      return 'No descargado';
  }
};

const isBusy = (state: ModelState): boolean =>
  state.status === 'downloading' || state.status === 'extracting' || state.status === 'loading';

const ModelCard: React.FC<{
  title: string;
  description: string;
  sizeMB: number;
  state: ModelState;
  onDownload: () => void;
  actionLabel?: string;
  onAction?: () => void;
  onDelete?: () => void;
}> = ({ title, description, sizeMB, state, onDownload, actionLabel, onAction, onDelete }) => {
  const busy = isBusy(state);
  const ready = state.status === 'ready';

  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{title}</Text>
      <Text style={styles.cardDescription}>{description}</Text>
      <Text style={styles.cardSize}>Descarga única: ~{sizeMB} MB · después funciona offline</Text>

      <View style={styles.statusRow}>
        {busy && <ActivityIndicator size="small" color="#4A90D9" style={styles.spinner} />}
        <Text style={[styles.statusText, state.status === 'error' && styles.statusError]}>
          {statusLabel(state)}
        </Text>
      </View>

      {busy && (
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${Math.max(2, state.progress)}%` }]} />
        </View>
      )}

      <View style={styles.actionsRow}>
        {!ready && (
          <TouchableOpacity
            style={[styles.primaryButton, busy && styles.buttonDisabled]}
            disabled={busy}
            onPress={onDownload}
          >
            <Text style={styles.primaryButtonText}>
              {state.status === 'error' ? 'Reintentar descarga' : `Descargar (${sizeMB} MB)`}
            </Text>
          </TouchableOpacity>
        )}

        {ready && actionLabel && onAction && (
          <TouchableOpacity style={styles.primaryButton} onPress={onAction}>
            <Text style={styles.primaryButtonText}>{actionLabel}</Text>
          </TouchableOpacity>
        )}

        {ready && onDelete && (
          <TouchableOpacity style={styles.secondaryButton} onPress={onDelete}>
            <Text style={styles.secondaryButtonText}>Borrar modelo</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
};

export const SettingsModal: React.FC<Props> = ({ visible, onClose }) => {
  const models = useOfflineModels();
  const [testResult, setTestResult] = useState<string | null>(null);
  const [testingTranslation, setTestingTranslation] = useState(false);
  const [testingVoice, setTestingVoice] = useState(false);
  const [selectedVoiceId, setSelectedVoiceIdState] = useState(getSelectedVoiceId());

  useEffect(() => {
    if (visible) {
      setSelectedVoiceIdState(getSelectedVoiceId());
    }
  }, [visible]);

  const handleDownloadTranslation = () => {
    setTestResult(null);
    void downloadTranslationModel().catch((error) => {
      Alert.alert('Error', error?.message ?? 'No se pudo descargar el modelo de traducción');
    });
  };

  const handleDownloadTts = () => {
    void downloadTtsModel().catch((error) => {
      Alert.alert('Error', error?.message ?? 'No se pudo descargar el modelo de voz');
    });
  };

  const handleTestTranslation = async () => {
    setTestingTranslation(true);
    setTestResult(null);
    try {
      const translated = await translateOffline('Hello world, how are you?');
      setTestResult(translated);
    } catch (error: any) {
      setTestResult(`Error: ${error?.message ?? 'desconocido'}`);
    } finally {
      setTestingTranslation(false);
    }
  };

  const handleTestVoice = async () => {
    setTestingVoice(true);
    try {
      await speakPreferred('Hello! This is the natural offline voice for reading English books.');
    } catch (error: any) {
      Alert.alert('Error', error?.message ?? 'No se pudo reproducir la voz');
    } finally {
      setTestingVoice(false);
    }
  };

  const handleSelectVoice = async (voiceId: number) => {
    setSelectedVoiceIdState(voiceId);
    await setSelectedVoiceId(voiceId);
    // Preview the newly selected voice (stops any previous utterance)
    void speakPreferred('Hello! This is how I sound reading an English book.');
  };

  const handleDeleteTts = () => {
    Alert.alert(
      'Borrar modelo de voz',
      'Se eliminará la voz natural descargada (~132 MB). Podrás volver a descargarla cuando quieras.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Borrar',
          style: 'destructive',
          onPress: () => {
            void deleteTtsModel();
          },
        },
      ]
    );
  };

  const handleDeleteTranslation = () => {
    Alert.alert(
      'Borrar modelo de traducción',
      'Se eliminará el modelo Opus-MT descargado (~114 MB). Podrás volver a descargarlo cuando quieras.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Borrar',
          style: 'destructive',
          onPress: () => {
            setTestResult(null);
            void deleteTranslationModel();
          },
        },
      ]
    );
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.panel}>
          <View style={styles.header}>
            <Text style={styles.title}>Modelos offline</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeButton}>
              <Text style={styles.closeButtonText}>Listo</Text>
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.content}>
            <Text style={styles.intro}>
              Descarga una sola vez los modelos y la app funcionará sin internet y sin cuotas de
              traducción. Los modelos se guardan en tu dispositivo; el repositorio solo contiene
              el código.
            </Text>

            <ModelCard
              title="Traducción inglés → español"
              description="Opus-MT EN→ES (Helsinki-NLP) ejecutado en el dispositivo con ExecuTorch. Traduce la frase completa al tocar una palabra; si no está descargado se usa la API gratuita MyMemory."
              sizeMB={TRANSLATION_MODEL_SIZE_MB}
              state={models.translation}
              onDownload={handleDownloadTranslation}
              actionLabel={testingTranslation ? 'Probando…' : 'Probar traducción'}
              onAction={handleTestTranslation}
              onDelete={handleDeleteTranslation}
            />
            {testResult && <Text style={styles.testResult}>“Hello world, how are you?” → “{testResult}”</Text>}

            <ModelCard
              title="Voz natural en inglés"
              description="Kokoro-82M int8 (Apache-2.0) con síntesis neuronal en el dispositivo. Se usa para escuchar palabras y frases desde el popup de traducción."
              sizeMB={TTS_MODEL_SIZE_MB}
              state={models.tts}
              onDownload={handleDownloadTts}
              actionLabel={testingVoice ? 'Reproduciendo…' : 'Probar voz'}
              onAction={handleTestVoice}
              onDelete={handleDeleteTts}
            />

            {models.tts.status === 'ready' && (
              <View style={styles.voiceSection}>
                <Text style={styles.voiceTitle}>Elegir voz</Text>
                <Text style={styles.voiceSubtitle}>
                  Voces en inglés de Kokoro (⭐ = las mejor valoradas). Toca una para seleccionarla
                  y escucharla.
                </Text>
                <View style={styles.voiceGrid}>
                  {KOKORO_ENGLISH_VOICES.map((voice) => {
                    const active = voice.id === selectedVoiceId;
                    return (
                      <TouchableOpacity
                        key={voice.id}
                        style={[styles.voiceChip, active && styles.voiceChipActive]}
                        onPress={() => {
                          void handleSelectVoice(voice.id);
                        }}
                      >
                        <Text
                          style={[styles.voiceChipText, active && styles.voiceChipTextActive]}
                        >
                          {voice.name} · {voice.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            )}

            <View style={styles.footer}>
              <Text style={styles.footerTitle}>Créditos y licencias</Text>
              <Text style={styles.footerText}>
                • Opus-MT EN→ES: Helsinki-NLP, licencia Apache-2.0.{'\n'}
                • Kokoro-82M: hexgrad, licencia Apache-2.0.{'\n'}
                • ExecuTorch y sherpa-onnx: Apache-2.0.{'\n'}
                Los modelos se descargan desde Hugging Face y GitHub al pulsar “Descargar”.
              </Text>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
  },
  panel: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '92%',
    paddingBottom: Platform.OS === 'ios' ? 28 : 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#E8ECF0',
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    color: '#2C3E50',
  },
  closeButton: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  closeButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#4A90D9',
  },
  content: {
    padding: 20,
    gap: 16,
  },
  intro: {
    fontSize: 14,
    lineHeight: 20,
    color: '#5D6D7E',
  },
  card: {
    backgroundColor: '#F8F9FA',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E8ECF0',
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#2C3E50',
    marginBottom: 6,
  },
  cardDescription: {
    fontSize: 13,
    lineHeight: 19,
    color: '#5D6D7E',
  },
  cardSize: {
    marginTop: 8,
    fontSize: 12,
    color: '#8E9AAF',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 10,
  },
  spinner: {
    marginRight: 6,
  },
  statusText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#2C3E50',
  },
  statusError: {
    color: '#E74C3C',
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: '#E8ECF0',
    marginTop: 8,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#4A90D9',
    borderRadius: 3,
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
  },
  primaryButton: {
    backgroundColor: '#4A90D9',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  secondaryButton: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#D5DBE3',
    backgroundColor: '#FFFFFF',
  },
  secondaryButtonText: {
    color: '#5D6D7E',
    fontSize: 14,
    fontWeight: '600',
  },
  testResult: {
    marginTop: -8,
    fontSize: 13,
    color: '#2C3E50',
    backgroundColor: '#EAF2FB',
    borderRadius: 10,
    padding: 10,
  },
  voiceSection: {
    backgroundColor: '#F8F9FA',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E8ECF0',
  },
  voiceTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#2C3E50',
    marginBottom: 4,
  },
  voiceSubtitle: {
    fontSize: 12,
    lineHeight: 17,
    color: '#8E9AAF',
    marginBottom: 10,
  },
  voiceGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  voiceChip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#D5DBE3',
    backgroundColor: '#FFFFFF',
  },
  voiceChipActive: {
    backgroundColor: '#4A90D9',
    borderColor: '#4A90D9',
  },
  voiceChipText: {
    fontSize: 12,
    color: '#2C3E50',
  },
  voiceChipTextActive: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  footer: {
    marginTop: 4,
    padding: 14,
    borderRadius: 12,
    backgroundColor: '#F8F9FA',
  },
  footerTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#2C3E50',
    marginBottom: 6,
  },
  footerText: {
    fontSize: 12,
    lineHeight: 18,
    color: '#5D6D7E',
  },
});

# Bookglish

Lector de libros EPUB en inglés con traducción al español y pronunciación. Inspirada en apps tipo Ewa.

## Funcionalidad actual

- **Biblioteca**: incluye **Alice's Adventures in Wonderland** (Project Gutenberg, dominio público) de ejemplo y permite importar EPUB desde el dispositivo (se guardan en la app).
- **Lector EPUB**: capítulos en orden (spine del OPF), **imágenes incrustadas** (data URIs extraídas del ZIP) en su posición original y sin huecos vacíos de maquetación.
- **Traducción al tocar una palabra**: traduce la **oración completa** (con contexto) y muestra la palabra tocada.
  - **Offline**: Opus-MT EN→ES ejecutado en el dispositivo con ExecuTorch (~114 MB, descarga única).
  - **Online (fallback)**: API gratuita de MyMemory si el modelo offline no está descargado.
  - **Caché local** de traducciones: las frases ya traducidas son instantáneas y funcionan sin conexión.
- **Pronunciación**:
  - Al tocar una palabra se pronuncia al instante con la voz del sistema (`expo-speech`).
  - En el popup hay botones 🔊 para escuchar palabra y oración con **voz natural offline** Kokoro-82M int8 (`react-native-sherpa-onnx`, descarga única de ~132 MB, ~186 MB en disco), con fallback a la voz del sistema.
  - **Selector de voz**: 28 voces inglesas de Kokoro (EE. UU. y Reino Unido, femeninas y masculinas); se elige en Ajustes y se guarda entre sesiones.
- **Ajustes** (⚙️ en la pantalla principal): descargar/borrar modelos offline con progreso, probar la traducción y la voz, créditos y licencias.

## Requisitos

- macOS con **Xcode 27** (usa **Device Hub**, que sustituye a Simulator.app).
- **Node.js 24 LTS** (el proyecto incluye `.nvmrc`; ejecuta `nvm use`). También funciona con Node 22.13+.
- CocoaPods (lo usa `expo run:ios`).
- **iOS 17.0+** (requisito de ExecuTorch; el proyecto lo configura con `expo-build-properties`).

## Cómo lanzar la app

```bash
nvm use
yarn install        # o: npm install
yarn ios            # o: npm run ios
```

`yarn ios` / `npm run ios` ejecuta `expo run:ios`: compila la app, arranca Metro, abre el simulador en **Device Hub** e instala y lanza la app automáticamente.

Para elegir un simulador concreto:

```bash
npx expo run:ios --device "iPhone 16"
```

Si la app ya está instalada, basta con arrancar Metro y abrir la app:

```bash
yarn start          # o: npm start
```

> Si cambias dependencias nativas o la configuración de `app.json`:
> ```bash
> npx expo prebuild --clean --platform ios
> ```

## Modelos offline

En la app: **⚙️ → Modelos offline**.

| Modelo | Uso | Descarga | Licencia |
|---|---|---|---|
| **Opus-MT EN→ES** (`react-native-executorch`) | Traducción offline | ~114 MB | Apache-2.0 (Helsinki-NLP) |
| **Kokoro-82M int8 multi-lang** (`react-native-sherpa-onnx`) | Voz natural offline | ~132 MB | Apache-2.0 (hexgrad) |

- Los modelos se descargan bajo petición desde Hugging Face y GitHub y se guardan en `Documents/models`. El repositorio solo contiene código.
- Sin modelos descargados la app funciona igualmente: traducción con MyMemory (online) y voz del sistema.
- Con ambos modelos descargados, la traducción de frases y la voz natural funcionan **sin internet, sin API keys y sin cuotas**.
- La telemetría de ExecuTorch está desactivada (`setTelemetryEnabled(false)`).

## Estructura

- `src/screens/HomeScreen.tsx` — biblioteca, importación EPUB, acceso a ajustes.
- `src/screens/ReaderScreen.tsx` — parseo EPUB (JSZip), imágenes inline, WebView con tap de palabras, popup de traducción y botones de voz.
- `src/components/SettingsModal.tsx` — gestión de modelos offline.
- `src/services/bookService.ts` — persistencia de biblioteca y EPUB demo.
- `src/services/translationService.ts` — MyMemory + fallback offline + caché.
- `src/services/translationCache.ts` — caché persistente de traducciones.
- `src/services/offlineModelService.ts` — descarga/carga de Opus-MT y Kokoro, traducción offline y streaming PCM de Kokoro.
- `src/services/ttsService.ts` — voz del sistema (`expo-speech`) y voz natural preferida.
- `src/services/settingsService.ts` — ajustes persistentes.

## Notas

- **Xcode 27 eliminó `Simulator.app`** y lo reemplazó por **Device Hub**. Expo SDK 56+ ya lo soporta; este proyecto usa **Expo SDK 58** (React Native 0.88).
- Verificar tipos: `npx tsc --noEmit`.
- Próximos pasos posibles: paginación tipo Play Books/Apple Books, carga de capítulos bajo demanda, prefetch de traducciones por página/capítulo, selección de frases y vocabulario.

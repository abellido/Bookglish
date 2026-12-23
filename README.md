# Bookglish

Lector de libros EPUB en inglés con traducción al español al tocar palabras o frases. Inspirada en apps tipo Ewa.

## Funcionalidad actual

- Biblioteca de libros: incluye **Alice's Adventures in Wonderland** (Project Gutenberg, dominio público) de ejemplo y permite importar EPUB desde el dispositivo (se guardan en la app).
- Lector EPUB con capítulos en orden (spine del OPF) e **imágenes incrustadas** (data URIs extraídas del ZIP) en su lugar original.
- Toca una palabra para ver la traducción de la **oración completa** (con contexto) y la palabra tocada.
- **Pronunciación (TTS local)**: al tocar una palabra se pronuncia en inglés; en el popup hay botones 🔊 para escuchar la palabra y la oración. Usa las voces del sistema (`expo-speech`), sin internet ni API key.
- Traducción mediante la API gratuita de MyMemory (requiere conexión a internet).

## Requisitos

- macOS con **Xcode 27** (usa la app **Device Hub**, que sustituye a Simulator.app).
- **Node.js 24 LTS** (el proyecto incluye `.nvmrc`; ejecuta `nvm use` una vez). También funciona con Node 22.13+.
- CocoaPods (lo usa `expo run:ios`).

## Cómo lanzar la app

```bash
npm install
npm run ios
```

`npm run ios` ejecuta `expo run:ios`: compila la app, arranca Metro, abre el simulador en **Device Hub** e instala y lanza la app automáticamente.

Para elegir un simulador concreto:

```bash
npx expo run:ios --device "iPhone 16"
```

Si la app ya está instalada en el simulador, basta con arrancar Metro y abrir la app:

```bash
npm start
```

### Si usas Yarn

El proyecto usa **npm** (`package-lock.json`). Si prefieres Yarn 4, el proyecto incluye `.yarnrc.yml` con `nodeLinker: node-modules` y `yarn.lock`, así que `yarn ios` también funciona tras `yarn install`.

## Notas

- **Xcode 27 eliminó `Simulator.app`** y lo reemplazó por **Device Hub**. Las versiones de Expo SDK 56+ ya lo soportan; este proyecto está en **Expo SDK 58**.
- El proyecto iOS (`ios/`) es generado por prebuild. Si cambias configuración nativa o dependencias con código nativo:
  ```bash
  npx expo prebuild --clean --platform ios
  ```
- Traducción: `src/services/translationService.ts` (MyMemory, gratuito).
- Próximo paso planificado: lectura en voz alta / pronunciación con TTS (`expo-speech`).

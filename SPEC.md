# Bookglish - Lector EPUB con Traducción

## 1. Project Overview

- **Project Name**: Bookglish
- **Bundle Identifier**: com.bookglish.app
- **Core Functionality**: Lector de libros EPUB en inglés que permite tocar palabras para ver su traducción al español, enviando la frase completa para mantener contexto.
- **Target Users**: Personas que leen libros en inglés y necesitan traducciones rápidas
- **iOS Version Support**: iOS 13.0+

## 2. UI/UX Specification

### Screen Structure

1. **Home Screen** - Lista de libros importados
2. **Reader Screen** - Visor del libro EPUB
3. **Translation Modal** - Popup con la traducción

### Navigation Structure
- Stack Navigation (React Navigation)
- Home → Reader

### Visual Design
- **Colors**:
  - Primary: #4A90D9 (azul)
  - Secondary: #2C3E50 (gris oscuro)
  - Background: #FFFFFF
  - Text: #1A1A1A
  - Accent: #E74C3C (rojo para highlights)
- **Typography**:
  - Headings: System Bold, 24px
  - Body: System Regular, 18px (tamaño de lectura)
  - Caption: System Regular, 14px

### Components
- BookCard: Muestra portada y título del libro
- ReaderView: Renderiza contenido EPUB
- TranslationPopup: Muestra traducción con animación

## 3. Functionality Specification

### Core Features
1. **Importar EPUB**: Seleccionar archivo EPUB del dispositivo
2. **Renderizar contenido**: Mostrar texto del EPUB formateado
3. **Detectar taps en palabras**: Capturar la palabra tocada
4. **Obtener oración completa**: Encontrar la oración donde está la palabra
5. **Traducir con contexto**: Enviar oración completa a API de traducción
6. **Mostrar traducción**: Display popup con traducción

### Translation Approach
- Usar `translate` package (Node.js) que usa endpoints gratuitos de Google Translate
- Alternativa: API de LibreTranslate gratuita

### User Flow
1. Usuario abre app → Home con lista vacía
2. Toca botón "+" → Selector de archivos
3. Selecciona EPUB → Se importa y muestra en lista
4. Toca libro → Se abre Reader
5. Toca palabra en texto → Aparece popup con traducción

## 4. Technical Specification

### Required Packages
- `@react-navigation/native` + `@react-navigation/native-stack`: Navegación
- `react-native-document-picker`: Seleccionar archivos
- `epubjs`: Parser y renderizador de EPUB
- `translate`: Librería de traducción (usa Google Translate gratuito)
- `react-native-fs`: Lectura de archivos
- `react-native-webview`: Renderizar contenido EPUB

### Asset Requirements
- Iconos para UI (using SF Symbols or react-native-vector-icons)

### Architecture
- Clean Architecture con separaciones:
  - **UI Layer**: Componentes React Native
  - **Business Layer**: Hooks y servicios
  - **Data Layer**: Repositorios y APIs
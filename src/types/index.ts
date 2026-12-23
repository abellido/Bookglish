export interface Book {
  id: string;
  title: string;
  author: string;
  uri: string;
  coverUri?: string;
}

export interface Chapter {
  id: string;
  title: string;
  content: string;
  href: string;
}

export interface TranslationResult {
  translatedText: string;
  originalText: string;
  sentence?: string;
  detectedLanguage?: string;
}
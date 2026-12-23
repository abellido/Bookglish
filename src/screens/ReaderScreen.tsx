import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, Modal } from 'react-native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RouteProp } from '@react-navigation/native';
import { WebView } from 'react-native-webview';
import { File } from 'expo-file-system';
import JSZip from 'jszip';
import { Book, TranslationResult } from '../types';
import { translatePreferred } from '../services/translationService';
import { speakPreferred, stopSpeaking } from '../services/ttsService';

type RootStackParamList = {
  Home: undefined;
  Reader: { book: Book };
};

type ReaderScreenProps = {
  navigation: NativeStackNavigationProp<RootStackParamList, 'Reader'>;
  route: RouteProp<RootStackParamList, 'Reader'>;
};

const wrapTextWords = (html: string): string => {
  // Wrap words in text nodes (between tags) with tappable spans.
  // HTML entities (e.g. &rsquo;) are left untouched.
  return html.replace(/(>|^)([^<]+)(<|$)/g, (match, start, text, end) => {
    if (text.includes('<')) return match;
    const wrapped = text.replace(
      /(&[a-zA-Z#0-9]+;)|(\b[a-zA-Z]+\b)/g,
      (token: string, entity: string | undefined, word: string | undefined) => {
        if (entity) return token;
        return `<span class="word" data-word="${word}">${word}</span>`;
      }
    );
    return start + wrapped + end;
  });
};

const readerScript = `
  <script>
    function normalizeText(text) {
      return text
        .replace(/[\u2018\u2019]/g, "'")
        .replace(/[\u201C\u201D]/g, '"')
        .replace(/\u2026/g, '...')
        .replace(/\u2014/g, '-')
        .replace(/\u2013/g, '-');
    }

    function getSentence(element, word) {
      try {
        var container =
          element.closest('p, li, blockquote, h1, h2, h3, h4, h5, h6') ||
          element.closest('div') ||
          element.parentElement ||
          element;

        var raw = (container.textContent || '').replace(/\\s/g, ' ');
        if (!raw.trim()) return normalizeText(word || '');

        // Locate the tapped word inside the container text using a Range
        var offset = -1;
        try {
          var range = document.createRange();
          range.selectNodeContents(container);
          range.setEndBefore(element);
          offset = range.toString().length;
        } catch (e) {}

        if (offset < 0 || offset > raw.length) {
          offset = raw.toLowerCase().indexOf((word || '').toLowerCase());
        }
        if (offset < 0) return normalizeText(raw.trim().slice(0, 400));

        var start = offset;
        while (start > 0 && !/[.!?]/.test(raw[start - 1])) start--;
        var end = offset;
        while (end < raw.length && !/[.!?]/.test(raw[end])) end++;
        if (end < raw.length) end++;

        var sentence = raw.slice(start, end).replace(/\\s+/g, ' ').trim();
        if (!sentence) sentence = raw.trim();

        // Keep translation requests under MyMemory's 500-char limit
        if (sentence.length > 450) {
          var from = Math.max(0, offset - 225);
          var to = Math.min(raw.length, from + 450);
          sentence = raw.slice(from, to).replace(/\\s+/g, ' ').trim();
        }

        return normalizeText(sentence);
      } catch (e) {
        return normalizeText(word || '');
      }
    }

    document.addEventListener('click', function(e) {
      var target = e.target;
      if (target && target.classList && target.classList.contains('word')) {
        var word = normalizeText((target.textContent || '').trim());
        var sentence = getSentence(target, word);
        window.ReactNativeWebView.postMessage(JSON.stringify({
          type: 'wordTap',
          word: word,
          sentence: sentence
        }));
      }
    });
  </script>`;

const generateHTML = (content?: string): string => {
  const sampleBody = `
    <h1>The Little Prince</h1>
    <p><span class="word">Once</span> <span class="word">when</span> <span class="word">I</span> <span class="word">was</span> <span class="word">six</span> <span class="word">years</span> <span class="word">old</span> <span class="word">I</span> <span class="word">saw</span> <span class="word">a</span> <span class="word">wonderful</span> <span class="word">picture</span>.</p>
    <p><i>Toca cualquier palabra para ver su traducción</i></p>`;

  const bodyContent = content ? wrapTextWords(content) : sampleBody;

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0">
      <style>
        body { font-family: -apple-system; font-size: 18px; line-height: 1.8; padding: 20px; background: #fff; color: #1A1A1A; }
        .word { padding: 2px 0; border-radius: 2px; -webkit-tap-highlight-color: rgba(74, 144, 217, 0.35); }
        .word:active { background: #4A90D9; color: white; }
        h1, h2, h3 { margin-top: 20px; margin-bottom: 10px; }
        p { margin-bottom: 12px; }
        .chapter { margin-bottom: 20px; }
        img { max-width: 100%; height: auto; display: block; margin: 10px auto; }
      </style>
    </head>
    <body>
      ${bodyContent}
      ${readerScript}
    </body>
    </html>`;
};

export const ReaderScreen: React.FC<ReaderScreenProps> = ({ navigation, route }) => {
  const { book } = route.params;
  const [loading, setLoading] = useState(true);
  const [bookContent, setBookContent] = useState<string | undefined>(undefined);
  const [translation, setTranslation] = useState<TranslationResult | null>(null);
  const [showTranslation, setShowTranslation] = useState(false);
  const [translating, setTranslating] = useState(false);

  useEffect(() => {
    loadBook();
    return () => {
      stopSpeaking();
    };
  }, []);

  const parseEPUB = async (bytes: Uint8Array): Promise<string> => {
    try {
      // Use JSZip to parse
      const zip = await JSZip.loadAsync(bytes);

      // Find the OPF file
      let opfPath = '';
      let opfContent = '';
      const opfFiles = Object.keys(zip.files).filter(f => f.endsWith('.opf'));

      if (opfFiles.length > 0) {
        opfPath = opfFiles[0];
      } else {
        // Try to find container.xml
        const containerFile = zip.file('META-INF/container.xml');
        if (containerFile) {
          const containerContent = await containerFile.async('string');
          const opfMatch = containerContent.match(/full-path="([^"]+)"/);
          if (opfMatch) {
            opfPath = opfMatch[1];
          }
        }
      }

      if (opfPath) {
        const opfFile = zip.file(opfPath);
        if (opfFile) {
          opfContent = await opfFile.async('string');
        }
      }

      // Manifest hrefs are relative to the OPF directory; chapter-relative paths
      // (e.g. images) are resolved relative to the chapter file directory.
      const resolveZipPath = (baseDir: string, href: string): string => {
        const withoutFragment = href.split('#')[0].split('?')[0];
        let decoded = withoutFragment;
        try {
          decoded = decodeURIComponent(withoutFragment);
        } catch {}
        const parts = (baseDir + decoded).split('/');
        const resolved: string[] = [];
        for (const part of parts) {
          if (!part || part === '.') continue;
          if (part === '..') resolved.pop();
          else resolved.push(part);
        }
        const candidate = resolved.join('/');
        return zip.file(candidate) ? candidate : withoutFragment;
      };
      const opfDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';
      const resolveHref = (href: string): string => resolveZipPath(opfDir, href);
      
      // Get order directly from spine in OPF - this is the correct reading order
      let orderedFiles: string[] = [];
      
      if (opfContent) {
        // Build manifest map (id -> path relative to zip root)
        const manifestMap: Record<string, string> = {};
        const manifestMatches = opfContent.match(/<item\s[^>]*>/gi) || [];
        manifestMatches.forEach(item => {
          const id = item.match(/\bid="([^"]+)"/)?.[1];
          const href = item.match(/\bhref="([^"]+)"/)?.[1];
          if (id && href) manifestMap[id] = resolveHref(href);
        });

        // Get spine order - these are the IDs in the spine
        const spineMatches = opfContent.match(/<itemref[^>]*>/gi) || [];
        const spineIds = spineMatches
          .map(item => item.match(/\bidref="([^"]+)"/)?.[1])
          .filter((id): id is string => !!id);

        // Convert spine IDs to file paths
        orderedFiles = spineIds
          .map(id => manifestMap[id])
          .filter((href): href is string => !!href);
      }
      
      // Fallback to all XHTML files if no spine
      if (orderedFiles.length === 0) {
        orderedFiles = Object.keys(zip.files).filter(f => 
          f.endsWith('.xhtml') || f.endsWith('.html') || f.endsWith('.htm')
        );
      }
      
      console.log('Ordered by spine:', orderedFiles.slice(0, 5));

      // Filter out front matter, special pages, and non-content files
      const skipPatterns = [
        'titlepage', 'cover', 'copyright', 'rights', 'license',
        'dedication', 'epigraph', 'preface', 'acknowledg', 'imprint',
        'colophon', 'nav', 'bibliography', 'half', 
        'front', 'back', 'inside', 'spine'
      ];
      
      const contentFiles = orderedFiles.filter(f => {
        const lower = f.toLowerCase();
        // Skip if matches any skip pattern
        if (skipPatterns.some(p => lower.includes(p))) return false;
        // Only include actual XHTML content files
        return f.endsWith('.xhtml') || f.endsWith('.html') || f.endsWith('.htm');
      });
      
      console.log('Content files (filtered):', contentFiles.slice(0, 10));

      let htmlContent = '<h1>' + book.title + '</h1>';
      
      // Additional skip patterns based on CONTENT (not just filename)
      const skipContentPatterns = [
        /table\s*of\s*contents/i,
        /translated\s*by/i,
        /copyright\s*\d{4}/i,
        /printed\s*in/i,
        /all\s*rights\s*reserved/i,
        /published\s*by/i,
        /isbn/i,
        /acknowledgements?\s/i,
      ];

      const imageMimeTypes: Record<string, string> = {
        jpg: 'image/jpeg',
        jpeg: 'image/jpeg',
        png: 'image/png',
        gif: 'image/gif',
        svg: 'image/svg+xml',
        webp: 'image/webp',
      };
      const imageCache = new Map<string, string | null>();

      // Replace local <img>/<image> references with data: URIs extracted from the EPUB
      const inlineImages = async (html: string, chapterDir: string): Promise<string> => {
        const tags = html.match(/<(?:img|image)\b[^>]*>/gi) ?? [];
        let result = html;
        for (const tag of tags) {
          const attrMatch = tag.match(/\b(?:src|xlink:href|href)\s*=\s*["']([^"']+)["']/i);
          if (!attrMatch) continue;
          const src = attrMatch[1].trim();
          if (!src || /^(?:data:|https?:|file:)/i.test(src)) continue;

          const imagePath = resolveZipPath(chapterDir, src);
          let dataUri = imageCache.get(imagePath);
          if (dataUri === undefined) {
            const imageFile = zip.file(imagePath);
            if (imageFile) {
              const extension = imagePath.split('.').pop()?.toLowerCase() ?? '';
              const mime = imageMimeTypes[extension] ?? 'application/octet-stream';
              const base64 = await imageFile.async('base64');
              dataUri = `data:${mime};base64,${base64}`;
            } else {
              dataUri = null;
            }
            imageCache.set(imagePath, dataUri);
          }

          if (dataUri) {
            const attrName = attrMatch[0].slice(0, attrMatch[0].indexOf('=')).trim();
            const replacedTag = tag.replace(attrMatch[0], `${attrName}="${dataUri}"`);
            result = result.replace(tag, replacedTag);
          }
        }
        return result;
      };
      
      for (let i = 0; i < contentFiles.length; i++) {
        const fileName = contentFiles[i];
        const file = zip.file(fileName);
        if (file) {
          const chapterDir = fileName.includes('/') ? fileName.slice(0, fileName.lastIndexOf('/') + 1) : '';
          let content = await file.async('string');
          
          // Remove only the XML declaration at the START
          content = content.replace(/^<\?xml[^>]*\?>/, '');
          content = content.replace(/^<!DOCTYPE[^>]*>/, '');
          
          // Extract just the body content
          const bodyMatch = content.match(/<body[^>]*>([\s\S]*)<\/body>/i);
          if (bodyMatch) {
            content = bodyMatch[1];
          }
          
          // Remove script and style tags only
          content = content.replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '');
          content = content.replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '');
          
          // Remove hidden elements and metadata
          content = content.replace(/<[^>]*(hidden|display:none)[^>]*>[\s\S]*?<\/[^>]+>/gi, '');
          content = content.replace(/<[^>]*epub:type="[^"]*"[^>]*>/gi, '');
          content = content.replace(/<[^>]*xml:id="[^"]*"[^>]*>/gi, '');

          // Remove empty layout wrappers (they create huge blank gaps when reflowing)
          for (let pass = 0; pass < 3; pass++) {
            content = content
              .replace(/<p\b[^>]*\/>/gi, '')
              .replace(/<p\b[^>]*>\s*<\/p>/gi, '')
              .replace(/<span\b[^>]*>(?:\s|&nbsp;|<br\b[^>]*\/?>)*<\/span>/gi, '')
              .replace(/<div\b[^>]*>(?:\s|<br\b[^>]*\/?>)*<\/div>/gi, '');
          }
          
          // Skip if this looks like a title/cover page (has mostly decorative content)
          const textContent = content.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
          const hasImages = /<(?:img|image)\b/i.test(content);
          console.log('Checking file:', fileName, '| text:', textContent.substring(0, 80));
          if (textContent.length < 50 && !hasImages) {
            console.log('Skipping short content page:', fileName);
            continue;
          }
          
          // Skip pages based on content patterns (front matter)
          const matchedPattern = skipContentPatterns.find(pattern => pattern.test(textContent));
          if (matchedPattern) {
            console.log('Skipping front matter:', fileName, 'matched:', matchedPattern, '-', textContent.substring(0, 60));
            continue;
          }
          
          // Log what we're about to add
          console.log(`Adding content from ${fileName} (${i + 1}/${contentFiles.length}): ${textContent.substring(0, 100)}...`);
          
          // Decode common HTML entities
          content = content.replace(/&nbsp;/g, ' ');
          content = content.replace(/&amp;/g, '&');

          if (hasImages) {
            content = await inlineImages(content, chapterDir);
          }
          
          if (content.trim().length > 0) {
            htmlContent += '<div class="chapter">' + content + '</div>';
          }
        }
      }

      console.log('XHTML files found:', orderedFiles);
       
      return htmlContent;
    } catch (e: any) {
      console.error('EPUB parse error:', e);
      return '<p>Error parsing EPUB: ' + (e?.message || 'Unknown error') + '</p>';
    }
  };

  const loadBook = async () => {
    try {
      setLoading(true);

      if (!book.uri) return;

      let uri = book.uri;
      if (uri.startsWith('asset://')) {
        uri = uri.replace('asset://', '');
      }

      const file = new File(uri);
      if (!file.exists) {
        console.warn('Book file not found:', uri);
        return;
      }

      const bytes = await file.bytes();
      console.log('File loaded, parsing EPUB...', bytes.byteLength);

      const parsedContent = await parseEPUB(bytes);
      console.log('Content parsed, length:', parsedContent.length);
      setBookContent(parsedContent);
    } catch (error) {
      console.error('Error loading book:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleWordPress = async (word: string, sentence: string) => {
    if (!word || word.length > 40) return;

    console.log('Translating word:', word, '| Sentence:', sentence);
    setTranslating(true);
    setShowTranslation(true);
    setTranslation(null);

    // Pronounce the tapped word immediately (natural voice if enabled, otherwise system)
    void speakPreferred(word);

    try {
      const result = await translatePreferred(word, sentence);
      setTranslation(result);
      console.log('Translation result:', result.translatedText);
    } catch (error) {
      console.error('Translation error:', error);
      setTranslation({
        translatedText: 'Error de traducción',
        originalText: word,
      });
    } finally {
      setTranslating(false);
    }
  };

  const closeTranslation = () => {
    stopSpeaking();
    setShowTranslation(false);
  };

  const onWebViewMessage = (event: any) => {
    try {
      const rawData = event.nativeEvent.data;
      console.log('WebView raw message:', rawData);
      const data = JSON.parse(rawData);
      console.log('Parsed data - word:', data.word, '| sentence:', data.sentence);
      if (data.type === 'wordTap' && data.word) {
        handleWordPress(data.word, data.sentence || data.word);
      }
    } catch (e) {
      console.log('WebView parse error:', e);
    }
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#4A90D9" />
        <Text style={styles.loadingText}>Cargando libro...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <Text style={styles.backButtonText}>← Volver</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>{book.title}</Text>
      </View>

      <View style={styles.webviewContainer}>
        <WebView
          originWhitelist={['*']}
          source={{ 
            html: generateHTML(bookContent),
            baseUrl: ''
          }}
          onMessage={onWebViewMessage}
          style={styles.webview}
          scrollEnabled={true}
          javaScriptEnabled={true}
          domStorageEnabled={true}
          startInLoadingState={true}
          mixedContentMode="always"
          renderLoading={() => (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color="#4A90D9" />
            </View>
          )}
        />
      </View>

      <Modal
        visible={showTranslation}
        transparent
        animationType="fade"
        onRequestClose={closeTranslation}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={closeTranslation}
        >
          <View style={styles.translationBox}>
            {translating ? (
              <>
                <ActivityIndicator size="small" color="#4A90D9" />
                <Text style={styles.translatingText}>Traduciendo...</Text>
              </>
            ) : translation ? (
              <>
                {translation.sentence && (
                  <>
                    <View style={styles.sentenceRow}>
                      <Text style={styles.sentenceText}>{translation.sentence}</Text>
                      <TouchableOpacity
                        style={styles.speakButton}
                        onPress={() => {
                          void speakPreferred(translation.sentence!);
                        }}
                        accessibilityLabel="Escuchar frase en inglés"
                      >
                        <Text style={styles.speakButtonText}>🔊</Text>
                      </TouchableOpacity>
                    </View>
                    <View style={styles.divider} />
                  </>
                )}
                <View style={styles.wordRow}>
                  <Text style={styles.originalText}>"{translation.originalText}"</Text>
                  <TouchableOpacity
                    style={styles.speakButton}
                    onPress={() => {
                      void speakPreferred(translation.originalText);
                    }}
                    accessibilityLabel="Escuchar palabra en inglés"
                  >
                    <Text style={styles.speakButtonText}>🔊</Text>
                  </TouchableOpacity>
                </View>
                <Text style={styles.translatedText}>{translation.translatedText}</Text>
              </>
            ) : null}
            <Text style={styles.hint}>Toca fuera para cerrar</Text>
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 50,
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E8ECF0',
  },
  backButton: {
    marginRight: 12,
  },
  backButtonText: {
    fontSize: 16,
    color: '#4A90D9',
  },
  headerTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: '600',
    color: '#2C3E50',
  },
  webviewContainer: {
    flex: 1,
  },
  webview: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#fff',
  },
  loadingText: {
    marginTop: 12,
    fontSize: 16,
    color: '#8E9AAF',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  translationBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 24,
    width: '100%',
    maxWidth: 400,
  },
  sentenceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sentenceText: {
    flex: 1,
    fontSize: 13,
    color: '#5D6D7E',
    fontStyle: 'italic',
    lineHeight: 20,
  },
  wordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  originalText: {
    flex: 1,
    fontSize: 14,
    color: '#8E9AAF',
  },
  speakButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#EAF2FB',
    justifyContent: 'center',
    alignItems: 'center',
  },
  speakButtonText: {
    fontSize: 16,
  },
  divider: {
    height: 1,
    backgroundColor: '#E8ECF0',
    marginVertical: 12,
  },
  translatedText: {
    fontSize: 18,
    fontWeight: '600',
    color: '#2C3E50',
    lineHeight: 26,
  },
  hint: {
    fontSize: 12,
    color: '#8E9AAF',
    textAlign: 'center',
    marginTop: 16,
  },
  translatingText: {
    marginTop: 8,
    fontSize: 14,
    color: '#8E9AAF',
    textAlign: 'center',
  },
});
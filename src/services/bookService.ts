import { Asset } from 'expo-asset';
import Constants from 'expo-constants';
import { fetch as expoFetch } from 'expo/fetch';
import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { Book } from '../types';

export const DEMO_BOOK_ID = 'the-little-prince';

const BOOKS_DIR_NAME = 'books';
const INDEX_FILE_NAME = 'books.json';

const getBooksDir = () => new Directory(Paths.document, BOOKS_DIR_NAME);
const getIndexFile = () => new File(Paths.document, INDEX_FILE_NAME);

const cleanTitle = (fileName: string): string => {
  const rawName = fileName.replace(/\.epub$/i, '').trim() || 'Unknown';
  let cleanTitle = rawName;
  if (rawName.includes('--')) {
    cleanTitle = rawName.split('--')[0].trim();
  }
  cleanTitle = cleanTitle.replace(/[%20_]+/g, ' ').replace(/\d+$/, '').trim();
  if (!cleanTitle || cleanTitle.length < 2) {
    cleanTitle = 'Unknown Book';
  }
  return cleanTitle;
};

/**
 * Resolves the bundled demo EPUB to a real file:// URI on the device.
 */
export const getDemoBook = async (): Promise<Book | null> => {
  try {
    const asset = Asset.fromModule(require('../../assets/demo.epub'));

    // Use the already-downloaded asset when available, otherwise fetch it from the
    // Metro dev server and store it as a regular file in the app cache.
    // (Asset.downloadAsync() and the default asset URI can be malformed on iOS dev builds.)
    let uri = asset.localUri && new File(asset.localUri).exists ? asset.localUri : '';

    if (!uri) {
      const assetUri = asset.uri ?? '';
      const originMatch = assetUri.match(/^(https?:\/\/[^/]+)/);
      const hostUri =
        Constants.expoConfig?.hostUri ??
        (Constants as any).expoGoConfig?.debuggerHost ??
        (Constants as any).manifest2?.extra?.expoGo?.debuggerHost;
      const serverOrigin = originMatch?.[1] ?? (hostUri ? `http://${hostUri}` : null);

      if (serverOrigin && !assetUri.startsWith('file://')) {
        // Avoid "%xx" sequences in the URL: React Native's native URL handling
        // double-encodes the percent sign and Metro then fails to find the file.
        const assetQuery = './assets/demo.epub';
        const hash = asset.hash ?? '';
        uri = `${serverOrigin}/assets/?unstable_path=${assetQuery}&platform=${Platform.OS}&hash=${hash}`;
      } else {
        uri = assetUri;
      }
    }

    // Fetch the bundled file from Metro and store it as a regular cache file.
    if (uri && !uri.startsWith('file://')) {
      const cachedFile = new File(Paths.cache, 'demo-alice-in-wonderland.epub');
      if (!cachedFile.exists) {
        const response = await expoFetch(uri);
        if (!response.ok) {
          throw new Error(`No se pudo descargar el libro demo (HTTP ${response.status})`);
        }
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
          throw new Error('El archivo del libro demo no es un EPUB válido');
        }
        cachedFile.create({ overwrite: true, intermediates: true });
        cachedFile.write(bytes);
      }
      uri = cachedFile.uri;
    }
    if (!uri) return null;
    return {
      id: DEMO_BOOK_ID,
      title: "Alice's Adventures in Wonderland",
      author: 'Lewis Carroll',
      uri,
    };
  } catch (error) {
    console.warn('No se pudo cargar el libro demo:', error);
    return null;
  }
};

export const loadBooks = async (): Promise<Book[]> => {
  try {
    const indexFile = getIndexFile();
    if (!indexFile.exists) return [];
    const raw = await indexFile.text();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as Book[]).filter(
      (book) =>
        book &&
        book.id !== DEMO_BOOK_ID &&
        typeof book.uri === 'string' &&
        new File(book.uri).exists
    );
  } catch (error) {
    console.warn('No se pudo leer la biblioteca:', error);
    return [];
  }
};

export const saveBooks = async (books: Book[]): Promise<void> => {
  try {
    const persisted = books.filter((book) => book.id !== DEMO_BOOK_ID);
    const indexFile = getIndexFile();
    indexFile.write(JSON.stringify(persisted, null, 2));
  } catch (error) {
    console.warn('No se pudo guardar la biblioteca:', error);
  }
};

/**
 * Copies a picked EPUB into the app's document directory so it survives restarts.
 */
export const importEpub = async (sourceUri: string, fileName: string): Promise<Book> => {
  const booksDir = getBooksDir();
  if (!booksDir.exists) {
    booksDir.create({ intermediates: true, idempotent: true });
  }

  const id = `book-${Date.now()}`;
  const destination = new File(booksDir, `${id}.epub`);

  const source = new File(sourceUri);
  const bytes = await source.bytes();
  destination.create({ overwrite: true, intermediates: true });
  destination.write(bytes);

  return {
    id,
    title: cleanTitle(fileName),
    author: 'Unknown',
    uri: destination.uri,
  };
};

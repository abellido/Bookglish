import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, FlatList, StyleSheet, Alert } from 'react-native';
import { getDocumentAsync } from 'expo-document-picker';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Book } from '../types';
import { getDemoBook, importEpub, loadBooks, saveBooks } from '../services/bookService';
import { SettingsModal } from '../components/SettingsModal';

type RootStackParamList = {
  Home: undefined;
  Reader: { book: Book };
};

type HomeScreenProps = {
  navigation: NativeStackNavigationProp<RootStackParamList, 'Home'>;
};

export const HomeScreen: React.FC<HomeScreenProps> = ({ navigation }) => {
  const [books, setBooks] = useState<Book[]>([]);
  const [showSettings, setShowSettings] = useState(false);

  useEffect(() => {
    const init = async () => {
      const [storedBooks, demoBook] = await Promise.all([loadBooks(), getDemoBook()]);
      setBooks(demoBook ? [demoBook, ...storedBooks] : storedBooks);
    };
    init();
  }, []);

  const handleAddBook = async () => {
    try {
      const result = await getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
        multiple: false,
      });

      if (result.canceled || !result.assets?.length) {
        return;
      }

      const file = result.assets[0];
      const isEpub =
        file.name?.toLowerCase().endsWith('.epub') ||
        file.mimeType === 'application/epub+zip';

      if (!isEpub) {
        Alert.alert('Error', 'Por favor selecciona un archivo .epub');
        return;
      }

      const newBook = await importEpub(file.uri, file.name || 'Unknown.epub');
      const updatedBooks = [...books, newBook];
      setBooks(updatedBooks);
      await saveBooks(updatedBooks);
      Alert.alert('Éxito', `Libro "${newBook.title}" importado`);
    } catch (err: any) {
      console.error('Document picker error:', err);
      Alert.alert('Error', `Error: ${err?.message || 'No se pudo importar el libro'}`);
    }
  };

  const handleBookPress = (book: Book) => {
    navigation.navigate('Reader', { book });
  };

  const renderBook = ({ item }: { item: Book }) => (
    <TouchableOpacity style={styles.bookCard} onPress={() => handleBookPress(item)}>
      <View style={styles.bookCover}>
        <Text style={styles.bookIcon}>📖</Text>
      </View>
      <View style={styles.bookInfo}>
        <Text style={styles.bookTitle} numberOfLines={2}>{item.title}</Text>
        <Text style={styles.bookAuthor}>{item.author}</Text>
      </View>
    </TouchableOpacity>
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <Text style={styles.headerTitle}>Bookglish</Text>
          <TouchableOpacity
            style={styles.settingsButton}
            onPress={() => setShowSettings(true)}
            accessibilityLabel="Ajustes y modelos offline"
          >
            <Text style={styles.settingsButtonText}>⚙️</Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.headerSubtitle}>Tap a word to translate</Text>
      </View>
      
      {books.length === 0 ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyIcon}>📚</Text>
          <Text style={styles.emptyText}>No books yet</Text>
          <Text style={styles.emptySubtext}>Tap + to import an EPUB</Text>
        </View>
      ) : (
        <FlatList
          data={books}
          renderItem={renderBook}
          keyExtractor={item => item.id}
          contentContainerStyle={styles.listContent}
          numColumns={2}
        />
      )}
      
      <TouchableOpacity style={styles.addButton} onPress={handleAddBook}>
        <Text style={styles.addButtonText}>+</Text>
      </TouchableOpacity>

      <SettingsModal visible={showSettings} onClose={() => setShowSettings(false)} />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  header: {
    paddingTop: 60,
    paddingHorizontal: 20,
    paddingBottom: 20,
    backgroundColor: '#4A90D9',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  settingsButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  settingsButtonText: {
    fontSize: 20,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#FFFFFF',
  },
  headerSubtitle: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.8)',
    marginTop: 4,
  },
  emptyState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  emptyIcon: {
    fontSize: 64,
    marginBottom: 16,
  },
  emptyText: {
    fontSize: 18,
    color: '#2C3E50',
    marginBottom: 8,
  },
  emptySubtext: {
    fontSize: 14,
    color: '#8E9AAF',
  },
  listContent: {
    padding: 16,
  },
  bookCard: {
    flex: 1,
    margin: 8,
    backgroundColor: '#F8F9FA',
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
  },
  bookCover: {
    width: 100,
    height: 140,
    backgroundColor: '#E8ECF0',
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  bookIcon: {
    fontSize: 40,
  },
  bookInfo: {
    alignItems: 'center',
  },
  bookTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#2C3E50',
    textAlign: 'center',
    marginBottom: 4,
  },
  bookAuthor: {
    fontSize: 12,
    color: '#8E9AAF',
  },
  addButton: {
    position: 'absolute',
    bottom: 30,
    right: 20,
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#4A90D9',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 5,
  },
  addButtonText: {
    fontSize: 32,
    color: '#FFFFFF',
    fontWeight: '300',
  },
});
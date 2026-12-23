import { Book, Chapter } from '../types';

export const parseEPUB = async (filePath: string): Promise<{ book: Book; chapters: Chapter[] }> => {
  const fileName = filePath.split('/').pop() || 'Unknown';
  const bookId = fileName.replace('.epub', '') || 'book-' + Date.now();
  
  const book: Book = {
    id: bookId,
    title: fileName.replace('.epub', '').replace(/[-_]/g, ' '),
    author: 'Unknown',
    uri: filePath,
  };

  const chapters: Chapter[] = [];
  
  return { book, chapters };
};

export const parseEPUBContent = (htmlContent: string): string => {
  let text = htmlContent;
  text = text.replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '');
  text = text.replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '');
  text = text.replace(/<[^>]+>/g, ' ');
  text = text.replace(/&nbsp;/g, ' ');
  text = text.replace(/&amp;/g, '&');
  text = text.replace(/&lt;/g, '<');
  text = text.replace(/&gt;/g, '>');
  text = text.replace(/&quot;/g, '"');
  text = text.replace(/&#\d+;/g, ' ');
  text = text.replace(/\s+/g, ' ').trim();
  return text;
};

export const getBookTitle = (fileName: string): string => {
  return fileName.replace('.epub', '').replace(/[-_]/g, ' ');
};
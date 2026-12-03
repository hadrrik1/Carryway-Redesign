import { LIMITS, sanitizeStr, VerificationDocumentMimeType } from '../types/models';

export interface ProcessedIdDocument {
  fileName: string;
  mimeType: VerificationDocumentMimeType;
  dataUrl: string;
  sizeBytes: number;
}

const ACCEPTED_MIME_TYPES: Record<string, VerificationDocumentMimeType> = {
  'image/jpeg': 'image/jpeg',
  'image/jpg': 'image/jpeg',
  'image/png': 'image/png',
  'application/pdf': 'application/pdf',
};

const MAX_RAW_PDF_BYTES = 660 * 1024; // ~880KB base64, safely under Firestore 1 MiB document cap
const MAX_RAW_IMAGE_BYTES = 12 * 1024 * 1024; // 12MB raw photo input (compressed before upload)
const TARGET_DATA_URL_MAX_LEN = LIMITS.documentDataUrl;

function inferMimeType(file: File): VerificationDocumentMimeType | null {
  const normalizedType = (file.type || '').toLowerCase().trim();
  if (normalizedType in ACCEPTED_MIME_TYPES) {
    return ACCEPTED_MIME_TYPES[normalizedType];
  }
  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) return 'image/jpeg';
  if (lowerName.endsWith('.png')) return 'image/png';
  if (lowerName.endsWith('.pdf')) return 'application/pdf';
  return null;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read the selected file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read the selected file.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('The selected image could not be decoded.'));
    img.src = dataUrl;
  });
}

async function compressImageDataUrl(
  rawDataUrl: string,
  originalMime: 'image/jpeg' | 'image/png',
): Promise<{ dataUrl: string; mimeType: 'image/jpeg' | 'image/png' }> {
  if (rawDataUrl.length <= TARGET_DATA_URL_MAX_LEN) {
    return { dataUrl: rawDataUrl, mimeType: originalMime };
  }

  const img = await loadImage(rawDataUrl);
  const attempts = [
    { maxDim: 1600, quality: 0.84 },
    { maxDim: 1300, quality: 0.78 },
    { maxDim: 1050, quality: 0.72 },
    { maxDim: 850, quality: 0.65 },
  ];

  for (const { maxDim, quality } of attempts) {
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) break;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    const compressed = canvas.toDataURL('image/jpeg', quality);
    if (compressed.length <= TARGET_DATA_URL_MAX_LEN) {
      return { dataUrl: compressed, mimeType: 'image/jpeg' };
    }
  }

  throw new Error(
    'This image is too large even after compression. Please upload a smaller JPG or PNG file.',
  );
}

export async function processIdDocumentFile(file: File): Promise<ProcessedIdDocument> {
  const mimeType = inferMimeType(file);
  if (!mimeType) {
    throw new Error('Unsupported file type. Please upload a JPG, PNG, or PDF file.');
  }

  if (mimeType === 'application/pdf') {
    if (file.size > MAX_RAW_PDF_BYTES) {
      throw new Error(
        'PDF file is too large (max 650 KB). Please compress the PDF or upload a JPG/PNG photo of your ID.',
      );
    }
    const dataUrl = await readFileAsDataUrl(file);
    if (dataUrl.length > TARGET_DATA_URL_MAX_LEN) {
      throw new Error(
        'PDF file exceeds maximum upload size. Please upload a smaller PDF or a JPG/PNG photo.',
      );
    }
    return {
      fileName: sanitizeStr(file.name || 'id-document.pdf', LIMITS.documentFileName),
      mimeType: 'application/pdf',
      dataUrl,
      sizeBytes: file.size,
    };
  }

  if (file.size > MAX_RAW_IMAGE_BYTES) {
    throw new Error('Image file is too large (max 12 MB). Please choose a smaller photo.');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const compressed = await compressImageDataUrl(rawDataUrl, mimeType);
  return {
    fileName: sanitizeStr(file.name || 'id-document.jpg', LIMITS.documentFileName),
    mimeType: compressed.mimeType,
    dataUrl: compressed.dataUrl,
    sizeBytes: Math.round((compressed.dataUrl.length * 3) / 4),
  };
}

export function dataUrlToBlobUrl(dataUrl: string): string | null {
  try {
    const match = dataUrl.match(/^data:([^;]+);base64,(.*)$/);
    if (!match) return null;
    const mime = match[1];
    const b64 = match[2];
    const binary = atob(b64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: mime });
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

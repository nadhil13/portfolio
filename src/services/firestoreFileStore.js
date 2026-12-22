import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc
} from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import { putLocalBlob, getLocalBlob, deleteLocalBlob } from './localMediaStore';

// Free-tier Firestore Spark file store (ZERO Firebase Storage / Blaze plan needed).
// Splits base64 payloads into <= 520 KB chunks so any PDF/image up to 5 MB fits well
// below Firestore's 1 MiB per-document limit, and caches downloads in IndexedDB.

export const MAX_SPARK_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
const CHUNK_CHAR_SIZE = 520000; // ~520 KB ASCII per Firestore doc (safe margin under 1 MiB)
const COLLECTION_NAME = 'portfolio_files';

const blobUrlCache = new Map();

function dataUrlToBlobUrl(dataUrl, fallbackMime = 'application/octet-stream') {
  try {
    const [header, b64] = String(dataUrl).split(',');
    if (!b64) return dataUrl;
    const mime = header.match(/:(.*?);/)?.[1] || fallbackMime;
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return URL.createObjectURL(new Blob([bytes], { type: mime }));
  } catch {
    return dataUrl;
  }
}

export function canUseFirestoreCloudStorage() {
  return Boolean(
    db &&
      auth?.currentUser &&
      auth.currentUser.email?.toLowerCase() === 'nadhil564@gmail.com' &&
      auth.currentUser.emailVerified
  );
}

export async function uploadDataUrlToFirestore({
  fileId,
  dataUrl,
  fileName,
  mimeType,
  size = 0,
  category = 'asset',
  onProgress = () => {}
}) {
  if (!canUseFirestoreCloudStorage()) {
    throw new Error('Firebase Auth admin session required for Firestore cloud upload.');
  }

  const raw = String(dataUrl || '');
  const totalChunks = Math.max(1, Math.ceil(raw.length / CHUNK_CHAR_SIZE));

  if (totalChunks === 1) {
    onProgress(70);
    await setDoc(doc(db, COLLECTION_NAME, fileId), {
      id: fileId,
      fileName: fileName || fileId,
      mimeType: mimeType || 'application/octet-stream',
      size,
      category,
      totalChunks: 1,
      inlineData: raw,
      updatedAt: new Date().toISOString()
    });
    onProgress(100);
  } else {
    await setDoc(doc(db, COLLECTION_NAME, fileId), {
      id: fileId,
      fileName: fileName || fileId,
      mimeType: mimeType || 'application/octet-stream',
      size,
      category,
      totalChunks,
      inlineData: '',
      updatedAt: new Date().toISOString()
    });

    for (let i = 0; i < totalChunks; i += 1) {
      const slice = raw.slice(i * CHUNK_CHAR_SIZE, (i + 1) * CHUNK_CHAR_SIZE);
      await setDoc(doc(db, COLLECTION_NAME, fileId, 'chunks', String(i)), {
        index: i,
        data: slice
      });
      onProgress(Math.min(98, Math.round(((i + 1) / totalChunks) * 100)));
    }
    onProgress(100);
  }

  // Cache locally in IndexedDB as well so repeat reads on this browser cost 0 Firestore reads
  try {
    await putLocalBlob(`fs-cache-${fileId}`, raw, { fileName, mimeType, size, category });
  } catch {
    // Ignore IDB quota issues
  }

  return `firestore-file:${fileId}`;
}

export async function resolveFirestoreFileUrl(refString, { asBlobUrl = true } = {}) {
  if (!refString || !String(refString).startsWith('firestore-file:')) {
    return refString || '';
  }

  const fileId = String(refString).replace('firestore-file:', '');
  if (asBlobUrl && blobUrlCache.has(fileId)) {
    return blobUrlCache.get(fileId);
  }

  // 1. Check local IndexedDB cache first (0 Firestore reads)
  try {
    const cached = await getLocalBlob(`fs-cache-${fileId}`);
    if (cached?.dataUrl) {
      const out = asBlobUrl ? dataUrlToBlobUrl(cached.dataUrl, cached.mimeType) : cached.dataUrl;
      if (asBlobUrl) blobUrlCache.set(fileId, out);
      return out;
    }
  } catch {
    // Continue to Firestore fetch
  }

  if (!db) return '';

  try {
    const metaSnap = await getDoc(doc(db, COLLECTION_NAME, fileId));
    if (!metaSnap.exists()) return '';
    const meta = metaSnap.data();

    let fullDataUrl = '';
    if (meta.inlineData) {
      fullDataUrl = meta.inlineData;
    } else if (meta.totalChunks > 1) {
      const chunksSnap = await getDocs(collection(db, COLLECTION_NAME, fileId, 'chunks'));
      const parts = chunksSnap.docs
        .map((d) => d.data())
        .sort((a, b) => Number(a.index) - Number(b.index))
        .map((c) => c.data || '');
      fullDataUrl = parts.join('');
    }

    if (!fullDataUrl) return '';

    try {
      await putLocalBlob(`fs-cache-${fileId}`, fullDataUrl, {
        fileName: meta.fileName,
        mimeType: meta.mimeType,
        size: meta.size,
        category: meta.category
      });
    } catch {
      // Ignore cache failure
    }

    const out = asBlobUrl ? dataUrlToBlobUrl(fullDataUrl, meta.mimeType) : fullDataUrl;
    if (asBlobUrl) blobUrlCache.set(fileId, out);
    return out;
  } catch (err) {
    console.warn('Unable to resolve Firestore file:', fileId, err?.code || err?.message);
    return '';
  }
}

export async function deleteFirestoreFile(refString) {
  if (!refString || !String(refString).startsWith('firestore-file:')) return;
  const fileId = String(refString).replace('firestore-file:', '');

  blobUrlCache.delete(fileId);
  try {
    await deleteLocalBlob(`fs-cache-${fileId}`);
  } catch {
    // Ignore
  }

  if (!canUseFirestoreCloudStorage()) return;

  try {
    const chunksSnap = await getDocs(collection(db, COLLECTION_NAME, fileId, 'chunks'));
    for (const chunkDoc of chunksSnap.docs) {
      await deleteDoc(chunkDoc.ref);
    }
    await deleteDoc(doc(db, COLLECTION_NAME, fileId));
  } catch {
    // Ignore cleanup errors
  }
}

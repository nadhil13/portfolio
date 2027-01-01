import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  where,
  setDoc,
  updateDoc,
  deleteDoc
} from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import { putLocalBlob, getLocalBlob, deleteLocalBlob } from './localMediaStore';

// 100% Free-tier Firestore Spark file store (ZERO Firebase Storage / Blaze billing required).
// Splits base64 payloads into <= 520 KB chunks so any PDF/image up to 5 MB fits safely
// below Firestore's 1 MiB per-document limit, and caches downloads in IndexedDB.

export const MAX_SPARK_FILE_BYTES = 5 * 1024 * 1024; // 5 MB max per file
export const CHUNK_CHAR_SIZE = 520000; // ~520 KB ASCII per Firestore doc (safe under 1 MiB)
export const SPARK_FREE_LIMITS = {
  maxFileBytes: MAX_SPARK_FILE_BYTES,
  maxFileMb: 5,
  chunkChars: CHUNK_CHAR_SIZE,
  maxFirestoreDocKiB: 1024,
  sparkStorageGib: 1,
  dailyFreeReads: 50000,
  dailyFreeWrites: 20000
};

export const MEDIA_FOLDERS = [
  { id: 'certificates', label: 'Certificates' },
  { id: 'project-covers', label: 'Project Covers' },
  { id: 'cv', label: 'CV' },
  { id: 'other', label: 'Other' }
];

const COLLECTION_NAME = 'portfolio_files';
const blobUrlCache = new Map();

export function mapCategoryToFolder(category = '') {
  const c = String(category || '').toLowerCase();
  if (c.includes('cert')) return 'certificates';
  if (c.includes('cover') || c.includes('project')) return 'project-covers';
  if (c === 'cv' || c.includes('cv')) return 'cv';
  return 'other';
}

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
      auth.currentUser.email?.toLowerCase() === 'nadhilarsy@gmail.com' &&
      auth.currentUser.emailVerified
  );
}

export async function findFirestoreFileByHash(fileHash) {
  if (!db || !fileHash) return null;
  try {
    const q = query(collection(db, COLLECTION_NAME), where('fileHash', '==', fileHash));
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const first = snap.docs[0];
    return { id: first.id, ...first.data() };
  } catch {
    return null;
  }
}

export async function listFirestoreFiles() {
  if (!db) return [];
  try {
    const snap = await getDocs(collection(db, COLLECTION_NAME));
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ref: `firestore-file:${d.id}`,
          fileName: data.fileName || d.id,
          folder: data.folder || mapCategoryToFolder(data.category),
          category: data.category || 'other',
          mimeType: data.mimeType || 'application/octet-stream',
          size: Number(data.size || 0),
          fileHash: data.fileHash || '',
          totalChunks: Number(data.totalChunks || 1),
          status: data.status || 'published',
          linkedEntityType: data.linkedEntityType || '',
          linkedEntityId: data.linkedEntityId || '',
          linkedTitle: data.linkedTitle || '',
          createdAt: data.createdAt || data.updatedAt || '',
          updatedAt: data.updatedAt || ''
        };
      })
      .sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
  } catch {
    return [];
  }
}

export function subscribeFirestoreFiles(onUpdate) {
  if (!db) {
    onUpdate([]);
    return () => {};
  }
  return onSnapshot(
    collection(db, COLLECTION_NAME),
    (snap) => {
      const list = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ref: `firestore-file:${d.id}`,
            fileName: data.fileName || d.id,
            folder: data.folder || mapCategoryToFolder(data.category),
            category: data.category || 'other',
            mimeType: data.mimeType || 'application/octet-stream',
            size: Number(data.size || 0),
            fileHash: data.fileHash || '',
            totalChunks: Number(data.totalChunks || 1),
            status: data.status || 'published',
            linkedEntityType: data.linkedEntityType || '',
            linkedEntityId: data.linkedEntityId || '',
            linkedTitle: data.linkedTitle || '',
            createdAt: data.createdAt || data.updatedAt || '',
            updatedAt: data.updatedAt || ''
          };
        })
        .sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
      onUpdate(list);
    },
    () => {
      onUpdate([]);
    }
  );
}

export async function updateFirestoreFileMeta(refOrId, patch) {
  if (!canUseFirestoreCloudStorage() || !refOrId) return false;
  const fileId = String(refOrId).replace('firestore-file:', '');
  if (!fileId) return false;
  try {
    await updateDoc(doc(db, COLLECTION_NAME, fileId), {
      ...patch,
      updatedAt: new Date().toISOString()
    });
    return true;
  } catch {
    return false;
  }
}

export async function uploadDataUrlToFirestore({
  fileId,
  dataUrl,
  fileName,
  mimeType,
  size = 0,
  category = 'other',
  folder = '',
  fileHash = '',
  status = 'published',
  linkedEntityType = '',
  linkedEntityId = '',
  linkedTitle = '',
  dedupeByHash = true,
  onProgress = () => {}
}) {
  if (!canUseFirestoreCloudStorage()) {
    throw new Error('Verified Firebase Auth admin session (nadhilarsy@gmail.com) is required for cloud upload.');
  }

  const raw = String(dataUrl || '');
  if (!raw) throw new Error('File payload is empty.');

  // Base64 size guard (~1.37x raw bytes); 5 MB raw ~ 6.9 MB base64
  if (size > MAX_SPARK_FILE_BYTES || raw.length > 7_400_000) {
    throw new Error('File exceeds the 5 MB free-tier Firestore Spark limit.');
  }

  const resolvedFolder = folder || mapCategoryToFolder(category);
  const nowIso = new Date().toISOString();

  // Deduplicate identical cloud uploads by SHA-256 hash when requested
  if (dedupeByHash && fileHash) {
    const existing = await findFirestoreFileByHash(fileHash);
    if (existing?.id) {
      await updateFirestoreFileMeta(existing.id, {
        folder: resolvedFolder,
        status: status || existing.status || 'published',
        ...(linkedEntityType ? { linkedEntityType } : {}),
        ...(linkedEntityId ? { linkedEntityId } : {}),
        ...(linkedTitle ? { linkedTitle } : {})
      });
      onProgress(100);
      return `firestore-file:${existing.id}`;
    }
  }

  const totalChunks = Math.max(1, Math.ceil(raw.length / CHUNK_CHAR_SIZE));
  const baseDoc = {
    id: fileId,
    fileName: fileName || fileId,
    folder: resolvedFolder,
    category,
    mimeType: mimeType || 'application/octet-stream',
    size: Number(size || raw.length),
    fileHash: fileHash || '',
    status: status || 'published',
    linkedEntityType: linkedEntityType || '',
    linkedEntityId: linkedEntityId || '',
    linkedTitle: linkedTitle || '',
    totalChunks,
    chunkSize: CHUNK_CHAR_SIZE,
    createdAt: nowIso,
    updatedAt: nowIso
  };

  if (totalChunks === 1) {
    onProgress(70);
    await setDoc(doc(db, COLLECTION_NAME, fileId), {
      ...baseDoc,
      inlineData: raw
    });
    onProgress(100);
  } else {
    await setDoc(doc(db, COLLECTION_NAME, fileId), {
      ...baseDoc,
      inlineData: ''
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

  // Cache locally in IndexedDB under fs-cache-* so repeat reads cost 0 Firestore reads
  try {
    await putLocalBlob(`fs-cache-${fileId}`, raw, {
      fileName,
      mimeType,
      size,
      category: 'fs-cache',
      folder: resolvedFolder,
      fileHash
    });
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

  // 1. Check local IndexedDB read cache first (0 Firestore reads)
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
        category: 'fs-cache',
        folder: meta.folder || mapCategoryToFolder(meta.category),
        fileHash: meta.fileHash || ''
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

export async function getFirestoreFileRawDataUrl(refString) {
  return resolveFirestoreFileUrl(refString, { asBlobUrl: false });
}

export async function deleteFirestoreFile(refString) {
  if (!refString || !String(refString).startsWith('firestore-file:')) return false;
  const fileId = String(refString).replace('firestore-file:', '');

  blobUrlCache.delete(fileId);
  try {
    await deleteLocalBlob(`fs-cache-${fileId}`);
  } catch {
    // Ignore
  }

  if (!canUseFirestoreCloudStorage()) return false;

  try {
    const chunksSnap = await getDocs(collection(db, COLLECTION_NAME, fileId, 'chunks'));
    for (const chunkDoc of chunksSnap.docs) {
      await deleteDoc(chunkDoc.ref);
    }
    await deleteDoc(doc(db, COLLECTION_NAME, fileId));
    return true;
  } catch {
    return false;
  }
}

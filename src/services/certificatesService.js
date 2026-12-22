import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  query,
  where
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { CURATED_CERTIFICATES } from '../data/curationDefaults';
import {
  putLocalBlob,
  getLocalBlob,
  deleteLocalBlob,
  fileToDataUrl,
  computeFileSha256,
  compressImageToDataUrl
} from './localMediaStore';
import {
  canUseFirestoreCloudStorage,
  uploadDataUrlToFirestore,
  resolveFirestoreFileUrl,
  deleteFirestoreFile,
  MAX_SPARK_FILE_BYTES
} from './firestoreFileStore';
import { logActivity } from './activityService';

const COLLECTION_NAME = 'portfolio_certificates';
const STORAGE_KEY = 'portfolio_certificates_cms_v4';
const EVENT_NAME = 'portfolio-certificates-updated';
const CHANNEL_NAME = 'portfolio-certificates-channel';

export const ALLOWED_CERT_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp'
];
export const MAX_CERT_BYTES = MAX_SPARK_FILE_BYTES; // 5 MB (100% Free Firestore Spark Tier)

function getDefaultSeededCertificates() {
  return CURATED_CERTIFICATES.map((cert, idx) => ({
    ...cert,
    order: idx,
    status: 'published',
    featured: idx < 6,
    description: cert.description || '',
    fileHash: cert.fileHash || '',
    storagePath: cert.storagePath || '',
    thumbStoragePath: cert.thumbStoragePath || '',
    localFileBlobId: cert.localFileBlobId || '',
    localThumbBlobId: cert.localThumbBlobId || '',
    focalPoint: cert.focalPoint || '50% 50%',
    fileSize: cert.fileSize || 0,
    fileMimeType: cert.pdfPath?.endsWith('.pdf')
      ? 'application/pdf'
      : cert.image
        ? 'image/png'
        : '',
    missingFile: !cert.pdfPath && !cert.image,
    updatedAt: '2026-12-22T00:00:00.000Z'
  }));
}

function readLocalCertificates() {
  const defaults = getDefaultSeededCertificates();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return defaults;
    return mergeCertificateLists(defaults, parsed);
  } catch {
    return defaults;
  }
}

function mergeCertificateLists(defaultsList, ...overrideLists) {
  const map = new Map();
  defaultsList.forEach((item) => map.set(item.id, item));
  overrideLists.forEach((list) => {
    if (!Array.isArray(list)) return;
    list.forEach((item) => {
      if (!item || !item.id) return;
      const prev = map.get(item.id) || {};
      map.set(item.id, { ...prev, ...item });
    });
  });
  return Array.from(map.values())
    .filter((c) => !c.deleted)
    .sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
}

function writeLocalCertificates(list) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore quota issues
  }
}

function broadcastCertificates() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(EVENT_NAME));
  }
  if (typeof BroadcastChannel !== 'undefined') {
    const ch = new BroadcastChannel(CHANNEL_NAME);
    ch.postMessage({ ts: Date.now() });
    ch.close();
  }
}

async function hydrateLocalBlobs(list) {
  return Promise.all(
    list.map(async (cert) => {
      let resolvedImage = cert.image || '';
      let resolvedPdf = cert.pdfPath || '';

      if (String(resolvedImage).startsWith('firestore-file:')) {
        resolvedImage = await resolveFirestoreFileUrl(resolvedImage, { asBlobUrl: true });
      } else if (cert.localThumbBlobId && (!resolvedImage || resolvedImage.startsWith('local-blob:'))) {
        try {
          const rec = await getLocalBlob(cert.localThumbBlobId);
          if (rec?.dataUrl) resolvedImage = rec.dataUrl;
        } catch {
          // ignore
        }
      }
      if (String(resolvedPdf).startsWith('firestore-file:')) {
        resolvedPdf = await resolveFirestoreFileUrl(resolvedPdf, { asBlobUrl: true });
      } else if (cert.localFileBlobId && (!resolvedPdf || resolvedPdf.startsWith('local-blob:'))) {
        try {
          const rec = await getLocalBlob(cert.localFileBlobId);
          if (rec?.dataUrl) resolvedPdf = rec.dataUrl;
        } catch {
          // ignore
        }
      }

      return {
        ...cert,
        image: resolvedImage,
        pdfPath: resolvedPdf,
        missingFile: !resolvedPdf && !resolvedImage
      };
    })
  );
}

export function subscribeCertificates({ includeDrafts = false, onUpdate }) {
  let active = true;
  let localItems = readLocalCertificates();
  let remoteItems = [];
  let remoteHiddenIds = new Set();

  const emit = async () => {
    if (!active) return;
    const defaults = getDefaultSeededCertificates();
    const merged = mergeCertificateLists(defaults, localItems, remoteItems).filter(
      (c) => includeDrafts || !remoteHiddenIds.has(c.id)
    );
    const filtered = includeDrafts ? merged : merged.filter((c) => c.status !== 'draft');
    const hydrated = await hydrateLocalBlobs(filtered);
    if (active) onUpdate(hydrated);
  };

  emit();

  const onLocal = () => {
    localItems = readLocalCertificates();
    emit();
  };
  if (typeof window !== 'undefined') {
    window.addEventListener(EVENT_NAME, onLocal);
    window.addEventListener('storage', onLocal);
  }
  let channel = null;
  if (typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel(CHANNEL_NAME);
    channel.onmessage = onLocal;
  }

  let unsubFirestore = null;
  let unsubMeta = null;
  if (db) {
    try {
      // Public visitors MUST filter status == 'published' to satisfy Firestore security rules
      const certsSource = includeDrafts
        ? collection(db, COLLECTION_NAME)
        : query(collection(db, COLLECTION_NAME), where('status', '==', 'published'));

      unsubFirestore = onSnapshot(
        certsSource,
        (snap) => {
          remoteItems = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          emit();
        },
        () => {
          // Firestore rules not yet open; local CMS list stays realtime
        }
      );

      unsubMeta = onSnapshot(
        doc(db, 'portfolio_config', 'certificates_meta'),
        (snap) => {
          if (snap.exists() && Array.isArray(snap.data()?.hiddenIds)) {
            remoteHiddenIds = new Set(snap.data().hiddenIds);
            emit();
          }
        },
        () => {
          // Ignore if rules not yet open
        }
      );
    } catch {
      // Ignore
    }
  }

  return () => {
    active = false;
    if (typeof window !== 'undefined') {
      window.removeEventListener(EVENT_NAME, onLocal);
      window.removeEventListener('storage', onLocal);
    }
    if (channel) channel.close();
    if (unsubFirestore) unsubFirestore();
    if (unsubMeta) unsubMeta();
  };
}

// Render page 1 of an uploaded PDF file to a crisp PNG Data URL directly in the browser
export async function renderPdfFirstPageThumbnail(file, maxWidth = 1100) {
  const pdfjs = await import('pdfjs-dist');
  const workerModule = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  if (pdfjs.GlobalWorkerOptions) {
    pdfjs.GlobalWorkerOptions.workerSrc = workerModule.default;
  }

  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;
  const page = await pdf.getPage(1);
  const baseViewport = page.getViewport({ scale: 1 });
  const scale = Math.min(2.2, maxWidth / Math.max(1, baseViewport.width));
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({ canvasContext: ctx, viewport }).promise;
  try {
    return canvas.toDataURL('image/webp', 0.84);
  } catch {
    return canvas.toDataURL('image/png', 0.9);
  }
}

export function validateCertificateFile(file) {
  if (!file) return 'No file selected.';
  if (!ALLOWED_CERT_TYPES.includes(file.type)) {
    return `Unsupported file type (${file.type || 'unknown'}). Use PDF, JPG, PNG, or WebP.`;
  }
  if (file.size > MAX_CERT_BYTES) {
    return `File exceeds 5 MB free-tier limit (${(file.size / 1024 / 1024).toFixed(1)} MB).`;
  }
  return null;
}

export function findDuplicateCertificate(list, { fileHash = '', credentialId = '', excludeId = '' }) {
  const cleanId = String(credentialId || '').trim().toLowerCase();
  return list.find((c) => {
    if (excludeId && c.id === excludeId) return false;
    if (fileHash && c.fileHash && c.fileHash === fileHash) return true;
    if (cleanId && c.credentialId && String(c.credentialId).trim().toLowerCase() === cleanId) {
      return true;
    }
    return false;
  }) || null;
}

function dataUrlToBlob(dataUrl) {
  const [header, data] = dataUrl.split(',');
  const mime = header.match(/:(.*?);/)?.[1] || 'image/png';
  const binary = atob(data);
  const arr = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) arr[i] = binary.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

export async function prepareAndUploadCertificateAsset(
  file,
  { onProgress = () => {}, signal } = {}
) {
  const err = validateCertificateFile(file);
  if (err) throw new Error(err);

  if (signal?.aborted) throw new Error('Upload cancelled');
  onProgress(10);

  const fileHash = await computeFileSha256(file);
  if (signal?.aborted) throw new Error('Upload cancelled');

  let thumbDataUrl = '';
  let fileDataUrl = '';

  if (file.type === 'application/pdf') {
    onProgress(28);
    try {
      thumbDataUrl = await renderPdfFirstPageThumbnail(file, 1000);
    } catch (pdfErr) {
      console.warn('PDF page 1 preview fallback:', pdfErr);
      thumbDataUrl = '';
    }
    fileDataUrl = await fileToDataUrl(file);
  } else {
    onProgress(28);
    thumbDataUrl = await compressImageToDataUrl(file, { maxWidth: 1200, quality: 0.86 });
    fileDataUrl = thumbDataUrl;
  }

  if (signal?.aborted) throw new Error('Upload cancelled');
  onProgress(52);

  const safeSlug = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const stamp = Date.now();
  let pdfPath = '';
  let image = '';
  let storagePath = '';
  let thumbStoragePath = '';
  let localFileBlobId = '';
  let localThumbBlobId = '';
  let storedInCloud = false;

  if (canUseFirestoreCloudStorage()) {
    try {
      const mainFileId = `cert-${stamp}-${Math.random().toString(36).slice(2, 6)}`;
      pdfPath = await uploadDataUrlToFirestore({
        fileId: mainFileId,
        dataUrl: fileDataUrl,
        fileName: safeSlug,
        mimeType: file.type,
        size: file.size,
        category: 'certificate',
        onProgress: (pct) => onProgress(52 + Math.round(pct * 0.36))
      });
      storagePath = pdfPath;

      if (thumbDataUrl) {
        if (file.type === 'application/pdf') {
          if (thumbDataUrl.length < 240000) {
            // Fast inline compressed WebP thumbnail (zero extra reads on public card grid)
            image = thumbDataUrl;
          } else {
            const thumbId = `cert-thumb-${stamp}-${Math.random().toString(36).slice(2, 6)}`;
            image = await uploadDataUrlToFirestore({
              fileId: thumbId,
              dataUrl: thumbDataUrl,
              fileName: `${safeSlug}.webp`,
              mimeType: 'image/webp',
              size: thumbDataUrl.length,
              category: 'certificate-thumb'
            });
            thumbStoragePath = image;
          }
        } else {
          image = thumbDataUrl.length < 240000 ? thumbDataUrl : pdfPath;
        }
      }
      storedInCloud = true;
      onProgress(100);
    } catch (cloudErr) {
      if (cloudErr?.message === 'Upload cancelled') throw cloudErr;
      storedInCloud = false;
    }
  }

  if (!storedInCloud) {
    if (signal?.aborted) throw new Error('Upload cancelled');
    localFileBlobId = `cert-file-${stamp}-${Math.random().toString(36).slice(2, 6)}`;
    await putLocalBlob(localFileBlobId, fileDataUrl, {
      fileName: file.name,
      size: file.size,
      mimeType: file.type,
      category: 'certificate'
    });
    pdfPath = `local-blob:${localFileBlobId}`;

    if (thumbDataUrl) {
      if (file.type === 'application/pdf') {
        localThumbBlobId = `cert-thumb-${stamp}-${Math.random().toString(36).slice(2, 6)}`;
        await putLocalBlob(localThumbBlobId, thumbDataUrl, {
          fileName: `${file.name}.thumb.png`,
          size: thumbDataUrl.length,
          mimeType: 'image/png',
          category: 'certificate-thumb'
        });
        image = `local-blob:${localThumbBlobId}`;
      } else {
        localThumbBlobId = localFileBlobId;
        image = pdfPath;
      }
    }
    onProgress(100);
  }

  return {
    fileHash,
    fileName: file.name,
    fileSize: file.size,
    fileMimeType: file.type,
    pdfPath,
    image,
    previewThumbDataUrl: thumbDataUrl,
    storagePath,
    thumbStoragePath,
    localFileBlobId,
    localThumbBlobId,
    storedInCloud
  };
}

async function syncHiddenDefaultMeta(allLocalList) {
  if (!db) return;
  try {
    const seededIds = new Set(CURATED_CERTIFICATES.map((c) => c.id));
    const hiddenIds = allLocalList
      .filter((c) => seededIds.has(c.id) && (c.deleted || c.status === 'draft'))
      .map((c) => c.id);
    await setDoc(
      doc(db, 'portfolio_config', 'certificates_meta'),
      { hiddenIds, updatedAt: new Date().toISOString() },
      { merge: true }
    );
  } catch {
    // Ignore when not authenticated with Firebase Auth
  }
}

export async function upsertCertificate(certData) {
  const list = readLocalCertificates();
  const id = certData.id || `cert-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const existingIdx = list.findIndex((c) => c.id === id);

  const normalized = {
    id,
    title: String(certData.title || 'Untitled Certificate').trim(),
    issuer: String(certData.issuer || 'Unknown Issuer').trim(),
    issuerCode: String(certData.issuerCode || certData.issuer || 'CERT')
      .replace(/[^A-Za-z0-9]/g, '')
      .slice(0, 5)
      .toUpperCase() || 'CERT',
    accent: certData.accent || '#00ffdc',
    date: String(certData.date || new Date().getFullYear()).trim(),
    validUntil: String(certData.validUntil || '').trim(),
    credentialId: String(certData.credentialId || '').trim(),
    verifyUrl: String(certData.verifyUrl || '').trim(),
    category: certData.category || 'Cloud & AI',
    tier: certData.tier || (certData.category === 'Award' ? 'award' : certData.category === 'Attendance' ? 'attendance' : 'verified'),
    description: String(certData.description || '').trim(),
    featured: Boolean(certData.featured),
    status: certData.status === 'draft' ? 'draft' : 'published',
    order: typeof certData.order === 'number' ? certData.order : existingIdx >= 0 ? list[existingIdx].order : 0,
    pdfPath: certData.pdfPath || '',
    image: certData.image || '',
    storagePath: certData.storagePath || '',
    thumbStoragePath: certData.thumbStoragePath || '',
    localFileBlobId: certData.localFileBlobId || '',
    localThumbBlobId: certData.localThumbBlobId || '',
    fileHash: certData.fileHash || '',
    fileSize: Number(certData.fileSize || 0),
    fileMimeType: certData.fileMimeType || '',
    focalPoint: certData.focalPoint || '50% 50%',
    missingFile: !certData.pdfPath && !certData.image && !certData.localFileBlobId && !certData.localThumbBlobId,
    updatedAt: new Date().toISOString()
  };

  let nextList;
  if (existingIdx >= 0) {
    nextList = [...list];
    nextList[existingIdx] = { ...nextList[existingIdx], ...normalized };
  } else {
    // Shift existing orders down if inserted at top (order === 0)
    const shifted = list.map((item, i) => ({
      ...item,
      order: typeof item.order === 'number' ? item.order + 1 : i + 1
    }));
    nextList = [normalized, ...shifted];
  }

  writeLocalCertificates(nextList);
  broadcastCertificates();

  let savedToFirestore = false;
  if (db) {
    try {
      await setDoc(doc(db, COLLECTION_NAME, id), normalized, { merge: true });
      await syncHiddenDefaultMeta(nextList);
      savedToFirestore = true;
    } catch {
      savedToFirestore = false;
    }
  }

  await logActivity({
    type: 'certificate',
    action: existingIdx >= 0 ? 'Updated certificate' : 'Uploaded certificate',
    target: normalized.title,
    detail: `${normalized.status} · ${normalized.issuer}`
  });

  return { ok: true, savedToFirestore, certificate: normalized };
}

export async function reorderCertificates(orderedIds) {
  const list = readLocalCertificates();
  const byId = new Map(list.map((c) => [c.id, c]));
  const next = [];
  orderedIds.forEach((id, idx) => {
    const item = byId.get(id);
    if (item) {
      next.push({ ...item, order: idx, updatedAt: new Date().toISOString() });
      byId.delete(id);
    }
  });
  let tailIdx = next.length;
  byId.forEach((item) => {
    next.push({ ...item, order: tailIdx++, updatedAt: new Date().toISOString() });
  });

  writeLocalCertificates(next);
  broadcastCertificates();

  if (db) {
    for (const item of next) {
      try {
        await setDoc(doc(db, COLLECTION_NAME, item.id), { order: item.order }, { merge: true });
      } catch {
        break;
      }
    }
  }

  await logActivity({
    type: 'certificate',
    action: 'Reordered certificates',
    target: `${next.length} credentials`
  });
  return next;
}

// Soft remove from list immediately (enables Undo toast) and clean up storage only after Undo expires
export async function removeCertificateRecord(cert) {
  const isDefaultSeeded = CURATED_CERTIFICATES.some((c) => c.id === cert.id);
  const raw = (() => {
    try {
      const s = localStorage.getItem(STORAGE_KEY);
      return s ? JSON.parse(s) : [];
    } catch {
      return [];
    }
  })();

  let next;
  if (isDefaultSeeded) {
    // Store tombstone so seeded default stays deleted across reloads
    next = [
      ...raw.filter((c) => c.id !== cert.id),
      { id: cert.id, deleted: true, updatedAt: new Date().toISOString() }
    ];
  } else {
    next = raw.filter((c) => c.id !== cert.id);
  }
  writeLocalCertificates(next);
  broadcastCertificates();

  if (db) {
    try {
      if (isDefaultSeeded) {
        await setDoc(doc(db, COLLECTION_NAME, cert.id), { id: cert.id, status: 'draft', deleted: true }, { merge: true });
      } else {
        await deleteDoc(doc(db, COLLECTION_NAME, cert.id));
      }
      await syncHiddenDefaultMeta(next);
    } catch {
      // Ignore if rules not deployed
    }
  }

  await logActivity({
    type: 'certificate',
    action: 'Deleted certificate',
    target: cert.title,
    detail: cert.issuer
  });
}

export async function purgeCertificateStorage(cert) {
  if (cert.localFileBlobId) {
    try {
      await deleteLocalBlob(cert.localFileBlobId);
    } catch {
      // ignore
    }
  }
  if (cert.localThumbBlobId && cert.localThumbBlobId !== cert.localFileBlobId) {
    try {
      await deleteLocalBlob(cert.localThumbBlobId);
    } catch {
      // ignore
    }
  }
  if (cert.storagePath && String(cert.storagePath).startsWith('firestore-file:')) {
    await deleteFirestoreFile(cert.storagePath);
  }
  if (cert.thumbStoragePath && String(cert.thumbStoragePath).startsWith('firestore-file:')) {
    await deleteFirestoreFile(cert.thumbStoragePath);
  }
}

export async function restoreCertificateRecord(cert) {
  const raw = (() => {
    try {
      const s = localStorage.getItem(STORAGE_KEY);
      return s ? JSON.parse(s) : [];
    } catch {
      return [];
    }
  })();
  const restored = { ...cert, deleted: false, updatedAt: new Date().toISOString() };
  const next = [restored, ...raw.filter((c) => c.id !== cert.id)];
  writeLocalCertificates(next);
  broadcastCertificates();

  if (db) {
    try {
      await setDoc(doc(db, COLLECTION_NAME, cert.id), restored, { merge: true });
      await syncHiddenDefaultMeta(next);
    } catch {
      // ignore
    }
  }

  await logActivity({
    type: 'certificate',
    action: 'Restored certificate (Undo)',
    target: cert.title
  });
}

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
import { CURATED_CERTIFICATES, CERTIFICATES_UPDATED_AT } from '../data/curationDefaults';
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
  updateFirestoreFileMeta,
  deleteFirestoreFile,
  MAX_SPARK_FILE_BYTES
} from './firestoreFileStore';
import { logActivity } from './activityService';

const COLLECTION_NAME = 'portfolio_certificates';
const STORAGE_KEY = 'portfolio_certificates_cms_v5';
const LEGACY_STORAGE_KEYS = ['portfolio_certificates_cms_v4'];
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
    fileName: cert.fileName || (cert.pdfPath ? cert.pdfPath.split('/').pop() : ''),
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
    updatedAt: CERTIFICATES_UPDATED_AT
  }));
}

function readLocalCertificates() {
  const defaults = getDefaultSeededCertificates();
  try {
    let raw = localStorage.getItem(STORAGE_KEY);
    // Non-destructive migration from legacy v4 cache if v5 isn't saved yet
    if (!raw) {
      for (const legacyKey of LEGACY_STORAGE_KEYS) {
        const legacyRaw = localStorage.getItem(legacyKey);
        if (legacyRaw) {
          raw = legacyRaw;
          break;
        }
      }
    }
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
      // Preserve BEES clean expiry wording even if legacy v4 had old text
      const validUntil =
        item.id === 'cert-bees' && /no expiry recorded/i.test(String(item.validUntil || ''))
          ? 'No expiry date'
          : item.validUntil ?? prev.validUntil ?? '';
      // Copies saved before this release keep their files and order, but use the corrected title and date
      const isOlder = prev.title && (Date.parse(item.updatedAt || '') || 0) < Date.parse(CERTIFICATES_UPDATED_AT);
      const corrected = isOlder ? { title: prev.title, issuer: prev.issuer, date: prev.date } : {};
      if (isOlder && String(item.image || '').startsWith('/certificate-images/')) corrected.image = prev.image;
      map.set(item.id, { ...prev, ...item, ...corrected, validUntil });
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

function decorateCertificatesSync(list) {
  return list.map((cert) => {
    const rawPdfRef = cert.pdfPath || '';
    const rawImageRef = cert.image || '';
    const isCloudPersisted =
      String(rawPdfRef).startsWith('firestore-file:') ||
      String(rawImageRef).startsWith('firestore-file:') ||
      String(cert.storagePath || '').startsWith('firestore-file:');
    const isLocalOnly =
      !isCloudPersisted &&
      (String(rawPdfRef).startsWith('local-blob:') ||
        String(rawImageRef).startsWith('local-blob:') ||
        Boolean(cert.localFileBlobId));

    const safeImage =
      String(rawImageRef).startsWith('firestore-file:') ||
      String(rawImageRef).startsWith('local-blob:')
        ? ''
        : rawImageRef;
    const safePdf =
      String(rawPdfRef).startsWith('firestore-file:') ||
      String(rawPdfRef).startsWith('local-blob:')
        ? ''
        : rawPdfRef;

    return {
      ...cert,
      rawPdfRef,
      rawImageRef,
      image: safeImage,
      pdfPath: safePdf,
      isCloudPersisted,
      isLocalOnly,
      missingFile: !rawPdfRef && !rawImageRef && !cert.localFileBlobId
    };
  });
}

async function hydrateLocalBlobs(list) {
  return Promise.all(
    list.map(async (cert) => {
      let resolvedImage = cert.image || '';
      let resolvedPdf = cert.pdfPath || '';

      const rawPdfRef = cert.pdfPath || '';
      const rawImageRef = cert.image || '';

      const isCloudPersisted =
        String(rawPdfRef).startsWith('firestore-file:') ||
        String(rawImageRef).startsWith('firestore-file:') ||
        String(cert.storagePath || '').startsWith('firestore-file:');
      const isLocalOnly =
        !isCloudPersisted &&
        (String(rawPdfRef).startsWith('local-blob:') ||
          String(rawImageRef).startsWith('local-blob:') ||
          Boolean(cert.localFileBlobId));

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
        rawPdfRef,
        rawImageRef,
        image: resolvedImage,
        pdfPath: resolvedPdf,
        isCloudPersisted,
        isLocalOnly,
        missingFile: !resolvedPdf && !resolvedImage && !rawPdfRef && !rawImageRef
      };
    })
  );
}

export function subscribeCertificates({ includeDrafts = false, onUpdate }) {
  let active = true;
  let emitSeq = 0;
  let localItems = readLocalCertificates();
  let remoteItems = [];
  let remoteHiddenIds = new Set();

  const emit = async () => {
    if (!active) return;
    const seq = ++emitSeq;
    const defaults = getDefaultSeededCertificates();
    // Remote Firestore entries take precedence over local cache so cloud persistence is authoritative
    const merged = mergeCertificateLists(defaults, localItems, remoteItems).filter(
      (c) => includeDrafts || !remoteHiddenIds.has(c.id)
    );
    const filtered = includeDrafts ? merged : merged.filter((c) => c.status !== 'draft');
    // Immediately emit cloud/static/missing statuses & inline thumbnails before downloading multi-MB PDFs
    onUpdate(decorateCertificatesSync(filtered));
    const hydrated = await hydrateLocalBlobs(filtered);
    if (active && seq === emitSeq) onUpdate(hydrated);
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
  let unsubPublishedFallback = null;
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
          // If an Admin server-session view lacks a Firebase Auth token, fall back to
          // read-only published cloud certificates so Cloud Firestore status & files stay visible.
          if (includeDrafts && !unsubPublishedFallback) {
            try {
              const pubQ = query(collection(db, COLLECTION_NAME), where('status', '==', 'published'));
              unsubPublishedFallback = onSnapshot(
                pubQ,
                (snap) => {
                  remoteItems = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
                  emit();
                },
                () => {
                  // Ignore if offline
                }
              );
            } catch {
              // Ignore
            }
          }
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
          // Ignore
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
    if (unsubPublishedFallback) unsubPublishedFallback();
    if (unsubMeta) unsubMeta();
  };
}

// Render page 1 of an uploaded PDF file to a crisp WebP/PNG Data URL directly in the browser
export async function renderPdfFirstPageThumbnail(file, maxWidth = 1000) {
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
    return canvas.toDataURL('image/webp', 0.82);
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
  return (
    list.find((c) => {
      if (excludeId && c.id === excludeId) return false;
      if (fileHash && c.fileHash && c.fileHash === fileHash) return true;
      if (cleanId && c.credentialId && String(c.credentialId).trim().toLowerCase() === cleanId) {
        return true;
      }
      return false;
    }) || null
  );
}

export async function prepareAndUploadCertificateAsset(
  file,
  {
    onProgress = () => {},
    signal,
    linkedEntityId = '',
    linkedTitle = '',
    status = 'published'
  } = {}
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
      thumbDataUrl = await renderPdfFirstPageThumbnail(file, 960);
    } catch (pdfErr) {
      console.warn('PDF page 1 preview fallback:', pdfErr);
      thumbDataUrl = '';
    }
    fileDataUrl = await fileToDataUrl(file);
  } else {
    onProgress(28);
    thumbDataUrl = await compressImageToDataUrl(file, { maxWidth: 1200, quality: 0.85 });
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
  let cloudError = '';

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
        folder: 'certificates',
        fileHash,
        status,
        linkedEntityType: 'certificate',
        linkedEntityId,
        linkedTitle: linkedTitle || file.name,
        onProgress: (pct) => onProgress(52 + Math.round(pct * 0.38))
      });
      storagePath = pdfPath;

      if (thumbDataUrl) {
        if (file.type === 'application/pdf') {
          if (thumbDataUrl.length < 240000) {
            image = thumbDataUrl;
          } else {
            const thumbId = `cert-thumb-${stamp}-${Math.random().toString(36).slice(2, 6)}`;
            image = await uploadDataUrlToFirestore({
              fileId: thumbId,
              dataUrl: thumbDataUrl,
              fileName: `${safeSlug}.webp`,
              mimeType: 'image/webp',
              size: thumbDataUrl.length,
              category: 'certificate-thumb',
              folder: 'certificates',
              status,
              linkedEntityType: 'certificate',
              linkedEntityId,
              linkedTitle: linkedTitle || file.name,
              dedupeByHash: false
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
      cloudError = cloudErr?.message || 'Cloud upload failed';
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
      category: 'certificate',
      folder: 'certificates',
      fileHash,
      linkedEntityId,
      linkedTitle: linkedTitle || file.name
    });
    pdfPath = `local-blob:${localFileBlobId}`;

    if (thumbDataUrl) {
      if (file.type === 'application/pdf') {
        localThumbBlobId = `cert-thumb-${stamp}-${Math.random().toString(36).slice(2, 6)}`;
        await putLocalBlob(localThumbBlobId, thumbDataUrl, {
          fileName: `${file.name}.thumb.webp`,
          size: thumbDataUrl.length,
          mimeType: 'image/webp',
          category: 'certificate-thumb',
          folder: 'certificates'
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
    storedInCloud,
    cloudError
  };
}

async function syncHiddenDefaultMeta(allLocalList) {
  if (!canUseFirestoreCloudStorage()) return;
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
    // Ignore
  }
}

export async function upsertCertificate(certData) {
  const list = readLocalCertificates();
  const id = certData.id || `cert-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const existingIdx = list.findIndex((c) => c.id === id);

  // Strip transient resolved blob: URLs so raw firestore-file: or local-blob: refs are always persisted
  const persistPdfPath =
    String(certData.pdfPath || '').startsWith('blob:')
      ? certData.rawPdfRef || certData.storagePath || (certData.localFileBlobId ? `local-blob:${certData.localFileBlobId}` : '')
      : certData.pdfPath || '';
  const persistImage =
    String(certData.image || '').startsWith('blob:')
      ? certData.rawImageRef || certData.thumbStoragePath || certData.storagePath || (certData.localThumbBlobId ? `local-blob:${certData.localThumbBlobId}` : '')
      : certData.image || '';

  const normalized = {
    id,
    title: String(certData.title || 'Untitled Certificate').trim(),
    issuer: String(certData.issuer || 'Unknown Issuer').trim(),
    issuerCode:
      String(certData.issuerCode || certData.issuer || 'CERT')
        .replace(/[^A-Za-z0-9]/g, '')
        .slice(0, 5)
        .toUpperCase() || 'CERT',
    accent: certData.accent || '#00ffdc',
    date: String(certData.date || new Date().getFullYear()).trim(),
    validUntil: String(certData.validUntil || '').trim(),
    credentialId: String(certData.credentialId || '').trim(),
    verifyUrl: String(certData.verifyUrl || '').trim(),
    category: certData.category || 'Cloud & AI',
    tier:
      certData.tier ||
      (certData.category === 'Award'
        ? 'award'
        : certData.category === 'Attendance'
          ? 'attendance'
          : 'verified'),
    description: String(certData.description || '').trim(),
    featured: Boolean(certData.featured),
    status: certData.status === 'draft' ? 'draft' : 'published',
    order:
      typeof certData.order === 'number'
        ? certData.order
        : existingIdx >= 0
          ? list[existingIdx].order
          : 0,
    fileName: certData.fileName || '',
    pdfPath: persistPdfPath,
    image: persistImage,
    storagePath: certData.storagePath || (String(persistPdfPath).startsWith('firestore-file:') ? persistPdfPath : ''),
    thumbStoragePath: certData.thumbStoragePath || '',
    localFileBlobId: certData.localFileBlobId || '',
    localThumbBlobId: certData.localThumbBlobId || '',
    fileHash: certData.fileHash || '',
    fileSize: Number(certData.fileSize || 0),
    fileMimeType: certData.fileMimeType || '',
    focalPoint: certData.focalPoint || '50% 50%',
    missingFile: !persistPdfPath && !persistImage && !certData.localFileBlobId && !certData.localThumbBlobId,
    updatedAt: new Date().toISOString()
  };

  let nextList;
  if (existingIdx >= 0) {
    nextList = [...list];
    nextList[existingIdx] = { ...nextList[existingIdx], ...normalized };
  } else {
    const shifted = list.map((item, i) => ({
      ...item,
      order: typeof item.order === 'number' ? item.order + 1 : i + 1
    }));
    nextList = [normalized, ...shifted];
  }

  writeLocalCertificates(nextList);
  broadcastCertificates();

  let savedToFirestore = false;
  if (canUseFirestoreCloudStorage()) {
    try {
      await setDoc(doc(db, COLLECTION_NAME, id), normalized, { merge: true });
      await syncHiddenDefaultMeta(nextList);
      if (normalized.storagePath && String(normalized.storagePath).startsWith('firestore-file:')) {
        await updateFirestoreFileMeta(normalized.storagePath, {
          folder: 'certificates',
          status: normalized.status,
          linkedEntityType: 'certificate',
          linkedEntityId: normalized.id,
          linkedTitle: normalized.title
        });
      }
      savedToFirestore = true;
    } catch {
      savedToFirestore = false;
    }
  }

  await logActivity({
    type: 'certificate',
    action: existingIdx >= 0 ? 'Updated certificate' : 'Uploaded certificate',
    target: normalized.title,
    detail: `${normalized.status} · ${normalized.issuer} · ${savedToFirestore ? 'Cloud Persisted' : 'Local Only'}`
  });

  return {
    ok: true,
    savedToFirestore,
    storedInCloud: savedToFirestore && !String(normalized.pdfPath).startsWith('local-blob:'),
    certificate: normalized
  };
}

// Migrate any locally saved (IndexedDB / localStorage) certificates straight into Firestore Cloud without duplicates
export async function migrateLocalCertificatesToCloud({ onProgress = () => {} } = {}) {
  if (!canUseFirestoreCloudStorage()) {
    throw new Error('Verify your admin email (nadhilarsy@gmail.com) before syncing local uploads to Cloud.');
  }

  const list = readLocalCertificates();
  const candidates = list.filter(
    (c) =>
      String(c.pdfPath || '').startsWith('local-blob:') ||
      String(c.image || '').startsWith('local-blob:') ||
      Boolean(c.localFileBlobId)
  );

  let migratedFiles = 0;
  let syncedRecords = 0;
  const errors = [];

  for (let i = 0; i < candidates.length; i += 1) {
    const cert = candidates[i];
    onProgress(Math.round(((i + 0.2) / Math.max(1, candidates.length)) * 100));
    try {
      let nextPdf = cert.pdfPath || '';
      let nextImage = cert.image || '';
      let nextStorage = cert.storagePath || '';
      let nextThumbStorage = cert.thumbStoragePath || '';
      let oldFileBlobId = cert.localFileBlobId || '';
      let oldThumbBlobId = cert.localThumbBlobId || '';

      if (oldFileBlobId) {
        const rec = await getLocalBlob(oldFileBlobId);
        if (rec?.dataUrl) {
          const fileId = `cert-mig-${cert.id}-${Date.now()}`;
          nextPdf = await uploadDataUrlToFirestore({
            fileId,
            dataUrl: rec.dataUrl,
            fileName: cert.fileName || rec.fileName || `${cert.id}.pdf`,
            mimeType: cert.fileMimeType || rec.mimeType || 'application/pdf',
            size: cert.fileSize || rec.size || rec.dataUrl.length,
            category: 'certificate',
            folder: 'certificates',
            fileHash: cert.fileHash || rec.fileHash || '',
            status: cert.status || 'published',
            linkedEntityType: 'certificate',
            linkedEntityId: cert.id,
            linkedTitle: cert.title
          });
          nextStorage = nextPdf;
          migratedFiles += 1;
        }
      }

      if (oldThumbBlobId && oldThumbBlobId !== oldFileBlobId) {
        const thumbRec = await getLocalBlob(oldThumbBlobId);
        if (thumbRec?.dataUrl) {
          if (thumbRec.dataUrl.length < 240000) {
            nextImage = thumbRec.dataUrl;
          } else {
            const thumbId = `cert-thumb-mig-${cert.id}-${Date.now()}`;
            nextImage = await uploadDataUrlToFirestore({
              fileId: thumbId,
              dataUrl: thumbRec.dataUrl,
              fileName: `${cert.id}.webp`,
              mimeType: 'image/webp',
              size: thumbRec.dataUrl.length,
              category: 'certificate-thumb',
              folder: 'certificates',
              status: cert.status || 'published',
              linkedEntityType: 'certificate',
              linkedEntityId: cert.id,
              linkedTitle: cert.title,
              dedupeByHash: false
            });
            nextThumbStorage = nextImage;
          }
        }
      } else if (oldThumbBlobId === oldFileBlobId && nextPdf) {
        nextImage = nextPdf;
      }

      const res = await upsertCertificate({
        ...cert,
        pdfPath: nextPdf,
        image: nextImage,
        storagePath: nextStorage,
        thumbStoragePath: nextThumbStorage,
        localFileBlobId: '',
        localThumbBlobId: ''
      });

      if (res.savedToFirestore) {
        syncedRecords += 1;
        if (oldFileBlobId) await deleteLocalBlob(oldFileBlobId).catch(() => {});
        if (oldThumbBlobId && oldThumbBlobId !== oldFileBlobId) {
          await deleteLocalBlob(oldThumbBlobId).catch(() => {});
        }
      }
    } catch (err) {
      errors.push(`${cert.title}: ${err?.message || 'Migration failed'}`);
    }
  }

  onProgress(100);
  return {
    totalCandidates: candidates.length,
    migratedFiles,
    syncedRecords,
    errors
  };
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

  if (canUseFirestoreCloudStorage()) {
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
    next = [
      ...raw.filter((c) => c.id !== cert.id),
      { id: cert.id, deleted: true, updatedAt: new Date().toISOString() }
    ];
  } else {
    next = raw.filter((c) => c.id !== cert.id);
  }
  writeLocalCertificates(next);
  broadcastCertificates();

  if (canUseFirestoreCloudStorage()) {
    try {
      if (isDefaultSeeded) {
        await setDoc(
          doc(db, COLLECTION_NAME, cert.id),
          { id: cert.id, status: 'draft', deleted: true },
          { merge: true }
        );
      } else {
        await deleteDoc(doc(db, COLLECTION_NAME, cert.id));
      }
      await syncHiddenDefaultMeta(next);
    } catch {
      // Ignore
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

  if (canUseFirestoreCloudStorage()) {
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

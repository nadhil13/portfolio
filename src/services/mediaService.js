import {
  putLocalBlob,
  getLocalBlob,
  deleteLocalBlob,
  listLocalBlobs,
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

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGE_BYTES = MAX_SPARK_FILE_BYTES;

export async function uploadProjectCoverImage(repoKey, file, onProgress = () => {}) {
  if (!file || !ALLOWED_IMAGE_TYPES.includes(file.type)) {
    throw new Error('Project cover must be JPG, PNG, or WebP.');
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error('Project cover exceeds the 5 MB limit.');
  }

  onProgress(20);
  const compressedDataUrl = await compressImageToDataUrl(file, { maxWidth: 1280, quality: 0.82 });
  onProgress(55);

  const stamp = Date.now();
  const safeKey = String(repoKey || 'project').replace(/[^a-zA-Z0-9_-]/g, '_');
  let imageUrl = '';
  let storagePath = '';
  let localBlobId = '';
  let storedInCloud = false;

  if (canUseFirestoreCloudStorage()) {
    try {
      const fileId = `cover-${safeKey}-${stamp}`;
      imageUrl = await uploadDataUrlToFirestore({
        fileId,
        dataUrl: compressedDataUrl,
        fileName: `${safeKey}.webp`,
        mimeType: 'image/webp',
        size: compressedDataUrl.length,
        category: 'project-cover',
        onProgress: (pct) => onProgress(55 + Math.round(pct * 0.45))
      });
      storagePath = imageUrl;
      storedInCloud = true;
    } catch {
      storedInCloud = false;
    }
  }

  if (!storedInCloud) {
    localBlobId = `project-cover-${safeKey}-${stamp}`;
    await putLocalBlob(localBlobId, compressedDataUrl, {
      fileName: file.name,
      size: file.size,
      mimeType: file.type,
      category: 'project-cover',
      usedBy: repoKey
    });
    imageUrl = `local-blob:${localBlobId}`;
    onProgress(100);
  }

  await logActivity({
    type: 'project_cover',
    action: 'Uploaded project cover',
    target: repoKey,
    detail: `${file.name} (${storedInCloud ? 'Firestore Spark Cloud' : 'Local Sync'})`
  });

  return {
    imageUrl,
    previewDataUrl: compressedDataUrl,
    storagePath,
    localBlobId,
    storedInCloud
  };
}

export async function resolveImageSource(src) {
  if (!src) return '';
  if (String(src).startsWith('firestore-file:')) {
    return resolveFirestoreFileUrl(src, { asBlobUrl: true });
  }
  if (!String(src).startsWith('local-blob:')) return src;
  const blobId = String(src).replace('local-blob:', '');
  try {
    const rec = await getLocalBlob(blobId);
    return rec?.dataUrl || '';
  } catch {
    return '';
  }
}

export async function removeMediaBlob(localBlobId, storagePath = '') {
  if (localBlobId) {
    try {
      await deleteLocalBlob(localBlobId);
    } catch {
      // ignore
    }
  }
  if (storagePath && String(storagePath).startsWith('firestore-file:')) {
    await deleteFirestoreFile(storagePath);
  }
}

// Build complete Media inventory combining certificates, project covers, CV, and IndexedDB uploads
export async function buildMediaInventory({ projects = [], certificates = [], settings = {} }) {
  const items = [];
  const seen = new Set();

  if (settings?.resolvedCvUrl || settings?.cvUrl) {
    const id = 'media-site-cv';
    seen.add(id);
    items.push({
      id,
      name: settings.cvFileName || 'CV_Muhammad_Nadhil_Arsy_Al-Wafi.pdf',
      category: 'CV Document',
      mimeType: 'application/pdf',
      size: 0,
      usedIn: 'Public Hero, About & Footer Download CV',
      url: settings.resolvedCvUrl || settings.cvUrl,
      localBlobId: settings.cvLocalBlobId || '',
      updatedAt: settings.cvUpdatedAt || settings.updatedAt || '',
      canDelete: false
    });
  }

  projects.forEach((p) => {
    if (p.image) {
      const key = `proj-${p.repoKey}`;
      if (!seen.has(key)) {
        seen.add(key);
        items.push({
          id: key,
          name: `${p.title} Cover`,
          category: 'Project Cover',
          mimeType: 'image/*',
          size: 0,
          usedIn: `Projects · ${p.title}`,
          url: p.image,
          repoKey: p.repoKey,
          localBlobId: p.coverLocalBlobId || '',
          storagePath: p.coverStoragePath || '',
          updatedAt: p.updatedAt || p.pushedAt || '',
          canDelete: true
        });
      }
    }
  });

  certificates.forEach((c) => {
    if (c.image || c.pdfPath) {
      const key = `cert-${c.id}`;
      if (!seen.has(key)) {
        seen.add(key);
        items.push({
          id: key,
          name: c.title,
          category: 'Certificate',
          mimeType: c.fileMimeType || (c.pdfPath?.endsWith('.pdf') ? 'application/pdf' : 'image/*'),
          size: c.fileSize || 0,
          usedIn: `Certificates · ${c.issuer} (${c.status})`,
          url: c.image || c.pdfPath,
          pdfUrl: c.pdfPath || '',
          certId: c.id,
          localBlobId: c.localFileBlobId || '',
          storagePath: c.storagePath || '',
          updatedAt: c.updatedAt || c.date || '',
          canDelete: true
        });
      }
    }
  });

  try {
    const localBlobs = await listLocalBlobs();
    localBlobs.forEach((b) => {
      const alreadyListed = items.some((it) => it.localBlobId === b.id);
      if (!alreadyListed && b.category !== 'certificate-thumb') {
        items.push({
          id: `blob-${b.id}`,
          name: b.fileName || b.id,
          category: b.category || 'Uploaded Asset',
          mimeType: b.mimeType || 'application/octet-stream',
          size: b.size || 0,
          usedIn: b.usedBy ? `Project · ${b.usedBy}` : 'Unreferenced Upload',
          url: b.dataUrl,
          localBlobId: b.id,
          updatedAt: b.updatedAt || '',
          canDelete: true
        });
      }
    });
  } catch {
    // Ignore IDB errors
  }

  return items;
}

import {
  putLocalBlob,
  getLocalBlob,
  deleteLocalBlob,
  listLocalBlobs,
  fileToDataUrl,
  computeFileSha256,
  compressImageToDataUrl
} from './localMediaStore';
import {
  canUseFirestoreCloudStorage,
  uploadDataUrlToFirestore,
  resolveFirestoreFileUrl,
  deleteFirestoreFile,
  listFirestoreFiles,
  mapCategoryToFolder,
  MAX_SPARK_FILE_BYTES
} from './firestoreFileStore';
import { logActivity } from './activityService';

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const ALLOWED_GENERAL_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGE_BYTES = MAX_SPARK_FILE_BYTES;

export async function uploadProjectCoverImage(repoKey, file, onProgress = () => {}) {
  if (!file || !ALLOWED_IMAGE_TYPES.includes(file.type)) {
    throw new Error('Project cover must be JPG, PNG, or WebP.');
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error('Project cover exceeds the 5 MB limit.');
  }

  onProgress(15);
  const fileHash = await computeFileSha256(file);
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
        fileName: file.name || `${safeKey}.webp`,
        mimeType: 'image/webp',
        size: compressedDataUrl.length,
        category: 'project-cover',
        folder: 'project-covers',
        fileHash,
        status: 'published',
        linkedEntityType: 'project',
        linkedEntityId: repoKey,
        linkedTitle: repoKey,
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
      folder: 'project-covers',
      fileHash,
      usedBy: repoKey
    });
    imageUrl = `local-blob:${localBlobId}`;
    onProgress(100);
  }

  await logActivity({
    type: 'project_cover',
    action: 'Uploaded project cover',
    target: repoKey,
    detail: `${file.name} (${storedInCloud ? 'Firestore Spark Cloud' : 'Local Only'})`
  });

  return {
    imageUrl,
    previewDataUrl: compressedDataUrl,
    storagePath,
    localBlobId,
    fileHash,
    storedInCloud
  };
}

// Direct upload into any Folder Upload directory (Certificates, Project Covers, CV, Other)
export async function uploadAssetToFolder(
  file,
  { folder = 'other', linkedTitle = '', onProgress = () => {} } = {}
) {
  if (!file || !ALLOWED_GENERAL_TYPES.includes(file.type)) {
    throw new Error('Only PDF, JPG, PNG, and WebP files are allowed.');
  }
  if (file.size > MAX_SPARK_FILE_BYTES) {
    throw new Error('File exceeds the 5 MB free-tier Firestore Spark limit.');
  }

  onProgress(15);
  const fileHash = await computeFileSha256(file);
  const isPdf = file.type === 'application/pdf';
  const dataUrl = isPdf
    ? await fileToDataUrl(file)
    : await compressImageToDataUrl(file, { maxWidth: 1400, quality: 0.85 });
  onProgress(45);

  const stamp = Date.now();
  const safeSlug = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  let refUrl = '';
  let storagePath = '';
  let localBlobId = '';
  let storedInCloud = false;

  if (canUseFirestoreCloudStorage()) {
    try {
      const fileId = `${folder}-${stamp}-${Math.random().toString(36).slice(2, 6)}`;
      refUrl = await uploadDataUrlToFirestore({
        fileId,
        dataUrl,
        fileName: safeSlug,
        mimeType: isPdf ? 'application/pdf' : 'image/webp',
        size: file.size,
        category: folder,
        folder,
        fileHash,
        status: 'draft',
        linkedTitle: linkedTitle || file.name,
        onProgress: (pct) => onProgress(45 + Math.round(pct * 0.55))
      });
      storagePath = refUrl;
      storedInCloud = true;
    } catch {
      storedInCloud = false;
    }
  }

  if (!storedInCloud) {
    localBlobId = `${folder}-${stamp}-${Math.random().toString(36).slice(2, 6)}`;
    await putLocalBlob(localBlobId, dataUrl, {
      fileName: file.name,
      size: file.size,
      mimeType: file.type,
      category: folder,
      folder,
      fileHash
    });
    refUrl = `local-blob:${localBlobId}`;
    onProgress(100);
  }

  await logActivity({
    type: 'media',
    action: `Uploaded to ${folder}`,
    target: file.name,
    detail: storedInCloud ? 'Firestore Spark Cloud' : 'Local Only'
  });

  return {
    refUrl,
    storagePath,
    localBlobId,
    fileHash,
    fileName: file.name,
    size: file.size,
    mimeType: file.type,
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

function classifyOrigin(urlOrRef = '', localBlobId = '', storagePath = '') {
  const s = `${urlOrRef} ${storagePath}`;
  if (s.includes('firestore-file:')) return 'cloud';
  if (localBlobId || s.includes('local-blob:')) return 'local';
  return 'static';
}

// Structured Folder Upload Media Inventory separating Published, Draft, and Verified Orphan/Unreferenced files
export async function buildMediaInventory({
  projects = [],
  certificates = [],
  settings = {},
  cloudFiles = null
}) {
  const items = [];
  const referencedCloudRefs = new Set();
  const referencedLocalBlobIds = new Set();
  const seenKeys = new Set();

  // 1. CV Folder
  if (settings?.resolvedCvUrl || settings?.cvUrl) {
    const rawCv = settings.cvUrl || '';
    const origin = classifyOrigin(rawCv, settings.cvLocalBlobId, rawCv);
    if (String(rawCv).startsWith('firestore-file:')) referencedCloudRefs.add(rawCv);
    if (settings.cvLocalBlobId) referencedLocalBlobIds.add(settings.cvLocalBlobId);

    items.push({
      id: 'media-site-cv',
      name: settings.cvFileName || 'CV_Muhammad_Nadhil_Arsy_Al-Wafi.pdf',
      fileName: settings.cvFileName || 'CV_Muhammad_Nadhil_Arsy_Al-Wafi.pdf',
      folder: 'cv',
      category: 'CV Document',
      mimeType: 'application/pdf',
      size: Number(settings.cvSize || 0),
      fileHash: settings.cvFileHash || '',
      referenceState: 'published',
      storageOrigin: origin,
      usedIn: 'Public Hero, About & Footer Download CV',
      url: settings.resolvedCvUrl || settings.cvUrl,
      rawRef: rawCv,
      localBlobId: settings.cvLocalBlobId || '',
      storagePath: String(rawCv).startsWith('firestore-file:') ? rawCv : '',
      updatedAt: settings.cvUpdatedAt || settings.updatedAt || '',
      canDelete: false
    });
  }

  // 2. Project Covers Folder
  projects.forEach((p) => {
    if (!p.image) return;
    const key = `proj-${p.repoKey}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);

    if (p.coverStoragePath) referencedCloudRefs.add(p.coverStoragePath);
    if (String(p.image).startsWith('firestore-file:')) referencedCloudRefs.add(p.image);
    if (p.coverLocalBlobId) referencedLocalBlobIds.add(p.coverLocalBlobId);
    if (String(p.image).startsWith('local-blob:')) {
      referencedLocalBlobIds.add(String(p.image).replace('local-blob:', ''));
    }

    const origin = classifyOrigin(p.image, p.coverLocalBlobId, p.coverStoragePath);
    items.push({
      id: key,
      name: `${p.title} Cover`,
      fileName: String(p.image).split('/').pop() || `${p.repoKey}.png`,
      folder: 'project-covers',
      category: 'Project Cover',
      mimeType: 'image/*',
      size: 0,
      fileHash: p.coverFileHash || '',
      referenceState: p.visible ? 'published' : 'draft',
      storageOrigin: origin,
      usedIn: `Projects · ${p.title} (${p.visible ? 'Visible' : 'Hidden'})`,
      url: p.resolvedImage || p.image,
      rawRef: p.image,
      repoKey: p.repoKey,
      localBlobId: p.coverLocalBlobId || '',
      storagePath: p.coverStoragePath || (String(p.image).startsWith('firestore-file:') ? p.image : ''),
      updatedAt: p.updatedAt || p.pushedAt || '',
      canDelete: true
    });
  });

  // 3. Certificates Folder
  certificates.forEach((c) => {
    if (!c.image && !c.pdfPath) return;
    const key = `cert-${c.id}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);

    if (c.storagePath) referencedCloudRefs.add(c.storagePath);
    if (c.thumbStoragePath) referencedCloudRefs.add(c.thumbStoragePath);
    if (String(c.rawPdfRef || '').startsWith('firestore-file:')) referencedCloudRefs.add(c.rawPdfRef);
    if (String(c.rawImageRef || '').startsWith('firestore-file:')) referencedCloudRefs.add(c.rawImageRef);
    if (c.localFileBlobId) referencedLocalBlobIds.add(c.localFileBlobId);
    if (c.localThumbBlobId) referencedLocalBlobIds.add(c.localThumbBlobId);

    const origin = classifyOrigin(c.rawPdfRef || c.pdfPath, c.localFileBlobId, c.storagePath);
    const refState = c.status === 'draft' ? 'draft' : 'published';
    items.push({
      id: key,
      name: c.title,
      fileName: c.fileName || String(c.rawPdfRef || c.pdfPath || c.image).split('/').pop() || c.title,
      folder: 'certificates',
      category: 'Certificate',
      mimeType: c.fileMimeType || (String(c.pdfPath || '').endsWith('.pdf') ? 'application/pdf' : 'image/*'),
      size: Number(c.fileSize || 0),
      fileHash: c.fileHash || '',
      referenceState: refState,
      storageOrigin: origin,
      usedIn: `Certificates · ${c.issuer} (${refState === 'published' ? 'Published' : 'Draft'})`,
      url: c.image || c.pdfPath,
      pdfUrl: c.pdfPath || '',
      rawRef: c.rawPdfRef || c.pdfPath || c.image,
      certId: c.id,
      localBlobId: c.localFileBlobId || '',
      storagePath: c.storagePath || '',
      updatedAt: c.updatedAt || c.date || '',
      canDelete: true
    });
  });

  // 4. Inspect Cloud Firestore portfolio_files for any unreferenced/orphan files (or Other folder files)
  const resolvedCloudFiles = Array.isArray(cloudFiles) ? cloudFiles : await listFirestoreFiles();
  resolvedCloudFiles.forEach((cf) => {
    if (cf.category === 'certificate-thumb') return;
    if (referencedCloudRefs.has(cf.ref)) {
      // Enrich matching item with cloud metadata (hash/size/date) if missing
      const match = items.find((it) => it.storagePath === cf.ref || it.rawRef === cf.ref);
      if (match) {
        if (!match.size && cf.size) match.size = cf.size;
        if (!match.fileHash && cf.fileHash) match.fileHash = cf.fileHash;
        if (!match.fileName && cf.fileName) match.fileName = cf.fileName;
      }
      return;
    }

    items.push({
      id: `cloud-${cf.id}`,
      name: cf.fileName || cf.id,
      fileName: cf.fileName || cf.id,
      folder: cf.folder || mapCategoryToFolder(cf.category),
      category: 'Cloud Asset',
      mimeType: cf.mimeType || 'application/octet-stream',
      size: Number(cf.size || 0),
      fileHash: cf.fileHash || '',
      referenceState: 'orphan',
      storageOrigin: 'cloud',
      usedIn: 'Unreferenced (Not linked to Published or Draft)',
      url: '',
      rawRef: cf.ref,
      storagePath: cf.ref,
      localBlobId: '',
      updatedAt: cf.updatedAt || cf.createdAt || '',
      canDelete: true
    });
  });

  // 5. Inspect IndexedDB local uploads: strictly ignore fs-cache-* download caches and certificate-thumb
  try {
    const localBlobs = await listLocalBlobs();
    localBlobs.forEach((b) => {
      if (!b?.id) return;
      if (b.id.startsWith('fs-cache-') || b.category === 'fs-cache' || b.category === 'certificate-thumb') {
        return;
      }
      if (referencedLocalBlobIds.has(b.id)) {
        const match = items.find((it) => it.localBlobId === b.id);
        if (match) {
          if (!match.size && b.size) match.size = b.size;
          if (!match.fileHash && b.fileHash) match.fileHash = b.fileHash;
        }
        return;
      }

      items.push({
        id: `local-orphan-${b.id}`,
        name: b.fileName || b.id,
        fileName: b.fileName || b.id,
        folder: b.folder || mapCategoryToFolder(b.category),
        category: 'Local Orphan',
        mimeType: b.mimeType || 'application/octet-stream',
        size: Number(b.size || 0),
        fileHash: b.fileHash || '',
        referenceState: 'orphan',
        storageOrigin: 'local',
        usedIn: 'Unreferenced Local Blob (Not linked to Published or Draft)',
        url: b.dataUrl || '',
        rawRef: `local-blob:${b.id}`,
        localBlobId: b.id,
        storagePath: '',
        updatedAt: b.updatedAt || '',
        canDelete: true
      });
    });
  } catch {
    // Ignore IDB errors
  }

  return items;
}

// Snapshot & safely remove verified orphan assets (with Undo support before permanent purge)
export async function snapshotOrphanBlobs(orphanItems = []) {
  const snapshots = [];
  for (const item of orphanItems) {
    if (item.referenceState !== 'orphan') continue;
    let localData = null;
    if (item.localBlobId) {
      localData = await getLocalBlob(item.localBlobId).catch(() => null);
    }
    snapshots.push({ item, localData });
  }
  return snapshots;
}

export async function purgeOrphanSnapshots(snapshots = []) {
  let removedLocal = 0;
  let removedCloud = 0;
  for (const snap of snapshots) {
    if (snap.item.localBlobId) {
      await deleteLocalBlob(snap.item.localBlobId).catch(() => {});
      removedLocal += 1;
    }
    if (snap.item.storagePath && String(snap.item.storagePath).startsWith('firestore-file:')) {
      const ok = await deleteFirestoreFile(snap.item.storagePath);
      if (ok) removedCloud += 1;
    }
  }
  await logActivity({
    type: 'media',
    action: 'Cleaned up unreferenced media',
    target: `${removedLocal + removedCloud} orphan asset(s)`,
    detail: `Local: ${removedLocal}, Cloud: ${removedCloud}`
  });
  return { removedLocal, removedCloud };
}

export async function restoreOrphanSnapshots(snapshots = []) {
  for (const snap of snapshots) {
    if (snap.localData?.id && snap.localData?.dataUrl) {
      const { id, dataUrl, ...meta } = snap.localData;
      await putLocalBlob(id, dataUrl, meta).catch(() => {});
    }
  }
}

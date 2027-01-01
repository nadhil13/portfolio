import JSZip from 'jszip';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { getLocalBlob, computeFileSha256 } from './localMediaStore';
import {
  canUseFirestoreCloudStorage,
  getFirestoreFileRawDataUrl
} from './firestoreFileStore';
import {
  prepareAndUploadCertificateAsset,
  upsertCertificate
} from './certificatesService';
import { uploadProjectCoverImage } from './mediaService';
import { saveProjectsCuration } from './githubProjectsService';
import { uploadNewCv } from './settingsService';
import { logActivity } from './activityService';

const BACKUP_META_KEY = 'portfolio_backup_meta_v1';

function readLocalBackupMeta() {
  try {
    const raw = localStorage.getItem(BACKUP_META_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeLocalBackupMeta(meta) {
  try {
    localStorage.setItem(BACKUP_META_KEY, JSON.stringify(meta));
  } catch {
    // ignore
  }
}

export async function getBackupMetadata() {
  const local = readLocalBackupMeta();
  if (db) {
    try {
      const snap = await getDoc(doc(db, 'portfolio_config', 'backup_meta'));
      if (snap.exists()) {
        const remote = snap.data();
        writeLocalBackupMeta(remote);
        return remote;
      }
    } catch {
      // fallback to local
    }
  }
  return local || { lastBackupAt: null, lastBackupFileCount: 0, lastBackupName: '' };
}

async function saveBackupMetadata(meta) {
  writeLocalBackupMeta(meta);
  if (canUseFirestoreCloudStorage()) {
    try {
      await setDoc(doc(db, 'portfolio_config', 'backup_meta'), meta, { merge: true });
    } catch {
      // local meta still stored
    }
  }
}

function dataUrlToUint8Array(dataUrl) {
  const [header, b64] = String(dataUrl || '').split(',');
  if (!b64) return null;
  const mime = header.match(/:(.*?);/)?.[1] || 'application/octet-stream';
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return { bytes, mime };
}

function extFromMime(mime = '', fallbackName = '') {
  const extMatch = String(fallbackName).match(/\.([a-z0-9]{2,5})$/i);
  if (extMatch) return `.${extMatch[1].toLowerCase()}`;
  if (mime.includes('pdf')) return '.pdf';
  if (mime.includes('webp')) return '.webp';
  if (mime.includes('png')) return '.png';
  if (mime.includes('jpeg') || mime.includes('jpg')) return '.jpg';
  return '.bin';
}

function safeName(raw = 'file') {
  return String(raw)
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80) || 'asset';
}

async function resolveAssetBytes(refOrUrl, localBlobId = '') {
  if (!refOrUrl && !localBlobId) return null;
  try {
    if (String(refOrUrl).startsWith('firestore-file:')) {
      const dataUrl = await getFirestoreFileRawDataUrl(refOrUrl);
      return dataUrlToUint8Array(dataUrl);
    }
    if (localBlobId || String(refOrUrl).startsWith('local-blob:')) {
      const id = localBlobId || String(refOrUrl).replace('local-blob:', '');
      const rec = await getLocalBlob(id);
      if (rec?.dataUrl) return dataUrlToUint8Array(rec.dataUrl);
    }
    if (String(refOrUrl).startsWith('data:')) {
      return dataUrlToUint8Array(refOrUrl);
    }
    if (String(refOrUrl).startsWith('/') || String(refOrUrl).startsWith('blob:')) {
      const res = await fetch(refOrUrl);
      if (!res.ok) return null;
      const blob = await res.blob();
      const buf = await blob.arrayBuffer();
      return { bytes: new Uint8Array(buf), mime: blob.type || 'application/octet-stream' };
    }
  } catch {
    return null;
  }
  return null;
}

// Export full structured Portfolio Backup ZIP (certificates/, project-covers/, cv/, manifest.json)
export async function exportPortfolioBackupZip({
  projects = [],
  certificates = [],
  curation = null,
  settings = {},
  onProgress = () => {}
}) {
  const zip = new JSZip();
  const certFolder = zip.folder('certificates');
  const coverFolder = zip.folder('project-covers');
  const cvFolder = zip.folder('cv');

  const manifestFiles = [];
  const manifestCertificates = [];
  const manifestProjectCovers = [];
  let bundledFilesCount = 0;

  onProgress(10);

  // 1. Bundle Certificate files + complete metadata
  for (let i = 0; i < certificates.length; i += 1) {
    const cert = certificates[i];
    const targetRef = cert.rawPdfRef || cert.pdfPath || cert.rawImageRef || cert.image || '';
    let zipPath = '';

    if (targetRef || cert.localFileBlobId) {
      const resolved = await resolveAssetBytes(targetRef, cert.localFileBlobId);
      if (resolved?.bytes?.length) {
        const ext = extFromMime(resolved.mime, cert.fileName || targetRef);
        const fileBase = safeName(cert.id + '_' + (cert.fileName || cert.title).replace(/\.[^.]+$/, ''));
        const zipFileName = `${fileBase}${ext}`;
        zipPath = `certificates/${zipFileName}`;
        certFolder.file(zipFileName, resolved.bytes);
        bundledFilesCount += 1;
        manifestFiles.push({
          zipPath,
          folder: 'certificates',
          originalName: cert.fileName || zipFileName,
          mimeType: resolved.mime,
          size: resolved.bytes.length,
          fileHash: cert.fileHash || '',
          linkedEntityType: 'certificate',
          linkedEntityId: cert.id
        });
      }
    }

    manifestCertificates.push({
      id: cert.id,
      title: cert.title,
      issuer: cert.issuer,
      date: cert.date,
      validUntil: cert.validUntil || '',
      credentialId: cert.credentialId || '',
      verifyUrl: cert.verifyUrl || '',
      category: cert.category || 'Cloud & AI',
      tier: cert.tier || 'verified',
      description: cert.description || '',
      featured: Boolean(cert.featured),
      status: cert.status || 'published',
      order: typeof cert.order === 'number' ? cert.order : i,
      focalPoint: cert.focalPoint || '50% 50%',
      fileHash: cert.fileHash || '',
      fileName: cert.fileName || '',
      zipPath
    });
    onProgress(10 + Math.round(((i + 1) / Math.max(1, certificates.length)) * 45));
  }

  // 2. Bundle Project Covers
  for (let i = 0; i < projects.length; i += 1) {
    const p = projects[i];
    if (!p.image) continue;
    const resolved = await resolveAssetBytes(p.image, p.coverLocalBlobId);
    if (resolved?.bytes?.length) {
      const ext = extFromMime(resolved.mime, p.image);
      const zipFileName = `${safeName(p.repoKey)}${ext}`;
      const zipPath = `project-covers/${zipFileName}`;
      coverFolder.file(zipFileName, resolved.bytes);
      bundledFilesCount += 1;
      manifestProjectCovers.push({
        repoKey: p.repoKey,
        title: p.title,
        focalPoint: p.coverFocalPoint || '50% 50%',
        zipPath,
        mimeType: resolved.mime,
        size: resolved.bytes.length
      });
      manifestFiles.push({
        zipPath,
        folder: 'project-covers',
        originalName: zipFileName,
        mimeType: resolved.mime,
        size: resolved.bytes.length,
        linkedEntityType: 'project',
        linkedEntityId: p.repoKey
      });
    }
  }
  onProgress(72);

  // 3. Bundle CV PDF
  let cvZipPath = '';
  const cvRef = settings?.cvUrl || settings?.resolvedCvUrl || '/certificates/cv.pdf';
  const cvBytes = await resolveAssetBytes(cvRef, settings?.cvLocalBlobId);
  if (cvBytes?.bytes?.length) {
    const cvName = safeName(settings?.cvFileName || 'CV_Muhammad_Nadhil_Arsy_Al-Wafi.pdf');
    const finalCvName = cvName.endsWith('.pdf') ? cvName : `${cvName}.pdf`;
    cvZipPath = `cv/${finalCvName}`;
    cvFolder.file(finalCvName, cvBytes.bytes);
    bundledFilesCount += 1;
    manifestFiles.push({
      zipPath: cvZipPath,
      folder: 'cv',
      originalName: finalCvName,
      mimeType: 'application/pdf',
      size: cvBytes.bytes.length,
      linkedEntityType: 'settings',
      linkedEntityId: 'cv'
    });
  }

  // 4. Write structured manifest.json
  const exportedAt = new Date().toISOString();
  const manifest = {
    schemaVersion: '1.0',
    exportedAt,
    owner: 'nadhilarsy@gmail.com',
    storageArchitecture: 'Firebase Firestore Spark Free Tier (portfolio_files + 520KB chunks, max 5MB/file)',
    summary: {
      totalFilesBundled: bundledFilesCount,
      certificatesCount: manifestCertificates.length,
      projectCoversCount: manifestProjectCovers.length,
      hasCv: Boolean(cvZipPath)
    },
    cv: {
      fileName: settings?.cvFileName || 'CV_Muhammad_Nadhil_Arsy_Al-Wafi.pdf',
      zipPath: cvZipPath
    },
    certificates: manifestCertificates,
    projectCovers: manifestProjectCovers,
    projectOverrides: curation?.overrides || {},
    files: manifestFiles
  };

  zip.file('manifest.json', JSON.stringify(manifest, null, 2));
  onProgress(86);

  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 }
  });

  const stamp = exportedAt.slice(0, 16).replace(/[:T]/g, '-');
  const archiveName = `portfolio-backup-${stamp}.zip`;

  // Trigger browser download
  if (typeof document !== 'undefined') {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = archiveName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  const meta = {
    lastBackupAt: exportedAt,
    lastBackupFileCount: bundledFilesCount,
    lastBackupName: archiveName
  };
  await saveBackupMetadata(meta);

  await logActivity({
    type: 'backup',
    action: 'Exported Backup ZIP',
    target: archiveName,
    detail: `${bundledFilesCount} file(s) + manifest.json`
  });

  onProgress(100);
  return {
    archiveName,
    blobSize: blob.size,
    bundledFilesCount,
    manifest,
    meta
  };
}

// Import Portfolio Backup ZIP with strict SHA-256 + Credential ID deduplication
export async function importPortfolioBackupZip(
  zipFile,
  {
    existingProjects = [],
    existingCertificates = [],
    existingCuration = null,
    existingSettings = null,
    onProgress = () => {}
  } = {}
) {
  if (!zipFile) throw new Error('Select a valid backup .zip archive.');
  onProgress(8);

  const zip = await JSZip.loadAsync(zipFile);
  const manifestEntry = zip.file('manifest.json');
  if (!manifestEntry) {
    throw new Error('Invalid backup archive: manifest.json is missing.');
  }

  const manifestText = await manifestEntry.async('text');
  const manifest = JSON.parse(manifestText);
  if (!manifest || !Array.isArray(manifest.certificates)) {
    throw new Error('Invalid manifest.json format.');
  }

  let restoredCerts = 0;
  let linkedMissingFiles = 0;
  let skippedDuplicates = 0;
  let restoredCovers = 0;
  let restoredCv = false;
  const warnings = [];

  const certList = manifest.certificates || [];
  const byId = new Map(existingCertificates.map((c) => [c.id, c]));
  const byCredId = new Map();
  const byHash = new Map();
  existingCertificates.forEach((c) => {
    if (c.credentialId) byCredId.set(String(c.credentialId).trim().toLowerCase(), c);
    if (c.fileHash) byHash.set(c.fileHash, c);
  });

  // 1. Restore Certificates without creating duplicates
  for (let i = 0; i < certList.length; i += 1) {
    const item = certList[i];
    const cleanCred = String(item.credentialId || '').trim().toLowerCase();
    let existing =
      byId.get(item.id) ||
      (cleanCred ? byCredId.get(cleanCred) : null) ||
      (item.fileHash ? byHash.get(item.fileHash) : null) ||
      null;

    const zipEntry = item.zipPath ? zip.file(item.zipPath) : null;

    if (existing && !existing.missingFile) {
      skippedDuplicates += 1;
      continue;
    }

    if (zipEntry) {
      try {
        const blob = await zipEntry.async('blob');
        const mime =
          item.zipPath.endsWith('.pdf')
            ? 'application/pdf'
            : item.zipPath.endsWith('.webp')
              ? 'image/webp'
              : item.zipPath.endsWith('.png')
                ? 'image/png'
                : 'image/jpeg';
        const fileName = item.fileName || item.zipPath.split('/').pop();
        const restoredFile = new File([blob], fileName, { type: mime });
        const computedHash = await computeFileSha256(restoredFile);

        if (!existing && byHash.has(computedHash)) {
          skippedDuplicates += 1;
          continue;
        }

        const up = await prepareAndUploadCertificateAsset(restoredFile, {
          linkedEntityId: existing?.id || item.id,
          linkedTitle: existing?.title || item.title,
          status: existing?.status || item.status || 'published'
        });

        await upsertCertificate({
          ...(existing || item),
          id: existing?.id || item.id,
          fileName: up.fileName,
          pdfPath: up.pdfPath,
          image: up.image,
          storagePath: up.storagePath,
          thumbStoragePath: up.thumbStoragePath,
          localFileBlobId: up.localFileBlobId,
          localThumbBlobId: up.localThumbBlobId,
          fileHash: up.fileHash,
          fileSize: up.fileSize,
          fileMimeType: up.fileMimeType
        });

        byHash.set(up.fileHash, { id: existing?.id || item.id });
        if (existing) linkedMissingFiles += 1;
        else restoredCerts += 1;
      } catch (err) {
        warnings.push(`${item.title}: ${err?.message || 'Restore failed'}`);
      }
    } else if (!existing) {
      await upsertCertificate(item);
      restoredCerts += 1;
    } else {
      skippedDuplicates += 1;
    }

    onProgress(15 + Math.round(((i + 1) / Math.max(1, certList.length)) * 55));
  }

  // 2. Restore missing Project Covers (non-destructive)
  const covers = Array.isArray(manifest.projectCovers) ? manifest.projectCovers : [];
  if (covers.length > 0 && existingCuration) {
    const nextOverrides = { ...(existingCuration.overrides || {}) };
    let changedOverrides = false;
    const manualByKey = new Map(
      (Array.isArray(existingCuration.manualProjects) ? existingCuration.manualProjects : []).map((m) => [
        m.repoKey,
        m
      ])
    );
    const projectByKey = new Map(
      (Array.isArray(existingProjects) ? existingProjects : []).map((p) => [p.repoKey, p])
    );
    for (const cov of covers) {
      const currentImg =
        nextOverrides[cov.repoKey]?.image ||
        manualByKey.get(cov.repoKey)?.image ||
        projectByKey.get(cov.repoKey)?.rawImage ||
        projectByKey.get(cov.repoKey)?.image ||
        '';
      if (currentImg && !String(currentImg).startsWith('local-blob:')) continue;
      const entry = cov.zipPath ? zip.file(cov.zipPath) : null;
      if (!entry) continue;
      try {
        const blob = await entry.async('blob');
        const mime = cov.mimeType || 'image/webp';
        const file = new File([blob], cov.zipPath.split('/').pop(), { type: mime });
        const up = await uploadProjectCoverImage(cov.repoKey, file);
        nextOverrides[cov.repoKey] = {
          ...(nextOverrides[cov.repoKey] || {}),
          image: up.imageUrl,
          coverFocalPoint: cov.focalPoint || '50% 50%',
          coverLocalBlobId: up.localBlobId,
          coverStoragePath: up.storagePath
        };
        changedOverrides = true;
        restoredCovers += 1;
      } catch (err) {
        warnings.push(`Cover ${cov.repoKey}: ${err?.message || 'Restore failed'}`);
      }
    }
    if (changedOverrides) {
      await saveProjectsCuration({ ...existingCuration, overrides: nextOverrides });
    }
  }
  onProgress(85);

  // 3. Restore CV only if missing/different from current active CV
  if (manifest.cv?.zipPath && zip.file(manifest.cv.zipPath)) {
    const sameCvAlreadyActive =
      existingSettings?.cvFileName &&
      manifest.cv?.fileName &&
      existingSettings.cvFileName === manifest.cv.fileName &&
      !String(existingSettings.cvUrl || '').startsWith('local-blob:');
    if (!sameCvAlreadyActive) {
      try {
        const cvBlob = await zip.file(manifest.cv.zipPath).async('blob');
        const cvFile = new File([cvBlob], manifest.cv.fileName || 'CV.pdf', {
          type: 'application/pdf'
        });
        await uploadNewCv(cvFile);
        restoredCv = true;
      } catch (err) {
        warnings.push(`CV restore: ${err?.message || 'Skipped'}`);
      }
    }
  }

  await logActivity({
    type: 'backup',
    action: 'Imported Backup ZIP',
    target: zipFile.name,
    detail: `Restored ${restoredCerts} new, linked ${linkedMissingFiles} missing, skipped ${skippedDuplicates} duplicates`
  });

  onProgress(100);
  return {
    restoredCerts,
    linkedMissingFiles,
    skippedDuplicates,
    restoredCovers,
    restoredCv,
    persistedToCloud: canUseFirestoreCloudStorage(),
    warnings
  };
}

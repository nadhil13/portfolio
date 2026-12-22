import React, { useEffect, useState, useMemo } from 'react';
import {
  FaArchive,
  FaBroom,
  FaCheckCircle,
  FaCloud,
  FaCloudUploadAlt,
  FaDownload,
  FaExclamationTriangle,
  FaExternalLinkAlt,
  FaFilePdf,
  FaFolder,
  FaFolderOpen,
  FaImage,
  FaSearch,
  FaTrash,
  FaUpload
} from 'react-icons/fa';
import {
  buildMediaInventory,
  removeMediaBlob,
  uploadProjectCoverImage,
  uploadAssetToFolder,
  snapshotOrphanBlobs,
  purgeOrphanSnapshots,
  restoreOrphanSnapshots
} from '../../services/mediaService';
import { uploadNewCv } from '../../services/settingsService';
import { saveProjectsCuration } from '../../services/githubProjectsService';
import {
  upsertCertificate,
  prepareAndUploadCertificateAsset
} from '../../services/certificatesService';
import {
  exportPortfolioBackupZip,
  importPortfolioBackupZip,
  getBackupMetadata
} from '../../services/backupService';
import { MEDIA_FOLDERS, SPARK_FREE_LIMITS } from '../../services/firestoreFileStore';

function formatShortDate(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  try {
    return `${d
      .toLocaleString('en-GB', {
        timeZone: 'Asia/Jakarta',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
      })
      .replace(',', '')} WIB`;
  } catch {
    return String(iso);
  }
}

const AdminMediaPanel = ({
  projects,
  certificates,
  curation,
  settings,
  cloudFiles = [],
  isCloudVerified = false,
  onNotify,
  onRequestConfirm
}) => {
  const [items, setItems] = useState([]);
  const [activeFolder, setActiveFolder] = useState('certificates'); // all | certificates | project-covers | cv | other
  const [refFilter, setRefFilter] = useState('all'); // all | published | draft | orphan
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState('');

  // Direct Folder Upload state
  const [uploadTargetFolder, setUploadTargetFolder] = useState('certificates');
  const [linkMissingCertId, setLinkMissingCertId] = useState('');
  const [uploadingFolder, setUploadingFolder] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);

  // Backup & Restore ZIP state
  const [backupMeta, setBackupMeta] = useState({
    lastBackupAt: null,
    lastBackupFileCount: 0,
    lastBackupName: ''
  });
  const [backupBusy, setBackupBusy] = useState(''); // '' | 'export' | 'import'
  const [backupPct, setBackupPct] = useState(0);

  const reloadInventory = async () => {
    const list = await buildMediaInventory({
      projects,
      certificates,
      settings,
      cloudFiles
    });
    setItems(list);
  };

  useEffect(() => {
    let active = true;
    buildMediaInventory({ projects, certificates, settings, cloudFiles }).then((list) => {
      if (active) setItems(list);
    });
    return () => {
      active = false;
    };
  }, [projects, certificates, settings, cloudFiles]);

  useEffect(() => {
    let active = true;
    getBackupMetadata().then((bMeta) => {
      if (active) setBackupMeta(bMeta);
    });
    return () => {
      active = false;
    };
  }, []);

  const missingFileCerts = useMemo(
    () => certificates.filter((c) => c.missingFile),
    [certificates]
  );

  const folderCounts = useMemo(() => {
    const counts = { all: items.length, certificates: 0, 'project-covers': 0, cv: 0, other: 0 };
    items.forEach((it) => {
      if (counts[it.folder] !== undefined) counts[it.folder] += 1;
      else counts.other += 1;
    });
    return counts;
  }, [items]);

  const refCounts = useMemo(() => {
    const counts = { all: 0, published: 0, draft: 0, orphan: 0 };
    items.forEach((it) => {
      if (activeFolder !== 'all' && it.folder !== activeFolder) return;
      counts.all += 1;
      if (it.referenceState === 'published') counts.published += 1;
      else if (it.referenceState === 'draft') counts.draft += 1;
      else counts.orphan += 1;
    });
    return counts;
  }, [items, activeFolder]);

  const allOrphans = useMemo(
    () => items.filter((it) => it.referenceState === 'orphan'),
    [items]
  );

  const filtered = useMemo(() => {
    const tokens = search
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    return items.filter((item) => {
      if (activeFolder !== 'all' && item.folder !== activeFolder) return false;
      if (refFilter !== 'all' && item.referenceState !== refFilter) return false;
      if (tokens.length === 0) return true;
      const originLabel =
        item.storageOrigin === 'cloud'
          ? 'cloud firestore spark'
          : item.storageOrigin === 'local'
            ? 'local only browser'
            : 'static asset public';
      const folderLabel =
        MEDIA_FOLDERS.find((f) => f.id === item.folder)?.label || item.folder || '';
      const haystack = [
        item.name,
        item.fileName,
        item.usedIn,
        item.fileHash,
        item.folder,
        folderLabel,
        item.referenceState,
        item.storageOrigin,
        originLabel
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return tokens.every((tok) => haystack.includes(tok));
    });
  }, [items, activeFolder, refFilter, search]);

  const handleDirectFolderUpload = async (file) => {
    if (!file) return;
    setUploadingFolder(true);
    setUploadPct(10);
    try {
      if (uploadTargetFolder === 'cv') {
        const res = await uploadNewCv(file, setUploadPct);
        onNotify?.({
          type: res.storedInCloud ? 'success' : 'info',
          text: res.storedInCloud
            ? `Uploaded ${file.name} to Folder CV (Firestore Cloud · live public Download CV).`
            : `Saved ${file.name} to CV locally only. Verify admin email to sync to Cloud.`
        });
      } else if (uploadTargetFolder === 'certificates') {
        const targetCert = linkMissingCertId
          ? certificates.find((c) => c.id === linkMissingCertId)
          : null;
        const up = await prepareAndUploadCertificateAsset(file, {
          onProgress: setUploadPct,
          linkedEntityId: targetCert?.id || '',
          linkedTitle: targetCert?.title || file.name,
          status: targetCert?.status || 'published'
        });

        if (targetCert) {
          const res = await upsertCertificate({
            ...targetCert,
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
          setLinkMissingCertId('');
          onNotify?.({
            type: res.storedInCloud ? 'success' : 'info',
            text: res.storedInCloud
              ? `Linked ${file.name} to "${targetCert.title}" in Cloud (zero duplicates).`
              : `Linked ${file.name} to "${targetCert.title}" locally. Verify email to sync to Cloud.`
          });
        } else {
          const guessedTitle = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
          const res = await upsertCertificate({
            title: guessedTitle || 'Uploaded Certificate',
            issuer: 'Uploaded via Folder Library',
            date: new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
            category: 'Cloud & AI',
            status: 'published',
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
          onNotify?.({
            type: res.storedInCloud ? 'success' : 'info',
            text: res.storedInCloud
              ? `Published "${res.certificate.title}" to Folder Certificates (Cloud realtime).`
              : `Saved "${res.certificate.title}" locally. Verify email to sync to Cloud.`
          });
        }
      } else {
        const up = await uploadAssetToFolder(file, {
          folder: uploadTargetFolder,
          onProgress: setUploadPct
        });
        onNotify?.({
          type: up.storedInCloud ? 'success' : 'info',
          text: up.storedInCloud
            ? `Uploaded ${file.name} to Folder ${uploadTargetFolder} (Firestore Cloud).`
            : `Uploaded ${file.name} locally to ${uploadTargetFolder}.`
        });
      }
      setActiveFolder(uploadTargetFolder);
      await reloadInventory();
    } catch (err) {
      onNotify?.({ type: 'error', text: err?.message || 'Folder upload failed.' });
    } finally {
      setUploadingFolder(false);
    }
  };

  const handleCleanupOrphans = () => {
    if (allOrphans.length === 0) return;
    onRequestConfirm?.({
      title: 'Clean Up Unreferenced Media Assets',
      message: `Remove ${allOrphans.length} verified unreferenced/orphan file(s) not linked to any Published or Draft entry? You can restore them within 8 seconds via Undo.`,
      confirmLabel: `Remove ${allOrphans.length} Orphan(s)`,
      tone: 'warning',
      onConfirm: async () => {
        const snapshots = await snapshotOrphanBlobs(allOrphans);
        const orphanIds = new Set(allOrphans.map((o) => o.id));
        setItems((prev) => prev.filter((it) => !orphanIds.has(it.id)));

        // Remove local blobs immediately; keep snapshots in memory for Undo, purge cloud/local permanently on expire
        for (const snap of snapshots) {
          if (snap.item.localBlobId) {
            await removeMediaBlob(snap.item.localBlobId, '');
          }
        }

        onNotify?.({
          type: 'info',
          text: `Cleaned up ${snapshots.length} unreferenced asset(s). Zero Published or Draft entries affected.`,
          undo: async () => {
            await restoreOrphanSnapshots(snapshots);
            await reloadInventory();
            onNotify?.({ type: 'success', text: `Restored ${snapshots.length} asset(s).` });
          },
          onUndoExpire: async () => {
            await purgeOrphanSnapshots(snapshots);
            await reloadInventory();
          }
        });
      }
    });
  };

  const handleReplace = async (item, file) => {
    if (!file) return;
    setBusyId(item.id);
    try {
      if (item.folder === 'cv') {
        await uploadNewCv(file);
        onNotify?.({ type: 'success', text: `Public CV replaced with ${file.name}.` });
      } else if (item.folder === 'project-covers' && item.repoKey) {
        const up = await uploadProjectCoverImage(item.repoKey, file);
        await saveProjectsCuration({
          ...curation,
          overrides: {
            ...(curation?.overrides || {}),
            [item.repoKey]: {
              ...(curation?.overrides?.[item.repoKey] || {}),
              image: up.imageUrl,
              coverLocalBlobId: up.localBlobId,
              coverStoragePath: up.storagePath,
              coverFileHash: up.fileHash
            }
          }
        });
        onNotify?.({ type: 'success', text: `Replaced cover for ${item.name} realtime.` });
      } else if (item.folder === 'certificates' && item.certId) {
        const target = certificates.find((c) => c.id === item.certId);
        if (target) {
          const up = await prepareAndUploadCertificateAsset(file, {
            linkedEntityId: target.id,
            linkedTitle: target.title,
            status: target.status
          });
          await upsertCertificate({
            ...target,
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
          onNotify?.({ type: 'success', text: `Replaced certificate file for ${target.title}.` });
        }
      }
      await reloadInventory();
    } catch (err) {
      onNotify?.({ type: 'error', text: err?.message || 'Replace failed.' });
    } finally {
      setBusyId('');
    }
  };

  const handleDelete = (item) => {
    onRequestConfirm?.({
      title: 'Delete Media Asset',
      message: `Remove "${item.name}" (${item.usedIn})? You can restore via Undo.`,
      onConfirm: async () => {
        if (item.folder === 'project-covers' && item.repoKey) {
          const prevOv = { ...(curation?.overrides?.[item.repoKey] || {}) };
          await saveProjectsCuration({
            ...curation,
            overrides: {
              ...(curation?.overrides || {}),
              [item.repoKey]: { ...prevOv, image: '', coverLocalBlobId: '', coverStoragePath: '' }
            }
          });
          onNotify?.({
            type: 'info',
            text: `Removed cover for ${item.repoKey}.`,
            undo: async () => {
              await saveProjectsCuration({
                ...curation,
                overrides: { ...(curation?.overrides || {}), [item.repoKey]: prevOv }
              });
            },
            onUndoExpire: () => removeMediaBlob(item.localBlobId, item.storagePath)
          });
        } else if (item.referenceState === 'orphan') {
          const snapshots = await snapshotOrphanBlobs([item]);
          setItems((prev) => prev.filter((x) => x.id !== item.id));
          if (item.localBlobId) await removeMediaBlob(item.localBlobId, '');
          onNotify?.({
            type: 'info',
            text: `Removed orphan asset ${item.name}.`,
            undo: async () => {
              await restoreOrphanSnapshots(snapshots);
              await reloadInventory();
            },
            onUndoExpire: () => purgeOrphanSnapshots(snapshots)
          });
        }
      }
    });
  };

  const handleExportZip = async () => {
    setBackupBusy('export');
    setBackupPct(5);
    try {
      const res = await exportPortfolioBackupZip({
        projects,
        certificates,
        curation,
        settings,
        onProgress: setBackupPct
      });
      setBackupMeta(res.meta);
      onNotify?.({
        type: 'success',
        text: `Exported ${res.archiveName} (${res.bundledFilesCount} files + manifest.json).`
      });
    } catch (err) {
      onNotify?.({ type: 'error', text: err?.message || 'Backup ZIP export failed.' });
    } finally {
      setBackupBusy('');
    }
  };

  const handleImportZip = async (file) => {
    if (!file) return;
    setBackupBusy('import');
    setBackupPct(5);
    try {
      const res = await importPortfolioBackupZip(file, {
        existingProjects: projects,
        existingCertificates: certificates,
        existingCuration: curation,
        existingSettings: settings,
        onProgress: setBackupPct
      });
      await reloadInventory();
      onNotify?.({
        type: 'success',
        text: `Restore complete: ${res.restoredCerts} new cert(s), ${res.linkedMissingFiles} missing file(s) linked, ${res.skippedDuplicates} duplicate(s) skipped${res.restoredCovers ? `, ${res.restoredCovers} cover(s)` : ''}${res.restoredCv ? ', CV restored' : ''}.`
      });
    } catch (err) {
      onNotify?.({ type: 'error', text: err?.message || 'Backup ZIP import failed.' });
    } finally {
      setBackupBusy('');
    }
  };

  return (
    <div className="space-y-6">
      {/* Structured Folder Upload Header + Direct Upload Bar */}
      <div className="rounded-2xl bg-[#0b1124] border border-white/10 p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <p className="font-cascadia text-[11px] uppercase tracking-wider text-[#00ffdc]">
              Folder Upload · Persistent Cloud Library (Firebase Spark Free)
            </p>
            <h2 className="text-lg font-bold text-white">Structured Media &amp; Upload Folders</h2>
            <p className="font-cascadia text-xs text-slate-300">
              Free Spark architecture: max {SPARK_FREE_LIMITS.maxFileMb} MB/file, split into 520 KB chunks in <code>portfolio_files</code> (1 GiB free storage, public read, verified admin write only).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {allOrphans.length > 0 && (
              <button
                type="button"
                onClick={handleCleanupOrphans}
                className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-xl bg-amber-500/15 border border-amber-400/45 text-xs font-bold text-amber-200 hover:bg-amber-500/25"
              >
                <FaBroom className="w-3.5 h-3.5" />
                <span>Clean Up Orphans ({allOrphans.length})</span>
              </button>
            )}
          </div>
        </div>

        {/* Folder Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          {[{ id: 'all', label: 'All Folders' }, ...MEDIA_FOLDERS].map((f) => {
            const active = activeFolder === f.id;
            const Icon = active ? FaFolderOpen : FaFolder;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  setActiveFolder(f.id);
                  if (f.id !== 'all') setUploadTargetFolder(f.id);
                }}
                className={`flex items-center justify-between gap-2 px-3.5 py-3 rounded-xl border text-left transition-colors ${
                  active
                    ? 'bg-cyan-500/15 border-[#00ffdc]/60 text-[#00ffdc]'
                    : 'bg-[#070d1f] border-white/10 text-slate-200 hover:border-cyan-400/40'
                }`}
              >
                <span className="flex items-center gap-2 text-xs font-bold truncate">
                  <Icon className="flex-shrink-0" />
                  <span className="truncate">{f.label}</span>
                </span>
                <span className="font-cascadia text-[11px] px-1.5 py-0.5 rounded bg-[#0b1124] border border-white/10">
                  {folderCounts[f.id] ?? 0}
                </span>
              </button>
            );
          })}
        </div>

        {/* Upload directly into chosen folder (with link-to-missing-certificate selector so zero duplicates!) */}
        <div className="rounded-xl bg-[#070d1f] border border-white/10 p-3.5 flex flex-wrap items-center gap-3 text-xs">
          <div className="flex items-center gap-2">
            <label htmlFor="folder-upload-target" className="font-cascadia text-slate-300">
              Upload to Folder:
            </label>
            <select
              id="folder-upload-target"
              value={uploadTargetFolder}
              onChange={(e) => setUploadTargetFolder(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg bg-[#0b1124] border border-white/15 text-white"
            >
              {MEDIA_FOLDERS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>

          {uploadTargetFolder === 'certificates' && missingFileCerts.length > 0 && (
            <select
              value={linkMissingCertId}
              onChange={(e) => setLinkMissingCertId(e.target.value)}
              aria-label="Link upload to existing certificate missing file"
              className="px-2.5 py-1.5 rounded-lg bg-[#0b1124] border border-cyan-400/35 text-cyan-100 max-w-xs"
            >
              <option value="">Create new certificate entry</option>
              {missingFileCerts.map((c) => (
                <option key={c.id} value={c.id}>
                  Link to: {c.title}
                </option>
              ))}
            </select>
          )}

          <label className="ml-auto inline-flex items-center gap-2 px-4 py-2 min-h-[38px] rounded-xl bg-[#00ffdc] text-[#060010] font-bold hover:bg-cyan-300 cursor-pointer">
            <FaCloudUploadAlt className="text-sm" />
            <span>
              {uploadingFolder
                ? `Uploading (${uploadPct}%)...`
                : `Upload to ${MEDIA_FOLDERS.find((f) => f.id === uploadTargetFolder)?.label || uploadTargetFolder}`}
            </span>
            <input
              type="file"
              accept={
                uploadTargetFolder === 'cv'
                  ? 'application/pdf'
                  : uploadTargetFolder === 'project-covers'
                    ? 'image/jpeg,image/png,image/webp'
                    : 'application/pdf,image/jpeg,image/png,image/webp'
              }
              disabled={uploadingFolder}
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleDirectFolderUpload(file);
                e.target.value = '';
              }}
            />
          </label>
        </div>
      </div>

      {/* Backup & Restore ZIP Card (100% free client-side, zero GitHub token in frontend) */}
      <div className="rounded-2xl bg-[#0b1124] border border-cyan-400/25 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <FaArchive className="text-[#00ffdc]" />
              <h3 className="text-sm sm:text-base font-bold text-white">
                Backup &amp; Restore Archive (ZIP + Manifest JSON)
              </h3>
            </div>
            <p className="font-cascadia text-xs text-slate-300">
              Last backup:{' '}
              <strong className="text-cyan-200">
                {backupMeta?.lastBackupAt ? formatShortDate(backupMeta.lastBackupAt) : 'Not exported yet'}
              </strong>
              {backupMeta?.lastBackupFileCount > 0 && (
                <> · <strong>{backupMeta.lastBackupFileCount}</strong> bundled file(s)</>
              )}
            </p>
            <p className="text-[11px] text-slate-400">
              Zero GitHub token is stored in the frontend. To mirror files into <code>public/certificates-backup/</code> in Git, export this ZIP and commit locally outside the browser.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={Boolean(backupBusy)}
              onClick={handleExportZip}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[40px] rounded-xl bg-[#141f3d] border border-cyan-400/45 text-xs font-bold text-[#00ffdc] hover:border-[#00ffdc] disabled:opacity-50"
            >
              <FaDownload className="w-3.5 h-3.5" />
              <span>
                {backupBusy === 'export' ? `Exporting ZIP (${backupPct}%)...` : 'Export Backup ZIP'}
              </span>
            </button>

            <label className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[40px] rounded-xl bg-[#070d1f] border border-white/20 text-xs font-semibold text-white hover:border-[#00ffdc] cursor-pointer">
              <FaUpload className="w-3.5 h-3.5 text-[#00ffdc]" />
              <span>
                {backupBusy === 'import' ? `Restoring (${backupPct}%)...` : 'Import Backup ZIP'}
              </span>
              <input
                type="file"
                accept="application/zip,.zip"
                disabled={Boolean(backupBusy)}
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleImportZip(file);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        </div>
      </div>

      {/* Reference Status Filter Pills + Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2 text-xs font-cascadia">
          {[
            { id: 'all', label: `All (${refCounts.all})` },
            { id: 'published', label: `Published (${refCounts.published})` },
            { id: 'draft', label: `Draft (${refCounts.draft})` },
            { id: 'orphan', label: `Unreferenced / Orphan (${refCounts.orphan})` }
          ].map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setRefFilter(pill.id)}
              className={`px-3 py-1.5 rounded-lg border transition-colors ${
                refFilter === pill.id
                  ? 'bg-cyan-500/20 border-[#00ffdc] text-[#00ffdc] font-bold'
                  : 'bg-[#0b1124] border-white/15 text-slate-300 hover:text-white'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>

        <div className="relative md:w-72">
          <FaSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search filename, hash, usage..."
            aria-label="Search folder assets"
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#0b1124] border border-white/15 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-[#00ffdc]"
          />
        </div>
      </div>

      {/* Assets Grid */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl bg-[#0b1124] border border-white/10 p-10 text-center text-xs font-cascadia text-slate-400">
          {refFilter === 'orphan'
            ? 'Zero unreferenced/orphan files in this folder. Media library is clean.'
            : 'No assets match this folder and filter.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((item) => {
            const isPdfOnly =
              item.mimeType === 'application/pdf' &&
              (!item.url ||
                String(item.url).endsWith('.pdf') ||
                String(item.url).startsWith('data:application/pdf'));
            return (
              <div
                key={item.id}
                className="rounded-2xl bg-[#0b1124] border border-white/10 overflow-hidden flex flex-col"
              >
                <div className="aspect-[16/10] bg-[#070d1f] border-b border-white/10 flex items-center justify-center overflow-hidden p-2">
                  {isPdfOnly ? (
                    <div className="flex flex-col items-center gap-2 text-cyan-200">
                      <FaFilePdf className="text-3xl" />
                      <span className="font-cascadia text-[11px] truncate max-w-[200px]">
                        {item.fileName}
                      </span>
                    </div>
                  ) : item.url ? (
                    <img
                      src={item.url}
                      alt={item.name}
                      className={`w-full h-full ${
                        item.folder === 'project-covers'
                          ? 'object-cover rounded-lg'
                          : 'object-contain'
                      }`}
                    />
                  ) : (
                    <FaImage className="text-2xl text-slate-500" />
                  )}
                </div>

                <div className="p-4 flex flex-col flex-1 gap-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-1.5 font-cascadia text-[10px]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`px-2 py-0.5 rounded border ${
                          item.referenceState === 'published'
                            ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                            : item.referenceState === 'draft'
                              ? 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                              : 'bg-red-500/15 border-red-400/40 text-red-200'
                        }`}
                      >
                        {item.referenceState === 'published'
                          ? 'Published'
                          : item.referenceState === 'draft'
                            ? 'Draft'
                            : 'Orphan'}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border ${
                          item.storageOrigin === 'cloud'
                            ? 'bg-cyan-500/15 border-cyan-400/40 text-[#00ffdc]'
                            : item.storageOrigin === 'local'
                              ? 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                              : 'bg-slate-800 border-white/10 text-slate-300'
                        }`}
                      >
                        {item.storageOrigin === 'cloud' ? (
                          <FaCloud className="w-2.5 h-2.5" />
                        ) : item.storageOrigin === 'local' ? (
                          <FaExclamationTriangle className="w-2.5 h-2.5" />
                        ) : (
                          <FaCheckCircle className="w-2.5 h-2.5" />
                        )}
                        <span>
                          {item.storageOrigin === 'cloud'
                            ? 'Cloud'
                            : item.storageOrigin === 'local'
                              ? 'Local Only'
                              : 'Static'}
                        </span>
                      </span>
                    </div>
                    <span className="text-slate-400">
                      {item.size ? `${(item.size / 1024).toFixed(1)} KB` : item.mimeType}
                    </span>
                  </div>

                  <p className="font-bold text-white line-clamp-1" title={item.name}>
                    {item.name}
                  </p>
                  <p className="font-cascadia text-[10px] text-slate-400 truncate" title={item.fileName}>
                    File: {item.fileName}
                    {item.fileHash ? ` · SHA256: ${item.fileHash.slice(0, 10)}...` : ''}
                  </p>
                  <p className="text-slate-300 text-[11px] line-clamp-1">
                    Ref: {item.usedIn}
                  </p>
                  {item.updatedAt && (
                    <p className="font-cascadia text-[10px] text-slate-500">
                      Updated: {formatShortDate(item.updatedAt)}
                    </p>
                  )}

                  <div className="mt-auto pt-3 border-t border-white/10 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {item.referenceState !== 'orphan' && (
                        <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#141f3d] border border-cyan-400/35 text-[11px] font-semibold text-white hover:border-[#00ffdc] cursor-pointer">
                          <FaCloudUploadAlt className="w-3 h-3 text-[#00ffdc]" />
                          <span>{busyId === item.id ? 'Saving...' : 'Replace'}</span>
                          <input
                            type="file"
                            accept={
                              item.folder === 'cv'
                                ? 'application/pdf'
                                : item.folder === 'project-covers'
                                  ? 'image/jpeg,image/png,image/webp'
                                  : 'application/pdf,image/jpeg,image/png,image/webp'
                            }
                            className="hidden"
                            disabled={busyId === item.id}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) handleReplace(item, file);
                              e.target.value = '';
                            }}
                          />
                        </label>
                      )}
                      {(item.pdfUrl || item.url) && (
                        <a
                          href={item.pdfUrl || item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Open ${item.name}`}
                          className="p-2 rounded-lg bg-[#070d1f] border border-white/15 text-slate-300 hover:text-[#00ffdc]"
                        >
                          <FaExternalLinkAlt className="w-3 h-3" />
                        </a>
                      )}
                    </div>

                    {item.canDelete && (item.referenceState === 'orphan' || item.folder === 'project-covers') && (
                      <button
                        type="button"
                        onClick={() => handleDelete(item)}
                        aria-label={`Delete ${item.name}`}
                        className="p-2 rounded-lg bg-red-500/15 border border-red-400/35 text-red-200 hover:bg-red-500/25"
                      >
                        <FaTrash className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default AdminMediaPanel;

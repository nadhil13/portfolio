import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  FaArrowDown,
  FaArrowUp,
  FaCheck,
  FaCheckCircle,
  FaCloudUploadAlt,
  FaEdit,
  FaExclamationTriangle,
  FaExternalLinkAlt,
  FaEye,
  FaEyeSlash,
  FaFilePdf,
  FaGripVertical,
  FaRedo,
  FaSearch,
  FaStar,
  FaTimes,
  FaTrash
} from 'react-icons/fa';
import {
  prepareAndUploadCertificateAsset,
  upsertCertificate,
  migrateLocalCertificatesToCloud,
  reorderCertificates,
  removeCertificateRecord,
  restoreCertificateRecord,
  purgeCertificateStorage,
  findDuplicateCertificate,
  validateCertificateFile
} from '../../services/certificatesService';

const CATEGORIES = [
  'Cloud & AI',
  'Software Eng',
  'Data & AI',
  'Internship',
  'Award',
  'Leadership',
  'Language',
  'Professional',
  'Attendance'
];

const FOCAL_PRESETS = [
  { label: 'Top', value: '50% 10%' },
  { label: 'Center', value: '50% 50%' },
  { label: 'Bottom', value: '50% 90%' }
];

const AdminCertificatesPanel = ({
  certificates = [],
  cloudFiles = [],
  isCloudVerified = false,
  onNotify,
  onRequestConfirm
}) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all'); // all | published | draft | cloud | static | local | missing | verified
  const [page, setPage] = useState(1);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [uploadQueue, setUploadQueue] = useState([]);
  const [draggedId, setDraggedId] = useState(null);
  const [editingCert, setEditingCert] = useState(null);
  const [replacingFile, setReplacingFile] = useState(false);
  const [savingEditor, setSavingEditor] = useState(false);
  const [editorError, setEditorError] = useState('');
  const [migrating, setMigrating] = useState(false);
  const [migratePct, setMigratePct] = useState(0);

  const controllersRef = useRef({});
  const PAGE_SIZE = 10;

  useEffect(() => {
    if (!editingCert) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setEditingCert(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editingCert]);

  const cloudFileByRef = useMemo(() => {
    const map = new Map();
    (cloudFiles || []).forEach((cf) => {
      if (cf?.ref) map.set(cf.ref, cf);
      if (cf?.id) map.set(`firestore-file:${cf.id}`, cf);
    });
    return map;
  }, [cloudFiles]);

  const enrichedCertificates = useMemo(() => {
    return certificates.map((c) => {
      const cloudMeta =
        cloudFileByRef.get(c.storagePath) ||
        cloudFileByRef.get(c.rawPdfRef) ||
        cloudFileByRef.get(c.rawImageRef) ||
        null;

      const fallbackFromPath = String(c.rawPdfRef || c.pdfPath || c.rawImageRef || '')
        .split('?')[0]
        .split('/')
        .pop();
      const resolvedFileName =
        c.fileName ||
        cloudMeta?.fileName ||
        (fallbackFromPath &&
        !fallbackFromPath.startsWith('data:') &&
        !fallbackFromPath.startsWith('blob:') &&
        !fallbackFromPath.startsWith('local-blob:')
          ? fallbackFromPath.replace(/^firestore-file:/, '')
          : '');
      const resolvedFolder = cloudMeta?.folder || c.folder || 'certificates';

      const storageType = c.missingFile
        ? 'missing'
        : c.isCloudPersisted
          ? 'cloud'
          : c.isLocalOnly
            ? 'local'
            : 'static';

      const storageLabel =
        storageType === 'missing'
          ? 'File belum ada'
          : storageType === 'cloud'
            ? 'Cloud · Firestore'
            : storageType === 'local'
              ? 'Local Only'
              : 'Static Asset';

      const storageSearchAliases =
        storageType === 'missing'
          ? 'file belum ada missing file no file'
          : storageType === 'cloud'
            ? 'cloud firestore cloud · firestore firestore spark cloud persisted'
            : storageType === 'local'
              ? 'local only local browser pending cloud sync'
              : 'static asset static public';

      return {
        ...c,
        resolvedFileName,
        resolvedFolder,
        storageType,
        storageLabel,
        searchHaystack: [
          c.title,
          c.issuer,
          c.credentialId,
          c.category,
          c.date,
          c.validUntil,
          c.status || 'published',
          storageLabel,
          storageSearchAliases,
          resolvedFolder,
          'folder certificates',
          resolvedFileName,
          c.rawPdfRef,
          c.storagePath
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
      };
    });
  }, [certificates, cloudFileByRef]);

  const stats = useMemo(() => {
    const published = enrichedCertificates.filter((c) => c.status !== 'draft').length;
    const draft = enrichedCertificates.filter((c) => c.status === 'draft').length;
    const missing = enrichedCertificates.filter((c) => c.storageType === 'missing').length;
    const localOnly = enrichedCertificates.filter((c) => c.storageType === 'local').length;
    const cloudPersisted = enrichedCertificates.filter((c) => c.storageType === 'cloud').length;
    const staticAssets = enrichedCertificates.filter((c) => c.storageType === 'static').length;
    return { published, draft, missing, localOnly, cloudPersisted, staticAssets };
  }, [enrichedCertificates]);

  const filtered = useMemo(() => {
    const tokens = search
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);

    return enrichedCertificates.filter((c) => {
      if (filter === 'published' && c.status === 'draft') return false;
      if (filter === 'draft' && c.status !== 'draft') return false;
      if (filter === 'cloud' && c.storageType !== 'cloud') return false;
      if (filter === 'static' && c.storageType !== 'static') return false;
      if (filter === 'missing' && c.storageType !== 'missing') return false;
      if (filter === 'local' && c.storageType !== 'local') return false;
      if (filter === 'verified' && !c.verifyUrl) return false;
      if (tokens.length === 0) return true;
      return tokens.every((tok) => c.searchHaystack.includes(tok));
    });
  }, [enrichedCertificates, search, filter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const processQueueItem = async (queueId, file) => {
    const controller = new AbortController();
    controllersRef.current[queueId] = controller;

    setUploadQueue((prev) =>
      prev.map((q) => (q.id === queueId ? { ...q, status: 'uploading', progress: 5, error: '' } : q))
    );

    try {
      const uploaded = await prepareAndUploadCertificateAsset(file, {
        signal: controller.signal,
        onProgress: (pct) => {
          setUploadQueue((prev) =>
            prev.map((q) => (q.id === queueId ? { ...q, progress: pct } : q))
          );
        }
      });

      const duplicate = findDuplicateCertificate(certificates, {
        fileHash: uploaded.fileHash
      });

      const guessedTitle = file.name
        .replace(/\.[^.]+$/, '')
        .replace(/[_-]+/g, ' ')
        .trim();

      setUploadQueue((prev) =>
        prev.map((q) =>
          q.id === queueId
            ? {
                ...q,
                status: 'ready',
                progress: 100,
                uploaded,
                duplicateOf: duplicate,
                meta: {
                  title: q.meta?.title || guessedTitle || 'New Certificate',
                  issuer: q.meta?.issuer || 'Issuer Name',
                  date: q.meta?.date || new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
                  validUntil: q.meta?.validUntil || '',
                  credentialId: q.meta?.credentialId || '',
                  verifyUrl: q.meta?.verifyUrl || '',
                  category: q.meta?.category || 'Cloud & AI',
                  description: q.meta?.description || '',
                  featured: false,
                  status: 'published',
                  focalPoint: '50% 50%'
                }
              }
            : q
        )
      );
    } catch (err) {
      setUploadQueue((prev) =>
        prev.map((q) =>
          q.id === queueId
            ? {
                ...q,
                status: err?.message === 'Upload cancelled' ? 'cancelled' : 'error',
                error: err?.message || 'Upload failed'
              }
            : q
        )
      );
    } finally {
      delete controllersRef.current[queueId];
    }
  };

  const enqueueFiles = (fileList) => {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    const entries = files.map((file) => {
      const validationErr = validateCertificateFile(file);
      return {
        id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        file,
        fileName: file.name,
        fileSize: file.size,
        status: validationErr ? 'error' : 'uploading',
        progress: 0,
        error: validationErr || '',
        uploaded: null,
        duplicateOf: null,
        meta: null
      };
    });

    setUploadQueue((prev) => [...entries, ...prev]);
    entries.forEach((entry) => {
      if (!entry.error) {
        processQueueItem(entry.id, entry.file);
      }
    });
  };

  const handleCancelUpload = (queueId) => {
    controllersRef.current[queueId]?.abort();
    setUploadQueue((prev) => prev.filter((q) => q.id !== queueId));
  };

  const handlePublishQueued = async (item, replaceTargetId = null) => {
    if (!item?.uploaded || !item?.meta) return;

    const idDup = !replaceTargetId
      ? findDuplicateCertificate(certificates, {
          credentialId: item.meta.credentialId
        })
      : null;

    if (idDup && !item.overrideConfirmed) {
      setUploadQueue((prev) =>
        prev.map((q) => (q.id === item.id ? { ...q, duplicateOf: idDup } : q))
      );
      onNotify?.({
        type: 'error',
        text: `Duplicate Credential ID detected (matches "${idDup.title}"). Choose Replace Existing or update ID.`
      });
      return;
    }

    const res = await upsertCertificate({
      ...(replaceTargetId ? { id: replaceTargetId } : {}),
      ...item.meta,
      fileName: item.uploaded.fileName,
      pdfPath: item.uploaded.pdfPath,
      image: item.uploaded.image,
      storagePath: item.uploaded.storagePath,
      thumbStoragePath: item.uploaded.thumbStoragePath,
      localFileBlobId: item.uploaded.localFileBlobId,
      localThumbBlobId: item.uploaded.localThumbBlobId,
      fileHash: item.uploaded.fileHash,
      fileSize: item.uploaded.fileSize,
      fileMimeType: item.uploaded.fileMimeType,
      order: replaceTargetId
        ? certificates.find((c) => c.id === replaceTargetId)?.order
        : 0
    });

    setUploadQueue((prev) => prev.filter((q) => q.id !== item.id));
    onNotify?.({
      type: res.storedInCloud ? 'success' : 'info',
      text: res.storedInCloud
        ? `${replaceTargetId ? 'Replaced file for' : 'Saved'} "${res.certificate.title}" (${res.certificate.status} · Synced to Firestore Cloud).`
        : `${replaceTargetId ? 'Replaced file for' : 'Saved'} "${res.certificate.title}" locally only. Verify admin email to persist to Cloud.`
    });
  };

  const handleReorder = async (sourceId, targetId) => {
    if (!sourceId || !targetId || sourceId === targetId) return;
    const ids = certificates.map((c) => c.id);
    const from = ids.indexOf(sourceId);
    const to = ids.indexOf(targetId);
    if (from < 0 || to < 0) return;
    ids.splice(from, 1);
    ids.splice(to, 0, sourceId);
    await reorderCertificates(ids);
    onNotify?.({ type: 'success', text: 'Certificate order updated realtime.' });
  };

  const handleDeleteCert = (cert) => {
    onRequestConfirm?.({
      title: 'Delete Certificate',
      message: `Delete "${cert.title}" (${cert.issuer})? Storage files will be cleaned up after the 8-second undo window.`,
      onConfirm: async () => {
        await removeCertificateRecord(cert);
        onNotify?.({
          type: 'info',
          text: `Deleted "${cert.title}".`,
          undo: async () => {
            await restoreCertificateRecord(cert);
            onNotify?.({ type: 'success', text: `Restored "${cert.title}".` });
          },
          onUndoExpire: () => purgeCertificateStorage(cert)
        });
      }
    });
  };

  const handleReplaceFileInEditor = async (file) => {
    if (!file || !editingCert) return;
    setReplacingFile(true);
    setEditorError('');
    try {
      const uploaded = await prepareAndUploadCertificateAsset(file, {
        linkedEntityId: editingCert.id,
        linkedTitle: editingCert.title,
        status: editingCert.status || 'published'
      });
      setEditingCert((prev) => ({
        ...prev,
        fileName: uploaded.fileName,
        pdfPath: uploaded.pdfPath,
        rawPdfRef: uploaded.pdfPath,
        image: uploaded.image,
        rawImageRef: uploaded.image,
        previewImage: uploaded.previewThumbDataUrl || uploaded.image,
        storagePath: uploaded.storagePath,
        thumbStoragePath: uploaded.thumbStoragePath,
        localFileBlobId: uploaded.localFileBlobId,
        localThumbBlobId: uploaded.localThumbBlobId,
        fileHash: uploaded.fileHash,
        fileSize: uploaded.fileSize,
        fileMimeType: uploaded.fileMimeType,
        missingFile: false,
        lastUploadCloud: uploaded.storedInCloud
      }));
      onNotify?.({
        type: uploaded.storedInCloud ? 'success' : 'info',
        text: uploaded.storedInCloud
          ? `Uploaded ${file.name} to Firestore Cloud. Click Save Certificate to finish.`
          : `Attached ${file.name} locally (verify admin email to persist to Cloud). Click Save Certificate.`
      });
    } catch (err) {
      setEditorError(err?.message || 'File upload failed.');
      onNotify?.({ type: 'error', text: err?.message || 'File upload failed.' });
    } finally {
      setReplacingFile(false);
    }
  };

  const handleSaveEditor = async (e) => {
    e.preventDefault();
    if (!editingCert || savingEditor) return;
    setEditorError('');

    const cleanTitle = String(editingCert.title || '').trim();
    const cleanIssuer = String(editingCert.issuer || '').trim();
    const cleanDate = String(editingCert.date || '').trim();
    if (!cleanTitle || !cleanIssuer || !cleanDate) {
      setEditorError('Title, Issuer, and Issue Date are required.');
      return;
    }

    let cleanVerifyUrl = String(editingCert.verifyUrl || '').trim();
    if (cleanVerifyUrl && !/^https?:\/\//i.test(cleanVerifyUrl)) {
      cleanVerifyUrl = `https://${cleanVerifyUrl}`;
    }

    const dup = findDuplicateCertificate(certificates, {
      credentialId: editingCert.credentialId,
      excludeId: editingCert.id
    });
    if (dup) {
      const msg = `Credential ID already belongs to "${dup.title}".`;
      setEditorError(msg);
      onNotify?.({ type: 'error', text: msg });
      return;
    }

    setSavingEditor(true);
    try {
      const { previewImage: _unused, lastUploadCloud: _unused2, ...cleanPayload } = editingCert;
      const res = await upsertCertificate({
        ...cleanPayload,
        title: cleanTitle,
        issuer: cleanIssuer,
        date: cleanDate,
        verifyUrl: cleanVerifyUrl
      });
      setEditingCert(null);
      onNotify?.({
        type: res.savedToFirestore ? 'success' : 'info',
        text: res.savedToFirestore
          ? `Saved "${res.certificate.title}" · Synced to Firestore Cloud.`
          : `Saved "${res.certificate.title}" locally only. Verify admin email to persist to Cloud.`
      });
    } catch (err) {
      setEditorError(err?.message || 'Failed to save certificate changes.');
    } finally {
      setSavingEditor(false);
    }
  };

  const handleMigrateLocalToCloud = async () => {
    if (migrating) return;
    setMigrating(true);
    setMigratePct(5);
    try {
      const res = await migrateLocalCertificatesToCloud({ onProgress: setMigratePct });
      onNotify?.({
        type: res.errors.length === 0 ? 'success' : 'info',
        text: `Migrated ${res.migratedFiles} local file(s) & ${res.syncedRecords} record(s) to Firestore Cloud.${res.errors.length ? ` (${res.errors.length} issue(s))` : ''}`
      });
    } catch (err) {
      onNotify?.({ type: 'error', text: err?.message || 'Cloud migration failed.' });
    } finally {
      setMigrating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Summary */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-[#0b1124] border border-white/10 rounded-2xl p-4">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-white">Certificates CMS &amp; Uploader</h2>
          <p className="font-cascadia text-xs text-slate-300">
            Published: <strong className="text-emerald-300">{stats.published}</strong> · Draft:{' '}
            <strong className="text-amber-300">{stats.draft}</strong> · File missing:{' '}
            <strong className="text-cyan-300">{stats.missing}</strong> · Cloud persisted:{' '}
            <strong className="text-emerald-300">{stats.cloudPersisted}</strong>
            {stats.localOnly > 0 && (
              <>
                {' '}· Local only: <strong className="text-amber-300">{stats.localOnly}</strong>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {stats.localOnly > 0 && isCloudVerified && (
            <button
              type="button"
              disabled={migrating}
              onClick={handleMigrateLocalToCloud}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 font-bold text-xs hover:bg-emerald-500/30 disabled:opacity-50"
            >
              <FaCloudUploadAlt className="text-sm" />
              <span>
                {migrating
                  ? `Syncing to Cloud (${migratePct}%)...`
                  : `Sync ${stats.localOnly} Local File(s) to Cloud`}
              </span>
            </button>
          )}

          <label className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl bg-[#00ffdc] text-[#060010] font-bold text-xs hover:bg-cyan-300 cursor-pointer transition-colors">
            <FaCloudUploadAlt className="text-sm" />
            <span>Upload Certificates (PDF / Image)</span>
            <input
              type="file"
              multiple
              accept="application/pdf,image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                enqueueFiles(e.target.files);
                e.target.value = '';
              }}
            />
          </label>
        </div>
      </div>

      {!isCloudVerified && (
        <div className="rounded-xl bg-amber-500/10 border border-amber-400/35 px-4 py-3 text-xs text-amber-100 leading-relaxed">
          <strong className="text-amber-300">Cloud Sync locked (Email Unverified):</strong> Uploads right now save only to this browser&apos;s local storage and will not appear in other browsers or after redeploy until you verify <code>nadhilarsy@gmail.com</code> in <strong>Overview</strong> and click <strong>Sync Local Files to Cloud</strong>.
        </div>
      )}

      {/* Multi-file Drag-and-Drop Zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDraggingOver(true);
        }}
        onDragLeave={() => setIsDraggingOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDraggingOver(false);
          enqueueFiles(e.dataTransfer?.files);
        }}
        className={`rounded-2xl border-2 border-dashed p-6 text-center transition-colors ${
          isDraggingOver
            ? 'border-[#00ffdc] bg-cyan-500/10'
            : 'border-white/15 bg-[#0b1124]/75 hover:border-cyan-400/45'
        }`}
      >
        <FaCloudUploadAlt className="mx-auto text-3xl text-[#00ffdc] mb-2" aria-hidden="true" />
        <p className="text-sm font-semibold text-white">
          Drag and drop PDF, JPG, PNG, or WebP certificates here
        </p>
        <p className="text-xs text-slate-300 mt-1">
          Supports multi-file upload (max 5 MB each, 100% free Firestore Spark cloud), automatic PDF page-1 thumbnail generation, WebP compression, and SHA-256 + Credential ID duplicate checks.
        </p>
      </div>

      {/* Active Upload Queue with Live Thumbnail Preview & Metadata Form */}
      {uploadQueue.length > 0 && (
        <div className="space-y-4">
          <h3 className="font-cascadia text-xs font-bold uppercase tracking-wider text-[#00ffdc]">
            Upload Queue ({uploadQueue.length})
          </h3>
          {uploadQueue.map((item) => (
            <div
              key={item.id}
              className="rounded-2xl bg-[#0b1124] border border-cyan-400/35 p-4 sm:p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white truncate">{item.fileName}</p>
                  <p className="font-cascadia text-[11px] text-slate-400">
                    {(item.fileSize / 1024).toFixed(1)} KB · Status: {item.status}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {item.status === 'error' && (
                    <button
                      type="button"
                      onClick={() => processQueueItem(item.id, item.file)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#141f3d] border border-cyan-400/35 text-xs text-white"
                    >
                      <FaRedo className="w-3 h-3" />
                      <span>Retry</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleCancelUpload(item.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500/15 border border-red-400/35 text-xs text-red-200"
                  >
                    <FaTimes className="w-3 h-3" />
                    <span>Cancel</span>
                  </button>
                </div>
              </div>

              {/* Progress Bar */}
              {item.status === 'uploading' && (
                <div className="space-y-1">
                  <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-[#00ffdc] transition-all duration-200"
                      style={{ width: `${item.progress}%` }}
                    />
                  </div>
                  <p className="font-cascadia text-[11px] text-cyan-200">
                    Generating thumbnail &amp; processing... {item.progress}%
                  </p>
                </div>
              )}

              {item.error && (
                <div className="p-3 rounded-xl bg-red-500/15 border border-red-400/40 text-xs text-red-200 flex items-center gap-2">
                  <FaExclamationTriangle className="flex-shrink-0" />
                  <span>{item.error}</span>
                </div>
              )}

              {/* Duplicate Warning */}
              {item.duplicateOf && (
                <div className="p-3.5 rounded-xl bg-amber-500/15 border border-amber-400/45 text-xs text-amber-100 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-2">
                    <FaExclamationTriangle className="text-amber-300 mt-0.5 flex-shrink-0" />
                    <span>
                      Duplicate detected: matches existing certificate{' '}
                      <strong>&ldquo;{item.duplicateOf.title}&rdquo;</strong>.
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCancelUpload(item.id)}
                      className="px-3 py-1.5 rounded-lg bg-[#070d1f] border border-white/15 text-slate-200"
                    >
                      Keep Existing
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePublishQueued(item, item.duplicateOf.id)}
                      className="px-3 py-1.5 rounded-lg bg-amber-400 text-[#060010] font-bold"
                    >
                      Replace Existing File
                    </button>
                  </div>
                </div>
              )}

              {/* Pre-publish Thumbnail & Metadata Form */}
              {item.status === 'ready' && item.meta && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-2">
                  <div className="lg:col-span-4 space-y-2">
                    <p className="font-cascadia text-[11px] text-cyan-200">
                      Auto-Generated Thumbnail Preview
                    </p>
                    <div className="aspect-[16/11] w-full rounded-xl bg-[#070d1f] border border-white/15 overflow-hidden flex items-center justify-center p-2">
                      {item.uploaded?.previewThumbDataUrl ? (
                        <img
                          src={item.uploaded.previewThumbDataUrl}
                          alt={item.meta.title}
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <FaFilePdf className="text-3xl text-cyan-300" />
                      )}
                    </div>
                  </div>

                  <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="sm:col-span-2">
                      <label className="block font-cascadia text-slate-300 mb-1">Certificate Title *</label>
                      <input
                        type="text"
                        value={item.meta.title}
                        onChange={(e) =>
                          setUploadQueue((prev) =>
                            prev.map((q) =>
                              q.id === item.id
                                ? { ...q, meta: { ...q.meta, title: e.target.value } }
                                : q
                            )
                          )
                        }
                        className="w-full px-3 py-2 rounded-xl bg-[#070d1f] border border-white/15 text-white focus:outline-none focus:border-[#00ffdc]"
                      />
                    </div>
                    <div>
                      <label className="block font-cascadia text-slate-300 mb-1">Issuer *</label>
                      <input
                        type="text"
                        value={item.meta.issuer}
                        onChange={(e) =>
                          setUploadQueue((prev) =>
                            prev.map((q) =>
                              q.id === item.id
                                ? { ...q, meta: { ...q.meta, issuer: e.target.value } }
                                : q
                            )
                          )
                        }
                        className="w-full px-3 py-2 rounded-xl bg-[#070d1f] border border-white/15 text-white focus:outline-none focus:border-[#00ffdc]"
                      />
                    </div>
                    <div>
                      <label className="block font-cascadia text-slate-300 mb-1">Issue Date *</label>
                      <input
                        type="text"
                        placeholder="e.g. Dec 2026"
                        value={item.meta.date}
                        onChange={(e) =>
                          setUploadQueue((prev) =>
                            prev.map((q) =>
                              q.id === item.id
                                ? { ...q, meta: { ...q.meta, date: e.target.value } }
                                : q
                            )
                          )
                        }
                        className="w-full px-3 py-2 rounded-xl bg-[#070d1f] border border-white/15 text-white focus:outline-none focus:border-[#00ffdc]"
                      />
                    </div>
                    <div>
                      <label className="block font-cascadia text-slate-300 mb-1">Valid Until</label>
                      <input
                        type="text"
                        placeholder="Optional, e.g. Dec 2029"
                        value={item.meta.validUntil}
                        onChange={(e) =>
                          setUploadQueue((prev) =>
                            prev.map((q) =>
                              q.id === item.id
                                ? { ...q, meta: { ...q.meta, validUntil: e.target.value } }
                                : q
                            )
                          )
                        }
                        className="w-full px-3 py-2 rounded-xl bg-[#070d1f] border border-white/15 text-white focus:outline-none focus:border-[#00ffdc]"
                      />
                    </div>
                    <div>
                      <label className="block font-cascadia text-slate-300 mb-1">Credential ID</label>
                      <input
                        type="text"
                        value={item.meta.credentialId}
                        onChange={(e) =>
                          setUploadQueue((prev) =>
                            prev.map((q) =>
                              q.id === item.id
                                ? { ...q, meta: { ...q.meta, credentialId: e.target.value } }
                                : q
                            )
                          )
                        }
                        className="w-full px-3 py-2 rounded-xl bg-[#070d1f] border border-white/15 text-white focus:outline-none focus:border-[#00ffdc]"
                      />
                    </div>
                    <div>
                      <label className="block font-cascadia text-slate-300 mb-1">Verification URL</label>
                      <input
                        type="url"
                        placeholder="https://..."
                        value={item.meta.verifyUrl}
                        onChange={(e) =>
                          setUploadQueue((prev) =>
                            prev.map((q) =>
                              q.id === item.id
                                ? { ...q, meta: { ...q.meta, verifyUrl: e.target.value } }
                                : q
                            )
                          )
                        }
                        className="w-full px-3 py-2 rounded-xl bg-[#070d1f] border border-white/15 text-white focus:outline-none focus:border-[#00ffdc]"
                      />
                    </div>
                    <div>
                      <label className="block font-cascadia text-slate-300 mb-1">Category</label>
                      <select
                        value={item.meta.category}
                        onChange={(e) =>
                          setUploadQueue((prev) =>
                            prev.map((q) =>
                              q.id === item.id
                                ? { ...q, meta: { ...q.meta, category: e.target.value } }
                                : q
                            )
                          )
                        }
                        className="w-full px-3 py-2 rounded-xl bg-[#070d1f] border border-white/15 text-white focus:outline-none focus:border-[#00ffdc]"
                      >
                        {CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-cascadia text-slate-300 mb-1">Status</label>
                      <select
                        value={item.meta.status}
                        onChange={(e) =>
                          setUploadQueue((prev) =>
                            prev.map((q) =>
                              q.id === item.id
                                ? { ...q, meta: { ...q.meta, status: e.target.value } }
                                : q
                            )
                          )
                        }
                        className="w-full px-3 py-2 rounded-xl bg-[#070d1f] border border-white/15 text-white focus:outline-none focus:border-[#00ffdc]"
                      >
                        <option value="published">Published (Live Realtime)</option>
                        <option value="draft">Draft (Hidden from Public)</option>
                      </select>
                    </div>
                    <div className="sm:col-span-2 flex justify-end pt-2">
                      <button
                        type="button"
                        onClick={() => handlePublishQueued(item)}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#00ffdc] text-[#060010] font-bold text-xs hover:bg-cyan-300"
                      >
                        <FaCheck />
                        <span>
                          {item.meta.status === 'draft' ? 'Save as Draft' : 'Publish Certificate Realtime'}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Search & Filters */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="md:col-span-7 relative">
          <FaSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search title, issuer, ID, Cloud Firestore, Static Asset, Local Only, folder, or filename..."
            aria-label="Search certificates"
            className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#0b1124] border border-white/15 text-xs sm:text-sm text-white placeholder-slate-400 focus:outline-none focus:border-[#00ffdc]"
          />
        </div>

        <select
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            setPage(1);
          }}
          aria-label="Filter certificates"
          className="md:col-span-5 px-3 py-2.5 rounded-xl bg-[#0b1124] border border-white/15 text-xs sm:text-sm text-white focus:outline-none focus:border-[#00ffdc]"
        >
          <option value="all">All Certificates ({certificates.length})</option>
          <option value="published">Published ({stats.published})</option>
          <option value="draft">Draft ({stats.draft})</option>
          <option value="cloud">Cloud · Firestore ({stats.cloudPersisted})</option>
          <option value="static">Static Asset ({stats.staticAssets})</option>
          <option value="local">Local Only ({stats.localOnly})</option>
          <option value="missing">File belum ada / Missing file ({stats.missing})</option>
          <option value="verified">With Verified URL</option>
        </select>
      </div>

      {/* Certificates Audit & Management Table */}
      <div className="rounded-2xl bg-[#0b1124] border border-white/10 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-white/10 bg-[#080d1e] font-cascadia text-[11px] uppercase tracking-wider text-slate-300">
                <th className="py-3 px-3 w-16">Order</th>
                <th className="py-3 px-3 w-24">Thumb</th>
                <th className="py-3 px-3">Title &amp; Issuer</th>
                <th className="py-3 px-3">Date / ID</th>
                <th className="py-3 px-3">File / Status</th>
                <th className="py-3 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {paged.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 px-4 text-center font-cascadia text-xs text-slate-400">
                    No certificates match the current search or filter ({search ? `"${search}"` : filter}).
                  </td>
                </tr>
              ) : (
                paged.map((cert) => {
                const idx = certificates.findIndex((c) => c.id === cert.id);
                return (
                  <tr
                    key={cert.id}
                    draggable
                    onDragStart={() => setDraggedId(cert.id)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      handleReorder(draggedId, cert.id);
                      setDraggedId(null);
                    }}
                    className="hover:bg-white/[0.03]"
                  >
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-1">
                        <FaGripVertical className="text-slate-500 cursor-grab" aria-hidden="true" />
                        <div className="flex flex-col gap-0.5">
                          <button
                            type="button"
                            disabled={idx <= 0}
                            onClick={() => handleReorder(cert.id, certificates[idx - 1]?.id)}
                            aria-label={`Move ${cert.title} up`}
                            className="p-1 rounded hover:bg-white/10 text-slate-300 disabled:opacity-30"
                          >
                            <FaArrowUp className="w-2.5 h-2.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx >= certificates.length - 1}
                            onClick={() => handleReorder(cert.id, certificates[idx + 1]?.id)}
                            aria-label={`Move ${cert.title} down`}
                            className="p-1 rounded hover:bg-white/10 text-slate-300 disabled:opacity-30"
                          >
                            <FaArrowDown className="w-2.5 h-2.5" />
                          </button>
                        </div>
                      </div>
                    </td>

                    <td className="py-3 px-3">
                      <div className="w-20 aspect-[16/11] rounded-lg bg-[#070d1f] border border-white/10 overflow-hidden flex items-center justify-center p-1">
                        {cert.image ? (
                          <img
                            src={cert.image}
                            alt={cert.title}
                            className="w-full h-full object-contain"
                          />
                        ) : (
                          <span className="font-cascadia text-[10px] text-amber-300 text-center leading-tight">
                            No file
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="py-3 px-3 min-w-[210px]">
                      <div className="font-semibold text-white">{cert.title}</div>
                      <div className="text-slate-300">{cert.issuer}</div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1 font-cascadia text-[10px]">
                        <span className="px-1.5 py-0.5 rounded bg-slate-800 text-cyan-200">
                          {cert.category}
                        </span>
                        {cert.verifyUrl && (
                          <a
                            href={cert.verifyUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-emerald-300 hover:underline"
                          >
                            <FaCheckCircle className="w-2.5 h-2.5" />
                            <span>Verify URL</span>
                            <FaExternalLinkAlt className="w-2 h-2" />
                          </a>
                        )}
                      </div>
                    </td>

                    <td className="py-3 px-3 font-cascadia text-[11px] text-slate-300">
                      <div>{cert.date}</div>
                      {cert.validUntil && (
                        <div className="text-slate-400">Exp: {cert.validUntil}</div>
                      )}
                      {cert.credentialId && (
                        <div className="text-cyan-200 truncate max-w-[150px]" title={cert.credentialId}>
                          ID: {cert.credentialId}
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-3">
                      <div className="flex flex-col items-start gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            const nextStatus = cert.status === 'draft' ? 'published' : 'draft';
                            await upsertCertificate({ ...cert, status: nextStatus });
                            onNotify?.({
                              type: 'success',
                              text: `"${cert.title}" set to ${nextStatus}.`
                            });
                          }}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-cascadia text-[11px] font-semibold ${
                            cert.status !== 'draft'
                              ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                              : 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                          }`}
                        >
                          {cert.status !== 'draft' ? (
                            <FaEye className="w-3 h-3" />
                          ) : (
                            <FaEyeSlash className="w-3 h-3" />
                          )}
                          <span>{cert.status !== 'draft' ? 'Published' : 'Draft'}</span>
                        </button>

                        {cert.missingFile ? (
                          <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-400/35 text-[10px] font-cascadia text-amber-200">
                            File belum ada
                          </span>
                        ) : cert.isCloudPersisted ? (
                          <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/35 text-[10px] font-cascadia text-emerald-300">
                            Cloud · Firestore
                          </span>
                        ) : cert.isLocalOnly ? (
                          <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-400/40 text-[10px] font-cascadia text-amber-200">
                            Local Only
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-slate-800 border border-white/10 text-[10px] font-cascadia text-slate-300">
                            Static Asset
                          </span>
                        )}

                        {cert.resolvedFileName && (
                          <span
                            className="font-cascadia text-[10px] text-slate-400 truncate max-w-[165px]"
                            title={`${cert.resolvedFolder}/${cert.resolvedFileName}`}
                          >
                            {cert.resolvedFolder}/{cert.resolvedFileName}
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="py-3 px-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditorError('');
                            setEditingCert({ ...cert, previewImage: cert.image || '' });
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#141f3d] border border-cyan-400/35 text-white hover:border-[#00ffdc]"
                        >
                          <FaEdit className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCert(cert)}
                          aria-label={`Delete ${cert.title}`}
                          className="p-2 rounded-lg bg-red-500/15 border border-red-400/35 text-red-200 hover:bg-red-500/25"
                        >
                          <FaTrash className="w-3 h-3" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-white/10 text-xs font-cascadia text-slate-300">
            <span>
              Page {page} of {totalPages} ({filtered.length} entries)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 rounded-lg bg-[#070d1f] border border-white/15 disabled:opacity-40"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1.5 rounded-lg bg-[#070d1f] border border-white/15 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Edit Certificate Metadata & Replace File Modal */}
      {editingCert && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-cert-heading"
          className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setEditingCert(null)}
        >
          <form
            noValidate
            onSubmit={handleSaveEditor}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl bg-[#0b1124] border border-cyan-400/35 shadow-2xl p-6 space-y-5"
          >
            <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
              <div>
                <p className="font-cascadia text-[11px] uppercase tracking-wider text-[#00ffdc]">
                  Edit Certificate
                </p>
                <h3 id="edit-cert-heading" className="text-lg font-bold text-white">
                  {editingCert.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingCert(null)}
                aria-label="Close certificate editor (Escape)"
                className="p-2 rounded-lg bg-red-500/15 border border-red-400/35 text-red-200"
              >
                <FaTimes />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 text-xs">
              <div className="md:col-span-5 space-y-3">
                <div className="aspect-[16/11] rounded-xl bg-[#070d1f] border border-white/15 overflow-hidden flex items-center justify-center p-2">
                  {editingCert.previewImage ? (
                    <img
                      src={editingCert.previewImage}
                      alt={editingCert.title}
                      style={{ objectPosition: editingCert.focalPoint || '50% 50%' }}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <span className="text-amber-300 font-cascadia">File belum ada</span>
                  )}
                </div>

                <label className="flex items-center justify-center gap-2 w-full py-2.5 px-3 rounded-xl bg-[#141f3d] border border-dashed border-cyan-400/45 text-cyan-100 cursor-pointer hover:border-[#00ffdc]">
                  <FaCloudUploadAlt className="text-base text-[#00ffdc]" />
                  <span>{replacingFile ? 'Processing file...' : 'Attach / Replace PDF or Image'}</span>
                  <input
                    type="file"
                    accept="application/pdf,image/jpeg,image/png,image/webp"
                    className="hidden"
                    disabled={replacingFile}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleReplaceFileInEditor(file);
                      e.target.value = '';
                    }}
                  />
                </label>

                <div className="space-y-1">
                  <span className="block font-cascadia text-[11px] text-slate-300">
                    Thumbnail Alignment
                  </span>
                  <div className="flex gap-1.5">
                    {FOCAL_PRESETS.map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => setEditingCert((prev) => ({ ...prev, focalPoint: p.value }))}
                        className={`px-2.5 py-1 rounded-lg border font-cascadia text-[11px] ${
                          editingCert.focalPoint === p.value
                            ? 'bg-[#00ffdc] text-[#060010] border-[#00ffdc] font-bold'
                            : 'bg-[#070d1f] text-slate-300 border-white/15'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="md:col-span-7 space-y-3">
                <div>
                  <label className="block font-cascadia text-slate-300 mb-1">Title *</label>
                  <input
                    type="text"
                    required
                    value={editingCert.title}
                    onChange={(e) => setEditingCert((p) => ({ ...p, title: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-[#070d1f] border border-white/15 text-white"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-cascadia text-slate-300 mb-1">Issuer *</label>
                    <input
                      type="text"
                      required
                      value={editingCert.issuer}
                      onChange={(e) => setEditingCert((p) => ({ ...p, issuer: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl bg-[#070d1f] border border-white/15 text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-cascadia text-slate-300 mb-1">Issue Date *</label>
                    <input
                      type="text"
                      required
                      value={editingCert.date}
                      onChange={(e) => setEditingCert((p) => ({ ...p, date: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl bg-[#070d1f] border border-white/15 text-white"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-cascadia text-slate-300 mb-1">Valid Until</label>
                    <input
                      type="text"
                      value={editingCert.validUntil || ''}
                      onChange={(e) => setEditingCert((p) => ({ ...p, validUntil: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl bg-[#070d1f] border border-white/15 text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-cascadia text-slate-300 mb-1">Credential ID</label>
                    <input
                      type="text"
                      value={editingCert.credentialId || ''}
                      onChange={(e) => setEditingCert((p) => ({ ...p, credentialId: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl bg-[#070d1f] border border-white/15 text-white"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-cascadia text-slate-300 mb-1">Verification URL</label>
                  <input
                    type="url"
                    value={editingCert.verifyUrl || ''}
                    onChange={(e) => setEditingCert((p) => ({ ...p, verifyUrl: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-[#070d1f] border border-white/15 text-white"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-cascadia text-slate-300 mb-1">Category</label>
                    <select
                      value={editingCert.category}
                      onChange={(e) => setEditingCert((p) => ({ ...p, category: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl bg-[#070d1f] border border-white/15 text-white"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-cascadia text-slate-300 mb-1">Status</label>
                    <select
                      value={editingCert.status || 'published'}
                      onChange={(e) => setEditingCert((p) => ({ ...p, status: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl bg-[#070d1f] border border-white/15 text-white"
                    >
                      <option value="published">Published</option>
                      <option value="draft">Draft</option>
                    </select>
                  </div>
                </div>
                <label className="inline-flex items-center gap-2 text-slate-200 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={Boolean(editingCert.featured)}
                    onChange={(e) => setEditingCert((p) => ({ ...p, featured: e.target.checked }))}
                  />
                  <FaStar className="text-[#00ffdc]" />
                  <span>Mark as Featured Credential</span>
                </label>
              </div>
            </div>

            {editorError && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-red-500/15 border border-red-400/40 text-xs text-red-200 flex items-center gap-2"
              >
                <FaExclamationTriangle className="flex-shrink-0" />
                <span>{editorError}</span>
              </div>
            )}

            <div className="flex justify-end gap-3 pt-4 border-t border-white/10">
              <button
                type="button"
                disabled={savingEditor}
                onClick={() => setEditingCert(null)}
                className="px-4 py-2 rounded-xl bg-[#070d1f] border border-white/15 text-xs text-slate-200 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={replacingFile || savingEditor}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#00ffdc] text-[#060010] font-bold text-xs hover:bg-cyan-300 disabled:opacity-50"
              >
                <FaCheck />
                <span>{savingEditor ? 'Saving...' : 'Save Certificate'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default AdminCertificatesPanel;

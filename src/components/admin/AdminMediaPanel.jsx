import React, { useEffect, useState, useMemo } from 'react';
import {
  FaCloudUploadAlt,
  FaExternalLinkAlt,
  FaFilePdf,
  FaImage,
  FaSearch,
  FaTrash
} from 'react-icons/fa';
import {
  buildMediaInventory,
  removeMediaBlob,
  uploadProjectCoverImage
} from '../../services/mediaService';
import { uploadNewCv } from '../../services/settingsService';
import { saveProjectsCuration } from '../../services/githubProjectsService';
import { upsertCertificate, prepareAndUploadCertificateAsset } from '../../services/certificatesService';

const AdminMediaPanel = ({
  projects,
  certificates,
  curation,
  settings,
  onNotify,
  onRequestConfirm
}) => {
  const [items, setItems] = useState([]);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [busyId, setBusyId] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      const list = await buildMediaInventory({ projects, certificates, settings });
      if (active) setItems(list);
    })();
    return () => {
      active = false;
    };
  }, [projects, certificates, settings]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        String(item.name).toLowerCase().includes(q) ||
        String(item.usedIn).toLowerCase().includes(q) ||
        String(item.mimeType).toLowerCase().includes(q)
      );
    });
  }, [items, search, categoryFilter]);

  const handleReplace = async (item, file) => {
    if (!file) return;
    setBusyId(item.id);
    try {
      if (item.category === 'CV Document') {
        await uploadNewCv(file);
        onNotify?.({ type: 'success', text: `Public CV replaced with ${file.name}.` });
      } else if (item.category === 'Project Cover' && item.repoKey) {
        const up = await uploadProjectCoverImage(item.repoKey, file);
        await saveProjectsCuration({
          ...curation,
          overrides: {
            ...(curation?.overrides || {}),
            [item.repoKey]: {
              ...(curation?.overrides?.[item.repoKey] || {}),
              image: up.imageUrl,
              coverLocalBlobId: up.localBlobId,
              coverStoragePath: up.storagePath
            }
          }
        });
        onNotify?.({ type: 'success', text: `Replaced cover for ${item.name} realtime.` });
      } else if (item.category === 'Certificate' && item.certId) {
        const target = certificates.find((c) => c.id === item.certId);
        if (target) {
          const up = await prepareAndUploadCertificateAsset(file);
          await upsertCertificate({
            ...target,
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
    } catch (err) {
      onNotify?.({ type: 'error', text: err?.message || 'Replace failed.' });
    } finally {
      setBusyId('');
    }
  };

  const handleDelete = (item) => {
    onRequestConfirm?.({
      title: 'Delete Media Reference',
      message: `Remove media "${item.name}" from "${item.usedIn}"?`,
      onConfirm: async () => {
        if (item.category === 'Project Cover' && item.repoKey) {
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
        } else if (item.localBlobId) {
          await removeMediaBlob(item.localBlobId, item.storagePath);
          setItems((prev) => prev.filter((x) => x.id !== item.id));
          onNotify?.({ type: 'info', text: `Removed asset ${item.name}.` });
        }
      }
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 bg-[#0b1124] border border-white/10 rounded-2xl p-4">
        <div>
          <h2 className="text-lg font-bold text-white">Media Library</h2>
          <p className="font-cascadia text-xs text-slate-300">
            Unified inventory for Certificates, Project Covers, and Public CV ({items.length} assets).
          </p>
        </div>

        <label className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl bg-[#141f3d] border border-cyan-400/40 text-xs font-semibold text-[#00ffdc] hover:border-[#00ffdc] cursor-pointer">
          <FaCloudUploadAlt className="text-sm" />
          <span>Upload / Replace CV (PDF)</span>
          <input
            type="file"
            accept="application/pdf"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                handleReplace({ id: 'media-site-cv', category: 'CV Document' }, file);
              }
              e.target.value = '';
            }}
          />
        </label>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="md:col-span-8 relative">
          <FaSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search filename, usage target, or MIME type..."
            aria-label="Search media assets"
            className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#0b1124] border border-white/15 text-xs sm:text-sm text-white placeholder-slate-400 focus:outline-none focus:border-[#00ffdc]"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          aria-label="Filter media by category"
          className="md:col-span-4 px-3 py-2.5 rounded-xl bg-[#0b1124] border border-white/15 text-xs sm:text-sm text-white"
        >
          <option value="all">All Asset Types</option>
          <option value="CV Document">CV Document</option>
          <option value="Project Cover">Project Covers</option>
          <option value="Certificate">Certificates</option>
        </select>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((item) => {
          const isPdfOnly = item.mimeType === 'application/pdf' && (!item.url || item.url.endsWith('.pdf') || item.url.startsWith('data:application/pdf'));
          return (
            <div
              key={item.id}
              className="rounded-2xl bg-[#0b1124] border border-white/10 overflow-hidden flex flex-col"
            >
              <div className="aspect-[16/10] bg-[#070d1f] border-b border-white/10 flex items-center justify-center overflow-hidden p-2">
                {isPdfOnly ? (
                  <div className="flex flex-col items-center gap-2 text-cyan-200">
                    <FaFilePdf className="text-3xl" />
                    <span className="font-cascadia text-[11px]">PDF Document</span>
                  </div>
                ) : item.url ? (
                  <img
                    src={item.url}
                    alt={item.name}
                    className={`w-full h-full ${
                      item.category === 'Project Cover' ? 'object-cover rounded-lg' : 'object-contain'
                    }`}
                  />
                ) : (
                  <FaImage className="text-2xl text-slate-500" />
                )}
              </div>

              <div className="p-4 flex flex-col flex-1 gap-2 text-xs">
                <div className="flex items-center justify-between gap-2 font-cascadia text-[10px]">
                  <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-400/35 text-cyan-200">
                    {item.category}
                  </span>
                  <span className="text-slate-400">
                    {item.size ? `${(item.size / 1024).toFixed(1)} KB` : item.mimeType}
                  </span>
                </div>

                <p className="font-bold text-white line-clamp-1" title={item.name}>
                  {item.name}
                </p>
                <p className="text-slate-300 text-[11px] line-clamp-1">Used in: {item.usedIn}</p>

                <div className="mt-auto pt-3 border-t border-white/10 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#141f3d] border border-cyan-400/35 text-[11px] font-semibold text-white hover:border-[#00ffdc] cursor-pointer">
                      <FaCloudUploadAlt className="w-3 h-3 text-[#00ffdc]" />
                      <span>{busyId === item.id ? 'Saving...' : 'Replace'}</span>
                      <input
                        type="file"
                        accept={
                          item.category === 'CV Document'
                            ? 'application/pdf'
                            : item.category === 'Project Cover'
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

                  {item.canDelete && (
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
    </div>
  );
};

export default AdminMediaPanel;

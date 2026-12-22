import React, { useState, useMemo, useEffect } from 'react';
import {
  FaArrowDown,
  FaArrowUp,
  FaCheck,
  FaCloudUploadAlt,
  FaEdit,
  FaExternalLinkAlt,
  FaEye,
  FaEyeSlash,
  FaGithub,
  FaGripVertical,
  FaImage,
  FaSearch,
  FaStar,
  FaSyncAlt,
  FaTimes,
  FaTrash
} from 'react-icons/fa';
import {
  saveProjectsCuration,
  buildMergedProjects,
  formatGitHubSyncWib
} from '../../services/githubProjectsService';
import { uploadProjectCoverImage, resolveImageSource, removeMediaBlob } from '../../services/mediaService';
import { logActivity } from '../../services/activityService';

const FOCAL_PRESETS = [
  { label: 'Top', value: '50% 15%' },
  { label: 'Center', value: '50% 50%' },
  { label: 'Bottom', value: '50% 85%' },
  { label: 'Left', value: '20% 50%' },
  { label: 'Right', value: '80% 50%' }
];

function formatSyncTime(iso) {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Never';
  try {
    return `${d.toLocaleString('en-GB', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).replace(',', '')} WIB`;
  } catch {
    return iso;
  }
}

const AdminProjectsPanel = ({
  githubRepos,
  curation,
  syncMeta,
  onSyncNow,
  onNotify,
  onRequestConfirm
}) => {
  const [search, setSearch] = useState('');
  const [langFilter, setLangFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [draggedKey, setDraggedKey] = useState(null);
  const [editingKey, setEditingKey] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [coverUploading, setCoverUploading] = useState(false);
  const [coverProgress, setCoverProgress] = useState(0);
  const [resolvedCovers, setResolvedCovers] = useState({});
  const [brokenCoverKeys, setBrokenCoverKeys] = useState({});
  const [saving, setSaving] = useState(false);

  const PAGE_SIZE = 10;

  const mergedProjects = useMemo(
    () => buildMergedProjects(githubRepos, curation),
    [githubRepos, curation]
  );

  // Hydrate local-blob project covers for preview inside Admin
  useEffect(() => {
    let active = true;
    (async () => {
      const next = {};
      for (const p of mergedProjects) {
        if (
          p.image &&
          (String(p.image).startsWith('local-blob:') ||
            String(p.image).startsWith('firestore-file:'))
        ) {
          next[p.repoKey] = await resolveImageSource(p.image);
        }
      }
      if (active) setResolvedCovers(next);
    })();
    return () => {
      active = false;
    };
  }, [mergedProjects]);

  useEffect(() => {
    if (!editingKey) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setEditingKey(null);
        setEditForm(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editingKey]);

  const languages = useMemo(() => {
    const set = new Set();
    mergedProjects.forEach((p) => {
      if (p.language) set.add(p.language);
    });
    return Array.from(set).sort();
  }, [mergedProjects]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mergedProjects.filter((p) => {
      if (langFilter !== 'all' && p.language !== langFilter) return false;
      if (statusFilter === 'visible' && !p.visible) return false;
      if (statusFilter === 'hidden' && p.visible) return false;
      if (statusFilter === 'featured' && !p.featured) return false;
      if (!q) return true;
      return (
        String(p.title).toLowerCase().includes(q) ||
        String(p.repoKey).toLowerCase().includes(q) ||
        String(p.description).toLowerCase().includes(q) ||
        (p.tech || []).some((t) => String(t).toLowerCase().includes(q)) ||
        (p.topics || []).some((t) => String(t).toLowerCase().includes(q))
      );
    });
  }, [mergedProjects, search, langFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const persistOverride = async (repoKey, patch, actionLabel) => {
    setSaving(true);
    try {
      const nextOverrides = {
        ...(curation?.overrides || {}),
        [repoKey]: {
          ...(curation?.overrides?.[repoKey] || {}),
          ...patch
        }
      };
      const res = await saveProjectsCuration({
        ...curation,
        overrides: nextOverrides
      });
      await logActivity({
        type: 'project',
        action: actionLabel || 'Updated project curation',
        target: repoKey,
        detail: res.savedToFirestore ? 'Synced to Firestore' : 'Synced live to local cache'
      });
      onNotify?.({ type: 'success', text: `${actionLabel || 'Saved'}: ${repoKey}` });
    } catch (err) {
      onNotify?.({ type: 'error', text: err?.message || 'Failed to save project curation.' });
    } finally {
      setSaving(false);
    }
  };

  const handleReorder = async (sourceKey, targetKey) => {
    if (!sourceKey || !targetKey || sourceKey === targetKey) return;
    const orderedKeys = mergedProjects.map((p) => p.repoKey);
    const fromIdx = orderedKeys.indexOf(sourceKey);
    const toIdx = orderedKeys.indexOf(targetKey);
    if (fromIdx < 0 || toIdx < 0) return;

    orderedKeys.splice(fromIdx, 1);
    orderedKeys.splice(toIdx, 0, sourceKey);

    const nextOverrides = { ...(curation?.overrides || {}) };
    orderedKeys.forEach((key, idx) => {
      nextOverrides[key] = {
        ...(nextOverrides[key] || {}),
        order: idx
      };
    });

    await saveProjectsCuration({ ...curation, overrides: nextOverrides });
    await logActivity({
      type: 'project',
      action: 'Reordered projects',
      target: sourceKey,
      detail: `Moved to position #${toIdx + 1}`
    });
    onNotify?.({ type: 'success', text: `Updated display order for ${sourceKey}.` });
  };

  const openEditor = (proj) => {
    setEditingKey(proj.repoKey);
    setEditForm({
      repoKey: proj.repoKey,
      title: proj.title || '',
      subtitle: proj.subtitle || '',
      period: proj.period || '',
      organization: proj.organization || '',
      metricSummary: proj.metricSummary || '',
      description: proj.description || '',
      problem: proj.problem || '',
      role: proj.role || '',
      techText: (proj.tech || []).join(', '),
      liveUrl: proj.liveUrl || '',
      hideHomepage: Boolean(curation?.overrides?.[proj.repoKey]?.hideHomepage),
      honestNote: proj.honestNote || '',
      image: proj.image || '',
      previewImage: resolvedCovers[proj.repoKey] || proj.image || '',
      coverFocalPoint: proj.coverFocalPoint || '50% 50%',
      coverLocalBlobId: proj.coverLocalBlobId || '',
      coverStoragePath: proj.coverStoragePath || '',
      visible: proj.visible,
      featured: proj.featured
    });
  };

  const handleCoverUpload = async (file) => {
    if (!file || !editForm) return;
    setCoverUploading(true);
    setCoverProgress(10);
    try {
      const uploaded = await uploadProjectCoverImage(editForm.repoKey, file, (pct) =>
        setCoverProgress(pct)
      );
      setEditForm((prev) => ({
        ...prev,
        image: uploaded.imageUrl,
        previewImage: uploaded.previewDataUrl,
        coverLocalBlobId: uploaded.localBlobId,
        coverStoragePath: uploaded.storagePath
      }));
      onNotify?.({
        type: 'success',
        text: `Cover uploaded for ${editForm.title || editForm.repoKey}. Click Save Changes to publish.`
      });
    } catch (err) {
      onNotify?.({ type: 'error', text: err?.message || 'Cover upload failed.' });
    } finally {
      setCoverUploading(false);
    }
  };

  const handleRemoveCover = () => {
    if (!editForm) return;
    const prevSnapshot = {
      image: editForm.image,
      previewImage: editForm.previewImage,
      coverLocalBlobId: editForm.coverLocalBlobId,
      coverStoragePath: editForm.coverStoragePath
    };
    onRequestConfirm?.({
      title: 'Remove Project Cover',
      message: `Remove the cover image from "${editForm.title}"?`,
      onConfirm: () => {
        setEditForm((prev) => ({
          ...prev,
          image: '',
          previewImage: '',
          coverLocalBlobId: '',
          coverStoragePath: ''
        }));
        onNotify?.({
          type: 'info',
          text: 'Cover removed from draft editor.',
          undo: () =>
            setEditForm((prev) => (prev ? { ...prev, ...prevSnapshot } : prev)),
          onUndoExpire: () =>
            removeMediaBlob(prevSnapshot.coverLocalBlobId, prevSnapshot.coverStoragePath)
        });
      }
    });
  };

  const handleSaveEditor = async (e) => {
    e.preventDefault();
    if (!editForm) return;
    const techArray = editForm.techText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    await persistOverride(
      editForm.repoKey,
      {
        title: editForm.title.trim(),
        subtitle: editForm.subtitle.trim(),
        period: editForm.period.trim(),
        organization: editForm.organization.trim(),
        metricSummary: editForm.metricSummary.trim(),
        description: editForm.description.trim(),
        problem: editForm.problem.trim(),
        role: editForm.role.trim(),
        tech: techArray,
        liveUrl: editForm.liveUrl.trim(),
        hideHomepage: editForm.hideHomepage || !editForm.liveUrl.trim(),
        honestNote: editForm.honestNote.trim(),
        image: editForm.image,
        coverFocalPoint: editForm.coverFocalPoint,
        coverLocalBlobId: editForm.coverLocalBlobId,
        coverStoragePath: editForm.coverStoragePath,
        visible: editForm.visible,
        featured: editForm.featured
      },
      'Updated project override & cover'
    );
    setEditingKey(null);
    setEditForm(null);
  };

  return (
    <div className="space-y-5">
      {/* Header Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-[#0b1124] border border-white/10 rounded-2xl p-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-lg font-bold text-white">Projects GitHub &amp; Curation</h2>
            <span className="font-cascadia text-[11px] px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-400/35 text-cyan-200">
              {mergedProjects.filter((p) => p.visible && p.category === 'Web/Apps').length} Web/Apps + {mergedProjects.filter((p) => p.visible && p.category === '3D Design').length} 3D ({mergedProjects.filter((p) => p.visible).length} visible / {mergedProjects.length} total)
            </span>
          </div>
          <p data-projects-github-sync="true" className="text-xs font-cascadia text-slate-300">
            Last synced: {formatGitHubSyncWib(syncMeta.lastSyncedAt)} · Overrides and uploaded covers are never overwritten by GitHub sync.
          </p>
        </div>

        <button
          type="button"
          onClick={onSyncNow}
          disabled={syncMeta.loading}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl bg-[#00ffdc] text-[#060010] font-bold text-xs hover:bg-cyan-300 disabled:opacity-50 transition-colors"
        >
          <FaSyncAlt className={syncMeta.loading ? 'animate-spin' : ''} aria-hidden="true" />
          <span>{syncMeta.loading ? 'Syncing GitHub...' : 'Sync Now'}</span>
        </button>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="md:col-span-6 relative">
          <FaSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search repo, title, tech, or topic..."
            aria-label="Search GitHub projects"
            className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#0b1124] border border-white/15 text-xs sm:text-sm text-white placeholder-slate-400 focus:outline-none focus:border-[#00ffdc]"
          />
        </div>

        <select
          value={langFilter}
          onChange={(e) => {
            setLangFilter(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by language"
          className="md:col-span-3 px-3 py-2.5 rounded-xl bg-[#0b1124] border border-white/15 text-xs sm:text-sm text-white focus:outline-none focus:border-[#00ffdc]"
        >
          <option value="all">All Languages</option>
          {languages.map((lang) => (
            <option key={lang} value={lang}>
              {lang}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by status"
          className="md:col-span-3 px-3 py-2.5 rounded-xl bg-[#0b1124] border border-white/15 text-xs sm:text-sm text-white focus:outline-none focus:border-[#00ffdc]"
        >
          <option value="all">All Status</option>
          <option value="visible">Visible on Public</option>
          <option value="hidden">Hidden</option>
          <option value="featured">Featured Only</option>
        </select>
      </div>

      {/* Projects Table */}
      <div className="rounded-2xl bg-[#0b1124] border border-white/10 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-white/10 bg-[#080d1e] font-cascadia text-[11px] uppercase tracking-wider text-slate-300">
                <th className="py-3 px-3 w-16">Order</th>
                <th className="py-3 px-3 w-28">Cover</th>
                <th className="py-3 px-3">Project / Repo</th>
                <th className="py-3 px-3">Language</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {paged.map((proj) => {
                const globalIndex = mergedProjects.findIndex((m) => m.repoKey === proj.repoKey);
                const previewSrc = resolvedCovers[proj.repoKey] || proj.image;
                return (
                  <tr
                    key={proj.id}
                    draggable
                    onDragStart={() => setDraggedKey(proj.repoKey)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      handleReorder(draggedKey, proj.repoKey);
                      setDraggedKey(null);
                    }}
                    className={`hover:bg-white/[0.03] transition-colors ${
                      draggedKey === proj.repoKey ? 'opacity-50' : ''
                    }`}
                  >
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-1">
                        <FaGripVertical className="text-slate-500 cursor-grab" aria-hidden="true" />
                        <div className="flex flex-col gap-0.5">
                          <button
                            type="button"
                            disabled={globalIndex <= 0}
                            onClick={() =>
                              handleReorder(proj.repoKey, mergedProjects[globalIndex - 1]?.repoKey)
                            }
                            aria-label={`Move ${proj.title} up`}
                            className="p-1 rounded hover:bg-white/10 text-slate-300 disabled:opacity-30"
                          >
                            <FaArrowUp className="w-2.5 h-2.5" />
                          </button>
                          <button
                            type="button"
                            disabled={globalIndex >= mergedProjects.length - 1}
                            onClick={() =>
                              handleReorder(proj.repoKey, mergedProjects[globalIndex + 1]?.repoKey)
                            }
                            aria-label={`Move ${proj.title} down`}
                            className="p-1 rounded hover:bg-white/10 text-slate-300 disabled:opacity-30"
                          >
                            <FaArrowDown className="w-2.5 h-2.5" />
                          </button>
                        </div>
                      </div>
                    </td>

                    <td className="py-3 px-3">
                      <div className="w-24 aspect-[16/10] rounded-lg overflow-hidden bg-[#070d1f] border border-white/10 flex items-center justify-center relative">
                        {previewSrc && !brokenCoverKeys[proj.repoKey] ? (
                          <img
                            src={previewSrc}
                            alt={proj.title}
                            style={{ objectPosition: proj.coverFocalPoint || '50% 50%' }}
                            onError={() =>
                              setBrokenCoverKeys((prev) => ({ ...prev, [proj.repoKey]: true }))
                            }
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center bg-[radial-gradient(circle_at_top,#122449,#070d1f)] px-1 text-center">
                            <span className="font-cascadia text-[9px] font-bold uppercase tracking-wider text-[#00ffdc] truncate max-w-full">
                              {proj.coverCode || proj.language || 'REPO'}
                            </span>
                            <span className="font-cascadia text-[8px] text-slate-400">
                              Auto Cover
                            </span>
                          </div>
                        )}
                      </div>
                    </td>

                    <td className="py-3 px-3 min-w-[200px]">
                      <div className="font-semibold text-white">{proj.title}</div>
                      <div className="font-cascadia text-[11px] text-slate-400">
                        {proj.isManual ? 'Manual entry' : `github.com/nadhil13/${proj.repoKey}`}
                      </div>
                      {proj.metricSummary && (
                        <div className="font-cascadia text-[11px] text-[#00ffdc] mt-0.5">
                          {proj.metricSummary}
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-3 font-cascadia text-xs text-slate-200">
                      {proj.language || (proj.tech?.[0] || 'Manual')}
                    </td>

                    <td className="py-3 px-3">
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() =>
                            persistOverride(
                              proj.repoKey,
                              { visible: !proj.visible },
                              proj.visible ? 'Hid project' : 'Published project'
                            )
                          }
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-cascadia font-semibold ${
                            proj.visible
                              ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                              : 'bg-slate-800 border-slate-700 text-slate-300'
                          }`}
                        >
                          {proj.visible ? <FaEye className="w-3 h-3" /> : <FaEyeSlash className="w-3 h-3" />}
                          <span>{proj.visible ? 'Visible' : 'Hidden'}</span>
                        </button>

                        <button
                          type="button"
                          disabled={saving}
                          onClick={() =>
                            persistOverride(
                              proj.repoKey,
                              { featured: !proj.featured },
                              proj.featured ? 'Removed Featured flag' : 'Marked Featured'
                            )
                          }
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-cascadia font-semibold ${
                            proj.featured
                              ? 'bg-cyan-500/20 border-cyan-400/50 text-[#00ffdc]'
                              : 'bg-[#070d1f] border-white/10 text-slate-400 hover:text-white'
                          }`}
                        >
                          <FaStar className="w-2.5 h-2.5" />
                          <span>Featured</span>
                        </button>
                      </div>
                    </td>

                    <td className="py-3 px-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {proj.html_url && (
                          <a
                            href={proj.html_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Open ${proj.repoKey} on GitHub`}
                            className="p-2 rounded-lg bg-[#070d1f] border border-white/10 text-slate-300 hover:border-[#00ffdc] hover:text-[#00ffdc]"
                          >
                            <FaGithub className="w-3.5 h-3.5" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditor(proj)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#141f3d] border border-cyan-400/35 text-xs font-semibold text-white hover:border-[#00ffdc] hover:text-[#00ffdc]"
                        >
                          <FaEdit className="w-3 h-3" />
                          <span>Edit / Cover</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-white/10 text-xs font-cascadia text-slate-300">
            <span>
              Page {page} of {totalPages} ({filtered.length} projects)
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

      {/* Override & Cover Upload Editor Modal */}
      {editingKey && editForm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-project-title"
          className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => {
            setEditingKey(null);
            setEditForm(null);
          }}
        >
          <form
            onSubmit={handleSaveEditor}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-2xl bg-[#0b1124] border border-cyan-400/35 shadow-2xl p-6 space-y-5"
          >
            <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
              <div>
                <p className="font-cascadia text-[11px] uppercase tracking-wider text-[#00ffdc]">
                  Project Override · {editForm.repoKey}
                </p>
                <h3 id="edit-project-title" className="text-lg font-bold text-white">
                  Edit Metadata &amp; Cover Image
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingKey(null);
                  setEditForm(null);
                }}
                aria-label="Close project editor (Escape)"
                className="p-2 rounded-lg bg-red-500/15 border border-red-400/35 text-red-200 hover:bg-red-500/25"
              >
                <FaTimes />
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left: Live 16:10 Card Cover Preview + Upload + Focal Point */}
              <div className="lg:col-span-5 space-y-4">
                <p className="font-cascadia text-xs font-semibold text-cyan-200">
                  Live 16:10 Cover Preview
                </p>
                <div className="rounded-2xl overflow-hidden bg-[#070d1f] border border-white/15">
                  <div className="aspect-[16/10] w-full overflow-hidden bg-[#060010] relative">
                    {editForm.previewImage ? (
                      <img
                        src={editForm.previewImage}
                        alt={editForm.title}
                        style={{ objectPosition: editForm.coverFocalPoint || '50% 50%' }}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 text-xs gap-2">
                        <FaImage className="text-2xl" />
                        <span>No cover uploaded</span>
                      </div>
                    )}
                  </div>
                  <div className="p-3.5 space-y-1">
                    <div className="text-sm font-bold text-white truncate">{editForm.title}</div>
                    {editForm.metricSummary && (
                      <div className="font-cascadia text-[11px] text-[#00ffdc]">
                        {editForm.metricSummary}
                      </div>
                    )}
                    <p className="text-xs text-slate-300 line-clamp-2">{editForm.description}</p>
                  </div>
                </div>

                {/* Upload Cover */}
                <div className="space-y-2.5">
                  <label className="flex items-center justify-center gap-2 w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#141f3d] border border-dashed border-cyan-400/45 text-xs font-semibold text-cyan-100 hover:border-[#00ffdc] cursor-pointer">
                    <FaCloudUploadAlt className="text-base text-[#00ffdc]" />
                    <span>
                      {coverUploading
                        ? `Uploading (${coverProgress}%)...`
                        : editForm.previewImage
                          ? 'Replace Cover Image (JPG/PNG/WebP)'
                          : 'Upload Cover Image (JPG/PNG/WebP)'}
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      disabled={coverUploading}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleCoverUpload(file);
                        e.target.value = '';
                      }}
                    />
                  </label>

                  {editForm.previewImage && (
                    <div className="space-y-2">
                      <span className="block font-cascadia text-[11px] text-slate-300">
                        Cover Crop / Focal Point ({editForm.coverFocalPoint})
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {FOCAL_PRESETS.map((preset) => (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() =>
                              setEditForm((prev) => ({ ...prev, coverFocalPoint: preset.value }))
                            }
                            className={`px-2.5 py-1 rounded-lg border text-[11px] font-cascadia ${
                              editForm.coverFocalPoint === preset.value
                                ? 'bg-[#00ffdc] text-[#060010] border-[#00ffdc] font-bold'
                                : 'bg-[#070d1f] text-slate-300 border-white/15 hover:border-cyan-400/40'
                            }`}
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>

                      <button
                        type="button"
                        onClick={handleRemoveCover}
                        className="inline-flex items-center gap-1.5 text-xs text-red-300 hover:text-red-200 pt-1"
                      >
                        <FaTrash className="w-3 h-3" />
                        <span>Remove Cover</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Right: Metadata Fields */}
              <div className="lg:col-span-7 space-y-3.5 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-cascadia text-slate-300 mb-1">Display Title</label>
                    <input
                      type="text"
                      value={editForm.title}
                      onChange={(e) => setEditForm((p) => ({ ...p, title: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl bg-[#070d1f] border border-white/15 text-white focus:outline-none focus:border-[#00ffdc]"
                      required
                    />
                  </div>
                  <div>
                    <label className="block font-cascadia text-slate-300 mb-1">Period / Year</label>
                    <input
                      type="text"
                      value={editForm.period}
                      onChange={(e) => setEditForm((p) => ({ ...p, period: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl bg-[#070d1f] border border-white/15 text-white focus:outline-none focus:border-[#00ffdc]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-cascadia text-slate-300 mb-1">
                      Metric Strip (1-line card summary)
                    </label>
                    <input
                      type="text"
                      value={editForm.metricSummary}
                      onChange={(e) => setEditForm((p) => ({ ...p, metricSummary: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl bg-[#070d1f] border border-white/15 text-white focus:outline-none focus:border-[#00ffdc]"
                    />
                  </div>
                  <div>
                    <label className="block font-cascadia text-slate-300 mb-1">
                      Live URL (leave blank if none)
                    </label>
                    <input
                      type="url"
                      placeholder="https://..."
                      value={editForm.liveUrl}
                      onChange={(e) => setEditForm((p) => ({ ...p, liveUrl: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl bg-[#070d1f] border border-white/15 text-white focus:outline-none focus:border-[#00ffdc]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-cascadia text-slate-300 mb-1">
                    Card Description (max 2 lines on card)
                  </label>
                  <textarea
                    rows={2}
                    value={editForm.description}
                    onChange={(e) => setEditForm((p) => ({ ...p, description: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-[#070d1f] border border-white/15 text-white focus:outline-none focus:border-[#00ffdc]"
                  />
                </div>

                <div>
                  <label className="block font-cascadia text-slate-300 mb-1">
                    Technologies (comma separated)
                  </label>
                  <input
                    type="text"
                    value={editForm.techText}
                    onChange={(e) => setEditForm((p) => ({ ...p, techText: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-[#070d1f] border border-white/15 text-white focus:outline-none focus:border-[#00ffdc]"
                  />
                </div>

                <div>
                  <label className="block font-cascadia text-slate-300 mb-1">Problem Statement</label>
                  <textarea
                    rows={2}
                    value={editForm.problem}
                    onChange={(e) => setEditForm((p) => ({ ...p, problem: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-[#070d1f] border border-white/15 text-white focus:outline-none focus:border-[#00ffdc]"
                  />
                </div>

                <div>
                  <label className="block font-cascadia text-slate-300 mb-1">My Role</label>
                  <textarea
                    rows={2}
                    value={editForm.role}
                    onChange={(e) => setEditForm((p) => ({ ...p, role: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-[#070d1f] border border-white/15 text-white focus:outline-none focus:border-[#00ffdc]"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-4 pt-1">
                  <label className="inline-flex items-center gap-2 text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editForm.visible}
                      onChange={(e) => setEditForm((p) => ({ ...p, visible: e.target.checked }))}
                      className="rounded border-white/20"
                    />
                    <span>Visible on Public Showcase</span>
                  </label>
                  <label className="inline-flex items-center gap-2 text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editForm.featured}
                      onChange={(e) => setEditForm((p) => ({ ...p, featured: e.target.checked }))}
                      className="rounded border-white/20"
                    />
                    <span>Featured Project</span>
                  </label>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-white/10">
              <button
                type="button"
                onClick={() => {
                  setEditingKey(null);
                  setEditForm(null);
                }}
                className="px-4 py-2.5 rounded-xl bg-[#070d1f] border border-white/15 text-xs font-semibold text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || coverUploading}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#00ffdc] text-[#060010] font-bold text-xs hover:bg-cyan-300 disabled:opacity-50"
              >
                <FaCheck />
                <span>Save &amp; Publish Realtime</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default AdminProjectsPanel;

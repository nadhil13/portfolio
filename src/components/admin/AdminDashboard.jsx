import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  FaArchive,
  FaBars,
  FaCertificate,
  FaCheck,
  FaCheckCircle,
  FaClock,
  FaCloudUploadAlt,
  FaCog,
  FaComments,
  FaDownload,
  FaEnvelope,
  FaEnvelopeOpen,
  FaExternalLinkAlt,
  FaEye,
  FaEyeSlash,
  FaGithub,
  FaHistory,
  FaHome,
  FaInbox,
  FaPhotoVideo,
  FaSearch,
  FaShieldAlt,
  FaSignOutAlt,
  FaSyncAlt,
  FaTachometerAlt,
  FaTimes,
  FaTrash,
  FaUndo
} from 'react-icons/fa';
import { useAdmin } from '../../contexts/AdminContext';
import AdminLogin from '../AdminLogin';
import AdminProjectsPanel from './AdminProjectsPanel';
import AdminCertificatesPanel from './AdminCertificatesPanel';
import AdminMediaPanel from './AdminMediaPanel';
import {
  fetchSyncedGitHubRepos,
  subscribeProjectsCuration,
  subscribeGitHubSyncMeta,
  formatGitHubSyncWib,
  pickNewerIso,
  buildMergedProjects
} from '../../services/githubProjectsService';
import {
  subscribeCertificates,
  migrateLocalCertificatesToCloud
} from '../../services/certificatesService';
import { subscribeFirestoreFiles } from '../../services/firestoreFileStore';
import {
  subscribeInquiries,
  updateInquiry,
  deleteInquiry,
  restoreInquiry,
  exportInquiriesToCsv
} from '../../services/inquiriesService';
import {
  subscribeComments,
  getCachedComments,
  moderateComment
} from '../../services/commentsService';
import { subscribeActivity } from '../../services/activityService';
import {
  subscribeSiteSettings,
  saveSiteSettings,
  uploadNewCv,
  DEFAULT_SITE_SETTINGS,
  normalizeHighlights
} from '../../services/settingsService';

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', icon: FaTachometerAlt },
  { id: 'inbox', label: 'Inbox', icon: FaInbox },
  { id: 'comments', label: 'Comments', icon: FaComments },
  { id: 'projects', label: 'Projects GitHub', icon: FaGithub },
  { id: 'certificates', label: 'Certificates', icon: FaCertificate },
  { id: 'media', label: 'Folder Upload', icon: FaPhotoVideo },
  { id: 'activity', label: 'Activity', icon: FaHistory },
  { id: 'settings', label: 'Settings', icon: FaCog }
];

function formatWib(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  try {
    return `${d.toLocaleString('en-GB', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).replace(',', '')} WIB`;
  } catch {
    return iso;
  }
}

function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'V';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

const AdminDashboard = ({ onExitToPublic }) => {
  const {
    isAuthenticated,
    isLoading,
    adminUser,
    authMode,
    logout,
    sendVerificationEmail,
    refreshVerificationStatus
  } = useAdmin();

  const [activeTab, setActiveTab] = useState('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState('');
  const [verifyingBusy, setVerifyingBusy] = useState(false);
  const [verifyFeedback, setVerifyFeedback] = useState('');
  const [migratingCloud, setMigratingCloud] = useState(false);

  // Live datasets
  const [githubRepos, setGithubRepos] = useState([]);
  const [curation, setCuration] = useState(null);
  const [syncMeta, setSyncMeta] = useState({ loading: false, lastSyncedAt: null, stale: false });
  const [certificates, setCertificates] = useState([]);
  const [cloudFiles, setCloudFiles] = useState([]);
  const [inquiries, setInquiries] = useState([]);
  const [comments, setComments] = useState(() => getCachedComments({ includeHidden: true }) || []);
  const [commentsLoaded, setCommentsLoaded] = useState(() => {
    const cached = getCachedComments({ includeHidden: true });
    return Array.isArray(cached) && cached.length > 0;
  });
  const [activity, setActivity] = useState([]);
  const [settings, setSettings] = useState(DEFAULT_SITE_SETTINGS);

  // Inbox filters & selection
  const [inboxSearch, setInboxSearch] = useState('');
  const [inboxFilter, setInboxFilter] = useState('active'); // active | unread | archived | all
  const [inboxPage, setInboxPage] = useState(1);
  const [selectedInquiryId, setSelectedInquiryId] = useState(null);

  // Comments filters & bulk selection
  const [commentSearch, setCommentSearch] = useState('');
  const [commentFilter, setCommentFilter] = useState('all'); // all | approved | pending | hidden
  const [commentPage, setCommentPage] = useState(1);
  const [selectedCommentIds, setSelectedCommentIds] = useState(new Set());

  // Activity filter
  const [activityFilter, setActivityFilter] = useState('all');
  const [activityPage, setActivityPage] = useState(1);

  // Settings local draft
  const [settingsDraft, setSettingsDraft] = useState(DEFAULT_SITE_SETTINGS);
  const [cvUploadPct, setCvUploadPct] = useState(0);
  const [cvUploading, setCvUploading] = useState(false);

  // Global Confirm dialog & Undo toast
  const [confirmState, setConfirmState] = useState(null);
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);
  const undoExpireRef = useRef(null);

  const notify = useCallback((payload) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    if (undoExpireRef.current) {
      undoExpireRef.current();
      undoExpireRef.current = null;
    }

    setToast(payload);
    if (payload?.onUndoExpire) {
      undoExpireRef.current = payload.onUndoExpire;
    }

    toastTimerRef.current = setTimeout(() => {
      setToast(null);
      if (undoExpireRef.current) {
        undoExpireRef.current();
        undoExpireRef.current = null;
      }
    }, payload?.undo ? 8000 : 4200);
  }, []);

  const handleUndoClick = async () => {
    if (!toast?.undo) return;
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    undoExpireRef.current = null; // Prevent storage cleanup
    const fn = toast.undo;
    setToast(null);
    await fn();
  };

  const runGitHubSync = useCallback(async (force = false) => {
    setSyncMeta((prev) => ({ ...prev, loading: true }));
    const res = await fetchSyncedGitHubRepos({ force });
    setGithubRepos(Array.isArray(res.repos) ? res.repos : []);
    setSyncMeta((prev) => ({
      loading: false,
      stale: Boolean(res.stale),
      lastSyncedAt: force
        ? res.lastSyncedAt || new Date().toISOString()
        : pickNewerIso(prev.lastSyncedAt, res.lastSyncedAt)
    }));
    if (force) {
      notify({
        type: res.ok ? 'success' : 'error',
        text: res.ok
          ? `Synced ${res.repos?.length || 0} public GitHub repositories.`
          : 'GitHub sync failed; showing cached repositories.'
      });
    }
  }, [notify]);

  // Subscribe to all realtime collections ONLY while authenticated
  useEffect(() => {
    if (!isAuthenticated) return undefined;
    runGitHubSync(false);
    const unsubs = [
      subscribeProjectsCuration(setCuration),
      subscribeGitHubSyncMeta((meta) => {
        if (Array.isArray(meta.repos) && meta.repos.length > 0) {
          setGithubRepos(meta.repos);
        }
        setSyncMeta((prev) => ({
          ...prev,
          stale: meta.stale,
          lastSyncedAt: pickNewerIso(prev.lastSyncedAt, meta.lastSyncedAt)
        }));
      }),
      subscribeCertificates({ includeDrafts: true, onUpdate: setCertificates }),
      subscribeFirestoreFiles(setCloudFiles),
      subscribeInquiries(setInquiries),
      subscribeComments({
        includeHidden: true,
        onUpdate: (list) => {
          setComments(list);
          setCommentsLoaded(true);
        },
        onError: () => {
          setCommentsLoaded(true);
        }
      }),
      subscribeActivity(setActivity),
      subscribeSiteSettings((next) => {
        setSettings(next);
        setSettingsDraft(next);
      })
    ];
    return () => unsubs.forEach((fn) => fn && fn());
  }, [isAuthenticated, runGitHubSync]);

  // Keyboard shortcuts: Ctrl+K for command palette, Escape closes overlays
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        if (confirmState) setConfirmState(null);
        else if (paletteOpen) setPaletteOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmState, paletteOpen]);

  const mergedProjects = useMemo(
    () => buildMergedProjects(githubRepos, curation),
    [githubRepos, curation]
  );

  // Detect exact duplicate comments (normalized name + message) purely for safe owner review (never auto-deleted)
  const duplicateCommentMap = useMemo(() => {
    const counts = new Map();
    const keyById = new Map();
    comments.forEach((c) => {
      const key = `${String(c.name || '').trim().toLowerCase()}::${String(c.message || '')
        .trim()
        .replace(/\s+/g, ' ')
        .toLowerCase()}`;
      keyById.set(c.id, key);
      counts.set(key, (counts.get(key) || 0) + 1);
    });
    const dupMap = new Map();
    comments.forEach((c) => {
      const key = keyById.get(c.id);
      const count = counts.get(key) || 0;
      if (count > 1) {
        dupMap.set(c.id, count);
      }
    });
    return dupMap;
  }, [comments]);

  // Overview real counts aligned 1-to-1 with public portfolio metrics
  const overviewStats = useMemo(() => {
    const unreadInquiries = inquiries.filter((i) => !i.archived && i.status === 'unread').length;
    const pendingOrHiddenComments = comments.filter((c) => c.hidden || c.status === 'pending').length;
    const approvedComments = comments.filter((c) => !c.hidden && c.status !== 'pending').length;
    const webAppsProjects = mergedProjects.filter((p) => p.visible && p.category === 'Web/Apps').length;
    const design3dProjects = mergedProjects.filter((p) => p.visible && p.category === '3D Design').length;
    const visibleProjects = mergedProjects.filter((p) => p.visible).length;
    const publishedCerts = certificates.filter((c) => c.status !== 'draft').length;
    const draftCerts = certificates.filter((c) => c.status === 'draft').length;
    const missingCertFiles = certificates.filter((c) => c.missingFile).length;
    const localOnlyCerts = certificates.filter((c) => c.isLocalOnly).length;
    return {
      unreadInquiries,
      totalInquiries: inquiries.length,
      pendingOrHiddenComments,
      approvedComments,
      duplicateCommentsCount: duplicateCommentMap.size,
      webAppsProjects,
      design3dProjects,
      visibleProjects,
      totalRepos: githubRepos.length,
      publishedCerts,
      draftCerts,
      missingCertFiles,
      localOnlyCerts,
      cloudFilesCount: cloudFiles.length
    };
  }, [inquiries, comments, duplicateCommentMap, mergedProjects, githubRepos, certificates, cloudFiles]);

  const isCloudVerified = authMode === 'firebase' && Boolean(adminUser?.emailVerified);
  const cloudSyncLabel = isCloudVerified
    ? 'Cloud Sync: Live'
    : authMode === 'firebase'
      ? 'Email Unverified'
      : 'Local Sync Mode';

  // Inbox filtered list
  const filteredInquiries = useMemo(() => {
    const q = inboxSearch.trim().toLowerCase();
    return inquiries.filter((i) => {
      if (inboxFilter === 'active' && i.archived) return false;
      if (inboxFilter === 'unread' && (i.archived || i.status !== 'unread')) return false;
      if (inboxFilter === 'archived' && !i.archived) return false;
      if (!q) return true;
      return (
        String(i.name).toLowerCase().includes(q) ||
        String(i.email).toLowerCase().includes(q) ||
        String(i.organization).toLowerCase().includes(q) ||
        String(i.subject).toLowerCase().includes(q) ||
        String(i.message).toLowerCase().includes(q)
      );
    });
  }, [inquiries, inboxSearch, inboxFilter]);

  const selectedInquiry = useMemo(
    () => filteredInquiries.find((i) => i.id === selectedInquiryId) || filteredInquiries[0] || null,
    [filteredInquiries, selectedInquiryId]
  );

  // Comments filtered list
  const filteredComments = useMemo(() => {
    const q = commentSearch.trim().toLowerCase();
    return comments.filter((c) => {
      if (commentFilter === 'approved' && (c.hidden || c.status === 'pending')) return false;
      if (commentFilter === 'pending' && c.status !== 'pending') return false;
      if (commentFilter === 'hidden' && !c.hidden) return false;
      if (commentFilter === 'duplicates' && !duplicateCommentMap.has(c.id)) return false;
      if (!q) return true;
      return (
        String(c.name).toLowerCase().includes(q) ||
        String(c.message).toLowerCase().includes(q)
      );
    });
  }, [comments, commentSearch, commentFilter, duplicateCommentMap]);

  const filteredActivity = useMemo(() => {
    if (activityFilter === 'all') return activity;
    return activity.filter((a) => a.type === activityFilter);
  }, [activity, activityFilter]);

  // Global search / command palette hits
  const paletteHits = useMemo(() => {
    const q = paletteQuery.trim().toLowerCase();
    const hits = [];
    NAV_ITEMS.forEach((item) => {
      if (!q || item.label.toLowerCase().includes(q)) {
        hits.push({
          id: `nav-${item.id}`,
          kind: 'Section',
          title: item.label,
          subtitle: 'Jump to section',
          action: () => setActiveTab(item.id)
        });
      }
    });
    if (q) {
      mergedProjects
        .filter((p) => String(p.title).toLowerCase().includes(q) || String(p.repoKey).toLowerCase().includes(q))
        .slice(0, 4)
        .forEach((p) =>
          hits.push({
            id: `proj-${p.repoKey}`,
            kind: 'Project',
            title: p.title,
            subtitle: p.repoKey,
            action: () => setActiveTab('projects')
          })
        );
      certificates
        .filter((c) => String(c.title).toLowerCase().includes(q) || String(c.issuer).toLowerCase().includes(q))
        .slice(0, 4)
        .forEach((c) =>
          hits.push({
            id: `cert-${c.id}`,
            kind: 'Certificate',
            title: c.title,
            subtitle: c.issuer,
            action: () => setActiveTab('certificates')
          })
        );
      inquiries
        .filter((i) => String(i.name).toLowerCase().includes(q) || String(i.subject).toLowerCase().includes(q))
        .slice(0, 3)
        .forEach((i) =>
          hits.push({
            id: `inq-${i.id}`,
            kind: 'Inbox',
            title: i.subject || i.name,
            subtitle: `${i.name} · ${i.opportunityType}`,
            action: () => {
              setSelectedInquiryId(i.id);
              setActiveTab('inbox');
            }
          })
        );
    }
    return hits;
  }, [paletteQuery, mergedProjects, certificates, inquiries]);

  // Safe bulk comment moderation with confirmation dialogs + undo rollback
  const handleBulkCommentAction = async (mode) => {
    const ids = Array.from(selectedCommentIds);
    if (ids.length === 0) return;

    const snapshots = comments
      .filter((c) => selectedCommentIds.has(c.id))
      .map((c) => ({
        id: c.id,
        hidden: c.hidden,
        status: c.status,
        moderationNote: c.moderationNote || ''
      }));

    const run = async () => {
      for (const id of ids) {
        if (mode === 'approve') {
          await moderateComment(id, { hidden: false, status: 'approved', deleted: false });
        } else if (mode === 'hide') {
          await moderateComment(id, { hidden: true, status: 'hidden', deleted: false });
        } else if (mode === 'delete') {
          await moderateComment(id, { hidden: true, status: 'hidden', deleted: true });
        }
      }
      setSelectedCommentIds(new Set());
      notify({
        type: 'success',
        text: `Applied "${mode}" to ${ids.length} comment(s).`,
        undo: async () => {
          for (const snap of snapshots) {
            await moderateComment(snap.id, {
              hidden: snap.hidden,
              status: snap.status,
              deleted: false,
              moderationNote: snap.moderationNote
            });
          }
        }
      });
    };

    if (mode === 'delete') {
      setConfirmState({
        title: 'Delete Selected Comments',
        message: `Remove ${ids.length} selected comment(s) from public view? You can restore them immediately via Undo.`,
        confirmLabel: 'Confirm Delete',
        tone: 'danger',
        onConfirm: run
      });
    } else if (mode === 'hide') {
      setConfirmState({
        title: 'Hide Selected Comments',
        message: `Hide ${ids.length} selected comment(s) from public visitors? They remain recoverable in Hidden filter or Undo.`,
        confirmLabel: 'Confirm Hide',
        tone: 'warning',
        onConfirm: run
      });
    } else {
      await run();
    }
  };

  // Locked gate before authentication
  if (isLoading) {
    return (
      <div
        data-admin-shell="true"
        className="min-h-screen bg-[#060010] text-white flex items-center justify-center p-6"
      >
        <div className="font-cascadia text-xs text-cyan-200 flex items-center gap-2.5">
          <FaSyncAlt className="animate-spin text-[#00ffdc]" />
          <span>Verifying admin session...</span>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div
        data-admin-shell="true"
        className="min-h-screen bg-[#060010] text-white flex flex-col items-center justify-center p-4 gap-5"
        style={{
          backgroundImage:
            'linear-gradient(rgba(0,255,220,0.04) 1px, transparent 1px), linear-gradient(90deg, rgba(0,255,220,0.04) 1px, transparent 1px)',
          backgroundSize: '36px 36px'
        }}
      >
        <AdminLogin isOpen={true} inline={true} onSuccess={() => {}} onClose={onExitToPublic} />
        <button
          type="button"
          onClick={onExitToPublic}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0b1124] border border-white/15 text-xs font-cascadia text-slate-300 hover:border-[#00ffdc] hover:text-[#00ffdc]"
        >
          <FaHome />
          <span>Return to Public Portfolio</span>
        </button>
      </div>
    );
  }

  const PAGE_SIZE = 8;
  const pagedInquiries = filteredInquiries.slice((inboxPage - 1) * PAGE_SIZE, inboxPage * PAGE_SIZE);
  const pagedComments = filteredComments.slice((commentPage - 1) * PAGE_SIZE, commentPage * PAGE_SIZE);
  const pagedActivity = filteredActivity.slice((activityPage - 1) * 12, activityPage * 12);

  return (
    <div
      data-admin-shell="true"
      className="min-h-screen bg-[#060010] text-slate-100 flex"
      style={{
        backgroundImage:
          'linear-gradient(rgba(0,255,220,0.03) 1px, transparent 1px), linear-gradient(90deg, rgba(0,255,220,0.03) 1px, transparent 1px)',
        backgroundSize: '32px 32px'
      }}
    >
      {/* Mobile sidebar backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/70 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Left Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-64 bg-[#080d1e] border-r border-white/10 flex flex-col transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="p-5 border-b border-white/10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-400/45 flex items-center justify-center flex-shrink-0">
              <FaShieldAlt className="text-[#00ffdc] text-sm" />
            </div>
            <div className="min-w-0">
              <p className="font-moderniz text-xs text-[#00ffdc] truncate">ADMIN CONSOLE</p>
              <p className="font-cascadia text-[10px] text-slate-400 truncate">
                {adminUser?.email || 'nadhilarsy@gmail.com'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close sidebar"
            className="lg:hidden p-1.5 rounded-lg text-slate-300 hover:text-white"
          >
            <FaTimes />
          </button>
        </div>

        <nav aria-label="Admin navigation" className="flex-1 overflow-y-auto p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            const badge =
              item.id === 'inbox' && overviewStats.unreadInquiries > 0
                ? overviewStats.unreadInquiries
                : item.id === 'comments' && overviewStats.pendingOrHiddenComments > 0
                  ? overviewStats.pendingOrHiddenComments
                  : item.id === 'certificates' && overviewStats.missingCertFiles > 0
                    ? `${overviewStats.missingCertFiles}!`
                    : null;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-medium transition-colors ${
                  active
                    ? 'bg-cyan-500/15 border border-[#00ffdc]/50 text-[#00ffdc] font-semibold'
                    : 'border border-transparent text-slate-300 hover:bg-white/[0.04] hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </span>
                {badge !== null && (
                  <span className="px-1.5 py-0.5 rounded-md bg-cyan-500/20 text-[#00ffdc] font-cascadia text-[10px] font-bold">
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-white/10 space-y-2">
          <button
            type="button"
            onClick={onExitToPublic}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-[#0b1124] border border-white/15 text-xs font-semibold text-slate-200 hover:border-[#00ffdc] hover:text-[#00ffdc]"
          >
            <FaExternalLinkAlt className="w-3 h-3" />
            <span>View Public Site</span>
          </button>
          <button
            type="button"
            onClick={logout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-red-500/15 border border-red-400/35 text-xs font-semibold text-red-200 hover:bg-red-500/25"
          >
            <FaSignOutAlt className="w-3.5 h-3.5" />
            <span>Logout &amp; Lock</span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Topbar */}
        <header className="sticky top-0 z-30 bg-[#080d1e]/95 backdrop-blur-md border-b border-white/10 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open admin menu"
              className="lg:hidden p-2 rounded-lg bg-[#0b1124] border border-white/15 text-[#00ffdc]"
            >
              <FaBars />
            </button>

            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-[#0b1124] border border-white/15 text-xs text-slate-300 hover:border-cyan-400/45 min-w-[180px] sm:min-w-[260px]"
            >
              <FaSearch className="text-slate-400" />
              <span className="truncate">Search projects, certs, inbox...</span>
              <kbd className="ml-auto hidden sm:inline px-1.5 py-0.5 rounded bg-slate-800 font-cascadia text-[10px] text-slate-300">
                Ctrl K
              </kbd>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 font-cascadia text-[11px]">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0b1124] border border-white/10 text-cyan-200">
              <FaSyncAlt className={`w-2.5 h-2.5 ${syncMeta.loading ? 'animate-spin' : ''}`} />
              <span>GitHub: {syncMeta.loading ? 'Syncing' : `${githubRepos.length} repos`}</span>
            </span>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0b1124] border ${
                isCloudVerified
                  ? 'border-emerald-400/35 text-emerald-300'
                  : 'border-amber-400/35 text-amber-200'
              }`}
              title={
                isCloudVerified
                  ? 'Verified owner session active. Edits and uploads sync globally via Firestore.'
                  : 'Verified nadhilarsy@gmail.com Firebase Auth session is required for global cloud Firestore sync.'
              }
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isCloudVerified ? 'bg-emerald-400' : 'bg-amber-400'
                }`}
              />
              <span>{cloudSyncLabel}</span>
            </span>
            <button
              type="button"
              onClick={logout}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500/15 border border-red-400/35 text-red-200 hover:bg-red-500/25"
            >
              <FaSignOutAlt className="w-3 h-3" />
              <span>Logout</span>
            </button>
          </div>
        </header>

        {/* Workspace Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-6">
          {/* 1. OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              <div>
                <p className="font-cascadia text-xs uppercase tracking-wider text-[#00ffdc]">
                  Live Telemetry · Zero Dummy Data
                </p>
                <h1 className="text-2xl font-bold text-white mt-0.5">Portfolio Operations Overview</h1>
              </div>

              {!isCloudVerified && (
                <div className="rounded-2xl bg-amber-500/10 border border-amber-400/40 p-5 space-y-3 text-xs text-amber-100 leading-relaxed">
                  <div className="space-y-1">
                    <p className="font-bold text-amber-300 text-sm">
                      {cloudSyncLabel}: Activate Verified Cloud Persistence (100% Free Firebase Spark)
                    </p>
                    <p>
                      <code>firestore.rules</code> strictly requires verified email (<code>email_verified == true</code>) on <code>nadhilarsy@gmail.com</code> before writing uploads to cloud <code>portfolio_files</code>. Until verified, uploads stay local to this browser only.
                    </p>
                  </div>

                  {authMode === 'firebase' ? (
                    <div className="flex flex-wrap items-center gap-2.5 pt-1">
                      <button
                        type="button"
                        disabled={verifyingBusy}
                        onClick={async () => {
                          setVerifyingBusy(true);
                          setVerifyFeedback('');
                          try {
                            const res = await sendVerificationEmail();
                            setVerifyFeedback(res.message);
                            notify({ type: 'success', text: res.message });
                          } catch (err) {
                            setVerifyFeedback(err?.message || 'Unable to send verification email.');
                            notify({ type: 'error', text: err?.message || 'Verification send failed.' });
                          } finally {
                            setVerifyingBusy(false);
                          }
                        }}
                        className="px-4 py-2 rounded-xl bg-amber-400 text-[#060010] font-bold hover:bg-amber-300 disabled:opacity-50"
                      >
                        {verifyingBusy ? 'Processing...' : '1. Send Verification Email to nadhilarsy@gmail.com'}
                      </button>

                      <button
                        type="button"
                        disabled={verifyingBusy}
                        onClick={async () => {
                          setVerifyingBusy(true);
                          setVerifyFeedback('');
                          try {
                            const res = await refreshVerificationStatus();
                            if (res.emailVerified) {
                              notify({
                                type: 'success',
                                text: 'Email verified! Cloud Firestore Spark writes are now live.'
                              });
                            } else {
                              const msg = 'Email still shows unverified. Open the Firebase verification link in nadhilarsy@gmail.com inbox first, then click again.';
                              setVerifyFeedback(msg);
                              notify({ type: 'info', text: msg });
                            }
                          } catch (err) {
                            setVerifyFeedback(err?.message || 'Refresh failed.');
                          } finally {
                            setVerifyingBusy(false);
                          }
                        }}
                        className="px-4 py-2 rounded-xl bg-[#141f3d] border border-cyan-400/45 text-[#00ffdc] font-bold hover:border-[#00ffdc] disabled:opacity-50"
                      >
                        2. I Clicked the Link · Verify &amp; Refresh Session
                      </button>
                    </div>
                  ) : (
                    <p className="text-amber-200 font-cascadia">
                      Sign in with your Firebase Auth Email &amp; Password account (<code>nadhilarsy@gmail.com</code>) to send the verification link and unlock global cloud persistence.
                    </p>
                  )}

                  {verifyFeedback && (
                    <p className="font-cascadia text-[11px] text-cyan-200 bg-[#070d1f] border border-white/10 rounded-xl px-3.5 py-2.5">
                      {verifyFeedback}
                    </p>
                  )}
                </div>
              )}

              {isCloudVerified && overviewStats.localOnlyCerts > 0 && (
                <div className="rounded-2xl bg-emerald-500/10 border border-emerald-400/40 p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-emerald-100">
                  <div>
                    <strong className="text-emerald-300">
                      {overviewStats.localOnlyCerts} local-only certificate file(s) ready for Cloud sync:
                    </strong>{' '}
                    Migrate your previously uploaded local files directly into Firestore Cloud without re-uploading or creating duplicates.
                  </div>
                  <button
                    type="button"
                    disabled={migratingCloud}
                    onClick={async () => {
                      setMigratingCloud(true);
                      try {
                        const res = await migrateLocalCertificatesToCloud();
                        notify({
                          type: 'success',
                          text: `Migrated ${res.migratedFiles} file(s) and ${res.syncedRecords} certificate record(s) to Firestore Cloud.`
                        });
                      } catch (err) {
                        notify({ type: 'error', text: err?.message || 'Migration failed.' });
                      } finally {
                        setMigratingCloud(false);
                      }
                    }}
                    className="px-4 py-2 rounded-xl bg-[#00ffdc] text-[#060010] font-bold hover:bg-cyan-300 disabled:opacity-50"
                  >
                    {migratingCloud ? 'Migrating to Cloud...' : 'Migrate Local Uploads to Cloud'}
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  {
                    label: 'Unread Inquiries',
                    value: overviewStats.unreadInquiries,
                    sub: `${overviewStats.totalInquiries} total in Inbox`,
                    loading: false,
                    tab: 'inbox'
                  },
                  {
                    label: 'Public Comments',
                    value: overviewStats.approvedComments,
                    sub: commentsLoaded
                      ? `${overviewStats.pendingOrHiddenComments} pending/hidden · ${overviewStats.duplicateCommentsCount} duplicate${overviewStats.duplicateCommentsCount === 1 ? '' : 's'}`
                      : 'Syncing live Firestore comments...',
                    loading: !commentsLoaded,
                    tab: 'comments'
                  },
                  {
                    label: 'Curated Projects',
                    value: overviewStats.webAppsProjects,
                    sub: `+ ${overviewStats.design3dProjects} 3D Design (${overviewStats.visibleProjects} visible) · ${overviewStats.totalRepos} GitHub repos`,
                    loading: false,
                    tab: 'projects'
                  },
                  {
                    label: 'Published Certificates',
                    value: overviewStats.publishedCerts,
                    sub: `${overviewStats.draftCerts} draft · ${overviewStats.missingCertFiles} missing file`,
                    loading: false,
                    tab: 'certificates'
                  }
                ].map((card) => (
                  <button
                    key={card.label}
                    type="button"
                    onClick={() => setActiveTab(card.tab)}
                    className="text-left p-5 rounded-2xl bg-[#0b1124] border border-white/10 hover:border-cyan-400/50 transition-colors space-y-1.5"
                  >
                    <p className="font-cascadia text-[11px] uppercase tracking-wider text-slate-300">
                      {card.label}
                    </p>
                    {card.loading ? (
                      <div
                        aria-label={`Loading ${card.label}`}
                        className="h-9 w-16 rounded-lg bg-slate-800/90 animate-pulse my-0.5"
                      />
                    ) : (
                      <p className="font-cascadia text-3xl font-bold text-[#00ffdc] tabular-nums">
                        {card.value}
                      </p>
                    )}
                    <p className="text-xs text-slate-400">{card.sub}</p>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-5 rounded-2xl bg-[#0b1124] border border-white/10 p-5 space-y-4">
                  <h2 className="text-sm font-bold text-white uppercase font-cascadia tracking-wider text-cyan-200">
                    Sync &amp; Quick Actions
                  </h2>
                  <div className="text-xs space-y-2 font-cascadia text-slate-300">
                    <p data-overview-github-sync="true">
                      Last GitHub Sync: {formatGitHubSyncWib(syncMeta.lastSyncedAt)}
                    </p>
                    <p>Active CV File: {settings.cvFileName}</p>
                    <p>Public Email: {settings.email}</p>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab('certificates')}
                      className="px-3 py-2.5 rounded-xl bg-[#00ffdc] text-[#060010] font-bold text-xs hover:bg-cyan-300"
                    >
                      Upload Certificate
                    </button>
                    <button
                      type="button"
                      onClick={() => runGitHubSync(true)}
                      className="px-3 py-2.5 rounded-xl bg-[#141f3d] border border-cyan-400/35 text-white font-semibold text-xs hover:border-[#00ffdc]"
                    >
                      Sync GitHub Now
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('projects')}
                      className="px-3 py-2.5 rounded-xl bg-[#070d1f] border border-white/15 text-slate-200 font-semibold text-xs hover:border-cyan-400/45"
                    >
                      Manage Covers
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('settings')}
                      className="px-3 py-2.5 rounded-xl bg-[#070d1f] border border-white/15 text-slate-200 font-semibold text-xs hover:border-cyan-400/45"
                    >
                      Upload New CV
                    </button>
                  </div>
                </div>

                <div className="lg:col-span-7 rounded-2xl bg-[#0b1124] border border-white/10 p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold uppercase font-cascadia tracking-wider text-cyan-200">
                      Recent Activity
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('activity')}
                      className="font-cascadia text-xs text-[#00ffdc] hover:underline"
                    >
                      View All
                    </button>
                  </div>
                  {activity.length === 0 ? (
                    <p className="text-xs text-slate-400 py-4">No activity logged yet.</p>
                  ) : (
                    <ul className="divide-y divide-white/10 text-xs">
                      {activity.slice(0, 6).map((ev) => (
                        <li key={ev.id} className="py-2.5 flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <span className="font-semibold text-white">{ev.action}</span>
                            {ev.target && <span className="text-cyan-200"> · {ev.target}</span>}
                            {ev.detail && <p className="text-slate-400 text-[11px]">{ev.detail}</p>}
                          </div>
                          <span className="font-cascadia text-[10px] text-slate-400 flex-shrink-0">
                            {formatWib(ev.timestamp)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 2. INBOX */}
          {activeTab === 'inbox' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4 bg-[#0b1124] border border-white/10 rounded-2xl p-4">
                <div>
                  <h2 className="text-lg font-bold text-white">Inquiries Inbox</h2>
                  <p className="font-cascadia text-xs text-slate-300">
                    Submissions from Let&apos;s Build Something Useful ({inquiries.length} total, {overviewStats.unreadInquiries} unread).
                  </p>
                </div>
                <button
                  type="button"
                  disabled={inquiries.length === 0}
                  onClick={() => exportInquiriesToCsv(filteredInquiries)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#141f3d] border border-cyan-400/35 text-xs font-semibold text-white hover:border-[#00ffdc] disabled:opacity-40"
                >
                  <FaDownload className="w-3 h-3 text-[#00ffdc]" />
                  <span>Export CSV</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                <div className="md:col-span-8 relative">
                  <FaSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs" />
                  <input
                    type="search"
                    value={inboxSearch}
                    onChange={(e) => {
                      setInboxSearch(e.target.value);
                      setInboxPage(1);
                    }}
                    placeholder="Search sender, organization, subject, or message..."
                    aria-label="Search inbox"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#0b1124] border border-white/15 text-xs sm:text-sm text-white"
                  />
                </div>
                <select
                  value={inboxFilter}
                  onChange={(e) => {
                    setInboxFilter(e.target.value);
                    setInboxPage(1);
                  }}
                  aria-label="Filter inbox"
                  className="md:col-span-4 px-3 py-2.5 rounded-xl bg-[#0b1124] border border-white/15 text-xs sm:text-sm text-white"
                >
                  <option value="active">Active (Non-Archived)</option>
                  <option value="unread">Unread Only</option>
                  <option value="archived">Archived</option>
                  <option value="all">All Messages</option>
                </select>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                <div className="lg:col-span-5 rounded-2xl bg-[#0b1124] border border-white/10 overflow-hidden divide-y divide-white/10">
                  {pagedInquiries.length === 0 ? (
                    <p className="p-6 text-xs text-slate-400 text-center">No matching inquiries.</p>
                  ) : (
                    pagedInquiries.map((inq) => (
                      <button
                        key={inq.id}
                        type="button"
                        onClick={() => setSelectedInquiryId(inq.id)}
                        className={`w-full text-left p-4 hover:bg-white/[0.03] transition-colors space-y-1 ${
                          selectedInquiry?.id === inq.id ? 'bg-cyan-500/10 border-l-2 border-[#00ffdc]' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-white truncate">{inq.name}</span>
                          <span
                            className={`font-cascadia text-[10px] px-1.5 py-0.5 rounded ${
                              inq.status === 'unread'
                                ? 'bg-cyan-500/20 text-[#00ffdc]'
                                : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            {inq.status}
                          </span>
                        </div>
                        <p className="text-xs font-medium text-cyan-200 truncate">
                          {inq.subject || `${inq.opportunityType} · ${inq.focusArea}`}
                        </p>
                        <p className="font-cascadia text-[10px] text-slate-400 truncate">
                          {inq.organization} · {inq.workMode} · {inq.timeline}
                        </p>
                      </button>
                    ))
                  )}
                </div>

                <div className="lg:col-span-7 rounded-2xl bg-[#0b1124] border border-white/10 p-5 sm:p-6">
                  {!selectedInquiry ? (
                    <p className="text-xs text-slate-400 text-center py-8">
                      Select an inquiry to view full details.
                    </p>
                  ) : (
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-4">
                        <div className="min-w-0">
                          <div className="flex flex-wrap gap-1.5 font-cascadia text-[11px] mb-1.5">
                            <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-400/35 text-[#00ffdc]">
                              {selectedInquiry.opportunityType}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-200">
                              {selectedInquiry.focusArea}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-200">
                              {selectedInquiry.workMode}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-200">
                              {selectedInquiry.timeline}
                            </span>
                          </div>
                          <h3 className="text-lg font-bold text-white break-words">
                            {selectedInquiry.subject || 'Direct Inquiry'}
                          </h3>
                          <p className="text-xs text-slate-300 mt-0.5">
                            {selectedInquiry.name} ({selectedInquiry.email}) · {selectedInquiry.organization}
                            {selectedInquiry.role ? ` · ${selectedInquiry.role}` : ''}
                          </p>
                          <p className="font-cascadia text-[11px] text-slate-400 mt-1">
                            Received {formatWib(selectedInquiry.createdAt)}
                          </p>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={async () => {
                              const nextStatus = selectedInquiry.status === 'unread' ? 'read' : 'unread';
                              await updateInquiry(selectedInquiry.id, { status: nextStatus });
                              notify({ type: 'success', text: `Marked as ${nextStatus}.` });
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#141f3d] border border-cyan-400/35 text-xs text-white"
                          >
                            {selectedInquiry.status === 'unread' ? <FaEnvelopeOpen /> : <FaEnvelope />}
                            <span>{selectedInquiry.status === 'unread' ? 'Mark Read' : 'Mark Unread'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={async () => {
                              await updateInquiry(selectedInquiry.id, {
                                archived: !selectedInquiry.archived
                              });
                              notify({
                                type: 'success',
                                text: selectedInquiry.archived ? 'Restored from archive.' : 'Archived inquiry.'
                              });
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#070d1f] border border-white/15 text-xs text-slate-200"
                          >
                            <FaArchive />
                            <span>{selectedInquiry.archived ? 'Unarchive' : 'Archive'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setConfirmState({
                                title: 'Delete Inquiry',
                                message: `Delete inquiry from "${selectedInquiry.name}"?`,
                                onConfirm: async () => {
                                  const snapshot = { ...selectedInquiry };
                                  await deleteInquiry(snapshot);
                                  notify({
                                    type: 'info',
                                    text: `Deleted inquiry from ${snapshot.name}.`,
                                    undo: () => restoreInquiry(snapshot)
                                  });
                                }
                              })
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500/15 border border-red-400/35 text-xs text-red-200"
                          >
                            <FaTrash />
                            <span>Delete</span>
                          </button>
                        </div>
                      </div>

                      <div className="rounded-xl bg-[#070d1f] border border-white/10 p-4 text-sm text-slate-200 whitespace-pre-wrap break-words leading-relaxed">
                        {selectedInquiry.message}
                      </div>

                      <a
                        href={`mailto:${selectedInquiry.email}?subject=Re: ${encodeURIComponent(selectedInquiry.subject || 'Portfolio Inquiry')}`}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#00ffdc] text-[#060010] font-bold text-xs hover:bg-cyan-300"
                      >
                        <FaEnvelope />
                        <span>Reply via Email</span>
                      </a>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 3. COMMENTS MODERATION */}
          {activeTab === 'comments' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4 bg-[#0b1124] border border-white/10 rounded-2xl p-4">
                <div>
                  <h2 className="text-lg font-bold text-white">Public Comments Moderation</h2>
                  <p className="font-cascadia text-xs text-slate-300">
                    {commentsLoaded
                      ? `Live Firestore comments (${overviewStats.approvedComments} public · ${overviewStats.pendingOrHiddenComments} hidden/pending · ${overviewStats.duplicateCommentsCount} duplicate${overviewStats.duplicateCommentsCount === 1 ? '' : 's'} flagged for owner review).`
                      : 'Syncing live Firestore comments...'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#070d1f] border border-white/15 text-xs text-slate-200 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={
                        pagedComments.length > 0 &&
                        pagedComments.every((c) => selectedCommentIds.has(c.id))
                      }
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedCommentIds((prev) => {
                            const next = new Set(prev);
                            pagedComments.forEach((c) => next.add(c.id));
                            return next;
                          });
                        } else {
                          setSelectedCommentIds((prev) => {
                            const next = new Set(prev);
                            pagedComments.forEach((c) => next.delete(c.id));
                            return next;
                          });
                        }
                      }}
                    />
                    <span>Select Page</span>
                  </label>

                  {selectedCommentIds.size > 0 && (
                    <>
                      <span className="font-cascadia text-xs text-[#00ffdc]">
                        {selectedCommentIds.size} selected:
                      </span>
                      <button
                        type="button"
                        onClick={() => handleBulkCommentAction('approve')}
                        className="px-3 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-xs text-emerald-200 hover:bg-emerald-500/30"
                      >
                        Bulk Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => handleBulkCommentAction('hide')}
                        className="px-3 py-1.5 rounded-lg bg-amber-500/20 border border-amber-400/40 text-xs text-amber-200 hover:bg-amber-500/30"
                      >
                        Bulk Hide
                      </button>
                      <button
                        type="button"
                        onClick={() => handleBulkCommentAction('delete')}
                        className="px-3 py-1.5 rounded-lg bg-red-500/20 border border-red-400/40 text-xs text-red-200 hover:bg-red-500/30"
                      >
                        Bulk Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedCommentIds(new Set())}
                        className="px-2.5 py-1.5 rounded-lg bg-[#070d1f] border border-white/15 text-xs text-slate-300 hover:text-white"
                      >
                        Clear
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                <div className="md:col-span-8 relative">
                  <FaSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs" />
                  <input
                    type="search"
                    value={commentSearch}
                    onChange={(e) => {
                      setCommentSearch(e.target.value);
                      setCommentPage(1);
                    }}
                    placeholder="Search commenter name or message..."
                    aria-label="Search comments"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#0b1124] border border-white/15 text-xs sm:text-sm text-white"
                  />
                </div>
                <select
                  value={commentFilter}
                  onChange={(e) => {
                    setCommentFilter(e.target.value);
                    setCommentPage(1);
                  }}
                  aria-label="Filter comments"
                  className="md:col-span-4 px-3 py-2.5 rounded-xl bg-[#0b1124] border border-white/15 text-xs sm:text-sm text-white"
                >
                  <option value="all">All Comments ({comments.length})</option>
                  <option value="approved">Approved / Public ({overviewStats.approvedComments})</option>
                  <option value="duplicates">Duplicates Only ({duplicateCommentMap.size})</option>
                  <option value="pending">Pending Review</option>
                  <option value="hidden">Hidden / Spam</option>
                </select>
              </div>

              <div className="space-y-3">
                {pagedComments.map((c) => {
                  const checked = selectedCommentIds.has(c.id);
                  const dupCount = duplicateCommentMap.get(c.id) || 0;
                  return (
                    <div
                      key={c.id}
                      className="rounded-2xl bg-[#0b1124] border border-white/10 p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                    >
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedCommentIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(c.id)) next.delete(c.id);
                              else next.add(c.id);
                              return next;
                            })
                          }
                          aria-label={`Select comment by ${c.name}`}
                          className="mt-2.5"
                        />
                        <div className="w-9 h-9 rounded-full bg-[#101c3a] border border-cyan-400/35 flex items-center justify-center font-cascadia text-xs font-bold text-[#00ffdc] flex-shrink-0">
                          {getInitials(c.name)}
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-white">{c.name}</span>
                            <span
                              className={`font-cascadia text-[10px] px-2 py-0.5 rounded border ${
                                c.hidden
                                  ? 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                                  : 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                              }`}
                            >
                              {c.hidden ? 'Hidden' : 'Approved'}
                            </span>
                            {dupCount > 1 && (
                              <span className="font-cascadia text-[10px] px-2 py-0.5 rounded border bg-amber-500/15 border-amber-400/45 text-amber-200">
                                Duplicate ({dupCount}x)
                              </span>
                            )}
                            <span className="font-cascadia text-[11px] text-slate-400">
                              {formatWib(c.timestamp)} · {c.likes} likes
                            </span>
                          </div>
                          <p className="text-xs sm:text-sm text-slate-200 break-words [overflow-wrap:anywhere]">
                            {c.message}
                          </p>
                          {c.moderationNote && (
                            <p className="font-cascadia text-[11px] text-amber-300">
                              Note: {c.moderationNote}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        <button
                          type="button"
                          onClick={async () => {
                            const nextHidden = !c.hidden;
                            await moderateComment(c.id, {
                              hidden: nextHidden,
                              status: nextHidden ? 'hidden' : 'approved'
                            });
                            notify({
                              type: 'success',
                              text: nextHidden ? `Hid comment by ${c.name}.` : `Approved comment by ${c.name}.`
                            });
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#141f3d] border border-cyan-400/35 text-xs text-white"
                        >
                          {c.hidden ? <FaEye /> : <FaEyeSlash />}
                          <span>{c.hidden ? 'Approve' : 'Hide'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setConfirmState({
                              title: 'Delete Comment',
                              message: `Delete comment from "${c.name}"? You can restore it via Undo.`,
                              onConfirm: async () => {
                                await moderateComment(c.id, {
                                  hidden: true,
                                  status: 'hidden',
                                  deleted: true,
                                  moderationNote: 'Removed by admin'
                                });
                                notify({
                                  type: 'info',
                                  text: `Deleted comment by ${c.name}.`,
                                  undo: () =>
                                    moderateComment(c.id, {
                                      hidden: c.hidden,
                                      status: c.status,
                                      deleted: false,
                                      moderationNote: c.moderationNote || ''
                                    })
                                });
                              }
                            })
                          }
                          className="p-2 rounded-lg bg-red-500/15 border border-red-400/35 text-red-200 hover:bg-red-500/25"
                          aria-label={`Delete comment by ${c.name}`}
                        >
                          <FaTrash className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 4. PROJECTS GITHUB */}
          {activeTab === 'projects' && (
            <AdminProjectsPanel
              githubRepos={githubRepos}
              curation={curation}
              syncMeta={syncMeta}
              onSyncNow={() => runGitHubSync(true)}
              onNotify={notify}
              onRequestConfirm={setConfirmState}
            />
          )}

          {/* 5. CERTIFICATES UPLOAD & CMS */}
          {activeTab === 'certificates' && (
            <AdminCertificatesPanel
              certificates={certificates}
              cloudFiles={cloudFiles}
              isCloudVerified={isCloudVerified}
              onNotify={notify}
              onRequestConfirm={setConfirmState}
            />
          )}

          {/* 6. FOLDER UPLOAD MEDIA LIBRARY & BACKUP/RESTORE */}
          {activeTab === 'media' && (
            <AdminMediaPanel
              projects={mergedProjects}
              certificates={certificates}
              curation={curation}
              settings={settings}
              cloudFiles={cloudFiles}
              isCloudVerified={isCloudVerified}
              onNotify={notify}
              onRequestConfirm={setConfirmState}
            />
          )}

          {/* 7. ACTIVITY AUDIT LOG */}
          {activeTab === 'activity' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 bg-[#0b1124] border border-white/10 rounded-2xl p-4">
                <div>
                  <h2 className="text-lg font-bold text-white">Admin Activity Audit Log</h2>
                  <p className="font-cascadia text-xs text-slate-300">
                    Records authentication, uploads, curation edits, moderation, and settings updates.
                  </p>
                </div>
                <select
                  value={activityFilter}
                  onChange={(e) => {
                    setActivityFilter(e.target.value);
                    setActivityPage(1);
                  }}
                  aria-label="Filter activity log"
                  className="px-3 py-2 rounded-xl bg-[#070d1f] border border-white/15 text-xs text-white"
                >
                  <option value="all">All Events</option>
                  <option value="auth">Authentication</option>
                  <option value="certificate">Certificates</option>
                  <option value="project">Projects</option>
                  <option value="project_cover">Project Covers</option>
                  <option value="media">Media &amp; Cleanup</option>
                  <option value="backup">Backup &amp; Restore</option>
                  <option value="comment">Comments</option>
                  <option value="inquiry">Inbox</option>
                  <option value="cv">CV Uploads</option>
                  <option value="settings">Settings</option>
                </select>
              </div>

              <div className="rounded-2xl bg-[#0b1124] border border-white/10 divide-y divide-white/10">
                {pagedActivity.length === 0 ? (
                  <p className="p-6 text-xs text-slate-400 text-center">No events match this filter.</p>
                ) : (
                  pagedActivity.map((ev) => (
                    <div key={ev.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-400/30 font-cascadia text-[10px] uppercase text-[#00ffdc]">
                            {ev.type}
                          </span>
                          <span className="font-bold text-white">{ev.action}</span>
                          {ev.target && <span className="text-cyan-200">· {ev.target}</span>}
                        </div>
                        {ev.detail && <p className="text-slate-400">{ev.detail}</p>}
                      </div>
                      <span className="font-cascadia text-[11px] text-slate-400 flex items-center gap-1.5">
                        <FaClock className="w-3 h-3" />
                        {formatWib(ev.timestamp)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* 8. SETTINGS, ABOUT / GPA / QUOTE CMS & CV UPLOAD */}
          {activeTab === 'settings' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const res = await saveSiteSettings(settingsDraft);
                    notify({
                      type: 'success',
                      text: res.savedToFirestore
                        ? 'Site profile & links synced realtime to Firestore Cloud.'
                        : 'Site profile saved to local sync cache.'
                    });
                  }}
                  className="lg:col-span-7 rounded-2xl bg-[#0b1124] border border-white/10 p-6 space-y-4 text-xs"
                >
                  <h2 className="text-lg font-bold text-white">Public Profile &amp; Links</h2>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block font-cascadia text-slate-300 mb-1">Full Name</label>
                      <input
                        type="text"
                        value={settingsDraft.fullName}
                        onChange={(e) => setSettingsDraft((p) => ({ ...p, fullName: e.target.value }))}
                        className="w-full px-3 py-2.5 rounded-xl bg-[#070d1f] border border-white/15 text-white"
                      />
                    </div>
                    <div>
                      <label className="block font-cascadia text-slate-300 mb-1">Header Tagline</label>
                      <input
                        type="text"
                        value={settingsDraft.tagline}
                        onChange={(e) => setSettingsDraft((p) => ({ ...p, tagline: e.target.value }))}
                        className="w-full px-3 py-2.5 rounded-xl bg-[#070d1f] border border-white/15 text-white"
                      />
                    </div>
                    <div>
                      <label className="block font-cascadia text-slate-300 mb-1">Primary Email</label>
                      <input
                        type="email"
                        value={settingsDraft.email}
                        onChange={(e) => setSettingsDraft((p) => ({ ...p, email: e.target.value }))}
                        className="w-full px-3 py-2.5 rounded-xl bg-[#070d1f] border border-white/15 text-white"
                      />
                    </div>
                    <div>
                      <label className="block font-cascadia text-slate-300 mb-1">Location</label>
                      <input
                        type="text"
                        value={settingsDraft.location}
                        onChange={(e) => setSettingsDraft((p) => ({ ...p, location: e.target.value }))}
                        className="w-full px-3 py-2.5 rounded-xl bg-[#070d1f] border border-white/15 text-white"
                      />
                    </div>
                    <div>
                      <label className="block font-cascadia text-slate-300 mb-1">LinkedIn URL</label>
                      <input
                        type="url"
                        value={settingsDraft.linkedin}
                        onChange={(e) => setSettingsDraft((p) => ({ ...p, linkedin: e.target.value }))}
                        className="w-full px-3 py-2.5 rounded-xl bg-[#070d1f] border border-white/15 text-white"
                      />
                    </div>
                    <div>
                      <label className="block font-cascadia text-slate-300 mb-1">GitHub URL</label>
                      <input
                        type="url"
                        value={settingsDraft.github}
                        onChange={(e) => setSettingsDraft((p) => ({ ...p, github: e.target.value }))}
                        className="w-full px-3 py-2.5 rounded-xl bg-[#070d1f] border border-white/15 text-white"
                      />
                    </div>
                    <div>
                      <label className="block font-cascadia text-slate-300 mb-1">Instagram URL</label>
                      <input
                        type="url"
                        value={settingsDraft.instagram}
                        onChange={(e) => setSettingsDraft((p) => ({ ...p, instagram: e.target.value }))}
                        className="w-full px-3 py-2.5 rounded-xl bg-[#070d1f] border border-white/15 text-white"
                      />
                    </div>
                    <div>
                      <label className="block font-cascadia text-slate-300 mb-1">Instagram Handle</label>
                      <input
                        type="text"
                        value={settingsDraft.instagramHandle}
                        onChange={(e) =>
                          setSettingsDraft((p) => ({ ...p, instagramHandle: e.target.value }))
                        }
                        className="w-full px-3 py-2.5 rounded-xl bg-[#070d1f] border border-white/15 text-white"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-cascadia text-slate-300 mb-1">
                      Availability Statement (shown in About &amp; Get in Touch)
                    </label>
                    <input
                      type="text"
                      value={settingsDraft.availability}
                      onChange={(e) => setSettingsDraft((p) => ({ ...p, availability: e.target.value }))}
                      className="w-full px-3 py-2.5 rounded-xl bg-[#070d1f] border border-white/15 text-white"
                    />
                  </div>

                  <label className="inline-flex items-center gap-2 text-slate-200 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={Boolean(settingsDraft.default3dEnabled)}
                      onChange={(e) =>
                        setSettingsDraft((p) => ({ ...p, default3dEnabled: e.target.checked }))
                      }
                    />
                    <span>Enable 3D Spline Robot &amp; Lanyard by default for visitors</span>
                  </label>

                  <div className="pt-2">
                    <button
                      type="submit"
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#00ffdc] text-[#060010] font-bold text-xs hover:bg-cyan-300"
                    >
                      <FaCheck />
                      <span>Save Site Settings</span>
                    </button>
                  </div>
                </form>

                <div className="lg:col-span-5 rounded-2xl bg-[#0b1124] border border-white/10 p-6 space-y-4">
                  <h2 className="text-lg font-bold text-white">CV Document (PDF)</h2>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Uploading a new PDF here immediately updates the public <strong>Download CV</strong> buttons across Hero, About, and Footer without redeploying.
                  </p>

                  <div className="p-4 rounded-xl bg-[#070d1f] border border-white/10 space-y-1 text-xs">
                    <p className="font-semibold text-white break-all">{settings.cvFileName}</p>
                    <p className="font-cascadia text-[11px] text-slate-400">
                      Updated: {formatWib(settings.cvUpdatedAt)}
                    </p>
                    <a
                      href={settings.resolvedCvUrl || settings.cvUrl}
                      download={settings.cvFileName}
                      className="inline-flex items-center gap-1.5 text-[#00ffdc] hover:underline pt-1"
                    >
                      <FaDownload className="w-3 h-3" />
                      <span>Download Current CV</span>
                    </a>
                  </div>

                  <label className="flex flex-col items-center justify-center gap-2 p-5 rounded-xl bg-[#141f3d] border border-dashed border-cyan-400/45 text-xs text-cyan-100 hover:border-[#00ffdc] cursor-pointer">
                    <FaCloudUploadAlt className="text-2xl text-[#00ffdc]" />
                    <span>{cvUploading ? `Uploading CV (${cvUploadPct}%)...` : 'Select New CV PDF (max 5 MB · Free Cloud)'}</span>
                    <input
                      type="file"
                      accept="application/pdf"
                      className="hidden"
                      disabled={cvUploading}
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        setCvUploading(true);
                        setCvUploadPct(10);
                        try {
                          await uploadNewCv(file, setCvUploadPct);
                          notify({ type: 'success', text: `Public CV updated to ${file.name}.` });
                        } catch (err) {
                          notify({ type: 'error', text: err?.message || 'CV upload failed.' });
                        } finally {
                          setCvUploading(false);
                          e.target.value = '';
                        }
                      }}
                    />
                  </label>
                </div>
              </div>

              {/* NEW CMS: Editable About Section, GPA Card & Quote (Realtime Firestore Sync) */}
              <form
                id="admin-about-gpa-cms"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const cleanedPayload = {
                    ...settingsDraft,
                    aboutHighlights: normalizeHighlights(settingsDraft.aboutHighlights)
                  };
                  const res = await saveSiteSettings(cleanedPayload);
                  notify({
                    type: 'success',
                    text: res.savedToFirestore
                      ? 'About, GPA & Quote published realtime to Firestore Cloud.'
                      : 'About, GPA & Quote saved locally (verify email for global cloud sync).'
                  });
                }}
                className="rounded-2xl bg-[#0b1124] border border-cyan-400/25 p-6 space-y-5 text-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-4">
                  <div className="space-y-1">
                    <p className="font-cascadia text-[11px] uppercase tracking-wider text-[#00ffdc]">
                      Live Content CMS · Realtime Firestore
                    </p>
                    <h2 className="text-lg font-bold text-white">
                      About Section, GPA Card &amp; Quote Editor
                    </h2>
                    <p className="text-slate-300">
                      Edit your GPA stat card, Hero intro summary, About greeting, bio paragraphs, highlight badges, and closing quote. Changes apply immediately on the public site without redeploying.
                    </p>
                  </div>

                  {/* Live GPA & Quote Mini Preview */}
                  <div className="rounded-xl bg-[#070d1f] border border-white/10 px-4 py-3 min-w-[240px] max-w-sm space-y-1">
                    <div className="flex items-baseline justify-between gap-4">
                      <span className="font-cascadia text-[10px] uppercase tracking-wider text-slate-400">
                        {settingsDraft.gpaTitle || DEFAULT_SITE_SETTINGS.gpaTitle}
                      </span>
                      <span className="font-moderniz text-xl font-black text-[#00ffdc] tabular-nums">
                        {settingsDraft.gpaValue || DEFAULT_SITE_SETTINGS.gpaValue}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-300 truncate">
                      {settingsDraft.gpaDescription || DEFAULT_SITE_SETTINGS.gpaDescription}
                    </p>
                  </div>
                </div>

                {/* Row 1: GPA Card Fields */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                  <div className="md:col-span-3">
                    <label htmlFor="cms-gpa-value" className="block font-cascadia text-slate-300 mb-1">
                      GPA Value
                    </label>
                    <input
                      id="cms-gpa-value"
                      type="text"
                      value={settingsDraft.gpaValue ?? DEFAULT_SITE_SETTINGS.gpaValue}
                      onChange={(e) => setSettingsDraft((p) => ({ ...p, gpaValue: e.target.value }))}
                      placeholder="3.81"
                      className="w-full px-3 py-2.5 rounded-xl bg-[#070d1f] border border-white/15 text-white font-cascadia"
                    />
                  </div>
                  <div className="md:col-span-4">
                    <label htmlFor="cms-gpa-title" className="block font-cascadia text-slate-300 mb-1">
                      GPA Card Title
                    </label>
                    <input
                      id="cms-gpa-title"
                      type="text"
                      value={settingsDraft.gpaTitle ?? DEFAULT_SITE_SETTINGS.gpaTitle}
                      onChange={(e) => setSettingsDraft((p) => ({ ...p, gpaTitle: e.target.value }))}
                      placeholder="ITPLN GPA / 4.00"
                      className="w-full px-3 py-2.5 rounded-xl bg-[#070d1f] border border-white/15 text-white"
                    />
                  </div>
                  <div className="md:col-span-5">
                    <label htmlFor="cms-gpa-desc" className="block font-cascadia text-slate-300 mb-1">
                      GPA Card Subtitle
                    </label>
                    <input
                      id="cms-gpa-desc"
                      type="text"
                      value={settingsDraft.gpaDescription ?? DEFAULT_SITE_SETTINGS.gpaDescription}
                      onChange={(e) =>
                        setSettingsDraft((p) => ({ ...p, gpaDescription: e.target.value }))
                      }
                      placeholder="Informatics Engineering · SAQ Lab since Aug 2024"
                      className="w-full px-3 py-2.5 rounded-xl bg-[#070d1f] border border-white/15 text-white"
                    />
                  </div>
                </div>

                {/* Row 2: Hero Intro & About Subheadline */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                  <div className="md:col-span-7">
                    <label htmlFor="cms-hero-summary" className="block font-cascadia text-slate-300 mb-1">
                      Hero Bio Summary (under WELCOME TO MY PORTFOLIO)
                    </label>
                    <textarea
                      id="cms-hero-summary"
                      rows={2}
                      value={settingsDraft.heroSummary ?? DEFAULT_SITE_SETTINGS.heroSummary}
                      onChange={(e) =>
                        setSettingsDraft((p) => ({ ...p, heroSummary: e.target.value }))
                      }
                      className="w-full px-3 py-2.5 rounded-xl bg-[#070d1f] border border-white/15 text-white leading-relaxed"
                    />
                  </div>
                  <div className="md:col-span-5">
                    <label htmlFor="cms-about-sub" className="block font-cascadia text-slate-300 mb-1">
                      About Section Subheadline (under ABOUT ME marquee)
                    </label>
                    <input
                      id="cms-about-sub"
                      type="text"
                      value={settingsDraft.aboutSubheadline ?? DEFAULT_SITE_SETTINGS.aboutSubheadline}
                      onChange={(e) =>
                        setSettingsDraft((p) => ({ ...p, aboutSubheadline: e.target.value }))
                      }
                      className="w-full px-3 py-2.5 rounded-xl bg-[#070d1f] border border-white/15 text-white"
                    />
                  </div>
                </div>

                {/* Row 3: Greeting & Display Name */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label htmlFor="cms-about-greeting" className="block font-cascadia text-slate-300 mb-1">
                      About Greeting
                    </label>
                    <input
                      id="cms-about-greeting"
                      type="text"
                      value={settingsDraft.aboutGreeting ?? DEFAULT_SITE_SETTINGS.aboutGreeting}
                      onChange={(e) =>
                        setSettingsDraft((p) => ({ ...p, aboutGreeting: e.target.value }))
                      }
                      placeholder="Hello, I'm"
                      className="w-full px-3 py-2.5 rounded-xl bg-[#070d1f] border border-white/15 text-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="cms-about-name1" className="block font-cascadia text-slate-300 mb-1">
                      Heading Name Line 1
                    </label>
                    <input
                      id="cms-about-name1"
                      type="text"
                      value={settingsDraft.aboutNameLine1 ?? DEFAULT_SITE_SETTINGS.aboutNameLine1}
                      onChange={(e) =>
                        setSettingsDraft((p) => ({ ...p, aboutNameLine1: e.target.value }))
                      }
                      className="w-full px-3 py-2.5 rounded-xl bg-[#070d1f] border border-white/15 text-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="cms-about-name2" className="block font-cascadia text-slate-300 mb-1">
                      Heading Name Line 2
                    </label>
                    <input
                      id="cms-about-name2"
                      type="text"
                      value={settingsDraft.aboutNameLine2 ?? DEFAULT_SITE_SETTINGS.aboutNameLine2}
                      onChange={(e) =>
                        setSettingsDraft((p) => ({ ...p, aboutNameLine2: e.target.value }))
                      }
                      className="w-full px-3 py-2.5 rounded-xl bg-[#070d1f] border border-white/15 text-white"
                    />
                  </div>
                </div>

                {/* Row 4: About Paragraphs */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="cms-about-p1" className="block font-cascadia text-slate-300 mb-1">
                      About Paragraph 1 (Education &amp; Lab Role)
                    </label>
                    <textarea
                      id="cms-about-p1"
                      rows={4}
                      value={settingsDraft.aboutParagraph1 ?? DEFAULT_SITE_SETTINGS.aboutParagraph1}
                      onChange={(e) =>
                        setSettingsDraft((p) => ({ ...p, aboutParagraph1: e.target.value }))
                      }
                      className="w-full px-3 py-2.5 rounded-xl bg-[#070d1f] border border-white/15 text-white leading-relaxed"
                    />
                  </div>
                  <div>
                    <label htmlFor="cms-about-p2" className="block font-cascadia text-slate-300 mb-1">
                      About Paragraph 2 (Internships, QA &amp; Highlights)
                    </label>
                    <textarea
                      id="cms-about-p2"
                      rows={4}
                      value={settingsDraft.aboutParagraph2 ?? DEFAULT_SITE_SETTINGS.aboutParagraph2}
                      onChange={(e) =>
                        setSettingsDraft((p) => ({ ...p, aboutParagraph2: e.target.value }))
                      }
                      className="w-full px-3 py-2.5 rounded-xl bg-[#070d1f] border border-white/15 text-white leading-relaxed"
                    />
                  </div>
                </div>

                {/* Row 5: Highlight Badges & Quote */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                  <div className="md:col-span-5 space-y-2">
                    <label htmlFor="cms-about-highlights" className="block font-cascadia text-slate-300">
                      About Highlight Badges (comma or newline separated)
                    </label>
                    <textarea
                      id="cms-about-highlights"
                      rows={2}
                      value={
                        Array.isArray(settingsDraft.aboutHighlights)
                          ? settingsDraft.aboutHighlights.join(', ')
                          : settingsDraft.aboutHighlights ??
                            DEFAULT_SITE_SETTINGS.aboutHighlights.join(', ')
                      }
                      onChange={(e) =>
                        setSettingsDraft((p) => ({ ...p, aboutHighlights: e.target.value }))
                      }
                      className="w-full px-3 py-2 rounded-xl bg-[#070d1f] border border-white/15 text-white"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {normalizeHighlights(settingsDraft.aboutHighlights).map((chip) => (
                        <span
                          key={chip}
                          className="px-2 py-0.5 rounded bg-[#141f3d] border border-cyan-400/30 text-[10px] text-cyan-100"
                        >
                          {chip}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="md:col-span-5">
                    <label htmlFor="cms-about-quote" className="block font-cascadia text-slate-300 mb-1">
                      Closing Quote Text
                    </label>
                    <input
                      id="cms-about-quote"
                      type="text"
                      value={settingsDraft.aboutQuote ?? DEFAULT_SITE_SETTINGS.aboutQuote}
                      onChange={(e) =>
                        setSettingsDraft((p) => ({ ...p, aboutQuote: e.target.value }))
                      }
                      placeholder="Success follows those who put in the effort."
                      className="w-full px-3 py-2.5 rounded-xl bg-[#070d1f] border border-white/15 text-white"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label htmlFor="cms-about-quote-author" className="block font-cascadia text-slate-300 mb-1">
                      Quote Author
                    </label>
                    <input
                      id="cms-about-quote-author"
                      type="text"
                      value={settingsDraft.aboutQuoteAuthor ?? DEFAULT_SITE_SETTINGS.aboutQuoteAuthor}
                      onChange={(e) =>
                        setSettingsDraft((p) => ({ ...p, aboutQuoteAuthor: e.target.value }))
                      }
                      placeholder="Nadhil Arsy"
                      className="w-full px-3 py-2.5 rounded-xl bg-[#070d1f] border border-white/15 text-white"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
                  <button
                    type="submit"
                    className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[42px] rounded-xl bg-[#00ffdc] text-[#060010] font-bold text-xs hover:bg-cyan-300"
                  >
                    <FaCheck />
                    <span>Save About, GPA &amp; Quote Realtime</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setConfirmState({
                        title: 'Reset About, GPA & Quote to Defaults',
                        message:
                          'Restore GPA card, Hero summary, About bio paragraphs, badges, and quote back to the original verified defaults?',
                        confirmLabel: 'Reset Content',
                        onConfirm: async () => {
                          const restored = {
                            ...settingsDraft,
                            heroSummary: DEFAULT_SITE_SETTINGS.heroSummary,
                            gpaValue: DEFAULT_SITE_SETTINGS.gpaValue,
                            gpaTitle: DEFAULT_SITE_SETTINGS.gpaTitle,
                            gpaDescription: DEFAULT_SITE_SETTINGS.gpaDescription,
                            aboutSubheadline: DEFAULT_SITE_SETTINGS.aboutSubheadline,
                            aboutGreeting: DEFAULT_SITE_SETTINGS.aboutGreeting,
                            aboutNameLine1: DEFAULT_SITE_SETTINGS.aboutNameLine1,
                            aboutNameLine2: DEFAULT_SITE_SETTINGS.aboutNameLine2,
                            aboutParagraph1: DEFAULT_SITE_SETTINGS.aboutParagraph1,
                            aboutParagraph2: DEFAULT_SITE_SETTINGS.aboutParagraph2,
                            aboutHighlights: [...DEFAULT_SITE_SETTINGS.aboutHighlights],
                            aboutQuote: DEFAULT_SITE_SETTINGS.aboutQuote,
                            aboutQuoteAuthor: DEFAULT_SITE_SETTINGS.aboutQuoteAuthor
                          };
                          setSettingsDraft(restored);
                          await saveSiteSettings(restored);
                          notify({
                            type: 'success',
                            text: 'Restored About, GPA & Quote to verified defaults.'
                          });
                        }
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#070d1f] border border-white/15 text-xs text-slate-300 hover:border-amber-400/50 hover:text-amber-200"
                  >
                    <FaUndo className="w-3 h-3" />
                    <span>Reset to Defaults</span>
                  </button>
                </div>
              </form>
            </div>
          )}
        </main>
      </div>

      {/* Command Palette (Ctrl+K) */}
      {paletteOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Global Admin Search"
          className="fixed inset-0 z-[110] bg-black/75 backdrop-blur-sm flex items-start justify-center pt-20 p-4"
          onClick={() => setPaletteOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-2xl bg-[#0b1124] border border-cyan-400/40 shadow-2xl overflow-hidden"
          >
            <div className="flex items-center gap-3 px-4 py-3 border-b border-white/10">
              <FaSearch className="text-[#00ffdc]" />
              <input
                type="text"
                autoFocus
                value={paletteQuery}
                onChange={(e) => setPaletteQuery(e.target.value)}
                placeholder="Type a section, project, certificate, or sender..."
                className="flex-1 bg-transparent text-sm text-white placeholder-slate-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setPaletteOpen(false)}
                className="font-cascadia text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-300"
              >
                Esc
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-white/10">
              {paletteHits.map((hit) => (
                <button
                  key={hit.id}
                  type="button"
                  onClick={() => {
                    hit.action();
                    setPaletteOpen(false);
                    setPaletteQuery('');
                  }}
                  className="w-full text-left px-4 py-3 hover:bg-white/[0.04] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white truncate">{hit.title}</p>
                    <p className="text-[11px] text-slate-400 truncate">{hit.subtitle}</p>
                  </div>
                  <span className="font-cascadia text-[10px] px-2 py-0.5 rounded bg-cyan-500/15 text-[#00ffdc]">
                    {hit.kind}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Confirm Delete Modal */}
      {confirmState && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-modal-title"
          className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setConfirmState(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-[#0b1124] border border-red-400/40 shadow-2xl p-6 space-y-4"
          >
            <h3 id="confirm-modal-title" className="text-base font-bold text-white">
              {confirmState.title}
            </h3>
            <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
              {confirmState.message}
            </p>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConfirmState(null)}
                className="px-4 py-2 rounded-xl bg-[#070d1f] border border-white/15 text-xs font-semibold text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const action = confirmState.onConfirm;
                  setConfirmState(null);
                  await action?.();
                }}
                className={`px-4 py-2 rounded-xl font-bold text-xs ${
                  confirmState.tone === 'warning'
                    ? 'bg-amber-400 text-[#060010] hover:bg-amber-300'
                    : 'bg-red-500 text-white hover:bg-red-400'
                }`}
              >
                {confirmState.confirmLabel || 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Status & Undo Toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-[130] max-w-md rounded-2xl bg-[#0b1124] border border-[#00ffdc]/55 shadow-2xl px-4 py-3 flex items-center gap-3 text-xs"
        >
          <FaCheckCircle
            className={`flex-shrink-0 ${
              toast.type === 'error' ? 'text-red-400' : 'text-[#00ffdc]'
            }`}
          />
          <span className="text-white flex-1">{toast.text}</span>
          {toast.undo && (
            <button
              type="button"
              onClick={handleUndoClick}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#00ffdc] text-[#060010] font-bold hover:bg-cyan-300"
            >
              <FaUndo className="w-3 h-3" />
              <span>Undo</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="text-slate-400 hover:text-white"
          >
            <FaTimes />
          </button>
        </div>
      )}
    </div>
  );
};

export default AdminDashboard;

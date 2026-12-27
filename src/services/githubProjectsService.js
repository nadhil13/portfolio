import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { DEFAULT_PROJECTS_CURATION } from '../data/curationDefaults';
import { canUseFirestoreCloudStorage } from './firestoreFileStore';

const GITHUB_CACHE_KEY = 'nadhil_github_repos_cache_v2';
const GITHUB_SYNC_EVENT = 'nadhil:github-sync-updated';
const GITHUB_SYNC_CHANNEL = 'nadhil_portfolio_github_sync_channel';
const CURATION_LOCAL_KEY = 'nadhil_projects_curation_v5';
const CURATION_EVENT = 'nadhil:projects-curation-updated';
const CURATION_CHANNEL = 'nadhil_portfolio_curation_channel';

export function pickNewerIso(a, b) {
  const ta = a ? Date.parse(a) : NaN;
  const tb = b ? Date.parse(b) : NaN;
  if (Number.isNaN(ta) && Number.isNaN(tb)) return null;
  if (Number.isNaN(ta)) return b;
  if (Number.isNaN(tb)) return a;
  return tb > ta ? b : a;
}

// Unified WIB timestamp formatter shared across Admin Overview, Admin Projects, and Public Showcase
export function formatGitHubSyncWib(iso) {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Never';
  try {
    const formatted = d.toLocaleString('en-GB', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    });
    return `${formatted.replace(',', '')} WIB`;
  } catch {
    return String(iso);
  }
}

function broadcastGitHubSync(payload) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(GITHUB_SYNC_EVENT, { detail: payload }));
  }
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const ch = new BroadcastChannel(GITHUB_SYNC_CHANNEL);
      ch.postMessage({
        lastSyncedAt: payload?.lastSyncedAt || null,
        totalRepos: payload?.repos?.length || payload?.totalRepos || 0,
        stale: Boolean(payload?.stale),
        ts: Date.now()
      });
      ch.close();
    } catch {
      // ignore
    }
  }
}

const readLocalJson = (key) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const writeLocalJson = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
};

const LEGACY_COVER_BY_BASENAME = {
  'analog.jpg': '/project-covers/analog.jpg',
  'metnum.jpg': '/project-covers/metnum.jpg',
  'perdana.jpg': '/project-covers/perdana.jpg',
  'porto.jpg': '/project-covers/porto.jpg'
};

const LEGACY_COVER_BY_REPO = {
  algovision: '/project-covers/analog.jpg',
  metnum: '/project-covers/metnum.jpg',
  'website-perdana': '/project-covers/perdana.jpg',
  portodils: '/project-covers/porto.jpg'
};

// Heals legacy Vite dev-mode (/src/assets/images/...) or stale hashed (/assets/...-HASH.jpg)
// cover paths stored in Firestore so hidden or restored projects never show broken 404 covers.
export function normalizeProjectCoverUrl(url, repoKey = '') {
  const raw = String(url || '').trim();
  if (!raw) return '';
  if (raw.startsWith('blob:')) {
    return LEGACY_COVER_BY_REPO[repoKey] || '';
  }
  if (raw.startsWith('/src/assets/images/')) {
    const base = raw.split('/').pop()?.toLowerCase() || '';
    return LEGACY_COVER_BY_BASENAME[base] || LEGACY_COVER_BY_REPO[repoKey] || '';
  }
  const hashedMatch = raw.match(/^\/assets\/(analog|metnum|perdana|porto)-[a-zA-Z0-9_-]+\.jpg$/i);
  if (hashedMatch) {
    return `/project-covers/${hashedMatch[1].toLowerCase()}.jpg`;
  }
  return raw;
}

export function mergeCurationWithDefaults(remoteOrLocal) {
  if (!remoteOrLocal || typeof remoteOrLocal !== 'object') {
    return DEFAULT_PROJECTS_CURATION;
  }
  const mergedOverrides = { ...DEFAULT_PROJECTS_CURATION.overrides };

  // Saved before this release: keep the owner's visibility, order and cover choices, but use the corrected texts.
  const savedAt = Date.parse(remoteOrLocal.updatedAt || '') || 0;
  if (savedAt < Date.parse(DEFAULT_PROJECTS_CURATION.updatedAt)) {
    Object.entries(remoteOrLocal.overrides || {}).forEach(([repoKey, custom]) => {
      if (!mergedOverrides[repoKey]) {
        mergedOverrides[repoKey] = custom;
        return;
      }
      const kept = {};
      ['visible', 'featured', 'order'].forEach((key) => {
        if (custom?.[key] !== undefined) kept[key] = custom[key];
      });
      mergedOverrides[repoKey] = { ...mergedOverrides[repoKey], ...kept };
    });
    return { ...DEFAULT_PROJECTS_CURATION, overrides: mergedOverrides };
  }
  if (remoteOrLocal.overrides && typeof remoteOrLocal.overrides === 'object') {
    Object.entries(remoteOrLocal.overrides).forEach(([repoKey, custom]) => {
      const nextEntry = {
        ...(mergedOverrides[repoKey] || {}),
        ...custom
      };
      if (typeof nextEntry.image === 'string') {
        nextEntry.image = normalizeProjectCoverUrl(nextEntry.image, repoKey);
      }
      mergedOverrides[repoKey] = nextEntry;
    });
  }
  const manualProjects = (
    Array.isArray(remoteOrLocal.manualProjects)
      ? remoteOrLocal.manualProjects
      : DEFAULT_PROJECTS_CURATION.manualProjects
  ).map((m) => ({
    ...m,
    image: normalizeProjectCoverUrl(m.image, m.repoKey)
  }));
  return {
    ...DEFAULT_PROJECTS_CURATION,
    ...remoteOrLocal,
    overrides: mergedOverrides,
    manualProjects
  };
}

export async function fetchSyncedGitHubRepos({ force = false } = {}) {
  const cached = readLocalJson(GITHUB_CACHE_KEY);

  try {
    const url = force ? '/api/github-projects?force=1' : '/api/github-projects';
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      cache: force ? 'no-store' : 'default'
    });
    const data = await response.json();

    if (data && Array.isArray(data.repos) && data.repos.length > 0) {
      const effectiveTimestamp = force
        ? new Date().toISOString()
        : pickNewerIso(cached?.lastSyncedAt, data.lastSyncedAt) || new Date().toISOString();
      const enriched = {
        ...data,
        lastSyncedAt: effectiveTimestamp,
        totalRepos: data.repos.length
      };
      writeLocalJson(GITHUB_CACHE_KEY, enriched);
      broadcastGitHubSync(enriched);

      // Persist authoritative Sync Now timestamp to Firestore (non-blocking) for global realtime consistency
      if (force && canUseFirestoreCloudStorage()) {
        setDoc(
          doc(db, 'portfolio_config', 'github_sync'),
          {
            lastSyncedAt: effectiveTimestamp,
            totalRepos: data.repos.length,
            source: data.source || 'github-live',
            updatedAt: effectiveTimestamp
          },
          { merge: true }
        ).catch(() => {});
      }

      return enriched;
    }

    if (cached && Array.isArray(cached.repos) && cached.repos.length > 0) {
      return {
        ...cached,
        stale: true,
        source: 'browser-cache',
        statusMessage: data?.statusMessage || 'Using last saved GitHub cache.'
      };
    }

    return data || { ok: false, repos: [], stale: true, lastSyncedAt: null, statusMessage: 'No GitHub repos returned.' };
  } catch (err) {
    if (cached && Array.isArray(cached.repos) && cached.repos.length > 0) {
      return {
        ...cached,
        stale: true,
        source: 'browser-cache',
        statusMessage: `GitHub endpoint unreachable (${err.message}); showing last cached sync.`
      };
    }
    return {
      ok: false,
      repos: [],
      stale: true,
      lastSyncedAt: null,
      statusMessage: `GitHub sync unavailable (${err.message}). Showing curated entries.`
    };
  }
}

// Realtime subscription keeping Last GitHub Sync timestamp consistent across Admin Overview, Admin Projects, and Public Showcase
export function subscribeGitHubSyncMeta(onUpdate) {
  let active = true;
  let latestIso = null;

  const emitFromCache = (overrideMeta = null) => {
    if (!active) return;
    const cached = readLocalJson(GITHUB_CACHE_KEY);
    const candidateIso = pickNewerIso(
      latestIso,
      pickNewerIso(cached?.lastSyncedAt, overrideMeta?.lastSyncedAt)
    );
    if (candidateIso) latestIso = candidateIso;
    onUpdate({
      lastSyncedAt: latestIso,
      repos: Array.isArray(cached?.repos) ? cached.repos : null,
      stale: Boolean(overrideMeta?.stale ?? cached?.stale ?? false),
      statusMessage: overrideMeta?.statusMessage || cached?.statusMessage || ''
    });
  };

  emitFromCache();

  const onLocalEvent = (ev) => emitFromCache(ev?.detail || null);
  const onStorage = (e) => {
    if (!e.key || e.key === GITHUB_CACHE_KEY) emitFromCache();
  };

  if (typeof window !== 'undefined') {
    window.addEventListener(GITHUB_SYNC_EVENT, onLocalEvent);
    window.addEventListener('storage', onStorage);
  }

  let channel = null;
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(GITHUB_SYNC_CHANNEL);
      channel.onmessage = (ev) => emitFromCache(ev?.data || null);
    } catch {
      channel = null;
    }
  }

  let unsubFirestore = null;
  if (db) {
    try {
      unsubFirestore = onSnapshot(
        doc(db, 'portfolio_config', 'github_sync'),
        (snap) => {
          if (snap.exists()) {
            const remote = snap.data();
            if (remote?.lastSyncedAt) {
              emitFromCache({ lastSyncedAt: remote.lastSyncedAt, stale: false });
            }
          }
        },
        () => {
          // ignore if offline
        }
      );
    } catch {
      // ignore
    }
  }

  return () => {
    active = false;
    if (typeof window !== 'undefined') {
      window.removeEventListener(GITHUB_SYNC_EVENT, onLocalEvent);
      window.removeEventListener('storage', onStorage);
    }
    if (channel) channel.close();
    if (unsubFirestore) unsubFirestore();
  };
}

export function subscribeProjectsCuration(onUpdate, onFirestoreStatus) {
  const initialLocal = mergeCurationWithDefaults(readLocalJson(CURATION_LOCAL_KEY));
  onUpdate(initialLocal);

  let unsubFirestore = null;

  if (db) {
    try {
      const ref = doc(db, 'portfolio_config', 'projects');
      unsubFirestore = onSnapshot(
        ref,
        (snap) => {
          onFirestoreStatus?.({ connected: true, mode: 'firestore-realtime' });
          if (snap.exists()) {
            const merged = mergeCurationWithDefaults(snap.data());
            writeLocalJson(CURATION_LOCAL_KEY, merged);
            onUpdate(merged);
          }
        },
        (error) => {
          // Graceful fallback if Firestore security rules for portfolio_config are not yet deployed
          onFirestoreStatus?.({
            connected: false,
            mode: 'local-sync',
            reason: error?.code || 'permission-denied'
          });
        }
      );
    } catch {
      onFirestoreStatus?.({ connected: false, mode: 'local-sync' });
    }
  }

  const handleLocalChange = () => {
    onUpdate(mergeCurationWithDefaults(readLocalJson(CURATION_LOCAL_KEY)));
  };

  window.addEventListener(CURATION_EVENT, handleLocalChange);
  window.addEventListener('storage', (e) => {
    if (e.key === CURATION_LOCAL_KEY) handleLocalChange();
  });

  let channel = null;
  if (typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel(CURATION_CHANNEL);
    channel.onmessage = handleLocalChange;
  }

  return () => {
    if (unsubFirestore) unsubFirestore();
    window.removeEventListener(CURATION_EVENT, handleLocalChange);
    if (channel) channel.close();
  };
}

export async function saveProjectsCuration(nextCuration) {
  const sanitizedOverrides = {};
  Object.entries(nextCuration?.overrides || {}).forEach(([repoKey, ov]) => {
    sanitizedOverrides[repoKey] = {
      ...ov,
      ...(typeof ov?.image === 'string'
        ? { image: normalizeProjectCoverUrl(ov.image, repoKey) }
        : {})
    };
  });

  const payload = {
    ...nextCuration,
    overrides: sanitizedOverrides,
    updatedAt: new Date().toISOString()
  };

  writeLocalJson(CURATION_LOCAL_KEY, payload);
  window.dispatchEvent(new CustomEvent(CURATION_EVENT));
  if (typeof BroadcastChannel !== 'undefined') {
    const channel = new BroadcastChannel(CURATION_CHANNEL);
    channel.postMessage({ updatedAt: payload.updatedAt });
    channel.close();
  }

  if (db) {
    try {
      await setDoc(doc(db, 'portfolio_config', 'projects'), payload, { merge: true });
      return { savedToFirestore: true, payload };
    } catch (err) {
      return { savedToFirestore: false, error: err?.code || err?.message, payload };
    }
  }
  return { savedToFirestore: false, payload };
}

// Combine live GitHub repo telemetry with Admin curation overrides + manual projects (e.g. SIPETRI).
export function buildMergedProjects(githubRepos = [], curation = DEFAULT_PROJECTS_CURATION) {
  const safeCuration = mergeCurationWithDefaults(curation);
  const overrides = safeCuration.overrides || {};
  const defaultVisibleSet = new Set(safeCuration.defaultVisibleRepoKeys || []);
  const repoMap = new Map();

  githubRepos.forEach((repo) => {
    repoMap.set(repo.name, repo);
  });

  const merged = [];
  const handledKeys = new Set();

  // 1. Live GitHub repos merged with non-destructive overrides
  githubRepos.forEach((repo, idx) => {
    handledKeys.add(repo.name);
    const ov = overrides[repo.name] || {};
    const isProfileOrPortfolio = repo.name.toLowerCase() === 'nadhil13' || repo.name.toLowerCase() === 'portfolio';

    let visible;
    if (typeof ov.visible === 'boolean') {
      visible = ov.visible;
    } else if (isProfileOrPortfolio || repo.fork || repo.archived) {
      visible = false;
    } else {
      visible = defaultVisibleSet.has(repo.name);
    }

    const tech =
      Array.isArray(ov.tech) && ov.tech.length > 0
        ? ov.tech
        : [
            ...(repo.language ? [repo.language] : []),
            ...(Array.isArray(repo.topics) ? repo.topics.slice(0, 4) : [])
          ];

    const resolvedLiveUrl = ov.hideHomepage
      ? ''
      : typeof ov.liveUrl === 'string'
        ? ov.liveUrl
        : repo.homepage || '';

    merged.push({
      id: `gh-${repo.id || repo.name}`,
      repoKey: repo.name,
      isManual: false,
      fromGitHub: true,
      visible,
      featured: Boolean(ov.featured),
      order: typeof ov.order === 'number' ? ov.order : 100 + idx,
      category: ov.category || 'Web/Apps',
      title: ov.title || repo.name,
      subtitle: ov.subtitle || (repo.language ? `${repo.language} Repository` : 'GitHub Repository'),
      period: ov.period || (repo.pushed_at ? new Date(repo.pushed_at).getFullYear().toString() : ''),
      organization: ov.organization || 'GitHub · nadhil13',
      description: ov.description || repo.description || 'Public GitHub repository.',
      problem: ov.problem || repo.description || 'Public repository maintained on GitHub.',
      role: ov.role || 'Developer / Maintainer.',
      tech: tech.length > 0 ? tech : ['Repository'],
      outcomes: Array.isArray(ov.outcomes) ? ov.outcomes : [],
      metrics: Array.isArray(ov.metrics) ? ov.metrics : [],
      metricSummary: ov.metricSummary || '',
      coverCode: ov.coverCode || '',
      coverAccent: ov.coverAccent || '',
      image: normalizeProjectCoverUrl(ov.image || '', repo.name),
      coverFocalPoint: ov.coverFocalPoint || '50% 50%',
      coverLocalBlobId: ov.coverLocalBlobId || '',
      coverStoragePath: ov.coverStoragePath || '',
      gallery: Array.isArray(ov.gallery) ? ov.gallery : [],
      liveUrl: resolvedLiveUrl,
      liveLabel: ov.liveLabel || 'Live',
      html_url: repo.html_url,
      internalOnly: Boolean(ov.internalOnly),
      honestNote: ov.honestNote || '',
      // Real-time GitHub telemetry
      language: repo.language || '',
      topics: repo.topics || [],
      stars: Number(repo.stargazers_count || 0),
      forks: Number(repo.forks_count || 0),
      updatedAt: repo.updated_at || '',
      pushedAt: repo.pushed_at || '',
      archived: Boolean(repo.archived),
      fork: Boolean(repo.fork),
      defaultBranch: repo.default_branch || 'main'
    });
  });

  // 2. Fallback for curated overrides if GitHub API was completely unreachable on first load
  if (githubRepos.length === 0) {
    Object.entries(overrides).forEach(([repoKey, ov], idx) => {
      if (handledKeys.has(repoKey)) return;
      if (ov.visible !== true && !ov.title) return;
      merged.push({
        id: `fallback-${repoKey}`,
        repoKey,
        isManual: false,
        fromGitHub: false,
        visible: Boolean(ov.visible),
        featured: Boolean(ov.featured),
        order: typeof ov.order === 'number' ? ov.order : 100 + idx,
        category: ov.category || 'Web/Apps',
        title: ov.title || repoKey,
        subtitle: ov.subtitle || '',
        period: ov.period || '',
        organization: ov.organization || 'GitHub · nadhil13',
        description: ov.description || '',
        problem: ov.problem || ov.description || '',
        role: ov.role || '',
        tech: Array.isArray(ov.tech) ? ov.tech : [],
        outcomes: Array.isArray(ov.outcomes) ? ov.outcomes : [],
        metrics: Array.isArray(ov.metrics) ? ov.metrics : [],
        metricSummary: ov.metricSummary || '',
        coverCode: ov.coverCode || '',
        coverAccent: ov.coverAccent || '',
        image: normalizeProjectCoverUrl(ov.image || '', repoKey),
        coverFocalPoint: ov.coverFocalPoint || '50% 50%',
        coverLocalBlobId: ov.coverLocalBlobId || '',
        coverStoragePath: ov.coverStoragePath || '',
        gallery: Array.isArray(ov.gallery) ? ov.gallery : [],
        liveUrl: ov.hideHomepage ? '' : ov.liveUrl || '',
        liveLabel: ov.liveLabel || 'Live',
        html_url: `https://github.com/nadhil13/${repoKey}`,
        internalOnly: Boolean(ov.internalOnly),
        honestNote: ov.honestNote || '',
        language: ov.tech?.[0] || '',
        topics: [],
        stars: 0,
        forks: 0,
        updatedAt: '',
        pushedAt: '',
        archived: false,
        fork: false,
        defaultBranch: 'main'
      });
    });
  }

  // 3. Manual curated projects (e.g. SIPETRI + real internal 3D showcase items), supporting Admin overrides too
  (safeCuration.manualProjects || []).forEach((item, idx) => {
    const ov = overrides[item.repoKey] || {};
    merged.push({
      ...item,
      ...ov,
      id: item.id,
      repoKey: item.repoKey,
      isManual: true,
      fromGitHub: false,
      visible: typeof ov.visible === 'boolean' ? ov.visible : item.visible !== false,
      featured: typeof ov.featured === 'boolean' ? ov.featured : Boolean(item.featured),
      order: typeof ov.order === 'number' ? ov.order : typeof item.order === 'number' ? item.order : 50 + idx,
      coverFocalPoint: ov.coverFocalPoint || item.coverFocalPoint || '50% 50%',
      image: normalizeProjectCoverUrl(typeof ov.image === 'string' ? ov.image : item.image || '', item.repoKey)
    });
  });

  merged.sort((a, b) => {
    if (a.featured !== b.featured) return a.featured ? -1 : 1;
    if (a.order !== b.order) return a.order - b.order;
    return new Date(b.pushedAt || 0) - new Date(a.pushedAt || 0);
  });

  return merged;
}

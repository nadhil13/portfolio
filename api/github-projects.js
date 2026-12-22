// Serverless proxy for GitHub public repositories (Vercel Function + Vite local middleware).
// Never exposes GITHUB_TOKEN to the browser; uses ETag + in-memory cache to protect rate limits.

const GITHUB_USERNAME = 'nadhil13';
const CACHE_TTL_MS = 5 * 60 * 1000;

let memoryCache = {
  etag: null,
  repos: null,
  fetchedAt: 0,
  lastSyncedAt: null
};

const normalizeRepo = (repo) => ({
  id: String(repo.id),
  repoKey: repo.name,
  name: repo.name,
  full_name: repo.full_name,
  description: repo.description || '',
  language: repo.language || '',
  languages: repo.language ? [repo.language] : [],
  topics: Array.isArray(repo.topics) ? repo.topics : [],
  stargazers_count: Number(repo.stargazers_count || 0),
  forks_count: Number(repo.forks_count || 0),
  updated_at: repo.updated_at || '',
  pushed_at: repo.pushed_at || '',
  homepage: typeof repo.homepage === 'string' ? repo.homepage.trim() : '',
  html_url: repo.html_url || '',
  archived: Boolean(repo.archived),
  fork: Boolean(repo.fork),
  default_branch: repo.default_branch || 'main'
});

export async function fetchGitHubReposWithCache({ force = false, token = '' } = {}) {
  const now = Date.now();

  if (!force && memoryCache.repos && now - memoryCache.fetchedAt < CACHE_TTL_MS) {
    return {
      ok: true,
      source: 'memory-cache',
      stale: false,
      lastSyncedAt: memoryCache.lastSyncedAt,
      totalRepos: memoryCache.repos.length,
      repos: memoryCache.repos,
      statusMessage: 'Serving fresh cached GitHub data.'
    };
  }

  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'nadhil-portfolio-github-sync',
    'X-GitHub-Api-Version': '2022-11-28'
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (memoryCache.etag && !force) {
    headers['If-None-Match'] = memoryCache.etag;
  }

  try {
    const response = await fetch(
      `https://api.github.com/users/${GITHUB_USERNAME}/repos?per_page=100&sort=pushed&direction=desc`,
      { headers }
    );

    if (response.status === 304 && memoryCache.repos) {
      memoryCache.fetchedAt = now;
      memoryCache.lastSyncedAt = new Date(now).toISOString();
      return {
        ok: true,
        source: 'github-etag-304',
        stale: false,
        lastSyncedAt: memoryCache.lastSyncedAt,
        totalRepos: memoryCache.repos.length,
        repos: memoryCache.repos,
        statusMessage: 'GitHub unchanged (304 Not Modified).'
      };
    }

    if (!response.ok) {
      throw new Error(`GitHub API responded with HTTP ${response.status}`);
    }

    const rawList = await response.json();
    const normalized = Array.isArray(rawList) ? rawList.map(normalizeRepo) : [];
    const newEtag = response.headers.get('etag');

    memoryCache = {
      etag: newEtag || memoryCache.etag,
      repos: normalized,
      fetchedAt: now,
      lastSyncedAt: new Date(now).toISOString()
    };

    return {
      ok: true,
      source: 'github-live',
      stale: false,
      lastSyncedAt: memoryCache.lastSyncedAt,
      totalRepos: normalized.length,
      repos: normalized,
      statusMessage: 'Synced live from GitHub API.'
    };
  } catch (err) {
    if (memoryCache.repos) {
      return {
        ok: true,
        source: 'stale-cache',
        stale: true,
        lastSyncedAt: memoryCache.lastSyncedAt,
        totalRepos: memoryCache.repos.length,
        repos: memoryCache.repos,
        statusMessage: `GitHub unavailable (${err.message}); showing last synced cache.`
      };
    }

    return {
      ok: false,
      source: 'error',
      stale: true,
      lastSyncedAt: null,
      totalRepos: 0,
      repos: [],
      statusMessage: `GitHub sync failed: ${err.message}`
    };
  }
}

export default async function handler(req, res) {
  const force = req.query?.force === '1' || req.query?.force === 'true';
  const token = process.env.GITHUB_TOKEN || '';

  const payload = await fetchGitHubReposWithCache({ force, token });
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', force ? 'no-store' : 'public, s-maxage=300, stale-while-revalidate=600');
  res.status(payload.ok ? 200 : 502).json(payload);
}

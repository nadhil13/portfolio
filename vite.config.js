import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fetchGitHubReposWithCache } from './api/github-projects.js';
import { handleAdminAuthRequest } from './api/admin-auth.js';

const MANAGED_LOCAL_KEYS = [
  'ADMIN_EMAIL',
  'ADMIN_PASSWORD',
  'ADMIN_PASSWORD_SHA256',
  'ADMIN_SESSION_SECRET',
  'GITHUB_TOKEN'
];

function loadLocalEnvVars() {
  // Always sync managed keys directly from .env / .env.local so edits take effect immediately
  const fileValues = {};
  const envFiles = ['.env', '.env.local'];
  for (const name of envFiles) {
    const full = path.resolve(process.cwd(), name);
    if (!fs.existsSync(full)) continue;
    const lines = fs.readFileSync(full, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      const val = trimmed.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
      fileValues[key] = val;
    }
  }

  for (const key of MANAGED_LOCAL_KEYS) {
    if (key in fileValues) {
      process.env[key] = fileValues[key];
    } else if (Object.keys(fileValues).length > 0) {
      delete process.env[key];
    }
  }
}

function localApiPlugin() {
  const attachMiddleware = (middlewares) => {
    loadLocalEnvVars();

    middlewares.use('/api/github-projects', async (req, res) => {
      try {
        const parsedUrl = new URL(req.url || '/', 'http://localhost');
        const force = parsedUrl.searchParams.get('force') === '1' || parsedUrl.searchParams.get('force') === 'true';
        const token = process.env.GITHUB_TOKEN || '';
        const payload = await fetchGitHubReposWithCache({ force, token });

        res.statusCode = payload.ok ? 200 : 502;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', force ? 'no-store' : 'public, max-age=120');
        res.end(JSON.stringify(payload));
      } catch (err) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ ok: false, repos: [], statusMessage: err.message }));
      }
    });

    middlewares.use('/api/admin-auth', async (req, res) => {
      loadLocalEnvVars();
      await handleAdminAuthRequest(req, res);
    });
  };

  return {
    name: 'local-portfolio-api',
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    }
  };
}

export default defineConfig({
  plugins: [react(), localApiPlugin()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'react-vendor',
              test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/,
              priority: 20
            },
            {
              name: 'animation-vendor',
              test: /[\\/]node_modules[\\/](framer-motion|motion|gsap|lenis)[\\/]/,
              priority: 15
            },
            {
              name: 'ui-vendor',
              test: /[\\/]node_modules[\\/](lucide-react|react-icons)[\\/]/,
              priority: 15
            },
            {
              name: 'utils-vendor',
              test: /[\\/]node_modules[\\/](clsx|tailwind-merge)[\\/]/,
              priority: 10
            }
          ]
        }
      }
    },
    chunkSizeWarningLimit: 1000
  }
});

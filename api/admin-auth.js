import crypto from 'node:crypto';

const COOKIE_NAME = 'nadhil_admin_session';
const SESSION_TTL_MS = 60 * 60 * 1000; // 1 hour

function getSecret() {
  return (
    process.env.ADMIN_SESSION_SECRET ||
    process.env.ADMIN_PASSWORD_SHA256 ||
    process.env.ADMIN_PASSWORD ||
    'ephemeral-local-dev-secret-change-in-prod'
  );
}

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signToken(payloadObj) {
  const data = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSecret()).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifyToken(token) {
  if (!token || !token.includes('.')) return null;
  const [data, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', getSecret()).update(data).digest('base64url');
  if (!safeEqual(sig, expected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(header = '') {
  const map = {};
  String(header)
    .split(';')
    .forEach((part) => {
      const idx = part.indexOf('=');
      if (idx > 0) {
        map[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
      }
    });
  return map;
}

function buildCookie(value, maxAgeSeconds) {
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${maxAgeSeconds}`
  ];
  if (process.env.VERCEL || process.env.NODE_ENV === 'production') {
    parts.push('Secure');
  }
  return parts.join('; ');
}

function verifyServerCredentials(email, password) {
  const configuredEmail = (process.env.ADMIN_EMAIL || 'nadhilarsy@gmail.com').trim().toLowerCase();
  const inputEmail = String(email || '').trim().toLowerCase();
  if (!safeEqual(inputEmail, configuredEmail)) return false;

  const expectedHash = process.env.ADMIN_PASSWORD_SHA256;
  if (expectedHash) {
    const candidateHash = crypto.createHash('sha256').update(String(password || '')).digest('hex');
    return safeEqual(candidateHash, expectedHash.trim().toLowerCase());
  }

  const expectedPlain = process.env.ADMIN_PASSWORD;
  if (expectedPlain) {
    return safeEqual(String(password || ''), expectedPlain);
  }

  return false;
}

export async function handleAdminAuthRequest(req, res, parsedBody = null) {
  const method = (req.method || 'GET').toUpperCase();
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  if (method === 'GET') {
    const cookies = parseCookies(req.headers?.cookie || '');
    const session = verifyToken(cookies[COOKIE_NAME]);
    if (!session) {
      res.statusCode = 200;
      res.end(
        JSON.stringify({
          authenticated: false,
          serverAuthConfigured: Boolean(process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD_SHA256)
        })
      );
      return;
    }
    res.statusCode = 200;
    res.end(
      JSON.stringify({
        authenticated: true,
        email: session.email,
        expiresAt: session.exp,
        authMode: 'server-session'
      })
    );
    return;
  }

  if (method === 'DELETE') {
    res.setHeader('Set-Cookie', buildCookie('', 0));
    res.statusCode = 200;
    res.end(JSON.stringify({ authenticated: false }));
    return;
  }

  if (method === 'POST') {
    let body = parsedBody;
    if (!body) {
      body = await new Promise((resolve) => {
        let raw = '';
        req.on('data', (chunk) => {
          raw += chunk;
        });
        req.on('end', () => {
          try {
            resolve(raw ? JSON.parse(raw) : {});
          } catch {
            resolve({});
          }
        });
      });
    }

    const configured = Boolean(process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD_SHA256);
    if (!configured) {
      res.statusCode = 503;
      res.end(
        JSON.stringify({
          authenticated: false,
          error:
            'Server admin credentials are not configured. Enable Firebase Auth (nadhilarsy@gmail.com) or set ADMIN_PASSWORD_SHA256 on the server.'
        })
      );
      return;
    }

    const ok = verifyServerCredentials(body.email, body.password);
    if (!ok) {
      res.statusCode = 401;
      res.end(JSON.stringify({ authenticated: false, error: 'Invalid admin email or password.' }));
      return;
    }

    const exp = Date.now() + SESSION_TTL_MS;
    const email = (process.env.ADMIN_EMAIL || 'nadhilarsy@gmail.com').trim().toLowerCase();
    const token = signToken({ email, exp });

    // For localhost HTTP preview, avoid Secure cookie flag if not HTTPS
    const isHttps =
      req.headers?.['x-forwarded-proto'] === 'https' || Boolean(process.env.VERCEL);
    const cookieParts = [
      `${COOKIE_NAME}=${encodeURIComponent(token)}`,
      'Path=/',
      'HttpOnly',
      'SameSite=Strict',
      `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`
    ];
    if (isHttps) cookieParts.push('Secure');

    res.setHeader('Set-Cookie', cookieParts.join('; '));
    res.statusCode = 200;
    res.end(
      JSON.stringify({
        authenticated: true,
        email,
        expiresAt: exp,
        authMode: 'server-session'
      })
    );
    return;
  }

  res.statusCode = 405;
  res.end(JSON.stringify({ error: 'Method not allowed' }));
}

export default async function handler(req, res) {
  return handleAdminAuthRequest(req, res, req.body || null);
}

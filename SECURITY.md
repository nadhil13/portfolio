# Security Policy

## Supported Versions

Only the latest deployment on the `main` branch is actively maintained with security updates.

| Version | Supported |
| :--- | :--- |
| `2.x` (`main`) | Yes |
| `< 2.0` | No |

---

## Reporting a Vulnerability

If you discover a security vulnerability in this portfolio, its serverless endpoints (`/api/*`), or its Firestore security rules, please report it responsibly **without** opening a public GitHub Issue.

- **Direct Contact:** [nadhilarsy@gmail.com](mailto:nadhilarsy@gmail.com)
- **Subject Line:** `[Security] Portfolio Vulnerability Report`
- **What to Include:**
  1. Clear description of the issue and affected endpoint, route, or component.
  2. Minimal proof-of-concept steps to reproduce (avoid accessing or modifying other users' data).
  3. Potential security impact and any suggested remediation.

You can expect an acknowledgement within **72 hours** and status updates as a fix is verified and deployed.

---

## Security Architecture & Controls

This repository implements defense-in-depth controls designed for a free-tier Vercel + Firebase Spark deployment:

1. **Authentication & Session Security**
   - `/admin` authenticates exclusively via verified **Email & Password** (`nadhilarsy@gmail.com`) in Firebase Auth.
   - Zero credentials, API secrets, or GitHub tokens are embedded in the client bundle.
   - Generic authentication errors prevent account enumeration, combined with a 5-attempt / 10-minute client-side lockout timer.
   - `/api/admin-auth` responds with `Cache-Control: no-store, no-cache, must-revalidate, private` and uses `HttpOnly`, `SameSite=Strict`, `Secure` cookies when server session fallback is configured.

2. **Database Authorization (`firestore.rules`)**
   - Admin write operations (`portfolio_config`, `portfolio_certificates`, `portfolio_files`, `chunks`, `portfolio_activity`, moderation, and inbox management) strictly require:
     ```text
     request.auth != null
       && request.auth.token.email == 'nadhilarsy@gmail.com'
       && request.auth.token.email_verified == true
     ```
   - Public visitors can only read `status == 'published'` certificates, public configuration, public files, and comments.
   - Public comment updates are restricted exclusively to the `likes` field (`affectedKeys().hasOnly(['likes'])`).
   - Contact inquiries (`inquiries`) are write-only for visitors and strictly Admin-only for reads, updates, and deletions.

3. **HTTP Security Headers (`vercel.json`)**
   - `Strict-Transport-Security: max-age=31536000; includeSubDomains`
   - `X-Content-Type-Options: nosniff`
   - `X-Frame-Options: DENY`
   - `Referrer-Policy: strict-origin-when-cross-origin`
   - `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()`
   - `Cross-Origin-Opener-Policy: same-origin-allow-popups`

4. **Upload, Backup & Anti-Spam Hardening**
   - Uploaded assets are validated by MIME type (`PDF`, `JPG`, `PNG`, `WebP`) and size (`<= 5 MB`), hashed with SHA-256 for deduplication, and split safely into 520 KB chunks.
   - Backup ZIP exports/imports run 100% client-side (`JSZip`) without requiring any GitHub token in the browser.
   - Public forms apply honeypot fields, posting cooldowns, length validation, and spam/profanity filtering.

5. **Automated CI Verification**
   - GitHub Actions (`.github/workflows/ci.yml`) runs production builds and automated secret/policy checks on every push and pull request to `main`.
   - Dependabot (`.github/dependabot.yml`) monitors npm and GitHub Actions dependencies weekly for known CVEs.

<div align="center">

# Muhammad Nadhil Arsy Al-Wafi - Interactive 3D Portfolio & Realtime CMS

**Software Engineering · Data/AI · Quality Assurance**

Final-year Informatics Engineering student at Institut Teknologi PLN (GPA 3.81/4.00, expected 2027).  
*Available for software, data/AI, QA and product internships from January 2027, ready to work on site in Jakarta.*

[![Live Site](https://img.shields.io/badge/Live_Demo-Vercel-00ffdc?style=for-the-badge&logo=vercel&logoColor=060010)](https://portfolio-omega-ten-o1q0isz57l.vercel.app/)
[![CI Build & Audit](https://github.com/nadhil13/portfolio/actions/workflows/ci.yml/badge.svg)](https://github.com/nadhil13/portfolio/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-38bdf8?style=for-the-badge)](./LICENSE)
[![Security Policy](https://img.shields.io/badge/Security-Policy-10b981?style=for-the-badge)](./SECURITY.md)

![React 18](https://img.shields.io/badge/React_18-20232A?style=flat-square&logo=react&logoColor=61DAFB)
![Vite 8](https://img.shields.io/badge/Vite_8-646CFF?style=flat-square&logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-0F172A?style=flat-square&logo=tailwind-css&logoColor=38BDF8)
![Three.js & Spline](https://img.shields.io/badge/Three.js_%26_Spline-060010?style=flat-square&logo=threedotjs&logoColor=00ffdc)
![GSAP & Lenis](https://img.shields.io/badge/GSAP_%26_Lenis-0AE448?style=flat-square&logo=greensock&logoColor=060010)
![Framer Motion](https://img.shields.io/badge/Framer_Motion-0055FF?style=flat-square&logo=framer&logoColor=white)
![Firebase Spark](https://img.shields.io/badge/Firebase_Spark_Free-FFCA28?style=flat-square&logo=firebase&logoColor=060010)

</div>

---

## Visual Preview

| Interactive 3D Hero (Spline Robot + Rapier 3D Lanyard) | Curated Showcase & Live GitHub Sync |
| :---: | :---: |
| ![Desktop Hero Preview](./docs/screenshots/hero-desktop.png) | ![Portfolio Showcase Preview](./docs/screenshots/showcase-projects.png) |

<details>
<summary><strong>Preview Admin Console (<code>/admin</code>) - Live About/GPA CMS, Folder Upload & Backup ZIP</strong></summary>

<br />

![Admin Console Preview](./docs/screenshots/admin-console.png)

</details>

---

## Key Capabilities

### 1. Interactive 3D Experience with Transparent Sleep Mode
- **Interactive Spline 3D Robot & Physics 3D Lanyard** (`@splinetool/react-spline`, `@react-three/fiber`, `@react-three/rapier`) framed in a balanced 3-column desktop hero and compact mobile layout (`0px` horizontal overflow at `390x844`).
- **True-Transparent 3D Sleep Mode (`Disable 3D` / `Enable 3D`):** Switching 3D off puts the robot into an aesthetic sleep state (closed eyes, dimmed cyan glow, transparent navy-grid blending, static transparent lanyard) in the exact same slot with zero layout shift. Also honors `prefers-reduced-motion` and WebGL fallbacks automatically.

### 2. Motion & Recruiter UX Layer
- **Bidirectional GSAP ScrollTrigger + Lenis Smooth Scroll** (`src/lib/scrollMotion.js`): word-by-word masked heading reveals and scrub elevation/clip transitions synced with Lenis anchor scrolling.
- **Framer Motion Micro-Interactions** (`src/components/MotionPrimitives.jsx`):
  - `layoutId` sliding active section indicator in the polygonal navbar and segmented `Web/Apps` / `3D Design` showcase filter.
  - Keyboard `ArrowLeft` / `ArrowRight` + `< n/total >` stepper inside Project Detail and Certificate Preview modals.
  - GPU-accelerated 2px cyan scroll progress hairline (`useScroll` + `useSpring`).
  - One-shot GSAP metric count-up (`tabular-nums`) for live curated stats and project outcomes.
  - Directional 3-step `Let's Build` internship/collaboration form (`AnimatePresence custom`) + desktop-only zero-rerender `SpotlightCard` & subtle `<= 4px` magnetic CTAs.

### 3. Realtime GitHub Sync & 100% Free Firebase Spark CMS (`/admin`)
- **Live GitHub Proxy (`/api/github-projects`):** Synchronizes public repositories from `@nadhil13` with ETag caching while Firestore `portfolio_config/projects` preserves non-destructive Admin overrides (visibility, featured flags, drag order, titles, covers, and live URLs).
- **100% Free Cloud Persistence (Zero Blaze Billing Required):** Uploads up to **5 MB** per file (`PDF`, `JPG`, `PNG`, `WebP`) are automatically compressed/thumbnailed (including PDF page-1 thumbnails via `pdfjs-dist`) and chunked into 520 KB ASCII documents under `portfolio_files/{id}/chunks/{n}` with SHA-256 deduplication and IndexedDB read caching.
- **8-Module Protected Admin Console (`/admin`):**
  - **Overview:** Live telemetry, verified Email activation workflow, and 1-click Local-to-Cloud migration.
  - **Inbox:** Structured `Let's Build` opportunity inquiries with read/archive/delete + Undo + CSV export.
  - **Comments:** Realtime Firestore guestbook moderation (approve, hide, bulk actions, duplicate detection, instant anti-spam single-visitor Like toggle).
  - **Projects GitHub:** Manual sync, visibility curation, drag reordering, cover upload & focal-point cropping.
  - **Certificates:** Multi-file drag-and-drop uploader, SHA-256 + Credential ID deduplication, and multi-token search across `Cloud Firestore`, `Static Asset`, `Local Only`, folder, and filename.
  - **Folder Upload & Backup/Restore ZIP:** Structured folders (`Certificates`, `Project Covers`, `CV`, `Other`), safe orphan cleanup with 8-second Undo, plus client-side `JSZip` Export & zero-duplicate Import (`manifest.json` + all media, zero GitHub tokens in frontend).
  - **Activity Log & Settings CMS:** Audit trail + live realtime editing for **About Section, GPA Card, Hero Summary, Highlight Badges, Closing Quote, Social Links, and Public CV PDF**.

---

## System Architecture

```mermaid
flowchart LR
  Visitor["Visitor Browser (Desktop / Mobile)"] --> SPA["React 18 + Vite SPA<br/>Spline 3D · Three.js · GSAP · Lenis · Motion"]
  Admin["Verified Owner (/admin)<br/>Email & Password Auth"] --> SPA

  SPA -->|"GET /api/github-projects (ETag cache)"| VercelAPI["Vercel Serverless Functions (/api)"]
  VercelAPI -->|"Public Repos API"| GitHub["GitHub REST API (@nadhil13)"]

  SPA -->|"Realtime onSnapshot (Public Read)"| Firestore["Firebase Firestore (Spark Free Tier)"]
  Admin -->|"Verified Admin Writes (email_verified == true)"| Firestore

  Firestore --- C1["portfolio_config (projects, settings, backup_meta)"]
  Firestore --- C2["portfolio_certificates (published / draft)"]
  Firestore --- C3["portfolio_files + 520KB chunks (<= 5MB/file)"]
  Firestore --- C4["comments & inquiries & portfolio_activity"]
```

---

## Featured Curated Projects (7 Web/Apps + 2 3D Showcases)

| Project | Role & Scope | Tech Stack | Links |
| :--- | :--- | :--- | :--- |
| **PERFORMA ITPLN** | Software Dev Intern, BPK PRP ITPLN (Sep-Dec 2026) · 30 KPIs, 4 BSC perspectives, 49 fields, 22 work units, 71 automated tests | React, Vite, Node.js REST API, SQLite / Turso | [Live](https://iku-kpi.vercel.app/) · [GitHub](https://github.com/nadhil13/IKU-KPI) |
| **SIPETRI** | Collaborator & QA Engineer · Batch QA across 77 accounts (Admin, 20 Leadership, 55 Units) and 375 Batch 3 QA docs | React, Vite, Node.js API, PostgreSQL | Internal campus system (case study in modal) |
| **PLN Warehouse Material Return** | Intern, PT PLN (Persero) ULP Tabing (Feb 2026) · Digitized returns + official Piagam Penghargaan | React, TypeScript, Firebase, Capacitor | [GitHub](https://github.com/nadhil13/pln-ulp-tabing) |
| **GridForecast** | Electricity demand projection to 2050 with Linear Regression and SVR, trained on simulated 1990 - 2024 data | Next.js, TypeScript, Python ML, Recharts | [Live](https://grid-forecast.vercel.app) · [GitHub](https://github.com/nadhil13/GridForecast) |
| **Sistem Pakar Listrik** | Sugeno fuzzy-logic household electricity audit with transparent step-by-step calculation traces | React, Vite, Fuzzy Logic, Recharts | [Live](https://sistem-pakar-listrik.vercel.app) · [GitHub](https://github.com/nadhil13/sistem-pakar-listrik) |
| **BakeryStore** | Full-stack storefront & Firebase-backed inventory management dashboard | React, Vite, Tailwind CSS, Firebase | [Live](https://bakerystore-gules.vercel.app) · [GitHub](https://github.com/nadhil13/bakerystore) |
| **Pamantiak Web** | Event landing & online participant registration portal | Next.js, TypeScript, Firebase, Cloudinary | [Live](https://pamantiak-smanju.vercel.app) · [GitHub](https://github.com/nadhil13/pamantiak-web) |

*Plus 2 interactive 3D showcases (**Interactive Spline 3D Robot** and **Physics 3D Lanyard ID Card**) under the `3D Design` filter.*

---

## Security & Access Control

Security is designed in depth across authentication, database rules, HTTP response headers, and CI checks (see [SECURITY.md](./SECURITY.md) for the full policy):

- **Strict Firestore Rules (`firestore.rules`):** Public visitors can only read `published` certificates, public config, files, and comments, or update `likes` only. All Admin mutations require `request.auth != null && request.auth.token.email == 'nadhilarsy@gmail.com' && request.auth.token.email_verified == true`.
- **Hardened Admin Authentication:** Verified Email & Password via Firebase Auth (no client-side passwords, no public Google OAuth bypass, generic error messaging, 5-attempt 10-minute client lockout, and `Cache-Control: no-store` on `/api/admin-auth`).
- **HTTP Security Headers (`vercel.json`):** Enforces `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, and `Cross-Origin-Opener-Policy`.
- **Anti-Spam Controls:** Honeypot fields, submission cooldowns, profanity/link filtering, and per-visitor serialized Like toggle queues.
- **Automated CI Gate (`.github/workflows/ci.yml`):** Verifies production builds and blocks leaked secrets, tokens, or invalid security configs on every push and pull request.

---

## Local Development

### Prerequisites
- **Node.js** `20+` and **npm** `10+`
- Optional: A Firebase project (Spark free tier works out of the box) if running your own CMS instance.

### Quick Start

```bash
# 1. Clone this repository
git clone https://github.com/nadhil13/portfolio.git
cd portfolio

# 2. Install dependencies
npm ci

# 3. Configure environment variables (optional for local read-only preview)
cp .env.example .env.local

# 4. Start the local development server
npm run dev
```

Open [http://localhost:5173](http://localhost:5173) in your browser.

### Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Starts the Vite development server with HMR |
| `npm run build` | Builds the optimized production bundle into `dist/` |
| `npm run preview` | Serves the production `dist/` bundle locally |
| `npm run lint` | Runs ESLint across `.js` and `.jsx` files |

### Environment Variables

See [`.env.example`](./.env.example) for the complete list of client (`VITE_FIREBASE_*`, `VITE_DISABLE_THREE`) and server-only (`GITHUB_TOKEN`, `ADMIN_EMAIL`, `ADMIN_PASSWORD_SHA256`, `ADMIN_SESSION_SECRET`) variables. Never prefix server secrets with `VITE_`.

---

## Project Structure

```text
portfolio/
├── api/                         # Vercel serverless endpoints (github-projects, admin-auth)
├── docs/screenshots/            # Verified UI screenshots used in documentation
├── public/
│   ├── assets/                  # Transparent active/sleep 3D robot & static lanyard renders
│   ├── certificates/            # Static verified PDFs, thumbnails & public CV
│   └── project-covers/          # Build-stable 16:10 project cover visuals
├── src/
│   ├── components/
│   │   ├── admin/               # Admin Dashboard, Projects, Certificates & Folder Upload CMS
│   │   ├── Lanyard/             # Rapier 3D physics lanyard & static transparent fallback
│   │   ├── MotionPrimitives.jsx # Scroll hairline, GSAP count-up, SpotlightCard, MagneticWrapper
│   │   ├── ProjectSection.jsx   # Curated Projects, Certificates & In-Flow Tech Stack Inspector
│   │   ├── AdvancedContactForm.jsx # 3-step directional internship & collaboration form
│   │   └── Contact.jsx          # Direct channels & realtime anti-spam guestbook
│   ├── contexts/                # AdminContext, NavbarContext, ThemeContext
│   ├── data/                    # Curated project & certificate baseline metadata
│   ├── lib/                     # Firebase initialization & bidirectional GSAP/Lenis scrollMotion
│   └── services/                # Firestore Spark file store, Backup ZIP, GitHub, CMS services
├── firestore.rules              # Production Firestore security rules
├── vercel.json                  # Rewrites & production HTTP security headers
├── SECURITY.md                  # Vulnerability disclosure & security architecture
└── CHANGELOG.md                 # Versioned release notes
```

---

## License & Attribution

- **Source Code:** Licensed under the [MIT License](./LICENSE). If you adapt or build upon the codebase, please include attribution and a link back to `https://github.com/nadhil13/portfolio`.
- **Personal Assets & Identity Content:** Personal photographs, the CV, certificates, awards and biographical text are not covered by the MIT License. They remain **Copyright © 2026 Muhammad Nadhil Arsy Al-Wafi (All Rights Reserved)**. See [NOTICE.md](./NOTICE.md).

---

## Contact & Verified Profiles

- **Live Portfolio:** https://portfolio-omega-ten-o1q0isz57l.vercel.app/
- **Second Portfolio:** https://nadhil-portfolio-five.vercel.app/
- **Email:** nadhilarsy@gmail.com
- **LinkedIn:** https://www.linkedin.com/in/muhammadnadhilarsy/
- **GitHub:** https://github.com/nadhil13
- **Instagram:** https://www.instagram.com/_ndlasy

# Changelog

All notable milestones of this portfolio project are documented here.

## [2.0.0] - 2026-12-23

### Added
- **Admin About, GPA Card & Quote Live CMS:** Realtime editing from `/admin` -> Settings for GPA card, Hero summary, About bio paragraphs, highlight badges, closing quote, and public CV PDF via Firestore `portfolio_config/settings`.
- **6 GSAP & Framer Motion UX Upgrades (`MotionPrimitives.jsx`):**
  - `layoutId` sliding active section indicator in polygonal navbar and segmented `Web/Apps` / `3D Design` showcase filter.
  - Keyboard `ArrowLeft` / `ArrowRight` and `< n/total >` stepper in Project Detail and Certificate Preview modals.
  - 2px GPU-accelerated cyan scroll progress hairline (`useScroll` + `useSpring`).
  - One-shot GSAP metric count-up (`tabular-nums`) for live stats and project outcomes.
  - Directional 3-step `Let's Build` form transitions with GPU `scaleX` connector track.
  - Desktop-only zero-rerender `SpotlightCard` and subtle `<= 4px` magnetic CTAs.
- **100% Free Firebase Spark Cloud Storage & Backup/Restore ZIP:**
  - 520 KB chunked file storage (`portfolio_files`, max 5 MB/file) with SHA-256 deduplication and verified-email Admin activation workflow.
  - Structured **Folder Upload** library (`Certificates`, `Project Covers`, `CV`, `Other`) with Published/Draft/Orphan separation and safe orphan cleanup with 8-second Undo.
  - Client-side `JSZip` Export & zero-duplicate Import (`manifest.json` + media archive, zero GitHub tokens in frontend).
- **Transparent 3D Sleep Mode:** Seamless `Disable 3D` / `Enable 3D` switch putting the Spline robot into an aesthetic sleep state alongside a transparent static lanyard with `0px` layout shift.
- **Repository Security & Governance Suite:** Production HTTP security headers (`vercel.json`), `SECURITY.md`, MIT `LICENSE`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `.env.example`, GitHub Actions CI build/security gate, Dependabot, and Issue/PR templates.

### Fixed
- In-flow non-overlapping Tech Stack Usage Inspector across desktop and mobile scroll positions.
- Instant same-session comment Like toggle with serialized anti-spam Firestore sync.
- Expanded multi-token Admin certificate search matching `Cloud Firestore`, `Static Asset`, `Local Only`, folder, and filename.
- Healed legacy `/src/assets/images/*` paths for hidden projects via permanent `public/project-covers/` assets and `normalizeProjectCoverUrl()`.
- Mobile hamburger menu unclipped dropdown and verified `0px` horizontal overflow across all `390x844` screens.
- Replaced broken external links, removed unverified/third-party social handles, and cleaned spam comments.

## [1.0.0] - 2025

### Added
- Initial React + Vite + Tailwind CSS interactive 3D portfolio featuring Spline Robot, Three.js Rapier 3D Lanyard, GSAP ScrollTrigger, Lenis smooth scroll, and Firebase comments.

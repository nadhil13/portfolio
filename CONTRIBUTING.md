# Contributing to Portfolio

Thank you for your interest in improving this repository. While this is a personal portfolio for **Muhammad Nadhil Arsy Al-Wafi**, bug reports, accessibility improvements, and performance suggestions are welcome.

## Reporting Bugs or Suggestions

- For security vulnerabilities, **do not** open a public issue; follow [SECURITY.md](./SECURITY.md).
- For UI bugs, broken links, or accessibility feedback, open an issue using the templates in `.github/ISSUE_TEMPLATE/`.

## Pull Request Guidelines

1. Fork the repository and create a focused feature or fix branch from `main`.
2. Install dependencies cleanly with `npm ci`.
3. Follow the project's locked visual identity (navy `#060010`, cyan `#00ffdc`, Squares grid, Spline 3D + Sleep Mode compatibility) and respect `prefers-reduced-motion`.
4. Never commit `.env` files, personal tokens, or hardcoded credentials.
5. Verify before opening a PR:
   - `npm run build` succeeds without errors.
   - Desktop (`1440x900`) and mobile (`390x844`) render with `0px` horizontal overflow.
   - Keyboard navigation and modal `Escape` handling remain intact.
6. Use clear, concise commit messages describing the "what" and "why".

## Attribution

If you fork or adapt this source code for your own portfolio, please replace all personal biography text, photos, CV, and certificates with your own, and include a credit link to `https://github.com/nadhil13/portfolio` per the [MIT License](./LICENSE).

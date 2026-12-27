// src/lib/scrollMotion.js
// ------------------------------------------------------------------
// Bidirectional GSAP ScrollTrigger + Lenis motion layer:
//   1. Lenis smooth scroll synced to GSAP ticker & ScrollTrigger.update.
//   2. Bidirectional word-by-word masked heading reveals (play down, reverse up).
//   3. Bidirectional scrub clip-path + elevation + scale reveals on [data-scroll-reveal]
//      sections and panels (opens smoothly scrolling down, closes smoothly scrolling up).
//   4. Gentle desktop-only parallax on [data-scroll-parallax] containers.
//   5. Respects prefers-reduced-motion and skips /admin workspace cleanly.
// ------------------------------------------------------------------
import Lenis from 'lenis';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

const prefersReduced =
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const isMobileViewport = () =>
  typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches;

/* ---------------- injected styles ---------------- */
const css = `
html, body { overflow-x: clip; }
html.lenis, html.lenis body { height: auto; }
.lenis.lenis-smooth { scroll-behavior: auto !important; }
.lenis.lenis-smooth [data-lenis-prevent] { overscroll-behavior: contain; }
.lenis.lenis-stopped { overflow: hidden; }
.wmask { display: inline-block; overflow: hidden; vertical-align: bottom; padding: 0.2em 0.12em 0.16em 0; margin: -0.2em -0.12em -0.16em 0; }
.wword { display: inline-block; transform-origin: 0% 100%; will-change: transform; }
`;
if (typeof document !== 'undefined' && !document.querySelector('style[data-scroll-motion]')) {
  const styleEl = document.createElement('style');
  styleEl.setAttribute('data-scroll-motion', '');
  styleEl.textContent = css;
  document.head.appendChild(styleEl);
}

/* ---------------- Lenis smooth scroll ---------------- */
let lenis = null;
if (!prefersReduced && typeof window !== 'undefined') {
  lenis = new Lenis({
    duration: 1.15,
    smoothWheel: true,
    touchMultiplier: 1.35
  });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((time) => {
    lenis.raf(time * 1000);
  });
  gsap.ticker.lagSmoothing(0);
  window.__lenis = lenis;
}

/* Smooth in-page anchor navigation through Lenis */
if (typeof document !== 'undefined') {
  document.addEventListener('click', (event) => {
    const anchor = event.target.closest('a[href^="#"]');
    if (!anchor) return;
    const hash = anchor.getAttribute('href');
    if (!hash || hash.length < 2) return;
    const target = document.querySelector(hash);
    if (!target) return;
    event.preventDefault();
    if (lenis) {
      lenis.scrollTo(target, { offset: -96, duration: 1.35 });
    } else {
      const top = target.getBoundingClientRect().top + window.scrollY - 96;
      window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    }
  });
}

/* ---------------- word splitting (bidirectional play/reverse) ---------------- */
function collectWords(el) {
  const words = [];
  const process = (node) => {
    Array.from(node.childNodes).forEach((child) => {
      if (child.nodeType === 3) {
        if (!child.textContent.trim()) return;
        const frag = document.createDocumentFragment();
        child.textContent.split(/(\s+)/).forEach((part) => {
          if (!part) return;
          if (/^\s+$/.test(part)) {
            frag.appendChild(document.createTextNode(' '));
          } else {
            const mask = document.createElement('span');
            mask.className = 'wmask';
            const inner = document.createElement('span');
            inner.className = 'wword';
            inner.textContent = part;
            mask.appendChild(inner);
            frag.appendChild(mask);
            words.push(inner);
          }
        });
        node.replaceChild(frag, child);
      } else if (child.nodeType === 1) {
        const tag = child.tagName;
        if (tag === 'BR') return;
        if (
          child.hasAttribute('data-text') ||
          tag === 'SVG' ||
          tag === 'IMG' ||
          tag === 'CANVAS'
        ) {
          const mask = document.createElement('span');
          mask.className = 'wmask';
          node.insertBefore(mask, child);
          mask.appendChild(child);
          child.classList.add('wword');
          words.push(child);
        } else {
          process(child);
        }
      }
    });
  };
  process(el);
  return words;
}

function splitHeading(el) {
  if (el.dataset.wsplit) return false;
  el.dataset.wsplit = '1';
  if (!el.textContent || !el.textContent.trim()) return false;
  if (el.closest('header, nav, footer, .group, [data-no-reveal], [data-admin-shell], [role="dialog"]')) {
    return false;
  }
  if (el.querySelector('canvas, video, img')) return false;

  const words = collectWords(el);
  if (!words.length) return false;

  gsap.fromTo(
    words,
    { yPercent: 112, rotate: 4, opacity: 0.08 },
    {
      yPercent: 0,
      rotate: 0,
      opacity: 1,
      duration: 0.8,
      ease: 'power4.out',
      stagger: 0.04,
      scrollTrigger: {
        trigger: el,
        start: 'top 90%',
        end: 'bottom 8%',
        toggleActions: 'play none none reverse',
        invalidateOnRefresh: true
      }
    }
  );
  return true;
}

/* ---------------- bidirectional section & panel scrub reveals ---------------- */
function bindBidirectionalReveal(el) {
  if (el.dataset.srevealBound) return false;
  if (el.closest('[data-admin-shell], [role="dialog"]')) return false;
  el.dataset.srevealBound = '1';

  const mobile = isMobileViewport();
  const mode = el.getAttribute('data-scroll-reveal') || 'section';
  const isFooter = mode === 'footer' || el.tagName === 'FOOTER';
  const yOffset = mobile ? 20 : isFooter ? 28 : mode === 'panel' ? 36 : 44;

  const fromVars = {
    y: yOffset,
    scale: mobile ? 0.985 : isFooter ? 0.98 : 0.965,
    opacity: isFooter ? 0.35 : 0.2,
    clipPath: mobile
      ? 'inset(4% 0% 0% 0% round 14px)'
      : isFooter
        ? 'inset(6% 0% 0% 0% round 16px)'
        : 'inset(7% 0% 0% 0% round 22px)'
  };
  const toVars = {
    y: 0,
    scale: 1,
    opacity: 1,
    clipPath: 'inset(0% 0% 0% 0% round 0px)',
    ease: 'none',
    scrollTrigger: {
      trigger: el,
      start: isFooter ? 'top 99%' : 'top 95%',
      end: isFooter ? 'bottom 99%' : mobile ? 'top 68%' : 'top 58%',
      scrub: isFooter ? 0.35 : 0.55,
      invalidateOnRefresh: true
    }
  };

  if (!mobile && !isFooter) {
    fromVars.filter = 'blur(4px)';
    toVars.filter = 'blur(0px)';
  }

  gsap.fromTo(el, fromVars, toVars);
  return true;
}

/* ---------------- subtle desktop parallax ---------------- */
function bindParallax(el) {
  if (el.dataset.sparallaxBound || isMobileViewport()) return false;
  if (el.closest('[data-admin-shell], [role="dialog"]')) return false;
  el.dataset.sparallaxBound = '1';

  gsap.fromTo(
    el,
    { yPercent: -3 },
    {
      yPercent: 3,
      ease: 'none',
      scrollTrigger: {
        trigger: el,
        start: 'top bottom',
        end: 'bottom top',
        scrub: true,
        invalidateOnRefresh: true
      }
    }
  );
  return true;
}

/* ---------------- DOM scanning & refresh helper ---------------- */
let scanQueued = false;
function scan() {
  if (prefersReduced || typeof document === 'undefined') return;
  if (scanQueued) return;
  scanQueued = true;
  requestAnimationFrame(() => {
    scanQueued = false;
    let changed = 0;

    document
      .querySelectorAll('h1:not([data-wsplit]), h2:not([data-wsplit]), h3:not([data-wsplit])')
      .forEach((el) => {
        if (splitHeading(el)) changed += 1;
      });

    document
      .querySelectorAll('[data-scroll-reveal]:not([data-sreveal-bound])')
      .forEach((el) => {
        if (bindBidirectionalReveal(el)) changed += 1;
      });

    document
      .querySelectorAll('[data-scroll-parallax]:not([data-sparallax-bound])')
      .forEach((el) => {
        if (bindParallax(el)) changed += 1;
      });

    if (changed > 0) {
      ScrollTrigger.refresh();
    }
  });
}

export function refreshScrollMotion() {
  if (prefersReduced || typeof window === 'undefined') return;
  scan();
  setTimeout(() => {
    try {
      ScrollTrigger.refresh();
    } catch {
      // Ignore refresh errors during unmount
    }
  }, 160);
}

if (!prefersReduced && typeof document !== 'undefined') {
  const observer = new MutationObserver(scan);
  if (document.body) {
    observer.observe(document.body, { childList: true, subtree: true });
  }
  if (typeof ResizeObserver !== 'undefined' && document.body) {
    let resizeTimer = null;
    const resizeObs = new ResizeObserver(() => {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        try {
          ScrollTrigger.refresh();
        } catch {
          // Ignore refresh errors
        }
      }, 150);
    });
    resizeObs.observe(document.body);
  }
  window.addEventListener('load', () => {
    scan();
    setTimeout(() => ScrollTrigger.refresh(), 500);
  });
  scan();
}

export default lenis;

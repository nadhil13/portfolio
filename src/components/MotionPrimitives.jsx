import React, { useEffect, useRef, useState } from 'react';
import { motion, useMotionValue, useReducedMotion, useScroll, useSpring } from 'framer-motion';
import gsap from 'gsap';

function isFineDesktopPointer() {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return (
    window.matchMedia('(hover: hover) and (pointer: fine)').matches &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

// UX #3: GPU-accelerated 2px cyan scroll progress hairline at top of viewport
export const ScrollProgressHairline = () => {
  const prefersReduced = useReducedMotion();
  const { scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 220,
    damping: 32,
    restDelta: 0.001
  });

  return (
    <motion.div
      aria-hidden="true"
      data-scroll-progress="true"
      style={{ scaleX: prefersReduced ? scrollYProgress : smoothProgress }}
      className="fixed top-0 left-0 right-0 h-[2px] origin-left z-[60] pointer-events-none bg-gradient-to-r from-[#00ffdc] via-cyan-300 to-[#4079ff] shadow-[0_0_8px_rgba(0,255,220,0.55)]"
    />
  );
};

// Parse values like "3.81", "7", "32", "375", "1 Month", "29" into animatable numeric parts
function parseMetricParts(rawValue) {
  const str = String(rawValue ?? '').trim();
  const match = str.match(/^([^0-9-]*)(-?\d+(?:\.\d+)?)(.*)$/);
  if (!match) return null;
  const [, prefix, numStr, suffix] = match;
  const target = Number(numStr);
  if (!Number.isFinite(target)) return null;
  const decimals = numStr.includes('.') ? numStr.split('.')[1].length : 0;
  return { prefix, target, decimals, suffix };
}

function formatZeroForParsed(parsed) {
  const zeroStr = parsed.decimals > 0 ? (0).toFixed(parsed.decimals) : '0';
  return `${parsed.prefix}${zeroStr}${parsed.suffix}`;
}

// UX #4: One-shot viewport count-up using GSAP + tabular-nums
// Starts cleanly at 0 (never a stale count) before reveal, counts up to live value,
// and immediately displays the final value under prefers-reduced-motion.
export const AnimatedMetricValue = ({ value, className = '' }) => {
  const spanRef = useRef(null);
  const hasPlayedRef = useRef(false);
  const [display, setDisplay] = useState(() => {
    const rawStr = String(value ?? '');
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return rawStr;
    const parsed = parseMetricParts(rawStr);
    return parsed ? formatZeroForParsed(parsed) : rawStr;
  });

  useEffect(() => {
    const rawStr = String(value ?? '');
    const parsed = parseMetricParts(rawStr);
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (!parsed || reduced) {
      setDisplay(rawStr);
      return undefined;
    }

    const runCountUp = (fromVal = 0) => {
      const proxy = { n: fromVal };
      return gsap.to(proxy, {
        n: parsed.target,
        duration: 0.85,
        ease: 'power3.out',
        onUpdate: () => {
          const formatted =
            parsed.decimals > 0
              ? proxy.n.toFixed(parsed.decimals)
              : String(Math.round(proxy.n));
          setDisplay(`${parsed.prefix}${formatted}${parsed.suffix}`);
        },
        onComplete: () => {
          setDisplay(rawStr);
        }
      });
    };

    // If already revealed once and live data changed (e.g. Admin edited GPA or synced projects), animate smoothly to new target
    if (hasPlayedRef.current) {
      const tween = runCountUp(0);
      return () => tween.kill();
    }

    const node = spanRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      hasPlayedRef.current = true;
      setDisplay(rawStr);
      return undefined;
    }

    let activeTween = null;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          hasPlayedRef.current = true;
          activeTween = runCountUp(0);
          observer.disconnect();
        }
      },
      { threshold: 0.25 }
    );
    observer.observe(node);

    return () => {
      observer.disconnect();
      if (activeTween) activeTween.kill();
    };
  }, [value]);

  return (
    <span ref={spanRef} className={`tabular-nums ${className}`}>
      {display}
    </span>
  );
};

// UX #6A: Desktop-only subtle magnetic CTA wrapper (clamped <= 4px, zero React re-renders, disabled on touch/reduced-motion)
export const MagneticWrapper = ({ children, maxOffset = 4, className = 'inline-flex' }) => {
  const wrapRef = useRef(null);
  const prefersReduced = useReducedMotion();
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const x = useSpring(rawX, { stiffness: 260, damping: 20, mass: 0.4 });
  const y = useSpring(rawY, { stiffness: 260, damping: 20, mass: 0.4 });

  const handlePointerMove = (e) => {
    if (prefersReduced || e.pointerType !== 'mouse' || !isFineDesktopPointer()) return;
    const el = wrapRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const relX = (e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
    const relY = (e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
    rawX.set(Math.max(-maxOffset, Math.min(maxOffset, relX * maxOffset)));
    rawY.set(Math.max(-maxOffset, Math.min(maxOffset, relY * maxOffset)));
  };

  const handlePointerLeave = () => {
    rawX.set(0);
    rawY.set(0);
  };

  return (
    <motion.div
      ref={wrapRef}
      data-magnetic-enabled={prefersReduced ? 'false' : 'true'}
      style={prefersReduced ? undefined : { x, y }}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={className}
    >
      {children}
    </motion.div>
  );
};

// UX #6B: Desktop-only zero-rerender radial cyan border/surface spotlight via direct CSS variables
export const SpotlightCard = ({ children, className = '' }) => {
  const cardRef = useRef(null);
  const prefersReduced = useReducedMotion();

  const handlePointerMove = (e) => {
    if (prefersReduced || e.pointerType !== 'mouse' || !isFineDesktopPointer()) return;
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--spot-x', `${Math.round(e.clientX - rect.left)}px`);
    el.style.setProperty('--spot-y', `${Math.round(e.clientY - rect.top)}px`);
    el.style.setProperty('--spot-o', '1');
  };

  const handlePointerLeave = () => {
    const el = cardRef.current;
    if (el) el.style.setProperty('--spot-o', '0');
  };

  return (
    <div
      ref={cardRef}
      data-spotlight-enabled={prefersReduced ? 'false' : 'true'}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`relative ${className}`}
      style={{ '--spot-x': '50%', '--spot-y': '50%', '--spot-o': '0' }}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[inherit] transition-opacity duration-300 z-20"
        style={{
          opacity: 'var(--spot-o)',
          background:
            'radial-gradient(280px circle at var(--spot-x) var(--spot-y), rgba(0, 255, 220, 0.11), transparent 70%)'
        }}
      />
      {children}
    </div>
  );
};

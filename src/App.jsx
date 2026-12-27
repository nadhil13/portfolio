// src/App.jsx
import React, { Suspense, lazy, useState, useEffect, useCallback, useRef } from 'react';
import Header from './components/Header';
import Squares from './components/Squares';
import GradientText from './components/GradientText';
import { AnimatedGradientTextDemo } from './components/AnimatedGradientTextDemo';
import Skills from './components/Skills';
import { motion } from "framer-motion";
// Tambahkan FaCube untuk ikon tombol
import { FaGithub, FaInstagram, FaLinkedin, FaDownload, FaBriefcase, FaCode, FaCertificate, FaGlobe, FaArrowRight, FaCube } from 'react-icons/fa';
import { VelocityScroll } from './components/VelocityScroll';
import ProjectSection from './components/ProjectSection';
import Contact from './components/Contact';
import Footer from './components/Footer';
import { NavbarProvider } from './contexts/NavbarContext';
import { AdminProvider } from './contexts/AdminContext';
import { ThemeProvider } from './contexts/ThemeContext';
import {
  subscribeSiteSettings,
  DEFAULT_SITE_SETTINGS,
  normalizeHighlights
} from './services/settingsService';
import {
  ScrollProgressHairline,
  AnimatedMetricValue,
  MagneticWrapper
} from './components/MotionPrimitives';
import { refreshScrollMotion } from './lib/scrollMotion';

import InteractiveButton from './components/InteractiveButton';


import LiveProjectPreview from './components/LiveProjectPreview';
import AdvancedContactForm from './components/AdvancedContactForm';
import SEOHead from './components/SEOHead';
import PerformanceOptimizer from './components/PerformanceOptimizer';
import ResponsiveWrapper from './components/ResponsiveWrapper';

import { useResponsive } from './hooks/useResponsive';

import Scene3DBoundary from './components/Scene3DBoundary';
import { hasWebGL } from './lib/webgl';

// Heavy parts load only when they are needed
const AdminDashboard = lazy(() => import('./components/admin/AdminDashboard'));
const Lanyard = lazy(() => import('./components/Lanyard/Lanyard'));

const StaticLanyard = () => (
  <img
    src="/assets/lanyard-static-transparent.webp"
    alt="Muhammad Nadhil Arsy Al-Wafi Lanyard ID Card"
    className="w-full h-full object-contain select-none"
  />
);

// Enhanced Safe Spline Component with true-transparent Sleep Mode when 3D Off, reduced-motion, or WebGL unavailable
const SafeSpline = ({
  scene,
  className = '',
  enabled = true,
  activeImage = '/assets/robot-active-transparent.webp',
  sleepImage = '/assets/robot-sleep-transparent.webp',
  label = 'Interactive 3D Robot',
  lazyMount = true,
  compactBadge = false,
  onLoadStateChange,
  onRequestWake,
  ...props
}) => {
  const containerRef = useRef(null);
  const [isNearViewport, setIsNearViewport] = useState(!lazyMount);
  const [Spline, setSpline] = useState(null);
  const [sceneReady, setSceneReady] = useState(false);
  const [canUse3d] = useState(() => hasWebGL());
  const [error, setError] = useState(false);
  const [slowFallback, setSlowFallback] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [prefersReduced, setPrefersReduced] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  const [forceInteractive, setForceInteractive] = useState(false);
  const maxRetries = 2;

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e) => setPrefersReduced(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  // Reset transient error/slow state whenever user explicitly wakes 3D back on
  useEffect(() => {
    if (enabled) {
      setError(false);
      setSlowFallback(false);
    } else {
      setSceneReady(false);
    }
  }, [enabled]);

  // Viewport-aware WebGL lifecycle so Hero & About Spline scenes never compete for GPU simultaneously
  useEffect(() => {
    if (!lazyMount || !containerRef.current || typeof IntersectionObserver === 'undefined') {
      setIsNearViewport(true);
      return undefined;
    }
    const obs = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        setIsNearViewport(entry.isIntersecting);
        if (!entry.isIntersecting) {
          setSceneReady(false);
        }
      },
      { rootMargin: '160px 0px', threshold: 0.01 }
    );
    obs.observe(containerRef.current);
    return () => obs.disconnect();
  }, [lazyMount]);

  const isReducedSleep = prefersReduced && !forceInteractive;
  const isErrorSleep = error || slowFallback;
  // A failed or missing 3D engine shows the awake robot picture; only 'Disable 3D' puts the robot to sleep.
  const isSleeping = !enabled || isReducedSleep;
  const shouldMountWebGL = canUse3d && isNearViewport && !isSleeping && !isErrorSleep;

  const loadSplineModule = useCallback(
    async (attempt = 1) => {
      try {
        setError(false);
        const mod = await import('@splinetool/react-spline');
        setSpline(() => mod.default);
      } catch (err) {
        console.warn(`Spline module load attempt ${attempt} failed:`, err);
        if (attempt < maxRetries) {
          setTimeout(() => {
            setRetryCount(attempt);
            loadSplineModule(attempt + 1);
          }, 1200);
        } else {
          setError(true);
          onLoadStateChange?.({ loading: false, error: true, loaded: false });
        }
      }
    },
    [maxRetries, onLoadStateChange]
  );

  useEffect(() => {
    if (!shouldMountWebGL) return undefined;
    if (!Spline) {
      loadSplineModule(1);
    }
    return undefined;
  }, [shouldMountWebGL, Spline, loadSplineModule]);

  // Graceful fallback to transparent Sleep Mode if WebGL/network is slow
  useEffect(() => {
    if (!shouldMountWebGL || sceneReady) return undefined;
    const timer = setTimeout(() => {
      if (!sceneReady) {
        setSlowFallback(true);
        onLoadStateChange?.({ loading: false, error: false, loaded: false, fallback: true });
      }
    }, 10000);
    return () => clearTimeout(timer);
  }, [shouldMountWebGL, sceneReady, onLoadStateChange]);

  const handleWakeRetry = () => {
    setRetryCount(0);
    setError(false);
    setSlowFallback(false);
    setSceneReady(false);
    setForceInteractive(true);
    onRequestWake?.();
    loadSplineModule(1);
  };

  return (
    <div
      ref={containerRef}
      data-robot-state={isSleeping ? 'sleep' : sceneReady ? 'active' : 'waking'}
      className={`${className} relative bg-transparent`}
      aria-label={isSleeping ? `${label} (Sleep Mode)` : label}
    >
      {/* Subtle ambient glow strictly behind the robot silhouette (dims when powered down, zero box edge) */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-4 rounded-full blur-3xl transition-opacity duration-700 ${
          isSleeping
            ? 'bg-slate-400/10 opacity-30'
            : 'bg-[#00ffdc]/15 opacity-75'
        }`}
      />

      {/* Sleep Mode layer: true-transparent sleeping robot PNG (closed eyes, dimmed chest ring, floor shadow, zero black box) */}
      <div
        aria-hidden={!isSleeping}
        className={`absolute inset-0 flex items-center justify-center transition-all duration-500 ease-out ${
          isSleeping
            ? 'opacity-100 translate-y-0 scale-100'
            : 'opacity-0 translate-y-1 scale-[0.985] pointer-events-none'
        }`}
      >
        <img
          src={sleepImage}
          alt={`${label} sleeping`}
          className="w-full h-full object-contain select-none"
        />

        {/* Restrained Zzz cue near upper-right of helmet (static, low-contrast, zero cartoon sticker feel) */}
        <span
          aria-hidden="true"
          className="pointer-events-none select-none absolute top-[15%] right-[14%] font-cascadia text-[10px] sm:text-xs tracking-[0.22em] text-slate-400/75"
        >
          z z
        </span>

        {/* Quiet standby status indicator at bottom */}
        <div
          className={`absolute ${compactBadge ? 'bottom-1' : 'bottom-3'} left-1/2 -translate-x-1/2 inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-[#060010]/70 border border-white/10 text-[10px] sm:text-[11px] font-cascadia text-slate-300 backdrop-blur-sm whitespace-nowrap`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-slate-400 flex-shrink-0" aria-hidden="true" />
          <span>{isReducedSleep ? 'Reduced Motion · Sleep' : '3D Sleep'}</span>
          {isReducedSleep && enabled && (
            <button
              type="button"
              onClick={handleWakeRetry}
              className="text-cyan-300 hover:text-[#00ffdc] font-semibold ml-0.5 focus:outline-none focus-visible:underline"
            >
              Wake
            </button>
          )}
        </div>
      </div>

      {/* Awake transition / boot layer: true-transparent active robot PNG while Spline WebGL wakes up (zero black box) */}
      <div
        aria-hidden={isSleeping || sceneReady}
        className={`absolute inset-0 flex items-center justify-center transition-opacity duration-500 ${
          !isSleeping && !sceneReady ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <img
          src={activeImage}
          alt={label}
          className="w-full h-full object-contain select-none"
        />
        {shouldMountWebGL && !sceneReady && (
          <div
            className={`absolute ${compactBadge ? 'bottom-1' : 'bottom-3'} left-1/2 -translate-x-1/2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#060010]/75 border border-cyan-400/35 text-[10px] sm:text-[11px] font-cascadia text-cyan-100 backdrop-blur-sm whitespace-nowrap`}
          >
            <span className="w-2 h-2 rounded-full border-2 border-[#00ffdc] border-t-transparent animate-spin" aria-hidden="true" />
            <span>{retryCount > 0 ? `Waking 3D (${retryCount}/${maxRetries})...` : 'Waking 3D...'}</span>
          </div>
        )}
      </div>

      {/* Live interactive Spline WebGL canvas: smoothly fades in on wake and unmounts when sleeping */}
      {shouldMountWebGL && Spline && (
        <motion.div
          initial={{ opacity: 0, filter: 'brightness(0.8)' }}
          animate={{
            opacity: sceneReady ? 1 : 0,
            filter: sceneReady ? 'brightness(1)' : 'brightness(0.85)'
          }}
          transition={{ duration: 0.5, ease: 'easeOut' }}
          className="relative z-10 w-full h-full"
        >
          <Scene3DBoundary
            onFail={() => {
              setError(true);
              setSceneReady(false);
              onLoadStateChange?.({ loading: false, error: true, loaded: false });
            }}
          >
            <Spline
              scene={scene}
              {...props}
              onLoad={() => {
                setSceneReady(true);
                setSlowFallback(false);
                onLoadStateChange?.({ loading: false, error: false, loaded: true });
              }}
              onError={(err) => {
                console.warn('Spline render error:', err);
                setError(true);
                setSceneReady(false);
                onLoadStateChange?.({ loading: false, error: true, loaded: false });
              }}
            />
          </Scene3DBoundary>
        </motion.div>
      )}
    </div>
  );
};


function App() {
  const [isAdminRoute, setIsAdminRoute] = useState(
    () => typeof window !== 'undefined' && window.location.pathname.startsWith('/admin')
  );
  const [siteSettings, setSiteSettings] = useState(DEFAULT_SITE_SETTINGS);
  const [canUse3d] = useState(() => hasWebGL());
  const [isDesktopWide, setIsDesktopWide] = useState(() => window.matchMedia('(min-width: 1024px)').matches);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = (e) => setIsDesktopWide(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  // 1. State untuk mengontrol visibilitas aset 3D (default: aktif)
  const [is3dEnabled, setIs3dEnabled] = useState(true); // Changed to true to enable 3D
  const [splineLoadState, setSplineLoadState] = useState({ loading: true, error: false, loaded: false });
  const [selectedProject, setSelectedProject] = useState(null);
  const [showProjectPreview, setShowProjectPreview] = useState(false);
  const [verifiedCounts, setVerifiedCounts] = useState({
    projectsCount: 7,
    certificatesCount: 30,
    assessedCount: 23,
    awardsCount: 7
  });

  const navigateRoute = useCallback((path) => {
    if (typeof window === 'undefined') return;
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    const adminActive = path.startsWith('/admin');
    setIsAdminRoute(adminActive);
    window.scrollTo({ top: 0, behavior: 'auto' });
    if (!adminActive) {
      setTimeout(() => refreshScrollMotion(), 220);
    }
  }, []);

  useEffect(() => {
    const syncRoute = () => {
      const adminActive = window.location.pathname.startsWith('/admin');
      setIsAdminRoute(adminActive);
      if (!adminActive) {
        setTimeout(() => refreshScrollMotion(), 220);
      }
    };
    window.addEventListener('popstate', syncRoute);
    return () => window.removeEventListener('popstate', syncRoute);
  }, []);

  useEffect(() => {
    const unsub = subscribeSiteSettings((next) => {
      setSiteSettings(next);
      if (typeof next.default3dEnabled === 'boolean') {
        setIs3dEnabled(next.default3dEnabled);
      }
    });
    return () => unsub();
  }, []);
  
  // Responsive hook
  const { 
    device, 
    isMobileDevice, 
    isLandscapeMobile, 
    touchDevice, 
    shouldUseReducedMotion,
    getResponsiveValue 
  } = useResponsive();

  const [isLoading, setIsLoading] = useState(true);
  const [currentSection, setCurrentSection] = useState('home');
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isScrolling, setIsScrolling] = useState(false);
  const [scrollDirection, setScrollDirection] = useState('down');
  const [lastScrollY, setLastScrollY] = useState(0);
  const [isTyping, setIsTyping] = useState(false);
  const [typedText, setTypedText] = useState('');
  const [currentTextIndex, setCurrentTextIndex] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const [mousePosition, setMousePosition] = useState({ x: 0, y: 0 });
  const [isLanyardVisible, setIsLanyardVisible] = useState(false);
  const [isProfileCardVisible, setIsProfileCardVisible] = useState(false);
  const [isIconCloudVisible, setIsIconCloudVisible] = useState(false);
  const [isVelocityScrollVisible, setIsVelocityScrollVisible] = useState(false);
  const [isContactVisible, setIsContactVisible] = useState(false);
  const [isFooterVisible, setIsFooterVisible] = useState(false);

  // Fungsi untuk toggle state
  const toggle3dAssets = () => {
    setIs3dEnabled(prev => !prev);
  };

  const handleStatsChange = useCallback((counts) => {
    setVerifiedCounts((prev) =>
      prev.projectsCount === counts.projectsCount &&
      prev.certificatesCount === counts.certificatesCount &&
      prev.assessedCount === counts.assessedCount &&
      prev.awardsCount === counts.awardsCount
        ? prev
        : counts
    );
  }, []);

  // Verified portfolio summary stats computed dynamically from live curated data
  const stats = [
    { 
      icon: <FaCode />, 
      value: String(verifiedCounts.projectsCount), 
      title: "CURATED PROJECTS", 
      description: "Live GitHub synced & verified work",
      color: "primary",
      gradient: "gradient-primary"
    },
    { 
      icon: <FaCertificate />, 
      value: String(verifiedCounts.certificatesCount), 
      title: "CREDENTIALS & AWARDS", 
      description: `${verifiedCounts.assessedCount} certifications · ${verifiedCounts.awardsCount} honors (no attendance)`,
      color: "success",
      gradient: "gradient-success"
    },
    { 
      icon: <FaGlobe />, 
      value: siteSettings.gpaValue || DEFAULT_SITE_SETTINGS.gpaValue, 
      title: siteSettings.gpaTitle || DEFAULT_SITE_SETTINGS.gpaTitle, 
      description: siteSettings.gpaDescription || DEFAULT_SITE_SETTINGS.gpaDescription,
      color: "secondary",
      gradient: "gradient-secondary"
    },
  ];

    const openProjectPreview = (project) => {
    setSelectedProject(project);
    setShowProjectPreview(true);
  };

  const closeProjectPreview = () => {
    setShowProjectPreview(false);
    setSelectedProject(null);
  };

  if (isAdminRoute) {
    return (
      <ThemeProvider>
        <AdminProvider>
          <SEOHead title="Admin Dashboard | Muhammad Nadhil Arsy Al-Wafi" />
          <Suspense fallback={<div className="min-h-screen bg-[#060010]" />}>
            <AdminDashboard onExitToPublic={() => navigateRoute('/')} />
          </Suspense>
        </AdminProvider>
      </ThemeProvider>
    );
  }

  return (
    <ThemeProvider>
      <AdminProvider>
        <NavbarProvider>
          <SEOHead />
          <PerformanceOptimizer />
        <div className="relative min-h-screen bg-[#060010] overflow-x-clip">
          {/* UX #3: Thin 2px GPU-accelerated cyan scroll progress hairline */}
          <ScrollProgressHairline />

          {/* LAPISAN 1: BACKGROUND ANIMASI */}
          <div className="absolute inset-0 z-0">
            <Squares speed={0.3} squareSize={35} direction="diagonal" borderColor="rgba(255, 255, 255, 0.03)" hoverFillColor="rgba(31, 137, 187, 0.53)" />
          </div>
          
          {/* 2. Tombol eksplisit Disable 3D / Enable 3D dengan status jelas */}
          <button
            type="button"
            onClick={toggle3dAssets}
            aria-pressed={is3dEnabled}
            aria-label={is3dEnabled ? 'Disable 3D mode' : 'Enable 3D mode'}
            title={is3dEnabled ? 'Disable 3D (put robot into sleep mode)' : 'Enable 3D (wake interactive robot & lanyard)'}
            className={`fixed bottom-5 right-4 lg:top-24 lg:bottom-auto z-50 px-3.5 py-2.5 min-h-[44px] min-w-[118px] justify-center rounded-full border backdrop-blur-sm transition-all duration-300 ease-in-out hover:scale-105 flex items-center gap-2 text-xs font-semibold
              ${is3dEnabled
                ? 'bg-cyan-500/20 border-cyan-400 text-cyan-100 shadow-[0_0_12px_2px_#00ffdc66]'
                : 'bg-slate-900/90 border-slate-500/70 text-slate-200 hover:border-cyan-400/60 hover:text-white'
              }`}
          >
            <FaCube className={`h-3.5 w-3.5 ${is3dEnabled ? 'text-[#00ffdc]' : 'text-slate-400'}`} aria-hidden="true" />
            <span>{is3dEnabled ? 'Disable 3D' : 'Enable 3D'}</span>
          </button>

          {/* HEADER FIXED DI ATAS MAIN */}
          <Header />

          {/* MAIN CONTENT */}
          <main className="relative z-10">
            <ResponsiveWrapper className="max-content-width">
            {/* BAGIAN HERO */}
            <section
              id="home"
              className={`hero-section grid grid-cols-1 lg:grid-cols-12 items-center gap-3 sm:gap-5 lg:gap-4 xl:gap-5 pt-20 sm:pt-24 lg:pt-24 pb-8 md:pb-12 lg:pb-16 min-h-auto lg:min-h-[calc(100vh-3rem)] ${
                isLandscapeMobile ? 'landscape:py-4' : ''
              }`}
            >
              {/* KIRI (Desktop 6 cols) / BAWAH ROBOT RINGKAS (Mobile): Blok Teks & CTA Hero dominan */}
              <div className="w-full lg:col-span-6 order-2 lg:order-1 text-white space-y-2.5 md:space-y-3.5 px-3 sm:px-4 lg:px-0 lg:pr-4 text-center lg:text-left relative z-20">
                <motion.div initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.7, delay: 0.1, ease: "easeOut" }}>
                    <AnimatedGradientTextDemo />
                </motion.div>
                <motion.h1 
                  initial={{ opacity: 0, x: -60 }} 
                  animate={{ opacity: 1, x: 0 }} 
                  transition={{ duration: 0.7, delay: 0.25, ease: "easeOut" }} 
                  className="text-2xl sm:text-3xl md:text-4xl lg:text-[2.55rem] xl:text-[3.05rem] font-moderniz font-black leading-[1.12] tracking-tight select-none text-primary-400" 
                  style={{ textShadow: `2px 2px 0 #060010, 4px 4px 0 #9575ff, 0 4px 12px rgba(0,255,220,0.6), 0 1px 0 #00ffdc` }}
                >
                    <span className="block whitespace-nowrap">WELCOME TO</span>
                    <span className="block mt-1 md:mt-2 text-primary-400 whitespace-nowrap">
                      MY PORTFOLIO
                    </span>
                </motion.h1>
                <motion.div initial={{ opacity: 0, x: 60 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.7, delay: 0.4, ease: "easeOut" }}>
                    <GradientText colors={["#40f2ffff", "#4079ff", "#40fffcff", "#4079ff", "#40f9ffff"]} animationSpeed={3} className="custom-class font-cascadia font-bold" />
                </motion.div>
                <motion.div 
                  initial={{ opacity: 0, y: 40 }} 
                  animate={{ opacity: 1, y: 0 }} 
                  transition={{ duration: 0.7, delay: 0.55, ease: "easeOut" }}
                  className="space-y-2 sm:space-y-3"
                >
                    <p className="text-xs sm:text-sm md:text-base font-cascadia leading-relaxed text-white max-w-full lg:max-w-xl mx-auto lg:mx-0">
                      {siteSettings.heroSummary || DEFAULT_SITE_SETTINGS.heroSummary}
                    </p>
                    <div className="flex flex-wrap gap-1.5 sm:gap-2 mt-2 sm:mt-3 justify-center lg:justify-start">
                      {['Full-Stack Web', 'Software QA', 'Data & AI', 'Product'].map((skill, i) => (
                        <motion.span
                          key={skill}
                          initial={{ opacity: 0, scale: 0.8 }}
                          animate={{ opacity: 1, scale: 1 }}
                          transition={{ duration: 0.3, delay: 0.8 + i * 0.1 }}
                          className="px-2.5 py-1 bg-gradient-to-r from-primary-500/20 to-secondary-500/20 border border-primary-400/30 rounded-card-sm text-xs sm:text-sm font-medium text-primary-200 backdrop-blur-sm select-none"
                        >
                          {skill}
                        </motion.span>
                      ))}
                    </div>
                </motion.div>
                <motion.div initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.7, delay: 0.7, ease: "easeOut" }}>
                    <Skills />
                </motion.div>
                <motion.div initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 1.0, ease: "easeOut" }} className="flex flex-row flex-wrap items-center gap-2 sm:gap-3 mt-2 sm:mt-3 justify-center lg:justify-start">
                    <a
                      href={siteSettings.resolvedCvUrl || siteSettings.cvUrl || '/certificates/cv.pdf'}
                      download={siteSettings.cvFileName || 'CV_Muhammad_Nadhil_Arsy_Al-Wafi.pdf'}
                      className="inline-flex h-11 items-center gap-2 rounded-card-md bg-[#00ffdc] px-5 text-sm font-bold text-[#060010] transition-transform duration-200 hover:scale-[1.03] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                    >
                      <FaDownload className="h-3.5 w-3.5" aria-hidden="true" />
                      Download CV
                    </a>
                    <a href={siteSettings.github || "https://github.com/nadhil13"} target="_blank" rel="noopener noreferrer" aria-label="GitHub Profile" className="group relative flex h-10 w-10 items-center justify-center rounded-card-md border border-dark-700 bg-dark-900/80 text-white transition-all duration-300 hover:border-primary-400 hover:bg-dark-800 hover:shadow-glow-primary-md backdrop-blur-sm">
                        <FaGithub className="h-4 w-4 text-slate-200 transition-all duration-300 group-hover:text-primary-300" />
                    </a>
                    <a href={siteSettings.instagram || "https://www.instagram.com/_ndlasy"} target="_blank" rel="noopener noreferrer" aria-label="Instagram Profile" className="group relative flex h-10 w-10 items-center justify-center rounded-card-md border border-dark-700 bg-dark-900/80 text-white transition-all duration-300 hover:border-accent-400 hover:bg-dark-800 hover:shadow-glow-accent-md backdrop-blur-sm">
                        <FaInstagram className="h-4 w-4 text-slate-200 transition-all duration-300 group-hover:text-accent-300" />
                    </a>
                    <a href={siteSettings.linkedin || "https://www.linkedin.com/in/muhammadnadhilarsy/"} target="_blank" rel="noopener noreferrer" aria-label="LinkedIn Profile" className="group relative flex h-10 w-10 items-center justify-center rounded-card-md border border-dark-700 bg-dark-900/80 text-white transition-all duration-300 hover:border-secondary-400 hover:bg-dark-800 hover:shadow-glow-secondary-md backdrop-blur-sm">
                        <FaLinkedin className="h-4 w-4 text-slate-200 transition-all duration-300 group-hover:text-secondary-300" />
                    </a>
                </motion.div>
              </div>

              {/* TENGAH-KANAN (Desktop 3 cols) / BARIS VISUAL ATAS (Mobile: Robot + Static Lanyard berdampingan, zero layout jump) */}
              <div
                data-hero-robot-stage="true"
                className="w-full lg:col-span-3 order-1 lg:order-2 flex items-center justify-center lg:justify-end gap-3 sm:gap-5 lg:gap-0 relative z-10 px-2 sm:px-4 lg:px-0 lg:pt-16 xl:pt-20"
              >
                <div className="w-[190px] sm:w-[230px] lg:w-full lg:max-w-[270px] xl:max-w-[290px] h-[205px] sm:h-[235px] lg:h-[365px] xl:h-[395px] flex items-center justify-center relative lg:translate-x-2 flex-shrink-0">
                  <SafeSpline
                    scene="https://prod.spline.design/FcZ66SFMX1YbF-0I/scene.splinecode"
                    enabled={is3dEnabled}
                    activeImage="/assets/robot-active-transparent.webp"
                    sleepImage="/assets/robot-sleep-transparent.webp"
                    label="Interactive Spline 3D Robot in Hero"
                    lazyMount={true}
                    compactBadge={true}
                    onLoadStateChange={setSplineLoadState}
                    className="w-full h-full"
                  />
                </div>

                {/* Mobile static transparent Lanyard beside Robot (tetap tampil di 3D On & 3D Off tanpa overflow atau layout jump) */}
                <div
                  data-hero-mobile-lanyard="true"
                  className="flex lg:hidden w-[108px] sm:w-[130px] h-[205px] sm:h-[235px] items-start justify-center flex-shrink-0 -mt-2"
                >
                  <img
                    src="/assets/lanyard-static-transparent.webp"
                    alt="Muhammad Nadhil Arsy Al-Wafi Lanyard ID Card"
                    className={`w-full h-full object-contain select-none transition-all duration-500 ${
                      is3dEnabled
                        ? 'brightness-100 saturate-100 opacity-100'
                        : 'brightness-[0.84] saturate-[0.72] opacity-95'
                    }`}
                  />
                </div>
              </div>

              {/* KANAN (Desktop 3 cols): 3D Physics Lanyard saat 3D On <-> Static Transparent Lanyard identik saat 3D Off (zero layout jump) */}
              <div
                data-hero-lanyard-stage="true"
                className="hidden lg:flex lg:col-span-3 lg:order-3 justify-center items-center h-[640px] xl:h-[700px] lg:-mt-4 w-full relative z-10 overflow-hidden"
              >
                {isDesktopWide && canUse3d ? (
                  <Scene3DBoundary fallback={<StaticLanyard />}>
                    <Suspense fallback={<StaticLanyard />}>
                      <Lanyard
                        position={[0, 0, 17.5]}
                        gravity={[0, -40, 0]}
                        fov={30}
                        transparent={true}
                        anchorX={0}
                        enabled={is3dEnabled}
                      />
                    </Suspense>
                  </Scene3DBoundary>
                ) : (
                  <StaticLanyard />
                )}
              </div>
            </section>

            {/* BAGIAN ABOUT ME BARU */}
            <section
              id="about"
              className="py-8 md:py-12 lg:py-20 gap-0 w-full mx-0 pt-8 md:pt-12 lg:pt-16"
              style={{ width: "100vw", position: "relative", left: "50%", right: "50%", marginLeft: "-50vw", marginRight: "-50vw" }}
            >
              {/* ... Judul "ABOUT ME" ... */}
              <motion.div initial={{ opacity: 0, y: 50 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.2 }} transition={{ duration: 0.8, ease: "easeOut" }} className="text-center">
                    <div className="relative flex w-full flex-col items-center justify-center overflow-hidden py-2 mb-8 md:mb-12 lg:mb-16">
                        <VelocityScroll defaultVelocity={3} numRows={1} className="max-w-full py-1">
                            <span className="font-moderniz font-black text-xl sm:text-2xl md:text-3xl lg:text-4xl xl:text-5xl leading-[1.3] tracking-wide px-2" style={{ color: "#00ffdc", textShadow: "2px 2px 0 #000754, 4px 4px 0 #4079ff, 0 4px 12px #40ffaa, 0 1px 0 #00ffdc", background: "none", WebkitBackgroundClip: "unset", WebkitTextFillColor: "unset", animation: "none"}}>
                                ABOUT <span style={{ color: "#fff" }}>ME</span>
                            </span>
                        </VelocityScroll>
                        <div className="pointer-events-none absolute inset-y-0 left-0 w-1/4 bg-gradient-to-r from-[#060010]"></div>
                        <div className="pointer-events-none absolute inset-y-0 right-0 w-1/4 bg-gradient-to-l from-[#060010]"></div>
                        <VelocityScroll defaultVelocity={-3} numRows={1} className="max-w-full py-1">
                            <span className="font-moderniz font-bold text-lg sm:text-xl md:text-2xl lg:text-3xl xl:text-4xl leading-[1.3] px-2" style={{ color: "#00ffdc", textShadow: "2px 2px 0 #000754, 4px 4px 0 #4079ff, 0 4px 12px #40ffaa, 0 1px 0 #00ffdc", background: "none", WebkitBackgroundClip: "unset", WebkitTextFillColor: "unset", animation: "none" }}>
                                ABOUT <span style={{ color: "#fff" }}>ME</span>
                            </span>
                        </VelocityScroll>
                    </div>
                    <p className="text-xs sm:text-sm md:text-base lg:text-lg text-primary-200 mt-4 font-cascadia px-4 sm:px-1 mb-6 md:mb-8 lg:mb-12 font-medium tracking-wide">
                        {siteSettings.aboutSubheadline || DEFAULT_SITE_SETTINGS.aboutSubheadline}
                    </p>
                </motion.div>

              <div data-scroll-reveal="section" className="flex flex-col md:flex-row items-center justify-center">
                {/* Robot Spline tetap di posisi & ukuran yang sama; masuk Sleep Mode saat 3D Off (zero layout jump) */}
                <motion.div
                  data-scroll-parallax="true"
                  initial={{ opacity: 0, scale: 0.8 }}
                  whileInView={{ opacity: 1, scale: 1 }}
                  viewport={{ once: true, amount: 0.3 }}
                  transition={{ duration: 0.9, ease: "easeOut", delay: 0.2 }}
                  className="md:w-1/3 flex justify-center"
                >
                  <div className="w-full h-[380px] md:h-[490px] flex items-center justify-center">
                    <SafeSpline
                      scene="https://prod.spline.design/FcZ66SFMX1YbF-0I/scene.splinecode"
                      enabled={is3dEnabled}
                      activeImage="/assets/robot-active-transparent.webp"
                      sleepImage="/assets/robot-sleep-transparent.webp"
                      label="Interactive Spline 3D Robot in About"
                      lazyMount={true}
                      className="w-full h-full"
                    />
                  </div>
                </motion.div>

                {/* KANAN: Teks & Tombol, lebar tetap konstan agar tidak ada pergeseran kolom */}
                <motion.div
                  initial={{ opacity: 0, x: -50 }}
                  whileInView={{ opacity: 1, x: 0 }}
                  viewport={{ once: true, amount: 0.3 }}
                  transition={{ duration: 0.9, ease: "easeOut" }}
                  className="text-white text-center md:text-left px-4 md:px-8 md:w-1/2"
                >
                  <div className="space-y-6">
                    <p
                      data-about-greeting="true"
                      className="text-body-md text-white font-moderniz font-medium tracking-wide"
                      style={{ textShadow: "2px 2px 0 #060010, 2px 2px 8px rgba(149,117,255,0.4)" }}
                    >
                      {siteSettings.aboutGreeting || DEFAULT_SITE_SETTINGS.aboutGreeting}
                    </p>
                    
                    <h3
                      data-no-reveal="true"
                      className="text-heading-lg font-moderniz font-black leading-snug tracking-tight text-white"
                      style={{ textShadow: "2px 2px 0 #060010, 4px 4px 0 #9575ff, 0 4px 12px rgba(0,255,220,0.5)" }}
                    >
                      <span className="block">{siteSettings.aboutNameLine1 || DEFAULT_SITE_SETTINGS.aboutNameLine1}</span>
                      {(siteSettings.aboutNameLine2 ?? DEFAULT_SITE_SETTINGS.aboutNameLine2) && (
                        <span className="block text-white">{siteSettings.aboutNameLine2 ?? DEFAULT_SITE_SETTINGS.aboutNameLine2}</span>
                      )}
                    </h3>
                    
                    <div className="space-y-4">
                      <p data-about-p1="true" className="text-body-md leading-relaxed font-cascadia text-white whitespace-pre-line">
                        {siteSettings.aboutParagraph1 || DEFAULT_SITE_SETTINGS.aboutParagraph1}
                      </p>
                      
                      {(siteSettings.aboutParagraph2 ?? DEFAULT_SITE_SETTINGS.aboutParagraph2) && (
                        <p data-about-p2="true" className="text-body-sm leading-relaxed font-cascadia text-slate-100 whitespace-pre-line">
                          {siteSettings.aboutParagraph2 ?? DEFAULT_SITE_SETTINGS.aboutParagraph2}
                        </p>
                      )}

                      {(siteSettings.availability || DEFAULT_SITE_SETTINGS.availability) && (
                        <p className="text-body-sm leading-relaxed font-cascadia text-emerald-300 font-medium">
                          {siteSettings.availability || DEFAULT_SITE_SETTINGS.availability}
                        </p>
                      )}
                      
                      <div className="flex flex-wrap gap-2 pt-2 justify-center md:justify-start">
                        {normalizeHighlights(siteSettings.aboutHighlights).map((trait) => (
                          <span
                            key={trait}
                            className="px-2.5 py-1 bg-gradient-to-r from-dark-800/70 to-dark-700/50 border border-primary-400/25 rounded-card-sm text-xs sm:text-sm font-medium text-cyan-100 backdrop-blur-sm select-none"
                          >
                            {trait}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                  {(siteSettings.aboutQuote || DEFAULT_SITE_SETTINGS.aboutQuote) && (
                    <motion.blockquote 
                      initial={{ opacity: 0, x: -20 }}
                      whileInView={{ opacity: 1, x: 0 }}
                      viewport={{ once: true }}
                      transition={{ duration: 0.6, delay: 0.3 }}
                      className="my-8 relative"
                    >
                      <div className="bg-gradient-to-r from-dark-900/80 to-dark-800/60 border-l-4 border-primary-400 p-6 rounded-r-card-lg backdrop-blur-sm shadow-glow-primary-sm">
                        <div className="flex items-start gap-4">
                          <div className="text-white text-xl font-bold leading-none">&ldquo;</div>
                          <div>
                            <p data-about-quote="true" className="text-body-sm font-cascadia italic text-white leading-relaxed">
                              {siteSettings.aboutQuote || DEFAULT_SITE_SETTINGS.aboutQuote}
                            </p>
                            {(siteSettings.aboutQuoteAuthor ?? DEFAULT_SITE_SETTINGS.aboutQuoteAuthor) && (
                              <footer className="mt-2 text-body-sm text-cyan-200 font-medium">
                                {siteSettings.aboutQuoteAuthor ?? DEFAULT_SITE_SETTINGS.aboutQuoteAuthor}
                              </footer>
                            )}
                          </div>
                        </div>
                      </div>
                    </motion.blockquote>
                  )}
                  <div className="flex flex-row sm:flex-row gap-responsive-sm mt-responsive-md justify-center md:justify-start items-center">
                    <MagneticWrapper maxOffset={4}>
                      <motion.a
                        href={siteSettings.resolvedCvUrl || siteSettings.cvUrl || '/certificates/cv.pdf'}
                        download={siteSettings.cvFileName || 'CV_Muhammad_Nadhil_Arsy_Al-Wafi.pdf'}
                        className="relative overflow-hidden font-semibold border backdrop-blur-sm
                          transition-all duration-300 ease-out
                          focus:outline-none
                          bg-transparent hover:bg-dark-800/50 text-dark-300 hover:text-white border-transparent hover:border-dark-600
                          hover:shadow-card-md
                          focus:ring-4 focus:ring-dark-600/20
                          px-6 py-3 text-base rounded-card-lg
                          flex items-center justify-center gap-2"
                        whileHover={{ 
                          scale: 1.02, 
                          y: -2,
                          transition: {
                            type: "spring",
                            stiffness: 400,
                            damping: 17
                          }
                        }}
                        whileTap={{ 
                          scale: 0.98, 
                          y: 0,
                          transition: {
                            type: "spring",
                            stiffness: 600,
                            damping: 20
                          }
                        }}
                      >
                        <motion.span
                          className="text-current"
                          whileHover={{ scale: 1.1, rotate: 5 }}
                          transition={{ duration: 0.2 }}
                        >
                          <FaDownload />
                        </motion.span>
                        Download CV
                      </motion.a>
                    </MagneticWrapper>
                    <MagneticWrapper maxOffset={4}>
                      <InteractiveButton
                        as="a"
                        href="#projects"
                        variant="ghost"
                        size="md"
                        icon={<FaBriefcase />}
                        onClick={(e) => {
                          e.preventDefault();
                          document.getElementById('projects')?.scrollIntoView({ 
                            behavior: 'smooth',
                            block: 'start'
                          });
                        }}
                      >
                        View Projects
                      </InteractiveButton>
                    </MagneticWrapper>
                  </div>
                </motion.div>
              </div>
              
              {/* ... Statistik ... */}
              <motion.div data-scroll-reveal="panel" initial={{ opacity: 0, y: 50 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.2 }} transition={{ duration: 0.8, ease: "easeOut", delay: 0.4 }} className="grid grid-cols-1 md:grid-cols-3 gap-responsive-md max-w-5xl mx-auto mt-responsive-lg px-responsive-sm md:px-0">
                {stats.map((stat, index) => (
                  <motion.div 
                    key={index} 
                    initial={{ opacity: 0, y: 30, scale: 0.9 }}
                    whileInView={{ opacity: 1, y: 0, scale: 1 }}
                    viewport={{ once: true, amount: 0.3 }}
                    transition={{ 
                      duration: 0.6, 
                      delay: index * 0.15,
                      ease: "easeOut" 
                    }}
                    whileHover={{ 
                      y: -8,
                      transition: { duration: 0.3, ease: "easeOut" }
                    }}
                    className={`group relative p-6 rounded-card-xl bg-gradient-to-br from-dark-900/90 to-dark-950/80 border border-dark-800/60 shadow-card-lg backdrop-blur-sm transition-all duration-500 hover:border-${stat.color}-400/50 hover:shadow-glow-${stat.color}-md overflow-hidden`}
                  >
                    {/* Dynamic background glow effect */}
                    <div className={`absolute inset-0 bg-gradient-to-br from-${stat.color}-500/5 to-${stat.color}-600/5 opacity-0 group-hover:opacity-100 transition-opacity duration-500`} />
                    
                    {/* Animated border */}
                    <div className="absolute inset-0 rounded-card-xl border-2 border-transparent bg-gradient-to-r from-cyan-400/50 via-blue-500/50 to-cyan-400/50 opacity-0 group-hover:opacity-100 transition-opacity duration-500 -z-10" 
                         style={{
                           background: 'linear-gradient(45deg, transparent, transparent, rgba(0,255,220,0.3), transparent, transparent)',
                           backgroundSize: '300% 300%',
                           animation: 'group-hover:gradient-shift 2s ease-in-out infinite'
                         }} />
                    
                    <div className="relative z-10 flex justify-between items-start h-full">
                      <div className="flex flex-col flex-1">
                        {/* Icon with pulse animation and dynamic theming */}
                        <motion.div 
                          className={`p-4 mb-4 rounded-card-md bg-dark-800/80 border border-dark-700/60 w-max group-hover:bg-${stat.color}-900/30 group-hover:border-${stat.color}-600/50 transition-all duration-500`}
                          whileHover={{ scale: 1.1, rotate: 5 }}
                          transition={{ duration: 0.3 }}
                        >
                          <motion.div 
                            className={`text-2xl text-dark-400 group-hover:text-${stat.color}-300 transition-colors duration-500`}
                            animate={shouldUseReducedMotion ? undefined : { 
                              scale: [1, 1.05, 1],
                            }}
                            transition={shouldUseReducedMotion ? undefined : { 
                              duration: 2,
                              repeat: Infinity,
                              ease: "easeInOut"
                            }}
                          >
                            {stat.icon}
                          </motion.div>
                        </motion.div>
                        
                        <h3 className="text-caption-lg font-extrabold uppercase tracking-widest text-dark-300 group-hover:text-white transition-colors duration-500 mb-3 leading-tight">
                          {stat.title}
                        </h3>
                        <p className="text-caption-md text-dark-400 group-hover:text-dark-200 transition-colors duration-500 leading-relaxed font-medium">
                          {stat.description}
                        </p>
                      </div>
                      
                      <div className="flex flex-col items-end justify-start h-full ml-4">
                        <p 
                          data-stat-value={stat.title}
                          className={`text-display-sm font-black text-white group-hover:text-${stat.color}-300 transition-colors duration-500 font-moderniz tracking-tight leading-none`}
                          style={{
                            textShadow: `0 0 20px ${stat.color === 'primary' ? 'rgba(0,255,220,0.3)' : 
                                                   stat.color === 'success' ? 'rgba(74,222,128,0.3)' : 
                                                   'rgba(149,117,255,0.3)'}`
                          }}
                        >
                          <AnimatedMetricValue value={stat.value} />
                        </p>
                      </div>
                    </div>

                    {/* Floating particles effect (disabled under prefers-reduced-motion) */}
                    {!shouldUseReducedMotion && (
                      <div className="absolute inset-0 pointer-events-none overflow-hidden rounded-card-xl">
                        {[...Array(3)].map((_, i) => (
                          <motion.div
                            key={i}
                            className={`absolute w-1 h-1 bg-${stat.color}-400/30 rounded-full`}
                            style={{
                              left: `${20 + i * 30}%`,
                              top: `${80 - i * 10}%`,
                            }}
                            animate={{
                              y: [-20, -60, -20],
                              opacity: [0, 1, 0],
                              scale: [0.5, 1, 0.5],
                            }}
                            transition={{
                              duration: 3 + i,
                              repeat: Infinity,
                              delay: i * 0.5,
                              ease: "easeInOut"
                            }}
                          />
                        ))}
                      </div>
                    )}
                  </motion.div>
                ))}
              </motion.div>
            </section>

            {/* BAGIAN PROJECTS */}
            <section id="projects" className="py-responsive-lg md:py-18 scroll-mt-24">
              <ProjectSection onProjectPreview={openProjectPreview} onStatsChange={handleStatsChange} />
            </section>

            {/* BAGIAN CONTACT (Let's Build Something Useful is primary #contact destination) */}
            <section id="contact" className="py-responsive-xl px-responsive-sm scroll-mt-24">
              <div className="max-w-6xl mx-auto">
                <AdvancedContactForm />
              </div>
            </section>

            {/* SECTION 7: GET IN TOUCH, DIRECT CHANNELS & PUBLIC COMMENTS (#get-in-touch) */}
            <Contact />

            {/* FOOTER */}
            <Footer />
            </ResponsiveWrapper>
          </main>

          {/* Live Project Preview Modal */}
          <LiveProjectPreview
            project={selectedProject}
            isOpen={showProjectPreview}
            onClose={closeProjectPreview}
          />
          

        </div>
      </NavbarProvider>
    </AdminProvider>
    </ThemeProvider>
  );
}

export default App;
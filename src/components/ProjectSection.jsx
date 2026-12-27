import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  FaExternalLinkAlt,
  FaReact,
  FaNodeJs,
  FaHtml5,
  FaCss3Alt,
  FaJsSquare,
  FaGithub,
  FaTimes,
  FaDownload,
  FaStar,
  FaCodeBranch,
  FaLock,
  FaInfoCircle,
  FaCheckCircle,
  FaEye,
  FaSyncAlt,
  FaPython,
  FaDatabase,
  FaCloud,
  FaClipboardCheck,
  FaCopy,
  FaCheck,
  FaFigma,
  FaPhp,
  FaLaravel,
  FaAws,
  FaChevronLeft,
  FaChevronRight
} from 'react-icons/fa';
import { AnimatedMetricValue, SpotlightCard } from './MotionPrimitives';
import {
  SiTailwindcss,
  SiNextdotjs,
  SiPostgresql,
  SiTypescript,
  SiVite,
  SiFirebase,
  SiVercel,
  SiGooglecloud,
  SiR,
  SiCapacitor
} from 'react-icons/si';
import { PiCodeBold } from 'react-icons/pi';
import { LuBadge } from 'react-icons/lu';
import { LiaLayerGroupSolid } from 'react-icons/lia';
import InteractiveButton from './InteractiveButton';
import { useNavbar } from '../contexts/NavbarContext';
import {
  fetchSyncedGitHubRepos,
  subscribeProjectsCuration,
  subscribeGitHubSyncMeta,
  formatGitHubSyncWib,
  pickNewerIso,
  buildMergedProjects
} from '../services/githubProjectsService';
import { subscribeCertificates } from '../services/certificatesService';
import { resolveImageSource } from '../services/mediaService';
import { refreshScrollMotion } from '../lib/scrollMotion';
import { copyTextToClipboard } from '../utils/clipboard';

// Verified Tech Stack: compact visual icon-tile grid (hover/focus/tap opens real proof popover)
const VERIFIED_TECH_STACK = {
  Frontend: [
    { name: 'React', icon: <FaReact className="text-[#61DAFB]" />, proof: 'PERFORMA ITPLN (22 units), SIPETRI, PLN Warehouse, BakeryStore' },
    { name: 'Vite', icon: <SiVite className="text-[#BD34FE]" />, proof: 'PERFORMA ITPLN, PLN Warehouse, BakeryStore, AlgoVision, Metnum' },
    { name: 'Next.js', icon: <SiNextdotjs className="text-white" />, proof: 'GridForecast ML app & Pamantiak Web registration platform' },
    { name: 'TypeScript', icon: <SiTypescript className="text-[#3178C6]" />, proof: 'PLN Warehouse, GridForecast, AlgoVision, Numerical Methods' },
    { name: 'JavaScript', icon: <FaJsSquare className="text-[#F7DF1E]" />, proof: 'PERFORMA ITPLN, Sistem Pakar Listrik, Dicoding JS certified' },
    { name: 'Tailwind CSS', icon: <SiTailwindcss className="text-[#38B2AC]" />, proof: 'PLN Warehouse, BakeryStore, AlgoVision, Portfolio' },
    { name: 'HTML5', icon: <FaHtml5 className="text-[#E34F26]" />, proof: 'First Website, Sistem Pakar Listrik, Dicoding Web certified' },
    { name: 'CSS3', icon: <FaCss3Alt className="text-[#1572B6]" />, proof: 'Responsive UI layouts & ITPLN Multimedia Web Design workshop' }
  ],
  Backend: [
    { name: 'Node.js', icon: <FaNodeJs className="text-[#339933]" />, proof: 'Serverless Node.js API in PERFORMA ITPLN & tested API in SIPETRI' },
    { name: 'REST API', icon: <FaCloud className="text-[#00ffdc]" />, proof: 'Serverless KPI endpoints in PERFORMA ITPLN & QA API verification in SIPETRI' },
    { name: 'Laravel', icon: <FaLaravel className="text-[#FF2D20]" />, proof: 'Applied in university web development projects & CV core stack' },
    { name: 'PHP', icon: <FaPhp className="text-[#8892BF]" />, proof: 'AceCourt tennis court booking management system' }
  ],
  Database: [
    { name: 'PostgreSQL', icon: <SiPostgresql className="text-[#60A5FA]" />, proof: 'Backend database in SIPETRI (tested across 77 accounts & 375 docs)' },
    { name: 'Turso', icon: <FaDatabase className="text-[#00ffdc]" />, proof: 'Primary database for PERFORMA ITPLN with 22-unit data isolation' },
    { name: 'Firebase', icon: <SiFirebase className="text-[#FFCA28]" />, proof: 'PLN Warehouse app, BakeryStore catalog, Portfolio Firestore comments' },
    { name: 'SQL', icon: <FaDatabase className="text-[#9575ff]" />, proof: 'Schema design, KPI queries, and data reporting across campus apps' }
  ],
  'Data & AI': [
    { name: 'Python', icon: <FaPython className="text-[#3776AB]" />, proof: 'Dicoding Python & ML certified, DQLab Python Data Science' },
    { name: 'R', icon: <SiR className="text-[#276DC3]" />, proof: 'DQLab R Fundamental for Data Science (ID: DQLABINTR1TSKENB)' },
    { name: 'Google Cloud', icon: <SiGooglecloud className="text-[#4285F4]" />, proof: 'Google Cloud Technical Series Labs OnAir (Accredible verified)' },
    { name: 'AWS', icon: <FaAws className="text-[#FF9900]" />, proof: 'Dicoding AWS AI Academy (Cloud & Gen AI, Kiro, ML, Python)' }
  ],
  Tools: [
    { name: 'Git & GitHub', icon: <FaGithub className="text-white" />, proof: 'Version control across PERFORMA, PLN Warehouse & synced repos' },
    { name: 'Software QA', icon: <FaClipboardCheck className="text-emerald-400" />, proof: 'SAQ Lab Assistant (since Aug 2024) & SIPETRI Batch 3 QA (375 docs)' },
    { name: 'Capacitor', icon: <SiCapacitor className="text-[#119EFF]" />, proof: 'Android & PWA packaging for PLN ULP Tabing Warehouse app' },
    { name: 'Vercel', icon: <SiVercel className="text-white" />, proof: 'Hosting for PERFORMA ITPLN, Sistem Pakar Listrik, BakeryStore' },
    { name: 'Figma', icon: <FaFigma className="text-[#F24E1E]" />, proof: 'UI wireframing and interface planning for campus web apps' }
  ]
};

const LineShadowText = ({ children, className = '', shadowColor = '#4079ff', ...props }) => (
  <motion.span
    style={{ '--shadow-color': shadowColor }}
    className={`relative z-0 line-shadow-effect ${className}`}
    data-text={children}
    {...props}
  >
    {children}
  </motion.span>
);

const formatShortDate = (isoString) => {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
};

const formatSyncWIB = (isoString) => {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  try {
    const formatted = d.toLocaleString('en-GB', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    });
    return `${formatted.replace(',', '')} WIB`;
  } catch {
    return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  }
};

const getLanguageIcon = (lang) => {
  const key = String(lang || '').toLowerCase();
  if (key.includes('typescript')) return <SiTypescript className="text-[#3178C6]" />;
  if (key.includes('javascript')) return <FaJsSquare className="text-[#F7DF1E]" />;
  if (key.includes('python')) return <FaPython className="text-[#3776AB]" />;
  if (key.includes('html')) return <FaHtml5 className="text-[#E34F26]" />;
  if (key.includes('php')) return <FaPhp className="text-[#8892BF]" />;
  if (key.includes('react')) return <FaReact className="text-[#61DAFB]" />;
  return <FaCloud className="text-[#00ffdc]" />;
};

// ===================================
// DESIGNED COVER ARTWORKS (Zero empty boxes, zero generic stock photos)
// ===================================
const ProjectCoverArtwork = ({ project }) => {
  const accent = project.coverAccent || '#00ffdc';
  const codeLabel = project.coverCode || String(project.repoKey || project.title).slice(0, 12).toUpperCase();

  return (
    <div
      className="relative w-full h-full bg-[#070c1d] flex flex-col items-center justify-center overflow-hidden select-none"
      style={{
        backgroundImage:
          'linear-gradient(rgba(0,255,220,0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(0,255,220,0.06) 1px, transparent 1px)',
        backgroundSize: '24px 24px'
      }}
    >
      <div
        className="absolute w-44 h-44 rounded-full opacity-20 blur-2xl pointer-events-none"
        style={{ background: accent }}
      />
      <div className="relative z-10 flex flex-col items-center gap-2.5 px-4 text-center">
        <div
          className="w-12 h-12 rounded-xl bg-[#0e1733]/90 border flex items-center justify-center text-2xl shadow-md"
          style={{ borderColor: `${accent}66` }}
        >
          {getLanguageIcon(project.language || project.tech?.[0])}
        </div>
        <span
          className="font-moderniz text-sm sm:text-base font-bold tracking-wider"
          style={{ color: accent }}
        >
          {codeLabel}
        </span>
        <span className="font-cascadia text-[11px] text-slate-300">
          {project.organization || 'GitHub Repository'}
        </span>
      </div>
    </div>
  );
};

const CredentialCoverArtwork = ({ cert }) => {
  const accent = cert.accent || '#00ffdc';
  const code = cert.issuerCode || cert.issuer.slice(0, 4).toUpperCase();

  return (
    <div
      className="relative w-full h-full bg-[#070d1f] flex flex-col items-center justify-center overflow-hidden select-none p-4 text-center"
      style={{
        backgroundImage:
          'linear-gradient(rgba(255,255,255,0.04) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.04) 1px, transparent 1px)',
        backgroundSize: '22px 22px'
      }}
    >
      <div
        className="absolute w-36 h-36 rounded-full opacity-15 blur-2xl pointer-events-none"
        style={{ background: accent }}
      />
      <div className="relative z-10 flex flex-col items-center gap-2">
        <div
          className="px-3.5 py-2 rounded-xl bg-[#0e1733]/95 border font-moderniz text-sm font-bold tracking-wider"
          style={{ borderColor: `${accent}66`, color: accent }}
        >
          {code}
        </div>
        <span className="text-xs font-semibold text-white line-clamp-1 max-w-[220px]">
          {cert.issuer}
        </span>
        <span className="font-cascadia text-[10px] uppercase tracking-wider text-slate-300">
          {cert.category}
        </span>
      </div>
    </div>
  );
};

// ===================================
// PROJECT DETAIL MODAL (full Problem, Role, Tech, Outcomes, Metrics, GitHub telemetry + Keyboard ← / → Prev/Next)
// ===================================
const ProjectDetailModal = ({ project, currentIndex = -1, totalCount = 0, onPrev, onNext, onClose }) => {
  useEffect(() => {
    if (!project) return;
    const onKeyDown = (event) => {
      const tag = event.target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (event.key === 'Escape') onClose();
      else if (event.key === 'ArrowLeft' && totalCount > 1) {
        event.preventDefault();
        onPrev?.();
      } else if (event.key === 'ArrowRight' && totalCount > 1) {
        event.preventDefault();
        onNext?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [project, totalCount, onPrev, onNext, onClose]);

  if (!project) return null;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="project-detail-title"
      className="fixed inset-0 bg-black/80 backdrop-blur-md flex items-center justify-center z-50 p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.94, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.94, opacity: 0 }}
        transition={{ type: 'spring', stiffness: 280, damping: 26 }}
        className="relative max-w-3xl w-full max-h-[88vh] overflow-y-auto bg-[#0b1024] border border-cyan-400/30 rounded-3xl shadow-2xl p-6 sm:p-8 space-y-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs font-cascadia text-[#00ffdc]">
              {project.featured && (
                <span className="px-2 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/40 font-semibold">
                  Featured
                </span>
              )}
              {project.period && <span>{project.period}</span>}
              {project.organization && <span>· {project.organization}</span>}
            </div>
            <h2 id="project-detail-title" className="text-xl sm:text-2xl font-bold text-white leading-snug">
              {project.title}
            </h2>
            {project.subtitle && <p className="text-sm text-cyan-100">{project.subtitle}</p>}
          </div>

          <div className="flex items-center gap-1.5 flex-shrink-0">
            {totalCount > 1 && (
              <div className="inline-flex items-center gap-1 mr-1 bg-[#070d1f] border border-white/10 rounded-full px-1.5 py-1">
                <button
                  type="button"
                  onClick={onPrev}
                  aria-label="Previous project (Left Arrow)"
                  title="Previous project (←)"
                  className="w-8 h-8 rounded-full hover:bg-cyan-500/15 text-slate-200 hover:text-[#00ffdc] flex items-center justify-center transition-colors"
                >
                  <FaChevronLeft className="w-3 h-3" />
                </button>
                <span className="font-cascadia text-[11px] text-slate-300 px-1 tabular-nums">
                  {currentIndex + 1}/{totalCount}
                </span>
                <button
                  type="button"
                  onClick={onNext}
                  aria-label="Next project (Right Arrow)"
                  title="Next project (→)"
                  className="w-8 h-8 rounded-full hover:bg-cyan-500/15 text-slate-200 hover:text-[#00ffdc] flex items-center justify-center transition-colors"
                >
                  <FaChevronRight className="w-3 h-3" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close project details (Escape)"
              className="min-h-[44px] min-w-[44px] rounded-full bg-red-500/20 hover:bg-red-500/30 border border-red-400/35 flex items-center justify-center flex-shrink-0 transition-colors"
            >
              <FaTimes className="text-red-200" />
            </button>
          </div>
        </div>

        <div className="aspect-[16/10] max-h-72 w-full rounded-2xl overflow-hidden bg-[#060010] border border-white/10">
          {project.resolvedImage || project.image ? (
            <img
              src={project.resolvedImage || project.image}
              alt={`${project.title} preview`}
              style={{ objectPosition: project.coverFocalPoint || '50% 50%' }}
              className="w-full h-full object-cover"
            />
          ) : (
            <ProjectCoverArtwork project={project} />
          )}
        </div>

        {Array.isArray(project.gallery) && project.gallery.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {project.gallery.map((imgUrl, gIdx) => (
              <div
                key={gIdx}
                className="aspect-[16/10] rounded-xl overflow-hidden bg-[#060010] border border-white/10"
              >
                <img
                  src={imgUrl}
                  alt={`${project.title} screenshot ${gIdx + 1}`}
                  loading="lazy"
                  className="w-full h-full object-cover"
                />
              </div>
            ))}
          </div>
        )}

        {project.metrics && project.metrics.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {project.metrics.map((m, idx) => (
              <div key={`${project.id}-m-${idx}`} className="bg-[#0f172f] border border-white/10 rounded-xl p-3.5">
                <div className="font-cascadia text-lg font-bold text-[#00ffdc]">
                  <AnimatedMetricValue value={m.value} />
                </div>
                <div className="text-xs text-slate-200 mt-0.5">{m.label}</div>
              </div>
            ))}
          </div>
        )}

        <div className="space-y-4 text-sm text-slate-200 leading-relaxed">
          {project.problem && (
            <div>
              <h3 className="text-xs font-cascadia font-semibold uppercase tracking-wider text-[#00ffdc] mb-1">
                Problem
              </h3>
              <p>{project.problem}</p>
            </div>
          )}

          {project.role && (
            <div>
              <h3 className="text-xs font-cascadia font-semibold uppercase tracking-wider text-[#00ffdc] mb-1">
                My Role
              </h3>
              <p>{project.role}</p>
            </div>
          )}

          {project.outcomes && project.outcomes.length > 0 && (
            <div>
              <h3 className="text-xs font-cascadia font-semibold uppercase tracking-wider text-[#00ffdc] mb-1.5">
                Verified Outcomes &amp; Scope
              </h3>
              <ul className="space-y-1.5 list-disc pl-5 m-0">
                {project.outcomes.map((o, idx) => (
                  <li key={idx}>{o}</li>
                ))}
              </ul>
            </div>
          )}

          <div>
            <h3 className="text-xs font-cascadia font-semibold uppercase tracking-wider text-[#00ffdc] mb-2">
              Technology Stack
            </h3>
            <div className="flex flex-wrap gap-2">
              {(project.tech || []).map((t) => (
                <span
                  key={t}
                  className="text-xs font-cascadia px-2.5 py-1 rounded-lg bg-[#141f3d] border border-white/10 text-cyan-100"
                >
                  {t}
                </span>
              ))}
            </div>
          </div>

          {project.fromGitHub && (
            <div className="flex flex-wrap items-center gap-4 text-xs font-cascadia text-slate-300 bg-[#0f172f] border border-white/10 rounded-xl px-4 py-3">
              {project.language && <span>Language: {project.language}</span>}
              {project.stars > 0 && (
                <span className="inline-flex items-center gap-1">
                  <FaStar className="text-amber-300" aria-hidden="true" /> {project.stars}
                </span>
              )}
              {project.forks > 0 && (
                <span className="inline-flex items-center gap-1">
                  <FaCodeBranch className="text-cyan-300" aria-hidden="true" /> {project.forks}
                </span>
              )}
              {project.pushedAt && <span>Last push: {formatShortDate(project.pushedAt)}</span>}
              {project.defaultBranch && <span>Branch: {project.defaultBranch}</span>}
            </div>
          )}

          {project.honestNote && (
            <div className="p-3.5 rounded-xl bg-[#0f172f] border border-amber-400/35 text-xs sm:text-sm text-slate-100">
              <span className="font-semibold text-amber-300">Note: </span>
              {project.honestNote}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-white/10">
          {project.liveUrl && !project.internalOnly && (
            <a
              href={project.liveUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-[#00ffdc] text-[#060010] font-bold text-sm hover:bg-cyan-300 transition-colors"
            >
              <FaExternalLinkAlt className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{project.liveLabel || 'Live Demo'}</span>
            </a>
          )}
          {project.html_url && !project.internalOnly && (
            <a
              href={project.html_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl border border-cyan-400/35 bg-[#141f3d] text-white font-semibold text-sm hover:border-[#00ffdc] transition-colors"
            >
              <FaGithub className="w-4 h-4" aria-hidden="true" />
              <span>GitHub Repository</span>
            </a>
          )}
          {project.internalOnly && (
            <span className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-400/40 text-xs font-semibold text-amber-200">
              <FaLock className="w-3 h-3" aria-hidden="true" />
              <span>Internal campus system, live demo not public</span>
            </span>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
};

// ===================================
// VISUAL-FIRST PROJECT CARD (16:10 cover, desktop-only zero-rerender SpotlightCard, compact single-line stats)
// ===================================
const ProjectCard = ({ project, onOpenDetail }) => (
  <SpotlightCard className="group h-full rounded-2xl overflow-hidden bg-[#0b1124]/95 border border-white/10 hover:border-cyan-400/45 shadow-card-md hover:shadow-glow-primary-sm transition-all duration-300 flex flex-col">
    {/* 16:10 Visual Cover */}
    <div className="relative aspect-[16/10] w-full bg-[#060010] border-b border-white/10 overflow-hidden">
      {project.resolvedImage || project.image ? (
        <img
          src={project.resolvedImage || project.image}
          alt={`${project.title} cover`}
          loading="lazy"
          style={{ objectPosition: project.coverFocalPoint || '50% 50%' }}
          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
        />
      ) : (
        <div className="w-full h-full transition-transform duration-500 group-hover:scale-105">
          <ProjectCoverArtwork project={project} />
        </div>
      )}

      {/* Small unobtrusive top-corner status badges only */}
      <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
        {project.featured && (
          <span className="px-2.5 py-0.5 rounded-md bg-[#060010]/85 border border-cyan-400/50 text-[#00ffdc] text-[11px] font-cascadia font-semibold backdrop-blur-sm">
            Featured
          </span>
        )}
        {project.internalOnly && (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-[#060010]/85 border border-amber-400/50 text-amber-200 text-[11px] font-semibold backdrop-blur-sm">
            <FaLock className="w-2.5 h-2.5" aria-hidden="true" />
            Internal System
          </span>
        )}
      </div>

      {project.period && (
        <span className="absolute top-3 right-3 px-2 py-0.5 rounded-md bg-[#060010]/85 border border-white/15 text-[11px] font-cascadia text-slate-200 backdrop-blur-sm">
          {project.period}
        </span>
      )}
    </div>

    {/* Compact, balanced card body */}
    <div className="p-5 flex flex-col flex-1 gap-3">
      <div>
        <h3 className="text-base sm:text-lg font-bold text-white group-hover:text-[#00ffdc] transition-colors leading-snug">
          {project.title}
        </h3>
        {project.metricSummary ? (
          <p className="font-cascadia text-xs text-[#00ffdc] mt-1">{project.metricSummary}</p>
        ) : (
          project.subtitle && <p className="text-xs text-cyan-200 mt-1">{project.subtitle}</p>
        )}
      </div>

      <p className="text-xs sm:text-sm text-slate-200 leading-relaxed line-clamp-2">
        {project.description}
      </p>

      {/* Max 4 primary tech chips */}
      <div className="flex flex-wrap gap-1.5">
        {(project.tech || []).slice(0, 4).map((tech) => (
          <span
            key={tech}
            className="text-[11px] font-cascadia px-2 py-0.5 rounded-md bg-[#121c38] text-cyan-100 border border-white/10"
          >
            {tech}
          </span>
        ))}
      </div>

      {/* Pinned footer: language/updated + aligned buttons */}
      <div className="mt-auto pt-3 border-t border-white/10 space-y-2.5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-cascadia text-slate-300 min-h-[18px]">
          {project.internalOnly ? (
            <span className="text-amber-200">Live demo not public</span>
          ) : (
            <>
              {project.language && (
                <span className="inline-flex items-center gap-1.5 text-cyan-100">
                  <span className="w-2 h-2 rounded-full bg-[#00ffdc]" aria-hidden="true" />
                  {project.language}
                </span>
              )}
              {project.stars > 0 && (
                <span className="inline-flex items-center gap-1" title="GitHub Stars">
                  <FaStar className="w-3 h-3 text-amber-300" aria-hidden="true" />
                  {project.stars}
                </span>
              )}
              {project.forks > 0 && (
                <span className="inline-flex items-center gap-1" title="GitHub Forks">
                  <FaCodeBranch className="w-3 h-3 text-cyan-300" aria-hidden="true" />
                  {project.forks}
                </span>
              )}
              {project.pushedAt && <span>Updated {formatShortDate(project.pushedAt)}</span>}
              {!project.fromGitHub && !project.internalOnly && project.category === '3D Design' && (
                <span className="text-cyan-200">Interactive 3D showcase</span>
              )}
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {project.liveUrl && !project.internalOnly && (
            <a
              href={project.liveUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-lg bg-[#00ffdc] text-[#060010] font-bold text-xs hover:bg-cyan-300 transition-colors"
            >
              <FaExternalLinkAlt className="w-3 h-3" aria-hidden="true" />
              <span>{project.liveLabel || 'Live'}</span>
            </a>
          )}

          {project.html_url && !project.internalOnly && (
            <a
              href={project.html_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-lg bg-[#0d1630] border border-white/15 text-slate-100 font-semibold text-xs hover:border-[#00ffdc] hover:text-[#00ffdc] transition-colors"
            >
              <FaGithub className="w-3.5 h-3.5" aria-hidden="true" />
              <span>GitHub</span>
            </a>
          )}

          <button
            type="button"
            onClick={() => onOpenDetail(project)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-lg bg-[#141f3d] border border-cyan-400/30 text-white font-semibold text-xs hover:border-[#00ffdc] hover:text-[#00ffdc] transition-colors"
          >
            <FaInfoCircle className="w-3.5 h-3.5 text-[#00ffdc]" aria-hidden="true" />
            <span>Details</span>
          </button>
        </div>
      </div>
    </div>
  </SpotlightCard>
);

const formatValidityCard = (validUntil) => {
  const raw = String(validUntil || '').trim();
  if (!raw) return '';
  if (/no\s+expir/i.test(raw)) return 'No expiry date';
  return `Valid until ${raw}`;
};

const formatValidityBadge = (validUntil) => {
  const raw = String(validUntil || '').trim();
  if (!raw) return '';
  if (/no\s+expir/i.test(raw)) return 'No expiry date';
  return `Validity: ${raw}`;
};

// ===================================
// THUMBNAIL-FIRST CERTIFICATE CARD (16:10 thumbnail/cover, no ID on card face, clean View/Verify)
// ===================================
const CertificateCard = ({ cert, onPreview }) => {
  const validityLabel = formatValidityCard(cert.validUntil);
  return (
  <motion.div
    layout
    initial={{ opacity: 0, y: 24, scale: 0.96 }}
    animate={{ opacity: 1, y: 0, scale: 1 }}
    exit={{ opacity: 0, scale: 0.94 }}
    transition={{ type: 'spring', stiffness: 110, damping: 19, mass: 0.9 }}
    whileHover={{ y: -4, scale: 1.015 }}
    className="group h-full"
  >
    <div className="h-full rounded-2xl overflow-hidden bg-[#0b1124]/95 border border-white/10 hover:border-cyan-400/45 shadow-card-md hover:shadow-glow-primary-sm transition-all duration-300 flex flex-col">
      {/* 16:11 Thumbnail or Crafted Credential Cover (zero cropping on portrait or landscape certs) */}
      <div className="aspect-[16/11] w-full bg-[#070d1f] border-b border-white/10 overflow-hidden flex items-center justify-center p-2.5">
        {cert.image ? (
          <img
            src={cert.image}
            alt={cert.title}
            loading="lazy"
            decoding="async"
            style={{ objectPosition: cert.focalPoint || '50% 50%' }}
            className="w-full h-full object-contain rounded-md transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="w-full h-full rounded-md overflow-hidden transition-transform duration-500 group-hover:scale-105">
            <CredentialCoverArtwork cert={cert} />
          </div>
        )}
      </div>

      {/* Compact balanced metadata + actions */}
      <div className="p-4 sm:p-5 flex flex-col flex-1 gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] font-cascadia">
          <div className="flex items-center gap-1.5">
            <span
              className={`px-2 py-0.5 rounded border ${
                cert.tier === 'award'
                  ? 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                  : cert.tier === 'attendance'
                    ? 'bg-slate-800 border-slate-600 text-slate-300'
                    : 'bg-cyan-500/15 border-cyan-400/35 text-cyan-200'
              }`}
            >
              {cert.category}
            </span>
            {cert.verifyUrl && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/35 text-emerald-300">
                <FaCheckCircle className="w-2.5 h-2.5" aria-hidden="true" />
                Verified
              </span>
            )}
          </div>
          <span className="text-slate-300">{cert.date}</span>
        </div>

        <h3 className="text-sm sm:text-base font-bold text-white leading-snug line-clamp-2 group-hover:text-[#00ffdc] transition-colors">
          {cert.title}
        </h3>

        <p className="text-xs text-slate-300 leading-snug">
          {cert.issuer}
          {validityLabel ? ` · ${validityLabel}` : ''}
        </p>

        <div className="mt-auto pt-3 border-t border-white/10 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onPreview(cert)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-lg bg-[#141f3d] border border-cyan-400/30 text-white font-semibold text-xs hover:border-[#00ffdc] hover:text-[#00ffdc] transition-colors"
          >
            <FaEye className="w-3 h-3 text-[#00ffdc]" aria-hidden="true" />
            <span>View</span>
          </button>

          {cert.verifyUrl && (
            <a
              href={cert.verifyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-lg bg-[#00ffdc] text-[#060010] font-bold text-xs hover:bg-cyan-300 transition-colors"
            >
              <FaExternalLinkAlt className="w-3 h-3" aria-hidden="true" />
              <span>Verify</span>
            </a>
          )}
        </div>
      </div>
    </div>
  </motion.div>
  );
};

// ===================================
// CERTIFICATE PREVIEW MODAL (Full image/cover, complete metadata, Copy ID, Verify, Download + Keyboard ← / → Prev/Next)
// ===================================
const CertificatePreviewModal = ({ certificate, currentIndex = -1, totalCount = 0, onPrev, onNext, onClose }) => {
  const [copiedId, setCopiedId] = useState(false);

  useEffect(() => {
    setCopiedId(false);
    if (!certificate) return;
    const onKeyDown = (event) => {
      const tag = event.target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (event.key === 'Escape') onClose();
      else if (event.key === 'ArrowLeft' && totalCount > 1) {
        event.preventDefault();
        onPrev?.();
      } else if (event.key === 'ArrowRight' && totalCount > 1) {
        event.preventDefault();
        onNext?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [certificate, totalCount, onPrev, onNext, onClose]);

  if (!certificate) return null;

  const handleCopyId = async () => {
    if (!certificate.credentialId) return;
    const copied = await copyTextToClipboard(certificate.credentialId);
    if (copied) {
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 2000);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="cert-modal-heading"
      className="fixed inset-0 bg-black/80 backdrop-blur-md flex items-center justify-center z-50 p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.92, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.92, opacity: 0 }}
        transition={{ type: 'spring', stiffness: 300, damping: 28 }}
        className="relative max-w-4xl w-full max-h-[90vh] overflow-y-auto bg-[#0b1024] border border-cyan-400/30 rounded-3xl shadow-2xl p-6 sm:p-8 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
          <div className="space-y-1.5 min-w-0">
            <h2 id="cert-modal-heading" className="text-xl sm:text-2xl font-bold text-white leading-snug">
              {certificate.title}
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm">
              <span className="bg-cyan-500/20 px-3 py-1 rounded-full text-cyan-200 font-semibold border border-cyan-400/30">
                {certificate.issuer}
              </span>
              <span className="bg-emerald-500/20 px-3 py-1 rounded-full text-emerald-200 font-semibold border border-emerald-400/30">
                {certificate.date}
              </span>
              {certificate.validUntil && (
                <span className="bg-slate-800 px-3 py-1 rounded-full text-slate-200 border border-white/10">
                  {formatValidityBadge(certificate.validUntil)}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-shrink-0">
            {totalCount > 1 && (
              <div className="inline-flex items-center gap-1 mr-1 bg-[#070d1f] border border-white/10 rounded-full px-1.5 py-1">
                <button
                  type="button"
                  onClick={onPrev}
                  aria-label="Previous certificate (Left Arrow)"
                  title="Previous certificate (←)"
                  className="w-8 h-8 rounded-full hover:bg-cyan-500/15 text-slate-200 hover:text-[#00ffdc] flex items-center justify-center transition-colors"
                >
                  <FaChevronLeft className="w-3 h-3" />
                </button>
                <span className="font-cascadia text-[11px] text-slate-300 px-1 tabular-nums">
                  {currentIndex + 1}/{totalCount}
                </span>
                <button
                  type="button"
                  onClick={onNext}
                  aria-label="Next certificate (Right Arrow)"
                  title="Next certificate (→)"
                  className="w-8 h-8 rounded-full hover:bg-cyan-500/15 text-slate-200 hover:text-[#00ffdc] flex items-center justify-center transition-colors"
                >
                  <FaChevronRight className="w-3 h-3" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close certificate preview (Escape)"
              className="min-h-[44px] min-w-[44px] bg-red-500/20 hover:bg-red-500/30 rounded-full border border-red-400/35 flex items-center justify-center flex-shrink-0"
            >
              <FaTimes className="text-red-200" />
            </button>
          </div>
        </div>

        {/* Full preview image or credential visual */}
        <div className="relative rounded-2xl overflow-hidden bg-[#060b1a] border border-white/10 flex items-center justify-center">
          {certificate.image ? (
            <img
              src={certificate.image}
              alt={certificate.title}
              decoding="async"
              className="w-full h-auto max-h-[58vh] object-contain mx-auto p-2"
            />
          ) : (
            <div className="h-52 w-full">
              <CredentialCoverArtwork cert={certificate} />
            </div>
          )}
        </div>

        {/* Credential ID row with Copy button */}
        {certificate.credentialId && (
          <div className="flex flex-wrap items-center justify-between gap-3 bg-[#0f172f] border border-white/10 rounded-xl px-4 py-3">
            <div className="min-w-0">
              <span className="block text-[11px] uppercase tracking-wider text-slate-400 font-cascadia">
                Credential ID
              </span>
              <span className="font-cascadia text-xs sm:text-sm text-cyan-200 break-all">
                {certificate.credentialId}
              </span>
            </div>
            <button
              type="button"
              onClick={handleCopyId}
              className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg bg-[#141f3d] border border-cyan-400/30 text-xs font-semibold text-white hover:border-[#00ffdc] flex-shrink-0"
            >
              {copiedId ? (
                <>
                  <FaCheck className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                  <span className="text-emerald-300">Copied</span>
                </>
              ) : (
                <>
                  <FaCopy className="w-3 h-3 text-[#00ffdc]" aria-hidden="true" />
                  <span>Copy ID</span>
                </>
              )}
            </button>
          </div>
        )}

        <div className="flex flex-wrap justify-center gap-3 pt-1">
          {certificate.verifyUrl && (
            <a
              href={certificate.verifyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl bg-[#00ffdc] text-[#060010] font-bold text-sm hover:bg-cyan-300 transition-colors"
            >
              <FaExternalLinkAlt className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Verify Credential</span>
            </a>
          )}
          {certificate.pdfPath && (
            <a
              href={certificate.pdfPath}
              target="_blank"
              rel="noopener noreferrer"
              download
              className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl bg-[#141f3d] border border-cyan-400/35 text-white font-semibold text-sm hover:border-[#00ffdc] transition-colors"
            >
              <FaDownload className="w-3.5 h-3.5 text-[#00ffdc]" aria-hidden="true" />
              <span>Download PDF / File</span>
            </a>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
};

// ===================================
// TECH STACK ICON TILE (Icon centered on top, name below; hover/focus/tap updates non-overlapping Usage Inspector Bar)
// ===================================
const TechStackTile = ({ tech, index, isActive, onHover, onPin, onKeyboardFocus }) => (
  <motion.button
    type="button"
    initial={{ opacity: 0, y: 18, scale: 0.94 }}
    animate={{ opacity: 1, y: 0, scale: 1 }}
    transition={{
      type: 'spring',
      stiffness: 110,
      damping: 19,
      mass: 0.9,
      delay: Math.min(index * 0.04, 0.35)
    }}
    whileHover={{ y: -4 }}
    onClick={(e) => {
      e.stopPropagation();
      onPin(tech.name);
    }}
    onPointerEnter={(e) => {
      if (e.pointerType === 'mouse') onHover(tech.name);
    }}
    onPointerLeave={(e) => {
      if (e.pointerType === 'mouse') onHover(null);
    }}
    onFocus={(e) => {
      if (e.currentTarget.matches(':focus-visible')) {
        onKeyboardFocus(tech.name);
      }
    }}
    onBlur={() => onKeyboardFocus(null)}
    onKeyDown={(e) => {
      if (e.key === 'Escape') {
        onHover(null);
        onPin(null);
        onKeyboardFocus(null);
      }
    }}
    aria-pressed={isActive}
    aria-describedby="tech-stack-usage-inspector"
    className={`group w-full flex flex-col items-center justify-center gap-3 p-4 min-h-[108px] rounded-xl bg-slate-900/75 border transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00ffdc] ${
      isActive
        ? 'border-[#00ffdc]/70 bg-[#0f1c38]/95 shadow-[0_0_16px_rgba(0,255,220,0.2)]'
        : 'border-slate-800 hover:border-cyan-400/45 hover:bg-slate-800/60'
    }`}
  >
    <div className="text-4xl transition-transform duration-200 group-hover:scale-110">
      {tech.icon}
    </div>
    <span className="text-xs sm:text-sm font-medium text-slate-200 group-hover:text-white text-center leading-tight">
      {tech.name}
    </span>
  </motion.button>
);

// ===================================
// MAIN PORTFOLIO SHOWCASE
// ===================================
function ProjectSection({ onStatsChange }) {
  const [activeTab, setActiveTab] = useState('Projects');
  const [projectCategory, setProjectCategory] = useState('Web/Apps');
  const [selectedProject, setSelectedProject] = useState(null);
  const [previewCertificate, setPreviewCertificate] = useState(null);
  const [hoveredTech, setHoveredTech] = useState(null);
  const [pinnedTech, setPinnedTech] = useState(null);
  const [focusedTech, setFocusedTech] = useState(null);
  const activeTechTooltip = pinnedTech || hoveredTech || focusedTech;
  const { hideNavbar, showNavbar } = useNavbar();

  const [githubRepos, setGithubRepos] = useState([]);
  const [curation, setCuration] = useState(null);
  const [liveCertificates, setLiveCertificates] = useState([]);
  const [resolvedProjectCovers, setResolvedProjectCovers] = useState({});
  const [syncMeta, setSyncMeta] = useState({
    loading: true,
    stale: false,
    lastSyncedAt: null,
    statusMessage: ''
  });

  const INITIAL_PROJECTS_TO_SHOW = 6;
  const INITIAL_CERTIFICATES_TO_SHOW = 6;
  const [visibleProjectsCount, setVisibleProjectsCount] = useState(INITIAL_PROJECTS_TO_SHOW);
  const [visibleCertificatesCount, setVisibleCertificatesCount] = useState(INITIAL_CERTIFICATES_TO_SHOW);

  const runGitHubSync = useCallback(async (force = false) => {
    setSyncMeta((prev) => ({ ...prev, loading: true }));
    const res = await fetchSyncedGitHubRepos({ force });
    setGithubRepos(Array.isArray(res.repos) ? res.repos : []);
    setSyncMeta((prev) => ({
      loading: false,
      stale: Boolean(res.stale),
      lastSyncedAt: force
        ? res.lastSyncedAt || new Date().toISOString()
        : pickNewerIso(prev.lastSyncedAt, res.lastSyncedAt),
      statusMessage: res.statusMessage || ''
    }));
  }, []);

  useEffect(() => {
    const unsubscribeProjects = subscribeProjectsCuration((nextCuration) => {
      setCuration(nextCuration);
    });
    const unsubscribeGitHubSync = subscribeGitHubSyncMeta((meta) => {
      if (Array.isArray(meta.repos) && meta.repos.length > 0) {
        setGithubRepos(meta.repos);
      }
      setSyncMeta((prev) => ({
        ...prev,
        loading: prev.loading && !meta.lastSyncedAt,
        stale: meta.stale,
        lastSyncedAt: pickNewerIso(prev.lastSyncedAt, meta.lastSyncedAt),
        statusMessage: meta.statusMessage || prev.statusMessage
      }));
    });
    const unsubscribeCerts = subscribeCertificates({
      includeDrafts: false,
      onUpdate: (list) => setLiveCertificates(list)
    });
    runGitHubSync(false);
    const poll = setInterval(() => runGitHubSync(false), 5 * 60 * 1000);
    return () => {
      unsubscribeProjects();
      unsubscribeGitHubSync();
      unsubscribeCerts();
      clearInterval(poll);
    };
  }, [runGitHubSync]);

  useEffect(() => {
    refreshScrollMotion();
  }, [activeTab, projectCategory, visibleProjectsCount, visibleCertificatesCount]);

  useEffect(() => {
    if (previewCertificate || selectedProject) {
      hideNavbar();
    } else {
      showNavbar();
    }
  }, [previewCertificate, selectedProject, hideNavbar, showNavbar]);

  useEffect(() => () => showNavbar(), [showNavbar]);

  const allMergedProjects = useMemo(
    () => buildMergedProjects(githubRepos, curation),
    [githubRepos, curation]
  );

  // Hydrate any locally cached uploaded project covers so Admin cover edits reflect realtime
  useEffect(() => {
    let active = true;
    (async () => {
      const next = {};
      for (const proj of allMergedProjects) {
        if (
          proj.image &&
          (String(proj.image).startsWith('local-blob:') ||
            String(proj.image).startsWith('firestore-file:'))
        ) {
          next[proj.repoKey] = await resolveImageSource(proj.image);
        }
      }
      if (active) setResolvedProjectCovers(next);
    })();
    return () => {
      active = false;
    };
  }, [allMergedProjects]);

  const visibleProjects = useMemo(
    () =>
      allMergedProjects
        .filter((p) => p.visible)
        .map((p) => ({
          ...p,
          resolvedImage: resolvedProjectCovers[p.repoKey] || p.image || ''
        })),
    [allMergedProjects, resolvedProjectCovers]
  );

  const filteredProjects = useMemo(
    () => visibleProjects.filter((p) => p.category === projectCategory),
    [visibleProjects, projectCategory]
  );

  const primaryCertificates = useMemo(
    () => liveCertificates.filter((c) => c.tier !== 'attendance' && c.category !== 'Attendance'),
    [liveCertificates]
  );
  const attendanceCertificates = useMemo(
    () => liveCertificates.filter((c) => c.tier === 'attendance' || c.category === 'Attendance'),
    [liveCertificates]
  );

  useEffect(() => {
    const webProjectsCount = visibleProjects.filter((p) => p.category === 'Web/Apps').length;
    const assessedCount = primaryCertificates.filter((c) => c.tier === 'verified').length;
    const awardsCount = primaryCertificates.filter((c) => c.tier === 'award').length;
    onStatsChange?.({
      projectsCount: webProjectsCount,
      certificatesCount: primaryCertificates.length,
      assessedCount,
      awardsCount
    });
  }, [visibleProjects, primaryCertificates, onStatsChange]);

  useEffect(() => {
    if (!pinnedTech) return;
    const handleOutside = () => setPinnedTech(null);
    const handleEsc = (e) => {
      if (e.key === 'Escape') {
        setPinnedTech(null);
        setHoveredTech(null);
        setFocusedTech(null);
      }
    };
    window.addEventListener('click', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('click', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [pinnedTech]);

  const activeTechMeta = useMemo(() => {
    if (!activeTechTooltip) return null;
    for (const [category, techs] of Object.entries(VERIFIED_TECH_STACK)) {
      const found = techs.find((t) => t.name === activeTechTooltip);
      if (found) return { ...found, category };
    }
    return null;
  }, [activeTechTooltip]);

  const handlePinTech = useCallback((techName) => {
    if (!techName) {
      setPinnedTech(null);
      return;
    }
    setPinnedTech((prev) => (prev === techName ? null : techName));
  }, []);

  const tabs = [
    { id: 'Projects', label: 'Projects', icon: <PiCodeBold className="text-[1.7em] mb-1" /> },
    { id: 'Certificate', label: 'Certificates', icon: <LuBadge className="text-[1.5em] mb-1" /> },
    { id: 'Tech Stack', label: 'Tech Stack', icon: <LiaLayerGroupSolid className="text-[1.5em] mb-1" /> }
  ];

  return (
    <section id="project" className="py-20">
      <style>{`
        @keyframes line-shadow-anim { 0% { background-position: 0 0; } 100% { background-position: 100% 100%; } }
        .line-shadow-effect::after {
          content: attr(data-text);
          position: absolute;
          z-index: -1;
          left: 0.04em;
          top: 0.04em;
          background-image: linear-gradient(45deg, transparent 45%, var(--shadow-color) 45%, var(--shadow-color) 55%, transparent 0);
          background-size: 0.06em 0.06em;
          -webkit-background-clip: text;
          background-clip: text;
          color: transparent;
          animation: line-shadow-anim 30s linear infinite;
        }
      `}</style>

      <motion.div
        initial={{ opacity: 0, y: 50 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={{ duration: 0.8, ease: 'easeOut' }}
        className="text-center mb-16"
      >
        <h2 className="text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-bold font-moderniz">
          <span style={{ color: '#00ffdc' }}>
            <LineShadowText shadowColor="#00b3a4">PORTFOLIO</LineShadowText>
          </span>{' '}
          <span style={{ color: '#fff' }}>
            <LineShadowText shadowColor="#bbbbbb">SHOWCASE</LineShadowText>
          </span>
        </h2>
      </motion.div>

      <div className="w-full">
        {/* Original 3-tab switcher */}
        <div className="flex justify-center mb-12">
          <motion.div
            layout
            className="inline-flex w-full max-w-4xl rounded-3xl p-2 shadow-lg border border-slate-800"
            style={{
              background: 'linear-gradient(90deg, #101624 0%, #0a1627 50%, #0a223a 100%)',
              boxShadow: '0 8px 32px 0 rgba(31, 38, 135, 0.18)',
              border: '1px solid rgba(255,255,255,0.08)',
              backdropFilter: 'blur(12px)',
              WebkitBackdropFilter: 'blur(12px)'
            }}
          >
            {tabs.map((tab) => (
              <motion.button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative flex flex-1 flex-col items-center justify-center px-2 py-6 rounded-2xl font-semibold text-sm sm:text-base transition-colors duration-300 ${
                  activeTab === tab.id ? 'text-white' : 'text-slate-300 hover:text-cyan-300'
                }`}
                whileTap={{ scale: 0.97 }}
                whileHover={{ scale: 1.03 }}
                transition={{ type: 'spring', stiffness: 400, damping: 20 }}
                style={{ zIndex: 1, minWidth: 0 }}
              >
                {activeTab === tab.id && (
                  <motion.span
                    layoutId="tab-underline"
                    className="absolute inset-0 bg-gradient-to-br from-[#0a223a] to-[#101624] rounded-2xl border border-cyan-400/35 shadow-[0_0_20px_rgba(0,255,220,0.12)]"
                    transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                    style={{ zIndex: -1, opacity: 0.96 }}
                  />
                )}
                <span className="relative z-10 flex flex-col items-center gap-2">
                  {tab.icon}
                  <span className="font-bold">{tab.label}</span>
                </span>
              </motion.button>
            ))}
          </motion.div>
        </div>

        {/* Original glass showcase panel */}
        <div
          data-scroll-reveal="section"
          className="rounded-3xl p-0 md:p-6 shadow-xl border border-slate-800/60 mx-auto max-w-7xl bg-clip-padding"
          style={{
            background: 'rgba(17, 24, 39, 0.58)',
            boxShadow: '0 8px 32px 0 rgba(31, 38, 135, 0.18)',
            border: '1px solid rgba(255,255,255,0.08)',
            backdropFilter: 'blur(16px)',
            WebkitBackdropFilter: 'blur(16px)'
          }}
        >
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ y: 10, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: -10, opacity: 0 }}
              transition={{ duration: 0.3 }}
              className="p-5 sm:p-6 md:p-10"
            >
              {/* TAB 1: VISUAL-FIRST PROJECTS GRID */}
              {activeTab === 'Projects' && (
                <div className="space-y-8">
                  {/* Filter bar + quiet right-aligned GitHub sync status */}
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="hidden md:block md:w-44" aria-hidden="true" />

                    <div className="inline-flex items-center justify-center p-1.5 rounded-2xl bg-[#070d1f] border border-white/10 gap-1.5">
                      {['Web/Apps', '3D Design'].map((cat) => {
                        const isSelected = projectCategory === cat;
                        return (
                          <button
                            key={cat}
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => {
                              setProjectCategory(cat);
                              setVisibleProjectsCount(INITIAL_PROJECTS_TO_SHOW);
                            }}
                            className={`relative px-5 py-2.5 min-h-[42px] rounded-xl font-semibold text-xs sm:text-sm transition-colors duration-200 ${
                              isSelected ? 'text-[#060010] font-bold' : 'text-cyan-100 hover:text-white'
                            }`}
                          >
                            {isSelected && (
                              <motion.span
                                layoutId="project-category-pill"
                                transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                                className="absolute inset-0 rounded-xl bg-gradient-to-r from-[#00ffdc] to-[#38bdf8] shadow-[0_0_16px_rgba(0,255,220,0.35)]"
                                style={{ zIndex: 0 }}
                              />
                            )}
                            <span className="relative z-10">{cat}</span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-center md:justify-end gap-1.5 text-[11px] font-cascadia text-slate-300 md:w-auto md:min-w-[235px]">
                      <FaSyncAlt
                        className={`w-2.5 h-2.5 text-[#00ffdc] flex-shrink-0 ${syncMeta.loading ? 'animate-spin' : ''}`}
                        aria-hidden="true"
                      />
                      <span data-public-github-sync="true" className="truncate">
                        {syncMeta.loading
                          ? 'Syncing GitHub...'
                          : syncMeta.stale
                            ? `Cached · ${formatGitHubSyncWib(syncMeta.lastSyncedAt)}`
                            : `GitHub synced, ${formatGitHubSyncWib(syncMeta.lastSyncedAt)}`}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6 lg:gap-7 auto-rows-fr">
                    {filteredProjects.length > 0 ? (
                      filteredProjects.slice(0, visibleProjectsCount).map((p, i) => (
                        <motion.div
                          key={p.id}
                          initial={{ opacity: 0, y: 44, scale: 0.92, filter: 'blur(6px)' }}
                          animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
                          whileHover={{ scale: 1.02 }}
                          transition={{
                            type: 'spring',
                            stiffness: 110,
                            damping: 19,
                            mass: 0.9,
                            delay: Math.min(i * 0.08, 0.45)
                          }}
                          className="h-full"
                        >
                          <ProjectCard project={p} onOpenDetail={setSelectedProject} />
                        </motion.div>
                      ))
                    ) : (
                      <div className="col-span-full text-center text-slate-300 py-12">
                        No projects published in this category yet.
                      </div>
                    )}
                  </div>

                  {filteredProjects.length > INITIAL_PROJECTS_TO_SHOW && (
                    <div className="flex justify-center pt-2">
                      {visibleProjectsCount < filteredProjects.length ? (
                        <InteractiveButton
                          onClick={() => setVisibleProjectsCount(filteredProjects.length)}
                          variant="primary"
                          size="md"
                        >
                          Show More
                        </InteractiveButton>
                      ) : (
                        <InteractiveButton
                          onClick={() => setVisibleProjectsCount(INITIAL_PROJECTS_TO_SHOW)}
                          variant="ghost"
                          size="md"
                        >
                          Show Less
                        </InteractiveButton>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: THUMBNAIL-FIRST CERTIFICATES */}
              {activeTab === 'Certificate' && (
                <div className="space-y-8">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 max-w-7xl mx-auto auto-rows-fr">
                    <AnimatePresence>
                      {primaryCertificates.slice(0, visibleCertificatesCount).map((cert) => (
                        <CertificateCard
                          key={cert.id}
                          cert={cert}
                          onPreview={setPreviewCertificate}
                        />
                      ))}
                    </AnimatePresence>
                  </div>

                  {visibleCertificatesCount >= primaryCertificates.length && attendanceCertificates.length > 0 && (
                    <div className="pt-6 border-t border-white/10 space-y-4">
                      <p className="text-xs font-cascadia uppercase tracking-wider text-slate-300 text-center">
                        Attendance &amp; Public Lectures
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 max-w-4xl mx-auto auto-rows-fr">
                        {attendanceCertificates.map((cert) => (
                          <CertificateCard
                            key={cert.id}
                            cert={cert}
                            onPreview={setPreviewCertificate}
                          />
                        ))}
                      </div>
                    </div>
                  )}

                  {primaryCertificates.length > INITIAL_CERTIFICATES_TO_SHOW && (
                    <div className="flex justify-center pt-2">
                      {visibleCertificatesCount < primaryCertificates.length ? (
                        <InteractiveButton
                          onClick={() => setVisibleCertificatesCount(primaryCertificates.length)}
                          variant="success"
                          size="md"
                        >
                          Show More
                        </InteractiveButton>
                      ) : (
                        <InteractiveButton
                          onClick={() => setVisibleCertificatesCount(INITIAL_CERTIFICATES_TO_SHOW)}
                          variant="ghost"
                          size="md"
                        >
                          Show Less
                        </InteractiveButton>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: ICON-TILE TECH STACK WITH IN-FLOW NON-OVERLAPPING USAGE INSPECTOR */}
              {activeTab === 'Tech Stack' && (() => {
                const pinnedInlineCategory =
                  pinnedTech && activeTechMeta && activeTechMeta.category !== 'Frontend'
                    ? activeTechMeta.category
                    : null;
                const showTopMeta = activeTechMeta && (!pinnedInlineCategory || activeTechMeta.name !== pinnedTech);

                return (
                <div className="max-w-5xl mx-auto space-y-8 pb-4">
                  {/* Dedicated in-flow usage inspector: reserved layout space, never overlays Frontend or any category on scroll */}
                  <div
                    id="tech-stack-usage-inspector"
                    role="status"
                    aria-live="polite"
                    onClick={(e) => e.stopPropagation()}
                    className={`relative min-h-[76px] rounded-2xl border px-4 py-3.5 transition-colors duration-200 flex items-center justify-between gap-3 ${
                      showTopMeta
                        ? 'bg-[#070d1f] border-[#00ffdc]/60 shadow-[0_10px_28px_rgba(0,0,0,0.45)]'
                        : 'bg-[#080f22]/90 border-white/10'
                    }`}
                  >
                    {showTopMeta ? (
                      <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                        <div className="w-10 h-10 rounded-xl bg-[#0e1938] border border-cyan-400/35 flex items-center justify-center text-2xl flex-shrink-0">
                          {activeTechMeta.icon}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-white">
                              {activeTechMeta.name}
                            </span>
                            <span className="font-cascadia text-[10px] uppercase tracking-wider px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-400/35 text-[#00ffdc]">
                              {activeTechMeta.category}
                            </span>
                            <span className="font-cascadia text-[11px] text-cyan-200">
                              Used in
                            </span>
                          </div>
                          <p className="text-xs sm:text-sm text-slate-100 leading-snug mt-0.5 break-words">
                            {activeTechMeta.proof}
                          </p>
                        </div>
                        {pinnedTech && (
                          <button
                            type="button"
                            onClick={() => setPinnedTech(null)}
                            aria-label="Clear selected technology"
                            className="p-2 min-h-[36px] min-w-[36px] rounded-lg bg-[#101c3a] border border-white/15 text-slate-300 hover:text-white hover:border-[#00ffdc] flex items-center justify-center flex-shrink-0"
                          >
                            <FaTimes className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    ) : (
                      <p className="text-xs sm:text-sm font-cascadia text-slate-200 text-center w-full">
                        {pinnedInlineCategory
                          ? `Inspecting ${pinnedTech} under ${pinnedInlineCategory} below. Hover or tap another tile to switch.`
                          : 'Hover, focus, or tap any technology tile below to inspect verified project and credential usage.'}
                      </p>
                    )}
                  </div>

                  {Object.entries(VERIFIED_TECH_STACK).map(([category, techs]) => {
                    const showInlineCategoryDetail = pinnedInlineCategory === category;

                    return (
                      <div key={category} className="relative space-y-4">
                        <h3 className="text-xl font-bold text-cyan-300 border-b-2 border-slate-800 pb-2">
                          {category}
                        </h3>
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 sm:gap-5">
                          {techs.map((tech, idx) => (
                            <TechStackTile
                              key={tech.name}
                              tech={tech}
                              index={idx}
                              isActive={activeTechTooltip === tech.name}
                              onHover={setHoveredTech}
                              onPin={handlePinTech}
                              onKeyboardFocus={setFocusedTech}
                            />
                          ))}
                        </div>
                        {showInlineCategoryDetail && (
                          <div
                            data-inline-tech-proof="true"
                            role="status"
                            onClick={(e) => e.stopPropagation()}
                            className="relative rounded-2xl border border-[#00ffdc]/50 bg-[#070d1f] px-4 py-3 flex items-start sm:items-center justify-between gap-3"
                          >
                            <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                              <div className="w-9 h-9 rounded-xl bg-[#0e1938] border border-cyan-400/35 flex items-center justify-center text-xl flex-shrink-0">
                                {activeTechMeta.icon}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-sm font-bold text-white">
                                    {activeTechMeta.name}
                                  </span>
                                  <span className="font-cascadia text-[10px] uppercase tracking-wider px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-400/35 text-[#00ffdc]">
                                    {activeTechMeta.category}
                                  </span>
                                  <span className="font-cascadia text-[11px] text-cyan-200">
                                    Used in
                                  </span>
                                </div>
                                <p className="text-xs sm:text-sm text-slate-100 leading-snug mt-0.5 break-words">
                                  {activeTechMeta.proof}
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => setPinnedTech(null)}
                              aria-label={`Close ${activeTechMeta.name} usage details`}
                              className="p-2 min-h-[36px] min-w-[36px] rounded-lg bg-[#101c3a] border border-white/15 text-slate-300 hover:text-white hover:border-[#00ffdc] flex items-center justify-center flex-shrink-0"
                            >
                              <FaTimes className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                );
              })()}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      <AnimatePresence>
        {selectedProject && (() => {
          const idx = filteredProjects.findIndex((p) => p.id === selectedProject.id);
          const count = filteredProjects.length;
          return (
            <ProjectDetailModal
              project={selectedProject}
              currentIndex={idx}
              totalCount={count}
              onPrev={() => {
                if (count > 1 && idx >= 0) {
                  setSelectedProject(filteredProjects[(idx - 1 + count) % count]);
                }
              }}
              onNext={() => {
                if (count > 1 && idx >= 0) {
                  setSelectedProject(filteredProjects[(idx + 1) % count]);
                }
              }}
              onClose={() => setSelectedProject(null)}
            />
          );
        })()}
      </AnimatePresence>

      <AnimatePresence>
        {previewCertificate && (() => {
          const modalCerts = [...primaryCertificates, ...attendanceCertificates];
          const idx = modalCerts.findIndex((c) => c.id === previewCertificate.id);
          const count = modalCerts.length;
          return (
            <CertificatePreviewModal
              certificate={previewCertificate}
              currentIndex={idx}
              totalCount={count}
              onPrev={() => {
                if (count > 1 && idx >= 0) {
                  setPreviewCertificate(modalCerts[(idx - 1 + count) % count]);
                }
              }}
              onNext={() => {
                if (count > 1 && idx >= 0) {
                  setPreviewCertificate(modalCerts[(idx + 1) % count]);
                }
              }}
              onClose={() => setPreviewCertificate(null)}
            />
          );
        })()}
      </AnimatePresence>
    </section>
  );
}

export default ProjectSection;

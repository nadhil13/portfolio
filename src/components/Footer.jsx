import React, { useState, useEffect } from 'react';
import {
  FaArrowUp,
  FaDownload,
  FaEnvelope,
  FaExternalLinkAlt,
  FaGithub,
  FaInstagram,
  FaLinkedin,
  FaMapMarkerAlt
} from 'react-icons/fa';
import { subscribeSiteSettings, DEFAULT_SITE_SETTINGS, NEW_PORTFOLIO_URL } from '../services/settingsService';

const Footer = () => {
  const [settings, setSettings] = useState(DEFAULT_SITE_SETTINGS);

  useEffect(() => {
    const unsub = subscribeSiteSettings(setSettings);
    return () => unsub();
  }, []);

  const handleBackToTop = () => {
    if (typeof window === 'undefined') return;
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (window.__lenis && !prefersReduced) {
      window.__lenis.scrollTo(0, { duration: 1.2 });
    } else {
      window.scrollTo({ top: 0, behavior: prefersReduced ? 'auto' : 'smooth' });
    }
  };

  return (
    <footer
      data-scroll-reveal="footer"
      className="relative mt-12 border-t border-cyan-400/25 bg-[#080d1e]/95 backdrop-blur-md"
    >
      {/* Subtle top cyan accent bar echoing the polygonal header silhouette */}
      <div
        aria-hidden="true"
        className="mx-auto h-1 w-48 sm:w-64 bg-gradient-to-r from-transparent via-[#00ffdc] to-transparent opacity-80"
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 lg:gap-10 pb-10 border-b border-white/10">
          {/* Left: Identity, role & 2027 internship status */}
          <div className="md:col-span-5 space-y-3">
            <h3 className="font-moderniz text-base sm:text-lg text-[#00ffdc] tracking-wide">
              {settings.fullName}
            </h3>
            <p className="font-cascadia text-xs sm:text-sm text-slate-200">
              {settings.tagline}
            </p>
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-400/30 text-xs font-medium text-emerald-300">
              <span className="w-2 h-2 rounded-full bg-emerald-400 flex-shrink-0" aria-hidden="true" />
              <span>{settings.availabilityShort || DEFAULT_SITE_SETTINGS.availabilityShort}</span>
            </div>
            <p className="text-xs text-slate-300 flex items-center gap-1.5 pt-1">
              <FaMapMarkerAlt className="w-3 h-3 text-[#00ffdc]" aria-hidden="true" />
              <span>{settings.location} · {settings.education}</span>
            </p>
          </div>

          {/* Center: Quick Navigation & Live CV */}
          <div className="md:col-span-3 space-y-3">
            <h4 className="font-cascadia text-xs font-bold uppercase tracking-wider text-cyan-200">
              Navigation
            </h4>
            <ul className="space-y-1.5 list-none m-0 p-0 text-sm">
              {[
                { href: '#home', label: 'Home' },
                { href: '#about', label: 'About' },
                { href: '#projects', label: 'Project' },
                { href: '#contact', label: "Contact (Let's Build)" },
                { href: '#get-in-touch', label: 'Get in Touch & Comments' }
              ].map((link) => (
                <li key={link.href}>
                  <a
                    href={link.href}
                    className="inline-flex items-center min-h-[36px] text-slate-200 hover:text-[#00ffdc] transition-colors"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
              <li>
                <a
                  href={settings.resolvedCvUrl || settings.cvUrl || '/certificates/cv.pdf'}
                  download={settings.cvFileName || 'CV_Muhammad_Nadhil_Arsy_Al-Wafi.pdf'}
                  className="inline-flex items-center gap-2 min-h-[36px] text-[#00ffdc] hover:text-cyan-200 font-medium transition-colors"
                >
                  <FaDownload className="w-3 h-3" aria-hidden="true" />
                  <span>Download CV</span>
                </a>
              </li>
              <li>
                <a
                  href={NEW_PORTFOLIO_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 min-h-[36px] text-[#00ffdc] hover:text-cyan-200 font-medium transition-colors"
                >
                  <FaExternalLinkAlt className="w-3 h-3" aria-hidden="true" />
                  <span>My other portfolio</span>
                </a>
              </li>
            </ul>
          </div>

          {/* Right: Verified Direct Contacts (No TikTok @y.phe) */}
          <div className="md:col-span-4 space-y-3">
            <h4 className="font-cascadia text-xs font-bold uppercase tracking-wider text-cyan-200">
              Direct Contact
            </h4>
            <ul className="space-y-2 list-none m-0 p-0 text-sm">
              <li>
                <a
                  href={`mailto:${settings.email}`}
                  className="inline-flex items-center gap-2.5 min-h-[36px] text-slate-200 hover:text-[#00ffdc] transition-colors break-all"
                >
                  <FaEnvelope className="w-4 h-4 text-[#00ffdc] flex-shrink-0" aria-hidden="true" />
                  <span>{settings.email}</span>
                </a>
              </li>
              <li>
                <a
                  href={settings.linkedin}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2.5 min-h-[36px] text-slate-200 hover:text-[#00ffdc] transition-colors"
                >
                  <FaLinkedin className="w-4 h-4 text-[#00ffdc] flex-shrink-0" aria-hidden="true" />
                  <span>LinkedIn · /in/muhammadnadhilarsy</span>
                </a>
              </li>
              <li>
                <a
                  href={settings.github}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2.5 min-h-[36px] text-slate-200 hover:text-[#00ffdc] transition-colors"
                >
                  <FaGithub className="w-4 h-4 text-[#00ffdc] flex-shrink-0" aria-hidden="true" />
                  <span>GitHub · @nadhil13</span>
                </a>
              </li>
              <li>
                <a
                  href={settings.instagram}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2.5 min-h-[36px] text-slate-200 hover:text-[#00ffdc] transition-colors"
                >
                  <FaInstagram className="w-4 h-4 text-[#00ffdc] flex-shrink-0" aria-hidden="true" />
                  <span>Instagram · {settings.instagramHandle || '@_ndlasy'}</span>
                </a>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom row: Copyright, monochrome tech note & Lenis Back to Top */}
        <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-300">
          <div className="text-center sm:text-left space-y-1">
            <p className="font-medium text-slate-200">
              © {new Date().getFullYear()} {settings.fullName} · {settings.location}
            </p>
            <p className="font-cascadia text-[11px] text-slate-400">
              Built with React, GSAP, Lenis, and Spline.
            </p>
          </div>

          <button
            type="button"
            onClick={handleBackToTop}
            className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-[#101935] border border-cyan-400/35 text-xs font-semibold text-white hover:border-[#00ffdc] hover:text-[#00ffdc] transition-colors"
          >
            <FaArrowUp className="w-3 h-3 text-[#00ffdc]" aria-hidden="true" />
            <span>Back to Top</span>
          </button>
        </div>
      </div>
    </footer>
  );
};

export default Footer;

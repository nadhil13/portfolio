import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from "framer-motion";
import { FaShieldAlt } from 'react-icons/fa';
import bangzenLogo from '../assets/images/BGZENBGIJObulat.png';
import { useNavbar } from '../contexts/NavbarContext';
import { useAdmin } from '../contexts/AdminContext';
import AdminLogin from './AdminLogin';

const CLIP_PATH =
  'polygon(0 0, 100% 0, 100% 80%, 68% 80%, 64% 100%, 36% 100%, 32% 80%, 0 80%)';

const Header = () => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const [showAdminLogin, setShowAdminLogin] = useState(false);

  const { isNavbarVisible, hideNavbar, showNavbar } = useNavbar();
  const { isAuthenticated } = useAdmin();

  const openAdminRoute = () => {
    window.history.pushState({}, '', '/admin');
    window.dispatchEvent(new PopStateEvent('popstate'));
  };

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 0);
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const handleAdminAccess = () => {
    if (isAuthenticated) {
      openAdminRoute();
    } else {
      setShowAdminLogin(true);
      hideNavbar();
    }
  };

  const handleLoginSuccess = () => {
    setShowAdminLogin(false);
    showNavbar();
    openAdminRoute();
  };

  const handleCloseAdminLogin = () => {
    setShowAdminLogin(false);
    showNavbar();
  };

  const NavLink = ({ href, children }) => (
    <li>
      <a
        href={href}
        className="relative block text-white font-[Rubik] font-bold text-base tracking-wider py-2 transition-transform duration-300 hover:scale-110 group"
      >
        {children}
        <span className="absolute bottom-1 left-0 block h-[2px] w-0 bg-[#00ffdc] transition-all duration-500 group-hover:w-full"></span>
      </a>
    </li>
  );

  return (
    <>
      <AnimatePresence>
        {isNavbarVisible && (
          <motion.div
            initial={{ opacity: 0, y: -60 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -60 }}
            transition={{ duration: 0.8, ease: "easeOut" }}
            className="fixed top-0 left-0 w-full z-50 pointer-events-none"
          >
            {/* Drop Shadow Gradient Animated */}
            {!isScrolled && !isMenuOpen && (
              <div
                className="pointer-events-none absolute left-0 right-0 z-10"
                style={{
                  top: '0',
                  height: '90px',
                  WebkitClipPath: CLIP_PATH,
                  clipPath: CLIP_PATH,
                  background: 'linear-gradient(90deg, #00fff0, #00ffdc, #4079ff, #40ffaa, #00fff0)',
                  backgroundSize: '300% 100%',
                  animation: 'gradientShadowMove 6s linear infinite',
                  opacity: 1,
                  filter: 'drop-shadow(0 16px 24px rgba(64,255,170,0.35))',
                }}
              ></div>
            )}

            {/* Navbar */}
            <header
              className={`pt-3 pb-3 relative z-20 pointer-events-auto transition-all duration-300
                ${isScrolled
                  ? "glassmorphism-header"
                  : "bg-[#11142F]"
                }`}
              style={{
                WebkitClipPath: isMenuOpen ? 'none' : CLIP_PATH,
                clipPath: isMenuOpen ? 'none' : CLIP_PATH,
                ...(isScrolled || isMenuOpen
                  ? {
                      backgroundColor: isMenuOpen ? "rgba(11, 17, 36, 0.97)" : "rgba(17, 20, 47, 0.71)",
                      backdropFilter: "blur(7px) saturate(180%)",
                      WebkitBackdropFilter: "blur(7px) saturate(180%)",
                      border: "1px solid rgba(255,255,255,0.125)"
                    }
                  : {}
                )
              }}
            >
              {/* =========== REFACTORED NAVIGATION =========== */}
              <nav className="container mx-auto flex items-center justify-between flex-wrap pb-6 px-4">
                
                {/* --- MOBILE HEADER --- */}
                <div className="w-full flex items-center justify-between md:hidden px-2 py-2">
                  {/* Mobile: Brand Logo & Text (Left) */}
                  <a href="#home" className="flex items-center gap-2 flex-1 min-w-0 max-w-[65%]">
                    <img src={bangzenLogo} alt="Muhammad Nadhil Arsy Al-Wafi Logo" className="h-8 w-8 flex-shrink-0" />
                    <div className="min-w-0 flex-1">
                      <span className="block font-moderniz text-xs sm:text-sm text-[#00ffdc] truncate leading-tight">
                        Nadhil Arsy
                      </span>
                      <span className="block font-cascadia text-[10px] sm:text-xs text-cyan-100 truncate leading-tight mt-0.5">
                        SWE · Data/AI · QA
                      </span>
                    </div>
                  </a>
                  
                  {/* Mobile: Right Controls */}
                  <div className="flex items-center gap-2 flex-shrink-0">
                    {/* Mobile Admin Button */}
                    <button
                      onClick={handleAdminAccess}
                      className="flex items-center justify-center w-8 h-8 text-dark-400 hover:text-primary-400 transition-all duration-300 pointer-events-auto hover:bg-primary-400/10 rounded-lg"
                      title={isAuthenticated ? "Admin Dashboard" : "Admin Login"}
                    >
                      <FaShieldAlt className={`text-sm ${isAuthenticated ? 'text-success-400' : 'text-dark-400'}`} />
                    </button>
                    
                    {/* Mobile: Hamburger Button */}
                    <button 
                      onClick={() => setIsMenuOpen(!isMenuOpen)} 
                      className="flex-shrink-0 p-2 rounded-lg bg-[#00ffdc]/10 border border-[#00ffdc]/20 text-[#00ffdc] hover:bg-[#00ffdc]/20 transition-all duration-300 pointer-events-auto"
                      aria-label="Toggle navigation menu"
                    >
                      <svg 
                        className="w-5 h-5" 
                        fill="none" 
                        stroke="currentColor" 
                        viewBox="0 0 24 24"
                      >
                        {isMenuOpen ? (
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        ) : (
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                        )}
                      </svg>
                    </button>
                  </div>
                </div>

                {/* --- DESKTOP HEADER --- */}
                <div className="hidden w-full md:flex items-center justify-around">
                  {/* Desktop: Left Navigation */}
                  <ul className="flex items-center list-none gap-x-20">
                    <NavLink href="#home">Home</NavLink>
                    <NavLink href="#about">About</NavLink>
                  </ul>
                  
                  {/* Desktop: Center Logo & Text */}
                  <a href="#home" className="flex items-center gap-3 px-2 py-0.5">
                    <img src={bangzenLogo} alt="Muhammad Nadhil Arsy Al-Wafi Logo" className="h-11 w-11 flex-shrink-0" />
                    <div className="block leading-tight">
                      <span className="block font-moderniz text-sm lg:text-base text-[#00ffdc] leading-snug">
                        Muhammad Nadhil Arsy Al-Wafi
                      </span>
                      <span className="block font-cascadia text-[11px] text-cyan-100 leading-snug mt-0.5">
                        Software Engineering · Data/AI · QA
                      </span>
                    </div>
                  </a>

                  {/* Desktop: Right Navigation & Admin Button */}
                  <div className="flex items-center gap-4">
                    <ul className="flex items-center list-none gap-16">
                      <NavLink href="#projects">Project</NavLink>
                      <NavLink href="#contact">Contact</NavLink>
                    </ul>
                    <button
                      onClick={handleAdminAccess}
                      className="flex items-center gap-2 text-dark-400 hover:text-primary-400 transition-all duration-300 pointer-events-auto hover:bg-primary-400/10 p-2 rounded-card-md hover:shadow-glow-primary-sm"
                      title={isAuthenticated ? "Admin Dashboard" : "Admin Login"}
                    >
                      <FaShieldAlt className={`text-lg ${isAuthenticated ? 'text-success-400' : 'text-dark-400'}`} />
                    </button>
                  </div>
                </div>

                {/* --- MOBILE DROPDOWN MENU --- */}
                <AnimatePresence>
                  {isMenuOpen && (
                    <motion.div
                      initial={{ height: 0, opacity: 0, y: -10 }}
                      animate={{ height: 'auto', opacity: 1, y: 0 }}
                      exit={{ height: 0, opacity: 0, y: -10 }}
                      transition={{ duration: 0.3, ease: 'easeInOut' }}
                      className="w-full basis-full md:hidden overflow-hidden"
                    >
                      <div className="bg-slate-900/95 backdrop-blur-sm border-t border-[#00ffdc]/20 mx-2 mt-3 rounded-lg">
                        <ul className="flex flex-col gap-1 p-4 list-none">
                          <li>
                            <a
                              href="#home"
                              onClick={() => setIsMenuOpen(false)}
                              className="block text-white font-[Rubik] font-semibold text-sm sm:text-base py-3 px-4 rounded-card-md transition-all duration-300 hover:bg-primary-400/10 hover:text-primary-300 border-l-4 border-transparent hover:border-primary-400 hover:shadow-glow-primary-sm"
                            >
                              Home
                            </a>
                          </li>
                          <li>
                            <a
                              href="#about"
                              onClick={() => setIsMenuOpen(false)}
                              className="block text-white font-[Rubik] font-semibold text-sm sm:text-base py-3 px-4 rounded-card-md transition-all duration-300 hover:bg-secondary-400/10 hover:text-secondary-300 border-l-4 border-transparent hover:border-secondary-400 hover:shadow-glow-secondary-sm"
                            >
                              About
                            </a>
                          </li>
                          <li>
                            <a
                              href="#projects"
                              onClick={() => setIsMenuOpen(false)}
                              className="block text-white font-[Rubik] font-semibold text-sm sm:text-base py-3 px-4 rounded-card-md transition-all duration-300 hover:bg-accent-400/10 hover:text-accent-300 border-l-4 border-transparent hover:border-accent-400 hover:shadow-glow-accent-sm"
                            >
                              Projects
                            </a>
                          </li>
                          <li>
                            <a
                              href="#contact"
                              onClick={() => setIsMenuOpen(false)}
                              className="block text-white font-[Rubik] font-semibold text-sm sm:text-base py-3 px-4 rounded-card-md transition-all duration-300 hover:bg-success-400/10 hover:text-success-300 border-l-4 border-transparent hover:border-success-400 hover:shadow-glow-success-sm"
                            >
                              Contact
                            </a>
                          </li>
                          <li className="border-t border-slate-700/50 mt-2 pt-2">
                          <button
                              onClick={() => {
                                handleAdminAccess();
                                setIsMenuOpen(false);
                              }}
                              className="flex items-center gap-3 w-full text-dark-400 hover:text-primary-400 font-semibold text-sm sm:text-base py-3 px-4 rounded-card-md transition-all duration-300 hover:bg-primary-400/10 hover:shadow-glow-primary-sm"
                          >
                            <FaShieldAlt className={`text-sm sm:text-lg ${isAuthenticated ? 'text-success-400' : 'text-dark-400'}`} />
                              <span>Admin Panel</span>
                          </button>
                        </li>
                      </ul>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </nav>
            </header>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Admin Login Modal */}
      <AdminLogin
        isOpen={showAdminLogin}
        onClose={handleCloseAdminLogin}
        onSuccess={handleLoginSuccess}
      />

      {/* Animasi gradient keyframes */}
      <style>
        {`
          @keyframes gradientShadowMove {
            0% { background-position: 0% 50%; }
            100% { background-position: 100% 50%; }
          }

          html {
            scroll-behavior: smooth;
          }
        `}
      </style>
    </>
  );
};

export default Header;
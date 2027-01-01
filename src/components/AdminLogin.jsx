import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FaLock,
  FaEnvelope,
  FaEye,
  FaEyeSlash,
  FaShieldAlt,
  FaTimes,
  FaExclamationTriangle,
  FaClock
} from 'react-icons/fa';
import { useAdmin } from '../contexts/AdminContext';

const AdminLogin = ({ isOpen, onClose, onSuccess, inline = false }) => {
  const [formData, setFormData] = useState({
    email: 'nadhilarsy@gmail.com',
    password: ''
  });
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [lockoutTimer, setLockoutTimer] = useState(0);

  const { login, lockoutTime } = useAdmin();

  // Escape closes modal cleanly
  useEffect(() => {
    if (!isOpen || inline) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setFormData((prev) => ({ ...prev, password: '' }));
        setError('');
        onClose?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, inline, onClose]);

  useEffect(() => {
    if (!lockoutTime) {
      setLockoutTimer(0);
      return undefined;
    }
    const updateTimer = () => {
      const remaining = Math.max(0, Math.ceil((lockoutTime - Date.now()) / 1000));
      setLockoutTimer(remaining);
      if (remaining <= 0) setError('');
    };
    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [lockoutTime]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError('');
    try {
      await login(formData.email, formData.password);
      setFormData((prev) => ({ ...prev, password: '' }));
      onSuccess?.();
      if (!inline) onClose?.();
    } catch (err) {
      setError(err?.message || 'Invalid email or password.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleClose = () => {
    setFormData((prev) => ({ ...prev, password: '' }));
    setError('');
    onClose?.();
  };

  if (!inline && !isOpen) return null;

  const isLocked = lockoutTime && Date.now() < lockoutTime;

  const card = (
    <motion.div
      initial={{ scale: 0.94, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      exit={{ scale: 0.94, opacity: 0 }}
      transition={{ type: 'spring', stiffness: 300, damping: 28 }}
      role="dialog"
      aria-modal={!inline}
      aria-labelledby="admin-login-heading"
      className="relative max-w-md w-full bg-[#0b1124] rounded-2xl border border-cyan-400/30 shadow-2xl overflow-hidden"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="h-1 w-full bg-gradient-to-r from-transparent via-[#00ffdc] to-transparent" />

      <div className="relative px-7 pt-7 pb-5 border-b border-white/10">
        {!inline && (
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close admin login (Escape)"
            className="absolute top-4 right-4 min-h-[40px] min-w-[40px] rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-400/30 flex items-center justify-center transition-colors"
          >
            <FaTimes className="text-red-200 text-sm" />
          </button>
        )}

        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-cyan-500/15 border border-cyan-400/40 flex items-center justify-center flex-shrink-0">
            <FaShieldAlt className="text-[#00ffdc] text-lg" aria-hidden="true" />
          </div>
          <div>
            <p className="font-cascadia text-[11px] uppercase tracking-wider text-[#00ffdc]">
              Protected Route · /admin
            </p>
            <h2 id="admin-login-heading" className="text-xl font-bold text-white">
              Admin Sign In
            </h2>
          </div>
        </div>
        <p className="text-xs text-slate-300 mt-3 leading-relaxed">
          Sign in with your verified administrator email and password. Credentials are validated by Firebase Auth or server session only; zero secrets are stored in client code.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="p-7 space-y-5">
        <div>
          <label
            htmlFor="admin-email-input"
            className="block font-cascadia text-xs font-semibold text-slate-200 mb-1.5"
          >
            Owner Email
          </label>
          <div className="relative">
            <FaEnvelope
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm"
              aria-hidden="true"
            />
            <input
              id="admin-email-input"
              name="email"
              type="email"
              autoComplete="username"
              value={formData.email}
              onChange={(e) => setFormData((prev) => ({ ...prev, email: e.target.value }))}
              disabled={isLocked || isSubmitting}
              className="w-full pl-10 pr-4 py-3 bg-[#070d1f] border border-white/15 rounded-xl text-sm text-white placeholder-slate-400 focus:outline-none focus:border-[#00ffdc] focus:ring-2 focus:ring-[#00ffdc]/25 disabled:opacity-50"
              required
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="admin-password-input"
            className="block font-cascadia text-xs font-semibold text-slate-200 mb-1.5"
          >
            Password
          </label>
          <div className="relative">
            <FaLock
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm"
              aria-hidden="true"
            />
            <input
              id="admin-password-input"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="Enter admin password"
              value={formData.password}
              onChange={(e) => setFormData((prev) => ({ ...prev, password: e.target.value }))}
              disabled={isLocked || isSubmitting}
              className="w-full pl-10 pr-11 py-3 bg-[#070d1f] border border-white/15 rounded-xl text-sm text-white placeholder-slate-400 focus:outline-none focus:border-[#00ffdc] focus:ring-2 focus:ring-[#00ffdc]/25 disabled:opacity-50"
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              disabled={isLocked}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-slate-300 hover:text-[#00ffdc]"
            >
              {showPassword ? <FaEyeSlash /> : <FaEye />}
            </button>
          </div>
        </div>

        <AnimatePresence>
          {error && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              role="alert"
              className="bg-red-500/15 border border-red-400/40 rounded-xl p-3.5 flex items-start gap-2.5"
            >
              <FaExclamationTriangle className="text-red-300 flex-shrink-0 mt-0.5 text-sm" aria-hidden="true" />
              <p className="text-red-200 text-xs leading-relaxed">{error}</p>
            </motion.div>
          )}
        </AnimatePresence>

        {lockoutTimer > 0 && (
          <div
            role="status"
            className="bg-amber-500/15 border border-amber-400/40 rounded-xl p-3.5 flex items-center gap-2.5 text-xs text-amber-200"
          >
            <FaClock className="flex-shrink-0" aria-hidden="true" />
            <span>
              Too many attempts. Locked ({Math.floor(lockoutTimer / 60)}:{String(lockoutTimer % 60).padStart(2, '0')})
            </span>
          </div>
        )}

        <button
          type="submit"
          disabled={isLocked || isSubmitting}
          className="w-full min-h-[44px] py-3 px-5 rounded-xl bg-[#00ffdc] text-[#060010] font-bold text-sm hover:bg-cyan-300 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
        >
          <FaShieldAlt className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{isSubmitting ? 'Verifying Session...' : 'Sign In to Dashboard'}</span>
        </button>

        {!inline && (
          <p className="text-[11px] font-cascadia text-slate-400 text-center">
            Press Esc to close
          </p>
        )}
      </form>
    </motion.div>
  );

  if (inline) {
    return card;
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 bg-black/80 backdrop-blur-md flex items-center justify-center z-[9999] p-4"
      onClick={handleClose}
    >
      {card}
    </motion.div>
  );
};

export default AdminLogin;

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  sendEmailVerification,
  reload as reloadFirebaseUser,
  signOut as firebaseSignOut
} from 'firebase/auth';
import { auth } from '../lib/firebase';
import { logActivity } from '../services/activityService';

export const ADMIN_ALLOWED_EMAIL = 'nadhilarsy@gmail.com';
const MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 10 * 60 * 1000;
const RATE_LIMIT_KEY = 'portfolio_admin_rate_limit_v1';

const AdminContext = createContext(null);

function readRateLimitState() {
  try {
    const raw = sessionStorage.getItem(RATE_LIMIT_KEY);
    if (!raw) return { attempts: 0, lockoutUntil: null };
    const parsed = JSON.parse(raw);
    const lockoutUntil =
      typeof parsed.lockoutUntil === 'number' && parsed.lockoutUntil > Date.now()
        ? parsed.lockoutUntil
        : null;
    const attempts = lockoutUntil ? MAX_ATTEMPTS : Math.max(0, Number(parsed.attempts || 0));
    return { attempts, lockoutUntil };
  } catch {
    return { attempts: 0, lockoutUntil: null };
  }
}

function writeRateLimitState(attempts, lockoutUntil) {
  try {
    sessionStorage.setItem(RATE_LIMIT_KEY, JSON.stringify({ attempts, lockoutUntil }));
  } catch {
    // Ignore storage issues
  }
}

function clearRateLimitState() {
  try {
    sessionStorage.removeItem(RATE_LIMIT_KEY);
  } catch {
    // Ignore
  }
}

export const useAdmin = () => {
  const context = useContext(AdminContext);
  if (!context) {
    throw new Error('useAdmin must be used within an AdminProvider');
  }
  return context;
};

export const AdminProvider = ({ children }) => {
  const initialRate = readRateLimitState();
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [adminUser, setAdminUser] = useState(null);
  const [authMode, setAuthMode] = useState(null); // 'firebase' | 'server-session' | null
  const [sessionExpiresAt, setSessionExpiresAt] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loginAttempts, setLoginAttempts] = useState(initialRate.attempts);
  const [lockoutTime, setLockoutTime] = useState(initialRate.lockoutUntil);

  const checkServerSession = useCallback(async () => {
    try {
      const res = await fetch('/api/admin-auth', {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store'
      });
      if (!res.ok) return null;
      const data = await res.json();
      if (data?.authenticated && data?.email) {
        return {
          email: data.email,
          expiresAt: data.expiresAt || null,
          authMode: data.authMode || 'server-session'
        };
      }
    } catch {
      // Endpoint unavailable
    }
    return null;
  }, []);

  // Verify existing Firebase Auth OR HttpOnly server session on mount/refresh
  useEffect(() => {
    let mounted = true;
    let unsubAuth = null;

    const resolveInitialSession = async (fbUser) => {
      if (!mounted) return;
      if (fbUser) {
        const emailLower = String(fbUser.email || '').toLowerCase();
        if (emailLower !== ADMIN_ALLOWED_EMAIL) {
          try {
            await firebaseSignOut(auth);
          } catch {
            // Ignore
          }
          if (mounted) {
            setIsAuthenticated(false);
            setAdminUser(null);
            setAuthMode(null);
            setSessionExpiresAt(null);
            setIsLoading(false);
          }
          return;
        }

        setIsAuthenticated(true);
        setAdminUser({
          email: fbUser.email,
          uid: fbUser.uid,
          displayName: fbUser.displayName || 'Muhammad Nadhil Arsy Al-Wafi',
          emailVerified: Boolean(fbUser.emailVerified)
        });
        setAuthMode('firebase');
        setSessionExpiresAt(null);
        setIsLoading(false);
        return;
      }

      const serverSession = await checkServerSession();
      if (!mounted) return;
      if (serverSession) {
        setIsAuthenticated(true);
        setAdminUser({
          email: serverSession.email,
          emailVerified: false
        });
        setAuthMode(serverSession.authMode);
        setSessionExpiresAt(serverSession.expiresAt);
      } else {
        setIsAuthenticated(false);
        setAdminUser(null);
        setAuthMode(null);
        setSessionExpiresAt(null);
      }
      setIsLoading(false);
    };

    if (auth) {
      unsubAuth = onAuthStateChanged(auth, (fbUser) => {
        resolveInitialSession(fbUser);
      });
    } else {
      resolveInitialSession(null);
    }

    return () => {
      mounted = false;
      if (unsubAuth) unsubAuth();
    };
  }, [checkServerSession]);

  // Auto-expire server session cleanly
  useEffect(() => {
    if (!isAuthenticated || !sessionExpiresAt) return undefined;
    const timer = setInterval(() => {
      if (Date.now() >= sessionExpiresAt) {
        setIsAuthenticated(false);
        setAdminUser(null);
        setAuthMode(null);
        setSessionExpiresAt(null);
      }
    }, 30000);
    return () => clearInterval(timer);
  }, [isAuthenticated, sessionExpiresAt]);

  // Clear expired lockout automatically
  useEffect(() => {
    if (!lockoutTime) return undefined;
    const remaining = lockoutTime - Date.now();
    if (remaining <= 0) {
      setLockoutTime(null);
      setLoginAttempts(0);
      clearRateLimitState();
      return undefined;
    }
    const timer = setTimeout(() => {
      setLockoutTime(null);
      setLoginAttempts(0);
      clearRateLimitState();
    }, remaining + 250);
    return () => clearTimeout(timer);
  }, [lockoutTime]);

  const recordFailedAttempt = useCallback(() => {
    const nextAttempts = loginAttempts + 1;
    setLoginAttempts(nextAttempts);
    if (nextAttempts >= MAX_ATTEMPTS) {
      const until = Date.now() + LOCKOUT_MS;
      setLockoutTime(until);
      writeRateLimitState(nextAttempts, until);
      return new Error('Too many failed sign-in attempts. Access is temporarily locked for 10 minutes.');
    }
    writeRateLimitState(nextAttempts, null);
    return new Error(
      `Invalid email or password. Attempts remaining: ${MAX_ATTEMPTS - nextAttempts}`
    );
  }, [loginAttempts]);

  // Email & Password sign-in only (generic errors, rate limiting, zero client secrets)
  const login = async (emailInput, password) => {
    if (lockoutTime && Date.now() < lockoutTime) {
      const mins = Math.ceil((lockoutTime - Date.now()) / 60000);
      throw new Error(`Too many failed attempts. Try again in ${mins} minute(s).`);
    }

    const email = String(emailInput || '').trim().toLowerCase();
    if (!email || !password) {
      throw new Error('Email and password are required.');
    }

    // Never reveal whether the email or password was wrong (generic anti-enumeration error)
    if (email !== ADMIN_ALLOWED_EMAIL) {
      throw recordFailedAttempt();
    }

    if (auth) {
      try {
        const cred = await signInWithEmailAndPassword(auth, email, password);
        if (cred.user?.email?.toLowerCase() === ADMIN_ALLOWED_EMAIL) {
          setIsAuthenticated(true);
          setAdminUser({
            email: cred.user.email,
            uid: cred.user.uid,
            displayName: cred.user.displayName || 'Muhammad Nadhil Arsy Al-Wafi',
            emailVerified: Boolean(cred.user.emailVerified)
          });
          setAuthMode('firebase');
          setSessionExpiresAt(null);
          setLoginAttempts(0);
          setLockoutTime(null);
          clearRateLimitState();
          await logActivity({
            type: 'auth',
            action: 'Admin login',
            target: cred.user.email,
            detail: cred.user.emailVerified
              ? 'Verified Firebase Auth session · Cloud Sync Live'
              : 'Firebase Auth session active'
          });
          return true;
        }
        await firebaseSignOut(auth);
      } catch (fbErr) {
        const code = fbErr?.code || '';
        if (code === 'auth/too-many-requests') {
          const until = Date.now() + LOCKOUT_MS;
          setLoginAttempts(MAX_ATTEMPTS);
          setLockoutTime(until);
          writeRateLimitState(MAX_ATTEMPTS, until);
          throw new Error('Too many failed sign-in attempts. Access is temporarily locked for 10 minutes.');
        }
      }
    }

    // Optional HttpOnly server session fallback if configured via server env vars
    try {
      const res = await fetch('/api/admin-auth', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.authenticated) {
        setIsAuthenticated(true);
        setAdminUser({ email: data.email, emailVerified: false });
        setAuthMode('server-session');
        setSessionExpiresAt(data.expiresAt || null);
        setLoginAttempts(0);
        setLockoutTime(null);
        clearRateLimitState();
        await logActivity({
          type: 'auth',
          action: 'Admin login',
          target: data.email,
          detail: 'Authenticated via HttpOnly server session'
        });
        return true;
      }
    } catch {
      // Server auth endpoint unavailable; treat as invalid credentials
    }

    throw recordFailedAttempt();
  };

  const logout = async () => {
    const email = adminUser?.email || ADMIN_ALLOWED_EMAIL;
    if (auth?.currentUser) {
      try {
        await firebaseSignOut(auth);
      } catch {
        // Ignore
      }
    }
    try {
      await fetch('/api/admin-auth', {
        method: 'DELETE',
        credentials: 'same-origin'
      });
    } catch {
      // Ignore
    }
    setIsAuthenticated(false);
    setAdminUser(null);
    setAuthMode(null);
    setSessionExpiresAt(null);
    await logActivity({
      type: 'auth',
      action: 'Admin logout',
      target: email
    });
  };

  // Official Firebase Auth free-tier email verification for owner account
  const sendVerificationEmail = async () => {
    if (!auth?.currentUser) {
      throw new Error('Sign in with your Firebase Auth Email & Password first to send a verification email.');
    }
    const emailLower = String(auth.currentUser.email || '').toLowerCase();
    if (emailLower !== ADMIN_ALLOWED_EMAIL) {
      throw new Error('Verification is restricted to the administrator account.');
    }
    if (auth.currentUser.emailVerified) {
      return { alreadyVerified: true, message: 'Email is already verified.' };
    }
    try {
      await sendEmailVerification(auth.currentUser);
      await logActivity({
        type: 'auth',
        action: 'Sent verification email',
        target: auth.currentUser.email,
        detail: 'Firebase Auth email verification requested'
      });
      return {
        alreadyVerified: false,
        message: `Verification link sent to ${auth.currentUser.email}. Open your inbox (check Spam if needed), click the link, then click "Verify & Refresh Session".`
      };
    } catch (err) {
      if (err?.code === 'auth/too-many-requests') {
        throw new Error('A verification email was already sent recently. Check your inbox/Spam or wait 1 minute.');
      }
      throw new Error(err?.message || 'Unable to send verification email.');
    }
  };

  const refreshVerificationStatus = async () => {
    if (!auth?.currentUser) {
      throw new Error('No active Firebase Auth session to refresh. Sign in with Email & Password.');
    }
    await reloadFirebaseUser(auth.currentUser);
    await auth.currentUser.getIdToken(true);
    const verified = Boolean(auth.currentUser.emailVerified);
    setAdminUser((prev) => ({
      ...(prev || {}),
      email: auth.currentUser.email,
      uid: auth.currentUser.uid,
      displayName: auth.currentUser.displayName || 'Muhammad Nadhil Arsy Al-Wafi',
      emailVerified: verified
    }));
    if (verified) {
      await logActivity({
        type: 'auth',
        action: 'Email verified',
        target: auth.currentUser.email,
        detail: 'Cloud Firestore Spark writes unlocked'
      });
    }
    return { emailVerified: verified };
  };

  const getSessionTimeRemaining = () => {
    if (!isAuthenticated) return 0;
    if (authMode === 'firebase') return 60;
    if (!sessionExpiresAt) return 0;
    return Math.max(0, Math.ceil((sessionExpiresAt - Date.now()) / 60000));
  };

  return (
    <AdminContext.Provider
      value={{
        isAuthenticated,
        isLoading,
        adminUser,
        authMode,
        loginAttempts,
        lockoutTime,
        login,
        logout,
        sendVerificationEmail,
        refreshVerificationStatus,
        getSessionTimeRemaining
      }}
    >
      {children}
    </AdminContext.Provider>
  );
};

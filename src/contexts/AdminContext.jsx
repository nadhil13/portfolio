import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut
} from 'firebase/auth';
import { auth } from '../lib/firebase';
import { logActivity } from '../services/activityService';

const ADMIN_ALLOWED_EMAIL = 'nadhil564@gmail.com';
const MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 10 * 60 * 1000;

const AdminContext = createContext(null);

export const useAdmin = () => {
  const context = useContext(AdminContext);
  if (!context) {
    throw new Error('useAdmin must be used within an AdminProvider');
  }
  return context;
};

export const AdminProvider = ({ children }) => {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [adminUser, setAdminUser] = useState(null);
  const [authMode, setAuthMode] = useState(null); // 'firebase' | 'server-session' | null
  const [sessionExpiresAt, setSessionExpiresAt] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loginAttempts, setLoginAttempts] = useState(0);
  const [lockoutTime, setLockoutTime] = useState(null);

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
      if (fbUser && fbUser.email?.toLowerCase() === ADMIN_ALLOWED_EMAIL) {
        setIsAuthenticated(true);
        setAdminUser({ email: fbUser.email, uid: fbUser.uid });
        setAuthMode('firebase');
        setSessionExpiresAt(null);
        setIsLoading(false);
        return;
      }

      const serverSession = await checkServerSession();
      if (!mounted) return;
      if (serverSession) {
        setIsAuthenticated(true);
        setAdminUser({ email: serverSession.email });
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

  const login = async (emailInput, password) => {
    if (lockoutTime && Date.now() < lockoutTime) {
      const mins = Math.ceil((lockoutTime - Date.now()) / 60000);
      throw new Error(`Account temporarily locked. Try again in ${mins} minute(s).`);
    }

    const email = String(emailInput || '').trim().toLowerCase();
    if (!email || !password) {
      throw new Error('Admin email and password are required.');
    }
    if (email !== ADMIN_ALLOWED_EMAIL) {
      throw new Error('Only the authorized owner account can access Admin.');
    }

    // 1. Primary path: Firebase Authentication (grants Firestore/Storage write permissions)
    if (auth) {
      try {
        const cred = await signInWithEmailAndPassword(auth, email, password);
        if (cred.user?.email?.toLowerCase() === ADMIN_ALLOWED_EMAIL) {
          setIsAuthenticated(true);
          setAdminUser({ email: cred.user.email, uid: cred.user.uid });
          setAuthMode('firebase');
          setSessionExpiresAt(null);
          setLoginAttempts(0);
          setLockoutTime(null);
          await logActivity({
            type: 'auth',
            action: 'Admin login',
            target: cred.user.email,
            detail: 'Authenticated via Firebase Auth'
          });
          return true;
        }
      } catch (fbErr) {
        // If Firebase Auth account is not yet provisioned or server auth is preferred, try server endpoint
        const code = fbErr?.code || '';
        if (code === 'auth/too-many-requests') {
          throw new Error('Too many failed attempts in Firebase Auth. Please wait before trying again.');
        }
      }
    }

    // 2. Server-side verified HttpOnly session (zero password stored in frontend)
    try {
      const res = await fetch('/api/admin-auth', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });
      const data = await res.json();
      if (res.ok && data?.authenticated) {
        setIsAuthenticated(true);
        setAdminUser({ email: data.email });
        setAuthMode('server-session');
        setSessionExpiresAt(data.expiresAt || null);
        setLoginAttempts(0);
        setLockoutTime(null);
        await logActivity({
          type: 'auth',
          action: 'Admin login',
          target: data.email,
          detail: 'Authenticated via HttpOnly server session'
        });
        return true;
      }

      const nextAttempts = loginAttempts + 1;
      setLoginAttempts(nextAttempts);
      if (nextAttempts >= MAX_ATTEMPTS) {
        setLockoutTime(Date.now() + LOCKOUT_MS);
        throw new Error('Too many failed login attempts. Locked for 10 minutes.');
      }
      const fallbackMsg =
        res.status === 503
          ? `Invalid email or password. Attempts remaining: ${MAX_ATTEMPTS - nextAttempts}`
          : data?.error || `Invalid credentials. Attempts remaining: ${MAX_ATTEMPTS - nextAttempts}`;
      throw new Error(fallbackMsg);
    } catch (err) {
      throw new Error(err?.message || 'Unable to verify admin credentials.');
    }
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
    setLoginAttempts(0);
    setLockoutTime(null);
    await logActivity({
      type: 'auth',
      action: 'Admin logout',
      target: email
    });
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
        getSessionTimeRemaining
      }}
    >
      {children}
    </AdminContext.Provider>
  );
};

/**
 * AuthContext — global auth state with role support & proactive token lifecycle management.
 *
 * Provides:
 *   user             — { name, email, role: 'traveler'|'organizer' } or null
 *   isAuthenticated  — boolean
 *   login(token, user) — persists token + user, schedules auto-logout timer
 *   logout()         — clears credentials and sets state to null
 */

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { fetchSavedTours, clearSavedToursCache } from '../services/savedService';

const AuthContext = createContext(null);

/**
 * Checks whether a JWT token has expired based on its base64 payload exp timestamp.
 */
export function isTokenExpired(token) {
  if (!token) return true;
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return false; // Non-JWT format (e.g., demo mock token)
    const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
    if (!payload.exp) return false;
    // Check if expiry timestamp is in the past (with 3-second safety window)
    return Date.now() >= payload.exp * 1000 - 3000;
  } catch {
    return false;
  }
}

/**
 * Returns the milliseconds remaining until the JWT token expires.
 */
export function getTokenRemainingMs(token) {
  if (!token) return 0;
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return Infinity; // Non-expiring demo token
    const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
    if (!payload.exp) return Infinity;
    const remaining = payload.exp * 1000 - Date.now();
    return remaining > 0 ? remaining : 0;
  } catch {
    return 0;
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const token = localStorage.getItem('access_token');
      if (!token || isTokenExpired(token)) {
        localStorage.removeItem('access_token');
        localStorage.removeItem('voyageiq_user');
        return null;
      }
      const stored = localStorage.getItem('voyageiq_user');
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  });

  const timerRef = useRef(null);

  const logout = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    localStorage.removeItem('access_token');
    localStorage.removeItem('voyageiq_user');
    clearSavedToursCache();
    setUser(null);
  }, []);

  const triggerSessionExpiredLogout = useCallback((reason = 'token_expired') => {
    logout();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('voyageiq:session-expired', { detail: { reason } }));
    }
  }, [logout]);

  // Proactive token lifecycle manager:
  // Schedules a timer to log out the instant the token expires,
  // plus heartbeat & tab focus checks (e.g., when waking laptop from sleep).
  useEffect(() => {
    if (!user) {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      return;
    }

    const token = localStorage.getItem('access_token');
    if (!token) {
      triggerSessionExpiredLogout('missing_token');
      return;
    }

    // Check if token is already expired
    const remainingMs = getTokenRemainingMs(token);
    if (remainingMs <= 0) {
      triggerSessionExpiredLogout('already_expired');
      return;
    }

    // Schedule proactive auto-logout at the exact moment of expiration
    // (Max safe 32-bit int timeout is ~24.8 days)
    if (remainingMs < 2147483647) {
      timerRef.current = setTimeout(() => {
        triggerSessionExpiredLogout('timer_expired');
      }, remainingMs);
    }

    // Heartbeat check every 30s + visibility/focus check when waking from sleep
    function checkCurrentToken() {
      const currentToken = localStorage.getItem('access_token');
      if (isTokenExpired(currentToken)) {
        triggerSessionExpiredLogout('visibility_expired');
      }
    }

    const intervalId = setInterval(checkCurrentToken, 30000);
    window.addEventListener('visibilitychange', checkCurrentToken);
    window.addEventListener('focus', checkCurrentToken);

    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      clearInterval(intervalId);
      window.removeEventListener('visibilitychange', checkCurrentToken);
      window.removeEventListener('focus', checkCurrentToken);
    };
  }, [user, triggerSessionExpiredLogout]);

  // Listen for session expiry events dispatched from api.js on 401s or pre-flights
  useEffect(() => {
    function onSessionExpired() {
      logout();
    }
    window.addEventListener('voyageiq:session-expired', onSessionExpired);
    return () => window.removeEventListener('voyageiq:session-expired', onSessionExpired);
  }, [logout]);

  const isAuthenticated = !!user;

  const updateUser = useCallback((updatedFields) => {
    setUser(prev => {
      if (!prev) return prev;
      const updated = { ...prev, ...updatedFields };
      localStorage.setItem('voyageiq_user', JSON.stringify(updated));
      return updated;
    });
  }, []);

  // Initial fetch of saved curations from PostgreSQL if authenticated
  useEffect(() => {
    if (user) {
      fetchSavedTours().catch(() => {});
    }
  }, [user]);

  function login(token, userData) {
    localStorage.setItem('access_token', token);
    localStorage.setItem('voyageiq_user', JSON.stringify(userData));
    setUser(userData);
    fetchSavedTours().catch(() => {});
  }

  return (
    <AuthContext.Provider value={{ user, isAuthenticated, login, logout, updateUser }}>
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

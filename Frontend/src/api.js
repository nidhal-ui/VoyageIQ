/**
 * api.js – centralised fetch helper for the VoyageIQ backend.
 *
 * All requests go through `apiRequest`. It:
 *  - Prepends the VITE_API_URL base URL.
 *  - Sets Content-Type: application/json for POST/PUT requests.
 *  - Attaches the Bearer token from localStorage when present.
 *  - Throws a structured error with the backend `detail` message on non-2xx
 *    responses so callers don't have to parse the body themselves.
 *  - Handles 401 by clearing stored credentials and redirecting to login.
 */

const BASE_URL = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000'
import { isTokenExpired } from './context/AuthContext'

/**
 * @param {string} path         – e.g. "/login"
 * @param {RequestInit} options – standard fetch options (method, body, …)
 * @returns {Promise<any>}      – parsed JSON response body
 * @throws  {Error}             – with `.message` set to the backend detail or a
 *                               human-readable network error message
 */
export async function apiRequest(path, options = {}) {
  const token = localStorage.getItem('access_token')

  // Proactive pre-flight check: if stored token is already expired, log out immediately
  if (token && path !== '/login' && path !== '/register' && isTokenExpired(token)) {
    localStorage.removeItem('access_token')
    localStorage.removeItem('voyageiq_user')
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('voyageiq:session-expired', { detail: { reason: 'preflight_expired' } }))
    }
    const err = new Error('Session expired. Please log in again.')
    err.status = 401
    throw err
  }

  const headers = {
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  }

  let response
  try {
    response = await fetch(`${BASE_URL}${path}`, { ...options, headers })
  } catch {
    throw new Error('Unable to reach the server. Please check your connection.')
  }

  // Handle 401 — clear credentials (except on auth endpoints like login/register)
  if (response.status === 401) {
    if (path === '/login' || path === '/register') {
      let data = {}
      try {
        data = await response.json()
      } catch {
        // ignore JSON parse failure
      }
      const message =
        (typeof data.detail === 'string' ? data.detail : null) ||
        'Invalid email or password'
      const err = new Error(message)
      err.status = 401
      throw err
    }

    localStorage.removeItem('access_token')
    localStorage.removeItem('voyageiq_user')
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('voyageiq:session-expired'))
    }
    const err = new Error('Session expired. Please log in again.')
    err.status = 401
    throw err
  }

  // 204 No Content — successful delete
  if (response.status === 204) {
    return null
  }

  // Parse body regardless – FastAPI always returns JSON (even for errors).
  let data
  try {
    data = await response.json()
  } catch {
    data = {}
  }

  if (!response.ok) {
    const message =
      (typeof data.detail === 'string' ? data.detail : null) ||
      `Request failed with status ${response.status}`
    const err = new Error(message)
    err.status = response.status
    throw err
  }

  return data
}

// ── Convenience wrappers ──────────────────────────────────────────────────────

export const api = {
  get: (path) =>
    apiRequest(path, { method: 'GET' }),

  post: (path, body) =>
    apiRequest(path, { method: 'POST', body: JSON.stringify(body) }),

  put: (path, body) =>
    apiRequest(path, { method: 'PUT', body: JSON.stringify(body) }),

  del: (path) =>
    apiRequest(path, { method: 'DELETE' }),
}

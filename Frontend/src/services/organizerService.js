/**
 * organizerService.js — Centralised API calls for the Tour Organizer experience.
 *
 * All functions call the real backend via the authenticated api helper.
 * No mock data is used as the source of truth.
 */

import { api } from '../api.js';

// ── Clients ─────────────────────────────────────────────────────────────────

export const clientsApi = {
  list:   ()          => api.get('/clients'),
  get:    (id)        => api.get(`/clients/${id}`),
  create: (data)      => api.post('/clients', data),
  update: (id, data)  => api.put(`/clients/${id}`, data),
  del:    (id)        => api.del(`/clients/${id}`),
};

// ── Trips ───────────────────────────────────────────────────────────────────

export const tripsApi = {
  list:      (status)  => api.get(`/trips${status ? `?status=${status}` : ''}`),
  community: (dest)    => api.get(`/trips/community${dest ? `?destination=${encodeURIComponent(dest)}` : ''}`),
  getQueue:  ()        => api.get('/trips?queue=true'),
  get:       (id)      => api.get(`/trips/${id}`),
  create:    (data)    => api.post('/trips', data),
  update:    (id, data)=> api.put(`/trips/${id}`, data),
  claim:     (id)      => api.post(`/trips/${id}/claim`),
  approve:   (id)      => api.post(`/trips/${id}/approve`),
  del:       (id)      => api.del(`/trips/${id}`),
};

// ── Itineraries ─────────────────────────────────────────────────────────────

export const itinerariesApi = {
  list:   (tripId)          => api.get(`/trips/${tripId}/itineraries`),
  get:    (tripId, id)      => api.get(`/trips/${tripId}/itineraries/${id}`),
  create: (tripId, data)    => api.post(`/trips/${tripId}/itineraries`, data),
  update: (tripId, id, data)=> api.put(`/trips/${tripId}/itineraries/${id}`, data),
  del:    (tripId, id)      => api.del(`/trips/${tripId}/itineraries/${id}`),
};

// ── Reviews ─────────────────────────────────────────────────────────────────

export const reviewsApi = {
  list:         (dest)  => api.get(`/reviews${dest ? `?destination=${encodeURIComponent(dest)}` : ''}`),
  mine:         (dest, tripId) => {
    const p = new URLSearchParams();
    if (dest) p.set('destination', dest);
    if (tripId != null) p.set('trip_id', String(tripId));
    const qs = p.toString();
    return api.get(`/reviews/mine${qs ? `?${qs}` : ''}`);
  },
  getAnalytics: ()      => api.get('/reviews/analytics'),
  get:          (id)    => api.get(`/reviews/${id}`),
  create:       (data)  => api.post('/reviews', data),
  update:       (id, data)=> api.put(`/reviews/${id}`, data),
  del:          (id)    => api.del(`/reviews/${id}`),
};

// ── Quotes ──────────────────────────────────────────────────────────────────

export const quotesApi = {
  list:   ()          => api.get('/quotes'),
  get:    (id)        => api.get(`/quotes/${id}`),
  create: (data)      => api.post('/quotes', data),
  update: (id, data)  => api.put(`/quotes/${id}`, data),
  del:    (id)        => api.del(`/quotes/${id}`),
};

// ── User / Preferences ──────────────────────────────────────────────────────

export const userApi = {
  getMe:          () => api.get('/users/me'),
  updateMe:       (data) => api.put('/users/me', data),
  deleteMe:       () => api.del('/users/me'),
  getPreferences: () => api.get('/users/me/preferences'),
  setPreferences: (data) => api.post('/users/me/preferences', data),
  updatePreferences: (data) => api.put('/users/me/preferences', data),
};

// ── Status helpers ──────────────────────────────────────────────────────────

export const TRIP_STATUS_LABELS = {
  in_review:      { label: 'In Review',     color: '#c084fc', bg: 'rgba(192, 132, 252, 0.14)', border: 'rgba(192, 132, 252, 0.35)' },
  planned:        { label: 'Planned',       color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.14)', border: 'rgba(245, 158, 11, 0.35)' },
  planning:       { label: 'Planning',      color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.14)', border: 'rgba(245, 158, 11, 0.35)' },
  proposal_sent:  { label: 'Proposal Sent', color: '#38bdf8', bg: 'rgba(56, 189, 248, 0.14)', border: 'rgba(56, 189, 248, 0.35)' },
  confirmed:      { label: 'Confirmed',     color: '#34d399', bg: 'rgba(52, 211, 153, 0.14)', border: 'rgba(52, 211, 153, 0.35)' },
  completed:      { label: 'Completed',     color: '#9ca3af', bg: 'rgba(156, 163, 175, 0.14)', border: 'rgba(156, 163, 175, 0.35)' },
  cancelled:      { label: 'Cancelled',     color: '#f87171', bg: 'rgba(248, 113, 113, 0.14)', border: 'rgba(248, 113, 113, 0.35)' },
};


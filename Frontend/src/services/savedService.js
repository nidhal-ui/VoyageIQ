/**
 * savedService.js — Centralised service for managing traveler's saved curations,
 * wishlist tours, and bookmarked destinations across VoyageIQ.
 *
 * Persisted in the PostgreSQL database per authenticated user, with local user-scoped
 * caching for instant UI reactivity and offline tolerance.
 * Newly created users start with an empty wishlist ([]) by design.
 */

import { api } from '../api';

function getUserStorageKey() {
  if (typeof window === 'undefined') return 'voyageiq_saved_tours_guest';
  try {
    const rawUser = localStorage.getItem('voyageiq_user');
    if (rawUser) {
      const user = JSON.parse(rawUser);
      const identifier = user?.id || user?.email;
      if (identifier) return `voyageiq_saved_tours_${identifier}`;
    }
  } catch {
    // fallback
  }
  return 'voyageiq_saved_tours_guest';
}

// Clean up any legacy mock storage key from earlier sessions
if (typeof window !== 'undefined') {
  try {
    localStorage.removeItem('voyageiq_saved_tours');
  } catch {
    // ignore
  }
}

/**
 * Return all currently cached saved tours for the active user.
 * Defaults to an empty list ([]) for any fresh or new user.
 */
export function getSavedTours() {
  if (typeof window === 'undefined') return [];
  try {
    const key = getUserStorageKey();
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Check if a tour is currently saved in the active user's wishlist.
 */
export function isTourSaved(tourOrId) {
  const id = typeof tourOrId === 'string'
    ? tourOrId
    : tourOrId?.tour_id || tourOrId?.id || tourOrId?.name;
  if (!id) return false;
  const current = getSavedTours();
  return current.some((t) => t.id === id || t.tour_id === id || t.name === id);
}

/**
 * Fetch the authenticated user's wishlist directly from PostgreSQL via the backend API.
 * Keeps the local user-scoped cache and components in sync.
 */
export async function fetchSavedTours() {
  if (typeof window === 'undefined') return [];

  const token = localStorage.getItem('access_token');
  if (!token) {
    return getSavedTours();
  }

  try {
    const data = await api.get('/saved');
    if (Array.isArray(data)) {
      const normalized = data.map((t) => ({
        ...t,
        id: t.tour_id || t.id,
      }));
      const key = getUserStorageKey();
      localStorage.setItem(key, JSON.stringify(normalized));

      window.dispatchEvent(
        new CustomEvent('voyageiq:saved-changed', {
          detail: { count: normalized.length, tours: normalized },
        })
      );
      return normalized;
    }
  } catch (err) {
    console.warn('Could not fetch saved tours from backend:', err?.message || err);
  }

  return getSavedTours();
}

/**
 * Toggle a tour in the active user's wishlist.
 * Persists changes immediately to PostgreSQL for authenticated users.
 */
export async function toggleSaveTour(tour) {
  if (!tour) return getSavedTours();

  const tour_id = tour.tour_id || tour.id || (tour.name ? tour.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') : 'tour');
  const payload = {
    tour_id,
    name: tour.name || 'Curated Tour',
    location: tour.location || tour.address || tour.region || 'Global Destination',
    price: tour.price || '$1800 / person',
    image: tour.image || tour.cover_image || tour.cardImage || tour.heroImage || 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?q=80&w=800',
    rating: tour.rating || 4.9,
    reviews_count: tour.reviews_count || 1200,
    category: tour.category || 'mountains',
    score: tour.score || 95,
    collaborative_signal: tour.collaborative_signal || 'Saved in your personal travel wishlist',
    voyageiq_review: tour.voyageiq_review || tour.editorial_summary || 'Curated VoyageIQ luxury experience.',
  };

  const key = getUserStorageKey();
  const current = getSavedTours();
  const exists = current.some((t) => t.id === tour_id || t.tour_id === tour_id || t.name === tour.name);

  // Optimistic local update
  let optimistic;
  if (exists) {
    optimistic = current.filter((t) => t.id !== tour_id && t.tour_id !== tour_id && t.name !== tour.name);
  } else {
    optimistic = [{ ...payload, id: tour_id }, ...current];
  }

  try {
    localStorage.setItem(key, JSON.stringify(optimistic));
  } catch {
    // ignore
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('voyageiq:saved-changed', {
        detail: { count: optimistic.length, tours: optimistic },
      })
    );
  }

  // Persist to backend database if user is authenticated
  const token = typeof window !== 'undefined' ? localStorage.getItem('access_token') : null;
  if (token) {
    try {
      const res = await api.post('/saved/toggle', payload);
      if (res?.tours && Array.isArray(res.tours)) {
        const normalized = res.tours.map((t) => ({
          ...t,
          id: t.tour_id || t.id,
        }));
        localStorage.setItem(key, JSON.stringify(normalized));
        window.dispatchEvent(
          new CustomEvent('voyageiq:saved-changed', {
            detail: { count: normalized.length, tours: normalized },
          })
        );
        return normalized;
      }
    } catch (err) {
      console.warn('Backend /saved/toggle sync failed:', err?.message || err);
    }
  }

  return optimistic;
}

/**
 * Clear the local cache upon user logout so subsequent users don't see previous saved items.
 */
export function clearSavedToursCache() {
  if (typeof window !== 'undefined') {
    try {
      const key = getUserStorageKey();
      localStorage.removeItem(key);
      localStorage.removeItem('voyageiq_saved_tours_guest');
      localStorage.removeItem('voyageiq_saved_tours');
    } catch {
      // ignore
    }
    window.dispatchEvent(
      new CustomEvent('voyageiq:saved-changed', {
        detail: { count: 0, tours: [] },
      })
    );
  }
}

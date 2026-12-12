import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Logo, Hamburger, BottomLeftRoutes, Spinner, ErrorBanner } from '../components/NavElements';
import { tripsApi, reviewsApi } from '../services/organizerService';
import { resolveAestheticLocationImage, fetchPlacePhoto } from '../services/plannerService';
import { Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getSavedTours, fetchSavedTours, isTourSaved, toggleSaveTour } from '../services/savedService';
import { formatCurrencyAmount } from '../utils/locationCurrency';

function parseCalendarDate(dateStr) {
  if (!dateStr) return null;
  const isoM = String(dateStr).trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoM) {
    return new Date(Number(isoM[1]), Number(isoM[2]) - 1, Number(isoM[3]));
  }
  const d = new Date(dateStr);
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatTripDates(startDateStr, endDateStr) {
  if (!startDateStr && !endDateStr) return 'Flexible Dates';
  try {
    const start = parseCalendarDate(startDateStr);
    const end = parseCalendarDate(endDateStr);

    if (start && end) {
      const startUtc = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate());
      const endUtc = Date.UTC(end.getFullYear(), end.getMonth(), end.getDate());
      const diffDays = Math.max(1, Math.round(Math.abs(endUtc - startUtc) / 86400000) + 1);
      const opts = { month: 'short', day: 'numeric', year: 'numeric' };
      return `${start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${end.toLocaleDateString('en-US', opts)} · ${diffDays} Day${diffDays !== 1 ? 's' : ''}`;
    }
    if (start) {
      return start.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    }
  } catch (e) {
    // fallback
  }
  return `${startDateStr || ''} to ${endDateStr || ''}`.trim() || 'Dates TBD';
}

function getTripStatusStyle(status) {
  const norm = (status || 'planned').toLowerCase();
  if (norm === 'completed') {
    return {
      bg: 'rgba(13,20,27,0.85)',
      color: '#FFFFFF',
      label: 'Completed',
      dot: '#10B981',
    };
  }
  if (norm === 'cancelled') {
    return {
      bg: 'rgba(239,68,68,0.9)',
      color: '#FFFFFF',
      label: 'Cancelled',
      dot: '#FFFFFF',
    };
  }
  return {
    bg: 'rgba(16,185,129,0.92)',
    color: '#FFFFFF',
    label: norm === 'planning' ? 'In Planning' : 'Confirmed',
    dot: '#FFFFFF',
  };
}

export default function TripHistoryPage({ onMenuOpen }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [savedTours, setSavedTours] = useState(() => getSavedTours());
  const [filter, setFilter] = useState(() => {
    if (typeof window !== 'undefined') {
      const p = new URLSearchParams(window.location.search);
      if (p.get('tab') === 'saved' || p.get('filter') === 'saved') return 'saved';
      if (p.get('filter')) return p.get('filter');
    }
    return 'all';
  });
  const [trips, setTrips] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [tripPhotos, setTripPhotos] = useState({});
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Fetch user's saved curations from PostgreSQL backend on mount
  useEffect(() => {
    fetchSavedTours().then((tours) => {
      if (tours) setSavedTours(tours);
    }).catch(() => {});
  }, []);

  // Sync saved tours from events
  useEffect(() => {
    function onSavedChanged(e) {
      if (e.detail?.tours) {
        setSavedTours(e.detail.tours);
      } else {
        setSavedTours(getSavedTours());
      }
    }
    window.addEventListener('voyageiq:saved-changed', onSavedChanged);
    return () => window.removeEventListener('voyageiq:saved-changed', onSavedChanged);
  }, []);

  // Sync tab/filter from query params
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('tab') === 'saved' || params.get('filter') === 'saved') {
      setFilter('saved');
    }
  }, [location.search]);

  useEffect(() => {
    async function loadData() {
      try {
        const [fetchedTrips, fetchedReviews] = await Promise.all([
          tripsApi.list(),
          reviewsApi.list(),
        ]);
        setTrips(fetchedTrips || []);
        setReviews(fetchedReviews || []);
        // Ensure every trip card displays a real Google Places photo if cover_image is missing or placeholder
        const missingPhotoTrips = (fetchedTrips || []).filter(
          (t) => t.destination && (!t.cover_image || t.cover_image.includes('unsplash.com'))
        );
        if (missingPhotoTrips.length > 0) {
          Promise.all(
            missingPhotoTrips.map(async (t) => {
              const url = await fetchPlacePhoto(t.destination).catch(() => null);
              return url ? [t.id, url] : null;
            })
          ).then((pairs) => {
            const updates = {};
            for (const pair of pairs) {
              if (pair) updates[pair[0]] = pair[1];
            }
            if (Object.keys(updates).length > 0) {
              setTripPhotos((prev) => ({ ...prev, ...updates }));
            }
          });
        }
      } catch (err) {
        if (err.status === 401) {
          navigate('/login', { state: { sessionExpired: true, from: '/trips' } });
          return;
        }
        setError(err.message || 'Failed to load trip history.');
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, [navigate]);

  async function handleDeleteTrip(tripId) {
    if (deletingId) return;
    setDeletingId(tripId);
    try {
      await tripsApi.del(tripId);
      setTrips((prev) => prev.filter((t) => t.id !== tripId));
      setConfirmDeleteId(null);
    } catch (err) {
      setError(err.message || 'Could not delete this trip.');
    } finally {
      setDeletingId(null);
    }
  }

  const filteredTrips = trips.filter((t) => {
    if (filter === 'all') return true;
    if (filter === 'past') return t.status === 'completed' || t.status === 'cancelled';
    return t.status !== 'completed' && t.status !== 'cancelled'; // active/planned
  });

  return (
    <div
      className="page-enter"
      style={{
        position: 'relative',
        width: '100vw',
        height: '100vh',
        backgroundColor: '#969696', // Signature VoyageIQ canvas backdrop
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 'clamp(8px, 2.2vw, 24px)',
        boxSizing: 'border-box',
        overflow: 'hidden',
        fontFamily: "'Switzer', 'Inter', system-ui, sans-serif",
        userSelect: 'none',
      }}
    >
      {/* ── INNER SIGNATURE WINDOW CONTAINER ─────────────────────────── */}
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          maxWidth: 1600,
          maxHeight: 960,
          borderRadius: 28,
          overflow: 'hidden',
          backgroundColor: '#F2EBE4', // Warm cream branding
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 32px 84px rgba(0,0,0,0.22), 0 10px 30px rgba(0,0,0,0.12)',
        }}
      >
        {/* ── TOP HEADER ──────────────────────────────────────────────── */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '30px 44px 0',
            flexShrink: 0,
            zIndex: 20,
          }}
        >
          <Logo showName={false} size={28} />
          <Hamburger onOpen={onMenuOpen} light={false} />
        </div>

        {/* ── "| My Journeys" & ACTION HEADER ─────────────────────────── */}
        <div style={{ padding: '16px 44px 0', flexShrink: 0 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-end',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 16,
              marginBottom: 16,
            }}
          >
            <div>
              <p
                style={{
                  fontSize: '0.72rem',
                  color: '#6B7280',
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                  margin: '0 0 4px',
                  fontWeight: 600,
                }}
              >
                My Journeys
              </p>
              <h1
                style={{
                  fontSize: 'clamp(2.2rem, 4.4vw, 3.6rem)',
                  fontWeight: 400,
                  color: 'rgba(13,20,27,0.3)', // Signature aesthetic cursor tint
                  letterSpacing: '-0.035em',
                  lineHeight: 1.05,
                  margin: 0,
                }}
              >
                | Trip History
              </h1>
            </div>

            {/* Plan New Trip CTA Button */}
            <button
              onClick={() => navigate('/planner')}
              style={{
                backgroundColor: '#0D141B',
                color: '#FFFFFF',
                border: 'none',
                borderRadius: 9999,
                padding: '10px 22px',
                fontSize: '0.8rem',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                boxShadow: '0 4px 14px rgba(13,20,27,0.18)',
                transition: 'all 0.22s cubic-bezier(0.16, 1, 0.3, 1)',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.transform = 'translateY(-2px)';
                e.currentTarget.style.boxShadow = '0 8px 20px rgba(13,20,27,0.28)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.transform = 'translateY(0)';
                e.currentTarget.style.boxShadow = '0 4px 14px rgba(13,20,27,0.18)';
              }}
            >
              <span>+ Plan New Journey</span>
            </button>
          </div>

          {/* Filter Tabs */}
          <div style={{ display: 'flex', gap: 10, paddingBottom: 12, overflowX: 'auto' }} className="no-scrollbar">
            {[
              { id: 'all', label: 'All Trips' },
              { id: 'planned', label: 'Upcoming & Planned' },
              { id: 'past', label: 'Past Trips' },
              { id: 'saved', label: `Saved (${savedTours.length})` },
            ].map((f) => {
              const isActive = filter === f.id;
              return (
                <button
                  key={f.id}
                  onClick={() => {
                    setFilter(f.id);
                    navigate({ pathname: '/trips', search: f.id === 'all' ? '' : `?tab=${f.id}` }, { replace: true });
                  }}
                  style={{
                    padding: '7px 18px',
                    borderRadius: 9999,
                    border: 'none',
                    backgroundColor: isActive ? '#0D141B' : 'rgba(13,20,27,0.06)',
                    color: isActive ? '#FFFFFF' : '#0D141B',
                    fontSize: '0.78rem',
                    fontWeight: isActive ? 600 : 500,
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                    transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
                    boxShadow: isActive ? '0 4px 12px rgba(13,20,27,0.16)' : 'none',
                    whiteSpace: 'nowrap',
                  }}
                  onMouseEnter={(e) => {
                    if (!isActive) e.currentTarget.style.backgroundColor = 'rgba(13,20,27,0.12)';
                  }}
                  onMouseLeave={(e) => {
                    if (!isActive) e.currentTarget.style.backgroundColor = 'rgba(13,20,27,0.06)';
                  }}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* ── TRIPS GRID ──────────────────────────────────────────────── */}
        <div
          className="no-scrollbar"
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '12px 44px 20px',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          {error && <ErrorBanner message={error} />}

          {loading ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '60px 0', gap: 12 }}>
              <Spinner size={28} />
              <span style={{ fontSize: '0.85rem', color: '#666' }}>Loading your journey archives...</span>
            </div>
          ) : filter === 'saved' ? (
            savedTours.length === 0 ? (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '60px 20px',
                  textAlign: 'center',
                  gap: 14,
                }}
              >
                <p style={{ fontSize: '1.05rem', fontWeight: 600, color: '#0D141B', margin: 0 }}>
                  No saved journeys in your wishlist yet.
                </p>
                <p style={{ fontSize: '0.82rem', color: '#666', maxWidth: 380, margin: 0, lineHeight: 1.5 }}>
                  Explore our curated reference tours and click the bookmark icon on any journey to save it to your wishlist.
                </p>
                <button
                  onClick={() => navigate('/destinations')}
                  style={{
                    backgroundColor: '#0D141B',
                    color: '#FFFFFF',
                    borderRadius: 9999,
                    padding: '9px 20px',
                    border: 'none',
                    fontSize: '0.8rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    marginTop: 8,
                  }}
                >
                  Explore Destinations →
                </button>
              </div>
            ) : (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(350px, 1fr))',
                  gap: 22,
                  paddingBottom: 20,
                }}
              >
                {savedTours.map((tour) => (
                  <div
                    key={tour.id}
                    style={{
                      backgroundColor: '#FFFFFF',
                      borderRadius: 20,
                      overflow: 'hidden',
                      boxShadow: '0 8px 24px rgba(13,20,27,0.06)',
                      border: '1px solid rgba(13,20,27,0.06)',
                      display: 'flex',
                      flexDirection: 'column',
                      transition: 'transform 0.25s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.25s ease',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.transform = 'translateY(-4px)';
                      e.currentTarget.style.boxShadow = '0 16px 36px rgba(13,20,27,0.12)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.transform = 'translateY(0)';
                      e.currentTarget.style.boxShadow = '0 8px 24px rgba(13,20,27,0.06)';
                    }}
                  >
                    <div style={{ height: 180, position: 'relative', overflow: 'hidden' }}>
                      <img
                        src={tour.image}
                        alt={tour.name}
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                      <div
                        style={{
                          position: 'absolute',
                          top: 12,
                          right: 12,
                          backgroundColor: 'rgba(255,255,255,0.92)',
                          backdropFilter: 'blur(6px)',
                          borderRadius: 9999,
                          padding: '3px 10px',
                          fontSize: '0.72rem',
                          fontWeight: 600,
                          color: '#0D141B',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 4,
                        }}
                      >
                        <span style={{ color: '#F59E0B' }}>★</span>
                        <span>{tour.rating || 4.9}</span>
                      </div>
                      <div
                        style={{
                          position: 'absolute',
                          top: 12,
                          left: 12,
                          backgroundColor: '#0D141B',
                          color: '#FFFFFF',
                          borderRadius: 9999,
                          padding: '3px 10px',
                          fontSize: '0.68rem',
                          fontWeight: 600,
                          letterSpacing: '0.04em',
                          textTransform: 'uppercase',
                        }}
                      >
                        Saved Wishlist
                      </div>
                    </div>

                    <div style={{ padding: '16px 18px 18px', display: 'flex', flexDirection: 'column', flex: 1 }}>
                      <h3 style={{ fontSize: '1.05rem', fontWeight: 600, color: '#0D141B', margin: '0 0 4px' }}>
                        {tour.name}
                      </h3>
                      <p style={{ fontSize: '0.78rem', color: '#6B7280', margin: '0 0 10px' }}>
                        {tour.location} · {tour.price}
                      </p>
                      <p style={{ fontSize: '0.8rem', color: '#4B5563', margin: '0 0 16px', lineHeight: 1.45, flex: 1 }}>
                        "{tour.voyageiq_review}"
                      </p>

                      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                        <button
                          onClick={() => navigate(`/planner?destination=${encodeURIComponent(tour.name)}`)}
                          style={{
                            flex: 1,
                            backgroundColor: '#0D141B',
                            color: '#FFFFFF',
                            border: 'none',
                            borderRadius: 10,
                            padding: '8px 14px',
                            fontSize: '0.78rem',
                            fontWeight: 600,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 6,
                          }}
                        >
                          Plan Itinerary →
                        </button>
                        <button
                          onClick={() => toggleSaveTour(tour)}
                          aria-label="Remove from wishlist"
                          title="Remove from wishlist"
                          style={{
                            backgroundColor: 'rgba(13,20,27,0.06)',
                            color: '#6B7280',
                            border: 'none',
                            borderRadius: 10,
                            padding: '8px 12px',
                            fontSize: '0.76rem',
                            fontWeight: 500,
                            cursor: 'pointer',
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.backgroundColor = 'rgba(239,68,68,0.1)';
                            e.currentTarget.style.color = '#DC2626';
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.backgroundColor = 'rgba(13,20,27,0.06)';
                            e.currentTarget.style.color = '#6B7280';
                          }}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : filteredTrips.length === 0 ? (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '60px 20px',
                textAlign: 'center',
                gap: 14,
              }}
            >
              <p style={{ fontSize: '1.05rem', fontWeight: 600, color: '#0D141B', margin: 0 }}>
                No trips found in this category.
              </p>
              <p style={{ fontSize: '0.82rem', color: '#666', maxWidth: 360, margin: 0, lineHeight: 1.5 }}>
                Start crafting your next bespoke itinerary with the VoyageIQ AI Travel Architect.
              </p>
              <button
                onClick={() => navigate('/planner')}
                style={{
                  backgroundColor: '#0D141B',
                  color: '#FFFFFF',
                  borderRadius: 9999,
                  padding: '9px 20px',
                  border: 'none',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  marginTop: 8,
                }}
              >
                Plan a Journey Now →
              </button>
            </div>
          ) : (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(350px, 1fr))',
                gap: 22,
                paddingBottom: 20,
              }}
            >
              {filteredTrips.map((trip) => {
                const isPast = trip.status === 'completed' || trip.status === 'cancelled';
                const hasReview = reviews.some((r) => r.trip_id === trip.id);
                const imageUrl = tripPhotos[trip.id] || (trip.cover_image && !trip.cover_image.includes('unsplash.com') ? trip.cover_image : null) || trip.image || resolveAestheticLocationImage(trip.destination);
                const statusStyle = getTripStatusStyle(trip.status);
                const dateLabel = formatTripDates(trip.start_date, trip.end_date);
                const tripCurr = trip.quote_details?.currency || trip.quotes?.[0]?.currency || 'USD';
                const budgetLabel = trip.budget ? formatCurrencyAmount(trip.budget, tripCurr) : null;

                return (
                  <div
                    key={trip.id}
                    onClick={() => navigate(`/trip/${trip.id}`)}
                    style={{
                      backgroundColor: 'rgba(255,255,255,0.7)',
                      borderRadius: 22,
                      border: '1px solid rgba(13,20,27,0.08)',
                      overflow: 'hidden',
                      cursor: 'pointer',
                      transition: 'transform 0.28s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.28s ease',
                      display: 'flex',
                      flexDirection: 'column',
                      boxShadow: '0 4px 16px rgba(13,20,27,0.04)',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.transform = 'translateY(-4px)';
                      e.currentTarget.style.boxShadow = '0 16px 36px rgba(13,20,27,0.1)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.transform = 'translateY(0)';
                      e.currentTarget.style.boxShadow = '0 4px 16px rgba(13,20,27,0.04)';
                    }}
                  >
                    {/* Visual Card Cover */}
                    <div style={{ height: 195, width: '100%', position: 'relative', overflow: 'hidden', backgroundColor: '#E5DCD3' }}>
                      <img
                        src={imageUrl}
                        alt={trip.destination}
                        style={{
                          width: '100%',
                          height: '100%',
                          objectFit: 'cover',
                          display: 'block',
                          transition: 'transform 0.4s ease',
                        }}
                        draggable={false}
                        onMouseEnter={(e) => (e.currentTarget.style.transform = 'scale(1.05)')}
                        onMouseLeave={(e) => (e.currentTarget.style.transform = 'scale(1)')}
                      />

                      {/* Status Pill Badge */}
                      <div
                        style={{
                          position: 'absolute',
                          top: 12,
                          right: 12,
                          backgroundColor: statusStyle.bg,
                          color: statusStyle.color,
                          borderRadius: 9999,
                          padding: '4px 12px',
                          fontSize: '0.68rem',
                          fontWeight: 600,
                          backdropFilter: 'blur(6px)',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 5,
                          boxShadow: '0 4px 10px rgba(0,0,0,0.18)',
                        }}
                      >
                        <span
                          style={{
                            width: 5,
                            height: 5,
                            borderRadius: '50%',
                            backgroundColor: statusStyle.dot,
                            display: 'inline-block',
                          }}
                        />
                        {statusStyle.label}
                      </div>

                      {/* Budget Badge if present */}
                      {budgetLabel && (
                        <div
                          style={{
                            position: 'absolute',
                            bottom: 12,
                            left: 12,
                            backgroundColor: 'rgba(13,20,27,0.78)',
                            color: '#FFFFFF',
                            borderRadius: 9999,
                            padding: '3px 10px',
                            fontSize: '0.68rem',
                            fontWeight: 600,
                            backdropFilter: 'blur(6px)',
                          }}
                        >
                          {budgetLabel}
                        </div>
                      )}
                    </div>

                    {/* Card Content */}
                    <div style={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', flex: 1, justifyContent: 'space-between' }}>
                      <div>
                        <h3
                          style={{
                            margin: '0 0 6px',
                            fontSize: '1.2rem',
                            fontWeight: 600,
                            color: '#0D141B',
                            letterSpacing: '-0.015em',
                          }}
                        >
                          {trip.destination}
                        </h3>
                        <p style={{ margin: 0, fontSize: '0.78rem', color: '#6B7280', fontWeight: 500 }}>
                          {dateLabel}
                        </p>
                      </div>

                      {/* Bottom Actions Row */}
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          marginTop: 18,
                          paddingTop: 12,
                          borderTop: '1px solid rgba(13,20,27,0.06)',
                        }}
                      >
                        {isPast && !hasReview ? (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              navigate(`/trip/${trip.id}/review`);
                            }}
                            style={{
                              backgroundColor: 'rgba(13,20,27,0.07)',
                              color: '#0D141B',
                              border: 'none',
                              borderRadius: 9999,
                              padding: '5px 12px',
                              fontSize: '0.72rem',
                              fontWeight: 600,
                              cursor: 'pointer',
                              fontFamily: 'inherit',
                              transition: 'all 0.18s ease',
                            }}
                            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'rgba(13,20,27,0.14)')}
                            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'rgba(13,20,27,0.07)')}
                          >
                            Write Review ★
                          </button>
                        ) : isPast && hasReview ? (
                          <span style={{ fontSize: '0.72rem', color: '#10B981', fontWeight: 600 }}>
                            ✓ Verified Review
                          </span>
                        ) : (
                          <span style={{ fontSize: '0.72rem', color: '#6B7280', fontWeight: 500 }}>
                            Itinerary Ready
                          </span>
                        )}

                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }} onClick={(e) => e.stopPropagation()}>
                          {confirmDeleteId === trip.id ? (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <button
                                type="button"
                                disabled={deletingId === trip.id}
                                onClick={() => handleDeleteTrip(trip.id)}
                                style={{
                                  backgroundColor: '#DC2626',
                                  color: '#FFFFFF',
                                  border: 'none',
                                  borderRadius: 9999,
                                  padding: '4px 10px',
                                  fontSize: '0.7rem',
                                  fontWeight: 600,
                                  cursor: deletingId === trip.id ? 'not-allowed' : 'pointer',
                                  fontFamily: 'inherit',
                                }}
                              >
                                {deletingId === trip.id ? 'Deleting...' : 'Confirm'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                style={{
                                  backgroundColor: 'rgba(13,20,27,0.08)',
                                  color: '#4B5563',
                                  border: 'none',
                                  borderRadius: 9999,
                                  padding: '4px 9px',
                                  fontSize: '0.7rem',
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                  fontFamily: 'inherit',
                                }}
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(trip.id)}
                              title="Delete trip"
                              style={{
                                backgroundColor: 'rgba(220,38,38,0.08)',
                                color: '#DC2626',
                                border: 'none',
                                borderRadius: 9999,
                                padding: '4px 9px',
                                fontSize: '0.7rem',
                                fontWeight: 600,
                                cursor: 'pointer',
                                fontFamily: 'inherit',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                              }}
                            >
                              <Trash2 size={11} /> Delete
                            </button>
                          )}

                          <span
                            onClick={() => navigate(`/trip/${trip.id}`)}
                            style={{
                              fontSize: '0.75rem',
                              color: '#0D141B',
                              fontWeight: 600,
                              textDecoration: 'underline',
                              cursor: 'pointer',
                            }}
                          >
                            View Itinerary →
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* ── DEDICATED BOTTOM BAR: COLLAPSED ROUTE PILL & STATUS COUNTER ── */}
        <div
          style={{
            padding: '10px 44px 24px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexShrink: 0,
            zIndex: 20,
          }}
        >
          <BottomLeftRoutes active="trips" collapsed={true} />

          <span
            style={{
              fontSize: '0.72rem',
              color: 'rgba(13, 20, 27, 0.45)',
              fontWeight: 500,
              letterSpacing: '0.02em',
            }}
          >
            VoyageIQ · {filteredTrips.length} {filteredTrips.length === 1 ? 'Trip' : 'Trips'}
          </span>
        </div>
      </div>
    </div>
  );
}

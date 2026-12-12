import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { PageShell, Logo, Hamburger, PrimaryButton, OutlineButton, Spinner, ErrorBanner } from '../components/NavElements';
import { tripsApi, itinerariesApi, reviewsApi, quotesApi } from '../services/organizerService';
import { getDestinationDocument, resolveAestheticLocationImage, fetchPlacePhoto } from '../services/plannerService';
import TripMapView from '../components/TripMapView';
import TripBudgetBreakdown from '../components/TripBudgetBreakdown';
import { formatCurrencyAmount } from '../utils/locationCurrency';
import { Sparkles, CheckCircle2, Clock, ShieldCheck, Star, ChevronRight, Award, Trash2, Edit3, Plus, Map as MapIcon } from 'lucide-react';

function EditableDayCard({ day, onSaveDay }) {
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleVal, setTitleVal] = useState(day.title || '');
  const [activities, setActivities] = useState(() =>
    (day.description || '').split(/\\n|\r?\n/).map(s => s.trim()).filter(Boolean)
  );
  const [editingIdx, setEditingIdx] = useState(null);
  const [editText, setEditText] = useState('');
  const [addingAct, setAddingAct] = useState(false);
  const [newActText, setNewActText] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  async function persistChanges(nextTitle, nextActs) {
    setSaving(true);
    try {
      await onSaveDay(day.id, {
        day_number: day.day_number,
        title: nextTitle,
        description: nextActs.join('\n'),
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 1800);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div style={{
      border: '1px solid rgba(13,20,27,0.1)', borderRadius: 16,
      overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.8)',
      marginBottom: 16,
      boxShadow: '0 4px 14px rgba(0,0,0,0.03)',
    }}>
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
        padding: '14px 20px', borderBottom: '1px solid rgba(13,20,27,0.07)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1 }}>
          <span style={{
            width: 30, height: 30, borderRadius: '50%',
            backgroundColor: '#0D141B', color: '#F2EBE4',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: '0.78rem', fontWeight: 700, flexShrink: 0,
          }}>{day.day_number}</span>
          {editingTitle ? (
            <input
              type="text"
              value={titleVal}
              autoFocus
              onChange={(e) => setTitleVal(e.target.value)}
              onBlur={() => {
                setEditingTitle(false);
                if (titleVal.trim() && titleVal !== day.title) {
                  persistChanges(titleVal.trim(), activities);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  setEditingTitle(false);
                  if (titleVal.trim() && titleVal !== day.title) {
                    persistChanges(titleVal.trim(), activities);
                  }
                }
              }}
              style={{
                flex: 1, fontSize: '0.98rem', fontWeight: 600, color: '#0D141B',
                border: '1px solid rgba(13,20,27,0.2)', borderRadius: 8, padding: '4px 10px',
                fontFamily: 'inherit', outline: 'none',
              }}
            />
          ) : (
            <span
              onClick={() => setEditingTitle(true)}
              title="Click to rename this day"
              style={{ fontSize: '1rem', fontWeight: 600, color: '#0D141B', letterSpacing: '-0.01em', cursor: 'pointer' }}
            >
              {titleVal || `Day ${day.day_number}`}
            </span>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {saving && <span style={{ fontSize: '0.7rem', color: '#6B7280' }}>Saving...</span>}
          {savedNotice && <span style={{ fontSize: '0.7rem', color: '#15803D', fontWeight: 600 }}>Saved ✓</span>}
          <button
            type="button"
            onClick={() => setEditingTitle(true)}
            style={{
              background: 'rgba(13,20,27,0.05)', border: 'none', borderRadius: 9999,
              padding: '4px 10px', fontSize: '0.7rem', fontWeight: 600, color: '#4B5563', cursor: 'pointer',
              display: 'inline-flex', alignItems: 'center', gap: 4,
            }}
          >
            <Edit3 size={11} /> Edit
          </button>
        </div>
      </div>

      <div style={{ padding: '12px 20px 16px' }}>
        {activities.map((act, i) => (
          <div key={i} style={{
            display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10, padding: '9px 0',
            borderTop: i > 0 ? '1px solid rgba(13,20,27,0.05)' : 'none',
          }}>
            <div style={{ display: 'flex', gap: 10, flex: 1 }}>
              <span style={{
                width: 6, height: 6, borderRadius: '50%',
                backgroundColor: '#C4A15B', flexShrink: 0, marginTop: 8,
              }} />
              {editingIdx === i ? (
                <div style={{ flex: 1, display: 'flex', gap: 6 }}>
                  <input
                    type="text"
                    value={editText}
                    autoFocus
                    onChange={(e) => setEditText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && editText.trim()) {
                        const updated = activities.map((a, idx) => idx === i ? editText.trim() : a);
                        setActivities(updated);
                        setEditingIdx(null);
                        persistChanges(titleVal, updated);
                      } else if (e.key === 'Escape') {
                        setEditingIdx(null);
                      }
                    }}
                    style={{
                      flex: 1, fontSize: '0.88rem', padding: '5px 10px', borderRadius: 8,
                      border: '1px solid rgba(13,20,27,0.2)', fontFamily: 'inherit', outline: 'none',
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (editText.trim()) {
                        const updated = activities.map((a, idx) => idx === i ? editText.trim() : a);
                        setActivities(updated);
                        setEditingIdx(null);
                        persistChanges(titleVal, updated);
                      }
                    }}
                    style={{
                      backgroundColor: '#0D141B', color: '#FFFFFF', border: 'none', borderRadius: 8,
                      padding: '5px 10px', fontSize: '0.74rem', fontWeight: 600, cursor: 'pointer',
                    }}
                  >
                    Save
                  </button>
                </div>
              ) : (
                <span
                  onClick={() => { setEditingIdx(i); setEditText(act); }}
                  title="Click to edit activity"
                  style={{ fontSize: '0.9rem', color: '#3d4450', lineHeight: 1.5, cursor: 'pointer', flex: 1 }}
                >
                  {act}
                </span>
              )}
            </div>

            {editingIdx !== i && (
              <button
                type="button"
                onClick={() => {
                  const updated = activities.filter((_, idx) => idx !== i);
                  setActivities(updated);
                  persistChanges(titleVal, updated);
                }}
                title="Remove stop"
                style={{
                  background: 'none', border: 'none', color: '#9CA3AF', cursor: 'pointer',
                  fontSize: '0.85rem', padding: '2px 6px',
                }}
              >
                ×
              </button>
            )}
          </div>
        ))}

        {addingAct ? (
          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <input
              type="text"
              placeholder="e.g. 05:00 PM - Tea break at local café..."
              value={newActText}
              autoFocus
              onChange={(e) => setNewActText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && newActText.trim()) {
                  const updated = [...activities, newActText.trim()];
                  setActivities(updated);
                  setNewActText('');
                  setAddingAct(false);
                  persistChanges(titleVal, updated);
                }
              }}
              style={{
                flex: 1, fontSize: '0.84rem', padding: '7px 12px', borderRadius: 10,
                border: '1px solid rgba(13,20,27,0.18)', fontFamily: 'inherit', outline: 'none',
              }}
            />
            <button
              type="button"
              onClick={() => {
                if (newActText.trim()) {
                  const updated = [...activities, newActText.trim()];
                  setActivities(updated);
                  setNewActText('');
                  setAddingAct(false);
                  persistChanges(titleVal, updated);
                }
              }}
              style={{
                backgroundColor: '#0D141B', color: '#FFFFFF', border: 'none', borderRadius: 10,
                padding: '7px 14px', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer',
              }}
            >
              Add
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setAddingAct(true)}
            style={{
              marginTop: 8, background: 'rgba(13,20,27,0.05)', border: 'none', borderRadius: 9999,
              padding: '5px 12px', fontSize: '0.74rem', fontWeight: 600, color: '#0D141B', cursor: 'pointer',
              display: 'inline-flex', alignItems: 'center', gap: 4,
            }}
          >
            <Plus size={12} /> Add stop
          </button>
        )}
      </div>
    </div>
  );
}

export default function TravelerTripDetailPage({ onMenuOpen }) {
  const { id } = useParams();
  const navigate = useNavigate();

  const [trip, setTrip] = useState(null);
  const [itinerary, setItinerary] = useState([]);
  const [quotes, setQuotes] = useState([]);
  const [userReview, setUserReview] = useState(null);
  const [approving, setApproving] = useState(false);
  const [togglingPublic, setTogglingPublic] = useState(false);
  const [selectedTier, setSelectedTier] = useState('vip'); // 'classic' | 'vip'
  const [confirmDeleteReview, setConfirmDeleteReview] = useState(false);
  const [deletingReview, setDeletingReview] = useState(false);
  const [confirmDeleteTrip, setConfirmDeleteTrip] = useState(false);
  const [deletingTrip, setDeletingTrip] = useState(false);
  const [rightTab, setRightTab] = useState('itinerary'); // 'itinerary' | 'stays' | 'map' | 'quote' | 'info'
  const [mapData, setMapData] = useState(null);
  const [destDoc, setDestDoc] = useState(null);
  const [liveCoverPhoto, setLiveCoverPhoto] = useState(null);
  const [requestingPolish, setRequestingPolish] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    async function loadData() {
      try {
        const [tripData, itineraryData, reviewsData, quotesData] = await Promise.all([
          tripsApi.get(id),
          itinerariesApi.list(id).catch(() => []),
          reviewsApi.list().catch(() => []),
          quotesApi.list().catch(() => []),
        ]);

        setTrip(tripData);
        setItinerary((itineraryData || []).sort((a, b) => a.day_number - b.day_number));
        const myRevs = await reviewsApi.mine(null, id).catch(() => reviewsApi.list().catch(() => []));
        const matchedReview = (myRevs || []).find(r =>
          String(r.trip_id) === String(id) ||
          (r.destination && tripData.destination && r.destination.toLowerCase() === tripData.destination.toLowerCase())
        );
        setUserReview(matchedReview || null);
        const tripQuotes = (quotesData || []).filter(q => String(q.trip_id) === String(id));
        setQuotes(tripQuotes);

        // Fetch live Google Places cover photo, map coordinates, stays, weather & nearby spots
        if (tripData?.destination) {
          fetchPlacePhoto(tripData.destination).then((url) => {
            if (url) setLiveCoverPhoto(url);
          });
          getDestinationDocument(tripData.destination)
            .then((doc) => {
              if (!doc) return;
              setDestDoc(doc);
              if (doc.metadata?.cover_image) {
                setLiveCoverPhoto(doc.metadata.cover_image);
              }
              setMapData({
                center: doc.metadata?.coordinates || null,
                destination: tripData.destination,
                attractions: (doc.attractions || []).slice(0, 8).map((a) => ({ ...a, category: 'attraction' })),
                food_spots: (doc.restaurants || []).slice(0, 12).map((r) => ({ ...r, category: 'food' })),
                hotels: (doc.hotels || []).slice(0, 4).map((h) => ({ ...h, category: 'stay' })),
              });
            })
            .catch(() => {});
        }
      } catch (err) {
        setError(err.message || 'Failed to load trip details.');
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, [id]);

  async function handleSaveDay(dayId, payload) {
    const updated = await itinerariesApi.update(trip.id, dayId, payload);
    setItinerary((prev) => prev.map((d) => (d.id === dayId ? updated : d)));
  }

  async function handleRequestSpecialistPolish() {
    if (!trip || requestingPolish) return;
    setRequestingPolish(true);
    try {
      const updated = await tripsApi.update(trip.id, { status: 'in_review' });
      setTrip((prev) => ({ ...prev, status: updated.status }));
    } catch (err) {
      alert(err.message || 'Could not send trip for specialist review.');
    } finally {
      setRequestingPolish(false);
    }
  }

  async function handleDeleteTrip() {
    if (!trip || deletingTrip) return;
    setDeletingTrip(true);
    try {
      await tripsApi.del(trip.id);
      navigate('/trips');
    } catch (err) {
      setError(err.message || 'Could not delete this trip.');
      setDeletingTrip(false);
    }
  }

  async function handleDeleteReview() {
    if (!userReview || deletingReview) return;
    setDeletingReview(true);
    try {
      await reviewsApi.del(userReview.id);
      setUserReview(null);
      setConfirmDeleteReview(false);
    } catch (err) {
      alert(err.message || 'Could not delete your review.');
    } finally {
      setDeletingReview(false);
    }
  }

  async function handleToggleVisibility() {
    if (!trip || togglingPublic) return;
    setTogglingPublic(true);
    try {
      const updated = await tripsApi.update(trip.id, { is_public: !trip.is_public });
      setTrip(prev => ({ ...prev, is_public: updated.is_public }));
    } catch (err) {
      alert(err.message || 'Could not update trip sharing preference.');
    } finally {
      setTogglingPublic(false);
    }
  }

  async function handleApproveProposal() {
    setApproving(true);
    try {
      await tripsApi.approve(trip.id);
      setTrip(prev => ({ ...prev, status: 'confirmed' }));
    } catch (err) {
      alert(err.message || 'Failed to approve proposal.');
    } finally {
      setApproving(false);
    }
  }

  if (loading) {
    return (
      <PageShell style={{ backgroundColor: '#F2EBE4', display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
        <Spinner size={32} />
      </PageShell>
    );
  }

  if (error || !trip) {
    return (
      <div style={{ padding: 40, fontFamily: 'sans-serif', backgroundColor: '#F2EBE4', height: '100vh' }}>
        <ErrorBanner error={error || 'Trip not found'} />
        <br />
        <OutlineButton onClick={() => navigate('/trips')}>Back to trips</OutlineButton>
      </div>
    );
  }

  const isCompleted = trip.status === 'completed';
  const isInReview = trip.status === 'in_review';
  const isProposalSent = trip.status === 'proposal_sent';
  const isConfirmed = trip.status === 'confirmed';

  const imageUrl = (trip.cover_image && !trip.cover_image.includes('unsplash.com') ? trip.cover_image : null) || liveCoverPhoto || resolveAestheticLocationImage(trip.destination);

  const basePrice = trip.budget || 2400;
  const tripCurrency = trip?.quote_details?.currency || 'USD';
  const classicPrice = Math.round(basePrice * 0.95);
  const vipPrice = Math.round(basePrice * 1.35);

  return (
    <PageShell style={{ backgroundColor: '#F2EBE4', display: 'flex', flexDirection: 'column' }}>
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '36px 44px 0', flexShrink: 0,
      }}>
        <Logo />
        <Hamburger onOpen={onMenuOpen} light={false} />
      </div>

      <div className="no-scrollbar" style={{ flex: 1, display: 'flex', padding: '36px 44px', gap: 44, overflowY: 'auto' }}>
        {/* Left Column: Image & Info */}
        <div style={{ width: '42%', flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 20 }}>

          <button
            onClick={() => navigate('/trips')}
            style={{
              background: 'none', border: 'none', color: '#6b7280',
              fontSize: '0.8rem', cursor: 'pointer', fontFamily: 'inherit',
              padding: 0, textAlign: 'left', width: 'fit-content'
            }}
          >
            ← Back to trips
          </button>

          <div>
            <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{
                backgroundColor: isConfirmed ? 'rgba(52,211,153,0.15)' : isInReview ? 'rgba(192,132,252,0.15)' : 'rgba(13,20,27,0.06)',
                color: isConfirmed ? '#059669' : isInReview ? '#9333ea' : '#0D141B',
                border: isConfirmed ? '1px solid rgba(52,211,153,0.3)' : isInReview ? '1px solid rgba(192,132,252,0.3)' : '1px solid rgba(13,20,27,0.1)',
                padding: '4px 12px', borderRadius: 9999, fontSize: '0.74rem',
                fontWeight: 600, textTransform: 'capitalize', display: 'inline-flex', alignItems: 'center', gap: 6,
              }}>
                {isInReview && <span style={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: '#9333ea', animation: 'blink 1.4s infinite' }} />}
                {trip.status.replace('_', ' ')}
              </span>

              <button
                type="button"
                onClick={handleToggleVisibility}
                disabled={togglingPublic}
                style={{
                  backgroundColor: trip.is_public !== false ? 'rgba(16, 185, 129, 0.12)' : 'rgba(13,20,27,0.06)',
                  color: trip.is_public !== false ? '#047857' : '#6B7280',
                  border: trip.is_public !== false ? '1px solid rgba(16, 185, 129, 0.3)' : '1px solid rgba(13,20,27,0.12)',
                  padding: '4px 12px', borderRadius: 9999, fontSize: '0.72rem',
                  fontWeight: 600, cursor: togglingPublic ? 'not-allowed' : 'pointer',
                  fontFamily: 'inherit',
                }}
                title="Control whether other travelers can view this itinerary on the Destinations page"
              >
                {trip.is_public !== false ? 'Shared with travelers ✓' : 'Private trip'}
              </button>

              {!isInReview && !isProposalSent && !isConfirmed && !isCompleted && (
                <button
                  type="button"
                  disabled={requestingPolish}
                  onClick={handleRequestSpecialistPolish}
                  style={{
                    backgroundColor: 'rgba(196,161,91,0.18)',
                    color: '#78350F',
                    border: '1px solid rgba(196,161,91,0.4)',
                    padding: '4px 12px', borderRadius: 9999, fontSize: '0.72rem',
                    fontWeight: 600, cursor: requestingPolish ? 'not-allowed' : 'pointer',
                    fontFamily: 'inherit',
                  }}
                >
                  {requestingPolish ? 'Sending...' : 'Ask Specialist to Polish'}
                </button>
              )}

              <button
                type="button"
                onClick={() => navigate(`/planner?trip_id=${trip.id}`)}
                style={{
                  backgroundColor: '#0D141B',
                  color: '#F2EBE4',
                  border: 'none',
                  padding: '5px 12px', borderRadius: 9999, fontSize: '0.72rem',
                  fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
                  display: 'inline-flex', alignItems: 'center', gap: 4,
                }}
              >
                <Edit3 size={11} /> Edit in Planner
              </button>

              {confirmDeleteTrip ? (
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <button
                    type="button"
                    disabled={deletingTrip}
                    onClick={handleDeleteTrip}
                    style={{
                      backgroundColor: '#DC2626',
                      color: '#FFFFFF',
                      border: 'none',
                      padding: '5px 12px', borderRadius: 9999, fontSize: '0.72rem',
                      fontWeight: 600, cursor: deletingTrip ? 'not-allowed' : 'pointer',
                      fontFamily: 'inherit',
                    }}
                  >
                    {deletingTrip ? 'Deleting...' : 'Confirm Delete'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteTrip(false)}
                    style={{
                      backgroundColor: 'rgba(13,20,27,0.08)',
                      color: '#4B5563',
                      border: 'none',
                      padding: '5px 10px', borderRadius: 9999, fontSize: '0.72rem',
                      fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
                    }}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteTrip(true)}
                  style={{
                    backgroundColor: 'rgba(220,38,38,0.08)',
                    color: '#DC2626',
                    border: '1px solid rgba(220,38,38,0.2)',
                    padding: '5px 12px', borderRadius: 9999, fontSize: '0.72rem',
                    fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
                    display: 'inline-flex', alignItems: 'center', gap: 4,
                  }}
                >
                  <Trash2 size={11} /> Delete Trip
                </button>
              )}
            </div>
            <h1 style={{ fontSize: '2.4rem', fontWeight: 600, color: '#0D141B', margin: '0 0 8px', lineHeight: 1.15, letterSpacing: '-0.03em' }}>
              {trip.destination}
            </h1>
            <p style={{ fontSize: '0.95rem', color: '#6b7280', margin: 0 }}>
              {trip.start_date || 'TBD'} to {trip.end_date || 'TBD'} · Target Budget: {formatCurrencyAmount(trip.budget || 0, tripCurrency)} {tripCurrency}
            </p>
          </div>

          <div style={{ borderRadius: 20, overflow: 'hidden', height: 260, width: '100%', boxShadow: '0 10px 30px rgba(0,0,0,0.1)' }}>
            <img src={imageUrl} alt={trip.destination} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          </div>

          {/* Compact specialist status note removed from bulky card — handled by top status pill */}

          {/* ── PROPOSAL SENT: TIERED QUOTES & APPROVAL ── */}
          {isProposalSent && (
            <div style={{
              backgroundColor: '#0D141B', color: '#F2EBE4',
              padding: '26px', borderRadius: 20,
              border: '1px solid rgba(196, 161, 91, 0.45)',
              boxShadow: '0 12px 40px rgba(0,0,0,0.3)',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Award size={16} color="#C4A15B" />
                  <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#C4A15B', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                    Specialist Proposal Ready
                  </span>
                </div>
                <span style={{
                  fontSize: '0.65rem', fontWeight: 600, color: '#38bdf8',
                  backgroundColor: 'rgba(56, 189, 248, 0.15)',
                  padding: '2px 8px', borderRadius: 4,
                }}>
                  Awaiting Traveler Approval
                </span>
              </div>

              <h3 style={{ fontSize: '1.15rem', fontWeight: 600, margin: '0 0 14px', color: '#F2EBE4' }}>
                Select Your Curation Tier
              </h3>

              {/* Tier Cards Toggle */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 18 }}>
                <div
                  onClick={() => setSelectedTier('classic')}
                  style={{
                    padding: '12px 14px', borderRadius: 12, cursor: 'pointer',
                    backgroundColor: selectedTier === 'classic' ? 'rgba(196, 161, 91, 0.15)' : 'rgba(255, 255, 255, 0.04)',
                    border: selectedTier === 'classic' ? '1.5px solid #C4A15B' : '1px solid rgba(255, 255, 255, 0.08)',
                    transition: 'all 0.18s ease',
                  }}
                >
                  <p style={{ fontSize: '0.72rem', color: 'rgba(242, 235, 228, 0.6)', textTransform: 'uppercase', margin: '0 0 4px', fontWeight: 600 }}>
                    Curated Classic
                  </p>
                  <p style={{ fontSize: '1.25rem', fontWeight: 700, color: '#F2EBE4', margin: 0 }}>
                    {formatCurrencyAmount(classicPrice, tripCurrency)}
                  </p>
                  <p style={{ fontSize: '0.68rem', color: 'rgba(242, 235, 228, 0.5)', margin: '4px 0 0' }}>
                    4-star boutique + verified tours
                  </p>
                </div>

                <div
                  onClick={() => setSelectedTier('vip')}
                  style={{
                    padding: '12px 14px', borderRadius: 12, cursor: 'pointer',
                    backgroundColor: selectedTier === 'vip' ? 'rgba(196, 161, 91, 0.18)' : 'rgba(255, 255, 255, 0.04)',
                    border: selectedTier === 'vip' ? '1.5px solid #C4A15B' : '1px solid rgba(255, 255, 255, 0.08)',
                    transition: 'all 0.18s ease',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                    <p style={{ fontSize: '0.72rem', color: '#C4A15B', textTransform: 'uppercase', margin: 0, fontWeight: 700 }}>
                      VIP Bespoke
                    </p>
                  </div>
                  <p style={{ fontSize: '1.25rem', fontWeight: 700, color: '#F2EBE4', margin: 0 }}>
                    {formatCurrencyAmount(vipPrice, tripCurrency)}
                  </p>
                  <p style={{ fontSize: '0.68rem', color: 'rgba(242, 235, 228, 0.5)', margin: '4px 0 0' }}>
                    5-star suites + private chauffeur
                  </p>
                </div>
              </div>

              {/* What's included preview */}
              <div style={{
                fontSize: '0.74rem', color: 'rgba(242, 235, 228, 0.75)',
                marginBottom: 18, lineHeight: 1.5,
              }}>
                <p style={{ margin: '0 0 4px' }}>
                  ✓ {selectedTier === 'vip' ? 'All 5-star luxury hotels with daily champagne breakfast' : 'Handpicked 4-star boutique hotels'}
                </p>
                <p style={{ margin: '0 0 4px' }}>
                  ✓ {selectedTier === 'vip' ? 'Private Mercedes-Benz chauffeur & airport transfers' : 'Pre-arranged premium ground transfers'}
                </p>
                <p style={{ margin: 0 }}>
                  ✓ 24/7 dedicated personal concierge support via WhatsApp
                </p>
              </div>

              <button
                onClick={handleApproveProposal}
                disabled={approving}
                style={{
                  width: '100%', padding: '12px 20px', borderRadius: 12,
                  backgroundColor: '#C4A15B', color: '#0D141B',
                  border: 'none', cursor: approving ? 'not-allowed' : 'pointer',
                  fontWeight: 700, fontSize: '0.86rem',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                  boxShadow: '0 4px 16px rgba(196,161,91,0.3)',
                  transition: 'all 0.18s ease',
                }}
              >
                {approving ? (
                  <Spinner size={16} color="#0D141B" />
                ) : (
                  <>
                    <CheckCircle2 size={16} />
                    <span>Approve & Confirm Journey</span>
                  </>
                )}
              </button>
            </div>
          )}

          {/* ── CONFIRMED STATUS CARD ── */}
          {isConfirmed && (
            <div style={{
              backgroundColor: 'rgba(240, 253, 244, 0.85)',
              border: '1px solid rgba(187, 247, 208, 0.8)',
              padding: '20px 24px', borderRadius: 18,
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <CheckCircle2 size={18} color="#15803D" />
                <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 700, color: '#15803D' }}>
                  Journey Confirmed & Guaranteed
                </h3>
              </div>
              <p style={{ margin: 0, fontSize: '0.82rem', color: '#166534', lineHeight: 1.5 }}>
                Your destination specialist has finalized reservations. You will receive final vouchers and direct concierge access prior to departure.
              </p>
            </div>
          )}

          {/* Interactive Review Box */}
          {!userReview ? (
            <div style={{
              backgroundColor: 'rgba(255,255,255,0.75)', backdropFilter: 'blur(10px)',
              padding: 24, borderRadius: 18, border: '1px solid rgba(13,20,27,0.08)',
              boxShadow: '0 8px 24px rgba(0,0,0,0.04)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 600, color: '#0D141B' }}>
                  {isCompleted ? 'How was your trip?' : 'Been here already?'}
                </h3>
              </div>
              <p style={{ margin: '0 0 18px', fontSize: '0.84rem', color: '#4B5563', lineHeight: 1.5 }}>
                {isCompleted
                  ? 'Leave a quick review to help other travelers planning this trip.'
                  : 'Mark this trip complete and share how it went — rate the vibe, pace, and leave tips.'}
              </p>
              <button
                type="button"
                onClick={() => navigate(`/trips/${trip.id}/review`)}
                style={{
                  width: '100%', padding: '12px 18px', borderRadius: 12,
                  backgroundColor: '#0D141B', color: '#F2EBE4',
                  border: 'none', cursor: 'pointer', fontWeight: 600, fontSize: '0.86rem',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                  transition: 'all 0.2s ease',
                  boxShadow: '0 4px 12px rgba(13,20,27,0.15)'
                }}
              >
                {isCompleted ? 'Write a review →' : 'Mark complete & write a review →'}
              </button>
            </div>
          ) : (
            <div style={{
              backgroundColor: 'rgba(240,253,244,0.85)', backdropFilter: 'blur(10px)',
              padding: 20, borderRadius: 18, border: '1px solid rgba(187,247,208,0.8)',
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#15803D', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  ✓ Review Saved
                </span>
                <span style={{ fontSize: '0.9rem', color: '#F59E0B', fontWeight: 700 }}>
                  {'★'.repeat(userReview.rating || 5)}
                </span>
              </div>
              {userReview.review_text && (
                <p style={{ margin: '0 0 14px', fontSize: '0.83rem', color: '#166534', fontStyle: 'italic', lineHeight: 1.4, whiteSpace: 'pre-line' }}>
                  "{userReview.review_text}"
                </p>
              )}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => navigate(`/trips/${trip.id}/review`)}
                  style={{
                    background: 'none', border: 'none', padding: 0,
                    color: '#15803D', fontSize: '0.78rem', fontWeight: 600,
                    cursor: 'pointer', textDecoration: 'underline'
                  }}
                >
                  Edit your review
                </button>
                {confirmDeleteReview ? (
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <button
                      type="button"
                      disabled={deletingReview}
                      onClick={handleDeleteReview}
                      style={{
                        backgroundColor: '#DC2626', color: '#FFFFFF', border: 'none',
                        borderRadius: 9999, padding: '4px 10px', fontSize: '0.72rem',
                        fontWeight: 600, cursor: deletingReview ? 'not-allowed' : 'pointer',
                      }}
                    >
                      {deletingReview ? 'Deleting...' : 'Confirm delete'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteReview(false)}
                      style={{
                        backgroundColor: 'rgba(13,20,27,0.08)', color: '#374151', border: 'none',
                        borderRadius: 9999, padding: '4px 10px', fontSize: '0.72rem',
                        fontWeight: 500, cursor: 'pointer',
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteReview(true)}
                    style={{
                      background: 'none', border: 'none', padding: 0,
                      color: '#B91C1C', fontSize: '0.76rem', fontWeight: 600,
                      cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4,
                    }}
                  >
                    <Trash2 size={12} /> Delete
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Full Planner-Style Tabs (Itinerary | Where to Stay | Map | Quote Breakdown | Trip Info) */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18, flexWrap: 'wrap', gap: 12 }}>
            <div style={{ display: 'flex', gap: 0, borderBottom: '1px solid rgba(13,20,27,0.1)', width: '100%' }}>
              {[
                { key: 'itinerary', label: 'Itinerary' },
                { key: 'stays', label: 'Where to Stay' },
                { key: 'map', label: 'Map' },
                { key: 'quote', label: 'Quote Breakdown' },
                { key: 'info', label: 'Trip Info' },
              ].map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setRightTab(t.key)}
                  style={{
                    padding: '10px 16px',
                    background: 'none', border: 'none',
                    borderBottom: rightTab === t.key ? '2px solid #0D141B' : '2px solid transparent',
                    color: rightTab === t.key ? '#0D141B' : '#6B7280',
                    fontSize: '0.82rem', fontWeight: rightTab === t.key ? 700 : 500,
                    cursor: 'pointer', fontFamily: 'inherit',
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {rightTab === 'itinerary' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
              {itinerary.map(day => (
                <EditableDayCard key={day.id} day={day} onSaveDay={handleSaveDay} />
              ))}
              {itinerary.length === 0 && (
                <p style={{ color: '#6b7280' }}>Itinerary details are not available yet.</p>
              )}
            </div>
          )}

          {rightTab === 'stays' && (() => {
            const savedStay = trip?.selected_stay || null;
            const nights = Math.max(1, itinerary.length || 1);
            const fallbackPhotos = [
              'https://images.unsplash.com/photo-1566073771259-6a8506099945?q=80&w=600&auto=format&fit=crop',
              'https://images.unsplash.com/photo-1582719508461-905c673771fd?q=80&w=600&auto=format&fit=crop',
              'https://images.unsplash.com/photo-1571896349842-33c89424de2d?q=80&w=600&auto=format&fit=crop',
            ];
            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                {savedStay ? (
                  <div style={{
                    backgroundColor: '#FFFFFF', borderRadius: 18, padding: 18,
                    border: '2px solid #0D141B', boxShadow: '0 6px 20px rgba(13,20,27,0.08)',
                    display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap',
                  }}>
                    <img
                      src={savedStay.image || fallbackPhotos[0]}
                      alt={savedStay.name}
                      style={{ width: 140, height: 105, borderRadius: 12, objectFit: 'cover', flexShrink: 0 }}
                    />
                    <div style={{ flex: 1, minWidth: 220 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, gap: 8, flexWrap: 'wrap' }}>
                        <span style={{
                          fontSize: '0.68rem', fontWeight: 700, color: '#F2EBE4',
                          backgroundColor: '#0D141B', padding: '3px 10px', borderRadius: 9999,
                        }}>
                          Selected Stay ✓
                        </span>
                        {savedStay.rating && (
                          <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#D97706' }}>
                            ★ {savedStay.rating} {savedStay.reviews_count ? `(${savedStay.reviews_count})` : ''}
                          </span>
                        )}
                      </div>
                      <h3 style={{ margin: '2px 0 4px', fontSize: '1.08rem', fontWeight: 700, color: '#0D141B' }}>{savedStay.name}</h3>
                      <p style={{ margin: '0 0 8px', fontSize: '0.78rem', color: '#6B7280', lineHeight: 1.45 }}>
                        {savedStay.address || savedStay.description || trip.destination}
                      </p>
                      {savedStay.price_per_night != null && (
                        <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#0D141B' }}>
                          {formatCurrencyAmount(savedStay.price_per_night, tripCurrency)} / night · {nights} nights ({formatCurrencyAmount(Number(savedStay.price_per_night) * nights, tripCurrency)} est.)
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div style={{
                    backgroundColor: '#FFFFFF', borderRadius: 14, padding: '14px 16px',
                    border: '1px solid rgba(13,20,27,0.08)', fontSize: '0.8rem', color: '#6B7280',
                  }}>
                    No overnight stay is currently selected for this trip. Browse nearby options below or click <strong>Edit in Planner</strong> to add one.
                  </div>
                )}

                <div>
                  <h3 style={{ fontSize: '1rem', fontWeight: 700, color: '#0D141B', margin: '4px 0 4px' }}>
                    {savedStay ? `Other Nearby Stays in ${trip.destination}` : `Available Stays in ${trip.destination}`}
                  </h3>
                  <p style={{ fontSize: '0.76rem', color: '#6B7280', margin: 0 }}>
                    Click &ldquo;Edit in Planner&rdquo; anytime to switch stays or ask the AI planner to adjust your accommodation.
                  </p>
                </div>

                {(destDoc?.hotels || []).length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {(destDoc.hotels || []).slice(0, 6).map((h, idx) => {
                      const isThisSelected = Boolean(savedStay && savedStay.name && h.name && savedStay.name.toLowerCase() === h.name.toLowerCase());
                      return (
                        <div key={idx} style={{
                          backgroundColor: '#FFFFFF', borderRadius: 18, padding: 16,
                          border: isThisSelected ? '2px solid #0D141B' : '1px solid rgba(13,20,27,0.08)',
                          boxShadow: '0 4px 14px rgba(13,20,27,0.04)',
                          display: 'flex', gap: 16, alignItems: 'center',
                        }}>
                          <img
                            src={h.image || fallbackPhotos[idx % fallbackPhotos.length]}
                            alt={h.name}
                            style={{ width: 120, height: 90, borderRadius: 12, objectFit: 'cover', flexShrink: 0 }}
                          />
                          <div style={{ flex: 1 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                              <span style={{
                                fontSize: '0.64rem', fontWeight: 700,
                                color: isThisSelected ? '#F2EBE4' : '#854D0E',
                                backgroundColor: isThisSelected ? '#0D141B' : 'rgba(196,161,91,0.16)',
                                padding: '2px 8px', borderRadius: 6, textTransform: 'uppercase',
                              }}>
                                {isThisSelected ? 'Selected Stay ✓' : (h.distance_km != null ? `~${h.distance_km} km away` : 'Nearby Stay')}
                              </span>
                              {h.rating && (
                                <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#D97706' }}>★ {h.rating} ({h.user_rating_count || 0})</span>
                              )}
                            </div>
                            <h4 style={{ margin: '2px 0 4px', fontSize: '0.96rem', fontWeight: 700, color: '#0D141B' }}>{h.name}</h4>
                            <p style={{ margin: 0, fontSize: '0.76rem', color: '#6B7280', lineHeight: 1.45 }}>{h.address || h.description}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  !savedStay && <p style={{ color: '#6b7280', fontSize: '0.86rem' }}>Loading stays for {trip.destination}...</p>
                )}
              </div>
            );
          })()}

          {rightTab === 'map' && (
            <TripMapView mapData={mapData} destination={trip.destination} selectedHotel={trip?.selected_stay || null} />
          )}

          {rightTab === 'quote' && (() => {
            const qd = trip?.quote_details || null;
            const bc = qd?.base_costs || {};
            const savedStay = trip?.selected_stay || null;
            const totalB = qd?.total_client_price || qd?.total_price || trip.budget || 0;
            return (
              <TripBudgetBreakdown
                totalBudget={totalB}
                currency={qd?.currency || 'USD'}
                duration={Math.max(itinerary.length, 1)}
                groupSize={1}
                selectedHotel={savedStay}
                accomCost={bc.accommodation || 0}
                diningCost={bc.dining != null ? bc.dining : Math.round((trip.budget || 0) * 0.35)}
                transitCost={bc.transport != null ? bc.transport : Math.round((trip.budget || 0) * 0.35)}
                actsCost={bc.activities != null ? bc.activities : Math.round((trip.budget || 0) * 0.30)}
                onBrowseStays={() => setRightTab('stays')}
              />
            );
          })()}

          {rightTab === 'info' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {destDoc?.weather?.[0] && (
                <div style={{
                  backgroundColor: '#FFFFFF', borderRadius: 16, padding: '18px 20px',
                  border: '1px solid rgba(13,20,27,0.08)', boxShadow: '0 2px 10px rgba(13,20,27,0.03)',
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                    <div style={{
                      width: 44, height: 44, borderRadius: 12,
                      backgroundColor: 'rgba(3, 105, 161, 0.08)', color: '#0369a1',
                      border: '1px solid rgba(3, 105, 161, 0.18)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
                    }}>
                      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z" />
                      </svg>
                    </div>
                    <div>
                      <span style={{ fontSize: '0.66rem', fontWeight: 700, color: '#0369a1', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                        Live Weather in {trip.destination}
                      </span>
                      <h4 style={{ fontSize: '1.1rem', fontWeight: 700, color: '#0D141B', margin: '2px 0 4px' }}>
                        {destDoc.weather[0].temperature_c}°C · {destDoc.weather[0].condition}
                      </h4>
                      <p style={{ fontSize: '0.74rem', color: '#6B7280', margin: 0 }}>
                        Wind: {destDoc.weather[0].wind_kmph} km/h · Precipitation: {destDoc.weather[0].precipitation_prob}
                      </p>
                    </div>
                  </div>
                </div>
              )}
              {destDoc?.overview && (
                <div style={{ backgroundColor: '#FFFFFF', borderRadius: 16, padding: '18px 22px', border: '1px solid rgba(13,20,27,0.08)', boxShadow: '0 2px 10px rgba(13,20,27,0.03)' }}>
                  <h4 style={{ margin: '0 0 8px', fontSize: '0.9rem', fontWeight: 700, color: '#0D141B' }}>About {trip.destination}</h4>
                  <p style={{ margin: 0, fontSize: '0.82rem', color: '#4B5563', lineHeight: 1.6 }}>{destDoc.overview}</p>
                </div>
              )}
              {((destDoc?.attractions || []).length > 0 || (destDoc?.restaurants || []).length > 0) && (
                <div>
                  <p style={{ fontSize: '0.72rem', fontWeight: 700, color: '#0D141B', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 12 }}>
                    Top Local Highlights & Food Spots
                  </p>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {(destDoc.attractions || []).slice(0, 4).map((a, i) => (
                      <div key={`a-${i}`} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', backgroundColor: '#FFFFFF', borderRadius: 12, border: '1px solid rgba(13,20,27,0.08)' }}>
                        <span style={{ fontSize: '0.64rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#0369A1', backgroundColor: 'rgba(3,105,161,0.08)', padding: '3px 8px', borderRadius: 6, flexShrink: 0 }}>
                          Sight
                        </span>
                        <span style={{ fontSize: '0.82rem', color: '#374151', flex: 1 }}>
                          <strong>{a.name}</strong> {a.address ? `— ${a.address}` : ''}
                        </span>
                        {a.distance_km != null && <span style={{ fontSize: '0.72rem', color: '#6B7280', flexShrink: 0 }}>~{a.distance_km} km</span>}
                      </div>
                    ))}
                    {(destDoc.restaurants || []).slice(0, 4).map((r, i) => (
                      <div key={`r-${i}`} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', backgroundColor: '#FFFFFF', borderRadius: 12, border: '1px solid rgba(13,20,27,0.08)' }}>
                        <span style={{ fontSize: '0.64rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#92400E', backgroundColor: 'rgba(217,119,6,0.1)', padding: '3px 8px', borderRadius: 6, flexShrink: 0 }}>
                          Food
                        </span>
                        <span style={{ fontSize: '0.82rem', color: '#374151', flex: 1 }}>
                          <strong>{r.name}</strong> {r.address ? `— ${r.address}` : ''}
                        </span>
                        {r.distance_km != null && <span style={{ fontSize: '0.72rem', color: '#6B7280', flexShrink: 0 }}>~{r.distance_km} km</span>}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Booking Parameters Table matching PlannerPage */}
              <div style={{ marginTop: 6 }}>
                <p style={{ fontSize: '0.72rem', fontWeight: 700, color: '#0D141B', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 10 }}>
                  Booking Parameters
                </p>
                <div style={{ backgroundColor: 'rgba(255,255,255,0.6)', borderRadius: 14, padding: '6px 18px', border: '1px solid rgba(13,20,27,0.08)' }}>
                  {[
                    { label: 'Destination', val: trip.destination },
                    { label: 'Duration', val: `${Math.max(itinerary.length, 1)} ${itinerary.length === 1 ? 'day' : 'days'} (${Math.max(itinerary.length - 1, 0)} nights)` },
                    { label: 'Dates', val: `${trip.start_date || 'TBD'} to ${trip.end_date || 'TBD'}` },
                    { label: 'Target Budget', val: `${formatCurrencyAmount(trip.budget || 0, tripCurrency)} ${tripCurrency}` },
                    { label: 'Status', val: trip.status ? trip.status.replace('_', ' ') : 'Planned' },
                    { label: 'Visibility', val: trip.is_public !== false ? 'Shared with travelers' : 'Private trip' },
                  ].map((row, idx, arr) => (
                    <div key={row.label} style={{
                      display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                      padding: '11px 0',
                      borderBottom: idx < arr.length - 1 ? '1px solid rgba(13,20,27,0.06)' : 'none',
                      fontSize: '0.8rem',
                    }}>
                      <span style={{ color: '#6B7280' }}>{row.label}</span>
                      <strong style={{ color: '#0D141B', textTransform: row.label === 'Status' ? 'capitalize' : 'none' }}>{row.val}</strong>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </PageShell>
  );
}

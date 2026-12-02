import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Spinner, ErrorBanner } from '../components/NavElements';
import MaterialStarRating from '../components/MaterialStarRating';
import { tripsApi, reviewsApi } from '../services/organizerService';
import {
  getReviewPacingOptions,
  getAtmospherePrompts,
  classifyDestinationContext,
} from '../utils/travelTaxonomy';
import { ArrowLeft, CheckCircle2, Sparkles, Compass, Send, MapPin, Camera, Sun, Coffee, Zap, Trash2 } from 'lucide-react';

const DESTINATION_BACKDROPS = {
  munnar: "https://images.unsplash.com/photo-1596401057633-54a8fe8ef647?q=80&w=1920&auto=format&fit=crop",
  tokyo: "https://images.unsplash.com/photo-1503899036084-c55cdd92da26?q=80&w=1920&auto=format&fit=crop",
  rome: "https://images.unsplash.com/photo-1552832230-c0197dd311b5?q=80&w=1920&auto=format&fit=crop",
  paris: "https://images.unsplash.com/photo-1502602898657-3e91760cbb34?q=80&w=1920&auto=format&fit=crop",
  switzerland: "https://images.unsplash.com/photo-1530122037265-a5f1f91d3b99?q=80&w=1920&auto=format&fit=crop",
  "swiss alps": "https://images.unsplash.com/photo-1530122037265-a5f1f91d3b99?q=80&w=1920&auto=format&fit=crop",
  zermatt: "https://images.unsplash.com/photo-1530122037265-a5f1f91d3b99?q=80&w=1920&auto=format&fit=crop",
  matterhorn: "https://images.unsplash.com/photo-1530122037265-a5f1f91d3b99?q=80&w=1920&auto=format&fit=crop",
  serengeti: "https://images.unsplash.com/photo-1516426122078-c23e76319801?q=80&w=1920&auto=format&fit=crop",
  algarve: "https://images.unsplash.com/photo-1566837945700-30057527ade0?q=80&w=1920&auto=format&fit=crop",
  lofoten: "https://images.unsplash.com/photo-1509356843151-3e7d96241e11?q=80&w=1920&auto=format&fit=crop",
  kyoto: "https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?q=80&w=1920&auto=format&fit=crop",
  bali: "https://images.unsplash.com/photo-1537996194471-e657df975ab4?q=80&w=1920&auto=format&fit=crop",
  santorini: "https://images.unsplash.com/photo-1570077188670-e3a8d69ac5ff?q=80&w=1920&auto=format&fit=crop",
  "new york": "https://images.unsplash.com/photo-1496442226666-8d4d0e62e6e9?q=80&w=1920&auto=format&fit=crop",
  london: "https://images.unsplash.com/photo-1513635269975-59663e0ac1ad?q=80&w=1920&auto=format&fit=crop",
  default: "https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?q=80&w=1920&auto=format&fit=crop",
};

function getDestinationBackdrop(dest) {
  if (!dest) return DESTINATION_BACKDROPS.default;
  const lower = dest.toLowerCase();
  for (const [key, url] of Object.entries(DESTINATION_BACKDROPS)) {
    if (lower.includes(key)) return url;
  }
  return DESTINATION_BACKDROPS.default;
}

function getContextVibeOptions(dest) {
  const ctx = classifyDestinationContext(dest);
  if (ctx === 'coastal') {
    return [
      'Quiet & Relaxing',
      'Beach & Water Days',
      'Great Seafood & Cafés',
      'Scenic Coastal Views',
      'Easygoing Local Vibe',
      'Full of Sun & Energy',
    ];
  }
  if (ctx === 'mountain') {
    return [
      'Peaceful & Quiet',
      'Active & Outdoors',
      'Incredible Views',
      'Cozy Mountain Stays',
      'Good Mix of Sightseeing',
      'Wildlife & Nature',
    ];
  }
  return [
    'Relaxed & Easygoing',
    'Walkable & Lively',
    'Rich History & Culture',
    'Great Food & Markets',
    'Scenic & Memorable',
    'Warm Local Hospitality',
  ];
}

function PacingIcon({ name, size = 17, color = 'currentColor' }) {
  const icons = { Sun, Coffee, Compass, Zap };
  const Comp = icons[name] || Compass;
  return <Comp size={size} color={color} />;
}

export default function ReviewPage() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [trip, setTrip] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Step state: 1 (Rating), 2 (Pacing), 3 (How it felt), 4 (Tips), 5 (Done)
  const [step, setStep] = useState(1);
  const [editingReviewId, setEditingReviewId] = useState(null);
  const [rating, setRating] = useState(0); // Always starts unrated for new reviews
  const [selectedVibes, setSelectedVibes] = useState([]);
  const [pacingChoice, setPacingChoice] = useState('');
  const [experienceNotes, setExperienceNotes] = useState('');
  const [highlightMoment, setHighlightMoment] = useState('');
  const [adviceText, setAdviceText] = useState('');
  const [peekBackdrop, setPeekBackdrop] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    async function loadTripAndExistingReview() {
      try {
        const tripData = await tripsApi.get(id);
        setTrip(tripData);

        const defaultPacing = getReviewPacingOptions(tripData.destination)[1]?.id || 'Balanced';
        setPacingChoice(defaultPacing);

        // Check if user already submitted a review for this trip or destination
        const myRevs = await reviewsApi.mine(null, null).catch(() => []);
        const matched = (myRevs || []).find(
          (r) =>
            String(r.trip_id) === String(tripData.id) ||
            (r.destination &&
              tripData.destination &&
              r.destination.trim().toLowerCase() === tripData.destination.trim().toLowerCase())
        );

        if (matched) {
          setEditingReviewId(matched.id);
          setRating(matched.rating || 0);
          const txt = matched.review_text || '';
          const vibeMatch = txt.match(/(?:Vibe|Atmosphere):\s*([^\n.]+)/i);
          const paceMatch = txt.match(/Pace:\s*([^\n]+)/i);
          const feelMatch = txt.match(/(?:How it felt|Highlight Moment):\s*([^\n]+)/i);
          const tipMatch = txt.match(/(?:Traveler tips|Traveler Advice):\s*([^\n]+)/i);

          if (vibeMatch) {
            setSelectedVibes(vibeMatch[1].split(',').map((s) => s.trim()).filter(Boolean));
          }
          if (paceMatch) {
            setPacingChoice(paceMatch[1].trim());
          }
          if (feelMatch) {
            setExperienceNotes(feelMatch[1].replace(/^"|"$/g, '').trim());
          } else if (!vibeMatch && !paceMatch && !tipMatch && txt) {
            setExperienceNotes(txt);
          }
          if (tipMatch) {
            setAdviceText(tipMatch[1].trim());
          }
        }
      } catch (err) {
        setError(err.message || 'Failed to load trip.');
      } finally {
        setLoading(false);
      }
    }
    loadTripAndExistingReview();
  }, [id]);

  function toggleVibe(vibe) {
    setSelectedVibes((prev) =>
      prev.includes(vibe) ? prev.filter((v) => v !== vibe) : [...prev, vibe]
    );
  }

  async function handleSubmitReview(e) {
    if (e) e.preventDefault();
    if (!rating || rating < 1) {
      setStep(1);
      return;
    }

    setSubmitting(true);
    try {
      const lines = [];
      if (selectedVibes.length > 0) {
        lines.push(`Vibe: ${selectedVibes.join(', ')}`);
      }
      if (pacingChoice) {
        lines.push(`Pace: ${pacingChoice}`);
      }
      const combinedFeel = [experienceNotes.trim(), highlightMoment.trim()].filter(Boolean).join(' — ');
      if (combinedFeel) {
        lines.push(`How it felt: ${combinedFeel}`);
      }
      if (adviceText.trim()) {
        lines.push(`Traveler tips: ${adviceText.trim()}`);
      }

      const fullReviewText = lines.join('\n') || `Rated ${rating}/5 stars for ${trip.destination}.`;

      if (editingReviewId) {
        await reviewsApi.update(editingReviewId, {
          destination: trip.destination,
          rating,
          review_text: fullReviewText,
        });
      } else {
        await reviewsApi.create({
          destination: trip.destination,
          rating,
          review_text: fullReviewText,
          trip_id: trip.id,
          client_id: trip.client_id || null,
        });
      }

      if (trip.status !== 'completed') {
        try {
          await tripsApi.update(trip.id, { status: 'completed' });
        } catch (patchErr) {
          console.warn('Could not update trip status to completed:', patchErr);
        }
      }

      setStep(5);
    } catch (err) {
      alert(err.message || 'Could not save your review.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteReview() {
    if (!editingReviewId || deleting) return;
    setDeleting(true);
    try {
      await reviewsApi.del(editingReviewId);
      navigate(`/trips/${trip.id}`);
    } catch (err) {
      alert(err.message || 'Could not delete your review.');
    } finally {
      setDeleting(false);
    }
  }

  if (loading) {
    return (
      <div style={{
        height: '100vh', width: '100vw', display: 'flex', alignItems: 'center', justifyContent: 'center',
        backgroundColor: '#0D141B', color: '#F2EBE4', fontFamily: 'inherit'
      }}>
        <Spinner size={36} color="#C4A15B" />
      </div>
    );
  }

  if (error || !trip) {
    return (
      <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', backgroundColor: '#F2EBE4', padding: 24 }}>
        <ErrorBanner error={error || 'Trip not found'} />
        <button
          onClick={() => navigate('/trips')}
          style={{
            marginTop: 20, padding: '12px 24px', borderRadius: 12, backgroundColor: '#0D141B', color: '#F2EBE4',
            border: 'none', cursor: 'pointer', fontWeight: 600
          }}
        >
          Back to My Trips
        </button>
      </div>
    );
  }

  const backdropUrl = getDestinationBackdrop(trip.destination);
  const contextVibes = getContextVibeOptions(trip.destination);
  const contextPacing = getReviewPacingOptions(trip.destination);
  const contextAtm = getAtmospherePrompts(trip.destination);

  return (
    <div style={{
      position: 'relative', width: '100vw', height: '100vh', overflow: 'hidden',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif"
    }}>
      {/* Destination photo backdrop */}
      <div style={{
        position: 'absolute', inset: 0,
        backgroundImage: `url(${backdropUrl})`,
        backgroundSize: 'cover', backgroundPosition: 'center',
        transform: 'scale(1.04)',
        filter: 'brightness(0.68) saturate(1.15)',
        transition: 'all 0.8s ease',
        zIndex: 1,
      }} />

      <div style={{
        position: 'absolute', inset: 0,
        background: 'radial-gradient(ellipse at center, rgba(13,20,27,0.3) 0%, rgba(13,20,27,0.85) 100%)',
        backdropFilter: 'blur(3px)',
        zIndex: 2,
      }} />

      {/* Top Exit Bar */}
      <div style={{
        position: 'absolute', top: 24, left: 32, right: 32,
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        zIndex: 10,
      }}>
        <button
          onClick={() => navigate(`/trips/${trip.id}`)}
          style={{
            display: 'flex', alignItems: 'center', gap: 8,
            backgroundColor: 'rgba(13,20,27,0.5)',
            backdropFilter: 'blur(16px)',
            color: '#F2EBE4', border: '1px solid rgba(255,255,255,0.2)',
            padding: '8px 16px', borderRadius: 9999,
            fontSize: '0.82rem', fontWeight: 500, cursor: 'pointer',
            transition: 'all 0.2s ease',
          }}
          onMouseEnter={e => e.currentTarget.style.backgroundColor = 'rgba(13,20,27,0.8)'}
          onMouseLeave={e => e.currentTarget.style.backgroundColor = 'rgba(13,20,27,0.5)'}
        >
          <ArrowLeft size={14} /> Back to Trip Details
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            onClick={() => setPeekBackdrop(p => !p)}
            style={{
              display: 'flex', alignItems: 'center', gap: 6,
              backgroundColor: peekBackdrop ? '#C4A15B' : 'rgba(13,20,27,0.55)',
              backdropFilter: 'blur(16px)',
              color: peekBackdrop ? '#0D141B' : '#F2EBE4',
              border: '1px solid rgba(255,255,255,0.25)',
              padding: '8px 16px', borderRadius: 9999,
              fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer',
              transition: 'all 0.2s ease',
            }}
          >
            <Camera size={14} /> {peekBackdrop ? 'Show Review Window' : 'View Photo'}
          </button>

          <div style={{
            display: 'flex', alignItems: 'center', gap: 8,
            backgroundColor: 'rgba(255,255,255,0.14)',
            backdropFilter: 'blur(16px)',
            color: '#F2EBE4', padding: '6px 14px', borderRadius: 9999,
            fontSize: '0.78rem', fontWeight: 600, letterSpacing: '0.04em',
            border: '1px solid rgba(255,255,255,0.18)'
          }}>
            <MapPin size={13} color="#C4A15B" /> {trip.destination}
          </div>
        </div>
      </div>

      {/* Central Frosted Review Card */}
      <div style={{
        position: 'relative', zIndex: 10,
        width: '92%', maxWidth: 680, maxHeight: '88vh',
        backgroundColor: 'rgba(242, 235, 228, 0.96)',
        backdropFilter: 'blur(30px)',
        borderRadius: 24,
        boxShadow: '0 25px 60px -15px rgba(0, 0, 0, 0.5), 0 0 0 1px rgba(255, 255, 255, 0.6)',
        display: 'flex', flexDirection: 'column',
        overflow: 'hidden',
        opacity: peekBackdrop ? 0.08 : 1,
        transform: peekBackdrop ? 'translateY(40px) scale(0.97)' : 'translateY(0) scale(1)',
        pointerEvents: peekBackdrop ? 'none' : 'auto',
        transition: 'all 0.35s cubic-bezier(0.16, 1, 0.3, 1)',
      }}>

        {/* Header */}
        <div style={{
          padding: '24px 32px 18px',
          borderBottom: '1px solid rgba(13,20,27,0.08)',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        }}>
          <div>
            <span style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#6B7280' }}>
              {editingReviewId ? 'Edit Your Review' : 'Share Your Trip'}
            </span>
            <h1 style={{ fontSize: '1.4rem', fontWeight: 700, color: '#0D141B', margin: '2px 0 0', letterSpacing: '-0.02em' }}>
              {trip.destination}
            </h1>
          </div>

          {step < 5 && (
            <div style={{ display: 'flex', gap: 6 }}>
              {[1, 2, 3, 4].map(i => (
                <div
                  key={i}
                  onClick={() => { if (i < step) setStep(i); }}
                  style={{
                    width: i === step ? 24 : 8, height: 8,
                    borderRadius: 9999,
                    backgroundColor: i === step ? '#0D141B' : i < step ? '#10B981' : 'rgba(13,20,27,0.18)',
                    transition: 'all 0.25s ease',
                    cursor: i < step ? 'pointer' : 'default',
                  }}
                />
              ))}
            </div>
          )}
        </div>

        {/* Body */}
        <div className="no-scrollbar" style={{ padding: '28px 32px', overflowY: 'auto', flex: 1 }}>
          {/* STEP 1: Rating */}
          {step === 1 && (
            <div style={{ textAlign: 'center', padding: '12px 0' }}>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 600, color: '#0D141B', margin: '0 0 8px' }}>
                How was your trip overall?
              </h2>
              <p style={{ fontSize: '0.84rem', color: '#6B7280', margin: '0 0 24px' }}>
                Tap the stars below to score your trip.
              </p>
              <MaterialStarRating value={rating} onChange={setRating} size={44} />
            </div>
          )}

          {/* STEP 2: Context-appropriate pacing */}
          {step === 2 && (
            <div>
              <h2 style={{ fontSize: '1.2rem', fontWeight: 600, color: '#0D141B', margin: '0 0 6px' }}>
                How was the pace of your days?
              </h2>
              <p style={{ fontSize: '0.82rem', color: '#6B7280', margin: '0 0 18px' }}>
                Pick what best matches how the trip moved.
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {contextPacing.map(opt => {
                  const active = pacingChoice === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPacingChoice(opt.id)}
                      style={{
                        display: 'flex', alignItems: 'flex-start', gap: 14,
                        padding: '14px 16px', borderRadius: 16, textAlign: 'left', cursor: 'pointer',
                        border: active ? '1.5px solid #0D141B' : '1px solid rgba(13,20,27,0.12)',
                        backgroundColor: active ? '#FFFFFF' : 'rgba(255,255,255,0.65)',
                        transition: 'all 0.18s ease',
                      }}
                    >
                      <div style={{
                        width: 34, height: 34, borderRadius: 10,
                        backgroundColor: active ? '#0D141B' : 'rgba(13,20,27,0.06)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                      }}>
                        <PacingIcon name={opt.iconName} size={17} color={active ? '#FFFFFF' : '#0D141B'} />
                      </div>
                      <div style={{ flex: 1 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 3 }}>
                          <span style={{ fontSize: '0.88rem', fontWeight: 600, color: '#0D141B' }}>{opt.label}</span>
                          {active && <span style={{ fontSize: '0.72rem', fontWeight: 600, color: '#10B981' }}>✓ Selected</span>}
                        </div>
                        <p style={{ margin: 0, fontSize: '0.78rem', color: '#6B7280', lineHeight: 1.45 }}>{opt.tagline}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* STEP 3: Atmosphere & Feel */}
          {step === 3 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              <div>
                <h2 style={{ fontSize: '1.2rem', fontWeight: 600, color: '#0D141B', margin: '0 0 6px' }}>
                  What did it feel like being there?
                </h2>
                <p style={{ fontSize: '0.82rem', color: '#6B7280', margin: '0 0 12px' }}>
                  Pick a few quick tags or write what stood out.
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
                  {contextVibes.map(vibe => {
                    const active = selectedVibes.includes(vibe);
                    return (
                      <button
                        key={vibe}
                        type="button"
                        onClick={() => toggleVibe(vibe)}
                        style={{
                          padding: '7px 14px', borderRadius: 9999,
                          border: active ? '1.5px solid #0D141B' : '1px solid rgba(13,20,27,0.12)',
                          backgroundColor: active ? '#0D141B' : 'rgba(255,255,255,0.75)',
                          color: active ? '#F2EBE4' : '#374151',
                          fontSize: '0.8rem', fontWeight: 500, cursor: 'pointer',
                          transition: 'all 0.16s ease',
                        }}
                      >
                        {vibe}
                      </button>
                    );
                  })}
                </div>
                <textarea
                  rows={4}
                  value={experienceNotes}
                  onChange={e => setExperienceNotes(e.target.value)}
                  placeholder={contextAtm.placeholder}
                  style={{
                    width: '100%', boxSizing: 'border-box',
                    padding: '12px 16px', borderRadius: 14,
                    border: '1px solid rgba(13,20,27,0.16)',
                    fontSize: '0.88rem', fontFamily: 'inherit', outline: 'none',
                    backgroundColor: '#FFFFFF', resize: 'none', lineHeight: 1.5,
                  }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#0D141B', marginBottom: 6 }}>
                  Favorite moment (optional)
                </label>
                <input
                  type="text"
                  value={highlightMoment}
                  onChange={e => setHighlightMoment(e.target.value)}
                  placeholder="e.g. Early morning coffee watching the boats go out..."
                  style={{
                    width: '100%', boxSizing: 'border-box',
                    padding: '11px 16px', borderRadius: 12,
                    border: '1px solid rgba(13,20,27,0.16)',
                    fontSize: '0.86rem', fontFamily: 'inherit', outline: 'none',
                    backgroundColor: '#FFFFFF',
                  }}
                />
              </div>
            </div>
          )}

          {/* STEP 4: Tips */}
          {step === 4 && (
            <div>
              <h2 style={{ fontSize: '1.2rem', fontWeight: 600, color: '#0D141B', margin: '0 0 6px' }}>
                Any tips for future travelers going to {trip.destination}?
              </h2>
              <p style={{ fontSize: '0.82rem', color: '#6B7280', margin: '0 0 14px' }}>
                Share what to pack, best times to visit, or spots to skip or bookmark.
              </p>
              <textarea
                value={adviceText}
                onChange={e => setAdviceText(e.target.value)}
                placeholder={contextAtm.tipPlaceholder}
                rows={4}
                style={{
                  width: '100%', boxSizing: 'border-box',
                  padding: '14px 16px', borderRadius: 14,
                  border: '1px solid rgba(13,20,27,0.16)',
                  fontSize: '0.88rem', fontFamily: 'inherit', outline: 'none',
                  backgroundColor: '#FFFFFF', resize: 'vertical', marginBottom: 16,
                }}
              />
              <div style={{ backgroundColor: 'rgba(13,20,27,0.04)', borderRadius: 12, padding: 14 }}>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                  <Sparkles size={16} color="#C4A15B" />
                  <p style={{ margin: 0, fontSize: '0.78rem', color: '#4B5563', lineHeight: 1.45 }}>
                    Other travelers exploring {trip.destination} will be able to read your review and tips. You can edit it anytime.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* STEP 5: Saved / Complete */}
          {step === 5 && (
            <div style={{ textAlign: 'center', padding: '16px 0' }}>
              <div style={{
                width: 60, height: 60, borderRadius: '50%',
                backgroundColor: '#DCFCE7', color: '#16A34A',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                margin: '0 auto 16px',
              }}>
                <CheckCircle2 size={32} />
              </div>

              <h2 style={{ fontSize: '1.45rem', fontWeight: 700, color: '#0D141B', margin: '0 0 8px' }}>
                {editingReviewId ? 'Review updated!' : 'Thanks for sharing your trip!'}
              </h2>
              <p style={{ fontSize: '0.88rem', color: '#4B5563', maxWidth: 440, margin: '0 auto 24px', lineHeight: 1.5 }}>
                Your review for <strong>{trip.destination}</strong> is saved and visible to fellow travelers.
              </p>

              <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
                <button
                  type="button"
                  onClick={() => navigate('/destinations')}
                  style={{
                    padding: '11px 22px', borderRadius: 9999,
                    backgroundColor: '#0D141B', color: '#F2EBE4',
                    border: 'none', cursor: 'pointer', fontWeight: 600, fontSize: '0.85rem',
                    display: 'flex', alignItems: 'center', gap: 8
                  }}
                >
                  <Compass size={15} /> Explore Destinations
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/trips')}
                  style={{
                    padding: '11px 20px', borderRadius: 9999,
                    backgroundColor: 'transparent', color: '#0D141B',
                    border: '1.5px solid rgba(13,20,27,0.2)',
                    cursor: 'pointer', fontWeight: 600, fontSize: '0.85rem',
                  }}
                >
                  Back to My Trips
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer Nav */}
        {step < 5 && (
          <div style={{
            padding: '16px 32px',
            borderTop: '1px solid rgba(13,20,27,0.08)',
            display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {step > 1 && (
                <button
                  type="button"
                  onClick={() => setStep(prev => prev - 1)}
                  style={{
                    background: 'none', border: 'none', color: '#6B7280',
                    fontSize: '0.84rem', fontWeight: 600, cursor: 'pointer', padding: '8px 12px'
                  }}
                >
                  ← Back
                </button>
              )}
              {editingReviewId && (
                confirmDelete ? (
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={handleDeleteReview}
                      style={{
                        backgroundColor: '#DC2626', color: '#FFFFFF', border: 'none',
                        borderRadius: 9999, padding: '6px 12px', fontSize: '0.76rem',
                        fontWeight: 600, cursor: deleting ? 'not-allowed' : 'pointer',
                      }}
                    >
                      {deleting ? 'Deleting...' : 'Confirm delete'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      style={{
                        backgroundColor: 'rgba(13,20,27,0.06)', color: '#4B5563', border: 'none',
                        borderRadius: 9999, padding: '6px 10px', fontSize: '0.76rem',
                        fontWeight: 500, cursor: 'pointer',
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    style={{
                      background: 'rgba(220,38,38,0.08)', border: 'none', borderRadius: 9999,
                      color: '#B91C1C', fontSize: '0.78rem', fontWeight: 600,
                      cursor: 'pointer', padding: '6px 12px',
                      display: 'inline-flex', alignItems: 'center', gap: 5,
                    }}
                  >
                    <Trash2 size={13} /> Delete review
                  </button>
                )
              )}
            </div>

            {step < 4 ? (
              <button
                type="button"
                disabled={step === 1 && rating < 1}
                onClick={() => setStep(prev => prev + 1)}
                style={{
                  padding: '10px 24px', borderRadius: 9999,
                  backgroundColor: (step === 1 && rating < 1) ? 'rgba(13,20,27,0.2)' : '#0D141B',
                  color: '#F2EBE4',
                  border: 'none',
                  cursor: (step === 1 && rating < 1) ? 'not-allowed' : 'pointer',
                  fontWeight: 600, fontSize: '0.86rem',
                  transition: 'all 0.2s ease',
                }}
              >
                Next →
              </button>
            ) : (
              <button
                type="button"
                disabled={submitting}
                onClick={handleSubmitReview}
                style={{
                  padding: '10px 26px', borderRadius: 9999,
                  backgroundColor: '#0D141B', color: '#F2EBE4',
                  border: 'none', cursor: submitting ? 'not-allowed' : 'pointer',
                  fontWeight: 600, fontSize: '0.86rem',
                  display: 'flex', alignItems: 'center', gap: 8,
                }}
              >
                {submitting ? <Spinner size={16} color="#FFF" /> : <>{editingReviewId ? 'Save changes' : 'Post review'} <Send size={14} /></>}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

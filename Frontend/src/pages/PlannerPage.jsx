import React, { useState, useRef, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Logo, Hamburger, Spinner, ErrorBanner, BottomLeftRoutes } from '../components/NavElements';
import { planTrip, chatWithPlanner, resolveDestination, evaluatePlannerTurn, resolveAestheticLocationImage, getDestinationDocument, fetchPlacePhoto } from '../services/plannerService';
import { tripsApi, itinerariesApi, clientsApi, userApi } from '../services/organizerService';
import { useAuth } from '../context/AuthContext';
import TripMapView, { RouteMiniMap } from '../components/TripMapView';
import TripBudgetBreakdown from '../components/TripBudgetBreakdown';
import { formatCurrencyAmount, SUPPORTED_CURRENCY_OPTIONS } from '../utils/locationCurrency';

/* ── Strict Travel Date Validation Helper ───────────────────────────────── */
function getTodayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function validateTravelDateInput(raw) {
  if (!raw || !String(raw).trim()) return { iso: null, error: null };
  const text = String(raw).trim();
  const lower = text.toLowerCase();
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const maxDate = new Date(today.getTime() + 730 * 86400000);

  const toIso = (dt) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  const checkBounds = (dt) => {
    if (dt < today) return { iso: null, error: `Travel date (${toIso(dt)}) cannot be in the past. Please choose today or a future date.` };
    if (dt > maxDate) return { iso: null, error: `Travel date (${toIso(dt)}) is too far in the future. Please pick a date within 2 years.` };
    return { iso: toIso(dt), error: null };
  };

  if (/^today$/i.test(lower)) return checkBounds(today);
  if (/^yesterday$/i.test(lower)) return checkBounds(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1));
  if (/^last\s+week$/i.test(lower)) return checkBounds(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 7));
  if (/^last\s+month$/i.test(lower)) return checkBounds(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 30));
  if (/^last\s+year$/i.test(lower)) return checkBounds(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 365));
  if (/^(tomorrow|tmrw)$/i.test(lower)) return checkBounds(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1));
  if (/^(this\s+)?weekend$/i.test(lower)) {
    const daysUntilSat = (5 - ((today.getDay() + 6) % 7) + 7) % 7 || 7;
    return checkBounds(new Date(today.getFullYear(), today.getMonth(), today.getDate() + daysUntilSat));
  }
  if (/^next\s+week$/i.test(lower)) return checkBounds(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 7));
  if (/^next\s+month$/i.test(lower)) return checkBounds(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 30));

  const isoM = text.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (isoM) {
    const y = parseInt(isoM[1], 10), m = parseInt(isoM[2], 10), d = parseInt(isoM[3], 10);
    const dt = new Date(y, m - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
      return { iso: null, error: `'${text}' is not a valid calendar date. Please enter a real date.` };
    }
    return checkBounds(dt);
  }

  const dmyM = text.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmyM) {
    const first = parseInt(dmyM[1], 10), second = parseInt(dmyM[2], 10), y = parseInt(dmyM[3], 10);
    let m = second, d = first;
    if (first >= 1 && first <= 12 && second >= 13 && second <= 31) {
      m = first;
      d = second;
    }
    const dt = new Date(y, m - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
      return { iso: null, error: `'${text}' is not a valid calendar date. Please enter a real date.` };
    }
    return checkBounds(dt);
  }

  const MONTHS = { jan:0,january:0,feb:1,february:1,mar:2,march:2,apr:3,april:3,may:4,jun:5,june:5,jul:6,july:6,aug:7,august:7,sep:8,sept:8,september:8,oct:9,october:9,nov:10,november:10,dec:11,december:11 };
  const mdyTxt = text.match(/^([a-zA-Z]+)\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s*(\d{4}))?$/);
  if (mdyTxt && MONTHS[mdyTxt[1].toLowerCase()] !== undefined) {
    const m = MONTHS[mdyTxt[1].toLowerCase()];
    const d = parseInt(mdyTxt[2], 10);
    let y = mdyTxt[3] ? parseInt(mdyTxt[3], 10) : today.getFullYear();
    let dt = new Date(y, m, d);
    if (dt.getMonth() !== m || dt.getDate() !== d) return { iso: null, error: `'${text}' is not a valid calendar date.` };
    if (!mdyTxt[3] && dt < today) dt = new Date(y + 1, m, d);
    return checkBounds(dt);
  }

  const dmyTxt = text.match(/^(\d{1,2})(?:st|nd|rd|th)?\s+([a-zA-Z]+)(?:,?\s*(\d{4}))?$/);
  if (dmyTxt && MONTHS[dmyTxt[2].toLowerCase()] !== undefined) {
    const d = parseInt(dmyTxt[1], 10);
    const m = MONTHS[dmyTxt[2].toLowerCase()];
    let y = dmyTxt[3] ? parseInt(dmyTxt[3], 10) : today.getFullYear();
    let dt = new Date(y, m, d);
    if (dt.getMonth() !== m || dt.getDate() !== d) return { iso: null, error: `'${text}' is not a valid calendar date.` };
    if (!dmyTxt[3] && dt < today) dt = new Date(y + 1, m, d);
    return checkBounds(dt);
  }

  return { iso: null, error: `Invalid date '${text}'. Please choose a valid date (e.g., ${toIso(today)} or DD/MM/YYYY).` };
}

/* ── Itinerary display components ───────────────────────────────────────── */

/* ── Curated Stays / Hotel Selector ─────────────────────────────────────── */

function CuratedStaysSelector({ hotels, selectedHotelId, onSelectHotel, onClearHotel, currency }) {
  if (!hotels || hotels.length === 0) return null;

  return (
    <div style={{
      marginBottom: 22,
      backgroundColor: 'rgba(255,255,255,0.7)',
      borderRadius: 18,
      padding: '16px 18px',
      border: '1px solid rgba(13,20,27,0.08)',
      boxShadow: '0 4px 16px rgba(13,20,27,0.03)'
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, gap: 10, flexWrap: 'wrap' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <h3 style={{ fontSize: '0.9rem', fontWeight: 700, color: '#0D141B', margin: 0, letterSpacing: '-0.01em' }}>
              Available Stays Nearby
            </h3>
            <span style={{
              fontSize: '0.62rem', fontWeight: 600, color: '#854D0E',
              backgroundColor: 'rgba(196,161,91,0.14)', padding: '2px 7px',
              borderRadius: 6, letterSpacing: '0.04em', textTransform: 'uppercase'
            }}>
              Optional
            </span>
          </div>
          <p style={{ fontSize: '0.73rem', color: '#6B7280', margin: '3px 0 0' }}>
            {selectedHotelId
              ? 'Stay added to your estimate. Click it again or clear it if you are staying with friends or doing a day trip.'
              : 'Staying with friends or just visiting for the day? Leave unselected, or click any stay to add it.'}
          </p>
        </div>
        {selectedHotelId && onClearHotel && (
          <button
            type="button"
            onClick={onClearHotel}
            style={{
              backgroundColor: 'rgba(13,20,27,0.06)',
              color: '#0D141B',
              border: '1px solid rgba(13,20,27,0.14)',
              borderRadius: 9999,
              padding: '5px 12px',
              fontSize: '0.72rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            No stay needed ✕
          </button>
        )}
      </div>

      <div className="no-scrollbar" style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))',
        gap: 12,
      }}>
        {hotels.map((hotel) => {
          const isSelected = hotel.id === selectedHotelId;
          return (
            <div
              key={hotel.id}
              onClick={() => (isSelected && onClearHotel ? onClearHotel() : onSelectHotel(hotel))}
              style={{
                borderRadius: 14,
                overflow: 'hidden',
                backgroundColor: isSelected ? '#FFFFFF' : 'rgba(255,255,255,0.5)',
                border: isSelected ? '2px solid #0D141B' : '1px solid rgba(13,20,27,0.1)',
                boxShadow: isSelected ? '0 6px 20px rgba(13,20,27,0.12)' : 'none',
                cursor: 'pointer',
                transition: 'all 0.2s ease',
                display: 'flex',
                flexDirection: 'column',
                position: 'relative'
              }}
            >
              {isSelected && (
                <div style={{
                  position: 'absolute', top: 8, right: 8, zIndex: 3,
                  backgroundColor: '#0D141B', color: '#F2EBE4',
                  fontSize: '0.62rem', fontWeight: 700, padding: '3px 8px',
                  borderRadius: 9999, display: 'flex', alignItems: 'center', gap: 4,
                  boxShadow: '0 2px 6px rgba(0,0,0,0.3)'
                }}>
                  <span>✓</span> Selected Stay
                </div>
              )}

              {/* Photo */}
              <div style={{ width: '100%', height: 95, position: 'relative', overflow: 'hidden' }}>
                <img
                  src={hotel.image}
                  alt={hotel.name}
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
                <div style={{
                  position: 'absolute', bottom: 6, left: 8,
                  backgroundColor: 'rgba(13,20,27,0.75)', backdropFilter: 'blur(4px)',
                  color: '#F2EBE4', fontSize: '0.64rem', fontWeight: 600,
                  padding: '2px 7px', borderRadius: 6
                }}>
                  {hotel.vibe || 'Boutique Stay'}
                </div>
              </div>

              {/* Info */}
              <div style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', flex: 1, justifyContent: 'space-between' }}>
                <div>
                  <h4 style={{
                    fontSize: '0.82rem', fontWeight: 700, color: '#0D141B',
                    margin: '0 0 3px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'
                  }}>
                    {hotel.name}
                  </h4>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 5 }}>
                    <span style={{ fontSize: '0.72rem', color: '#eab308', fontWeight: 700 }}>★ {hotel.rating}</span>
                    <span style={{ fontSize: '0.68rem', color: '#9CA3AF' }}>({hotel.reviews_count || 140} reviews)</span>
                  </div>

                  <p style={{
                    fontSize: '0.7rem', color: '#6B7280', margin: '0 0 10px',
                    lineHeight: 1.35, display: '-webkit-box', WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical', overflow: 'hidden'
                  }}>
                    {hotel.description}
                  </p>
                </div>

                <div style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  paddingTop: 8, borderTop: '1px solid rgba(13,20,27,0.06)'
                }}>
                  <div>
                    <span style={{ fontSize: '0.62rem', color: '#9CA3AF', textTransform: 'uppercase' }}>From </span>
                    <span style={{ fontSize: '0.86rem', fontWeight: 700, color: '#0D141B' }}>
                      {formatCurrency(hotel.price_per_night, currency)}
                    </span>
                    <span style={{ fontSize: '0.65rem', color: '#6B7280' }}> / nt</span>
                  </div>

                  <button
                    type="button"
                    style={{
                      padding: '4px 10px',
                      borderRadius: 9999,
                      fontSize: '0.68rem',
                      fontWeight: 600,
                      border: 'none',
                      cursor: 'pointer',
                      backgroundColor: isSelected ? '#0D141B' : 'rgba(13,20,27,0.08)',
                      color: isSelected ? '#F2EBE4' : '#0D141B',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    {isSelected ? 'Active ✓' : 'Select'}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ── Rich Day Section Component ─────────────────────────────────────────── */

function DayCard({ day, destination, recommendations, onUpdateDay, onRegenerateDay }) {
  const [open, setOpen] = useState(true); // Open by default for rich visibility
  const [editingTitle, setEditingTitle] = useState(false);
  const [title, setTitle] = useState(day.title);
  const [generating, setGenerating] = useState(false);
  const [swappingIdx, setSwappingIdx] = useState(null);

  useEffect(() => {
    setTitle(day.title);
  }, [day.title]);

  function handleSaveTitle() {
    setEditingTitle(false);
    if (title && title.trim()) {
      onUpdateDay({ ...day, title: title.trim() });
    } else {
      setTitle(day.title);
    }
  }

  function handleActivityChange(index, newVal) {
    const newActs = [...day.activities];
    newActs[index] = newVal;
    onUpdateDay({ ...day, activities: newActs });
  }

  function handleDeleteActivity(index) {
    const newActs = day.activities.filter((_, i) => i !== index);
    onUpdateDay({ ...day, activities: newActs });
  }

  function handleAddActivity() {
    const fallbackIdeas = [
      `Scenic walking exploration around iconic viewpoints in ${destination}`,
      `Artisanal cafe tasting and regional culinary specialties`,
      `Tranquil nature trail walk through pine forests and botanical gardens`,
      `Artisan craft boutique and local souvenir discovery`
    ];
    const newIdea = fallbackIdeas[day.activities.length % fallbackIdeas.length];
    const newActs = [...day.activities, newIdea];
    onUpdateDay({ ...day, activities: newActs });
    setOpen(true);
  }

  async function handleSwapActivity(index) {
    setSwappingIdx(index);
    await new Promise(r => setTimeout(r, 260));
    const pool = (recommendations && recommendations.length > 0)
      ? recommendations
      : [
          `Explore panoramic vistas and pine valleys of ${destination}`,
          `Visit local artisan tea estates and chocolate workshops`,
          `Scenic lakeside boating and cycling along perimeter trails`,
          `Heritage church walkthrough and colonial botanical park`
        ];
    const current = day.activities[index];
    const candidate = pool.find(item => item !== current && !day.activities.includes(item)) || pool[(index + 1) % pool.length];
    
    const newActs = [...day.activities];
    newActs[index] = candidate;
    onUpdateDay({ ...day, activities: newActs });
    setSwappingIdx(null);
  }

  async function handleRegenerate(e) {
    if (e) e.stopPropagation();
    setGenerating(true);
    await new Promise(r => setTimeout(r, 450));
    onRegenerateDay(day.day);
    setGenerating(false);
    setOpen(true);
  }

  function getActivityCategory(act) {
    const text = (act || '').toLowerCase();
    if (text.includes('lake') || text.includes('falls') || text.includes('waterfall') || text.includes('boat') || text.includes('view') || text.includes('rock') || text.includes('cliff') || text.includes('sunset') || text.includes('sunrise') || text.includes('valley')) {
      return { label: 'Scenic Viewpoint', color: '#0284c7', bg: 'rgba(2, 132, 199, 0.1)' };
    }
    if (text.includes('park') || text.includes('garden') || text.includes('walk') || text.includes('trail') || text.includes('pine') || text.includes('nature') || text.includes('forest') || text.includes('trek')) {
      return { label: 'Nature & Trails', color: '#16a34a', bg: 'rgba(22, 163, 74, 0.1)' };
    }
    if (text.includes('heritage') || text.includes('church') || text.includes('temple') || text.includes('history') || text.includes('museum') || text.includes('colonial') || text.includes('citadel')) {
      return { label: 'Culture & Heritage', color: '#8b5cf6', bg: 'rgba(139, 92, 246, 0.1)' };
    }
    if (text.includes('food') || text.includes('lunch') || text.includes('dinner') || text.includes('dining') || text.includes('restaurant') || text.includes('cafe') || text.includes('tasting') || text.includes('chocolate') || text.includes('tea') || text.includes('bakery')) {
      return { label: 'Gastronomy & Cafe', color: '#ea580c', bg: 'rgba(234, 88, 12, 0.1)' };
    }
    return { label: 'Curated Discovery', color: '#C4A15B', bg: 'rgba(196, 161, 91, 0.12)' };
  }

  const slotLabels = ['Morning · 09:30 AM', 'Afternoon · 02:00 PM', 'Evening · 06:00 PM', 'Night · 08:30 PM'];

  return (
    <div style={{
      border: open ? '1.5px solid rgba(13,20,27,0.18)' : '1px solid rgba(13,20,27,0.08)',
      borderRadius: 16,
      overflow: 'hidden',
      backgroundColor: open ? '#FFFFFF' : 'rgba(255,255,255,0.6)',
      boxShadow: open ? '0 6px 20px rgba(13,20,27,0.06)' : 'none',
      transition: 'all 0.2s ease',
      position: 'relative'
    }}>
      {generating && (
        <div style={{
          position: 'absolute', inset: 0, backgroundColor: 'rgba(255,255,255,0.85)',
          backdropFilter: 'blur(3px)', zIndex: 10, display: 'flex', flexDirection: 'column',
          alignItems: 'center', justifyContent: 'center', gap: 8
        }}>
          <Spinner size={22} color="#0D141B" />
          <span style={{ fontSize: '0.74rem', color: '#6B7280', fontWeight: 600 }}>
            Curating fresh alternative flow...
          </span>
        </div>
      )}

      {/* Header Row */}
      <div
        onClick={() => {
          if (!editingTitle) setOpen(o => !o);
        }}
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '13px 18px',
          borderBottom: open ? '1px solid rgba(13,20,27,0.08)' : 'none',
          cursor: 'pointer',
          userSelect: 'none',
          backgroundColor: open ? 'rgba(242, 235, 228, 0.3)' : 'transparent',
          transition: 'background-color 0.15s ease',
        }}
        role="button"
        tabIndex={0}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 0, marginRight: 12 }}>
          <div style={{
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
            width: 36, height: 36, borderRadius: 10,
            backgroundColor: '#0D141B', color: '#F2EBE4', flexShrink: 0
          }}>
            <span style={{ fontSize: '0.55rem', letterSpacing: '0.06em', textTransform: 'uppercase', opacity: 0.7 }}>DAY</span>
            <span style={{ fontSize: '0.85rem', fontWeight: 700, lineHeight: 1 }}>{day.day}</span>
          </div>

          {editingTitle ? (
            <input
              value={title}
              onChange={e => setTitle(e.target.value)}
              onClick={e => e.stopPropagation()}
              onBlur={handleSaveTitle}
              onKeyDown={e => {
                if (e.key === 'Enter') handleSaveTitle();
                if (e.key === 'Escape') {
                  setTitle(day.title);
                  setEditingTitle(false);
                }
              }}
              autoFocus
              style={{
                fontSize: '0.88rem', fontWeight: 700, border: '1px solid #0D141B',
                borderRadius: 8, padding: '3px 8px', flex: 1, outline: 'none',
                backgroundColor: '#FFFFFF', color: '#0D141B'
              }}
            />
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
              <span
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  setEditingTitle(true);
                }}
                style={{
                  fontSize: '0.9rem',
                  fontWeight: 700,
                  color: '#0D141B',
                  letterSpacing: '-0.015em',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
                title="Double-click to rename day"
              >
                {day.title}
              </span>

              <span style={{
                fontSize: '0.68rem',
                color: '#6B7280',
                backgroundColor: 'rgba(13,20,27,0.06)',
                padding: '2px 8px',
                borderRadius: 9999,
                fontWeight: 600,
                flexShrink: 0,
              }}>
                {day.activities?.length || 0} activities
              </span>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
          <button
            onClick={handleRegenerate}
            disabled={generating}
            style={{
              background: 'none',
              border: '1px solid rgba(13,20,27,0.14)',
              cursor: 'pointer',
              padding: '4px 10px',
              borderRadius: 9999,
              color: '#4B5563',
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              fontSize: '0.7rem',
              fontWeight: 600,
              transition: 'all 0.15s ease',
            }}
            onMouseEnter={e => {
              e.currentTarget.style.backgroundColor = '#0D141B';
              e.currentTarget.style.color = '#FFFFFF';
            }}
            onMouseLeave={e => {
              e.currentTarget.style.backgroundColor = 'transparent';
              e.currentTarget.style.color = '#4B5563';
            }}
            title="Suggest a new themed flow for this day"
          >
            <span>↺</span>
            <span>Regen</span>
          </button>

          <div
            style={{
              width: 22, height: 22, display: 'flex',
              alignItems: 'center', justifyContent: 'center', color: '#9CA3AF',
            }}
          >
            <svg
              width="14" height="14" viewBox="0 0 24 24" fill="none"
              stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
              style={{
                transform: open ? 'rotate(180deg)' : 'rotate(0deg)',
                transition: 'transform 0.22s ease-in-out',
              }}
            >
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </div>
        </div>
      </div>

      {/* Expanded Activities Timeline */}
      {open && (
        <div style={{ padding: '16px 18px 18px', backgroundColor: '#FFFFFF' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {day.activities.map((act, i) => {
              const cat = getActivityCategory(act);
              const slot = slotLabels[i] || `Stop ${i+1}`;
              const isSwapping = swappingIdx === i;

              return (
                <div
                  key={i}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 12,
                    padding: '10px 12px',
                    borderRadius: 12,
                    backgroundColor: isSwapping ? 'rgba(196,161,91,0.1)' : 'rgba(13,20,27,0.02)',
                    border: '1px solid rgba(13,20,27,0.06)',
                    transition: 'all 0.2s ease',
                    position: 'relative'
                  }}
                >
                  {/* Step index */}
                  <div style={{
                    width: 26, height: 26, borderRadius: 7,
                    backgroundColor: 'rgba(13,20,27,0.05)', color: '#4B5563',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: '0.68rem', fontWeight: 700, flexShrink: 0, marginTop: 2,
                    fontFamily: 'monospace'
                  }}>
                    {String(i + 1).padStart(2, '0')}
                  </div>

                  {/* Main content */}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                      <span style={{ fontSize: '0.66rem', fontWeight: 700, color: '#9CA3AF', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                        {slot}
                      </span>
                      <span style={{
                        fontSize: '0.62rem', fontWeight: 600, color: cat.color,
                        backgroundColor: cat.bg, padding: '1px 6px', borderRadius: 4
                      }}>
                        {cat.label}
                      </span>
                    </div>

                    <input
                      value={act}
                      onChange={e => handleActivityChange(i, e.target.value)}
                      style={{
                        width: '100%',
                        fontSize: '0.84rem',
                        fontWeight: 500,
                        color: '#1F2937',
                        lineHeight: 1.45,
                        border: 'none',
                        background: 'transparent',
                        outline: 'none',
                        borderBottom: '1px dashed transparent',
                        padding: '2px 0',
                        borderRadius: 2,
                        transition: 'border-color 0.15s, background-color 0.15s',
                      }}
                      onFocus={e => {
                        e.target.style.borderBottomColor = '#0D141B';
                        e.target.style.backgroundColor = 'rgba(13,20,27,0.03)';
                      }}
                      onBlur={e => {
                        e.target.style.borderBottomColor = 'transparent';
                        e.target.style.backgroundColor = 'transparent';
                      }}
                      title="Click directly to edit this activity"
                    />
                  </div>

                  {/* Action controls: Swap & Delete */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0, marginTop: 3 }}>
                    <button
                      onClick={() => handleSwapActivity(i)}
                      disabled={isSwapping}
                      style={{
                        background: 'none',
                        border: '1px solid rgba(13,20,27,0.12)',
                        color: '#4B5563',
                        cursor: 'pointer',
                        fontSize: '0.7rem',
                        fontWeight: 600,
                        padding: '3px 8px',
                        borderRadius: 6,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 3,
                        transition: 'all 0.15s'
                      }}
                      onMouseEnter={e => {
                        e.currentTarget.style.backgroundColor = 'rgba(13,20,27,0.06)';
                        e.currentTarget.style.color = '#0D141B';
                      }}
                      onMouseLeave={e => {
                        e.currentTarget.style.backgroundColor = 'transparent';
                        e.currentTarget.style.color = '#4B5563';
                      }}
                      title="Swap this activity with an alternative spot"
                    >
                      <span>↺</span>
                      <span>Swap</span>
                    </button>

                    <button
                      onClick={() => handleDeleteActivity(i)}
                      style={{
                        background: 'none', border: 'none', color: '#9CA3AF',
                        cursor: 'pointer', fontSize: '0.8rem', padding: '3px 6px',
                        borderRadius: 4, transition: 'all 0.15s'
                      }}
                      onMouseEnter={e => {
                        e.currentTarget.style.color = '#EF4444';
                        e.currentTarget.style.backgroundColor = 'rgba(239,68,68,0.1)';
                      }}
                      onMouseLeave={e => {
                        e.currentTarget.style.color = '#9CA3AF';
                        e.currentTarget.style.backgroundColor = 'transparent';
                      }}
                      title="Remove activity"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Bottom Bar: Add activity */}
          <div style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            marginTop: 14, paddingTop: 12, borderTop: '1px dashed rgba(13,20,27,0.08)'
          }}>
            <button
              onClick={handleAddActivity}
              style={{
                padding: '6px 14px', fontSize: '0.74rem', fontWeight: 600,
                color: '#0D141B', backgroundColor: 'rgba(13,20,27,0.05)',
                border: 'none', borderRadius: 9999, cursor: 'pointer',
                display: 'flex', alignItems: 'center', gap: 5,
                transition: 'background-color 0.15s ease'
              }}
              onMouseEnter={e => e.currentTarget.style.backgroundColor = 'rgba(13,20,27,0.1)'}
              onMouseLeave={e => e.currentTarget.style.backgroundColor = 'rgba(13,20,27,0.05)'}
            >
              <span>+</span> Add Custom Activity
            </button>

            <span style={{ fontSize: '0.68rem', color: '#9CA3AF' }}>
              Click text to edit · ↺ to swap spots
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

function formatCurrency(amount, currencyCode = 'USD') {
  if (amount == null || isNaN(amount)) return '—';
  return formatCurrencyAmount(amount, currencyCode || 'USD');
}

const THEMATIC_PALETTES = [
  {
    theme: (dayNum) => dayNum === 1 ? 'Arrival, Historic Promenade & Welcome Tasting' : 'Historic Ramparts & Maritime Heritage',
    activities: (dest, recs) => [
      `Morning guided exploration of iconic ramparts and coastal fortifications`,
      recs[0] ? `Visit ${recs[0]} with panoramic views over the ocean` : `Explore historic citadels and architectural landmarks`,
      `Curated lunch at a historic tavern sampling authentic regional delicacies`,
      `Sunset promenade along the ancient sea walls followed by evening refreshments`
    ]
  },
  {
    theme: (dayNum) => dayNum === 1 ? 'Old Town Heritage & Sunset Harbour Stroll' : 'Cobblestone Alleys & Hidden Plazas',
    activities: (dest, recs) => [
      `Early stroll through vibrant historic alleyways and secluded courtyards`,
      recs[1] ? `Immersive cultural discovery at ${recs[1]}` : `Visit local artisan ateliers, craft workshops, and colonial squares`,
      `Tasting session of artisanal coffees and local street specialties`,
      `Relaxed evening at an open-air cafe with live acoustic music`
    ]
  },
  {
    theme: () => 'Coastal Vistas & Scenic Nature Trail',
    activities: (dest, recs) => [
      `Scenic morning trail walk along ocean bluffs with breathtaking panoramas`,
      recs[2] ? `Explore the scenic grounds of ${recs[2]}` : `Explore coastal bays, natural viewpoints, and tranquil harbors`,
      `Fresh seaside lunch featuring local seafood and refreshing citrus drinks`,
      `Golden hour photography along the water's edge and sunset lounge dinner`
    ]
  },
  {
    theme: () => 'Culinary Heritage & Gastronomy Trail',
    activities: (dest, recs) => [
      `Chef-inspired morning tour of local markets discovering authentic ingredients`,
      `Interactive tasting masterclass with regional culinary masters`,
      recs[0] ? `Afternoon leisurely exploration near ${recs[0]}` : `Stroll through vibrant food streets and landmark bakeries`,
      `Multi-course dinner at a renowned local restaurant`
    ]
  },
  {
    theme: () => 'Art, Living Culture & Architecture',
    activities: (dest, recs) => [
      `Private gallery and colonial architecture walk with a local historian`,
      recs[1] ? `Guided walkthrough of ${recs[1]} and surrounding heritage quarter` : `Explore contemporary art spaces and heritage buildings`,
      `Boutique discovery of handcrafted textiles and regional crafts`,
      `Rooftop terrace dining with panoramic nighttime views`
    ]
  },
  {
    theme: () => 'Hidden Bastions & Secluded Coves',
    activities: (dest, recs) => [
      `Morning discovery of lesser-known bastions and peaceful coastal alcoves`,
      recs[2] ? `Visit ${recs[2]} during quiet mid-day hours` : `Off-the-beaten-path walking excursion with scenic lookout points`,
      `Al fresco lunch overlooking the tranquil waterfront`,
      `Sunset coastal stroll followed by dinner at a boutique bistro`
    ]
  }
];

function ItineraryPanel({ plan, setPlan, onReset, onSave, onMenuOpen, shareWithCommunity, setShareWithCommunity }) {
  const [tab, setTab] = useState('itinerary');
  const [mapFocusMode, setMapFocusMode] = useState(null);
  const [saving, setSaving] = useState(false);
  const [showConciergeModal, setShowConciergeModal] = useState(false);
  const [conciergeNotes, setConciergeNotes] = useState('');
  const [regenCycles, setRegenCycles] = useState({});
  const [selectedHotelId, setSelectedHotelId] = useState(() => {
    const defaultSel = plan.hotel_options?.find(h => h.selected);
    return defaultSel ? defaultSel.id : null;
  });
  useEffect(() => {
    const defaultSel = plan.hotel_options?.find(h => h.selected);
    setSelectedHotelId(defaultSel ? defaultSel.id : null);
  }, [plan.hotel_options]);
  const [transportTier, setTransportTier] = useState(() => {
    const baseTier = plan.quote?.base_costs?.baseline_tier;
    if (baseTier === 'standard' || baseTier === 'chauffeur') return baseTier;
    const tp = (plan.extracted_requirements?.transport_preference || '').toLowerCase();
    return /local transit|public transit|shared|bus|train|rail|metro|bike|scooter|motorcycle/.test(tp) ? 'standard' : 'chauffeur';
  });
  useEffect(() => {
    const baseTier = plan.quote?.base_costs?.baseline_tier;
    if (baseTier === 'standard' || baseTier === 'chauffeur') {
      setTransportTier(baseTier);
    } else {
      const tp = (plan.extracted_requirements?.transport_preference || '').toLowerCase();
      setTransportTier(/local transit|public transit|shared|bus|train|rail|metro|bike|scooter|motorcycle/.test(tp) ? 'standard' : 'chauffeur');
    }
  }, [plan.quote?.base_costs?.baseline_tier, plan.extracted_requirements?.transport_preference]);

  const destination = plan.extracted_requirements?.destination || 'Your Destination';
  const duration = plan.extracted_requirements?.duration_days || plan.itinerary?.length || 1;
  const nights = Math.max(duration - 1, 1);
  const groupSize = plan.extracted_requirements?.group_size || 1;
  const travelStyle = plan.extracted_requirements?.travel_style || '';
  const quoteCurrency = plan.quote?.currency || plan.extracted_requirements?.budget_currency || 'USD';

  // Ensure hotel options exist
  const hotelOptions = plan.hotel_options && plan.hotel_options.length > 0 ? plan.hotel_options : [
    {
      id: 'hotel-1',
      name: `${destination} Heritage Atelier Resort`,
      rating: 4.8,
      reviews_count: 520,
      address: `Scenic Ridge, ${destination}`,
      description: `Bespoke colonial heritage luxury resort with panoramic valley views, private gardens, and concierge atelier service.`,
      vibe: 'Lakefront Heritage',
      price_per_night: Math.round((plan.quote?.base_costs?.accommodation || 1800) / nights),
      image: 'https://images.unsplash.com/photo-1566073771259-6a8506099945?q=80&w=800&auto=format&fit=crop',
      selected: true
    },
    {
      id: 'hotel-2',
      name: `Villa Retreat & Spa ${destination}`,
      rating: 4.6,
      reviews_count: 340,
      address: `Promenade Path, ${destination}`,
      description: `Intimate boutique pine villa surrounded by misty cedar woodlands with organic farm-to-table dining.`,
      vibe: 'Boutique Pine Villa',
      price_per_night: Math.round(((plan.quote?.base_costs?.accommodation || 1800) / nights) * 1.2),
      image: 'https://images.unsplash.com/photo-1582719508461-905c673771fd?q=80&w=800&auto=format&fit=crop',
      selected: false
    },
    {
      id: 'hotel-3',
      name: `${destination} Valley Homestay & Atelier`,
      rating: 4.4,
      reviews_count: 210,
      address: `Lakeview Road, ${destination}`,
      description: `Peaceful scenic alpine retreat offering authentic local hospitality, homemade breakfasts, and sunset terraces.`,
      vibe: 'Scenic Cozy Homestay',
      price_per_night: Math.round(((plan.quote?.base_costs?.accommodation || 1800) / nights) * 0.8),
      image: 'https://images.unsplash.com/photo-1571896349842-33c89424de2d?q=80&w=800&auto=format&fit=crop',
      selected: false
    }
  ];

  const selectedHotel = hotelOptions.find(h => h.id === selectedHotelId) || null;

  function handleClearHotel() {
    setSelectedHotelId(null);
    const currentDining = plan.quote?.base_costs?.dining ?? 0;
    const currentTransit = plan.quote?.base_costs?.transport ?? 0;
    const currentActs = plan.quote?.base_costs?.activities ?? 0;
    const newTotalBase = currentDining + currentTransit + currentActs;
    const markupPct = plan.quote?.commission?.markup_percentage ?? 10;
    const markupAmt = Math.round(newTotalBase * (markupPct / 100));
    const newTotalPrice = newTotalBase + markupAmt;

    const updatedHotelOptions = hotelOptions.map(h => ({ ...h, selected: false }));
    setPlan({
      ...plan,
      hotel_options: updatedHotelOptions,
      quote: {
        ...plan.quote,
        base_costs: {
          ...plan.quote?.base_costs,
          accommodation: 0,
          total_base: newTotalBase,
        },
        commission: { markup_percentage: markupPct, amount: markupAmt },
        total_client_price: newTotalPrice,
        total_price: newTotalPrice,
        base_cost: newTotalBase,
        markup_amount: markupAmt,
        per_person: Math.round(newTotalPrice / Math.max(groupSize, 1)),
        per_day: Math.round(newTotalPrice / Math.max(duration, 1)),
        expense_distribution: newTotalBase > 0 ? {
          accommodation_pct: 0,
          dining_pct: Math.round((currentDining / newTotalBase) * 100),
          transport_pct: Math.round((currentTransit / newTotalBase) * 100),
          activities_pct: Math.round((currentActs / newTotalBase) * 100),
        } : { accommodation_pct: 0, dining_pct: 35, transport_pct: 35, activities_pct: 30 },
        itemized_breakdown: {
          ...plan.quote?.itemized_breakdown,
          accommodation: {
            label: 'No overnight stay selected',
            nights: 0,
            rate_per_night: 0,
            subtotal: 0,
          },
        },
      },
    });
  }

  function handleSelectHotel(hotel) {
    setSelectedHotelId(hotel.id);
    const newAccomCost = hotel.price_per_night * nights;

    const currentDining = plan.quote?.base_costs?.dining ?? Math.round((plan.quote?.base_costs?.total_base || 2000) * 0.20);
    const currentTransit = plan.quote?.base_costs?.transport ?? Math.round((plan.quote?.base_costs?.total_base || 2000) * 0.20);
    const currentActs = plan.quote?.base_costs?.activities ?? Math.round((plan.quote?.base_costs?.total_base || 2000) * 0.15);

    const newTotalBase = newAccomCost + currentDining + currentTransit + currentActs;
    const markupPct = plan.quote?.commission?.markup_percentage ?? 10;
    const markupAmt = Math.round(newTotalBase * (markupPct / 100));
    const newTotalPrice = newTotalBase + markupAmt;

    const updatedHotelOptions = hotelOptions.map(h => ({
      ...h,
      selected: h.id === hotel.id
    }));

    const updatedQuote = {
      ...plan.quote,
      base_costs: {
        ...plan.quote?.base_costs,
        accommodation: newAccomCost,
        total_base: newTotalBase,
      },
      commission: {
        markup_percentage: markupPct,
        amount: markupAmt,
      },
      total_client_price: newTotalPrice,
      total_price: newTotalPrice,
      base_cost: newTotalBase,
      markup_amount: markupAmt,
      per_person: Math.round(newTotalPrice / Math.max(groupSize, 1)),
      per_day: Math.round(newTotalPrice / Math.max(duration, 1)),
      expense_distribution: {
        accommodation_pct: Math.round((newAccomCost / newTotalBase) * 100),
        dining_pct: Math.round((currentDining / newTotalBase) * 100),
        transport_pct: Math.round((currentTransit / newTotalBase) * 100),
        activities_pct: Math.round((currentActs / newTotalBase) * 100),
      },
      itemized_breakdown: {
        ...plan.quote?.itemized_breakdown,
        accommodation: {
          label: `Boutique Stay: ${hotel.name}`,
          nights: nights,
          rate_per_night: hotel.price_per_night,
          subtotal: newAccomCost,
        }
      }
    };

    setPlan({
      ...plan,
      hotel_options: updatedHotelOptions,
      quote: updatedQuote
    });
  }

  function handleToggleTransport(tier) {
    setTransportTier(tier);
    const fallbackTransit = plan.quote?.base_costs?.transport ?? Math.round((plan.quote?.base_costs?.total_base || 2000) * 0.20);
    const origTransport = plan.quote?.base_costs?.original_transport ?? fallbackTransit;
    const baseTier = plan.quote?.base_costs?.baseline_tier || 'chauffeur';
    const chauffeurTransit = baseTier === 'standard' ? Math.round(origTransport / 0.55) : origTransport;
    const standardTransit = Math.round(chauffeurTransit * 0.55);
    const baseTransit = tier === 'standard' ? standardTransit : chauffeurTransit;

    const currentAccom = selectedHotel ? (plan.quote?.base_costs?.accommodation ?? (selectedHotel.price_per_night * nights)) : 0;
    const currentDining = plan.quote?.base_costs?.dining ?? Math.round((plan.quote?.base_costs?.total_base || 2000) * 0.20);
    const currentActs = plan.quote?.base_costs?.activities ?? Math.round((plan.quote?.base_costs?.total_base || 2000) * 0.15);

    const newTotalBase = currentAccom + currentDining + baseTransit + currentActs;
    const markupPct = plan.quote?.commission?.markup_percentage ?? 10;
    const markupAmt = Math.round(newTotalBase * (markupPct / 100));
    const newTotalPrice = newTotalBase + markupAmt;

    const safeBase = Math.max(newTotalBase, 1);
    const updatedQuote = {
      ...plan.quote,
      base_costs: {
        ...plan.quote?.base_costs,
        transport: baseTransit,
        original_transport: origTransport,
        baseline_tier: baseTier,
        total_base: newTotalBase,
      },
      commission: {
        markup_percentage: markupPct,
        amount: markupAmt,
      },
      total_client_price: newTotalPrice,
      total_price: newTotalPrice,
      base_cost: newTotalBase,
      markup_amount: markupAmt,
      per_person: Math.round(newTotalPrice / Math.max(groupSize, 1)),
      per_day: Math.round(newTotalPrice / Math.max(duration, 1)),
      expense_distribution: {
        accommodation_pct: Math.round((currentAccom / safeBase) * 100),
        dining_pct: Math.round((currentDining / safeBase) * 100),
        transport_pct: Math.round((baseTransit / safeBase) * 100),
        activities_pct: Math.round((currentActs / safeBase) * 100),
      },
      itemized_breakdown: {
        ...plan.quote?.itemized_breakdown,
        transport: {
          ...plan.quote?.itemized_breakdown?.transport,
          label: tier === 'standard' ? 'Local Transit & Shared Rides' : 'Private Cab / Car Transfers',
          days: duration,
          daily_rate: Math.round(baseTransit / Math.max(duration, 1)),
          subtotal: baseTransit,
        },
      },
    };

    setPlan({
      ...plan,
      quote: updatedQuote
    });
  }

  function handleRegenerateDay(dayNum) {
    const cycle = (regenCycles[dayNum] || 0) + 1;
    setRegenCycles(prev => ({ ...prev, [dayNum]: cycle }));

    const dest = plan.extracted_requirements?.destination || 'Destination';
    const recs = plan.recommendations || [];

    const paletteIndex = (dayNum + cycle - 1) % THEMATIC_PALETTES.length;
    const palette = THEMATIC_PALETTES[paletteIndex];

    const newTitle = palette.theme(dayNum);
    const newActivities = palette.activities(dest, recs);

    const newItinerary = plan.itinerary.map(d => {
      if (d.day === dayNum) {
        return {
          ...d,
          title: newTitle,
          activities: newActivities,
        };
      }
      return d;
    });

    setPlan({ ...plan, itinerary: newItinerary });
  }

  const tabs = [
    { key: 'itinerary', label: 'Itinerary' },
    { key: 'stays', label: 'Where to Stay' },
    { key: 'map', label: 'Map' },
    { key: 'quote', label: 'Quote Breakdown' },
    { key: 'info', label: 'Trip Info' },
  ];

  const totalPrice = plan.quote?.total_client_price ?? plan.quote?.total_price ?? 0;
  const baseCost = plan.quote?.base_costs?.total_base ?? plan.quote?.base_cost ?? 0;
  const markupPct = plan.quote?.commission?.markup_percentage ?? plan.quote?.markup_percentage ?? 10;
  const markupAmount = plan.quote?.commission?.amount ?? plan.quote?.markup_amount ?? Math.round(baseCost * (markupPct / 100));
  const perPerson = plan.quote?.per_person ?? Math.round(totalPrice / Math.max(groupSize, 1));
  const perDay = plan.quote?.per_day ?? Math.round(totalPrice / Math.max(duration, 1));

  const accomCost = plan.quote?.base_costs?.accommodation ?? 0;
  const diningCost = plan.quote?.base_costs?.dining ?? Math.round(baseCost * 0.20);
  const transitCost = plan.quote?.base_costs?.transport ?? Math.round(baseCost * 0.20);
  const actsCost = plan.quote?.base_costs?.activities ?? Math.round(baseCost * 0.15);

  const distribution = plan.quote?.expense_distribution || {
    accommodation_pct: 45,
    dining_pct: 20,
    transport_pct: 20,
    activities_pct: 15
  };

  const weather = plan.weather_summary;

  return (
    <div style={{
      flex: 1, display: 'flex', flexDirection: 'column',
      backgroundColor: '#F2EBE4', height: '100%', overflow: 'hidden',
    }}>
      {/* Panel header */}
      <div style={{
        padding: '24px 32px 0', flexShrink: 0,
        borderBottom: '1px solid rgba(13,20,27,0.1)',
        backgroundColor: '#F2EBE4'
      }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 16 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <span style={{ fontSize: '0.65rem', color: '#969696', letterSpacing: '0.1em', textTransform: 'uppercase', fontWeight: 600 }}>
                Your Trip Plan
              </span>
              {weather && (
                <span style={{
                  display: 'inline-flex', alignItems: 'center', gap: 5,
                  fontSize: '0.66rem', fontWeight: 600, color: '#0369a1',
                  backgroundColor: 'rgba(3, 105, 161, 0.08)', border: '1px solid rgba(3, 105, 161, 0.2)',
                  padding: '2px 8px', borderRadius: 9999
                }} title={weather.tip}>
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z" />
                  </svg>
                  <span>{weather.temperature_c}°C · {weather.condition}</span>
                </span>
              )}
            </div>

            <h2 style={{ fontSize: '1.45rem', fontWeight: 700, color: '#0D141B', letterSpacing: '-0.025em', margin: 0 }}>
              {destination}
            </h2>

            <p style={{ fontSize: '0.78rem', color: '#6b7280', margin: '4px 0 0' }}>
              {duration} {duration === 1 ? 'day' : 'days'} ({nights} {nights === 1 ? 'night' : 'nights'}) ·{' '}
              {groupSize} guest{groupSize !== 1 ? 's' : ''} ·{' '}
              <strong style={{ color: '#0D141B' }}>{selectedHotel ? selectedHotel.name : 'No stay selected'}</strong>
              {travelStyle ? ` · ${travelStyle}` : ''}
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              onClick={onReset}
              style={{
                background: 'none', border: '1.5px solid rgba(13,20,27,0.2)',
                borderRadius: 9999, padding: '7px 14px',
                fontSize: '0.72rem', color: '#6b7280',
                cursor: 'pointer', fontFamily: 'inherit',
                transition: 'all 0.15s ease',
              }}
              onMouseEnter={e => {
                e.currentTarget.style.backgroundColor = '#0D141B';
                e.currentTarget.style.color = '#FFFFFF';
                e.currentTarget.style.borderColor = '#0D141B';
              }}
              onMouseLeave={e => {
                e.currentTarget.style.backgroundColor = 'transparent';
                e.currentTarget.style.color = '#6b7280';
                e.currentTarget.style.borderColor = 'rgba(13,20,27,0.2)';
              }}
              title="Start a new travel plan"
            >
              New trip ↺
            </button>
            <button
              onClick={() => setShareWithCommunity(prev => !prev)}
              type="button"
              style={{
                background: shareWithCommunity ? 'rgba(16, 185, 129, 0.12)' : 'rgba(13,20,27,0.05)',
                border: shareWithCommunity ? '1px solid rgba(16, 185, 129, 0.35)' : '1px solid rgba(13,20,27,0.14)',
                borderRadius: 9999, padding: '6px 12px',
                fontSize: '0.7rem', color: shareWithCommunity ? '#047857' : '#6B7280', fontWeight: 600,
                cursor: 'pointer', fontFamily: 'inherit', transition: 'all 0.15s ease',
              }}
              title="Let other travelers see this itinerary for inspiration"
            >
              {shareWithCommunity ? 'Public Plan ✓' : 'Private Plan'}
            </button>
            <button
              onClick={async () => {
                setSaving(true);
                await onSave(false);
                setSaving(false);
              }}
              disabled={saving}
              style={{
                backgroundColor: '#0D141B', border: 'none',
                borderRadius: 9999, padding: '8px 18px',
                fontSize: '0.74rem', color: '#F2EBE4', fontWeight: 600,
                cursor: saving ? 'not-allowed' : 'pointer', fontFamily: 'inherit',
                display: 'flex', alignItems: 'center', gap: 6,
                transition: 'all 0.18s ease',
              }}
              title="Save this trip to your account"
            >
              {saving ? <Spinner size={12} color="#F2EBE4" /> : 'Save Plan'}
            </button>
            <Hamburger onOpen={onMenuOpen} light={false} />
          </div>
        </div>

        {/* Tabs Bar */}
        <div style={{ display: 'flex', gap: 0 }}>
          {tabs.map(t => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              style={{
                padding: '10px 18px',
                background: 'none', border: 'none',
                borderBottom: tab === t.key ? '2px solid #0D141B' : '2px solid transparent',
                color: tab === t.key ? '#0D141B' : '#969696',
                fontSize: '0.8rem', fontWeight: tab === t.key ? 700 : 500,
                cursor: 'pointer', fontFamily: 'inherit',
                transition: 'color 0.2s',
              }}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tab content */}
      <div className="no-scrollbar" style={{ flex: 1, overflowY: 'auto', padding: '24px 32px 36px' }}>

        {/* ── ITINERARY TAB ── */}
        {tab === 'itinerary' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Journey Route & Google Maps Navigation Strip */}
            {plan.origin_travel && (
              <div
                style={{
                  backgroundColor: '#FFFFFF',
                  borderRadius: 14,
                  padding: '12px 16px',
                  border: '1px solid rgba(21,128,61,0.22)',
                  boxShadow: '0 2px 10px rgba(13,20,27,0.04)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '0.67rem', fontWeight: 700, color: '#15803D', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    Journey Route Overview
                  </div>
                  <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#0D141B', marginTop: 2 }}>
                    🏠 {plan.origin_travel.origin_short || plan.origin_travel.origin} → 📍 {plan.origin_travel.destination_short || destination}
                    <span style={{ fontWeight: 500, color: '#4B5563' }}>
                      {' '}· {Math.round(plan.origin_travel.distance_km || 0).toLocaleString()} km
                      {plan.origin_travel.drive_duration_text ? ` (${plan.origin_travel.drive_duration_text})` : ''}
                    </span>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => {
                      setMapFocusMode('journey');
                      setTab('map');
                    }}
                    style={{
                      padding: '6px 13px',
                      borderRadius: 9999,
                      border: '1px solid rgba(13,20,27,0.18)',
                      backgroundColor: '#FFFFFF',
                      color: '#0D141B',
                      fontSize: '0.72rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      fontFamily: 'inherit',
                    }}
                  >
                    🛣️ View Route on Map
                  </button>
                  {plan.origin_travel.google_maps_directions_url && (
                    <a
                      href={plan.origin_travel.google_maps_directions_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        padding: '6px 13px',
                        borderRadius: 9999,
                        backgroundColor: '#0D141B',
                        color: '#F2EBE4',
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        textDecoration: 'none',
                      }}
                    >
                      Start Directions in Google Maps ↗
                    </a>
                  )}
                </div>
              </div>
            )}

            {/* Quick Stays Carousel in Itinerary */}
            <CuratedStaysSelector
              hotels={hotelOptions}
              selectedHotelId={selectedHotelId}
              onSelectHotel={handleSelectHotel}
              onClearHotel={handleClearHotel}
              currency={quoteCurrency}
            />

            {/* Day by Day Cards */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
              <h3 style={{ fontSize: '0.9rem', fontWeight: 700, color: '#0D141B', margin: 0, letterSpacing: '-0.01em' }}>
                Day-by-Day Itinerary
              </h3>
              <span style={{ fontSize: '0.72rem', color: '#6B7280' }}>
                All days expanded · Double-click titles or click text to edit
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {plan.itinerary?.map(day => (
                <DayCard
                  key={day.day}
                  day={day}
                  destination={destination}
                  recommendations={plan.recommendations}
                  onUpdateDay={(updatedDay) => {
                    const newItinerary = plan.itinerary.map(d => d.day === updatedDay.day ? updatedDay : d);
                    setPlan({ ...plan, itinerary: newItinerary });
                  }}
                  onRegenerateDay={handleRegenerateDay}
                />
              ))}
            </div>
          </div>
        )}

        {/* ── CURATED STAYS DEDICATED TAB ── */}
        {tab === 'stays' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div>
              <h3 style={{ fontSize: '1.1rem', fontWeight: 700, color: '#0D141B', margin: '0 0 4px' }}>
                Curated Accommodations in {destination}
              </h3>
              <p style={{ fontSize: '0.78rem', color: '#6B7280', margin: 0 }}>
                Select a hotel below to automatically update your trip quote and booking itinerary.
              </p>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {hotelOptions.map(hotel => {
                const isSelected = hotel.id === selectedHotelId;
                return (
                  <div
                    key={hotel.id}
                    onClick={() => handleSelectHotel(hotel)}
                    style={{
                      borderRadius: 18,
                      overflow: 'hidden',
                      backgroundColor: isSelected ? '#FFFFFF' : 'rgba(255,255,255,0.7)',
                      border: isSelected ? '2px solid #0D141B' : '1px solid rgba(13,20,27,0.1)',
                      boxShadow: isSelected ? '0 8px 24px rgba(13,20,27,0.1)' : 'none',
                      cursor: 'pointer',
                      display: 'flex',
                      gap: 20,
                      padding: 18,
                      transition: 'all 0.2s ease',
                      position: 'relative'
                    }}
                  >
                    <img
                      src={hotel.image}
                      alt={hotel.name}
                      style={{ width: 180, height: 130, borderRadius: 12, objectFit: 'cover', flexShrink: 0 }}
                    />

                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                          <span style={{
                            fontSize: '0.64rem', fontWeight: 700, color: '#C4A15B',
                            backgroundColor: 'rgba(196,161,91,0.14)', padding: '2px 8px', borderRadius: 6,
                            textTransform: 'uppercase'
                          }}>
                            {hotel.vibe || 'Boutique Stay'}
                          </span>

                          {isSelected && (
                            <span style={{
                              backgroundColor: '#0D141B', color: '#F2EBE4',
                              fontSize: '0.66rem', fontWeight: 700, padding: '3px 10px', borderRadius: 9999
                            }}>
                              Active Choice ✓
                            </span>
                          )}
                        </div>

                        <h4 style={{ fontSize: '1rem', fontWeight: 700, color: '#0D141B', margin: '4px 0' }}>
                          {hotel.name}
                        </h4>

                        <p style={{ fontSize: '0.72rem', color: '#6B7280', margin: '0 0 6px', display: 'flex', alignItems: 'center', gap: 4 }}>
                          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>
                          <span>{hotel.address}</span>
                        </p>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                          <span style={{ fontSize: '0.78rem', color: '#eab308', fontWeight: 700 }}>★ {hotel.rating}</span>
                          <span style={{ fontSize: '0.72rem', color: '#6B7280' }}>({hotel.reviews_count || 120} verified traveler reviews)</span>
                        </div>

                        <p style={{ fontSize: '0.76rem', color: '#4B5563', lineHeight: 1.45, margin: 0 }}>
                          {hotel.description}
                        </p>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 10, borderTop: '1px solid rgba(13,20,27,0.06)' }}>
                        <div>
                          <span style={{ fontSize: '1.05rem', fontWeight: 700, color: '#0D141B' }}>
                            {formatCurrency(hotel.price_per_night, quoteCurrency)}
                          </span>
                          <span style={{ fontSize: '0.72rem', color: '#6B7280' }}> / night · {nights} nights total: {formatCurrency(hotel.price_per_night * nights, quoteCurrency)}</span>
                        </div>

                        <button
                          type="button"
                          style={{
                            padding: '6px 16px', borderRadius: 9999,
                            fontSize: '0.75rem', fontWeight: 700,
                            border: 'none', cursor: 'pointer',
                            backgroundColor: isSelected ? '#0D141B' : 'rgba(13,20,27,0.08)',
                            color: isSelected ? '#F2EBE4' : '#0D141B'
                          }}
                        >
                          {isSelected ? 'Selected Stay ✓' : 'Select This Stay'}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ── QUOTE TAB ── */}
        {tab === 'quote' && plan.quote && (
          <TripBudgetBreakdown
            totalBudget={totalPrice}
            currency={quoteCurrency}
            duration={duration}
            groupSize={groupSize}
            selectedHotel={selectedHotel}
            accomCost={accomCost}
            diningCost={diningCost}
            transitCost={transitCost}
            actsCost={actsCost}
            markupAmount={markupAmount}
            markupPct={markupPct}
            transportTier={transportTier}
            onChangeTransportTier={handleToggleTransport}
            onBrowseStays={() => setTab('stays')}
            originTravel={plan.origin_travel}
            transportPreference={plan.extracted_requirements?.transport_preference}
          />
        )}

        {/* ── MAP TAB ── */}
        {tab === 'map' && (
          <TripMapView
            mapData={plan.map_data}
            destination={destination}
            selectedHotel={selectedHotel}
            originTravel={plan.origin_travel}
            transportPreference={plan.extracted_requirements?.transport_preference}
            itinerary={plan.itinerary}
            preferredViewMode={mapFocusMode}
          />
        )}

        {/* ── TRIP INFO TAB ── */}
        {tab === 'info' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Live Weather Card */}
            {weather && (
              <div style={{
                backgroundColor: '#FFFFFF', borderRadius: 16, padding: '18px 20px',
                border: '1px solid rgba(13,20,27,0.08)', boxShadow: '0 2px 10px rgba(13,20,27,0.03)',
                display: 'flex', alignItems: 'center', justifyContent: 'space-between'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                  <div style={{
                    width: 44, height: 44, borderRadius: 12,
                    backgroundColor: 'rgba(3, 105, 161, 0.08)', color: '#0369a1',
                    border: '1px solid rgba(3, 105, 161, 0.18)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    flexShrink: 0
                  }}>
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z" />
                    </svg>
                  </div>
                  <div>
                    <span style={{ fontSize: '0.66rem', fontWeight: 700, color: '#0369a1', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                      Live Weather in {destination}
                    </span>
                    <h4 style={{ fontSize: '1.1rem', fontWeight: 700, color: '#0D141B', margin: '2px 0 4px' }}>
                      {weather.temperature_c}°C · {weather.condition}
                    </h4>
                    <p style={{ fontSize: '0.74rem', color: '#6B7280', margin: 0 }}>
                      Wind: {weather.wind_kmph} km/h · Precipitation: {weather.precipitation}
                    </p>
                  </div>
                </div>

                <div style={{ maxWidth: 240, textAlign: 'right' }}>
                  <span style={{ fontSize: '0.72rem', color: '#4B5563', lineHeight: 1.4, display: 'block' }}>
                    {weather.tip}
                  </span>
                </div>
              </div>
            )}

            {/* Seasonal Timing & Conditions Advisory Card */}
            {plan.seasonal_info && (
              <div style={{
                backgroundColor: plan.seasonal_info.suitability === 'peak'
                  ? 'rgba(16,185,129,0.08)'
                  : (plan.seasonal_info.suitability === 'caution' || plan.seasonal_info.suitability === 'off_season')
                    ? 'rgba(217,119,6,0.09)'
                    : '#FFFFFF',
                borderRadius: 16,
                padding: '15px 18px',
                border: plan.seasonal_info.suitability === 'peak'
                  ? '1px solid rgba(16,185,129,0.24)'
                  : (plan.seasonal_info.suitability === 'caution' || plan.seasonal_info.suitability === 'off_season')
                    ? '1px solid rgba(217,119,6,0.28)'
                    : '1px solid rgba(13,20,27,0.08)',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 6, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '0.74rem', fontWeight: 700, color: '#0D141B', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    Seasonal Fit · {plan.seasonal_info.season_label}
                  </span>
                  <span style={{
                    fontSize: '0.7rem', fontWeight: 700, padding: '3px 10px', borderRadius: 9999,
                    backgroundColor: '#0D141B', color: '#F2EBE4',
                  }}>
                    {plan.seasonal_info.seasonal_badge}
                  </span>
                </div>
                <p style={{ margin: 0, fontSize: '0.78rem', color: '#374151', lineHeight: 1.5 }}>
                  {plan.seasonal_info.advisory}
                </p>
              </div>
            )}

            {/* Multi-Constraint RAG Evaluation & Grounding Audit */}
            {plan.validation && (
              <div style={{
                backgroundColor: '#FFFFFF', borderRadius: 16, padding: '16px 20px',
                border: '1px solid rgba(13,20,27,0.08)', boxShadow: '0 2px 10px rgba(13,20,27,0.03)',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 8 }}>
                  <span style={{ fontSize: '0.74rem', fontWeight: 700, color: '#0D141B', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    Plan Verification & Grounding
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <span style={{
                      fontSize: '0.68rem', fontWeight: 700, padding: '3px 9px', borderRadius: 9999,
                      backgroundColor: 'rgba(16,185,129,0.12)', color: '#065F46',
                    }}>
                      {plan.validation.checked_constraints?.length || 0} Constraints Verified
                    </span>
                    {plan.validation.grounding_score != null && (
                      <span style={{
                        fontSize: '0.68rem', fontWeight: 700, padding: '3px 9px', borderRadius: 9999,
                        backgroundColor: 'rgba(196,161,91,0.18)', color: '#854D0E',
                      }}>
                        {Math.round(plan.validation.grounding_score * 100)}% Place Grounding
                      </span>
                    )}
                  </div>
                </div>
                {plan.validation.warnings?.length > 0 ? (
                  <ul style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: '0.75rem', color: '#4B5563', lineHeight: 1.55 }}>
                    {plan.validation.warnings.slice(0, 4).map((w, idx) => (
                      <li key={idx}>{w}</li>
                    ))}
                  </ul>
                ) : (
                  <p style={{ margin: 0, fontSize: '0.76rem', color: '#065F46' }}>
                    All itinerary stops, timing windows, budget targets, and seasonal checks passed cleanly.
                  </p>
                )}
              </div>
            )}

            {/* Destination Overview */}
            {plan.destination_overview && (
              <div style={{
                backgroundColor: '#FFFFFF', borderRadius: 16, padding: '18px 20px',
                border: '1px solid rgba(13,20,27,0.08)', boxShadow: '0 2px 10px rgba(13,20,27,0.03)'
              }}>
                <h4 style={{ fontSize: '0.86rem', fontWeight: 700, color: '#0D141B', margin: '0 0 8px' }}>
                  About {destination}
                </h4>
                <p style={{ fontSize: '0.78rem', color: '#4B5563', lineHeight: 1.6, margin: 0 }}>
                  {plan.destination_overview}
                </p>
              </div>
            )}

            {/* Recommendations */}
            {plan.recommendations?.length > 0 && (
              <div>
                <p style={{ fontSize: '0.72rem', fontWeight: 700, color: '#0D141B', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 12 }}>
                  Top Destination Highlights & Recommendations
                </p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {plan.recommendations.map((rec, i) => {
                    const isHotel = /hotel|resort|stay|villa|inn|hostel|lodge/i.test(rec);
                    return (
                      <div key={i} style={{
                        display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px',
                        backgroundColor: '#FFFFFF', borderRadius: 12,
                        border: '1px solid rgba(13,20,27,0.08)',
                      }}>
                        <span style={{
                          fontSize: '0.66rem',
                          fontWeight: 700,
                          letterSpacing: '0.06em',
                          textTransform: 'uppercase',
                          padding: '3px 8px',
                          borderRadius: 6,
                          backgroundColor: isHotel ? 'rgba(59, 130, 246, 0.1)' : 'rgba(13, 20, 27, 0.07)',
                          color: isHotel ? '#2563eb' : '#0D141B',
                          flexShrink: 0,
                        }}>
                          {isHotel ? 'Stay' : 'Spot'}
                        </span>
                        <span style={{ fontSize: '0.82rem', color: '#0D141B', lineHeight: 1.5 }}>{rec}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Requirements summary */}
            {plan.extracted_requirements && (
              <div>
                <p style={{ fontSize: '0.72rem', fontWeight: 700, color: '#0D141B', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 12 }}>
                  Booking Parameters
                </p>
                {[
                  ['Destination', plan.extracted_requirements.destination],
                  ['Origin & Distance', plan.origin_travel ? `${plan.origin_travel.origin_short || plan.origin_travel.origin} → ${Math.round(plan.origin_travel.distance_km).toLocaleString()} km${plan.origin_travel.drive_duration_text ? ` (${plan.origin_travel.drive_duration_text})` : ''}` : null],
                  ['Travel & Transport', plan.extracted_requirements.transport_preference],
                  ['Travel Dates', plan.extracted_requirements.start_date ? `${plan.extracted_requirements.start_date}${plan.extracted_requirements.end_date ? ` → ${plan.extracted_requirements.end_date}` : ''}` : null],
                  ['Duration', `${duration} ${duration === 1 ? 'day' : 'days'} (${nights} nights)`],
                  ['Group size', `${groupSize} ${groupSize === 1 ? 'traveler' : 'travelers'}`],
                  ['Travel style', travelStyle || 'Balanced Discovery'],
                  ['Target Budget', plan.extracted_requirements.budget_amount ? formatCurrency(plan.extracted_requirements.budget_amount, plan.extracted_requirements.budget_currency) : '—'],
                  ['Interests', plan.extracted_requirements.interests?.length > 0 ? plan.extracted_requirements.interests.join(', ') : '—'],
                ].filter(([, v]) => v).map(([k, v]) => (
                  <div key={k} style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid rgba(13,20,27,0.07)' }}>
                    <span style={{ fontSize: '0.8rem', color: '#6b7280' }}>{k}</span>
                    <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#0D141B', maxWidth: 220, textAlign: 'right' }}>{v}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}


/* ── Planner chat panel ─────────────────────────────────────────────────── */

function ArrowRight() {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12h14" /><path d="M12 5l7 7-7 7" />
    </svg>
  );
}

function TypingBubble() {
  return (
    <div style={{
      display: 'inline-flex', alignItems: 'center', gap: 4,
      padding: '10px 16px', borderRadius: 12,
      backgroundColor: 'rgba(13,20,27,0.06)',
    }}>
      <span className="dot-pulse" style={{ color: '#969696', display: 'flex', gap: 3 }}>
        <span /><span /><span />
      </span>
    </div>
  );
}

function FormattedMessage({ text }) {
  if (!text) return null;
  const paragraphs = text.split(/\n\n+/);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {paragraphs.map((p, pIdx) => {
        const lines = p.split('\n');
        return (
          <div key={pIdx}>
            {lines.map((line, lIdx) => {
              const trimmedLine = line.trim();
              const isBullet = trimmedLine.startsWith('- ') || trimmedLine.startsWith('• ') || trimmedLine.startsWith('* ');
              const cleanLine = isBullet ? trimmedLine.slice(2) : line;
              const parts = cleanLine.split(/(\*\*[^*]+\*\*)/g);

              return (
                <div key={lIdx} style={{
                  display: isBullet ? 'flex' : 'block',
                  gap: isBullet ? 6 : 0,
                  marginBottom: lIdx < lines.length - 1 ? 4 : 0,
                  lineHeight: 1.6,
                }}>
                  {isBullet && <span style={{ color: '#0D141B', opacity: 0.6, flexShrink: 0 }}>•</span>}
                  <span>
                    {parts.map((part, partIdx) => {
                      if (part.startsWith('**') && part.endsWith('**')) {
                        return <strong key={partIdx} style={{ fontWeight: 600, color: '#0D141B' }}>{part.slice(2, -2)}</strong>;
                      }
                      return part;
                    })}
                  </span>
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

const INITIAL_MESSAGES = [
  {
    role: 'ai',
    text: 'Hey! Tell me where you want to go, how many days you have, your budget, and who is coming — I will put together a practical day-by-day trip plan for you.',
  },
];

const PILLS = [
  { dot: '#f59e0b', text: 'AI destination analysis' },
  { dot: '#fb923c', text: 'Real-time availability' },
  { dot: '#c084fc', text: 'Personalised recommendations' },
];

export default function PlannerPage({ onMenuOpen }) {
  const [searchParams] = useSearchParams();
  const destinationParam = searchParams.get('destination');
  const navigate = useNavigate();

  const { user } = useAuth();
  const [accumulatedReqs, setAccumulatedReqs] = useState(() => ({
    destination: destinationParam || null,
  }));
  const [messages, setMessages] = useState(() => {
    if (destinationParam) {
      return [
        {
          role: 'ai',
          text: `Welcome to VoyageIQ. Planning a custom trip to **${destinationParam}**! Tell me more about your trip — how many days, target travel dates, group size, and your target budget.`,
        },
      ];
    }
    return [...INITIAL_MESSAGES];
  });

  const [query, setQuery]     = useState('');
  const [typing, setTyping]   = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState('');
  const tripIdParam = searchParams.get('trip_id');
  const [editingTripId, setEditingTripId] = useState(tripIdParam ? parseInt(tripIdParam, 10) : null);
  const [plan, setPlan]       = useState(null);
  const [shareWithCommunity, setShareWithCommunity] = useState(true);
  const [pendingSuggestion, setPendingSuggestion] = useState(null);
  const [pendingAgentStep, setPendingAgentStep] = useState(null);
  const [pendingDestOptions, setPendingDestOptions] = useState([]);
  const [customDateInput, setCustomDateInput] = useState('');
  const [customBudgetAmount, setCustomBudgetAmount] = useState('');
  const [customBudgetCurrency, setCustomBudgetCurrency] = useState('');
  const [customOriginInput, setCustomOriginInput] = useState('');
  const [saveOriginAsHome, setSaveOriginAsHome] = useState(true);
  const answeredMsgIdsRef = useRef(new Set());
  const chatRef = useRef(null);

  // Load saved trip back into full Planner workspace when ?trip_id=... is opened
  useEffect(() => {
    if (!tripIdParam) return;
    let active = true;
    (async () => {
      setLoading(true);
      try {
        const [tripData, daysData] = await Promise.all([
          tripsApi.get(tripIdParam),
          itinerariesApi.list(tripIdParam).catch(() => []),
        ]);
        if (!active || !tripData) return;

        const doc = await getDestinationDocument(tripData.destination).catch(() => null);
        if (!active) return;

        const sortedDays = (daysData || []).sort((a, b) => a.day_number - b.day_number);
        const formattedItinerary = sortedDays.map((d) => ({
          day: d.day_number,
          db_id: d.id,
          title: d.title,
          activities: (d.description || '').split(/\\n|\r?\n/).map((s) => s.trim()).filter(Boolean),
          locations: [],
        }));

        const savedStay = tripData.selected_stay || null;
        const durationDays = sortedDays.length || 1;
        const fallbackPerNight = Math.round((tripData.budget || 2000) / Math.max(durationDays, 1) * 0.4);
        let hotels = (doc?.hotels || []).slice(0, 4).map((h, i) => {
          const baseHotel = {
            id: h.id || `hotel-${i + 1}`,
            name: h.name,
            rating: h.rating || 4.5,
            reviews_count: h.user_rating_count || 120,
            address: h.address || tripData.destination,
            description: h.description || `Comfortable stay in ${tripData.destination}`,
            price_per_night: h.price_per_night || fallbackPerNight,
            image: h.image || 'https://images.unsplash.com/photo-1566073771259-6a8506099945?q=80&w=800&auto=format&fit=crop',
            vibe: h.vibe,
            lat: h.lat,
            lng: h.lng,
            selected: false,
          };
          const matchesSaved = savedStay && (
            (savedStay.id && baseHotel.id === savedStay.id) ||
            (savedStay.name && baseHotel.name?.toLowerCase() === savedStay.name.toLowerCase())
          );
          if (matchesSaved) {
            return { ...baseHotel, ...savedStay, selected: true };
          }
          return baseHotel;
        });
        if (savedStay && !hotels.some((h) => h.selected)) {
          hotels = [{ id: savedStay.id || 'hotel-saved', ...savedStay, selected: true }, ...hotels];
        }

        const baseCost = tripData.budget || 0;
        const w0 = doc?.weather?.[0];
        const savedQuote = tripData.quote_details && typeof tripData.quote_details === 'object' ? tripData.quote_details : null;
        const nights = Math.max(durationDays - 1, 1);
        const accomEstimate = savedStay ? (savedStay.price_per_night || 0) * nights : 0;
        const fallbackBaseCost = savedStay && accomEstimate > 0 ? Math.max(baseCost, accomEstimate) : baseCost;
        const loadedCurrency = savedQuote?.currency || 'USD';

        setAccumulatedReqs({
          destination: tripData.destination,
          duration_days: durationDays,
          start_date: tripData.start_date || null,
          end_date: tripData.end_date || null,
          budget_amount: baseCost,
          budget_currency: loadedCurrency,
          group_size: 1,
          travel_style: 'Balanced mix',
          needs_stay: Boolean(savedStay),
        });
        setShareWithCommunity(tripData.is_public !== false);
        setPlan({
          extracted_requirements: {
            destination: tripData.destination,
            duration_days: durationDays,
            start_date: tripData.start_date || null,
            end_date: tripData.end_date || null,
            budget_amount: baseCost,
            budget_currency: loadedCurrency,
            group_size: 1,
            travel_style: 'Balanced',
          },
          itinerary: formattedItinerary,
          hotel_options: hotels,
          recommendations: (doc?.attractions || []).slice(0, 6).map((a) => `${a.name} — ${a.description || a.address || ''}`),
          weather_summary: w0 ? {
            condition: w0.condition,
            temperature_c: w0.temperature_c,
            wind_kmph: w0.wind_kmph,
            precipitation: w0.precipitation_prob,
            tip: `Live weather in ${tripData.destination}.`,
          } : null,
          destination_overview: doc?.overview || '',
          map_data: doc ? {
            center: doc.metadata?.coordinates || null,
            destination: tripData.destination,
            attractions: (doc.attractions || []).slice(0, 8).map((a) => ({ ...a, category: 'attraction' })),
            food_spots: (doc.restaurants || []).slice(0, 12).map((r) => ({ ...r, category: 'food' })),
            hotels: (doc.hotels || []).slice(0, 4).map((h) => ({ ...h, category: 'stay' })),
          } : null,
          quote: savedQuote || {
            currency: loadedCurrency,
            total_client_price: baseCost,
            total_price: baseCost,
            base_cost: baseCost,
            base_costs: {
              accommodation: accomEstimate,
              dining: Math.round(Math.max(0, fallbackBaseCost - accomEstimate) * 0.35),
              transport: Math.round(Math.max(0, fallbackBaseCost - accomEstimate) * 0.35),
              activities: Math.round(Math.max(0, fallbackBaseCost - accomEstimate) * 0.30),
              total_base: baseCost,
            },
            commission: { markup_percentage: 0, amount: 0 },
            itemized_breakdown: {
              accommodation: savedStay
                ? {
                    label: `Stay: ${savedStay.name}`,
                    nights,
                    rate_per_night: savedStay.price_per_night || 0,
                    subtotal: accomEstimate,
                  }
                : { label: 'No overnight stay selected', nights: 0, rate_per_night: 0, subtotal: 0 },
            },
          },
        });
        setMessages([
          {
            role: 'ai',
            text: `Loaded your saved trip for **${tripData.destination}**. Edit any day on the right, browse nearby food spots or the map, and click **Save Plan** when you're ready!`,
          },
        ]);
      } catch (err) {
        console.error('Failed to load saved trip into planner:', err);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [tripIdParam]);

  async function handleSaveTrip(isConciergeRequest = false, conciergeNotes = '') {
    setLoading(true);
    try {
      let finalClientId = searchParams.get('client_id');

      if (!finalClientId) {
        // Resolve a client for traveler
        const clients = await clientsApi.list();
        if (clients.length > 0) {
          finalClientId = clients[0].id;
        } else {
          const newClient = await clientsApi.create({ name: user.name, email: user.email, status: 'lead' });
          finalClientId = newClient.id;
        }
      }

      // Create Trip using validated start_date (or today if missing), DST-safe calendar math
      const duration = plan.extracted_requirements?.duration_days || plan.itinerary?.length || 1;
      const rawStart = plan.extracted_requirements?.start_date || accumulatedReqs.start_date;
      const startDate = rawStart ? new Date(`${rawStart}T00:00:00`) : new Date();
      const endDate = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + Math.max(0, duration - 1));
      const toYmd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const startYmd = toYmd(startDate);
      const endYmd = toYmd(endDate);
      const tripBudget = plan.quote?.total_client_price || plan.quote?.total_price || plan.extracted_requirements?.budget_amount || 0;
      const destName = plan.extracted_requirements?.destination || 'New Trip';
      const selectedStay = (plan.hotel_options || []).find((h) => h.selected) || null;
      const resolvedQuoteCurrency = plan.quote?.currency || plan.extracted_requirements?.budget_currency || 'USD';
      const quoteDetails = plan.quote
        ? { ...plan.quote, currency: plan.quote.currency || resolvedQuoteCurrency }
        : (resolvedQuoteCurrency !== 'USD' ? { currency: resolvedQuoteCurrency } : null);
      let coverImg = plan.cover_image && !plan.cover_image.includes('unsplash.com') ? plan.cover_image : null;
      if (!coverImg && destName !== 'New Trip') {
        coverImg = await fetchPlacePhoto(destName).catch(() => null);
      }

      if (editingTripId) {
        await tripsApi.update(editingTripId, {
          destination: destName,
          start_date: startYmd,
          end_date: endYmd,
          budget: Math.round(tripBudget),
          is_public: shareWithCommunity,
          selected_stay: selectedStay,
          quote_details: quoteDetails,
          ...(coverImg ? { cover_image: coverImg } : {}),
        });
        if (plan.itinerary) {
          for (const day of plan.itinerary) {
            const desc = (day.activities || []).join('\n');
            if (day.db_id) {
              await itinerariesApi.update(editingTripId, day.db_id, {
                day_number: day.day,
                title: day.title || `Day ${day.day}`,
                description: desc,
              });
            } else {
              await itinerariesApi.create(editingTripId, {
                day_number: day.day,
                title: day.title || `Day ${day.day}`,
                description: desc,
              });
            }
          }
        }
        navigate(`/trips/${editingTripId}`);
        return;
      }

      const newTrip = await tripsApi.create({
        client_id: parseInt(finalClientId, 10),
        destination: destName,
        start_date: startYmd,
        end_date: endYmd,
        budget: Math.round(tripBudget),
        status: isConciergeRequest ? 'in_review' : 'planned',
        is_public: shareWithCommunity,
        selected_stay: selectedStay,
        quote_details: quoteDetails,
        client_today: getTodayIso(),
        ...(coverImg ? { cover_image: coverImg } : {}),
      });

      // Create Itineraries
      if (plan.itinerary) {
        for (const day of plan.itinerary) {
           await itinerariesApi.create(newTrip.id, {
             day_number: day.day,
             title: day.title,
             description: day.activities.join('\\n')
           });
        }
      }

      // Navigate to trip detail
      if (user.role === 'organizer') {
        navigate(`/organizer/trips/${newTrip.id}`);
      } else {
        navigate(`/trips/${newTrip.id}`);
      }
    } catch (err) {
      console.error(err);
      setError(err.message || 'Failed to save trip.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (chatRef.current) {
      chatRef.current.scrollTop = chatRef.current.scrollHeight;
    }
  }, [messages, typing]);

  function markAllOptionsAnswered(prevMsgs, chosenText = null, matchExact = false, targetIdx = null) {
    return prevMsgs.map((m, i) => {
      const hasInteractive = Boolean(
        (m.suggestions && m.suggestions.length > 0) ||
        m.isDateChoice ||
        m.showDatePicker ||
        m.showBudgetInput ||
        m.step === 'budget' ||
        m.showOriginInput ||
        m.step === 'origin'
      );
      if (!m.answered && hasInteractive) {
        const isTarget = targetIdx !== null ? i === targetIdx : true;
        const picked = isTarget && chosenText && (!matchExact || m.suggestions?.includes(chosenText))
          ? chosenText
          : (m.selectedOption || null);
        return { ...m, answered: true, selectedOption: picked };
      }
      return m;
    });
  }

  function applyHotelSelectionToPlanState(prev, nextHotelOptions, activeHotel) {
    const dur = prev.extracted_requirements?.duration_days || prev.itinerary?.length || 1;
    const grp = prev.extracted_requirements?.group_size || 1;
    const nights = Math.max(dur - 1, 1);
    const diningC = prev.quote?.base_costs?.dining || 0;
    const transitC = prev.quote?.base_costs?.transport || 0;
    const actsC = prev.quote?.base_costs?.activities || 0;
    const accomC = activeHotel ? (activeHotel.price_per_night || 0) * nights : 0;
    const newBase = accomC + diningC + transitC + actsC;
    const mPct = prev.quote?.commission?.markup_percentage ?? 10;
    const mAmt = Math.round(newBase * (mPct / 100));
    const newTotal = newBase + mAmt;
    return {
      hotel_options: nextHotelOptions,
      quote: {
        ...prev.quote,
        base_costs: {
          ...prev.quote?.base_costs,
          accommodation: accomC,
          total_base: newBase,
        },
        commission: { markup_percentage: mPct, amount: mAmt },
        total_client_price: newTotal,
        total_price: newTotal,
        base_cost: newBase,
        markup_amount: mAmt,
        per_person: Math.round(newTotal / Math.max(grp, 1)),
        per_day: Math.round(newTotal / Math.max(dur, 1)),
        expense_distribution: newBase > 0 ? {
          accommodation_pct: Math.round((accomC / newBase) * 100),
          dining_pct: Math.round((diningC / newBase) * 100),
          transport_pct: Math.round((transitC / newBase) * 100),
          activities_pct: Math.round((actsC / newBase) * 100),
        } : { accommodation_pct: 0, dining_pct: 35, transport_pct: 35, activities_pct: 30 },
        itemized_breakdown: {
          ...prev.quote?.itemized_breakdown,
          accommodation: activeHotel
            ? {
                label: `Boutique Stay: ${activeHotel.name}`,
                nights,
                rate_per_night: activeHotel.price_per_night || 0,
                subtotal: accomC,
              }
            : {
                label: 'No overnight stay selected',
                nights: 0,
                rate_per_night: 0,
                subtotal: 0,
              },
        },
      },
    };
  }

  function applyChatUpdatesToPlan(chatRes) {
    if (!chatRes) return;
    setPlan(prev => {
      if (!prev) return prev;
      let next = { ...prev };
      if (chatRes.updated_itinerary && Array.isArray(chatRes.updated_itinerary)) {
        next.itinerary = chatRes.updated_itinerary;
      }
      if (chatRes.updated_map_data) {
        next.map_data = {
          ...(prev.map_data || {}),
          ...chatRes.updated_map_data,
          hotels: prev.map_data?.hotels || [],
          attractions: prev.map_data?.attractions || [],
        };
      } else if (chatRes.food_spots && Array.isArray(chatRes.food_spots) && chatRes.food_spots.length > 0) {
        next.map_data = {
          ...(prev.map_data || {}),
          food_spots: chatRes.food_spots,
        };
      }
      if (chatRes.clear_selected_stay) {
        const clearedHotels = (prev.hotel_options || []).map(h => ({ ...h, selected: false }));
        next = { ...next, ...applyHotelSelectionToPlanState(next, clearedHotels, null) };
      } else if (chatRes.selected_hotel_name && prev.hotel_options?.length > 0) {
        const targetLower = chatRes.selected_hotel_name.toLowerCase();
        const target = prev.hotel_options.find(h => h.name?.toLowerCase() === targetLower)
          || prev.hotel_options.find(h => h.name?.toLowerCase().includes(targetLower) || targetLower.includes(h.name?.toLowerCase()));
        if (target) {
          const updatedHotels = prev.hotel_options.map(h => ({ ...h, selected: h.id === target.id }));
          next = { ...next, ...applyHotelSelectionToPlanState(next, updatedHotels, target) };
        }
      } else if (chatRes.enable_stays && prev.hotel_options?.length > 0 && !prev.hotel_options.some(h => h.selected)) {
        const target = prev.hotel_options[0];
        const updatedHotels = prev.hotel_options.map(h => ({ ...h, selected: h.id === target.id }));
        next = { ...next, ...applyHotelSelectionToPlanState(next, updatedHotels, target) };
      }
      return next;
    });
  }

  async function processPlannerEvaluation(payloadText, stepHint = null, destOptsHint = null, historySnapshot = messages) {
    const formattedHistory = historySnapshot.map(m => ({
      role: (m.role === 'ai' || m.role === 'agent') ? 'assistant' : m.role,
      content: m.text,
    }));

    const evalRes = await evaluatePlannerTurn({
      user_message: payloadText,
      current_state: accumulatedReqs,
      pending_step: stepHint ?? pendingAgentStep,
      pending_destination_options: destOptsHint ?? pendingDestOptions,
      chat_history: formattedHistory,
    });

    const nextState = evalRes.updated_state || accumulatedReqs;
    setAccumulatedReqs(nextState);
    const nextStep = evalRes.next_step || null;
    setPendingAgentStep(nextStep);
    const nextOpts = (nextStep === 'destination' || nextStep === 'origin') && Array.isArray(evalRes.options) ? evalRes.options : [];
    setPendingDestOptions(nextOpts);

    if (evalRes.status === 'needs_confirmation' && nextOpts.length > 0) {
      setPendingSuggestion({
        intended: nextOpts[0],
        suggestions: nextOpts,
        context: nextState,
      });
    } else {
      setPendingSuggestion(null);
    }

    if (!evalRes.ready_to_plan) {
      if (nextStep === 'budget' || evalRes.show_budget_input) {
        setCustomBudgetAmount('');
        setCustomBudgetCurrency(nextState.home_currency || '');
      }
      if (nextStep === 'origin' || evalRes.show_origin_input) {
        setCustomOriginInput('');
      }
      setTyping(false);
      setMessages(prev => [
        ...prev,
        {
          role: 'ai',
          text: evalRes.assistant_message,
          suggestions: evalRes.options?.length ? evalRes.options : undefined,
          showDatePicker: Boolean(evalRes.show_date_picker),
          isDateChoice: Boolean(evalRes.show_date_picker || nextStep === 'date'),
          showBudgetInput: Boolean(evalRes.show_budget_input || nextStep === 'budget'),
          showOriginInput: Boolean(evalRes.show_origin_input || nextStep === 'origin'),
          needsHomeLocationCta: Boolean(evalRes.needs_home_location_cta),
          homeLocation: nextState.home_location || null,
          originTravel: evalRes.origin_travel || null,
          homeCurrency: nextState.home_currency || null,
          step: nextStep,
          pendingContext: nextState,
        },
      ]);
      return;
    }

    // Schema is complete & validated — generate the full itinerary!
    setMessages(prev => [
      ...prev,
      { role: 'ai', text: evalRes.assistant_message },
    ]);

    const effectiveDuration = nextState.duration_days || 3;
    const effectiveGroup = nextState.group_size || 1;
    const currencyCode = nextState.budget_currency || 'USD';
    const isNoStay = nextState.needs_stay === false;
    const dateNote = nextState.start_date ? ` Starting ${nextState.start_date}.` : '';
    const timeNote = nextState.time_window ? ` Time window: ${nextState.time_window}.` : '';
    const stayNote = isNoStay
      ? ' Staying with friends / no hotel needed.'
      : ' Include available nearby stays without pre-selecting.';
    const effectiveOrigin = nextState.origin_location || nextState.home_location || null;
    const originNote = effectiveOrigin ? ` Origin location: ${effectiveOrigin}.` : '';
    const transportNote = nextState.transport_preference ? ` Transport preference: ${nextState.transport_preference}.` : '';
    const interestsNote = nextState.interests?.length ? ` Interests: ${nextState.interests.join(', ')}.` : '';
    const fullPrompt = `Plan a ${effectiveDuration}-day trip to ${nextState.destination} for ${effectiveGroup} travelers${nextState.budget_amount ? ` on a ${nextState.budget_amount} ${currencyCode} budget` : ''}. Travel style: ${nextState.travel_style || 'Balanced mix'}.${dateNote}${timeNote}${stayNote}${originNote}${transportNote}${interestsNote}`;

    const result = await planTrip({
      prompt: fullPrompt,
      group_size: effectiveGroup,
      markup_percentage: 10,
      start_date: nextState.start_date || null,
      origin_location: effectiveOrigin,
      home_location: nextState.home_location || effectiveOrigin,
    });
    setTyping(false);

    if (result.itinerary && result.itinerary.length > 0) {
      let finalResult = {
        ...result,
        extracted_requirements: {
          ...(result.extracted_requirements || {}),
          destination: result.extracted_requirements?.destination || nextState.destination,
          duration_days: result.extracted_requirements?.duration_days || effectiveDuration,
          group_size: result.extracted_requirements?.group_size || effectiveGroup,
          start_date: result.extracted_requirements?.start_date || nextState.start_date,
          end_date: result.extracted_requirements?.end_date || nextState.end_date,
          travel_style: result.extracted_requirements?.travel_style || nextState.travel_style,
          origin_location: result.extracted_requirements?.origin_location || effectiveOrigin,
          transport_preference: result.extracted_requirements?.transport_preference || nextState.transport_preference,
        },
      };
      if (isNoStay && finalResult.hotel_options?.some(h => h.selected)) {
        const cleared = finalResult.hotel_options.map(h => ({ ...h, selected: false }));
        finalResult = { ...finalResult, ...applyHotelSelectionToPlanState(finalResult, cleared, null) };
      }
      setPlan(finalResult);
      const destTitle = finalResult.extracted_requirements?.destination || nextState.destination;
      const stayHint = isNoStay
        ? 'No overnight stay was added to your budget (you can still browse optional stays in **Where to Stay** or type in chat to add one).'
        : 'You can choose your preferred stay in **Where to Stay** (or ask me in chat to switch or remove stays anytime).';
      setMessages(prev => [
        ...prev,
        {
          role: 'ai',
          text: `Here’s your ${effectiveDuration}-day plan for **${destTitle}**.\n\n${stayHint}\n\nCheck the **Map** tab for your best routes & local spots, or ask me about weather, food stops, stays, or any day edits anytime.`,
          postPlanDirectionsUrl: finalResult.origin_travel?.google_maps_directions_url || null,
          postPlanOriginSummary: finalResult.origin_travel
            ? `${finalResult.origin_travel.origin_short || finalResult.origin_travel.origin} → ${finalResult.origin_travel.destination_short || destTitle} (${Math.round(finalResult.origin_travel.distance_km || 0).toLocaleString()} km)`
            : null,
        },
      ]);
    } else {
      setMessages(prev => [
        ...prev,
        {
          role: 'ai',
          text: 'I encountered an issue generating the full itinerary. Please try again with a bit more detail.',
        },
      ]);
    }
  }

  async function handleOptionSelect(sug, msg, msgIdx, { isCalendarDate = false, isBudgetInput = false, isOriginInput = false } = {}) {
    if (answeredMsgIdsRef.current.has(msgIdx) || loading || typing || msg.answered || msgIdx < messages.length - 1) return;
    answeredMsgIdsRef.current.add(msgIdx);

    const isDateStep = Boolean(msg.isDateChoice || msg.showDatePicker || msg.step === 'date' || isCalendarDate);
    let payloadText = sug;
    let displayText = sug;

    if (isDateStep) {
      const parsed = validateTravelDateInput(sug);
      if (parsed.error || !parsed.iso) {
        setMessages(prev => [
          ...markAllOptionsAnswered(prev, sug, false, msgIdx),
          { role: 'user', text: sug },
          {
            role: 'ai',
            text: `⚠️ ${parsed.error || 'Please choose a valid future travel date.'}`,
            suggestions: ['Tomorrow', 'This Weekend', 'Next Week'],
            showDatePicker: true,
            isDateChoice: true,
            step: 'date',
            pendingContext: accumulatedReqs,
          },
        ]);
        setPendingAgentStep('date');
        return;
      }
      payloadText = parsed.iso;
      displayText = sug === parsed.iso ? parsed.iso : `${sug} (${parsed.iso})`;
    }

    if (isCalendarDate) {
      setCustomDateInput('');
    }
    if (isBudgetInput) {
      setCustomBudgetAmount('');
    }
    if (isOriginInput) {
      setCustomOriginInput('');
      if (user && saveOriginAsHome && !msg.homeLocation && sug.trim()) {
        userApi.updatePreferences({ home_location: sug.trim() }).catch(() => {});
      }
    }

    const updatedHistory = [...markAllOptionsAnswered(messages, sug, false, msgIdx), { role: 'user', text: displayText }];
    setMessages(updatedHistory);
    setTyping(true);
    setError('');

    try {
      const destOpts = msg.step === 'destination'
        ? (msg.suggestions || pendingDestOptions)
        : pendingDestOptions;
      await processPlannerEvaluation(payloadText, msg.step || pendingAgentStep, destOpts, updatedHistory);
    } catch (err) {
      setTyping(false);
      const isAuthErr = err.status === 401;
      const errorMsg = isAuthErr ? 'Please log in to continue planning.' : (err.message || 'Something went wrong. Please try again.');
      setError(errorMsg);
      setMessages(prev => [...prev, { role: 'ai', text: errorMsg }]);
      if (isAuthErr) setTimeout(() => navigate('/login'), 1500);
    }
  }

  async function handleSendPromptText(customText) {
    if (!customText || loading || typing) return;
    setQuery('');
    const updatedHistory = [...markAllOptionsAnswered(messages), { role: 'user', text: customText }];
    setMessages(updatedHistory);
    setTyping(true);
    setError('');

    try {
      const chatDestination = plan?.extracted_requirements?.destination || destinationParam || 'Unknown destination';
      const formattedHistory = updatedHistory.map(m => ({
        role: (m.role === 'ai' || m.role === 'agent') ? 'assistant' : m.role,
        content: m.text
      }));
      const chatRes = await chatWithPlanner(
        customText,
        chatDestination,
        formattedHistory,
        plan?.itinerary || null,
        accumulatedReqs?.origin_location || plan?.extracted_requirements?.origin_location || accumulatedReqs?.home_location || null,
      );
      setTyping(false);
      applyChatUpdatesToPlan(chatRes);
      setMessages(prev => [...prev, { role: 'ai', text: chatRes.chatbot_answer }]);
    } catch (err) {
      setTyping(false);
      setMessages(prev => [...prev, { role: 'ai', text: err.message || "I couldn't retrieve that information right now. Please try again." }]);
    }
  }

  async function handleSend() {
    const trimmed = query.trim();
    if (!trimmed || loading || typing) return;

    const updatedHistory = [...markAllOptionsAnswered(messages, trimmed, true), { role: 'user', text: trimmed }];
    setMessages(updatedHistory);
    setQuery('');
    setTyping(true);
    setError('');

    try {
      if (plan) {
        // Follow-up chat within an existing plan (including stay changes via text)
        const chatDestination = plan.extracted_requirements?.destination || destinationParam || 'Unknown destination';
        const formattedHistory = updatedHistory.map(m => ({
          role: (m.role === 'ai' || m.role === 'agent') ? 'assistant' : m.role,
          content: m.text
        }));
        const chatRes = await chatWithPlanner(
          trimmed,
          chatDestination,
          formattedHistory,
          plan.itinerary || null,
          accumulatedReqs?.origin_location || plan.extracted_requirements?.origin_location || accumulatedReqs?.home_location || null,
        );
        setTyping(false);
        applyChatUpdatesToPlan(chatRes);
        setMessages(prev => [...prev, { role: 'ai', text: chatRes.chatbot_answer }]);
      } else {
        await processPlannerEvaluation(trimmed, pendingAgentStep, pendingDestOptions, updatedHistory);
      }
    } catch (err) {
      setTyping(false);
      const isAuthErr = err.status === 401;
      const errorMsg = isAuthErr
        ? 'Please log in to generate an itinerary.'
        : (err.message || 'Something went wrong. Please try again.');
      setError(errorMsg);
      setMessages(prev => [
        ...prev,
        {
          role: 'ai',
          text: isAuthErr
            ? 'You need to be logged in to plan itineraries. Redirecting to login...'
            : (err.message || 'Sorry, I encountered an issue. Please try again.')
        },
      ]);
      if (isAuthErr) {
        setTimeout(() => navigate('/login'), 1500);
      }
    }
  }

  function handleKey(e) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
  }

  function handleReset() {
    answeredMsgIdsRef.current.clear();
    setPlan(null);
    setAccumulatedReqs({ destination: destinationParam || null });
    setPendingSuggestion(null);
    setPendingAgentStep(null);
    setPendingDestOptions([]);
    setCustomDateInput('');
    setCustomBudgetAmount('');
    setCustomBudgetCurrency('');
    setCustomOriginInput('');
    setMessages(INITIAL_MESSAGES);
    setError('');
  }

  const hasExplicitDestination = Boolean(accumulatedReqs?.destination || destinationParam);
  const activeDestinationName = accumulatedReqs?.destination || destinationParam || null;
  const [liveCoverPhoto, setLiveCoverPhoto] = useState(null);

  useEffect(() => {
    if (plan?.cover_image) {
      setLiveCoverPhoto(plan.cover_image);
      return;
    }
    if (!activeDestinationName) {
      setLiveCoverPhoto(null);
      return;
    }
    let active = true;
    fetchPlacePhoto(activeDestinationName).then((url) => {
      if (active && url) setLiveCoverPhoto(url);
    });
    return () => { active = false; };
  }, [activeDestinationName, plan?.cover_image]);

  const bgImage = liveCoverPhoto || (
    hasExplicitDestination
      ? resolveAestheticLocationImage(activeDestinationName)
      : 'https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?q=80&w=1600&auto=format&fit=crop'
  );

  return (
    <div
      className="page-enter"
      style={{
        position: 'relative',
        width: '100vw',
        height: '100vh',
        backgroundColor: '#969696', // Signature neutral gray canvas
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 'clamp(8px, 2.2vw, 24px)',
        boxSizing: 'border-box',
        overflow: 'hidden',
        fontFamily: "'Switzer', 'Inter', system-ui, sans-serif",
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
          backgroundColor: '#F2EBE4',
          display: 'flex',
          boxShadow: '0 32px 84px rgba(0,0,0,0.22), 0 10px 30px rgba(0,0,0,0.12)',
        }}
      >
        {/* Left ~42% — Conversational Chat & Requirements Panel */}
        <div
          style={{
            width: '42%',
            minWidth: 380,
            maxWidth: 520,
            height: '100%',
            backgroundColor: '#F2EBE4',
            flexShrink: 0,
            display: 'flex',
            flexDirection: 'column',
            padding: '30px 36px 20px',
            boxSizing: 'border-box',
            borderRight: '1px solid rgba(13,20,27,0.08)',
            position: 'relative',
            zIndex: 10,
          }}
        >
          {/* Top Brand Bar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 16,
              flexShrink: 0,
            }}
          >
            <Logo showName={false} size={28} />
            <span
              style={{
                fontSize: '0.72rem',
                color: 'rgba(13,20,27,0.5)',
                fontWeight: 600,
                letterSpacing: '0.04em',
                textTransform: 'uppercase',
              }}
            >
              AI Travel Architect
            </span>
          </div>

          {/* Editorial Title */}
          <div style={{ marginBottom: 16, flexShrink: 0 }}>
            <h1
              style={{
                fontSize: 'clamp(1.2rem, 1.8vw, 1.55rem)',
                fontWeight: 500,
                color: '#0D141B',
                letterSpacing: '-0.03em',
                margin: '0 0 4px',
                lineHeight: 1.15,
              }}
            >
              | Custom Itinerary
            </h1>
            <p style={{ fontSize: '0.76rem', color: '#6B7280', margin: 0, lineHeight: 1.4 }}>
              Powered by Google Places & VoyageIQ Intelligence
            </p>
          </div>

          {/* Error Banner */}
          {error && (
            <div style={{ marginBottom: 12, flexShrink: 0 }}>
              <ErrorBanner message={error} />
            </div>
          )}

          {/* Conversational Message Stream */}
          <div
            ref={chatRef}
            className="no-scrollbar"
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
              marginBottom: 14,
              paddingRight: 4,
              userSelect: 'text',
            }}
          >
            {messages.map((msg, idx) => {
              if (msg.role === 'ai' || msg.role === 'agent') {
                return (
                  <div key={idx} style={{ display: 'flex', flexDirection: 'column', gap: 5, alignItems: 'flex-start' }}>
                    <span
                      style={{
                        fontSize: '0.65rem',
                        color: 'rgba(13,20,27,0.45)',
                        letterSpacing: '0.06em',
                        textTransform: 'uppercase',
                        fontWeight: 600,
                      }}
                    >
                      VoyageIQ
                    </span>
                    <div
                      style={{
                        padding: '12px 16px',
                        borderRadius: '4px 14px 14px 14px',
                        backgroundColor: 'rgba(13,20,27,0.06)',
                        fontSize: '0.84rem',
                        color: '#0D141B',
                        lineHeight: 1.55,
                        maxWidth: '92%',
                      }}
                    >
                      <FormattedMessage text={msg.text} />
                      {msg.originTravel && (
                        <RouteMiniMap originTravel={msg.originTravel} compact height={170} />
                      )}
                      {msg.postPlanDirectionsUrl && (
                        <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <a
                            href={msg.postPlanDirectionsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6,
                              padding: '6px 13px',
                              borderRadius: 9999,
                              backgroundColor: '#0D141B',
                              color: '#F2EBE4',
                              fontSize: '0.74rem',
                              fontWeight: 700,
                              textDecoration: 'none',
                            }}
                          >
                            <span>Start Directions in Google Maps{msg.postPlanOriginSummary ? ` (${msg.postPlanOriginSummary})` : ''} ↗</span>
                          </a>
                        </div>
                      )}
                      {((msg.suggestions && msg.suggestions.length > 0) || msg.isDateChoice || msg.showDatePicker || msg.showBudgetInput || msg.step === 'budget' || msg.showOriginInput || msg.step === 'origin') && (() => {
                        const isDisabled = Boolean(msg.answered) || idx < messages.length - 1;
                        const defaultCurr = msg.homeCurrency || '';
                        const chosenBudgetCurr = (customBudgetCurrency || defaultCurr).trim().toUpperCase();
                        const numericBudget = Number(customBudgetAmount);
                        const canSubmitBudget = !isDisabled && Boolean(customBudgetAmount) && Number.isFinite(numericBudget) && numericBudget > 0 && Boolean(chosenBudgetCurr);
                        const submitBudgetFill = () => {
                          if (!canSubmitBudget) return;
                          const label = `${Math.round(numericBudget)} ${chosenBudgetCurr}`;
                          handleOptionSelect(label, msg, idx, { isBudgetInput: true });
                        };
                        const cleanOriginVal = customOriginInput.trim();
                        const canSubmitOrigin = !isDisabled && cleanOriginVal.length >= 2;
                        const submitOriginFill = () => {
                          if (!canSubmitOrigin) return;
                          handleOptionSelect(cleanOriginVal, msg, idx, { isOriginInput: true });
                        };
                        return (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
                            {msg.suggestions && msg.suggestions.length > 0 && (
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
                                {msg.suggestions.map((sug, sIdx) => {
                                  const isChosen = Boolean(
                                    msg.selectedOption &&
                                    (msg.selectedOption === sug || msg.selectedOption.startsWith(`${sug} (`))
                                  );
                                  return (
                                    <button
                                      key={sIdx}
                                      type="button"
                                      disabled={isDisabled}
                                      onClick={() => {
                                        if (isDisabled) return;
                                        handleOptionSelect(sug, msg, idx);
                                      }}
                                      style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: 6,
                                        padding: '6px 12px',
                                        borderRadius: 20,
                                        border: isChosen ? '1px solid #0D141B' : '1px solid rgba(13,20,27,0.18)',
                                        backgroundColor: isChosen ? '#0D141B' : '#FFFFFF',
                                        color: isChosen ? '#FFFFFF' : '#0D141B',
                                        fontSize: '0.78rem',
                                        fontWeight: 600,
                                        cursor: isDisabled ? 'not-allowed' : 'pointer',
                                        opacity: isDisabled && !isChosen ? 0.45 : 1,
                                        transition: 'all 0.18s ease',
                                        boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
                                        pointerEvents: isDisabled ? 'none' : 'auto',
                                      }}
                                      onMouseEnter={(e) => {
                                        if (isDisabled) return;
                                        e.currentTarget.style.backgroundColor = '#0D141B';
                                        e.currentTarget.style.color = '#FFFFFF';
                                        e.currentTarget.style.borderColor = '#0D141B';
                                      }}
                                      onMouseLeave={(e) => {
                                        if (isDisabled) return;
                                        e.currentTarget.style.backgroundColor = '#FFFFFF';
                                        e.currentTarget.style.color = '#0D141B';
                                        e.currentTarget.style.borderColor = 'rgba(13,20,27,0.18)';
                                      }}
                                    >
                                      <span>{isChosen ? `✓ ${sug}` : sug}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                            {(msg.isDateChoice || msg.showDatePicker) && !isDisabled && (
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4, flexWrap: 'wrap' }}>
                                <input
                                  type="date"
                                  min={getTodayIso()}
                                  disabled={isDisabled}
                                  value={customDateInput}
                                  onChange={(e) => setCustomDateInput(e.target.value)}
                                  style={{
                                    padding: '5px 10px',
                                    borderRadius: 10,
                                    border: '1px solid rgba(13,20,27,0.2)',
                                    backgroundColor: '#FFFFFF',
                                    color: '#0D141B',
                                    fontSize: '0.78rem',
                                    fontFamily: 'inherit',
                                  }}
                                />
                                <button
                                  type="button"
                                  disabled={isDisabled || !customDateInput}
                                  onClick={() => customDateInput && handleOptionSelect(customDateInput, msg, idx, { isCalendarDate: true })}
                                  style={{
                                    padding: '6px 12px',
                                    borderRadius: 10,
                                    border: 'none',
                                    backgroundColor: customDateInput && !isDisabled ? '#C4A15B' : 'rgba(13,20,27,0.12)',
                                    color: customDateInput && !isDisabled ? '#FFFFFF' : '#6B7280',
                                    fontSize: '0.76rem',
                                    fontWeight: 600,
                                    cursor: customDateInput && !isDisabled ? 'pointer' : 'not-allowed',
                                  }}
                                >
                                  Use Date
                                </button>
                              </div>
                            )}
                            {(msg.showBudgetInput || msg.step === 'budget') && !isDisabled && (
                              <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginTop: 4, flexWrap: 'wrap' }}>
                                <input
                                  type="number"
                                  min="1"
                                  step="100"
                                  disabled={isDisabled}
                                  value={customBudgetAmount}
                                  onChange={(e) => setCustomBudgetAmount(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      submitBudgetFill();
                                    }
                                  }}
                                  placeholder="Enter budget (e.g. 5000)"
                                  style={{
                                    flex: '1 1 135px',
                                    minWidth: 120,
                                    padding: '6px 10px',
                                    borderRadius: 10,
                                    border: '1px solid rgba(13,20,27,0.2)',
                                    backgroundColor: '#FFFFFF',
                                    color: '#0D141B',
                                    fontSize: '0.78rem',
                                    fontFamily: 'inherit',
                                    outline: 'none',
                                  }}
                                />
                                <select
                                  disabled={isDisabled}
                                  value={chosenBudgetCurr}
                                  onChange={(e) => setCustomBudgetCurrency(e.target.value)}
                                  style={{
                                    padding: '6px 8px',
                                    borderRadius: 10,
                                    border: '1px solid rgba(13,20,27,0.2)',
                                    backgroundColor: '#FFFFFF',
                                    color: '#0D141B',
                                    fontSize: '0.76rem',
                                    fontWeight: 600,
                                    fontFamily: 'inherit',
                                    outline: 'none',
                                    cursor: 'pointer',
                                  }}
                                >
                                  {!msg.homeCurrency && <option value="">Currency…</option>}
                                  {msg.homeCurrency && !SUPPORTED_CURRENCY_OPTIONS.some((c) => c.code === msg.homeCurrency) && (
                                    <option value={msg.homeCurrency}>{msg.homeCurrency}</option>
                                  )}
                                  {SUPPORTED_CURRENCY_OPTIONS.map((c) => (
                                    <option key={c.code} value={c.code}>
                                      {c.label}
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  disabled={!canSubmitBudget}
                                  onClick={submitBudgetFill}
                                  style={{
                                    padding: '6px 12px',
                                    borderRadius: 10,
                                    border: 'none',
                                    backgroundColor: canSubmitBudget ? '#C4A15B' : 'rgba(13,20,27,0.12)',
                                    color: canSubmitBudget ? '#FFFFFF' : '#6B7280',
                                    fontSize: '0.76rem',
                                    fontWeight: 600,
                                    cursor: canSubmitBudget ? 'pointer' : 'not-allowed',
                                  }}
                                >
                                  Use Budget
                                </button>
                              </div>
                            )}
                            {(msg.showOriginInput || msg.step === 'origin') && !isDisabled && (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginTop: 4 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                                  <input
                                    type="text"
                                    disabled={isDisabled}
                                    value={customOriginInput}
                                    onChange={(e) => setCustomOriginInput(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        submitOriginFill();
                                      }
                                    }}
                                    placeholder={msg.homeLocation ? 'Or type another starting city/town…' : 'Enter starting city/town (e.g. Kochi, Mumbai)'}
                                    style={{
                                      flex: '1 1 165px',
                                      minWidth: 140,
                                      padding: '6px 10px',
                                      borderRadius: 10,
                                      border: '1px solid rgba(13,20,27,0.2)',
                                      backgroundColor: '#FFFFFF',
                                      color: '#0D141B',
                                      fontSize: '0.78rem',
                                      fontFamily: 'inherit',
                                      outline: 'none',
                                    }}
                                  />
                                  <button
                                    type="button"
                                    disabled={!canSubmitOrigin}
                                    onClick={submitOriginFill}
                                    style={{
                                      padding: '6px 12px',
                                      borderRadius: 10,
                                      border: 'none',
                                      backgroundColor: canSubmitOrigin ? '#0D141B' : 'rgba(13,20,27,0.12)',
                                      color: canSubmitOrigin ? '#F2EBE4' : '#6B7280',
                                      fontSize: '0.76rem',
                                      fontWeight: 600,
                                      cursor: canSubmitOrigin ? 'pointer' : 'not-allowed',
                                    }}
                                  >
                                    Use Start City
                                  </button>
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', fontSize: '0.72rem', color: '#4B5563' }}>
                                  {user && !msg.homeLocation && (
                                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                                      <input
                                        type="checkbox"
                                        checked={saveOriginAsHome}
                                        onChange={(e) => setSaveOriginAsHome(e.target.checked)}
                                      />
                                      <span>Also save as my Home Location</span>
                                    </label>
                                  )}
                                  {msg.needsHomeLocationCta && (
                                    <a
                                      href={user ? '/profile' : '/login'}
                                      target={user ? '_blank' : undefined}
                                      rel={user ? 'noopener noreferrer' : undefined}
                                      style={{
                                        color: '#0D141B',
                                        fontWeight: 700,
                                        textDecoration: 'underline',
                                      }}
                                    >
                                      {user ? 'Add Home Location in Profile ↗' : 'Log in & set Home Location →'}
                                    </a>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                );
              }
              return (
                <div key={idx} style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <div
                    style={{
                      padding: '10px 16px',
                      borderRadius: '14px 4px 14px 14px',
                      backgroundColor: '#0D141B',
                      fontSize: '0.84rem',
                      color: '#F2EBE4',
                      lineHeight: 1.55,
                      maxWidth: '85%',
                    }}
                  >
                    {msg.text}
                  </div>
                </div>
              );
            })}
            {typing && (
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                <span style={{ fontSize: '0.65rem', color: '#969696', marginTop: 4 }}>VoyageIQ</span>
                <TypingBubble />
              </div>
            )}
          </div>

          {/* Quick interactive inquiry chips when plan is active */}
          {plan && (
            <div
              className="no-scrollbar"
              style={{
                display: 'flex',
                gap: 6,
                overflowX: 'auto',
                paddingBottom: 6,
                marginBottom: 6,
                flexShrink: 0
              }}
            >
              {[
                { label: 'Live weather & packing', prompt: `What is the current weather in ${plan.extracted_requirements?.destination || 'here'} and what should I pack?` },
                { label: 'Curated boutique stays', prompt: `What are the best boutique and luxury hotel options in ${plan.extracted_requirements?.destination || 'here'}?` },
                { label: 'Local dining & cafes', prompt: `What are the must-try local specialties, bakeries, and culinary spots in ${plan.extracted_requirements?.destination || 'here'}?` },
                { label: 'Transit & getting around', prompt: `How should I travel to ${plan.extracted_requirements?.destination || 'here'} from my hometown and get around sightseeing?` },
                { label: 'Hidden scenic viewpoints', prompt: `What are some peaceful scenic viewpoints and hidden gems in ${plan.extracted_requirements?.destination || 'here'} away from crowds?` },
              ].map((chip, cIdx) => (
                <button
                  key={cIdx}
                  type="button"
                  onClick={() => handleSendPromptText(chip.prompt)}
                  disabled={loading || typing}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    padding: '5px 12px',
                    borderRadius: 9999,
                    border: '1px solid rgba(13,20,27,0.12)',
                    backgroundColor: '#FFFFFF',
                    color: '#0D141B',
                    fontSize: '0.72rem',
                    fontWeight: 600,
                    whiteSpace: 'nowrap',
                    cursor: (loading || typing) ? 'not-allowed' : 'pointer',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
                    transition: 'all 0.15s ease',
                    flexShrink: 0
                  }}
                  onMouseEnter={e => {
                    if (!loading && !typing) {
                      e.currentTarget.style.backgroundColor = '#0D141B';
                      e.currentTarget.style.color = '#FFFFFF';
                      e.currentTarget.style.borderColor = '#0D141B';
                    }
                  }}
                  onMouseLeave={e => {
                    if (!loading && !typing) {
                      e.currentTarget.style.backgroundColor = '#FFFFFF';
                      e.currentTarget.style.color = '#0D141B';
                      e.currentTarget.style.borderColor = 'rgba(13,20,27,0.14)';
                    }
                  }}
                >
                  <span>{chip.icon}</span>
                  <span>{chip.label}</span>
                </button>
              ))}
            </div>
          )}

          {/* Input Bar */}
          <form
            onSubmit={e => {
              e.preventDefault();
              handleSend();
            }}
            style={{
              border: '1.5px solid rgba(13,20,27,0.18)',
              borderRadius: 16,
              padding: '10px 14px 10px 18px',
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              backgroundColor: 'rgba(255,255,255,0.7)',
              boxShadow: '0 4px 12px rgba(13,20,27,0.04)',
              flexShrink: 0,
              transition: 'border-color 0.2s',
              marginBottom: 10,
            }}
          >
            <input
              type="text"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder={plan ? 'Ask a follow-up or refine days…' : 'Describe your ideal journey…'}
              style={{
                flex: 1,
                background: 'transparent',
                border: 'none',
                outline: 'none',
                fontSize: '0.84rem',
                color: '#0D141B',
                fontFamily: 'inherit',
                userSelect: 'text',
              }}
            />
            <button
              type="submit"
              aria-label="Send query"
              disabled={!query.trim() || loading || typing}
              style={{
                background: (query.trim() && !loading && !typing) ? '#0D141B' : 'transparent',
                border: (query.trim() && !loading && !typing) ? 'none' : '1.5px solid rgba(13,20,27,0.18)',
                color: (query.trim() && !loading && !typing) ? '#FFFFFF' : '#969696',
                borderRadius: '50%',
                width: 32,
                height: 32,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: (query.trim() && !loading && !typing) ? 'pointer' : 'not-allowed',
                flexShrink: 0,
                transition: 'all 0.2s',
                padding: 0,
              }}
            >
              {(loading || typing) ? <Spinner size={14} color="#FFFFFF" /> : <ArrowRight />}
            </button>
          </form>

          {/* Dedicated Bottom Navigation Bar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexShrink: 0,
              paddingTop: 4,
            }}
          >
            <BottomLeftRoutes active="planner" collapsed={true} />
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {plan && (
                <button
                  onClick={handleReset}
                  style={{
                    background: 'none',
                    border: '1px solid rgba(13,20,27,0.15)',
                    borderRadius: 9999,
                    padding: '4px 10px',
                    fontSize: '0.7rem',
                    color: '#6B7280',
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                    transition: 'all 0.18s',
                  }}
                  onMouseEnter={e => {
                    e.currentTarget.style.backgroundColor = '#0D141B';
                    e.currentTarget.style.color = '#FFFFFF';
                  }}
                  onMouseLeave={e => {
                    e.currentTarget.style.backgroundColor = 'transparent';
                    e.currentTarget.style.color = '#6B7280';
                  }}
                >
                  Reset Plan ↺
                </button>
              )}
              <span
                style={{
                  fontSize: '0.68rem',
                  color: 'rgba(13, 20, 27, 0.45)',
                  fontWeight: 500,
                  letterSpacing: '0.02em',
                }}
              >
                VoyageIQ Intelligence
              </span>
            </div>
          </div>
        </div>

        {/* Right 58% — either itinerary panel or dynamic destination backdrop */}
        {plan ? (
          <div style={{ flex: 1, minWidth: 0, height: '100%', position: 'relative' }}>
            <ItineraryPanel
              plan={plan}
              setPlan={setPlan}
              onReset={handleReset}
              onSave={handleSaveTrip}
              onMenuOpen={onMenuOpen}
              shareWithCommunity={shareWithCommunity}
              setShareWithCommunity={setShareWithCommunity}
            />
          </div>
        ) : (
          <div style={{ flex: 1, minWidth: 0, height: '100%', position: 'relative', overflow: 'hidden' }}>
            <img
              src={bgImage}
              alt={hasExplicitDestination ? activeDestinationName : 'Explore the World'}
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                display: 'block',
                transition: 'opacity 0.6s ease',
              }}
              draggable={false}
            />
            {/* Cinematic Gradient Vignette */}
            <div
              style={{
                position: 'absolute',
                inset: 0,
                background: 'linear-gradient(to top, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.22) 50%, rgba(0,0,0,0.12) 100%)',
                zIndex: 5,
                pointerEvents: 'none',
              }}
            />

            {/* Top-Right Hamburger over Photo */}
            <div style={{ position: 'absolute', top: 32, right: 36, zIndex: 30 }}>
              <Hamburger onOpen={onMenuOpen} light={true} />
            </div>

            {/* Top-Right Status Badges */}
            <div
              style={{
                position: 'absolute',
                top: 84,
                right: 36,
                zIndex: 20,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-end',
                gap: 9,
              }}
            >
              {PILLS.map(({ dot, text }) => (
                <div
                  key={text}
                  style={{
                    backdropFilter: 'blur(16px)',
                    WebkitBackdropFilter: 'blur(16px)',
                    backgroundColor: 'rgba(255,255,255,0.12)',
                    border: '1px solid rgba(255,255,255,0.22)',
                    padding: '8px 16px',
                    borderRadius: 9999,
                    boxShadow: '0 4px 20px rgba(0,0,0,0.2)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    whiteSpace: 'nowrap',
                  }}
                >
                  <span
                    style={{
                      display: 'block',
                      width: 6,
                      height: 6,
                      borderRadius: '50%',
                      backgroundColor: dot,
                      flexShrink: 0,
                    }}
                  />
                  <span
                    style={{
                      fontSize: '0.76rem',
                      color: 'rgba(255,255,255,0.92)',
                      fontWeight: 400,
                      letterSpacing: '0.01em',
                    }}
                  >
                    {text}
                  </span>
                </div>
              ))}
            </div>

            {/* Destination Headline */}
            <div style={{ position: 'absolute', bottom: 44, left: 44, zIndex: 10 }}>
              <p
                style={{
                  fontSize: '0.7rem',
                  color: 'rgba(255,255,255,0.68)',
                  letterSpacing: '0.12em',
                  textTransform: 'uppercase',
                  margin: '0 0 6px',
                  fontWeight: 500,
                }}
              >
                {hasExplicitDestination
                  ? (destinationParam ? 'Selected Destination' : 'Active Destination')
                  : 'Custom Journeys'}
              </p>
              <h2
                style={{
                  fontSize: 'clamp(2.4rem, 4.4vw, 3.8rem)',
                  fontWeight: 500,
                  color: '#FFFFFF',
                  letterSpacing: '-0.035em',
                  lineHeight: 1.05,
                  margin: 0,
                  textShadow: '0 2px 18px rgba(0,0,0,0.4)',
                }}
              >
                {hasExplicitDestination ? activeDestinationName : 'Where to next?'}
              </h2>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

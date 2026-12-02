import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { OrgSidebar } from './OrganizerLayout';
import { useCuratorTheme } from '../../context/CuratorThemeContext';
import { StatusBadge, Spinner, ErrorBanner } from '../../components/NavElements';
import { tripsApi, clientsApi, itinerariesApi, quotesApi } from '../../services/organizerService';
import { TRIP_STATUS_LABELS } from '../../services/organizerService';
import { 
  Calendar, 
  DollarSign, 
  Send, 
  CheckCircle2, 
  Sparkles, 
  ChevronRight, 
  Plus, 
  Trash2, 
  ArrowLeft,
  FileText,
  Sun,
  Moon
} from 'lucide-react';

function DayCard({ day, onUpdateDay, onRegenerateDay }) {
  const { isDark, tokens: t } = useCuratorTheme();
  const [open, setOpen] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [title, setTitle] = useState(day.title || '');
  const [generating, setGenerating] = useState(false);

  const acts = day.description ? day.description.split('\n') : [];

  function handleSaveTitle() {
    setEditingTitle(false);
    onUpdateDay({ ...day, title });
  }

  function handleActivityChange(index, newVal) {
    const newActs = [...acts];
    newActs[index] = newVal;
    onUpdateDay({ ...day, description: newActs.join('\n') });
  }

  function handleDeleteActivity(index) {
    const newActs = acts.filter((_, i) => i !== index);
    onUpdateDay({ ...day, description: newActs.join('\n') });
  }

  function handleAddActivity() {
    const newActs = [...acts, 'New curated activity'];
    onUpdateDay({ ...day, description: newActs.join('\n') });
    setOpen(true);
  }

  async function handleRegenerate() {
    setGenerating(true);
    await new Promise(r => setTimeout(r, 600));
    onRegenerateDay(day.day_number);
    setGenerating(false);
  }

  return (
    <div style={{
      border: `1px solid ${t.cardBorder}`,
      borderRadius: 14,
      overflow: 'hidden',
      backgroundColor: t.cardBg,
      boxShadow: t.cardShadow,
      position: 'relative',
      marginBottom: 12,
      transition: 'all 0.2s ease',
    }}>
      {generating && (
        <div style={{
          position: 'absolute', inset: 0,
          backgroundColor: isDark ? 'rgba(13,20,27,0.85)' : 'rgba(255,255,255,0.85)',
          backdropFilter: 'blur(3px)', zIndex: 10,
          display: 'flex', alignItems: 'center', justifyContent: 'center'
        }}>
          <Spinner size={22} color="#C4A15B" />
        </div>
      )}
      <div
        style={{
          width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '14px 18px',
          borderBottom: open ? `1px solid ${t.divider}` : 'none',
          backgroundColor: open ? (isDark ? 'rgba(255,255,255,0.02)' : 'rgba(13,20,27,0.02)') : 'transparent',
          boxSizing: 'border-box'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1 }}>
          <span style={{
            width: 28, height: 28, borderRadius: '50%',
            backgroundColor: '#C4A15B', color: '#0D141B',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: '0.72rem', fontWeight: 700, flexShrink: 0,
          }}>{day.day_number}</span>
          {editingTitle ? (
            <input
              value={title}
              onChange={e => setTitle(e.target.value)}
              onBlur={handleSaveTitle}
              onKeyDown={e => e.key === 'Enter' && handleSaveTitle()}
              autoFocus
              style={{
                fontSize: '0.88rem', fontWeight: 600, border: '1px solid #C4A15B',
                borderRadius: 6, padding: '4px 8px', flex: 1, outline: 'none',
                backgroundColor: isDark ? '#0D141B' : '#FFFFFF',
                color: t.text,
              }}
            />
          ) : (
            <span
              onDoubleClick={() => setEditingTitle(true)}
              style={{ fontSize: '0.88rem', fontWeight: 600, color: t.text, cursor: 'text', flex: 1 }}
              title="Double click to edit day title"
            >
              {day.title || 'Day ' + day.day_number}
            </span>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            onClick={() => setOpen(o => !o)}
            style={{
              background: 'none', border: 'none', cursor: 'pointer',
              color: t.textSubtle, padding: 4,
            }}
          >
            <span style={{
              display: 'inline-block',
              transform: open ? 'rotate(180deg)' : 'rotate(0)',
              transition: 'transform 0.2s ease',
            }}>▾</span>
          </button>
        </div>
      </div>

      {open && (
        <div style={{ padding: '14px 20px', backgroundColor: isDark ? 'rgba(255,255,255,0.015)' : 'rgba(13,20,27,0.015)' }}>
          {acts.map((act, i) => (
            <div key={i} style={{
              display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0',
              borderTop: i > 0 ? `1px solid ${t.divider}` : 'none',
            }}>
              <span style={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: '#C4A15B', flexShrink: 0 }} />
              <input
                value={act}
                onChange={e => handleActivityChange(i, e.target.value)}
                style={{
                  fontSize: '0.82rem', color: t.text, lineHeight: 1.5,
                  border: 'none', background: 'transparent', flex: 1, outline: 'none',
                  padding: '2px 0', fontFamily: 'inherit',
                }}
              />
              <button
                onClick={() => handleDeleteActivity(i)}
                style={{
                  background: 'none', border: 'none', cursor: 'pointer',
                  color: t.textSubtle, padding: '2px 6px',
                }}
                onMouseEnter={e => e.currentTarget.style.color = '#ef4444'}
                onMouseLeave={e => e.currentTarget.style.color = t.textSubtle}
                title="Delete activity"
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}

          <button
            onClick={handleAddActivity}
            style={{
              marginTop: 10, padding: '5px 12px', fontSize: '0.72rem',
              color: isDark ? '#C4A15B' : '#937025', backgroundColor: t.accentBg,
              border: `1px solid ${t.accentBorder}`, borderRadius: 9999,
              cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4,
            }}
          >
            <Plus size={12} />
            <span>Add Activity</span>
          </button>
        </div>
      )}
    </div>
  );
}

export default function TripDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { isDark, toggleTheme, tokens: t } = useCuratorTheme();
  const [tab, setTab] = useState('itinerary');

  const [trip, setTrip] = useState(null);
  const [client, setClient] = useState(null);
  const [itinerary, setItinerary] = useState([]);
  const [quote, setQuote] = useState(null);
  const [sendingProposal, setSendingProposal] = useState(false);
  const [proposalSuccess, setProposalSuccess] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    async function loadData() {
      try {
        const tripData = await tripsApi.get(id);
        setTrip(tripData);

        const [clientData, itineraryData, quotesData] = await Promise.all([
          clientsApi.get(tripData.client_id).catch(() => null),
          itinerariesApi.list(id).catch(() => []),
          quotesApi.list().catch(() => [])
        ]);

        setClient(clientData);
        setItinerary((itineraryData || []).sort((a, b) => a.day_number - b.day_number));
        const foundQuote = (quotesData || []).find(q => String(q.trip_id) === id);
        setQuote(foundQuote);
      } catch (err) {
        setError(err.message || 'Failed to load journey details.');
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, [id]);

  async function handleSendProposal() {
    setSendingProposal(true);
    try {
      await tripsApi.update(trip.id, { status: 'proposal_sent' });
      setTrip(prev => ({ ...prev, status: 'proposal_sent' }));
      setProposalSuccess(true);
      setTimeout(() => setProposalSuccess(false), 5000);
    } catch (err) {
      setError(err.message || 'Failed to send proposal.');
    } finally {
      setSendingProposal(false);
    }
  }

  if (loading) {
    return (
      <div style={{ display: 'flex', width: '100vw', height: '100vh', backgroundColor: t.bg, color: t.text }}>
        <OrgSidebar active="/organizer/trips" />
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Spinner size={34} color="#C4A15B" />
        </div>
      </div>
    );
  }

  if (error || !trip) {
    return (
      <div style={{ display: 'flex', width: '100vw', height: '100vh', backgroundColor: t.bg, color: t.text }}>
        <OrgSidebar active="/organizer/trips" />
        <div style={{ flex: 1, padding: 48 }}>
          <ErrorBanner error={error || 'Journey not found'} />
          <br />
          <button
            onClick={() => navigate('/organizer/trips')}
            style={{
              backgroundColor: '#C4A15B', color: '#0D141B',
              border: 'none', borderRadius: 9999, padding: '10px 22px',
              fontSize: '0.82rem', fontWeight: 700, cursor: 'pointer',
            }}
          >
            ← Return to All Journeys
          </button>
        </div>
      </div>
    );
  }

  const destLower = (trip.destination || '').toLowerCase();
  let imageUrl = 'https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?q=80&w=1200&auto=format&fit=crop';
  if (destLower.includes('rome')) imageUrl = 'https://images.unsplash.com/photo-1552832230-c0197dd311b5?q=80&w=1200&auto=format&fit=crop';
  else if (destLower.includes('munnar')) imageUrl = 'https://images.unsplash.com/photo-1596401057633-54a8fe8ef647?q=80&w=1200&auto=format&fit=crop';
  else if (destLower.includes('swiss')) imageUrl = 'https://images.unsplash.com/photo-1530122037265-a5f1f91d3b99?q=80&w=1200&auto=format&fit=crop';

  return (
    <div style={{
      display: 'flex', width: '100vw', height: '100vh', overflow: 'hidden',
      fontFamily: "'Switzer', 'Inter', system-ui, sans-serif",
      backgroundColor: t.bg, color: t.text,
      transition: 'background-color 0.2s ease, color 0.2s ease',
    }}>
      <OrgSidebar active="/organizer/trips" />

      <div style={{ flex: 1, height: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {/* Hero Header */}
        <div style={{ position: 'relative', height: 210, flexShrink: 0, overflow: 'hidden' }}>
          <img
            src={imageUrl}
            alt={trip.destination}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
          />
          <div style={{
            position: 'absolute', inset: 0,
            background: isDark
              ? 'linear-gradient(to right, rgba(13,20,27,0.94) 0%, rgba(13,20,27,0.72) 60%, rgba(13,20,27,0.4) 100%)'
              : 'linear-gradient(to right, rgba(13,20,27,0.88) 0%, rgba(13,20,27,0.6) 60%, rgba(13,20,27,0.25) 100%)',
          }} />

          {/* Top Bar inside hero */}
          <div style={{
            position: 'absolute', top: 16, right: 28, zIndex: 10,
            display: 'flex', alignItems: 'center', gap: 10
          }}>
            <button
              onClick={toggleTheme}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 6,
                padding: '6px 12px', borderRadius: 9999,
                border: '1px solid rgba(255, 255, 255, 0.2)',
                backgroundColor: 'rgba(13, 20, 27, 0.4)',
                color: '#F2EBE4', fontSize: '0.74rem', fontWeight: 600,
                cursor: 'pointer', backdropFilter: 'blur(8px)',
              }}
            >
              {isDark ? <Sun size={13} color="#C4A15B" /> : <Moon size={13} color="#C4A15B" />}
              <span>{isDark ? 'Light UI' : 'Dark Mode'}</span>
            </button>
          </div>

          <div style={{
            position: 'absolute', inset: 0, display: 'flex', alignItems: 'flex-end',
            padding: '0 40px 22px', justifyContent: 'space-between',
          }}>
            <div>
              <button
                onClick={() => navigate('/organizer/trips')}
                style={{
                  background: 'none', border: 'none', color: 'rgba(242,235,228,0.75)',
                  fontSize: '0.75rem', cursor: 'pointer', fontFamily: 'inherit',
                  display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8,
                }}
              >
                <ArrowLeft size={13} />
                <span>All Curated Journeys</span>
              </button>

              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <h1 style={{
                  fontSize: '1.85rem', fontWeight: 700, color: '#F2EBE4',
                  letterSpacing: '-0.035em', margin: 0,
                }}>
                  {trip.destination}
                </h1>
                <StatusBadge status={trip.status} labels={TRIP_STATUS_LABELS} />
              </div>

              <p style={{ fontSize: '0.8rem', color: 'rgba(242,235,228,0.75)', margin: '6px 0 0' }}>
                Traveler: <strong>{client?.name || 'Traveler'}</strong> · {trip.start_date || 'TBD'} → {trip.end_date || 'TBD'} · Target: ${(trip.budget || 0).toLocaleString()}
              </p>
            </div>

            {/* Specialist Action Buttons */}
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              {(trip.status === 'in_review' || trip.status === 'planning' || trip.status === 'planned') && (
                <button
                  onClick={handleSendProposal}
                  disabled={sendingProposal}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 7,
                    backgroundColor: '#C4A15B', color: '#0D141B',
                    border: 'none', borderRadius: 9999, padding: '10px 22px',
                    fontSize: '0.78rem', fontWeight: 700, cursor: sendingProposal ? 'not-allowed' : 'pointer',
                    boxShadow: '0 4px 16px rgba(196,161,91,0.35)',
                    transition: 'all 0.18s ease',
                  }}
                >
                  {sendingProposal ? <Spinner size={14} color="#0D141B" /> : (
                    <>
                      <Send size={14} />
                      <span>Dispatch Proposal to Traveler</span>
                    </>
                  )}
                </button>
              )}

              <button
                onClick={() => navigate(`/organizer/trips/${trip.id}/proposal`)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 6,
                  backgroundColor: 'rgba(255,255,255,0.12)', color: '#F2EBE4',
                  border: '1px solid rgba(255,255,255,0.22)', borderRadius: 9999,
                  padding: '10px 18px', fontSize: '0.78rem', fontWeight: 600,
                  cursor: 'pointer', backdropFilter: 'blur(8px)',
                }}
              >
                <FileText size={14} />
                <span>Client Proposal View</span>
              </button>

              <button
                onClick={() => navigate(`/planner?client_id=${client?.id}`)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 6,
                  backgroundColor: 'rgba(255,255,255,0.08)', color: 'rgba(242,235,228,0.9)',
                  border: '1px solid rgba(255,255,255,0.18)', borderRadius: 9999,
                  padding: '10px 16px', fontSize: '0.78rem', fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <span>Edit in Planner</span>
              </button>
            </div>
          </div>
        </div>

        {/* Success Banner */}
        {proposalSuccess && (
          <div style={{
            padding: '12px 40px', backgroundColor: '#dcfce7', color: '#166534',
            fontSize: '0.82rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8,
            borderBottom: '1px solid #bbf7d0'
          }}>
            <CheckCircle2 size={16} />
            <span>Proposal has been successfully dispatched to the traveler portal!</span>
          </div>
        )}

        {/* Tab Controls */}
        <div style={{
          display: 'flex', gap: 0,
          borderBottom: `1px solid ${t.divider}`,
          padding: '0 40px', flexShrink: 0,
          backgroundColor: isDark ? 'rgba(13,20,27,0.7)' : '#FAF7F2',
        }}>
          {[
            { key: 'itinerary', label: 'Curated Itinerary' },
            { key: 'quote', label: 'Commercial Quote' },
          ].map(tabItem => (
            <button
              key={tabItem.key}
              onClick={() => setTab(tabItem.key)}
              style={{
                padding: '14px 22px', background: 'none', border: 'none',
                borderBottom: tab === tabItem.key ? '2px solid #C4A15B' : '2px solid transparent',
                color: tab === tabItem.key ? t.text : t.textMuted,
                fontSize: '0.84rem', fontWeight: tab === tabItem.key ? 600 : 400,
                cursor: 'pointer', fontFamily: 'inherit',
                transition: 'color 0.15s ease',
              }}
            >
              {tabItem.label}
            </button>
          ))}
        </div>

        {/* Tab Content */}
        <div
          className="no-scrollbar"
          style={{ flex: 1, overflowY: 'auto', padding: '28px 40px 48px' }}
        >
          {tab === 'itinerary' && (
            itinerary.length === 0 ? (
              <div style={{
                textAlign: 'center', padding: '50px 20px',
                backgroundColor: t.cardBg,
                borderRadius: 16, border: `1px dashed ${t.cardBorder}`,
                boxShadow: t.cardShadow,
                maxWidth: 600, margin: '20px auto 0',
              }}>
                <Calendar size={36} color="#C4A15B" style={{ opacity: 0.8, margin: '0 auto 12px' }} />
                <p style={{ fontSize: '1rem', fontWeight: 600, color: t.text, margin: '0 0 6px' }}>
                  No Daily Itinerary Generated Yet
                </p>
                <p style={{ fontSize: '0.8rem', color: t.textMuted, margin: '0 0 20px' }}>
                  Use the AI Travel Architect to assemble a bespoke day-by-day plan for this client.
                </p>
                <button
                  onClick={() => navigate(`/planner?client_id=${client?.id}`)}
                  style={{
                    backgroundColor: '#C4A15B', color: '#0D141B',
                    border: 'none', borderRadius: 9999, padding: '10px 22px',
                    fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer',
                  }}
                >
                  Open AI Planner
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxWidth: 780 }}>
                {itinerary.map(day => (
                  <DayCard
                    key={day.id || day.day_number}
                    day={day}
                    onUpdateDay={async (updatedDay) => {
                      const idx = itinerary.findIndex(d => d.day_number === updatedDay.day_number);
                      if (idx !== -1) {
                        try {
                          await itinerariesApi.update(trip.id, updatedDay.id, {
                            day_number: updatedDay.day_number,
                            title: updatedDay.title,
                            description: updatedDay.description
                          });
                          const newItin = [...itinerary];
                          newItin[idx] = updatedDay;
                          setItinerary(newItin);
                        } catch (err) {
                          setError('Failed to update day.');
                        }
                      }
                    }}
                    onRegenerateDay={(dayNum) => {
                      setItinerary(prev => prev.map(d => 
                        d.day_number === dayNum 
                          ? { ...d, description: `${d.description}\nCurated private scenic vista and gourmet dinner tasting.` }
                          : d
                      ));
                    }}
                  />
                ))}
              </div>
            )
          )}

          {tab === 'quote' && quote && (
            <div style={{ maxWidth: 660 }}>
              <div style={{
                backgroundColor: t.cardBg,
                border: '1px solid rgba(196, 161, 91, 0.4)',
                borderRadius: 18, padding: '26px 30px', marginBottom: 20,
                boxShadow: t.cardShadow,
              }}>
                <span style={{ fontSize: '0.7rem', letterSpacing: '0.1em', textTransform: 'uppercase', color: t.textSubtle }}>
                  Total Curated Quoted Value
                </span>
                <p style={{ fontSize: '2.5rem', fontWeight: 700, letterSpacing: '-0.04em', margin: '4px 0 2px', color: '#C4A15B' }}>
                  {quote.currency || 'USD'} {Number(quote.total_price || 0).toLocaleString()}
                </p>
                <p style={{ fontSize: '0.8rem', color: t.textMuted, margin: 0 }}>
                  Includes {quote.markup_percentage || 10}% specialist margin
                </p>
              </div>

              <div style={{
                backgroundColor: t.cardBg,
                border: `1px solid ${t.cardBorder}`,
                borderRadius: 14, padding: '18px 22px', marginBottom: 20,
                boxShadow: t.cardShadow,
              }}>
                <p style={{ fontSize: '0.74rem', fontWeight: 600, color: isDark ? '#C4A15B' : '#937025', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 12 }}>
                  Financial Breakdown
                </p>
                {[
                  ['Base Cost', `${quote.currency || 'USD'} ${Number(quote.base_cost || 0).toLocaleString()}`],
                  ['Curator Margin', `${quote.markup_percentage || 10}%`],
                  ['Total Client Price', `${quote.currency || 'USD'} ${Number(quote.total_price || 0).toLocaleString()}`],
                ].map(([k, v]) => (
                  <div key={k} style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderBottom: `1px solid ${t.divider}`, fontSize: '0.84rem' }}>
                    <span style={{ color: t.textMuted }}>{k}</span>
                    <span style={{ fontWeight: 600, color: t.text }}>{v}</span>
                  </div>
                ))}
              </div>

              <button
                onClick={handleSendProposal}
                disabled={sendingProposal}
                style={{
                  width: '100%', padding: '14px 0', borderRadius: 9999,
                  backgroundColor: '#C4A15B', color: '#0D141B',
                  border: 'none', cursor: sendingProposal ? 'not-allowed' : 'pointer',
                  fontWeight: 700, fontSize: '0.84rem',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                  boxShadow: '0 4px 16px rgba(196,161,91,0.3)',
                }}
              >
                <Send size={15} />
                <span>Confirm & Dispatch Proposal</span>
              </button>
            </div>
          )}

          {tab === 'quote' && !quote && (
            <div style={{
              textAlign: 'center', padding: '50px 20px',
              backgroundColor: t.cardBg,
              borderRadius: 16, border: `1px dashed ${t.cardBorder}`,
              boxShadow: t.cardShadow,
              maxWidth: 600, margin: '20px auto 0',
            }}>
              <DollarSign size={36} color="#C4A15B" style={{ opacity: 0.8, margin: '0 auto 12px' }} />
              <p style={{ fontSize: '1rem', fontWeight: 600, color: t.text, margin: '0 0 6px' }}>
                No Commercial Quote Generated Yet
              </p>
              <p style={{ fontSize: '0.8rem', color: t.textMuted, margin: '0 0 20px' }}>
                Generate or save an itinerary in the AI Planner to calculate quote breakdowns.
              </p>
              <button
                onClick={() => navigate(`/planner?client_id=${client?.id}`)}
                style={{
                  backgroundColor: '#C4A15B', color: '#0D141B',
                  border: 'none', borderRadius: 9999, padding: '10px 22px',
                  fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer',
                }}
              >
                Open AI Planner
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

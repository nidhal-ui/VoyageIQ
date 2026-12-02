import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Spinner, ErrorBanner } from '../../components/NavElements';
import { tripsApi, clientsApi, itinerariesApi, quotesApi } from '../../services/organizerService';

const NAV_ITEMS = ['Overview', 'Itinerary', 'Quote', 'Approve'];

export default function ProposalPage() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [trip, setTrip] = useState(null);
  const [client, setClient] = useState(null);
  const [quote, setQuote] = useState(null);
  const [itinerary, setItinerary] = useState([]);

  const [active, setActive] = useState(0);
  const [proposalStatus, setProposalStatus] = useState('Draft');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    async function loadData() {
      try {
        const tripData = await tripsApi.get(id);
        setTrip(tripData);
        setProposalStatus(tripData.status === 'planned' ? 'Draft' : 'Sent');

        const [clientData, itineraryData, quotesData] = await Promise.all([
          clientsApi.get(tripData.client_id),
          itinerariesApi.list(id),
          quotesApi.list()
        ]);

        setClient(clientData);
        setItinerary(itineraryData);
        const foundQuote = quotesData.find(q => String(q.trip_id) === id);
        setQuote(foundQuote);
      } catch (err) {
        setError(err.message || 'Failed to load proposal details.');
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, [id]);

  if (loading) {
    return <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh', backgroundColor: '#F2EBE4' }}><Spinner size={40} /></div>;
  }

  if (error || !trip || !quote) {
    return (
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        height: '100vh', backgroundColor: '#F2EBE4',
        fontFamily: "'Switzer', 'Inter', system-ui, sans-serif", flexDirection: 'column', gap: 14,
        color: '#0D141B',
      }}>
        <div style={{
          width: 52, height: 52, borderRadius: 14,
          backgroundColor: '#FFFFFF',
          border: '1px solid rgba(13, 20, 27, 0.08)',
          boxShadow: '0 4px 16px rgba(13, 20, 27, 0.06)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#C4A15B" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
            <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
          </svg>
        </div>
        <p style={{ fontSize: '1.05rem', fontWeight: 600, color: '#0D141B', margin: 0 }}>
          {error || 'No quote found for this trip yet.'}
        </p>
        <p style={{ fontSize: '0.8rem', color: 'rgba(13, 20, 27, 0.6)', margin: 0 }}>
          The travel concierge can generate a quote in the journey details workspace.
        </p>
        <button
          onClick={() => navigate(-1)}
          style={{
            backgroundColor: '#0D141B',
            border: 'none',
            color: '#F2EBE4', padding: '10px 22px', borderRadius: 9999,
            cursor: 'pointer', fontFamily: 'inherit', fontSize: '0.8rem', fontWeight: 600,
            marginTop: 8,
          }}
        >
          ← Return to Journey
        </button>
      </div>
    );
  }


  const imageUrl = `https://images.unsplash.com/photo-1436491865332-7a61a109cc05?q=80&w=1200&auto=format&fit=crop`;
  // Just use a placeholder group size since backend doesn't store group size in trip schema directly (it's in preferences or AI plan but let's assume 2)
  const groupSize = 2;

  async function handleStatusChange(newStatus) {
    setProposalStatus(newStatus);
    // Ideally we'd call tripsApi.update(trip.id, { status: newStatus.toLowerCase() }) here
    // but the backend statuses are planned, completed, cancelled etc. Let's just update local state.
  }

  return (
    <>
      <style>{`
        @media (max-width: 767px) {
          #proposal-root { grid-template-columns: 1fr !important; grid-template-rows: auto 55vh !important; height: auto !important; min-height: 100vh !important; }
          #proposal-left { padding: 3rem 2rem 7rem !important; }
        }
      `}</style>

      <div id="proposal-root" style={{
        display: 'grid', gridTemplateColumns: '1fr 1fr', gridTemplateRows: '100vh',
        width: '100vw', height: '100vh', overflow: 'hidden',
        backgroundColor: '#F2EBE4',
        fontFamily: "'Inter', system-ui, sans-serif", color: '#0D141B',
      }}>

        {/* Left panel */}
        <div id="proposal-left" style={{
          position: 'relative', display: 'flex',
          alignItems: 'center', justifyContent: 'center',
          padding: '3rem', overflow: 'hidden',
        }}>
          {/* Brand */}
          <div style={{ position: 'absolute', top: '2rem', left: '2rem', display: 'flex', alignItems: 'center', gap: '0.625rem' }}>
            <div style={{ width: 30, height: 30, borderRadius: 8, backgroundColor: '#0D141B', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <span style={{ color: '#F2EBE4', fontSize: '0.7rem', fontWeight: 700 }}>V</span>
            </div>
            <span style={{ fontSize: '0.65rem', fontWeight: 600, letterSpacing: '0.16em', textTransform: 'uppercase', color: '#969696' }}>VoyageIQ</span>
          </div>

          {/* Organizer controls */}
          <div style={{ position: 'absolute', top: '2rem', display: 'flex', gap: '0.5rem', zIndex: 20 }}>
            {proposalStatus === 'Draft' && (
              <button onClick={() => handleStatusChange('Sent')} style={{ backgroundColor: '#0D141B', color: '#F2EBE4', border: 'none', borderRadius: 9999, padding: '8px 16px', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer' }}>
                Send to Client
              </button>
            )}
            {proposalStatus === 'Sent' && (
              <span style={{ backgroundColor: '#dbeafe', color: '#1e40af', padding: '8px 16px', borderRadius: 9999, fontSize: '0.75rem', fontWeight: 600 }}>
                Sent to Client
              </span>
            )}
            {proposalStatus === 'Changes Requested' && (
              <span style={{ backgroundColor: '#fef3c7', color: '#92400e', padding: '8px 16px', borderRadius: 9999, fontSize: '0.75rem', fontWeight: 600 }}>
                Changes Requested
              </span>
            )}
            {proposalStatus === 'Accepted' && (
              <span style={{ backgroundColor: '#dcfce7', color: '#166534', padding: '8px 16px', borderRadius: 9999, fontSize: '0.75rem', fontWeight: 600 }}>
                Proposal Accepted
              </span>
            )}
          </div>

          {/* Back */}
          <button
            onClick={() => navigate(-1)}
            style={{
              position: 'absolute', top: '2rem', right: '2rem',
              background: 'none', border: 'none', cursor: 'pointer',
              fontSize: '0.75rem', color: '#6b7280', fontFamily: 'inherit',
            }}
          >
            ← Back
          </button>

          {/* Center copy */}
          <div style={{ textAlign: 'center', zIndex: 1 }}>
            <p style={{ marginBottom: '1.5rem', fontSize: '0.6875rem', letterSpacing: '0.18em', color: '#969696', textTransform: 'uppercase' }}>
              Client Proposal · {trip.start_date || 'TBD'}
            </p>
            <h1 style={{
              marginBottom: '1.75rem',
              fontSize: 'clamp(2.4rem, 4.5vw, 4.5rem)',
              fontWeight: 600, lineHeight: 1.08,
              letterSpacing: '-0.02em', color: '#0D141B',
            }}>
              Curated {trip.destination}<br />Retreat
            </h1>
            <p style={{ fontSize: '0.6875rem', letterSpacing: '0.18em', color: '#969696', textTransform: 'uppercase' }}>
              {client ? `For ${client.name} · ` : ''}{groupSize} Guests · {itinerary.length || 8} Days
            </p>
          </div>

          {/* Vertical nav */}
          <nav style={{ position: 'absolute', bottom: '3rem', left: '3rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {NAV_ITEMS.map((label, idx) => (
              <button
                key={label}
                onClick={() => setActive(idx)}
                style={{
                  fontSize: '0.6875rem', letterSpacing: '0.14em', textTransform: 'uppercase',
                  background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left',
                  color: idx === active ? '#0D141B' : '#969696',
                  fontWeight: idx === active ? 700 : 400,
                  fontFamily: 'inherit',
                }}
              >
                {String(idx + 1).padStart(2, '0')} — {label}
              </button>
            ))}
          </nav>

          {/* Page counter */}
          <div style={{ position: 'absolute', bottom: '3rem', right: '3rem', fontSize: '0.6875rem', letterSpacing: '0.08em', color: '#969696' }}>
            <span style={{ color: '#0D141B', fontWeight: 600 }}>{String(active + 1).padStart(2, '0')}</span>
            <span style={{ margin: '0 4px' }}>/</span>
            <span>04</span>
          </div>
        </div>

        {/* Right panel */}
        <div style={{ position: 'relative', height: '100%', overflow: 'hidden' }}>
          <img
            src={imageUrl}
            alt={trip.destination}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
            draggable={false}
          />
          <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to bottom, transparent 40%, rgba(13,20,27,0.24) 100%)', pointerEvents: 'none' }} />

          {/* Luxury badge */}
          <div style={{
            position: 'absolute', top: '2rem', right: '2rem', zIndex: 10,
            display: 'flex', alignItems: 'center', gap: '0.5rem',
            borderRadius: '9999px', padding: '0.375rem 0.875rem',
            backgroundColor: 'rgba(242,235,228,0.15)', backdropFilter: 'blur(14px)',
            border: '1px solid rgba(242,235,228,0.26)',
          }}>
            <div style={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: '#C4A15B' }} />
            <span style={{ fontSize: '0.625rem', fontWeight: 600, letterSpacing: '0.14em', textTransform: 'uppercase', color: '#F2EBE4' }}>
              Luxury Collection
            </span>
          </div>

          {/* Quote card */}
          {quote && (
            <div style={{
              position: 'absolute', bottom: '3rem', right: '3rem', zIndex: 10,
              width: '19rem', borderRadius: '1.75rem',
              backgroundColor: '#F2EBE4', padding: '2rem',
              boxShadow: '0 2px 24px rgba(13,20,27,0.11)',
            }}>
              <p style={{ marginBottom: '1.25rem', fontSize: '0.625rem', letterSpacing: '0.18em', textTransform: 'uppercase', color: '#969696' }}>
                Quote Summary
              </p>
              <div style={{ height: 1, backgroundColor: 'rgba(13,20,27,0.08)', marginBottom: '1.25rem' }} />

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '0.625rem' }}>
                <span style={{ fontSize: '0.6875rem', letterSpacing: '0.1em', textTransform: 'uppercase', color: '#969696' }}>Total Price</span>
                <span style={{ fontSize: '1.5rem', fontWeight: 600, color: '#0D141B', letterSpacing: '-0.02em' }}>
                  {quote.currency} {quote.total_price.toLocaleString()}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                <span style={{ fontSize: '0.6875rem', letterSpacing: '0.1em', textTransform: 'uppercase', color: '#969696' }}>Travelers</span>
                <span style={{ fontSize: '0.875rem', fontWeight: 500, color: '#0D141B' }}>{groupSize} Guests</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '1.5rem' }}>
                <span style={{ fontSize: '0.6875rem', letterSpacing: '0.1em', textTransform: 'uppercase', color: '#969696' }}>Duration</span>
                <span style={{ fontSize: '0.875rem', fontWeight: 500, color: '#0D141B' }}>{itinerary.length || 8} Days</span>
              </div>

              <div style={{ height: 1, backgroundColor: 'rgba(13,20,27,0.08)', marginBottom: '1.25rem' }} />

              <button
                id="btn-accept-quote"
                onClick={() => {
                  if (proposalStatus === 'Sent') handleStatusChange('Accepted');
                }}
                disabled={proposalStatus !== 'Sent'}
                style={{
                  width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem',
                  borderRadius: '9999px', padding: '0.9rem 0',
                  fontSize: '0.6875rem', fontWeight: 600, letterSpacing: '0.14em', textTransform: 'uppercase',
                  color: '#F2EBE4', border: 'none', cursor: proposalStatus === 'Sent' ? 'pointer' : 'default', fontFamily: 'inherit',
                  backgroundColor: proposalStatus === 'Accepted' ? '#356B48' : (proposalStatus === 'Sent' ? '#0D141B' : '#9ca3af'),
                  transition: 'background-color 0.3s ease',
                  marginBottom: '10px'
                }}
              >
                {proposalStatus === 'Accepted' ? (
                  <>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                    Quote Accepted
                  </>
                ) : (proposalStatus === 'Draft' ? 'Draft Mode' : 'Accept Quote (Client Simulation)')}
              </button>

              {proposalStatus === 'Sent' && (
                <button
                  onClick={() => handleStatusChange('Changes Requested')}
                  style={{
                    width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    borderRadius: '9999px', padding: '0.9rem 0',
                    fontSize: '0.6875rem', fontWeight: 600, letterSpacing: '0.14em', textTransform: 'uppercase',
                    color: '#0D141B', border: '1px solid rgba(13,20,27,0.2)', cursor: 'pointer', fontFamily: 'inherit',
                    backgroundColor: 'transparent'
                  }}
                >
                  Request Changes
                </button>
              )}
              <p style={{ marginTop: '0.875rem', textAlign: 'center', fontSize: '0.6875rem', color: '#969696', lineHeight: 1.5 }}>
                Subject to availability · Prices in {quote.currency}
              </p>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

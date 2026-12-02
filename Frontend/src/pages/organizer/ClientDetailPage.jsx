import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { OrgSidebar } from './OrganizerLayout';
import { useCuratorTheme } from '../../context/CuratorThemeContext';
import { StatusBadge, Spinner, ErrorBanner } from '../../components/NavElements';
import { clientsApi, tripsApi } from '../../services/organizerService';
import { TRIP_STATUS_LABELS } from '../../services/organizerService';
import { 
  Users, 
  ArrowLeft, 
  Compass, 
  ChevronRight, 
  Mail, 
  Phone, 
  Calendar, 
  Plus, 
  Edit3,
  DollarSign,
  Sun,
  Moon
} from 'lucide-react';

export default function ClientDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { isDark, toggleTheme, tokens: t } = useCuratorTheme();

  const [client, setClient] = useState(null);
  const [trips, setTrips] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    async function loadData() {
      try {
        const [clientData, tripsData] = await Promise.all([
          clientsApi.get(id),
          tripsApi.list()
        ]);
        setClient(clientData);
        setTrips((tripsData || []).filter(t => t.client_id === parseInt(id, 10)));
      } catch (err) {
        setError(err.message || 'Failed to load client details.');
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, [id]);

  if (loading) {
    return (
      <div style={{ display: 'flex', width: '100vw', height: '100vh', backgroundColor: t.bg, color: t.text }}>
        <OrgSidebar active="/organizer/clients" />
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Spinner size={34} color="#C4A15B" />
        </div>
      </div>
    );
  }

  if (error || !client) {
    return (
      <div style={{ display: 'flex', width: '100vw', height: '100vh', backgroundColor: t.bg, color: t.text }}>
        <OrgSidebar active="/organizer/clients" />
        <div style={{ flex: 1, padding: 48 }}>
          <ErrorBanner error={error || 'Client not found.'} />
          <button
            onClick={() => navigate('/organizer/clients')}
            style={{
              marginTop: 16, background: 'none', border: 'none',
              color: '#C4A15B', cursor: 'pointer', fontSize: '0.85rem',
            }}
          >
            ← Back to Clients
          </button>
        </div>
      </div>
    );
  }

  const totalSpend = trips.reduce((sum, t) => sum + (t.budget || 0), 0);
  const avatarUrl = `https://ui-avatars.com/api/?name=${encodeURIComponent(client.name)}&background=0D141B&color=F2EBE4`;

  return (
    <div style={{
      display: 'flex', width: '100vw', height: '100vh', overflow: 'hidden',
      fontFamily: "'Switzer', 'Inter', system-ui, sans-serif",
      backgroundColor: t.bg, color: t.text,
      transition: 'background-color 0.2s ease, color 0.2s ease',
    }}>
      <OrgSidebar active="/organizer/clients" />

      <div
        className="no-scrollbar"
        style={{
          flex: 1, height: '100%', overflowY: 'auto',
          padding: '36px 44px', boxSizing: 'border-box',
          position: 'relative',
        }}
      >
        {/* Subtle Ambient Top Glow */}
        <div style={{
          position: 'absolute', top: -100, right: 80, width: 450, height: 450,
          background: t.bgGradient,
          pointerEvents: 'none',
        }} />

        {/* Top Controls */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
          <button
            onClick={() => navigate('/organizer/clients')}
            style={{
              background: 'none', border: 'none', color: t.textMuted,
              fontSize: '0.8rem', cursor: 'pointer', fontFamily: 'inherit',
              display: 'flex', alignItems: 'center', gap: 6, padding: 0,
            }}
            onMouseEnter={e => e.currentTarget.style.color = t.text}
            onMouseLeave={e => e.currentTarget.style.color = t.textMuted}
          >
            <ArrowLeft size={14} />
            <span>All Traveler Clients</span>
          </button>

          <button
            onClick={toggleTheme}
            style={{
              display: 'flex', alignItems: 'center', gap: 7,
              padding: '8px 14px', borderRadius: 9999,
              backgroundColor: isDark ? 'rgba(255, 255, 255, 0.05)' : '#FFFFFF',
              border: `1px solid ${t.border}`,
              color: t.text, fontSize: '0.78rem', fontWeight: 600,
              cursor: 'pointer', fontFamily: 'inherit',
              boxShadow: isDark ? 'none' : '0 2px 8px rgba(13,20,27,0.03)',
            }}
          >
            {isDark ? <Sun size={14} color="#C4A15B" /> : <Moon size={14} color="#0D141B" />}
            <span>{isDark ? 'Light' : 'Dark'}</span>
          </button>
        </div>

        {/* Client Header Card */}
        <div style={{
          display: 'flex', alignItems: 'flex-start', gap: 24, marginBottom: 32,
          backgroundColor: t.cardBg,
          border: `1px solid ${t.cardBorder}`,
          borderRadius: 22, padding: '28px 32px',
          boxShadow: t.cardShadow,
        }}>
          <img
            src={avatarUrl}
            alt={client.name}
            style={{
              width: 72, height: 72, borderRadius: '50%', objectFit: 'cover',
              flexShrink: 0, border: '2px solid rgba(196, 161, 91, 0.4)',
            }}
          />
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <h1 style={{ fontSize: '1.7rem', fontWeight: 700, color: t.text, letterSpacing: '-0.03em', margin: 0 }}>
                  {client.name}
                </h1>
                <span style={{
                  fontSize: '0.62rem', fontWeight: 700,
                  color: isDark ? '#34d399' : '#059669',
                  backgroundColor: isDark ? 'rgba(52, 211, 153, 0.12)' : 'rgba(16, 185, 129, 0.12)',
                  border: isDark ? '1px solid rgba(52, 211, 153, 0.3)' : '1px solid rgba(16, 185, 129, 0.25)',
                  borderRadius: 9999, padding: '2px 8px',
                  letterSpacing: '0.04em', textTransform: 'uppercase',
                }}>
                  VIP Client
                </span>
              </div>

              <div style={{ display: 'flex', gap: 10 }}>
                <button
                  onClick={() => navigate(`/organizer/clients/${client.id}/edit`)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 6,
                    backgroundColor: isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(13, 20, 27, 0.05)',
                    border: `1px solid ${t.border}`,
                    borderRadius: 9999, padding: '8px 16px',
                    color: t.text, fontSize: '0.78rem', cursor: 'pointer', fontWeight: 600
                  }}
                >
                  <Edit3 size={13} />
                  <span>Edit Profile</span>
                </button>

                <button
                  onClick={() => navigate(`/planner?client_id=${client.id}`)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 6,
                    backgroundColor: '#0D141B', color: '#F2EBE4',
                    border: 'none', borderRadius: 9999, padding: '8px 18px',
                    fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer',
                    boxShadow: '0 4px 12px rgba(13,20,27,0.15)'
                  }}
                >
                  <Plus size={14} color="#C4A15B" />
                  <span>Curate Journey</span>
                </button>
              </div>
            </div>

            <p style={{ fontSize: '0.84rem', color: t.textMuted, margin: '0 0 16px' }}>
              {client.email} · {client.phone || 'No phone recorded'}
            </p>

            <div style={{ display: 'flex', gap: 32, paddingTop: 14, borderTop: `1px solid ${t.divider}` }}>
              <div>
                <p style={{ fontSize: '0.66rem', color: t.textSubtle, textTransform: 'uppercase', margin: '0 0 3px', fontWeight: 600 }}>
                  Curated Journeys
                </p>
                <p style={{ fontSize: '1.1rem', fontWeight: 700, color: t.text, margin: 0 }}>
                  {trips.length}
                </p>
              </div>
              <div>
                <p style={{ fontSize: '0.66rem', color: t.textSubtle, textTransform: 'uppercase', margin: '0 0 3px', fontWeight: 600 }}>
                  Total Spend
                </p>
                <p style={{ fontSize: '1.1rem', fontWeight: 700, color: '#C4A15B', margin: 0 }}>
                  ${totalSpend.toLocaleString()}
                </p>
              </div>
              <div>
                <p style={{ fontSize: '0.66rem', color: t.textSubtle, textTransform: 'uppercase', margin: '0 0 3px', fontWeight: 600 }}>
                  Client Since
                </p>
                <p style={{ fontSize: '1.1rem', fontWeight: 700, color: isDark ? '#38bdf8' : '#0284c7', margin: 0 }}>
                  {client.created_at ? new Date(client.created_at).getFullYear() : '2026'}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Client Trips Section */}
        <div>
          <h2 style={{ fontSize: '1.15rem', fontWeight: 700, color: t.text, letterSpacing: '-0.02em', margin: '0 0 16px' }}>
            Journeys Under Concierge Management ({trips.length})
          </h2>

          {trips.length === 0 ? (
            <div style={{
              backgroundColor: t.cardBg,
              border: `1px dashed ${t.border}`,
              borderRadius: 20, padding: '50px 20px', textAlign: 'center',
              boxShadow: t.cardShadow,
            }}>
              <Compass size={34} color="#C4A15B" style={{ opacity: 0.7, margin: '0 auto 12px' }} />
              <p style={{ fontSize: '0.98rem', fontWeight: 600, color: t.text, margin: '0 0 6px' }}>
                No Journeys For This Client Yet
              </p>
              <p style={{ fontSize: '0.8rem', color: t.textMuted, margin: '0 0 20px' }}>
                Design a bespoke itinerary for {client.name} in the AI Travel Architect.
              </p>
              <button
                onClick={() => navigate(`/planner?client_id=${client.id}`)}
                style={{
                  backgroundColor: '#0D141B', color: '#F2EBE4',
                  border: 'none', borderRadius: 9999, padding: '10px 22px',
                  fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer',
                }}
              >
                Plan Journey in AI Architect
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {trips.map(trip => {
                const destLower = (trip.destination || '').toLowerCase();
                let img = 'https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?q=80&w=250&auto=format&fit=crop';
                if (destLower.includes('rome')) img = 'https://images.unsplash.com/photo-1552832230-c0197dd311b5?q=80&w=250&auto=format&fit=crop';
                else if (destLower.includes('munnar')) img = 'https://images.unsplash.com/photo-1596401057633-54a8fe8ef647?q=80&w=250&auto=format&fit=crop';
                else if (destLower.includes('swiss')) img = 'https://images.unsplash.com/photo-1530122037265-a5f1f91d3b99?q=80&w=250&auto=format&fit=crop';
                else if (destLower.includes('tokyo') || destLower.includes('japan')) img = 'https://images.unsplash.com/photo-1503899036084-c55cdd92da26?q=80&w=250&auto=format&fit=crop';

                return (
                  <div
                    key={trip.id}
                    onClick={() => navigate(`/organizer/trips/${trip.id}`)}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 18,
                      padding: '16px 20px',
                      backgroundColor: t.cardBg,
                      border: `1px solid ${t.cardBorder}`,
                      borderRadius: 16, cursor: 'pointer',
                      boxShadow: t.cardShadow,
                      transition: 'all 0.18s ease',
                    }}
                    onMouseEnter={e => {
                      e.currentTarget.style.borderColor = 'rgba(196, 161, 91, 0.45)';
                      e.currentTarget.style.backgroundColor = t.cardHoverBg;
                    }}
                    onMouseLeave={e => {
                      e.currentTarget.style.borderColor = t.cardBorder;
                      e.currentTarget.style.backgroundColor = t.cardBg;
                    }}
                  >
                    <img
                      src={img}
                      alt={trip.destination}
                      style={{
                        width: 52, height: 52, borderRadius: 10,
                        objectFit: 'cover', flexShrink: 0,
                        border: `1px solid ${t.border}`,
                      }}
                    />

                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{
                        fontSize: '0.98rem', fontWeight: 600, color: t.text,
                        margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                      }}>
                        {trip.destination}
                      </p>
                      <p style={{ fontSize: '0.74rem', color: t.textMuted, margin: '2px 0 0' }}>
                        {trip.start_date || 'TBD'} → {trip.end_date || 'TBD'}
                      </p>
                    </div>

                    <StatusBadge status={trip.status} labels={TRIP_STATUS_LABELS} />

                    <div style={{ textAlign: 'right', minWidth: 90 }}>
                      <p style={{ fontSize: '0.98rem', fontWeight: 700, color: '#C4A15B', margin: 0 }}>
                        ${(trip.budget || 0).toLocaleString()}
                      </p>
                    </div>

                    <ChevronRight size={15} color={t.textSubtle} />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

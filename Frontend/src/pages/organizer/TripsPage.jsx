import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { OrgSidebar } from './OrganizerLayout';
import { useCuratorTheme } from '../../context/CuratorThemeContext';
import { StatusBadge, Spinner, ErrorBanner } from '../../components/NavElements';
import { tripsApi, clientsApi } from '../../services/organizerService';
import { TRIP_STATUS_LABELS } from '../../services/organizerService';
import { 
  Compass, 
  Search, 
  Plus, 
  ChevronRight, 
  Inbox, 
  Calendar, 
  DollarSign,
  Filter,
  Sun,
  Moon
} from 'lucide-react';

const FILTER_TABS = [
  { key: 'all',           label: 'All Journeys' },
  { key: 'in_review',     label: 'Curation Queue' },
  { key: 'planning',      label: 'In Planning' },
  { key: 'proposal_sent', label: 'Proposal Sent' },
  { key: 'confirmed',     label: 'Confirmed' },
  { key: 'completed',     label: 'Completed' },
];

export default function TripsPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const statusParam = searchParams.get('status') || 'all';
  const { isDark, toggleTheme, tokens: t } = useCuratorTheme();

  const [trips, setTrips] = useState([]);
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState(statusParam);
  const [searchQuery, setSearchQuery] = useState('');

  // Sync activeTab whenever URL query changes
  useEffect(() => {
    setActiveTab(statusParam);
  }, [statusParam]);

  const handleTabChange = (tabKey) => {
    setActiveTab(tabKey);
    if (tabKey === 'all') {
      navigate('/organizer/trips', { replace: true });
    } else {
      navigate(`/organizer/trips?status=${tabKey}`, { replace: true });
    }
  };

  useEffect(() => {
    async function loadData() {
      try {
        const [tripsData, clientsData] = await Promise.all([
          tripsApi.list().catch(() => []),
          clientsApi.list().catch(() => []),
        ]);
        setTrips(tripsData || []);
        setClients(clientsData || []);
      } catch (err) {
        setError(err.message || 'Failed to load curations.');
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, []);

  const isQueueView = activeTab === 'in_review';

  const filteredTrips = trips.filter(trip => {
    const matchesStatus = activeTab === 'all' || trip.status === activeTab;
    const client = clients.find(c => c.id === trip.client_id);
    const searchTarget = `${trip.destination || ''} ${client?.name || ''}`.toLowerCase();
    const matchesSearch = searchTarget.includes(searchQuery.toLowerCase());
    return matchesStatus && matchesSearch;
  });

  return (
    <div style={{
      display: 'flex', width: '100vw', height: '100vh', overflow: 'hidden',
      fontFamily: "'Switzer', 'Inter', system-ui, sans-serif",
      backgroundColor: t.bg,
      color: t.text,
      transition: 'background-color 0.2s ease, color 0.2s ease',
    }}>
      <OrgSidebar active={isQueueView ? '/organizer/trips?status=in_review' : '/organizer/trips'} />

      <div
        className="no-scrollbar"
        style={{
          flex: 1, height: '100%', overflowY: 'auto',
          padding: '36px 44px', boxSizing: 'border-box',
          position: 'relative',
        }}
      >
        {/* Ambient Top Glow */}
        <div style={{
          position: 'absolute', top: -100, right: 80, width: 450, height: 450,
          background: t.bgGradient,
          pointerEvents: 'none',
        }} />

        {/* Header */}
        <div style={{
          display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between',
          marginBottom: 28, position: 'relative', zIndex: 1,
        }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <span style={{
                fontSize: '0.68rem', fontWeight: 600,
                color: isQueueView ? '#a855f7' : (isDark ? '#C4A15B' : '#937025'),
                letterSpacing: '0.12em', textTransform: 'uppercase',
              }}>
                {isQueueView ? 'Incoming Traveler Requests' : 'Curator Portfolio'}
              </span>
            </div>
            <h1 style={{
              fontSize: '2.1rem', fontWeight: 700, color: t.text,
              letterSpacing: '-0.035em', margin: 0,
            }}>
              {isQueueView ? 'Curation Queue' : 'Curated Journeys'}
            </h1>
            <p style={{ fontSize: '0.84rem', color: t.textMuted, margin: '4px 0 0' }}>
              {isQueueView
                ? 'Traveler itineraries submitted for bespoke concierge polish, hidden gems, and commercial quotes.'
                : 'Overview of all traveler requests, active curations, proposals, and completed journeys.'}
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              onClick={() => navigate('/planner')}
              style={{
                display: 'flex', alignItems: 'center', gap: 8,
                backgroundColor: '#0D141B', color: '#F2EBE4',
                border: 'none', borderRadius: 9999,
                padding: '11px 22px', fontSize: '0.82rem', fontWeight: 700,
                cursor: 'pointer', fontFamily: 'inherit', letterSpacing: '0.01em',
                boxShadow: '0 4px 18px rgba(13, 20, 27, 0.25)',
                transition: 'all 0.18s ease',
              }}
              onMouseEnter={e => {
                e.currentTarget.style.backgroundColor = '#1e293b';
                e.currentTarget.style.transform = 'translateY(-1px)';
              }}
              onMouseLeave={e => {
                e.currentTarget.style.backgroundColor = '#0D141B';
                e.currentTarget.style.transform = 'translateY(0)';
              }}
            >
              <Plus size={16} />
              <span>New Journey via Planner</span>
            </button>
          </div>
        </div>

        {error && <ErrorBanner error={error} />}

        {/* Filter Controls & Search */}
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          gap: 16, marginBottom: 24, position: 'relative', zIndex: 1,
        }}>
          {/* Status Tabs */}
          <div style={{
            display: 'flex', alignItems: 'center', gap: 6,
            backgroundColor: isDark ? 'rgba(255, 255, 255, 0.03)' : '#FFFFFF',
            padding: '4px', borderRadius: 14,
            border: `1px solid ${t.border}`,
            boxShadow: isDark ? 'none' : '0 2px 8px rgba(13,20,27,0.03)',
          }}>
            {FILTER_TABS.map(tab => {
              const count = tab.key === 'all' 
                ? trips.length 
                : trips.filter(t => t.status === tab.key).length;
              const isSelected = activeTab === tab.key;

              return (
                <button
                  key={tab.key}
                  onClick={() => handleTabChange(tab.key)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 7,
                    padding: '8px 14px', borderRadius: 10,
                    border: 'none', cursor: 'pointer',
                    fontFamily: 'inherit', fontSize: '0.78rem',
                    fontWeight: isSelected ? 600 : 500,
                    color: isSelected 
                      ? (isDark ? '#F2EBE4' : '#0D141B') 
                      : t.textMuted,
                    backgroundColor: isSelected 
                      ? (isDark ? 'rgba(196, 161, 91, 0.2)' : 'rgba(196, 161, 91, 0.18)') 
                      : 'transparent',
                    borderBottom: isSelected ? '2px solid #C4A15B' : '2px solid transparent',
                    transition: 'all 0.16s ease',
                  }}
                  onMouseEnter={e => {
                    if (!isSelected) e.currentTarget.style.color = t.text;
                  }}
                  onMouseLeave={e => {
                    if (!isSelected) e.currentTarget.style.color = t.textMuted;
                  }}
                >
                  <span>{tab.label}</span>
                  <span style={{
                    fontSize: '0.66rem', fontWeight: 700,
                    padding: '2px 7px', borderRadius: 9999,
                    backgroundColor: isSelected ? 'rgba(196, 161, 91, 0.35)' : (isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(13, 20, 27, 0.06)'),
                    color: isSelected ? (isDark ? '#F2EBE4' : '#0D141B') : t.textSubtle,
                  }}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Search Box */}
          <div style={{
            display: 'flex', alignItems: 'center', gap: 10,
            backgroundColor: isDark ? 'rgba(255, 255, 255, 0.03)' : '#FFFFFF',
            border: `1px solid ${t.border}`,
            borderRadius: 12, padding: '8px 14px', width: 280,
            boxShadow: isDark ? 'none' : '0 2px 8px rgba(13,20,27,0.03)',
          }}>
            <Search size={15} color={t.textSubtle} />
            <input
              type="text"
              placeholder="Search destination, traveler..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              style={{
                background: 'transparent', border: 'none', outline: 'none',
                color: t.text, fontSize: '0.8rem', width: '100%',
                fontFamily: 'inherit',
              }}
            />
          </div>
        </div>

        {/* Trips List */}
        {loading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: 60 }}>
            <Spinner size={34} color="#C4A15B" />
          </div>
        ) : filteredTrips.length === 0 ? (
          <div style={{
            backgroundColor: t.cardBg,
            border: `1px dashed ${t.border}`,
            borderRadius: 20, padding: '50px 20px', textAlign: 'center',
            boxShadow: t.cardShadow,
          }}>
            <Compass size={32} color="#C4A15B" style={{ opacity: 0.7, margin: '0 auto 12px' }} />
            <p style={{ fontSize: '0.98rem', fontWeight: 600, color: t.text, margin: '0 0 4px' }}>
              No Journeys Found
            </p>
            <p style={{ fontSize: '0.78rem', color: t.textMuted, margin: 0 }}>
              {activeTab === 'in_review'
                ? 'The curation queue is currently clear.'
                : 'No journeys matched your search criteria.'}
            </p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {filteredTrips.map(trip => {
              const client = clients.find(c => c.id === trip.client_id);
              const destLower = (trip.destination || '').toLowerCase();
              let imageUrl = 'https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?q=80&w=300&auto=format&fit=crop';
              if (destLower.includes('rome')) imageUrl = 'https://images.unsplash.com/photo-1552832230-c0197dd311b5?q=80&w=300&auto=format&fit=crop';
              else if (destLower.includes('munnar')) imageUrl = 'https://images.unsplash.com/photo-1596401057633-54a8fe8ef647?q=80&w=300&auto=format&fit=crop';
              else if (destLower.includes('swiss')) imageUrl = 'https://images.unsplash.com/photo-1530122037265-a5f1f91d3b99?q=80&w=300&auto=format&fit=crop';
              else if (destLower.includes('tokyo') || destLower.includes('japan')) imageUrl = 'https://images.unsplash.com/photo-1503899036084-c55cdd92da26?q=80&w=300&auto=format&fit=crop';
              else if (destLower.includes('paris')) imageUrl = 'https://images.unsplash.com/photo-1502602898657-3e91760cbb34?q=80&w=300&auto=format&fit=crop';

              return (
                <div
                  key={trip.id}
                  onClick={() => navigate(`/organizer/trips/${trip.id}`)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 20,
                    padding: '16px 20px',
                    backgroundColor: t.cardBg,
                    border: `1px solid ${t.cardBorder}`,
                    borderRadius: 18, cursor: 'pointer',
                    boxShadow: t.cardShadow,
                    transition: 'all 0.18s cubic-bezier(0.16, 1, 0.3, 1)',
                  }}
                  onMouseEnter={e => {
                    e.currentTarget.style.borderColor = 'rgba(196, 161, 91, 0.45)';
                    e.currentTarget.style.backgroundColor = t.cardHoverBg;
                    e.currentTarget.style.transform = 'translateX(2px)';
                  }}
                  onMouseLeave={e => {
                    e.currentTarget.style.borderColor = t.cardBorder;
                    e.currentTarget.style.backgroundColor = t.cardBg;
                    e.currentTarget.style.transform = 'translateX(0)';
                  }}
                >
                  <img
                    src={imageUrl}
                    alt={trip.destination}
                    style={{
                      width: 58, height: 58, borderRadius: 12,
                      objectFit: 'cover', flexShrink: 0,
                      border: `1px solid ${t.border}`,
                    }}
                  />

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 3 }}>
                      <p style={{
                        fontSize: '1rem', fontWeight: 600, color: t.text,
                        margin: 0, letterSpacing: '-0.01em',
                      }}>
                        {trip.destination}
                      </p>
                    </div>
                    <div style={{
                      display: 'flex', alignItems: 'center', gap: 8,
                      fontSize: '0.76rem', color: t.textMuted,
                    }}>
                      <span>{client?.name || 'Traveler'}</span>
                      <span>•</span>
                      <span>{trip.start_date || 'TBD'} → {trip.end_date || 'TBD'}</span>
                    </div>
                  </div>

                  <StatusBadge status={trip.status} labels={TRIP_STATUS_LABELS} />

                  <div style={{ textAlign: 'right', minWidth: 110 }}>
                    <p style={{ fontSize: '1.05rem', fontWeight: 700, color: '#C4A15B', margin: 0 }}>
                      ${(trip.budget || 0).toLocaleString()}
                    </p>
                    <p style={{ fontSize: '0.68rem', color: t.textSubtle, margin: '1px 0 0' }}>
                      estimated
                    </p>
                  </div>

                  <ChevronRight size={16} color={t.textSubtle} />
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

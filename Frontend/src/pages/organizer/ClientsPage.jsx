import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { OrgSidebar } from './OrganizerLayout';
import { useCuratorTheme } from '../../context/CuratorThemeContext';
import { clientsApi, tripsApi } from '../../services/organizerService';
import { Spinner, ErrorBanner } from '../../components/NavElements';
import { Users, Plus, Search, ChevronRight, Mail, Phone, Calendar, DollarSign, Sun, Moon } from 'lucide-react';

export default function ClientsPage() {
  const navigate = useNavigate();
  const { isDark, toggleTheme, tokens: t } = useCuratorTheme();

  const [clients, setClients] = useState([]);
  const [trips, setTrips] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  useEffect(() => {
    async function loadData() {
      try {
        const [clientsData, tripsData] = await Promise.all([
          clientsApi.list(),
          tripsApi.list().catch(() => [])
        ]);
        setClients(clientsData || []);
        setTrips(tripsData || []);
      } catch (err) {
        setError(err.message || 'Failed to load clients.');
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, []);

  const filteredClients = clients.filter(c => 
    !search.trim() ||
    c.name?.toLowerCase().includes(search.toLowerCase()) ||
    c.email?.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div style={{
      display: 'flex', width: '100vw', height: '100vh', overflow: 'hidden',
      fontFamily: "'Switzer', 'Inter', system-ui, sans-serif",
      backgroundColor: t.bg,
      color: t.text,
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

        {/* Header */}
        <div style={{
          display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between',
          marginBottom: 28, position: 'relative', zIndex: 1,
        }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <span style={{
                fontSize: '0.68rem', fontWeight: 600, color: isDark ? '#C4A15B' : '#937025',
                letterSpacing: '0.12em', textTransform: 'uppercase',
              }}>
                Traveler Client Portfolio
              </span>
            </div>
            <h1 style={{
              fontSize: '2.1rem', fontWeight: 700, color: t.text,
              letterSpacing: '-0.035em', margin: 0,
            }}>
              Traveler Clients
            </h1>
            <p style={{ fontSize: '0.84rem', color: t.textMuted, margin: '4px 0 0' }}>
              Enrolled high-net-worth travelers, contact details, and bespoke journey histories.
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              onClick={() => navigate('/organizer/clients/new')}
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
              <span>+ Enroll Traveler Client</span>
            </button>
          </div>
        </div>

        {error && <ErrorBanner error={error} />}

        {/* Search Bar */}
        <div style={{ marginBottom: 24, position: 'relative', zIndex: 1, maxWidth: 360 }}>
          <div style={{
            display: 'flex', alignItems: 'center', gap: 10,
            backgroundColor: isDark ? 'rgba(255, 255, 255, 0.03)' : '#FFFFFF',
            border: `1px solid ${t.border}`,
            borderRadius: 12, padding: '9px 14px',
            boxShadow: isDark ? 'none' : '0 2px 8px rgba(13,20,27,0.03)',
          }}>
            <Search size={15} color={t.textSubtle} />
            <input
              type="text"
              placeholder="Search by name, email..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              style={{
                background: 'transparent', border: 'none', outline: 'none',
                color: t.text, fontSize: '0.8rem', width: '100%',
                fontFamily: 'inherit',
              }}
            />
          </div>
        </div>

        {/* Clients Grid */}
        {loading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: 60 }}>
            <Spinner size={34} color="#C4A15B" />
          </div>
        ) : filteredClients.length === 0 ? (
          <div style={{
            backgroundColor: t.cardBg,
            border: `1px dashed ${t.border}`,
            borderRadius: 20, padding: '50px 20px', textAlign: 'center',
            boxShadow: t.cardShadow,
          }}>
            <Users size={32} color="#C4A15B" style={{ opacity: 0.7, margin: '0 auto 12px' }} />
            <p style={{ fontSize: '0.98rem', fontWeight: 600, color: t.text, margin: '0 0 4px' }}>
              No Clients Found
            </p>
            <p style={{ fontSize: '0.78rem', color: t.textMuted, margin: 0 }}>
              Click "+ Enroll Traveler Client" or wait for travelers to request concierge polish.
            </p>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 16 }}>
            {filteredClients.map(client => {
              const clientTrips = trips.filter(t => t.client_id === client.id);
              const totalSpend = clientTrips.reduce((sum, t) => sum + (t.budget || 0), 0);
              const avatarUrl = `https://ui-avatars.com/api/?name=${encodeURIComponent(client.name)}&background=0D141B&color=F2EBE4`;

              return (
                <div
                  key={client.id}
                  onClick={() => navigate(`/organizer/clients/${client.id}`)}
                  style={{
                    backgroundColor: t.cardBg,
                    border: `1px solid ${t.cardBorder}`,
                    borderRadius: 18, padding: '22px',
                    cursor: 'pointer',
                    boxShadow: t.cardShadow,
                    transition: 'all 0.18s cubic-bezier(0.16, 1, 0.3, 1)',
                  }}
                  onMouseEnter={e => {
                    e.currentTarget.style.borderColor = 'rgba(196, 161, 91, 0.45)';
                    e.currentTarget.style.backgroundColor = t.cardHoverBg;
                    e.currentTarget.style.transform = 'translateY(-2px)';
                  }}
                  onMouseLeave={e => {
                    e.currentTarget.style.borderColor = t.cardBorder;
                    e.currentTarget.style.backgroundColor = t.cardBg;
                    e.currentTarget.style.transform = 'translateY(0)';
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 16 }}>
                    <img
                      src={avatarUrl}
                      alt={client.name}
                      style={{
                        width: 46, height: 46, borderRadius: '50%', objectFit: 'cover',
                        border: '1.5px solid rgba(196, 161, 91, 0.4)',
                      }}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{
                        fontSize: '0.98rem', fontWeight: 600, color: t.text,
                        margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                      }}>
                        {client.name}
                      </p>
                      <p style={{
                        fontSize: '0.74rem', color: t.textMuted,
                        margin: '2px 0 0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                      }}>
                        {client.email}
                      </p>
                    </div>
                    <span style={{
                      fontSize: '0.62rem', fontWeight: 700,
                      color: isDark ? '#34d399' : '#059669',
                      backgroundColor: isDark ? 'rgba(52, 211, 153, 0.12)' : 'rgba(16, 185, 129, 0.12)',
                      border: isDark ? '1px solid rgba(52, 211, 153, 0.3)' : '1px solid rgba(16, 185, 129, 0.25)',
                      borderRadius: 9999, padding: '2px 8px',
                      letterSpacing: '0.04em', textTransform: 'uppercase',
                    }}>
                      Active
                    </span>
                  </div>

                  <div style={{
                    display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10,
                    paddingTop: 14, borderTop: `1px solid ${t.divider}`,
                  }}>
                    <div>
                      <p style={{ fontSize: '0.66rem', color: t.textSubtle, textTransform: 'uppercase', margin: '0 0 3px', fontWeight: 600 }}>
                        Journeys
                      </p>
                      <p style={{ fontSize: '0.92rem', fontWeight: 600, color: t.text, margin: 0 }}>
                        {clientTrips.length}
                      </p>
                    </div>
                    <div>
                      <p style={{ fontSize: '0.66rem', color: t.textSubtle, textTransform: 'uppercase', margin: '0 0 3px', fontWeight: 600 }}>
                        Total Spend
                      </p>
                      <p style={{ fontSize: '0.92rem', fontWeight: 700, color: '#C4A15B', margin: 0 }}>
                        ${totalSpend.toLocaleString()}
                      </p>
                    </div>
                    <div>
                      <p style={{ fontSize: '0.66rem', color: t.textSubtle, textTransform: 'uppercase', margin: '0 0 3px', fontWeight: 600 }}>
                        Status
                      </p>
                      <p style={{ fontSize: '0.92rem', fontWeight: 600, color: isDark ? '#38bdf8' : '#0284c7', margin: 0 }}>
                        VIP Tier
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

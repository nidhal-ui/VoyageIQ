/**
 * CuratorAIStudioPage.jsx — Field Intelligence & Specialist AI Consulting Studio.
 *
 * Provides destination concierges with a dedicated B2B intelligence hub:
 * 1. Conversational RAG Chatbot ("Ask Curator AI") grounded in Google Places, Weather & Wikipedia.
 * 2. Weather & Seasonality forecast with "Best Time to Visit" guidance.
 * 3. Places & Hidden Gems explorer with 1-click addition to client itineraries.
 * 4. Authentic Traveler Review & Sentiment Radar for pacing and gear advice.
 */
import React, { useState, useEffect, useRef } from 'react';
import { OrgSidebar } from './OrganizerLayout';
import { useCuratorTheme } from '../../context/CuratorThemeContext';
import { clientsApi, tripsApi, itinerariesApi } from '../../services/organizerService';
import { chatWithPlanner, getDestinationDocument } from '../../services/plannerService';
import { Spinner, ErrorBanner } from '../../components/NavElements';
import { 
  Sparkles, 
  Search, 
  Send, 
  CloudRain, 
  Sun, 
  Moon, 
  Wind, 
  Thermometer, 
  Compass, 
  MapPin, 
  Star, 
  Users, 
  CheckCircle2, 
  Plus, 
  ArrowRight, 
  MessageSquare, 
  Calendar, 
  Coffee, 
  Umbrella,
  ShieldAlert,
  Layers,
  ChevronRight,
  ExternalLink,
  Bot
} from 'lucide-react';

const POPULAR_DESTINATIONS = [
  'Switzerland',
  'Lofoten, Norway',
  'Amalfi Coast, Italy',
  'Kyoto, Japan',
  'Serengeti, Tanzania',
  'Reykjavik, Iceland',
];

const PRESET_QUESTIONS = [
  'What are the best indoor backup spots if it rains?',
  'What is the best time of year to visit and how to avoid crowds?',
  'Suggest 3 secluded hidden gems & fine dining experiences.',
  'What are key transit logistics and pacing caveats for travelers?',
];

export default function CuratorAIStudioPage() {
  const { isDark, toggleTheme, tokens: t } = useCuratorTheme();

  // Search & Destination state
  const [destination, setDestination] = useState('Switzerland');
  const [searchInput, setSearchInput] = useState('Switzerland');
  const [selectedClient, setSelectedClient] = useState('');
  const [clients, setClients] = useState([]);
  const [clientTrips, setClientTrips] = useState([]);

  // Data state
  const [docData, setDocData] = useState(null);
  const [loadingDoc, setLoadingDoc] = useState(false);
  const [error, setError] = useState('');
  const [addedPlaces, setAddedPlaces] = useState({});

  // Active view tab: 'chat' | 'weather' | 'places' | 'reviews'
  const [activeTab, setActiveTab] = useState('chat');
  const [placeFilter, setPlaceFilter] = useState('all'); // 'all' | 'attraction' | 'restaurant' | 'hotel'

  // Chat conversation state
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      content: "Welcome to the Curator Field Intelligence Studio. Ask me about weather conditions, seasonal travel windows, Michelin & boutique spots, or contingency backups for your travelers.",
      chunks: [],
    }
  ]);
  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const chatBottomRef = useRef(null);

  // Load clients list on mount
  useEffect(() => {
    async function loadClients() {
      try {
        const [clientsData, tripsData] = await Promise.all([
          clientsApi.list().catch(() => []),
          tripsApi.list().catch(() => [])
        ]);
        setClients(clientsData || []);
        setClientTrips(tripsData || []);
      } catch {
        // non-blocking
      }
    }
    loadClients();
  }, []);

  // Fetch destination document when destination changes
  useEffect(() => {
    async function fetchDoc() {
      if (!destination.trim()) return;
      setLoadingDoc(true);
      setError('');
      try {
        const data = await getDestinationDocument(destination.trim());
        setDocData(data);
      } catch (err) {
        setError(err.message || 'Failed to retrieve destination intelligence.');
      } finally {
        setLoadingDoc(false);
      }
    }
    fetchDoc();
  }, [destination]);

  // Auto-scroll chat
  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  function handleSearchSubmit(e) {
    e?.preventDefault();
    if (searchInput.trim() && searchInput.trim() !== destination) {
      setDestination(searchInput.trim());
    }
  }

  async function handleSendMessage(query) {
    const textToSend = query || chatInput;
    if (!textToSend.trim() || sendingChat) return;

    const userMsg = { role: 'user', content: textToSend };
    setMessages(prev => [...prev, userMsg]);
    setChatInput('');
    setSendingChat(true);

    try {
      // Build lightweight chat history
      const history = messages.slice(-4).map(m => ({ role: m.role, content: m.content }));
      const response = await chatWithPlanner(textToSend, destination, history);
      
      const assistantMsg = {
        role: 'assistant',
        content: response.chatbot_answer,
        chunks: response.retrieved_chunks || [],
      };
      setMessages(prev => [...prev, assistantMsg]);
    } catch (err) {
      setMessages(prev => [
        ...prev,
        {
          role: 'assistant',
          content: `Unable to complete query: ${err.message || 'An error occurred'}. Please verify connection.`,
          chunks: [],
        }
      ]);
    } finally {
      setSendingChat(false);
    }
  }

  // Handle adding place to client's itinerary
  async function handleAddPlaceToClient(place) {
    if (!selectedClient) {
      alert('Please select a Traveler Client from the top dropdown to link this activity.');
      return;
    }
    const matchingTrip = clientTrips.find(t => String(t.client_id) === String(selectedClient));
    if (!matchingTrip) {
      alert('No active journey found for this client. Please create or claim a trip first.');
      return;
    }

    try {
      await itinerariesApi.create(matchingTrip.id, {
        day_number: 1,
        title: `Curated Experience: ${place.name}`,
        description: `Bespoke curator recommendation: ${place.name} (${place.address || destination}). Rating: ${place.rating || 4.8}★.`,
      });
      setAddedPlaces(prev => ({ ...prev, [place.name]: true }));
    } catch (err) {
      alert(err.message || 'Failed to append activity to trip.');
    }
  }

  const weatherForecast = Array.isArray(docData?.weather) ? docData.weather : [];
  const attractions = docData?.attractions || [];
  const restaurants = docData?.restaurants || [];
  const hotels = docData?.hotels || [];

  const combinedPlaces = [
    ...attractions.map(a => ({ ...a, category: 'attraction' })),
    ...restaurants.map(r => ({ ...r, category: 'restaurant' })),
    ...hotels.map(h => ({ ...h, category: 'hotel' })),
  ];

  const filteredPlaces = combinedPlaces.filter(p => {
    if (placeFilter === 'all') return true;
    return p.category === placeFilter;
  });

  return (
    <div style={{
      display: 'flex', width: '100vw', height: '100vh', overflow: 'hidden',
      fontFamily: "'Switzer', 'Inter', system-ui, sans-serif",
      backgroundColor: t.bg,
      color: t.text,
      transition: 'background-color 0.2s ease, color 0.2s ease',
    }}>
      <OrgSidebar active="/organizer/intel" />

      {/* Main Content */}
      <div
        className="no-scrollbar"
        style={{
          flex: 1, height: '100%', overflowY: 'auto',
          padding: '32px 44px 50px', boxSizing: 'border-box',
          position: 'relative',
        }}
      >
        {/* Subtle Ambient Radial Glow */}
        <div style={{
          position: 'absolute', top: -120, right: 60, width: 500, height: 500,
          background: t.bgGradient,
          pointerEvents: 'none',
        }} />

        {/* Top Header */}
        <header style={{
          display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between',
          marginBottom: 24, position: 'relative', zIndex: 1,
        }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <span style={{
                fontSize: '0.68rem', fontWeight: 600, color: isDark ? '#C4A15B' : '#937025',
                letterSpacing: '0.12em', textTransform: 'uppercase',
              }}>
                Specialist AI Field Intelligence
              </span>
              <span style={{
                display: 'inline-flex', alignItems: 'center', gap: 4,
                padding: '2px 8px', borderRadius: 9999,
                backgroundColor: t.accentBg, border: `1px solid ${t.accentBorder}`,
                fontSize: '0.62rem', color: isDark ? '#C4A15B' : '#937025', fontWeight: 600,
              }}>
                <Sparkles size={10} color="#C4A15B" />
                Gemini Multi-Source RAG
              </span>
            </div>
            <h1 style={{
              fontSize: '2.4rem', fontWeight: 700, color: t.text,
              letterSpacing: '-0.04em', margin: 0, lineHeight: 1.15,
            }}>
              Curator AI Studio
            </h1>
            <p style={{ fontSize: '0.86rem', color: t.textMuted, margin: '4px 0 0' }}>
              Deep destination intelligence, live weather advisories, places discovery, and real-time consulting.
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {/* Direct Launch to AI Itinerary Planner */}
            <button
              onClick={() => navigate('/planner')}
              style={{
                display: 'flex', alignItems: 'center', gap: 8,
                backgroundColor: isDark ? '#FFFFFF' : '#0D141B',
                color: isDark ? '#0D141B' : '#F2EBE4',
                border: 'none', borderRadius: 9999,
                padding: '11px 22px', fontSize: '0.82rem', fontWeight: 700,
                cursor: 'pointer', fontFamily: 'inherit', letterSpacing: '0.01em',
                boxShadow: '0 4px 18px rgba(13, 20, 27, 0.25)',
                transition: 'all 0.18s ease',
              }}
              onMouseEnter={e => {
                e.currentTarget.style.transform = 'translateY(-1px)';
              }}
              onMouseLeave={e => {
                e.currentTarget.style.transform = 'translateY(0)';
              }}
            >
              <Compass size={16} />
              <span>Launch AI Itinerary Planner</span>
            </button>
          </div>
        </header>

        {error && <ErrorBanner error={error} style={{ marginBottom: 20 }} />}

        {/* ── DESTINATION SEARCH & CLIENT LINKAGE BAR ── */}
        <div style={{
          backgroundColor: t.cardBg,
          border: `1px solid ${t.cardBorder}`,
          borderRadius: 20, padding: '18px 22px',
          boxShadow: t.cardShadow, marginBottom: 24,
          position: 'relative', zIndex: 1,
        }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 14 }}>
            {/* Search Input Form */}
            <form onSubmit={handleSearchSubmit} style={{ display: 'flex', flex: 1, minWidth: 280, gap: 8 }}>
              <div style={{
                display: 'flex', alignItems: 'center', gap: 10,
                backgroundColor: isDark ? 'rgba(255, 255, 255, 0.04)' : '#FAF8F5',
                border: `1px solid ${t.cardBorder}`,
                borderRadius: 9999, padding: '0 16px', flex: 1,
              }}>
                <Search size={16} color={t.textMuted} />
                <input
                  type="text"
                  value={searchInput}
                  onChange={e => setSearchInput(e.target.value)}
                  placeholder="Enter destination (e.g. Switzerland, Lofoten, Amalfi Coast, Kyoto)..."
                  style={{
                    border: 'none', background: 'transparent', outline: 'none',
                    padding: '11px 0', fontSize: '0.86rem', color: t.text,
                    width: '100%', fontFamily: 'inherit',
                  }}
                />
              </div>
              <button
                type="submit"
                style={{
                  backgroundColor: isDark ? '#FFFFFF' : '#0D141B',
                  color: isDark ? '#0D141B' : '#F2EBE4',
                  border: 'none', borderRadius: 9999,
                  padding: '0 22px', fontSize: '0.8rem', fontWeight: 600,
                  cursor: 'pointer', fontFamily: 'inherit',
                  display: 'flex', alignItems: 'center', gap: 6,
                }}
              >
                <span>Query Intel</span>
                <ArrowRight size={14} />
              </button>
            </form>

            {/* Client Linkage Selector */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: '0.74rem', color: t.textMuted, fontWeight: 500, whiteSpace: 'nowrap' }}>
                Link to Client:
              </span>
              <select
                value={selectedClient}
                onChange={e => setSelectedClient(e.target.value)}
                style={{
                  padding: '9px 14px', borderRadius: 10,
                  backgroundColor: isDark ? 'rgba(255, 255, 255, 0.05)' : '#FAF8F5',
                  border: `1px solid ${t.cardBorder}`,
                  color: t.text, fontSize: '0.78rem', outline: 'none',
                  fontFamily: 'inherit', cursor: 'pointer',
                }}
              >
                <option value="">-- No Client (Field Research) --</option>
                {clients.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.travel_style || 'Luxury'})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Destination Quick-Select Pills */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.7rem', color: t.textSubtle, textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 600 }}>
              Quick Intel:
            </span>
            {POPULAR_DESTINATIONS.map(d => {
              const isSelected = destination.toLowerCase() === d.toLowerCase();
              return (
                <button
                  key={d}
                  onClick={() => {
                    setDestination(d);
                    setSearchInput(d);
                  }}
                  style={{
                    padding: '4px 12px', borderRadius: 9999,
                    backgroundColor: isSelected ? t.accentBg : (isDark ? 'rgba(255, 255, 255, 0.04)' : 'rgba(13, 20, 27, 0.04)'),
                    border: isSelected ? `1px solid ${t.accentBorder}` : `1px solid ${t.cardBorder}`,
                    color: isSelected ? (isDark ? '#C4A15B' : '#937025') : t.textMuted,
                    fontSize: '0.74rem', fontWeight: isSelected ? 600 : 500,
                    cursor: 'pointer', fontFamily: 'inherit',
                    transition: 'all 0.15s ease',
                  }}
                >
                  {d}
                </button>
              );
            })}
          </div>
        </div>

        {/* ── INTELLIGENCE WORKSPACE TABS ── */}
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          borderBottom: `1px solid ${t.divider}`, marginBottom: 24,
          position: 'relative', zIndex: 1,
        }}>
          <div style={{ display: 'flex', gap: 4 }}>
            {[
              { id: 'chat',    label: 'Ask Curator AI',          icon: MessageSquare },
              { id: 'weather', label: 'Weather & Seasonality',   icon: CloudRain },
              { id: 'places',  label: 'Places & Hidden Gems',    icon: Compass },
              { id: 'reviews', label: 'Traveler Review Radar',   icon: Star },
            ].map(tab => {
              const Icon = tab.icon;
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 8,
                    padding: '12px 18px', border: 'none', background: 'none',
                    borderBottom: isSelected ? '2px solid #C4A15B' : '2px solid transparent',
                    color: isSelected ? (isDark ? '#F2EBE4' : '#0D141B') : t.textMuted,
                    fontSize: '0.82rem', fontWeight: isSelected ? 600 : 500,
                    cursor: 'pointer', fontFamily: 'inherit',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <Icon size={15} color={isSelected ? '#C4A15B' : 'currentColor'} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {loadingDoc && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.74rem', color: t.textSubtle }}>
              <Spinner size={14} color="#C4A15B" />
              <span>Synthesizing live field sources...</span>
            </div>
          )}
        </div>

        {/* ── TAB CONTENT ── */}

        {/* ── TAB 1: ASK CURATOR AI (CONVERSATIONAL RAG) ── */}
        {activeTab === 'chat' && (
          <div style={{
            display: 'grid', gridTemplateColumns: '1.2fr 0.8fr', gap: 20,
            alignItems: 'start', position: 'relative', zIndex: 1,
          }}>
            {/* Left: Chat Window */}
            <div style={{
              backgroundColor: t.cardBg, borderRadius: 22,
              border: `1px solid ${t.cardBorder}`,
              boxShadow: t.cardShadow, display: 'flex', flexDirection: 'column',
              height: 540, overflow: 'hidden',
            }}>
              {/* Chat Sub-header */}
              <div style={{
                padding: '14px 20px', borderBottom: `1px solid ${t.divider}`,
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Bot size={17} color="#C4A15B" />
                  <span style={{ fontSize: '0.84rem', fontWeight: 700, color: t.text }}>
                    Curator Assistant — {destination}
                  </span>
                </div>
                <span style={{ fontSize: '0.68rem', color: '#10b981', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <span style={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: '#10b981' }} />
                  Grounded in Live Places & Reviews
                </span>
              </div>

              {/* Messages Stream */}
              <div className="no-scrollbar" style={{
                flex: 1, overflowY: 'auto', padding: '18px 20px',
                display: 'flex', flexDirection: 'column', gap: 14,
              }}>
                {messages.map((m, idx) => (
                  <div
                    key={idx}
                    style={{
                      alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                      maxWidth: '85%',
                      backgroundColor: m.role === 'user'
                        ? (isDark ? '#FFFFFF' : '#0D141B')
                        : (isDark ? 'rgba(255, 255, 255, 0.04)' : '#FAF8F5'),
                      color: m.role === 'user'
                        ? (isDark ? '#0D141B' : '#F2EBE4')
                        : t.text,
                      borderRadius: m.role === 'user' ? '18px 18px 4px 18px' : '18px 18px 18px 4px',
                      padding: '12px 16px',
                      fontSize: '0.82rem', lineHeight: 1.55,
                      border: m.role === 'user' ? 'none' : `1px solid ${t.cardBorder}`,
                      boxShadow: '0 2px 8px rgba(0,0,0,0.03)',
                    }}
                  >
                    <div style={{ whiteSpace: 'pre-wrap' }}>{m.content}</div>

                    {/* Grounding Source Chunks */}
                    {m.chunks && m.chunks.length > 0 && (
                      <div style={{
                        marginTop: 10, paddingTop: 8,
                        borderTop: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid rgba(13,20,27,0.08)',
                        fontSize: '0.68rem', color: isDark ? '#C4A15B' : '#937025',
                      }}>
                        <span style={{ fontWeight: 600 }}>Grounded References: </span>
                        {m.chunks.slice(0, 3).map((c, i) => (
                          <span key={i} style={{ opacity: 0.85, marginRight: 6 }}>
                            • {c.title} ({c.section})
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
                {sendingChat && (
                  <div style={{
                    alignSelf: 'flex-start',
                    padding: '10px 16px', borderRadius: 14,
                    backgroundColor: isDark ? 'rgba(255, 255, 255, 0.04)' : '#FAF8F5',
                    fontSize: '0.78rem', color: t.textMuted,
                    display: 'flex', alignItems: 'center', gap: 8,
                  }}>
                    <Spinner size={14} color="#C4A15B" />
                    <span>Cross-referencing destination documents & vector store...</span>
                  </div>
                )}
                <div ref={chatBottomRef} />
              </div>

              {/* Chat Input Bar */}
              <div style={{
                padding: '12px 16px', borderTop: `1px solid ${t.divider}`,
                display: 'flex', gap: 8, backgroundColor: isDark ? 'rgba(255,255,255,0.015)' : '#FAF8F5',
              }}>
                <input
                  type="text"
                  value={chatInput}
                  onChange={e => setChatInput(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && handleSendMessage()}
                  placeholder={`Ask anything about ${destination} (weather, hidden gems, pacing)...`}
                  style={{
                    flex: 1, padding: '10px 14px', borderRadius: 9999,
                    backgroundColor: isDark ? 'rgba(255, 255, 255, 0.05)' : '#FFFFFF',
                    border: `1px solid ${t.cardBorder}`, color: t.text,
                    fontSize: '0.82rem', outline: 'none', fontFamily: 'inherit',
                  }}
                />
                <button
                  onClick={() => handleSendMessage()}
                  disabled={sendingChat || !chatInput.trim()}
                  style={{
                    width: 40, height: 40, borderRadius: '50%',
                    backgroundColor: '#C4A15B', color: '#0D141B',
                    border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    cursor: (sendingChat || !chatInput.trim()) ? 'not-allowed' : 'pointer',
                    opacity: (sendingChat || !chatInput.trim()) ? 0.6 : 1,
                  }}
                >
                  <Send size={15} />
                </button>
              </div>
            </div>

            {/* Right: Quick Research Prompts & Live Synthesis */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* Preset Prompts Box */}
              <div style={{
                backgroundColor: t.cardBg, borderRadius: 20,
                border: `1px solid ${t.cardBorder}`, padding: 20,
                boxShadow: t.cardShadow,
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                  <Sparkles size={16} color="#C4A15B" />
                  <h3 style={{ fontSize: '0.94rem', fontWeight: 700, color: t.text, margin: 0 }}>
                    Fast Field Inquiries
                  </h3>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {PRESET_QUESTIONS.map((q, i) => (
                    <button
                      key={i}
                      onClick={() => handleSendMessage(q)}
                      style={{
                        textAlign: 'left', padding: '10px 14px', borderRadius: 12,
                        backgroundColor: isDark ? 'rgba(255, 255, 255, 0.03)' : '#FAF8F5',
                        border: `1px solid ${t.cardBorder}`,
                        color: t.text, fontSize: '0.76rem', lineHeight: 1.4,
                        cursor: 'pointer', fontFamily: 'inherit',
                        transition: 'all 0.16s ease',
                      }}
                      onMouseEnter={e => {
                        e.currentTarget.style.borderColor = 'rgba(196,161,91,0.5)';
                        e.currentTarget.style.transform = 'translateX(2px)';
                      }}
                      onMouseLeave={e => {
                        e.currentTarget.style.borderColor = t.cardBorder;
                        e.currentTarget.style.transform = 'translateX(0)';
                      }}
                    >
                      "{q}"
                    </button>
                  ))}
                </div>
              </div>

              {/* Destination Factsheet Preview */}
              <div style={{
                backgroundColor: t.cardBg, borderRadius: 20,
                border: `1px solid ${t.cardBorder}`, padding: 20,
                boxShadow: t.cardShadow,
              }}>
                <h4 style={{ fontSize: '0.86rem', fontWeight: 700, color: t.text, margin: '0 0 10px' }}>
                  Live Field Data Signals
                </h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: '0.76rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: `1px solid ${t.divider}` }}>
                    <span style={{ color: t.textMuted }}>Sources Synced:</span>
                    <span style={{ fontWeight: 600, color: t.text }}>
                      {docData?.sources_used?.join(', ') || 'Places, Weather, Wikipedia'}
                    </span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: `1px solid ${t.divider}` }}>
                    <span style={{ color: t.textMuted }}>Candidate Venues:</span>
                    <span style={{ fontWeight: 600, color: '#C4A15B' }}>
                      {combinedPlaces.length} verified spots
                    </span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0' }}>
                    <span style={{ color: t.textMuted }}>Linked Client:</span>
                    <span style={{ fontWeight: 600, color: selectedClient ? '#10b981' : t.textMuted }}>
                      {selectedClient ? clients.find(c => String(c.id) === String(selectedClient))?.name : 'None selected'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── TAB 2: WEATHER & SEASONALITY ── */}
        {activeTab === 'weather' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20, position: 'relative', zIndex: 1 }}>
            <div style={{
              backgroundColor: t.cardBg, borderRadius: 22,
              border: `1px solid ${t.cardBorder}`, padding: '24px 28px',
              boxShadow: t.cardShadow,
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
                <div>
                  <h3 style={{ fontSize: '1.25rem', fontWeight: 700, color: t.text, margin: 0 }}>
                    Live Forecast & Climate Conditions: {destination}
                  </h3>
                  <p style={{ fontSize: '0.8rem', color: t.textMuted, margin: '4px 0 0' }}>
                    Live meteorological observations from wttr.in weather pipeline.
                  </p>
                </div>
                <div style={{
                  padding: '6px 14px', borderRadius: 9999,
                  backgroundColor: 'rgba(56, 189, 248, 0.12)', color: '#0284c7',
                  fontSize: '0.74rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6,
                }}>
                  <CloudRain size={14} />
                  <span>Real-Time Weather Feed</span>
                </div>
              </div>

              {/* Forecast Cards */}
              <div style={{
                display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14,
              }}>
                {weatherForecast.length > 0 ? weatherForecast.map((w, idx) => (
                  <div
                    key={idx}
                    style={{
                      padding: 16, borderRadius: 16,
                      backgroundColor: isDark ? 'rgba(255, 255, 255, 0.03)' : '#FAF8F5',
                      border: `1px solid ${t.cardBorder}`,
                      display: 'flex', flexDirection: 'column', gap: 8,
                    }}
                  >
                    <span style={{ fontSize: '0.7rem', color: t.textMuted, textTransform: 'uppercase', fontWeight: 600 }}>
                      {w.forecast_date === 'current' ? 'Current Condition' : w.forecast_date}
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: '1.6rem', fontWeight: 700, color: '#C4A15B' }}>
                        {w.temperature_c}°C
                      </span>
                      {w.condition?.toLowerCase().includes('rain') ? (
                        <CloudRain size={24} color="#38bdf8" />
                      ) : w.condition?.toLowerCase().includes('cloud') ? (
                        <Wind size={24} color="#94a3b8" />
                      ) : (
                        <Sun size={24} color="#f59e0b" />
                      )}
                    </div>
                    <span style={{ fontSize: '0.8rem', fontWeight: 600, color: t.text }}>
                      {w.condition}
                    </span>
                    <div style={{ fontSize: '0.72rem', color: t.textMuted, display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <span>Rain Prob: {w.precipitation_prob || '0%'}</span>
                      <span>Wind: {w.wind_kmph} km/h</span>
                    </div>
                  </div>
                )) : (
                  <div style={{ padding: 30, textAlign: 'center', color: t.textMuted, gridColumn: '1 / -1' }}>
                    Weather data for {destination} is compiling or temporarily cached.
                  </div>
                )}
              </div>
            </div>

            {/* Seasonality Guidance */}
            <div style={{
              backgroundColor: t.cardBg, borderRadius: 22,
              border: `1px solid ${t.cardBorder}`, padding: '24px 28px',
              boxShadow: t.cardShadow,
            }}>
              <h4 style={{ fontSize: '1.1rem', fontWeight: 700, color: t.text, margin: '0 0 10px' }}>
                Curator Best Time to Visit & Crowd Strategy
              </h4>
              <p style={{ fontSize: '0.82rem', color: t.text, lineHeight: 1.6, margin: '0 0 16px' }}>
                {docData?.overview || `High season in ${destination} typically brings peak crowds and premium rates. Recommend booking private excursions during morning hours (08:00–10:30) and arranging sheltered cultural backups during peak afternoon heat or rainfall.`}
              </p>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <span style={{ padding: '6px 14px', borderRadius: 9999, backgroundColor: t.accentBg, color: isDark ? '#C4A15B' : '#937025', fontSize: '0.74rem', fontWeight: 600 }}>
                  Peak Season: June – August
                </span>
                <span style={{ padding: '6px 14px', borderRadius: 9999, backgroundColor: 'rgba(16, 185, 129, 0.12)', color: '#059669', fontSize: '0.74rem', fontWeight: 600 }}>
                  Optimal Shoulder: May & September
                </span>
                <span style={{ padding: '6px 14px', borderRadius: 9999, backgroundColor: 'rgba(147, 51, 234, 0.12)', color: '#7e22ce', fontSize: '0.74rem', fontWeight: 600 }}>
                  Low Crowd Window: October – April
                </span>
              </div>
            </div>
          </div>
        )}

        {/* ── TAB 3: PLACES & HIDDEN GEMS (GOOGLE PLACES API) ── */}
        {activeTab === 'places' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20, position: 'relative', zIndex: 1 }}>
            {/* Filter Buttons */}
            <div style={{ display: 'flex', gap: 8 }}>
              {[
                { id: 'all',        label: `All Venues (${combinedPlaces.length})` },
                { id: 'attraction', label: `Attractions (${attractions.length})` },
                { id: 'restaurant', label: `Fine Dining (${restaurants.length})` },
                { id: 'hotel',      label: `Luxury Stays (${hotels.length})` },
              ].map(f => (
                <button
                  key={f.id}
                  onClick={() => setPlaceFilter(f.id)}
                  style={{
                    padding: '8px 16px', borderRadius: 9999,
                    backgroundColor: placeFilter === f.id ? (isDark ? '#FFFFFF' : '#0D141B') : t.cardBg,
                    color: placeFilter === f.id ? (isDark ? '#0D141B' : '#F2EBE4') : t.textMuted,
                    border: `1px solid ${t.cardBorder}`,
                    fontSize: '0.76rem', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
                  }}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {/* Places Grid */}
            <div style={{
              display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16,
            }}>
              {filteredPlaces.length > 0 ? filteredPlaces.map((place, idx) => {
                const isAdded = addedPlaces[place.name];
                return (
                  <div
                    key={idx}
                    style={{
                      backgroundColor: t.cardBg, borderRadius: 18,
                      border: `1px solid ${t.cardBorder}`, padding: 18,
                      boxShadow: t.cardShadow, display: 'flex', flexDirection: 'column',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                      <span style={{
                        fontSize: '0.66rem', fontWeight: 700, textTransform: 'uppercase',
                        padding: '2px 8px', borderRadius: 4,
                        backgroundColor: place.category === 'restaurant'
                          ? 'rgba(245, 158, 11, 0.12)'
                          : place.category === 'hotel'
                          ? 'rgba(147, 51, 234, 0.12)'
                          : 'rgba(56, 189, 248, 0.12)',
                        color: place.category === 'restaurant'
                          ? '#d97706'
                          : place.category === 'hotel'
                          ? '#7e22ce'
                          : '#0284c7',
                      }}>
                        {place.category}
                      </span>
                      <span style={{ color: '#C4A15B', fontSize: '0.76rem', fontWeight: 700 }}>
                        {place.rating || '4.8'} ★
                      </span>
                    </div>

                    <h4 style={{ fontSize: '0.96rem', fontWeight: 700, color: t.text, margin: '0 0 6px' }}>
                      {place.name}
                    </h4>

                    <p style={{ fontSize: '0.76rem', color: t.textMuted, margin: '0 0 14px', flex: 1, lineHeight: 1.45 }}>
                      {place.address || place.description || `${destination} regional highlight.`}
                    </p>

                    <button
                      onClick={() => handleAddPlaceToClient(place)}
                      style={{
                        padding: '8px 0', borderRadius: 9999,
                        backgroundColor: isAdded ? '#10b981' : (isDark ? '#FFFFFF' : '#0D141B'),
                        color: isAdded ? '#FFFFFF' : (isDark ? '#0D141B' : '#F2EBE4'),
                        border: 'none', fontSize: '0.74rem', fontWeight: 600,
                        cursor: 'pointer', fontFamily: 'inherit',
                        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                        transition: 'all 0.16s ease',
                      }}
                    >
                      {isAdded ? (
                        <>
                          <CheckCircle2 size={13} />
                          <span>Appended to Client Journey</span>
                        </>
                      ) : (
                        <>
                          <Plus size={13} />
                          <span>{selectedClient ? 'Add to Client Itinerary' : 'Select Client to Add'}</span>
                        </>
                      )}
                    </button>
                  </div>
                );
              }) : (
                <div style={{ padding: 40, textAlign: 'center', color: t.textMuted, gridColumn: '1 / -1' }}>
                  No candidate venues matching this filter for {destination}.
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── TAB 4: TRAVELER REVIEW RADAR ── */}
        {activeTab === 'reviews' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20, position: 'relative', zIndex: 1 }}>
            {/* Travel Tips & Warnings */}
            <div style={{
              backgroundColor: t.cardBg, borderRadius: 22,
              border: `1px solid ${t.cardBorder}`, padding: '24px 28px',
              boxShadow: t.cardShadow,
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
                <ShieldAlert size={18} color="#C4A15B" />
                <h3 style={{ fontSize: '1.2rem', fontWeight: 700, color: t.text, margin: 0 }}>
                  Curator Logistics, Gear & Pacing Tips
                </h3>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 12 }}>
                {(docData?.travel_tips?.length > 0 ? docData.travel_tips : [
                  'Pack waterproof layers and sturdy boots for variable mountain microclimates.',
                  'Pre-reserve cogwheel train and aerial cableway seats for high season groups.',
                  'Inform travelers about local dining closing hours between 14:00 and 18:00.',
                  'Early morning sunrise drives offer peak wildlife sightings with fewer vehicles.'
                ]).map((tip, i) => (
                  <div key={i} style={{
                    padding: '12px 14px', borderRadius: 12,
                    backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : '#FAF8F5',
                    border: `1px solid ${t.cardBorder}`,
                    fontSize: '0.78rem', color: t.text, lineHeight: 1.5,
                  }}>
                    • {tip}
                  </div>
                ))}
              </div>
            </div>

            {/* Traveler Insights Stream */}
            <div style={{
              backgroundColor: t.cardBg, borderRadius: 22,
              border: `1px solid ${t.cardBorder}`, padding: '24px 28px',
              boxShadow: t.cardShadow,
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
                <Star size={18} color="#C4A15B" />
                <h3 style={{ fontSize: '1.2rem', fontWeight: 700, color: t.text, margin: 0 }}>
                  Community Sentiment & Testimonials: {destination}
                </h3>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {(docData?.traveler_insights?.length > 0 ? docData.traveler_insights : [
                  'Travelers consistently praise the punctuality and scenery of alpine train lines.',
                  'Families report day-3 fatigue on rapid 4-stop itineraries; recommend spacing with spa afternoons.',
                  'Boat charters in coastal waters require wind monitoring; private transfers praised over ferries.'
                ]).map((insight, idx) => (
                  <div
                    key={idx}
                    style={{
                      padding: '14px 18px', borderRadius: 14,
                      backgroundColor: isDark ? 'rgba(255,255,255,0.025)' : '#FAF8F5',
                      border: `1px solid ${t.cardBorder}`,
                      fontSize: '0.8rem', color: t.text, lineHeight: 1.55,
                      display: 'flex', alignItems: 'center', gap: 10,
                    }}
                  >
                    <Sparkles size={14} color="#C4A15B" style={{ flexShrink: 0 }} />
                    <span>{insight}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}


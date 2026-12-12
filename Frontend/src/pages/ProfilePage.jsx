import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PageShell, Logo, Hamburger, PrimaryButton, Spinner, ErrorBanner } from '../components/NavElements';
import { OrgSidebar } from './organizer/OrganizerLayout';
import { useCuratorTheme } from '../context/CuratorThemeContext';
import { useAuth } from '../context/AuthContext';
import { userApi, clientsApi, tripsApi, reviewsApi } from '../services/organizerService';
import { resolveDestination } from '../services/plannerService';
import {
  inferCurrencyFromLocation,
  formatCurrencyAmount,
  getCurrencySymbol,
  getCurrencyLabel,
  getBudgetTiersForCurrency,
} from '../utils/locationCurrency';
import { 
  Sparkles, 
  Inbox, 
  Users, 
  Compass, 
  BarChart3, 
  ShieldCheck, 
  ArrowRight, 
  Star,
  CheckCircle2,
  Building2,
  Briefcase,
  MapPin,
  Settings,
  Edit3,
  Camera,
  Check,
  Globe,
  Award,
  DollarSign,
  LogOut,
  Trash2,
  AlertTriangle,
  Plus,
  X,
  Tag,
  User,
  Mail
} from 'lucide-react';

const TRAVEL_STYLES = [
  'Relaxing & Beach',
  'Culture & Sightseeing',
  'Adventure & Outdoors',
  'Food & Drink',
  'Family & Comfort',
  'Nature & Wildlife',
];

const BUDGET_PRESETS = [
  { label: '$2.5k', value: 2500 },
  { label: '$5k', value: 5000 },
  { label: '$10k', value: 10000 },
  { label: '$15k', value: 15000 },
  { label: '$25k+', value: 25000 },
];

const SUGGESTED_ACTIVITIES = [
  'Sightseeing',
  'Museums & Art',
  'Historic Sites',
  'Hiking & Trails',
  'Beaches & Swimming',
  'Boat Tours',
  'Local Food',
  'Street Food & Cafés',
  'Wine Tasting',
  'Spa & Wellness',
  'Wildlife & Safaris',
  'Walking Tours',
  'Local Markets',
  'Photography',
];

const SUGGESTED_DEST_TYPES = [
  'Beaches',
  'Mountains',
  'Historic Cities',
  'Islands',
  'National Parks',
  'Countryside',
];

export default function ProfilePage({ onMenuOpen }) {
  const { user, updateUser, logout } = useAuth();
  const navigate = useNavigate();
  const { isDark, tokens: t } = useCuratorTheme();
  const isOrganizer = user?.role === 'organizer';

  const [profile, setProfile] = useState(null);
  const [preferences, setPreferences] = useState(null);
  const [organizerStats, setOrganizerStats] = useState({
    clientsCount: 6,
    tripsCount: 8,
    queueCount: 0,
    avgRating: '4.9',
    totalReviews: 14
  });

  const [isEditing, setIsEditing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  // Form state
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    home_location: '',
    home_currency: null,
    travel_style: 'Luxury Boutique',
    budget: '',
    preferred_activities: '',
    preferred_destination_types: '',
    agency_name: 'VoyageIQ Concierge Studio',
    specialties: 'Luxury Escapes, Alpine Chalets, Cultural Immersion, Custom Pacing',
    commission_rate: '12',
    bio: 'Designing thoughtful travel itineraries tailored to each traveler pace. Specializing in alpine retreats, coastal getaways, and cultural city stays.'
  });

  const [locationSuggestions, setLocationSuggestions] = useState([]);
  const [resolvingLocation, setResolvingLocation] = useState(false);
  const homeLocationInputRef = useRef(null);

  // LinkedIn-style activities state
  const [activitiesList, setActivitiesList] = useState([]);
  const [newActivityInput, setNewActivityInput] = useState('');
  const [selectedDestTypes, setSelectedDestTypes] = useState([]);

  // Modals state
  const [showSignOutModal, setShowSignOutModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  useEffect(() => {
    async function loadData() {
      try {
        setLoading(true);
        if (isOrganizer) {
          const [meData, clientsData, tripsData, queueData, analyticsData] = await Promise.all([
            userApi.getMe().catch(() => ({ name: user?.name || 'Travel Organizer', email: user?.email || '' })),
            clientsApi.list().catch(() => []),
            tripsApi.list().catch(() => []),
            tripsApi.getQueue().catch(() => []),
            reviewsApi.getAnalytics().catch(() => null),
          ]);

          setProfile(meData);
          setOrganizerStats({
            clientsCount: clientsData.length || 0,
            tripsCount: tripsData.length || 0,
            queueCount: queueData.length || 0,
            avgRating: analyticsData?.average_rating ? Number(analyticsData.average_rating).toFixed(1) : '—',
            totalReviews: analyticsData?.total_reviews || 0
          });

          setFormData(prev => ({
            ...prev,
            name: meData.name || user?.name || 'Travel Organizer',
            email: meData.email || user?.email || '',
          }));
        } else {
          const [meData, prefData] = await Promise.all([
            userApi.getMe(),
            userApi.getPreferences().catch(err => {
              if (err.status === 404) return null;
              throw err;
            })
          ]);

          setProfile(meData);
          setPreferences(prefData);

          const acts = prefData?.preferred_activities
            ? prefData.preferred_activities.split(',').map(s => s.trim()).filter(Boolean)
            : ['Hiking', 'Photography', 'Fine Dining', 'Historical Walking Tours', 'Museums & Galleries'];

          const dTypes = prefData?.preferred_destination_types
            ? prefData.preferred_destination_types.split(',').map(s => s.trim()).filter(Boolean)
            : ['Alpine Mountains & Lakes', 'Mediterranean Coastlines'];

          setActivitiesList(acts);
          setSelectedDestTypes(dTypes);

          const savedHomeLoc = prefData?.home_location || '';
          const savedHomeCurr = prefData?.home_currency || (savedHomeLoc ? (inferCurrencyFromLocation(savedHomeLoc).currency || 'USD') : null);
          setFormData(prev => ({
            ...prev,
            name: meData.name || user?.name || '',
            email: meData.email || user?.email || '',
            home_location: savedHomeLoc,
            home_currency: savedHomeCurr,
            travel_style: prefData?.travel_style || 'Luxury Boutique',
            budget: prefData?.budget !== null && prefData?.budget !== undefined ? String(prefData.budget) : '5500',
            preferred_activities: acts.join(', '),
            preferred_destination_types: dTypes.join(', ')
          }));
        }
      } catch (err) {
        setError(err.message || 'Failed to load profile.');
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, [isOrganizer, user]);

  function handleAddActivity(e) {
    if (e) e.preventDefault();
    const trimmed = newActivityInput.trim();
    if (!trimmed) return;
    if (activitiesList.some(act => act.toLowerCase() === trimmed.toLowerCase())) {
      setNewActivityInput('');
      return;
    }
    setActivitiesList(prev => [...prev, trimmed]);
    setNewActivityInput('');
  }

  function handleRemoveActivity(indexToRemove) {
    setActivitiesList(prev => prev.filter((_, i) => i !== indexToRemove));
  }

  function handleToggleSuggestedActivity(item) {
    const exists = activitiesList.some(act => act.toLowerCase() === item.toLowerCase());
    if (exists) {
      setActivitiesList(prev => prev.filter(act => act.toLowerCase() !== item.toLowerCase()));
    } else {
      setActivitiesList(prev => [...prev, item]);
    }
  }

  function handleToggleDestType(item) {
    setSelectedDestTypes(prev => {
      const exists = prev.some(t => t.toLowerCase() === item.toLowerCase());
      if (exists) {
        return prev.filter(t => t.toLowerCase() !== item.toLowerCase());
      } else {
        return [...prev, item];
      }
    });
  }

  async function handleSave(e) {
    if (e) e.preventDefault();
    try {
      setSaving(true);
      setError('');

      const trimmedName = formData.name.trim();

      if (!isOrganizer) {
        if (trimmedName && trimmedName !== (profile?.name || user?.name)) {
          await userApi.updateMe({ name: trimmedName });
          if (updateUser) updateUser({ name: trimmedName });
        }

        const cleanHome = (formData.home_location || '').trim();
        const inferredHome = inferCurrencyFromLocation(cleanHome);
        const resolvedCurr = cleanHome
          ? (formData.home_currency && (inferredHome.matched || formData.home_currency !== 'USD')
            ? formData.home_currency
            : (inferredHome.matched ? inferredHome.currency : null))
          : null;

        const prefPayload = {
          travel_style: formData.travel_style,
          budget: formData.budget ? parseFloat(formData.budget) : null,
          preferred_activities: activitiesList.join(', '),
          preferred_destination_types: selectedDestTypes.join(', '),
          home_location: cleanHome || null,
          home_currency: resolvedCurr,
        };
        const newPrefs = await userApi.setPreferences(prefPayload);
        setPreferences(newPrefs);
        setLocationSuggestions([]);
        setFormData(prev => ({
          ...prev,
          home_location: newPrefs?.home_location || '',
          home_currency: newPrefs?.home_currency || null,
        }));
        setProfile(prev => ({ ...(prev || {}), name: trimmedName }));
      } else {
        if (trimmedName && trimmedName !== (profile?.name || user?.name)) {
          await userApi.updateMe({ name: trimmedName });
          if (updateUser) updateUser({ name: trimmedName });
          setProfile(prev => ({ ...(prev || {}), name: trimmedName }));
        }
      }

      setIsEditing(false);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      setError(err.message || 'Failed to save profile.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteAccount() {
    try {
      setDeletingAccount(true);
      setDeleteError('');
      await userApi.deleteMe();
      setShowDeleteModal(false);
      logout();
      navigate('/login', { replace: true, state: { accountDeleted: true } });
    } catch (err) {
      setDeleteError(err.message || 'Failed to delete account. Please try again or contact support.');
      setDeletingAccount(false);
    }
  }

  function handleHomeLocationChange(rawValue, canonicalOverride = null) {
    const val = canonicalOverride !== null ? canonicalOverride : rawValue;
    const trimmed = String(val || '').trim();
    if (!trimmed) {
      setFormData(prev => ({ ...prev, home_location: val, home_currency: null }));
      return;
    }
    const inferred = inferCurrencyFromLocation(trimmed);
    setFormData(prev => ({
      ...prev,
      home_location: val,
      home_currency: inferred.currency || 'USD',
    }));
  }

  async function handleLookupHomeLocation() {
    const q = (formData.home_location || '').trim();
    if (q.length < 2) {
      setLocationSuggestions([]);
      return;
    }
    setResolvingLocation(true);
    try {
      const res = await resolveDestination(q);
      const list = [];
      if (res?.canonical) list.push(res.canonical);
      if (Array.isArray(res?.candidates)) {
        res.candidates.forEach((c) => {
          const name = typeof c === 'string' ? c : (c.canonical || c.name || c.description);
          if (name && !list.includes(name)) list.push(name);
        });
      }
      setLocationSuggestions(list.slice(0, 5));
    } catch {
      setLocationSuggestions([]);
    } finally {
      setResolvingLocation(false);
    }
  }

  function handleCancelEditing() {
    setIsEditing(false);
    setLocationSuggestions([]);
    setError('');
    if (!isOrganizer) {
      const acts = preferences?.preferred_activities
        ? preferences.preferred_activities.split(',').map(s => s.trim()).filter(Boolean)
        : [];
      const dTypes = preferences?.preferred_destination_types
        ? preferences.preferred_destination_types.split(',').map(s => s.trim()).filter(Boolean)
        : [];
      setActivitiesList(acts);
      setSelectedDestTypes(dTypes);
      const savedHomeLoc = preferences?.home_location || '';
      const savedHomeCurr = preferences?.home_currency || (savedHomeLoc ? (inferCurrencyFromLocation(savedHomeLoc).currency || 'USD') : null);
      setFormData(prev => ({
        ...prev,
        name: profile?.name || user?.name || '',
        email: profile?.email || user?.email || '',
        home_location: savedHomeLoc,
        home_currency: savedHomeCurr,
        travel_style: preferences?.travel_style || 'Luxury Boutique',
        budget: preferences?.budget !== null && preferences?.budget !== undefined ? String(preferences.budget) : '5500',
        preferred_activities: acts.join(', '),
        preferred_destination_types: dTypes.join(', '),
      }));
    }
  }

  function handleStartEditHomeLocation() {
    setIsEditing(true);
    setTimeout(() => {
      if (homeLocationInputRef.current) {
        homeLocationInputRef.current.focus();
      }
    }, 60);
  }

  const activeCurrency = formData.home_currency || 'USD';
  const activeCurrencySymbol = getCurrencySymbol(activeCurrency);
  const dynamicBudgetPresets = getBudgetTiersForCurrency(formData.home_currency || null).map((t) => ({
    label: formatCurrencyAmount(t.id, activeCurrency),
    value: t.id,
  }));

  const inputStyle = {
    width: '100%', boxSizing: 'border-box',
    border: `1.5px solid ${isDark ? 'rgba(255,255,255,0.14)' : 'rgba(13,20,27,0.16)'}`,
    borderRadius: 10, padding: '11px 15px',
    fontSize: '0.86rem', color: isDark ? '#FFFFFF' : '#0D141B',
    backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#FFFFFF',
    fontFamily: "'Inter', system-ui, sans-serif",
    outline: 'none', transition: 'border-color 0.2s',
  };

  // ── Render Curator View with OrgSidebar ─────────────────────────────
  if (isOrganizer) {
    return (
      <div style={{
        display: 'flex', width: '100vw', height: '100vh', overflow: 'hidden',
        fontFamily: "'Switzer', 'Inter', system-ui, sans-serif",
        backgroundColor: t.bg,
        color: t.text,
        transition: 'background-color 0.2s ease, color 0.2s ease',
      }}>
        <OrgSidebar active="/profile" />

        <div
          className="no-scrollbar"
          style={{
            flex: 1, height: '100%', overflowY: 'auto',
            padding: '0 0 60px', boxSizing: 'border-box',
            position: 'relative',
          }}
        >
          {/* ── PANORAMIC EDITORIAL HERO COVER ── */}
          <div style={{
            position: 'relative', width: '100%', height: 230,
            overflow: 'hidden',
            backgroundColor: '#0D141B',
          }}>
            <img
              data-testid="curator-cover-image"
              src="https://images.unsplash.com/photo-1506744038136-46273834b3fb?q=80&w=1600&auto=format&fit=crop"
              alt="Curator Atelier Alpine Landscape"
              style={{
                width: '100%', height: '100%', objectFit: 'cover',
                filter: 'brightness(0.82) contrast(1.05)',
              }}
            />
            <div style={{
              position: 'absolute', inset: 0,
              background: 'linear-gradient(to bottom, rgba(13,20,27,0.2) 0%, rgba(13,20,27,0.7) 100%)',
            }} />

            {/* Top Bar actions inside Cover */}
            <div style={{
              position: 'absolute', top: 24, left: 36, right: 36,
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              zIndex: 10,
            }}>
              <div style={{
                display: 'inline-flex', alignItems: 'center', gap: 6,
                padding: '6px 14px', borderRadius: 9999,
                backgroundColor: 'rgba(13,20,27,0.65)', backdropFilter: 'blur(8px)',
                border: '1px solid rgba(255,255,255,0.2)',
                color: '#F2EBE4', fontSize: '0.74rem', fontWeight: 600,
              }}>
                <MapPin size={12} color="#C4A15B" />
                <span>Zermatt Atelier · Verified Luxury Destination Specialist</span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <button
                  type="button"
                  onClick={() => setShowSignOutModal(true)}
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: 6,
                    padding: '7px 14px', borderRadius: 9999,
                    backgroundColor: 'rgba(13,20,27,0.65)', backdropFilter: 'blur(8px)',
                    color: '#F2EBE4', border: '1px solid rgba(255,255,255,0.2)',
                    fontSize: '0.76rem', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
                    transition: 'all 0.16s ease'
                  }}
                >
                  <LogOut size={13} />
                  <span>Sign Out</span>
                </button>

                <button
                  type="button"
                  onClick={() => navigate('/organizer')}
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: 6,
                    padding: '7px 16px', borderRadius: 9999,
                    backgroundColor: 'rgba(255,255,255,0.92)', color: '#0D141B',
                    border: 'none', fontSize: '0.76rem', fontWeight: 700,
                    cursor: 'pointer', fontFamily: 'inherit',
                    boxShadow: '0 4px 14px rgba(0,0,0,0.25)',
                    transition: 'all 0.18s ease'
                  }}
                >
                  <span>Curator Hub</span>
                  <ArrowRight size={13} />
                </button>
              </div>
            </div>
          </div>

          {/* ── MAIN PROFILE CONTENT CONTAINER ── */}
          <div style={{ maxWidth: 1120, margin: '0 auto', padding: '0 36px', position: 'relative' }}>

            {/* Identity & Credentials Header */}
            <div style={{
              display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between',
              flexWrap: 'wrap', gap: 20, marginBottom: 28, position: 'relative', zIndex: 10,
            }}>
              {/* Avatar + Name Block */}
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 22 }}>
                {/* Circular Avatar overlapping the cover photo */}
                <div style={{
                  marginTop: -52,
                  width: 104, height: 104, borderRadius: '50%',
                  backgroundColor: '#C4A15B', color: '#0D141B',
                  border: `4px solid ${t.bg}`,
                  boxShadow: '0 10px 28px rgba(0,0,0,0.22)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: '2.4rem', fontWeight: 800, flexShrink: 0,
                  position: 'relative',
                }}>
                  {(user?.name || 'OR').slice(0, 2).toUpperCase()}
                  <span style={{
                    position: 'absolute', bottom: 5, right: 5,
                    width: 16, height: 16, borderRadius: '50%',
                    backgroundColor: '#22c55e', border: `3px solid ${t.bg}`
                  }} title="Specialist Online" />
                </div>

                {/* Identity Text Block: positioned 100% on the page background */}
                <div style={{ paddingTop: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                    <span style={{
                      display: 'inline-flex', alignItems: 'center', gap: 4,
                      padding: '3px 10px', borderRadius: 9999,
                      backgroundColor: isDark ? 'rgba(196,161,91,0.18)' : 'rgba(196,161,91,0.15)',
                      border: '1px solid rgba(196,161,91,0.35)',
                      fontSize: '0.68rem', fontWeight: 700, color: isDark ? '#C4A15B' : '#937025',
                      textTransform: 'uppercase', letterSpacing: '0.04em'
                    }}>
                      <Sparkles size={11} color="#C4A15B" />
                      <span>Travel Concierge</span>
                    </span>
                    <span style={{ fontSize: '0.74rem', color: t.textMuted }}>
                      Member ID: #VG-88219
                    </span>
                  </div>

                  <h1 style={{
                    fontSize: '2.1rem', fontWeight: 800, color: t.text,
                    letterSpacing: '-0.035em', margin: 0, lineHeight: 1.15
                  }}>
                    Concierge Profile
                  </h1>
                  <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: t.textMuted }}>
                    {profile?.email || user?.email || ''} · {formData.agency_name}
                  </p>
                </div>
              </div>

              {/* Action Buttons: aligned on the right, cleanly below the cover */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, paddingTop: 14 }}>
                <button
                  type="button"
                  onClick={() => setIsEditing(!isEditing)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 6,
                    padding: '9px 18px', borderRadius: 9999,
                    backgroundColor: isEditing ? '#C4A15B' : (isDark ? 'rgba(255,255,255,0.08)' : '#FFFFFF'),
                    color: isEditing ? '#0D141B' : t.text,
                    border: `1px solid ${t.cardBorder}`,
                    fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit',
                    boxShadow: isDark ? 'none' : '0 2px 8px rgba(13,20,27,0.04)',
                    transition: 'all 0.16s ease'
                  }}
                >
                  <Edit3 size={14} />
                  <span>{isEditing ? 'Close Editing' : 'Edit Credentials'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => navigate('/organizer/settings')}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 6,
                    padding: '9px 18px', borderRadius: 9999,
                    backgroundColor: isDark ? '#FFFFFF' : '#0D141B',
                    color: isDark ? '#0D141B' : '#F2EBE4',
                    border: 'none', fontSize: '0.78rem', fontWeight: 700,
                    cursor: 'pointer', fontFamily: 'inherit',
                    boxShadow: '0 4px 14px rgba(13,20,27,0.22)',
                    transition: 'all 0.16s ease'
                  }}
                >
                  <Settings size={14} />
                  <span>Studio Settings</span>
                </button>
              </div>
            </div>

            {error && <ErrorBanner error={error} style={{ marginBottom: 20 }} />}
            {saved && (
              <div style={{
                marginBottom: 20, padding: '12px 18px', borderRadius: 12,
                backgroundColor: '#dcfce7', color: '#166534', fontSize: '0.84rem', fontWeight: 600,
                display: 'flex', alignItems: 'center', gap: 8, border: '1px solid #bbf7d0'
              }}>
                <CheckCircle2 size={16} color="#166534" />
                <span>Specialist profile details updated successfully.</span>
              </div>
            )}

            {loading ? (
              <div style={{ display: 'flex', justifyContent: 'center', padding: 60 }}><Spinner size={32} /></div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>

                {/* ── 4-METRIC ROW: CURATOR STUDIO PORTFOLIO & METRICS ── */}
                <div style={{
                  backgroundColor: t.cardBg, borderRadius: 20,
                  border: `1px solid ${t.cardBorder}`, padding: '22px 26px',
                  boxShadow: t.cardShadow,
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <ShieldCheck size={18} color="#C4A15B" />
                      <h2 style={{ fontSize: '1.05rem', fontWeight: 700, color: t.text, margin: 0 }}>
                        Curator Studio Portfolio & Metrics
                      </h2>
                    </div>
                    <span style={{ fontSize: '0.72rem', color: t.textMuted, fontWeight: 500 }}>
                      Live Production Metrics
                    </span>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14 }}>
                    <div style={{
                      padding: '14px 18px', borderRadius: 14,
                      backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : '#FFFFFF',
                      border: `1px solid ${t.cardBorder}`
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#38bdf8' }}>
                        <Compass size={14} />
                        <span style={{ fontSize: '0.72rem', textTransform: 'uppercase', fontWeight: 700 }}>Curations</span>
                      </div>
                      <p style={{ fontSize: '1.6rem', fontWeight: 800, color: t.text, margin: '4px 0 0' }}>{organizerStats.tripsCount}</p>
                      <span style={{ fontSize: '0.68rem', color: t.textMuted }}>Bespoke client journeys</span>
                    </div>

                    <div style={{
                      padding: '14px 18px', borderRadius: 14,
                      backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : '#FFFFFF',
                      border: `1px solid ${t.cardBorder}`
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: isDark ? '#C4A15B' : '#937025' }}>
                        <Users size={14} />
                        <span style={{ fontSize: '0.72rem', textTransform: 'uppercase', fontWeight: 700 }}>VIP Clients</span>
                      </div>
                      <p style={{ fontSize: '1.6rem', fontWeight: 800, color: t.text, margin: '4px 0 0' }}>{organizerStats.clientsCount}</p>
                      <span style={{ fontSize: '0.68rem', color: t.textMuted }}>Enrolled high-net-worth travelers</span>
                    </div>

                    <div style={{
                      padding: '14px 18px', borderRadius: 14,
                      backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : '#FFFFFF',
                      border: `1px solid ${t.cardBorder}`
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#eab308' }}>
                        <Star size={14} />
                        <span style={{ fontSize: '0.72rem', textTransform: 'uppercase', fontWeight: 700 }}>Curator Score</span>
                      </div>
                      <p style={{ fontSize: '1.6rem', fontWeight: 800, color: '#C4A15B', margin: '4px 0 0' }}>
                        {organizerStats.avgRating} <span style={{ fontSize: '0.9rem' }}>★</span>
                      </p>
                      <span style={{ fontSize: '0.68rem', color: t.textMuted }}>{organizerStats.totalReviews} verified reviews (100%)</span>
                    </div>

                    <div style={{
                      padding: '14px 18px', borderRadius: 14,
                      backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : '#FFFFFF',
                      border: `1px solid ${t.cardBorder}`
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#10b981' }}>
                        <DollarSign size={14} />
                        <span style={{ fontSize: '0.72rem', textTransform: 'uppercase', fontWeight: 700 }}>Standard Markup</span>
                      </div>
                      <p style={{ fontSize: '1.6rem', fontWeight: 800, color: t.text, margin: '4px 0 0' }}>{formData.commission_rate}%</p>
                      <span style={{ fontSize: '0.68rem', color: t.textMuted }}>Agency bespoke commission</span>
                    </div>
                  </div>
                </div>

                {/* ── TWO-COLUMN EDITORIAL CONTENT ── */}
                <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr', gap: 24, alignItems: 'start' }}>

                  {/* LEFT COLUMN: SPECIALIST CREDENTIALS & AGENCY INFO */}
                  <form onSubmit={handleSave} style={{
                    backgroundColor: t.cardBg, borderRadius: 20,
                    border: `1px solid ${t.cardBorder}`, padding: '26px 28px',
                    boxShadow: t.cardShadow, display: 'flex', flexDirection: 'column', gap: 20,
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 12, borderBottom: `1px solid ${t.divider}` }}>
                      <h2 style={{ fontSize: '1.15rem', fontWeight: 700, color: t.text, margin: 0, letterSpacing: '-0.02em' }}>
                        Specialist Credentials & Agency Info
                      </h2>
                      {!isEditing && (
                        <button
                          type="button"
                          onClick={() => setIsEditing(true)}
                          style={{
                            background: 'none', border: 'none', color: isDark ? '#C4A15B' : '#937025',
                            fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit'
                          }}
                        >
                          Edit Details
                        </button>
                      )}
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.75rem', color: t.textMuted, marginBottom: 5, fontWeight: 600 }}>
                          Curator Full Name
                        </label>
                        {isEditing ? (
                          <input type="text" value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} style={inputStyle} required />
                        ) : (
                          <p style={{ margin: 0, fontSize: '0.94rem', fontWeight: 700, color: t.text }}>{profile?.name || user?.name || 'Aria Chen'}</p>
                        )}
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '0.75rem', color: t.textMuted, marginBottom: 5, fontWeight: 600 }}>
                          Workstation Email
                        </label>
                        {isEditing ? (
                          <input type="email" value={formData.email} disabled style={{...inputStyle, opacity: 0.6}} />
                        ) : (
                          <p style={{ margin: 0, fontSize: '0.94rem', fontWeight: 700, color: t.text }}>{profile?.email || user?.email}</p>
                        )}
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr', gap: 16 }}>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.75rem', color: t.textMuted, marginBottom: 5, fontWeight: 600 }}>
                          Agency Atelier Affiliation
                        </label>
                        {isEditing ? (
                          <input type="text" value={formData.agency_name} onChange={e => setFormData({...formData, agency_name: e.target.value})} style={inputStyle} />
                        ) : (
                          <p style={{ margin: 0, fontSize: '0.92rem', fontWeight: 600, color: t.text }}>{formData.agency_name}</p>
                        )}
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '0.75rem', color: t.textMuted, marginBottom: 5, fontWeight: 600 }}>
                          Standard Markup Rate
                        </label>
                        {isEditing ? (
                          <input type="text" value={formData.commission_rate} onChange={e => setFormData({...formData, commission_rate: e.target.value})} style={inputStyle} />
                        ) : (
                          <p style={{ margin: 0, fontSize: '0.92rem', fontWeight: 700, color: isDark ? '#C4A15B' : '#937025' }}>
                            {formData.commission_rate}% Bespoke Commission
                          </p>
                        )}
                      </div>
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', color: t.textMuted, marginBottom: 6, fontWeight: 600 }}>
                        Curator Specializations & Focus Geographies
                      </label>
                      {isEditing ? (
                        <input type="text" value={formData.specialties} onChange={e => setFormData({...formData, specialties: e.target.value})} style={inputStyle} />
                      ) : (
                        <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
                          {formData.specialties.split(',').map((spec, i) => (
                            <span key={i} style={{
                              backgroundColor: isDark ? 'rgba(196,161,91,0.14)' : 'rgba(196,161,91,0.15)',
                              border: '1px solid rgba(196,161,91,0.3)',
                              padding: '5px 12px', borderRadius: 9999,
                              fontSize: '0.76rem', color: isDark ? '#C4A15B' : '#937025', fontWeight: 600
                            }}>
                              {spec.trim()}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', color: t.textMuted, marginBottom: 6, fontWeight: 600 }}>
                        Curator Philosophy & Bio
                      </label>
                      {isEditing ? (
                        <textarea
                          rows={3}
                          value={formData.bio}
                          onChange={e => setFormData({...formData, bio: e.target.value})}
                          style={{ ...inputStyle, resize: 'vertical' }}
                        />
                      ) : (
                        <p style={{ margin: 0, fontSize: '0.84rem', color: t.textMuted, lineHeight: 1.55 }}>
                          {formData.bio}
                        </p>
                      )}
                    </div>

                    {isEditing && (
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, paddingTop: 10, borderTop: `1px solid ${t.divider}` }}>
                        <button
                          type="button"
                          onClick={() => setIsEditing(false)}
                          style={{
                            padding: '9px 18px', borderRadius: 9999,
                            backgroundColor: 'transparent', border: `1px solid ${t.cardBorder}`,
                            color: t.textMuted, fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit'
                          }}
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={saving}
                          style={{
                            padding: '9px 22px', borderRadius: 9999,
                            backgroundColor: isDark ? '#FFFFFF' : '#0D141B',
                            color: isDark ? '#0D141B' : '#F2EBE4',
                            border: 'none', fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit'
                          }}
                        >
                          {saving ? 'Saving...' : 'Save Changes'}
                        </button>
                      </div>
                    )}
                  </form>

                  {/* RIGHT COLUMN: SIGNATURE CURATED DESTINATIONS (IMAGES!) */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                    <div style={{
                      backgroundColor: t.cardBg, borderRadius: 20,
                      border: `1px solid ${t.cardBorder}`, padding: '22px 24px',
                      boxShadow: t.cardShadow,
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                        <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: t.text, margin: 0 }}>
                          Signature Destinations
                        </h3>
                        <span style={{ fontSize: '0.72rem', color: isDark ? '#C4A15B' : '#937025', fontWeight: 600 }}>
                          Atelier Portfolio
                        </span>
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                        {[
                          {
                            title: 'Swiss Alps (Zermatt & Interlaken)',
                            status: '4 Active Curations',
                            img: 'https://images.unsplash.com/photo-1530122037265-a5f1f91d3b99?q=80&w=600&auto=format&fit=crop',
                          },
                          {
                            title: 'Lofoten Islands (Norway)',
                            status: '2 Bespoke Proposals',
                            img: 'https://images.unsplash.com/photo-1476514525535-07fb3b4ae5f1?q=80&w=600&auto=format&fit=crop',
                          },
                          {
                            title: 'Amalfi Coast (Italy)',
                            status: '3 Confirmed Journeys',
                            img: 'https://images.unsplash.com/photo-1533105079780-92b9be482077?q=80&w=600&auto=format&fit=crop',
                          },
                        ].map((dest, i) => (
                          <div
                            key={i}
                            onClick={() => navigate('/organizer/intel')}
                            style={{
                              display: 'flex', alignItems: 'center', gap: 12,
                              padding: '10px 12px', borderRadius: 14,
                              backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(13,20,27,0.02)',
                              border: `1px solid ${t.cardBorder}`,
                              cursor: 'pointer',
                              transition: 'transform 0.16s ease, border-color 0.16s ease'
                            }}
                            onMouseEnter={e => {
                              e.currentTarget.style.transform = 'translateY(-2px)';
                              e.currentTarget.style.borderColor = 'rgba(196,161,91,0.4)';
                            }}
                            onMouseLeave={e => {
                              e.currentTarget.style.transform = 'translateY(0)';
                              e.currentTarget.style.borderColor = t.cardBorder;
                            }}
                          >
                            <img
                              src={dest.img}
                              alt={dest.title}
                              style={{ width: 52, height: 52, borderRadius: 10, objectFit: 'cover' }}
                            />
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <p style={{ margin: 0, fontSize: '0.84rem', fontWeight: 700, color: t.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {dest.title}
                              </p>
                              <span style={{ fontSize: '0.72rem', color: isDark ? '#C4A15B' : '#937025', fontWeight: 600 }}>
                                {dest.status}
                              </span>
                            </div>
                            <ArrowRight size={13} color={t.textMuted} />
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Verified Concierge Security Seal */}
                    <div style={{
                      padding: '16px 20px', borderRadius: 16,
                      backgroundColor: isDark ? 'rgba(196,161,91,0.08)' : 'rgba(196,161,91,0.1)',
                      border: '1px solid rgba(196,161,91,0.25)',
                      display: 'flex', alignItems: 'center', gap: 12,
                    }}>
                      <ShieldCheck size={26} color="#C4A15B" style={{ flexShrink: 0 }} />
                      <div>
                        <p style={{ margin: 0, fontSize: '0.8rem', fontWeight: 700, color: t.text }}>
                          VoyageIQ Verified Specialist
                        </p>
                        <p style={{ margin: '2px 0 0', fontSize: '0.72rem', color: t.textMuted }}>
                          Encrypted client confidentiality and commercial quotation escrow active.
                        </p>
                      </div>
                    </div>
                  </div>

                </div>

              </div>
            )}

          </div>
        </div>
      </div>
    );
  }

  // ── Render Traveler View ───────────────────────────────────────────
  return (
    <PageShell style={{ backgroundColor: '#F2EBE4', display: 'flex', flexDirection: 'column' }}>
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '32px 44px 0', flexShrink: 0,
      }}>
        <Logo />
        <Hamburger onOpen={onMenuOpen} light={false} />
      </div>

      <div className="no-scrollbar" style={{ flex: 1, overflowY: 'auto', padding: '30px 44px 60px' }}>
        <div style={{ maxWidth: 1040, margin: '0 auto' }}>

          {/* Panoramic Cover Banner for Traveler */}
          <div style={{
            position: 'relative', width: '100%', height: 200,
            borderRadius: 24, overflow: 'hidden', marginBottom: 0,
            boxShadow: '0 8px 32px rgba(0,0,0,0.14)'
          }}>
            <img
              src="https://images.unsplash.com/photo-1476514525535-07fb3b4ae5f1?q=80&w=1600&auto=format&fit=crop"
              alt="Traveler Scenic Landscape"
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
            <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to bottom, rgba(13,20,27,0.15) 0%, rgba(13,20,27,0.65) 100%)' }} />
            <div style={{ position: 'absolute', top: 18, right: 22 }}>
              <span style={{
                backgroundColor: 'rgba(13,20,27,0.7)', backdropFilter: 'blur(8px)',
                color: '#F2EBE4', fontSize: '0.74rem', fontWeight: 600,
                padding: '5px 14px', borderRadius: 9999,
                border: '1px solid rgba(255,255,255,0.18)'
              }}>
                Explorer Tier · Personal Journey Atelier
              </span>
            </div>
          </div>

          {/* Identity Header */}
          <div style={{
            display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between',
            marginBottom: 28, position: 'relative', zIndex: 1, padding: '0 20px',
            flexWrap: 'wrap', gap: 16
          }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 20 }}>
              <div style={{
                marginTop: -44,
                width: 88, height: 88, borderRadius: '50%',
                backgroundColor: '#0D141B', color: '#F2EBE4',
                border: '4px solid #F2EBE4',
                boxShadow: '0 8px 24px rgba(0,0,0,0.2)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: '2rem', fontWeight: 800, flexShrink: 0
              }}>
                {(formData.name || user?.name || 'TR').slice(0, 2).toUpperCase()}
              </div>

              <div style={{ paddingTop: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 5 }}>
                  <span style={{
                    display: 'inline-block', padding: '3px 10px', borderRadius: 9999,
                    backgroundColor: 'rgba(16,185,129,0.15)', color: '#059669',
                    fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase'
                  }}>
                    Traveler Profile
                  </span>
                  <span style={{ fontSize: '0.74rem', color: '#6b7280' }}>
                    Member ID: #VG-TR882
                  </span>
                </div>
                <h1 style={{ fontSize: '2.1rem', fontWeight: 800, color: '#0D141B', margin: 0, letterSpacing: '-0.03em', lineHeight: 1.15 }}>
                  {profile?.name || user?.name || 'Traveler Profile'}
                </h1>
                <p style={{ fontSize: '0.84rem', color: '#6b7280', margin: '4px 0 0' }}>
                  {profile?.email || user?.email} · Manage your personal details and travel DNA.
                </p>
              </div>
            </div>

            {/* Header Action Button */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, paddingTop: 12 }}>
              <button
                type="button"
                onClick={() => (isEditing ? handleCancelEditing() : setIsEditing(true))}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6,
                  padding: '9px 20px', borderRadius: 9999,
                  backgroundColor: isEditing ? '#C4A15B' : '#0D141B',
                  color: isEditing ? '#0D141B' : '#F2EBE4',
                  border: 'none', fontSize: '0.82rem', fontWeight: 700,
                  cursor: 'pointer', fontFamily: 'inherit',
                  boxShadow: '0 4px 14px rgba(13,20,27,0.18)',
                  transition: 'all 0.16s ease'
                }}
              >
                {isEditing ? <X size={14} /> : <Edit3 size={14} />}
                <span>{isEditing ? 'Cancel Editing' : 'Edit Profile & Preferences'}</span>
              </button>
            </div>
          </div>

          {error && <ErrorBanner error={error} style={{ marginBottom: 20 }} />}
          {saved && (
            <div style={{
              marginBottom: 20, padding: '12px 18px', borderRadius: 14,
              backgroundColor: '#dcfce7', color: '#166534', fontSize: '0.84rem', fontWeight: 600,
              display: 'flex', alignItems: 'center', gap: 8, border: '1px solid #bbf7d0'
            }}>
              <CheckCircle2 size={16} color="#166534" />
              <span>Your profile details and travel preferences were updated successfully.</span>
            </div>
          )}

          {loading ? (
            <div style={{ display: 'flex', justifyContent: 'center', padding: 50 }}><Spinner size={32} /></div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: '1.25fr 0.75fr', gap: 24, alignItems: 'start' }}>

              {/* ── LEFT COLUMN: PERSONAL DETAILS & TRAVEL DNA FORM ── */}
              <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>

                {/* Card 1: Personal Details */}
                <div style={{
                  backgroundColor: '#FFFFFF', borderRadius: 20,
                  border: '1px solid rgba(13,20,27,0.08)', padding: '24px 28px',
                  boxShadow: '0 4px 20px rgba(13,20,27,0.04)', display: 'flex', flexDirection: 'column', gap: 16
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingBottom: 10, borderBottom: '1px solid rgba(13,20,27,0.06)' }}>
                    <User size={16} color="#C4A15B" />
                    <h2 style={{ fontSize: '1.05rem', fontWeight: 700, color: '#0D141B', margin: 0 }}>
                      Personal Details
                    </h2>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', color: '#6b7280', marginBottom: 5, fontWeight: 600 }}>
                        Full Name
                      </label>
                      {isEditing ? (
                        <input
                          type="text"
                          value={formData.name}
                          onChange={e => setFormData({ ...formData, name: e.target.value })}
                          style={inputStyle}
                          required
                          placeholder="Your full name"
                        />
                      ) : (
                        <p style={{ margin: 0, fontSize: '0.94rem', fontWeight: 700, color: '#0D141B' }}>
                          {profile?.name || user?.name || 'Luxury Traveler'}
                        </p>
                      )}
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', color: '#6b7280', marginBottom: 5, fontWeight: 600 }}>
                        Email Address
                      </label>
                      {isEditing ? (
                        <div>
                          <input type="email" value={formData.email} disabled style={{ ...inputStyle, opacity: 0.65, cursor: 'not-allowed' }} />
                          <span style={{ fontSize: '0.7rem', color: '#9ca3af', display: 'block', marginTop: 4 }}>
                            Login email cannot be changed directly.
                          </span>
                        </div>
                      ) : (
                        <p style={{ margin: 0, fontSize: '0.94rem', fontWeight: 700, color: '#0D141B' }}>
                          {profile?.email || user?.email}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Home Location & Local Currency (Optional) */}
                  <div style={{ paddingTop: 14, borderTop: '1px solid rgba(13,20,27,0.06)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6, gap: 10, flexWrap: 'wrap' }}>
                      <label style={{ fontSize: '0.75rem', color: '#6b7280', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        <MapPin size={13} color="#C4A15B" />
                        Home Location & Local Currency (Optional)
                      </label>
                      {isEditing && formData.home_location?.trim() && (
                        <button
                          type="button"
                          onClick={() => {
                            handleHomeLocationChange('');
                            setLocationSuggestions([]);
                          }}
                          style={{
                            display: 'inline-flex', alignItems: 'center', gap: 4,
                            padding: '4px 10px', borderRadius: 9999,
                            backgroundColor: 'rgba(220,38,38,0.08)', color: '#B91C1C',
                            border: 'none', fontSize: '0.72rem', fontWeight: 600, cursor: 'pointer',
                          }}
                        >
                          <X size={12} /> Remove location
                        </button>
                      )}
                    </div>

                    {isEditing ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          <input
                            ref={homeLocationInputRef}
                            type="text"
                            value={formData.home_location}
                            onChange={e => handleHomeLocationChange(e.target.value)}
                            onKeyDown={e => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleLookupHomeLocation();
                              }
                            }}
                            style={{ ...inputStyle, flex: '1 1 240px' }}
                            placeholder="e.g. Kochi, India · London, UK · New York, USA (or leave blank)"
                          />
                          <button
                            type="button"
                            onClick={handleLookupHomeLocation}
                            disabled={resolvingLocation || (formData.home_location || '').trim().length < 2}
                            style={{
                              padding: '10px 16px',
                              borderRadius: 10,
                              border: '1px solid rgba(13,20,27,0.16)',
                              backgroundColor: '#0D141B',
                              color: '#F2EBE4',
                              fontSize: '0.78rem',
                              fontWeight: 600,
                              cursor: resolvingLocation || (formData.home_location || '').trim().length < 2 ? 'default' : 'pointer',
                              opacity: (formData.home_location || '').trim().length < 2 ? 0.5 : 1,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6,
                            }}
                          >
                            {resolvingLocation ? <Spinner size={12} color="#F2EBE4" /> : <Globe size={13} />}
                            Verify
                          </button>
                        </div>

                        {locationSuggestions.length > 0 && (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                            {locationSuggestions.map((cand) => (
                              <button
                                key={cand}
                                type="button"
                                onClick={() => {
                                  handleHomeLocationChange(cand, cand);
                                  setLocationSuggestions([]);
                                }}
                                style={{
                                  display: 'inline-flex', alignItems: 'center', gap: 5,
                                  padding: '5px 12px', borderRadius: 9999,
                                  backgroundColor: 'rgba(13,20,27,0.06)',
                                  color: '#0D141B',
                                  border: '1px solid rgba(13,20,27,0.12)',
                                  fontSize: '0.74rem', fontWeight: 600, cursor: 'pointer',
                                }}
                              >
                                <MapPin size={11} color="#C4A15B" />
                                {cand}
                              </button>
                            ))}
                          </div>
                        )}

                        <span style={{ fontSize: '0.74rem', color: formData.home_location?.trim() ? '#065F46' : '#6b7280', fontWeight: 500 }}>
                          {formData.home_location?.trim()
                            ? `Local currency set to ${getCurrencyLabel(activeCurrency)} (${activeCurrency}) — planner budgets and recommendations adapt automatically.`
                            : 'Leave blank to skip home location. Budgets stay multi-currency in the planner.'}
                        </span>
                      </div>
                    ) : formData.home_location?.trim() ? (
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                          <span style={{ fontSize: '0.94rem', fontWeight: 700, color: '#0D141B' }}>
                            {formData.home_location}
                          </span>
                          <span style={{
                            fontSize: '0.73rem', fontWeight: 700, padding: '3px 10px',
                            borderRadius: 9999, backgroundColor: 'rgba(16,185,129,0.12)', color: '#065F46',
                          }}>
                            {getCurrencyLabel(activeCurrency)} ({activeCurrency})
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={handleStartEditHomeLocation}
                          style={{
                            background: 'none', border: '1px solid rgba(13,20,27,0.14)', borderRadius: 9999,
                            padding: '5px 12px', fontSize: '0.74rem', fontWeight: 600, color: '#0D141B',
                            cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5,
                          }}
                        >
                          <Edit3 size={12} /> Change Location
                        </button>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                        <span style={{ fontSize: '0.84rem', color: '#6b7280' }}>
                          Not added yet — add your home city to auto-localize budgets and see nearby trip picks.
                        </span>
                        <button
                          type="button"
                          onClick={handleStartEditHomeLocation}
                          style={{
                            display: 'inline-flex', alignItems: 'center', gap: 5,
                            padding: '6px 14px', borderRadius: 9999,
                            backgroundColor: '#0D141B', color: '#F2EBE4',
                            border: 'none', fontSize: '0.76rem', fontWeight: 600, cursor: 'pointer',
                          }}
                        >
                          <Plus size={13} /> Add Home Location
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Card 2: Travel Style & Preferences */}
                <div style={{
                  backgroundColor: '#FFFFFF', borderRadius: 20,
                  border: '1px solid rgba(13,20,27,0.08)', padding: '24px 28px',
                  boxShadow: '0 4px 20px rgba(13,20,27,0.04)', display: 'flex', flexDirection: 'column', gap: 20
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingBottom: 10, borderBottom: '1px solid rgba(13,20,27,0.06)' }}>
                    <Compass size={16} color="#C4A15B" />
                    <h2 style={{ fontSize: '1.05rem', fontWeight: 700, color: '#0D141B', margin: 0 }}>
                      Travel Style & Preferences
                    </h2>
                  </div>

                  {/* Travel Style Selector */}
                  <div>
                    <label style={{ display: 'block', fontSize: '0.76rem', color: '#6b7280', marginBottom: 8, fontWeight: 600 }}>
                      Travel Style
                    </label>
                    {isEditing ? (
                      <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
                        {TRAVEL_STYLES.map(style => {
                          const active = formData.travel_style === style;
                          return (
                            <button
                              key={style}
                              type="button"
                              onClick={() => setFormData({ ...formData, travel_style: style })}
                              style={{
                                display: 'inline-flex', alignItems: 'center', gap: 6,
                                padding: '6px 14px', borderRadius: 9999,
                                backgroundColor: active ? '#0D141B' : '#FFFFFF',
                                color: active ? '#F2EBE4' : '#0D141B',
                                border: `1.5px solid ${active ? '#0D141B' : 'rgba(13,20,27,0.14)'}`,
                                fontSize: '0.78rem', fontWeight: active ? 700 : 500,
                                cursor: 'pointer', fontFamily: 'inherit',
                                boxShadow: active ? '0 2px 8px rgba(13,20,27,0.18)' : 'none',
                                transition: 'all 0.15s ease'
                              }}
                            >
                              {active && <Check size={11} color="#C4A15B" />}
                              <span>{style}</span>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, backgroundColor: 'rgba(13,20,27,0.06)', padding: '6px 14px', borderRadius: 9999 }}>
                        <Sparkles size={12} color="#C4A15B" />
                        <span style={{ fontSize: '0.86rem', fontWeight: 700, color: '#0D141B' }}>
                          {formData.travel_style || 'Luxury Boutique'}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Target Budget */}
                  <div>
                    <label style={{ display: 'block', fontSize: '0.76rem', color: '#6b7280', marginBottom: 6, fontWeight: 600 }}>
                      Target Budget ({activeCurrency}{formData.home_location?.trim() ? ' · Local' : ' · Default'})
                    </label>
                    {isEditing ? (
                      <div>
                        <div style={{ display: 'flex', gap: 6, marginBottom: 8, flexWrap: 'wrap' }}>
                          {dynamicBudgetPresets.map(preset => {
                            const isSelected = String(formData.budget) === String(preset.value);
                            return (
                              <button
                                key={preset.label}
                                type="button"
                                onClick={() => setFormData({ ...formData, budget: String(preset.value) })}
                                style={{
                                  padding: '4px 10px', borderRadius: 9999,
                                  backgroundColor: isSelected ? '#0D141B' : 'rgba(13,20,27,0.06)',
                                  color: isSelected ? '#C4A15B' : '#4b5563',
                                  border: `1px solid ${isSelected ? '#0D141B' : 'transparent'}`,
                                  fontSize: '0.72rem', fontWeight: 700,
                                  cursor: 'pointer', fontFamily: 'inherit',
                                  transition: 'all 0.15s ease'
                                }}
                              >
                                {preset.label}
                              </button>
                            );
                          })}
                        </div>
                        <div style={{ position: 'relative' }}>
                          <span style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', fontWeight: 700, color: '#9ca3af', fontSize: '0.88rem' }}>{activeCurrencySymbol.trim()}</span>
                          <input
                            type="number"
                            min="0"
                            step="100"
                            value={formData.budget}
                            onChange={e => setFormData({ ...formData, budget: e.target.value })}
                            style={{ ...inputStyle, paddingLeft: activeCurrencySymbol.trim().length > 2 ? 56 : 30 }}
                            placeholder="e.g. 5500"
                          />
                        </div>
                      </div>
                    ) : (
                      <p style={{ margin: 0, fontSize: '0.94rem', fontWeight: 700, color: '#0D141B' }}>
                        {formData.budget ? `${formatCurrencyAmount(formData.budget, activeCurrency)} ${activeCurrency}` : 'Not set'}
                      </p>
                    )}
                  </div>

                  {/* Destination Types */}
                  <div>
                    <label style={{ display: 'block', fontSize: '0.76rem', color: '#6b7280', marginBottom: 8, fontWeight: 600 }}>
                      Preferred Destination Vibe & Topography
                    </label>
                    {isEditing ? (
                      <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
                        {SUGGESTED_DEST_TYPES.map(dest => {
                          const isSelected = selectedDestTypes.some(d => d.toLowerCase() === dest.toLowerCase());
                          return (
                            <button
                              key={dest}
                              type="button"
                              onClick={() => handleToggleDestType(dest)}
                              style={{
                                display: 'inline-flex', alignItems: 'center', gap: 6,
                                padding: '6px 14px', borderRadius: 9999,
                                backgroundColor: isSelected ? '#0D141B' : '#FFFFFF',
                                color: isSelected ? '#F2EBE4' : '#0D141B',
                                border: `1.5px solid ${isSelected ? '#0D141B' : 'rgba(13,20,27,0.14)'}`,
                                fontSize: '0.78rem', fontWeight: isSelected ? 700 : 500,
                                cursor: 'pointer', fontFamily: 'inherit',
                                transition: 'all 0.15s ease'
                              }}
                            >
                              {isSelected && <Check size={11} color="#C4A15B" />}
                              <span>{dest}</span>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
                        {selectedDestTypes.length > 0 ? (
                          selectedDestTypes.map((dt, i) => (
                            <span key={i} style={{ backgroundColor: 'rgba(13,20,27,0.06)', padding: '5px 12px', borderRadius: 9999, fontSize: '0.78rem', fontWeight: 600, color: '#0D141B' }}>
                              {dt}
                            </span>
                          ))
                        ) : (
                          <span style={{ fontSize: '0.84rem', color: '#9ca3af' }}>Not set</span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* ── LINKEDIN-STYLE PREFERRED ACTIVITIES SKILL PICKER ── */}
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.76rem', color: '#6b7280', fontWeight: 600 }}>
                        <Tag size={13} color="#C4A15B" />
                        <span>Preferred Activities</span>
                      </label>
                      <span style={{ fontSize: '0.72rem', color: '#9ca3af', fontWeight: 600 }}>
                        {activitiesList.length} activities selected
                      </span>
                    </div>

                    {isEditing ? (
                      <div style={{
                        backgroundColor: 'rgba(13,20,27,0.02)',
                        border: '1px solid rgba(13,20,27,0.08)',
                        borderRadius: 16,
                        padding: 16,
                      }}>
                        {/* Currently selected tags with '×' */}
                        <div style={{
                          minHeight: 46,
                          backgroundColor: '#FFFFFF',
                          border: '1.5px solid rgba(13,20,27,0.12)',
                          borderRadius: 12,
                          padding: '8px 10px',
                          display: 'flex',
                          gap: 7,
                          flexWrap: 'wrap',
                          alignItems: 'center',
                          marginBottom: 12,
                        }}>
                          {activitiesList.length === 0 ? (
                            <span style={{ fontSize: '0.78rem', color: '#9ca3af', padding: '4px 6px' }}>
                              No activities added yet. Add custom activities below or click suggestions.
                            </span>
                          ) : (
                            activitiesList.map((act, i) => (
                              <span
                                key={i}
                                style={{
                                  display: 'inline-flex', alignItems: 'center', gap: 6,
                                  backgroundColor: '#0D141B', color: '#F2EBE4',
                                  padding: '5px 10px 5px 12px', borderRadius: 9999,
                                  fontSize: '0.78rem', fontWeight: 600,
                                  boxShadow: '0 2px 6px rgba(13,20,27,0.12)'
                                }}
                              >
                                <span>{act}</span>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveActivity(i)}
                                  aria-label={`Remove ${act}`}
                                  style={{
                                    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                                    width: 16, height: 16, borderRadius: '50%',
                                    backgroundColor: 'rgba(255,255,255,0.2)',
                                    border: 'none', color: '#FFFFFF', cursor: 'pointer',
                                    padding: 0, transition: 'background-color 0.15s'
                                  }}
                                  onMouseEnter={e => e.currentTarget.style.backgroundColor = 'rgba(239,68,68,0.85)'}
                                  onMouseLeave={e => e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.2)'}
                                >
                                  <X size={10} />
                                </button>
                              </span>
                            ))
                          )}
                        </div>

                        {/* Custom activity text input with + Add button */}
                        <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
                          <input
                            type="text"
                            placeholder="Type an activity (e.g. Heliskiing, Truffle Hunting) and press Enter"
                            value={newActivityInput}
                            onChange={e => setNewActivityInput(e.target.value)}
                            onKeyDown={e => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAddActivity();
                              }
                            }}
                            style={{
                              ...inputStyle,
                              flex: 1,
                              padding: '9px 14px',
                              fontSize: '0.82rem',
                              borderRadius: 10
                            }}
                          />
                          <button
                            type="button"
                            onClick={handleAddActivity}
                            disabled={!newActivityInput.trim()}
                            style={{
                              display: 'inline-flex', alignItems: 'center', gap: 6,
                              padding: '9px 16px', borderRadius: 10,
                              backgroundColor: newActivityInput.trim() ? '#0D141B' : 'rgba(13,20,27,0.2)',
                              color: '#F2EBE4', border: 'none',
                              fontSize: '0.78rem', fontWeight: 700,
                              cursor: newActivityInput.trim() ? 'pointer' : 'not-allowed',
                              transition: 'all 0.16s ease',
                              fontFamily: 'inherit'
                            }}
                          >
                            <Plus size={14} />
                            <span>Add</span>
                          </button>
                        </div>

                        {/* Suggested Activities Chips */}
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginBottom: 8 }}>
                            <Sparkles size={12} color="#C4A15B" />
                            <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                              Suggested Luxury Activities (Click to add)
                            </span>
                          </div>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {SUGGESTED_ACTIVITIES.map((item, i) => {
                              const isSelected = activitiesList.some(act => act.toLowerCase() === item.toLowerCase());
                              return (
                                <button
                                  key={i}
                                  type="button"
                                  onClick={() => handleToggleSuggestedActivity(item)}
                                  style={{
                                    display: 'inline-flex', alignItems: 'center', gap: 5,
                                    padding: '5px 12px', borderRadius: 9999,
                                    backgroundColor: isSelected ? 'rgba(196,161,91,0.2)' : '#FFFFFF',
                                    color: isSelected ? '#937025' : '#4b5563',
                                    border: `1px solid ${isSelected ? '#C4A15B' : 'rgba(13,20,27,0.12)'}`,
                                    fontSize: '0.74rem', fontWeight: isSelected ? 700 : 500,
                                    cursor: 'pointer', fontFamily: 'inherit',
                                    transition: 'all 0.15s ease'
                                  }}
                                >
                                  {isSelected ? <Check size={11} color="#937025" /> : <Plus size={11} color="#9ca3af" />}
                                  <span>{item}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
                        {activitiesList.length > 0 ? (
                          activitiesList.map((act, i) => (
                            <span
                              key={i}
                              style={{
                                display: 'inline-flex', alignItems: 'center', gap: 6,
                                backgroundColor: 'rgba(13,20,27,0.06)',
                                padding: '5px 12px', borderRadius: 9999,
                                fontSize: '0.8rem', fontWeight: 600, color: '#0D141B'
                              }}
                            >
                              <Sparkles size={11} color="#C4A15B" />
                              <span>{act}</span>
                            </span>
                          ))
                        ) : (
                          <span style={{ fontSize: '0.84rem', color: '#9ca3af' }}>No activities configured</span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Form Save/Cancel Footer */}
                  {isEditing && (
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, paddingTop: 14, borderTop: '1px solid rgba(13,20,27,0.08)' }}>
                      <button
                        type="button"
                        onClick={handleCancelEditing}
                        style={{
                          padding: '9px 18px', borderRadius: 9999,
                          background: 'transparent', border: '1px solid #d1d5db',
                          color: '#4b5563', fontSize: '0.82rem', fontWeight: 600,
                          cursor: 'pointer', fontFamily: 'inherit'
                        }}
                      >
                        Cancel
                      </button>
                      <PrimaryButton type="submit" disabled={saving}>
                        {saving ? 'Saving Changes...' : 'Save Changes'}
                      </PrimaryButton>
                    </div>
                  )}
                </div>

              </form>

              {/* ── RIGHT COLUMN: ATELIER MEMBERSHIP & ACCOUNT CONTROLS ── */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>

                {/* Atelier Membership Card */}
                <div style={{
                  backgroundColor: '#FFFFFF', borderRadius: 20,
                  border: '1px solid rgba(13,20,27,0.08)', padding: '22px 24px',
                  boxShadow: '0 4px 16px rgba(13,20,27,0.04)'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                    <ShieldCheck size={18} color="#C4A15B" />
                    <h3 style={{ fontSize: '0.98rem', fontWeight: 700, color: '#0D141B', margin: 0 }}>
                      Traveler Account Summary
                    </h3>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div style={{
                      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                      padding: '10px 14px', borderRadius: 12, backgroundColor: 'rgba(13,20,27,0.03)'
                    }}>
                      <span style={{ fontSize: '0.78rem', color: '#6b7280', fontWeight: 500 }}>Account Type</span>
                      <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#0D141B' }}>VoyageIQ Traveler</span>
                    </div>

                    <div style={{
                      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                      padding: '10px 14px', borderRadius: 12, backgroundColor: 'rgba(13,20,27,0.03)'
                    }}>
                      <span style={{ fontSize: '0.78rem', color: '#6b7280', fontWeight: 500 }}>Preferences Vault</span>
                      <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#059669' }}>100% Private & Encrypted</span>
                    </div>

                    <div style={{
                      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                      padding: '10px 14px', borderRadius: 12, backgroundColor: 'rgba(13,20,27,0.03)'
                    }}>
                      <span style={{ fontSize: '0.78rem', color: '#6b7280', fontWeight: 500 }}>Trip Planning</span>
                      <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#0D141B' }}>Personalized Matching</span>
                    </div>
                  </div>
                </div>

                {/* Account & Session Controls Card */}
                <div style={{
                  backgroundColor: '#FFFFFF', borderRadius: 20,
                  border: '1px solid rgba(13,20,27,0.08)', padding: '22px 24px',
                  boxShadow: '0 4px 16px rgba(13,20,27,0.04)'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                    <Settings size={18} color="#0D141B" />
                    <h3 style={{ fontSize: '0.98rem', fontWeight: 700, color: '#0D141B', margin: 0 }}>
                      Account Management
                    </h3>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    {/* Sign Out Section */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                      <div>
                        <p style={{ margin: 0, fontSize: '0.84rem', fontWeight: 700, color: '#0D141B' }}>Sign Out</p>
                        <p style={{ margin: '2px 0 0', fontSize: '0.74rem', color: '#6b7280' }}>
                          End your session on this device.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowSignOutModal(true)}
                        style={{
                          display: 'inline-flex', alignItems: 'center', gap: 6,
                          padding: '7px 14px', borderRadius: 9999,
                          backgroundColor: '#0D141B', color: '#F2EBE4',
                          border: 'none', fontSize: '0.76rem', fontWeight: 700,
                          cursor: 'pointer', fontFamily: 'inherit',
                          boxShadow: '0 2px 8px rgba(13,20,27,0.15)',
                          transition: 'all 0.16s ease'
                        }}
                      >
                        <LogOut size={13} />
                        <span>Sign Out</span>
                      </button>
                    </div>

                    <div style={{ height: 1, backgroundColor: 'rgba(13,20,27,0.07)' }} />

                    {/* Delete Account (Red styled, without typing "Danger Zone") */}
                    <div style={{
                      display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
                      padding: '12px 16px', borderRadius: 14,
                      backgroundColor: 'rgba(239,68,68,0.06)',
                      border: '1px solid rgba(239,68,68,0.2)'
                    }}>
                      <div>
                        <p style={{ margin: 0, fontSize: '0.84rem', fontWeight: 700, color: '#dc2626' }}>
                          Delete Account
                        </p>
                        <p style={{ margin: '2px 0 0', fontSize: '0.74rem', color: '#991b1b' }}>
                          Permanently erase account and travel data.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteError('');
                          setShowDeleteModal(true);
                        }}
                        style={{
                          display: 'inline-flex', alignItems: 'center', gap: 6,
                          padding: '7px 15px', borderRadius: 9999,
                          backgroundColor: '#dc2626', color: '#FFFFFF',
                          border: 'none',
                          fontSize: '0.76rem', fontWeight: 700,
                          cursor: 'pointer', fontFamily: 'inherit',
                          boxShadow: '0 2px 8px rgba(220,38,38,0.25)',
                          transition: 'all 0.16s ease'
                        }}
                        onMouseEnter={e => e.currentTarget.style.backgroundColor = '#b91c1c'}
                        onMouseLeave={e => e.currentTarget.style.backgroundColor = '#dc2626'}
                      >
                        <Trash2 size={13} />
                        <span>Delete Account</span>
                      </button>
                    </div>
                  </div>
                </div>

              </div>

            </div>
          )}

        </div>
      </div>

      {/* ── SIGN OUT CONFIRMATION MODAL ── */}
      {showSignOutModal && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 9999,
          backgroundColor: 'rgba(13,20,27,0.65)', backdropFilter: 'blur(5px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20
        }}>
          <div style={{
            backgroundColor: '#FFFFFF', borderRadius: 22, maxWidth: 440, width: '100%',
            padding: '28px 28px 24px', boxShadow: '0 20px 50px rgba(0,0,0,0.25)',
            position: 'relative'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
              <div style={{
                width: 44, height: 44, borderRadius: 12,
                backgroundColor: 'rgba(13,20,27,0.06)',
                display: 'flex', alignItems: 'center', justifyContent: 'center'
              }}>
                <LogOut size={20} color="#0D141B" />
              </div>
              <div>
                <h3 style={{ fontSize: '1.2rem', fontWeight: 700, color: '#0D141B', margin: 0 }}>
                  Sign Out of VoyageIQ?
                </h3>
                <p style={{ margin: '2px 0 0', fontSize: '0.78rem', color: '#6b7280' }}>
                  {profile?.email || user?.email}
                </p>
              </div>
            </div>

            <p style={{ fontSize: '0.86rem', color: '#4b5563', lineHeight: 1.5, margin: '0 0 24px' }}>
              You will need to enter your email and password the next time you access your bespoke itineraries and curator proposals.
            </p>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button
                type="button"
                onClick={() => setShowSignOutModal(false)}
                style={{
                  padding: '9px 18px', borderRadius: 9999,
                  backgroundColor: 'transparent', border: '1px solid rgba(13,20,27,0.18)',
                  color: '#0D141B', fontSize: '0.82rem', fontWeight: 600,
                  cursor: 'pointer', fontFamily: 'inherit'
                }}
              >
                Stay Signed In
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowSignOutModal(false);
                  logout();
                  navigate('/login');
                }}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6,
                  padding: '9px 20px', borderRadius: 9999,
                  backgroundColor: '#0D141B', color: '#F2EBE4', border: 'none',
                  fontSize: '0.82rem', fontWeight: 700,
                  cursor: 'pointer', fontFamily: 'inherit',
                  boxShadow: '0 4px 14px rgba(13,20,27,0.2)'
                }}
              >
                <LogOut size={14} />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── DELETE ACCOUNT CONFIRMATION MODAL ── */}
      {showDeleteModal && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 9999,
          backgroundColor: 'rgba(13,20,27,0.7)', backdropFilter: 'blur(6px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20
        }}>
          <div style={{
            backgroundColor: '#FFFFFF', borderRadius: 22, maxWidth: 440, width: '100%',
            padding: '28px 28px 24px', boxShadow: '0 24px 60px rgba(0,0,0,0.3)',
            position: 'relative'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 14 }}>
              <div style={{
                width: 46, height: 46, borderRadius: 12,
                backgroundColor: '#fee2e2', color: '#dc2626',
                display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
              }}>
                <AlertTriangle size={22} />
              </div>
              <div>
                <h3 style={{ fontSize: '1.2rem', fontWeight: 800, color: '#dc2626', margin: 0, letterSpacing: '-0.02em' }}>
                  Permanently Delete Account?
                </h3>
                <p style={{ margin: '2px 0 0', fontSize: '0.78rem', color: '#6b7280' }}>
                  Irreversible action · {profile?.email || user?.email}
                </p>
              </div>
            </div>

            <p style={{ fontSize: '0.86rem', color: '#374151', lineHeight: 1.55, margin: '0 0 22px' }}>
              Are you sure you want to permanently delete your VoyageIQ account? All your personal travel preferences, saved trips, custom quotes, and itinerary history will be removed. This action cannot be undone.
            </p>

            {deleteError && (
              <div style={{
                marginBottom: 16, padding: '10px 14px', borderRadius: 10,
                backgroundColor: '#fee2e2', border: '1px solid #fca5a5',
                color: '#b91c1c', fontSize: '0.8rem'
              }}>
                {deleteError}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button
                type="button"
                disabled={deletingAccount}
                onClick={() => {
                  setShowDeleteModal(false);
                  setDeleteError('');
                }}
                style={{
                  padding: '9px 18px', borderRadius: 9999,
                  backgroundColor: 'transparent', border: '1px solid rgba(13,20,27,0.18)',
                  color: '#0D141B', fontSize: '0.82rem', fontWeight: 600,
                  cursor: 'pointer', fontFamily: 'inherit'
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingAccount}
                onClick={handleDeleteAccount}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6,
                  padding: '9px 20px', borderRadius: 9999,
                  backgroundColor: '#dc2626', color: '#FFFFFF', border: 'none',
                  fontSize: '0.82rem', fontWeight: 700,
                  cursor: deletingAccount ? 'not-allowed' : 'pointer',
                  fontFamily: 'inherit',
                  boxShadow: '0 4px 14px rgba(220,38,38,0.3)',
                  transition: 'all 0.16s ease'
                }}
              >
                {deletingAccount ? <Spinner size={14} color="#FFFFFF" /> : <Trash2 size={14} />}
                <span>{deletingAccount ? 'Deleting Account...' : 'Delete My Account'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

    </PageShell>
  );
}

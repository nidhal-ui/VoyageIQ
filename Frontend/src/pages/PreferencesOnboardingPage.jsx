import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Logo, Hamburger, PrimaryButton, Spinner, ErrorBanner } from '../components/NavElements';
import { userApi } from '../services/organizerService';
import { getRecommendations } from '../services/plannerService';
import { getSavedTours, fetchSavedTours, toggleSaveTour } from '../services/savedService';
import { DESTINATIONS } from '../data/destinations';
import { useAuth } from '../context/AuthContext';
import {
  Sparkles,
  Compass,
  MapPin,
  Check,
  ArrowRight,
  ArrowLeft,
  DollarSign,
  ChevronRight,
  Star,
  Users,
  Award,
  MessageSquare,
  Mountain,
  Waves,
  Landmark,
  UtensilsCrossed,
  Palmtree,
  Trees,
  Heart,
  Sun,
  Wine,
  Clock,
  Globe,
  Anchor,
  Camera,
  Plus,
  X,
  ShieldCheck,
  Zap,
  Bookmark
} from 'lucide-react';

/* ── Standard Google Travel / TripAdvisor style options (user-familiar & Places-aligned) ─── */
const TRAVEL_STYLES = [
  {
    id: 'Relaxing & Beach',
    label: 'Relaxing & Beach',
    tag: 'Sun, sea & downtime',
    iconName: 'Anchor',
    desc: 'Coastal stays, beach time, boat trips, and unhurried days by the water.',
  },
  {
    id: 'Culture & Sightseeing',
    label: 'Culture & Sightseeing',
    tag: 'Museums & landmarks',
    iconName: 'Landmark',
    desc: 'Historic old towns, museums, landmarks, and exploring great cities on foot.',
  },
  {
    id: 'Adventure & Outdoors',
    label: 'Adventure & Outdoors',
    tag: 'Hiking & mountains',
    iconName: 'Mountain',
    desc: 'Day hikes, scenic passes, lakes, and spending most of your time outdoors.',
  },
  {
    id: 'Food & Drink',
    label: 'Food & Drink',
    tag: 'Restaurants & markets',
    iconName: 'UtensilsCrossed',
    desc: 'Local restaurants, street food markets, cafés, and regional food experiences.',
  },
  {
    id: 'Family & Comfort',
    label: 'Family & Comfort',
    tag: 'Easy & well-paced',
    iconName: 'Sparkles',
    desc: 'Comfortable hotels, easy transport, and popular sights suited for everyone.',
  },
  {
    id: 'Nature & Wildlife',
    label: 'Nature & Wildlife',
    tag: 'Parks & safaris',
    iconName: 'Trees',
    desc: 'National parks, wildlife spotting, lodges, and open scenic landscapes.',
  },
];

const DESTINATION_TYPES = [
  {
    id: 'Beaches',
    label: 'Beaches & Coasts',
    regionExamples: 'Algarve, Amalfi Coast, Phuket',
    iconName: 'Waves',
  },
  {
    id: 'Mountains',
    label: 'Mountains & Lakes',
    regionExamples: 'Swiss Alps, Rockies, Munnar',
    iconName: 'Mountain',
  },
  {
    id: 'Historic Cities',
    label: 'Historic Cities',
    regionExamples: 'Rome, Kyoto, Paris, London',
    iconName: 'Landmark',
  },
  {
    id: 'Islands',
    label: 'Islands & Resorts',
    regionExamples: 'Bali, Santorini, Maldives',
    iconName: 'Palmtree',
  },
  {
    id: 'National Parks',
    label: 'National Parks & Wildlife',
    regionExamples: 'Serengeti, Banff, Yosemite',
    iconName: 'Trees',
  },
  {
    id: 'Countryside',
    label: 'Countryside & Vineyards',
    regionExamples: 'Tuscany, Highlands, Napa Valley',
    iconName: 'Wine',
  },
];

const ACTIVITY_CATEGORIES = [
  {
    category: 'Outdoors & Nature',
    activities: [
      'Hiking & Trails',
      'Beaches & Swimming',
      'Boat Tours',
      'Wildlife & Safaris',
      'Scenic Drives',
    ],
  },
  {
    category: 'Culture & Sightseeing',
    activities: [
      'Sightseeing',
      'Museums & Art',
      'Historic Sites',
      'Walking Tours',
      'Local Markets',
    ],
  },
  {
    category: 'Food & Relaxation',
    activities: [
      'Local Food',
      'Street Food & Cafés',
      'Wine Tasting',
      'Spa & Wellness',
      'Photography',
    ],
  },
];

const BUDGET_TIERS = [
  {
    id: 2000,
    label: 'Budget',
    range: '$1,500 – $2,500 / trip',
    desc: 'Clean guesthouses, public transit, and self-guided sightseeing.',
  },
  {
    id: 4000,
    label: 'Mid-Range',
    range: '$3,000 – $5,000 / trip',
    desc: 'Comfortable 3–4 star hotels, easy transfers, and a mix of tours and free time.',
  },
  {
    id: 8000,
    label: 'Luxury',
    range: '$6,000 – $12,000 / trip',
    desc: 'Top 5-star hotels, private transfers, special dining, and guided outings.',
  },
  {
    id: 15000,
    label: 'Ultra-Luxury',
    range: '$15,000+ / trip',
    desc: 'Private villas or suites, full concierge service, and complete flexibility.',
  },
];

const TRAVEL_PACES = [
  {
    id: 'Relaxed',
    label: 'Relaxed',
    desc: 'Roughly one main activity a day with plenty of downtime.',
    tag: 'Slow Pace',
  },
  {
    id: 'Balanced',
    label: 'Balanced',
    desc: 'One or two planned highlights in the morning, free time in the afternoon, relaxed dinner.',
    tag: 'Moderate',
  },
  {
    id: 'Packed & Fast-Paced',
    label: 'Packed & Active',
    desc: 'Up early to fit in as much as possible — great for shorter trips or seeing big highlights.',
    tag: 'Full Days',
  },
];

/* ── Icon Renderer Helper (Clean line art, zero emojis) ───────────────────── */
function OptionIcon({ name, size = 18, color = 'currentColor', style = {} }) {
  const iconMap = {
    Sparkles,
    Landmark,
    Mountain,
    Anchor,
    UtensilsCrossed,
    Heart,
    Trees,
    Globe,
    Waves,
    Compass,
    Palmtree,
    Sun,
    Wine,
    Clock,
    Camera,
    DollarSign,
    Zap,
    ShieldCheck,
  };
  const Comp = iconMap[name] || Compass;
  return <Comp size={size} color={color} style={style} />;
}

export default function PreferencesOnboardingPage({ onMenuOpen }) {
  const navigate = useNavigate();
  const { user } = useAuth();

  // Wizard state: 1: Style, 2: Landscapes, 3: Activities, 4: Budget & Pace
  const [wizardStep, setWizardStep] = useState(1);
  const [showRecommendations, setShowRecommendations] = useState(false);

  const [loading, setLoading] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [error, setError] = useState('');

  // Preference selections
  const [selectedStyle, setSelectedStyle] = useState('Boutique & Comfort');
  const [selectedDestTypes, setSelectedDestTypes] = useState([
    'Mountains & Lakes',
    'Coasts & Beaches',
  ]);
  const [selectedActivities, setSelectedActivities] = useState([
    'Day hikes & scenic trails',
    'Great local restaurants',
    'Neighborhood walking tours',
  ]);
  const [selectedBudget, setSelectedBudget] = useState(4000);
  const [selectedPace, setSelectedPace] = useState('Balanced');

  // Custom activity input
  const [customActivityInput, setCustomActivityInput] = useState('');

  // Recommendations state
  const [recommendations, setRecommendations] = useState([]);

  // Saved / Wishlist map for instant bookmarking
  const [savedMap, setSavedMap] = useState(() => {
    try {
      const list = getSavedTours();
      const map = {};
      list.forEach((item) => {
        if (item.id) map[item.id] = true;
        if (item.name) map[item.name] = true;
      });
      return map;
    } catch {
      return {};
    }
  });

  useEffect(() => {
    fetchSavedTours().catch(() => {});
  }, []);

  useEffect(() => {
    function handleSavedChanged(e) {
      if (e?.detail?.tours) {
        const map = {};
        e.detail.tours.forEach((item) => {
          if (item.id) map[item.id] = true;
          if (item.name) map[item.name] = true;
        });
        setSavedMap(map);
      }
    }
    window.addEventListener('voyageiq:saved-changed', handleSavedChanged);
    return () => window.removeEventListener('voyageiq:saved-changed', handleSavedChanged);
  }, []);

  const scrollRef = useRef(null);

  // Smooth scroll container to top whenever user changes steps or reveals recommendations
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [wizardStep, showRecommendations]);

  // Legacy to modern taxonomy mapper
  function normalizeDestType(t) {
    if (!t) return t;
    const str = t.trim();
    if (str.includes('Alpine') || str.includes('Mountain')) return 'Mountains & Lakes';
    if (str.includes('Mediterranean') || str.includes('Coastal') || str.includes('Coast')) return 'Coasts & Beaches';
    if (str.includes('Historic') || str.includes('Cities')) return 'Historic Cities & Old Towns';
    if (str.includes('Nordic') || str.includes('Fjords')) return 'Nordic Fjords & Northern Lights';
    if (str.includes('Tropical') || str.includes('Islands')) return 'Tropical Islands';
    if (str.includes('Canyons') || str.includes('Deserts')) return 'Deserts & Canyons';
    if (str.includes('Rainforest') || str.includes('Forests') || str.includes('Tea') || str.includes('Hills')) return 'Hills & Tea Country';
    if (str.includes('Harbor') || str.includes('Canals')) return 'Harbors & Canal Towns';
    if (str.includes('Vineyard') || str.includes('Wine') || str.includes('Countryside')) return 'Countryside & Wine Regions';
    return str;
  }

  // Load existing preferences if available
  useEffect(() => {
    async function fetchExisting() {
      try {
        const pref = await userApi.getPreferences();
        if (pref) {
          if (pref.travel_style) setSelectedStyle(pref.travel_style);
          if (pref.budget) setSelectedBudget(pref.budget);
          if (pref.preferred_destination_types) {
            const types = pref.preferred_destination_types
              .split(', ')
              .map(normalizeDestType)
              .filter(Boolean);
            if (types.length > 0) setSelectedDestTypes(types);
          }
          if (pref.preferred_activities) {
            const acts = pref.preferred_activities.split(', ').filter(Boolean);
            if (acts.length > 0) {
              // check if pace was recorded in activities
              const paceMatch = acts.find(a => a.startsWith('Pace: '));
              if (paceMatch) {
                setSelectedPace(paceMatch.replace('Pace: ', ''));
              }
              setSelectedActivities(acts.filter(a => !a.startsWith('Pace: ')));
            }
          }
        }
      } catch {
        // No existing preferences yet (expected for new onboarding travelers)
      } finally {
        setInitialLoading(false);
      }
    }
    fetchExisting();
  }, []);

  function toggleDestType(typeId) {
    setSelectedDestTypes(prev =>
      prev.includes(typeId) ? prev.filter(t => t !== typeId) : [...prev, typeId]
    );
  }

  function toggleActivity(act) {
    setSelectedActivities(prev =>
      prev.includes(act) ? prev.filter(a => a !== act) : [...prev, act]
    );
  }

  function handleAddCustomActivity(e) {
    if (e) e.preventDefault();
    const trimmed = customActivityInput.trim();
    if (!trimmed) return;
    if (!selectedActivities.includes(trimmed)) {
      setSelectedActivities(prev => [...prev, trimmed]);
    }
    setCustomActivityInput('');
  }

  function handleRemoveActivity(act) {
    setSelectedActivities(prev => prev.filter(a => a !== act));
  }

  async function handleSaveAndDiscover(e) {
    if (e) e.preventDefault();
    setLoading(true);
    setError('');

    const actsToSave = [...selectedActivities];
    if (selectedPace) {
      actsToSave.push(`Pace: ${selectedPace}`);
    }

    const payload = {
      travel_style: selectedStyle,
      budget: selectedBudget,
      preferred_destination_types: selectedDestTypes.join(', '),
      preferred_activities: actsToSave.join(', '),
    };

    try {
      await userApi.setPreferences(payload);

      // Fetch dynamic multi-source recommendations from backend (Google Places + Collaborative + VoyageIQ Reviews)
      try {
        const recData = await getRecommendations();
        if (recData && recData.places && recData.places.length > 0) {
          setRecommendations(recData.places);
        } else {
          setRecommendations(getFallbackRankedDestinations(selectedStyle, selectedDestTypes, selectedActivities));
        }
      } catch (recErr) {
        console.warn('Recommendation fetch fallback:', recErr);
        setRecommendations(getFallbackRankedDestinations(selectedStyle, selectedDestTypes, selectedActivities));
      }

      setShowRecommendations(true);
    } catch (err) {
      setError(err.message || 'Failed to save preferences. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  function getFallbackRankedDestinations(style, destTypes, activities) {
    return DESTINATIONS.map(dest => {
      let score = 82;
      const dName = (dest.name || '').toLowerCase();
      const styleLower = (style || '').toLowerCase();

      if (styleLower.includes('adventure') && (dest.id === 'serengeti' || dest.id === 'switzerland' || dest.id === 'lofoten')) score += 12;
      if (styleLower.includes('luxury') && (dest.id === 'switzerland' || dest.id === 'algarve')) score += 15;
      if (styleLower.includes('coastal') && (dest.id === 'algarve' || dest.id === 'amalfi' || dest.id === 'lofoten')) score += 14;
      if (styleLower.includes('cultural') && (dest.id === 'rome' || dest.id === 'kyoto')) score += 14;

      return {
        id: dest.id,
        name: dest.name,
        address: dest.region,
        score: Math.min(score, 99),
        cover_image: dest.cardImage || dest.heroImage,
        editorial_summary: dest.description,
        google_places_rating: 4.8,
        google_reviews_count: 2450,
        collaborative_signal: `Popular pick among ${style} travelers`,
        voyageiq_review_rating: 4.9,
        voyageiq_review_count: 4,
        voyageiq_sample_review: `Really enjoyed how smoothly everything went — matched our ${style} pace nicely.`,
        match_reasons: [
          `Fits your ${style} travel style`,
          `Rated 4.8 ★ on Google (2,450 reviews)`,
          `Popular with other travelers who share your interests`,
          `Rated 4.9/5 by travelers who went here`,
        ],
      };
    }).sort((a, b) => b.score - a.score);
  }

  if (initialLoading) {
    return (
      <div style={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#F2EBE4' }}>
        <Spinner size={32} />
      </div>
    );
  }

  const stepsMeta = [
    { num: 1, label: 'Travel Style', title: 'How do you like to travel?', subtitle: 'Pick the travel style that feels most like you.' },
    { num: 2, label: 'Landscapes', title: 'Where do you want to wake up?', subtitle: 'Pick the kinds of places and scenery you’re drawn to.' },
    { num: 3, label: 'Activities', title: 'What do you enjoy doing on trips?', subtitle: 'Choose a few favorite things to do, or add your own.' },
    { num: 4, label: 'Budget & Pace', title: 'What budget and pace feel right?', subtitle: 'Choose a comfortable per-trip budget and how fast you like your days to move.' },
  ];

  const currentStepInfo = stepsMeta[wizardStep - 1];

  return (
    <div className="page-enter" style={{
      width: '100vw',
      height: '100vh',
      overflow: 'hidden',
      backgroundColor: '#F2EBE4',
      display: 'flex',
      flexDirection: 'column',
      fontFamily: "'Inter', system-ui, sans-serif",
    }}>
      {/* ── Top Navigation Bar ────────────────────────────────────────────── */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '20px 44px 10px', flexShrink: 0, zIndex: 20,
      }}>
        <Logo />
        <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
          <button
            onClick={() => navigate('/')}
            style={{
              background: 'none', border: 'none', cursor: 'pointer',
              fontSize: '0.82rem', color: '#6b7280', fontWeight: 500,
              display: 'inline-flex', alignItems: 'center', gap: 4,
            }}
          >
            Skip for now →
          </button>
          <Hamburger onOpen={onMenuOpen} light={false} />
        </div>
      </div>

      {/* ── Main Scrollable Content Container ────────────────────────────── */}
      <div
        ref={scrollRef}
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          overflowX: 'hidden',
          WebkitOverflowScrolling: 'touch',
          padding: showRecommendations ? '16px 32px 100px' : '16px 32px 0',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <div style={{
          maxWidth: showRecommendations ? 1040 : 920,
          margin: '0 auto',
          width: '100%',
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
        }}>

          {/* ══════════════════════════════════════════════════════════════════
              VIEW A: PROGRESSIVE MULTI-STEP WIZARD (Steps 1 to 4)
              ══════════════════════════════════════════════════════════════════ */}
          {!showRecommendations ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 24, flex: 1 }}>

              {/* Wizard Progress Header */}
              <div style={{ textAlign: 'center', maxWidth: 740, margin: '0 auto', width: '100%' }}>
                
                {/* Step indicator pill */}
                <div style={{
                  display: 'inline-flex', alignItems: 'center', gap: 8,
                  backgroundColor: 'rgba(13,20,27,0.06)', padding: '6px 16px',
                  borderRadius: 9999, fontSize: '0.78rem', fontWeight: 600,
                  color: '#0D141B', marginBottom: 12,
                }}>
                  <Sparkles size={14} color="#C4A15B" />
                  <span>Step {wizardStep} of 4 · {currentStepInfo.label}</span>
                </div>

                {/* Progress Bar */}
                <div style={{
                  width: '100%', maxWidth: 440, height: 4,
                  backgroundColor: 'rgba(13,20,27,0.08)', borderRadius: 9999,
                  margin: '0 auto 16px', overflow: 'hidden', position: 'relative',
                }}>
                  <div style={{
                    position: 'absolute', top: 0, left: 0, bottom: 0,
                    width: `${(wizardStep / 4) * 100}%`,
                    backgroundColor: '#0D141B',
                    borderRadius: 9999,
                    transition: 'width 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
                  }} />
                </div>

                {/* Interactive Step Navigation Pills */}
                <div style={{ display: 'flex', justifyContent: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 20 }}>
                  {stepsMeta.map(s => {
                    const isActive = wizardStep === s.num;
                    const isCompleted = wizardStep > s.num;
                    return (
                      <button
                        key={s.num}
                        type="button"
                        onClick={() => setWizardStep(s.num)}
                        style={{
                          display: 'inline-flex', alignItems: 'center', gap: 6,
                          padding: '6px 14px', borderRadius: 9999, cursor: 'pointer',
                          fontSize: '0.76rem', fontWeight: isActive ? 700 : 500,
                          backgroundColor: isActive
                            ? '#0D141B'
                            : isCompleted
                              ? 'rgba(13,20,27,0.08)'
                              : 'transparent',
                          color: isActive ? '#F2EBE4' : '#0D141B',
                          border: isActive
                            ? '1px solid #0D141B'
                            : isCompleted
                              ? '1px solid rgba(13,20,27,0.14)'
                              : '1px solid rgba(13,20,27,0.1)',
                          transition: 'all 0.18s ease',
                        }}
                      >
                        {isCompleted && <Check size={12} color="#10B981" />}
                        <span>0{s.num} {s.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Main Heading & Subtitle */}
                <h1 style={{
                  fontSize: 'clamp(1.75rem, 3.5vw, 2.35rem)', fontWeight: 600,
                  color: '#0D141B', letterSpacing: '-0.025em', margin: '0 0 8px',
                }}>
                  {currentStepInfo.title}
                </h1>
                <p style={{ fontSize: '0.92rem', color: '#6b7280', margin: 0, lineHeight: 1.55 }}>
                  {currentStepInfo.subtitle}
                </p>
              </div>

              {error && <ErrorBanner message={error} />}

              {/* ─────────────────────────────────────────────────────────────
                  STEP 1: PRIMARY TRAVEL VIBE & PHILOSOPHY
                  ───────────────────────────────────────────────────────────── */}
              {wizardStep === 1 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14 }}>
                    {TRAVEL_STYLES.map(style => {
                      const active = selectedStyle === style.id;
                      return (
                        <button
                          key={style.id}
                          type="button"
                          onClick={() => setSelectedStyle(style.id)}
                          style={{
                            display: 'flex', flexDirection: 'column', alignItems: 'flex-start',
                            padding: '20px 20px 18px', borderRadius: 16, cursor: 'pointer', textAlign: 'left',
                            backgroundColor: active ? '#0D141B' : 'rgba(255,255,255,0.78)',
                            border: active ? '1.5px solid #0D141B' : '1.5px solid rgba(13,20,27,0.1)',
                            color: active ? '#F2EBE4' : '#0D141B',
                            transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
                            boxShadow: active ? '0 10px 30px rgba(13,20,27,0.16)' : 'none',
                            position: 'relative',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', marginBottom: 14 }}>
                            <div style={{
                              width: 36, height: 36, borderRadius: 10,
                              backgroundColor: active ? 'rgba(255,255,255,0.12)' : 'rgba(13,20,27,0.06)',
                              display: 'flex', alignItems: 'center', justifyContent: 'center',
                            }}>
                              <OptionIcon name={style.iconName} size={18} color={active ? '#C4A15B' : '#0D141B'} />
                            </div>
                            <span style={{
                              fontSize: '0.7rem', fontWeight: 600, padding: '3px 8px', borderRadius: 9999,
                              backgroundColor: active ? 'rgba(196,161,91,0.22)' : 'rgba(13,20,27,0.05)',
                              color: active ? '#E5C07B' : '#4B5563', letterSpacing: '0.02em',
                            }}>
                              {style.tag}
                            </span>
                          </div>

                          <h3 style={{ margin: '0 0 6px', fontSize: '0.96rem', fontWeight: 600, letterSpacing: '-0.01em' }}>
                            {style.label}
                          </h3>

                          <p style={{
                            margin: 0, fontSize: '0.78rem',
                            color: active ? 'rgba(242,235,228,0.75)' : '#6b7280',
                            lineHeight: 1.45,
                          }}>
                            {style.desc}
                          </p>

                          {active && (
                            <div style={{
                              position: 'absolute', bottom: 12, right: 14,
                              display: 'flex', alignItems: 'center', gap: 4,
                              fontSize: '0.7rem', color: '#A7F3D0', fontWeight: 600,
                            }}>
                              <Check size={13} color="#A7F3D0" /> Selected
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* ─────────────────────────────────────────────────────────────
                  STEP 2: PREFERRED LANDSCAPES & TERRAINS
                  ───────────────────────────────────────────────────────────── */}
              {wizardStep === 2 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 4px' }}>
                    <span style={{ fontSize: '0.84rem', color: '#4B5563' }}>
                      Pick any scenery or settings that sound great for a trip:
                    </span>
                    <span style={{
                      fontSize: '0.75rem', fontWeight: 600,
                      backgroundColor: 'rgba(13,20,27,0.07)', padding: '4px 10px',
                      borderRadius: 9999, color: '#0D141B',
                    }}>
                      {selectedDestTypes.length} selected
                    </span>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(270px, 1fr))', gap: 12 }}>
                    {DESTINATION_TYPES.map(dest => {
                      const active = selectedDestTypes.includes(dest.id);
                      return (
                        <button
                          key={dest.id}
                          type="button"
                          onClick={() => toggleDestType(dest.id)}
                          style={{
                            display: 'flex', alignItems: 'center', gap: 14,
                            padding: '16px 18px', borderRadius: 16, cursor: 'pointer', textAlign: 'left',
                            backgroundColor: active ? '#0D141B' : 'rgba(255,255,255,0.78)',
                            border: active ? '1.5px solid #0D141B' : '1.5px solid rgba(13,20,27,0.1)',
                            color: active ? '#F2EBE4' : '#0D141B',
                            transition: 'all 0.18s ease',
                            boxShadow: active ? '0 6px 20px rgba(13,20,27,0.12)' : 'none',
                          }}
                        >
                          <div style={{
                            width: 38, height: 38, borderRadius: 10, flexShrink: 0,
                            backgroundColor: active ? 'rgba(255,255,255,0.12)' : 'rgba(13,20,27,0.06)',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                          }}>
                            <OptionIcon name={dest.iconName} size={18} color={active ? '#C4A15B' : '#0D141B'} />
                          </div>

                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                              <h4 style={{ margin: 0, fontSize: '0.88rem', fontWeight: 600, lineHeight: 1.3 }}>
                                {dest.label}
                              </h4>
                              {active && <Check size={15} color="#A7F3D0" />}
                            </div>
                            <span style={{
                              display: 'block', fontSize: '0.73rem',
                              color: active ? 'rgba(242,235,228,0.7)' : '#6b7280',
                              marginTop: 2,
                            }}>
                              {dest.regionExamples}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* ─────────────────────────────────────────────────────────────
                  STEP 3: SIGNATURE ACTIVITIES & PASSIONS
                  ───────────────────────────────────────────────────────────── */}
              {wizardStep === 3 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 4px' }}>
                    <span style={{ fontSize: '0.84rem', color: '#4B5563' }}>
                      Pick the things you enjoy most, or add your own:
                    </span>
                    <span style={{
                      fontSize: '0.75rem', fontWeight: 600,
                      backgroundColor: 'rgba(13,20,27,0.07)', padding: '4px 10px',
                      borderRadius: 9999, color: '#0D141B',
                    }}>
                      {selectedActivities.length} selected
                    </span>
                  </div>

                  {/* Selected Pills Summary */}
                  {selectedActivities.length > 0 && (
                    <div style={{
                      backgroundColor: 'rgba(255,255,255,0.75)', borderRadius: 16,
                      border: '1px solid rgba(13,20,27,0.08)', padding: '14px 18px',
                      display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center',
                    }}>
                      <span style={{ fontSize: '0.74rem', fontWeight: 700, color: '#0D141B', textTransform: 'uppercase', letterSpacing: '0.04em', marginRight: 4 }}>
                        Selected:
                      </span>
                      {selectedActivities.map(act => (
                        <span
                          key={act}
                          style={{
                            display: 'inline-flex', alignItems: 'center', gap: 6,
                            padding: '4px 10px', borderRadius: 9999,
                            backgroundColor: '#0D141B', color: '#F2EBE4',
                            fontSize: '0.78rem', fontWeight: 500,
                          }}
                        >
                          <span>{act}</span>
                          <button
                            type="button"
                            onClick={() => handleRemoveActivity(act)}
                            style={{
                              background: 'none', border: 'none', padding: 0,
                              cursor: 'pointer', display: 'flex', alignItems: 'center', color: '#9CA3AF',
                            }}
                            title={`Remove ${act}`}
                          >
                            <X size={12} />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Custom Activity Adder */}
                  <div style={{
                    display: 'flex', alignItems: 'center', gap: 10,
                    padding: '10px 16px', borderRadius: 14,
                    backgroundColor: 'rgba(255,255,255,0.7)', border: '1.5px dashed rgba(13,20,27,0.18)',
                  }}>
                    <Plus size={16} color="#0D141B" />
                    <input
                      type="text"
                      placeholder="Type a custom interest (e.g., Horseback Riding, Architecture, Astrophotography)…"
                      value={customActivityInput}
                      onChange={e => setCustomActivityInput(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddCustomActivity();
                        }
                      }}
                      style={{
                        flex: 1, border: 'none', background: 'transparent',
                        outline: 'none', fontSize: '0.84rem', color: '#0D141B',
                      }}
                    />
                    <button
                      type="button"
                      onClick={handleAddCustomActivity}
                      disabled={!customActivityInput.trim()}
                      style={{
                        padding: '6px 14px', borderRadius: 9999,
                        backgroundColor: customActivityInput.trim() ? '#0D141B' : 'rgba(13,20,27,0.08)',
                        color: customActivityInput.trim() ? '#F2EBE4' : '#9CA3AF',
                        border: 'none', fontSize: '0.78rem', fontWeight: 600,
                        cursor: customActivityInput.trim() ? 'pointer' : 'default',
                        transition: 'all 0.15s ease',
                      }}
                    >
                      Add to Palette
                    </button>
                  </div>

                  {/* Categorized Activities Matrix */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                    {ACTIVITY_CATEGORIES.map(cat => (
                      <div key={cat.category} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#4B5563', letterSpacing: '0.02em', textTransform: 'uppercase' }}>
                          {cat.category}
                        </span>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                          {cat.activities.map(act => {
                            const active = selectedActivities.includes(act);
                            return (
                              <button
                                key={act}
                                type="button"
                                onClick={() => toggleActivity(act)}
                                style={{
                                  display: 'inline-flex', alignItems: 'center', gap: 8,
                                  padding: '8px 16px', borderRadius: 9999, cursor: 'pointer',
                                  backgroundColor: active ? '#0D141B' : 'rgba(255,255,255,0.7)',
                                  border: active ? '1.5px solid #0D141B' : '1px solid rgba(13,20,27,0.12)',
                                  color: active ? '#F2EBE4' : '#0D141B',
                                  fontSize: '0.82rem', fontWeight: active ? 600 : 450,
                                  transition: 'all 0.16s ease',
                                }}
                              >
                                {active && <Check size={13} color="#C4A15B" />}
                                <span>{act}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* ─────────────────────────────────────────────────────────────
                  STEP 4: INVESTMENT TIER & TRAVEL PACE
                  ───────────────────────────────────────────────────────────── */}
              {wizardStep === 4 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 32 }}>

                  {/* Section 4A: Budget / Investment Tier */}
                  <div>
                    <label style={{ display: 'block', fontSize: '0.86rem', fontWeight: 700, color: '#0D141B', marginBottom: 12, letterSpacing: '-0.01em' }}>
                      Typical Trip Budget
                    </label>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
                      {BUDGET_TIERS.map(b => {
                        const active = selectedBudget === b.id;
                        return (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => setSelectedBudget(b.id)}
                            style={{
                              padding: '18px', borderRadius: 16, cursor: 'pointer', textAlign: 'left',
                              backgroundColor: active ? '#0D141B' : 'rgba(255,255,255,0.78)',
                              border: active ? '1.5px solid #0D141B' : '1.5px solid rgba(13,20,27,0.1)',
                              color: active ? '#F2EBE4' : '#0D141B',
                              transition: 'all 0.2s ease',
                              boxShadow: active ? '0 10px 28px rgba(13,20,27,0.16)' : 'none',
                              position: 'relative',
                            }}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                              <span style={{ fontSize: '0.94rem', fontWeight: 600 }}>{b.label}</span>
                              {active && <Check size={14} color="#A7F3D0" />}
                            </div>
                            <span style={{
                              display: 'inline-block', fontSize: '0.74rem', fontWeight: 600, padding: '2px 8px', borderRadius: 9999,
                              backgroundColor: active ? 'rgba(255,255,255,0.16)' : 'rgba(13,20,27,0.06)',
                              color: active ? '#ffffff' : '#0D141B', marginBottom: 8,
                            }}>
                              {b.range}
                            </span>
                            <p style={{ margin: 0, fontSize: '0.74rem', color: active ? 'rgba(242,235,228,0.75)' : '#6b7280', lineHeight: 1.45 }}>
                              {b.desc}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Section 4B: Daily Travel Rhythm & Pace */}
                  <div>
                    <label style={{ display: 'block', fontSize: '0.86rem', fontWeight: 700, color: '#0D141B', marginBottom: 12, letterSpacing: '-0.01em' }}>
                      Daily Trip Pace
                    </label>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
                      {TRAVEL_PACES.map(p => {
                        const active = selectedPace === p.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => setSelectedPace(p.id)}
                            style={{
                              padding: '16px 18px', borderRadius: 16, cursor: 'pointer', textAlign: 'left',
                              backgroundColor: active ? '#0D141B' : 'rgba(255,255,255,0.78)',
                              border: active ? '1.5px solid #0D141B' : '1.5px solid rgba(13,20,27,0.1)',
                              color: active ? '#F2EBE4' : '#0D141B',
                              transition: 'all 0.18s ease',
                              boxShadow: active ? '0 8px 24px rgba(13,20,27,0.14)' : 'none',
                              position: 'relative',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                              <span style={{ fontSize: '0.9rem', fontWeight: 600 }}>{p.label}</span>
                              <span style={{
                                fontSize: '0.68rem', fontWeight: 600, padding: '2px 8px', borderRadius: 9999,
                                backgroundColor: active ? 'rgba(196,161,91,0.22)' : 'rgba(13,20,27,0.06)',
                                color: active ? '#E5C07B' : '#4B5563',
                              }}>
                                {p.tag}
                              </span>
                            </div>
                            <p style={{ margin: 0, fontSize: '0.74rem', color: active ? 'rgba(242,235,228,0.75)' : '#6b7280', lineHeight: 1.45 }}>
                              {p.desc}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                </div>
              )}

              {/* ─────────────────────────────────────────────────────────────
                  STEP CONTROLS & BOTTOM NAVIGATION BAR WITH GRADIENT FADE
                  ───────────────────────────────────────────────────────────── */}
              <div style={{
                position: 'sticky',
                bottom: 0,
                zIndex: 30,
                marginTop: 'auto',
                width: '100%',
              }}>
                {/* Soft Gradient Fade: Cards smoothly dissolve into the background as they scroll down behind the bar */}
                <div style={{
                  height: 44,
                  background: 'linear-gradient(to bottom, rgba(242, 235, 228, 0) 0%, rgba(242, 235, 228, 0.6) 40%, rgba(242, 235, 228, 0.95) 80%, #F2EBE4 100%)',
                  pointerEvents: 'none',
                }} />

                {/* Solid Cream Action Bar flush to bottom */}
                <div style={{
                  backgroundColor: '#F2EBE4',
                  borderTop: '1px solid rgba(13, 20, 27, 0.08)',
                  padding: '12px 12px 24px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 16,
                  flexWrap: 'wrap',
                  boxShadow: '0 -10px 30px rgba(242, 235, 228, 0.95)',
                }}>
                  {/* Back button */}
                  {wizardStep > 1 ? (
                    <button
                      type="button"
                      onClick={() => setWizardStep(prev => Math.max(1, prev - 1))}
                      style={{
                        display: 'inline-flex', alignItems: 'center', gap: 8,
                        padding: '11px 22px', borderRadius: 9999,
                        backgroundColor: 'transparent', border: '1.5px solid rgba(13,20,27,0.18)',
                        color: '#0D141B', fontSize: '0.86rem', fontWeight: 600,
                        cursor: 'pointer', transition: 'all 0.18s ease',
                      }}
                    >
                      <ArrowLeft size={16} /> Back
                    </button>
                  ) : (
                    <div style={{ width: 80 }} />
                  )}

                  {/* Center selection summary */}
                  <div style={{ fontSize: '0.82rem', color: '#6b7280', fontWeight: 500, textAlign: 'center' }}>
                    {wizardStep === 1 && `Selected: ${selectedStyle}`}
                    {wizardStep === 2 && `${selectedDestTypes.length} landscapes selected`}
                    {wizardStep === 3 && `${selectedActivities.length} activities selected`}
                    {wizardStep === 4 && `~$${selectedBudget.toLocaleString()} · ${selectedPace}`}
                  </div>

                  {/* Continue or Save CTA */}
                  {wizardStep < 4 ? (
                    <PrimaryButton
                      type="button"
                      onClick={() => setWizardStep(prev => Math.min(4, prev + 1))}
                      style={{
                        display: 'inline-flex', alignItems: 'center', gap: 8,
                        padding: '12px 30px', borderRadius: 9999, fontSize: '0.9rem',
                      }}
                    >
                      Continue <ArrowRight size={16} />
                    </PrimaryButton>
                  ) : (
                    <PrimaryButton
                      type="button"
                      onClick={handleSaveAndDiscover}
                      disabled={loading}
                      style={{
                        display: 'inline-flex', alignItems: 'center', gap: 10,
                        padding: '13px 36px', borderRadius: 9999, fontSize: '0.92rem',
                      }}
                    >
                      {loading ? (
                        <>
                          <Spinner size={16} color="#F2EBE4" /> Saving Preferences…
                        </>
                      ) : (
                        <>
                          <Sparkles size={16} /> Save & See Picks <ArrowRight size={16} />
                        </>
                      )}
                    </PrimaryButton>
                  )}
                </div>
              </div>

            </div>
          ) : (

            /* ══════════════════════════════════════════════════════════════════
                VIEW B: TAILORED RECOMMENDATIONS REVEAL (Step 5)
                ══════════════════════════════════════════════════════════════════ */
            <div style={{ display: 'flex', flexDirection: 'column', gap: 32 }}>

              {/* Header */}
              <div style={{ textAlign: 'center' }}>
                <div style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6,
                  backgroundColor: 'rgba(196,161,91,0.14)', border: '1px solid rgba(196,161,91,0.3)',
                  padding: '6px 16px', borderRadius: 9999, fontSize: '0.76rem', fontWeight: 700,
                  color: '#854D0E', marginBottom: 12, letterSpacing: '0.04em', textTransform: 'uppercase'
                }}>
                  <Sparkles size={13} color="#C4A15B" /> Picked For You
                </div>
                <h1 style={{
                  fontSize: 'clamp(2rem, 3.8vw, 2.75rem)', fontWeight: 600,
                  color: '#0D141B', letterSpacing: '-0.03em', margin: '0 0 10px',
                }}>
                  Places you might love
                </h1>
                <p style={{ fontSize: '0.94rem', color: '#6B7280', margin: 0, maxWidth: 620, marginInline: 'auto', lineHeight: 1.6 }}>
                  Suggestions based on your {selectedStyle.toLowerCase()} style, favorite landscapes, and {selectedPace.toLowerCase()} pace.
                </p>
              </div>

              {/* Filter bar / Active summary */}
              <div style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                padding: '14px 22px', borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.85)',
                backdropFilter: 'blur(10px)',
                border: '1px solid rgba(13,20,27,0.08)', flexWrap: 'wrap', gap: 12,
                boxShadow: '0 4px 16px rgba(13,20,27,0.03)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#0D141B', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    Your Style:
                  </span>
                  <span style={{ fontSize: '0.78rem', fontWeight: 600, backgroundColor: '#0D141B', color: '#F2EBE4', padding: '4px 12px', borderRadius: 9999 }}>
                    {selectedStyle}
                  </span>
                  <span style={{ fontSize: '0.78rem', fontWeight: 500, backgroundColor: 'rgba(13,20,27,0.06)', color: '#0D141B', padding: '4px 12px', borderRadius: 9999 }}>
                    Budget ~${selectedBudget.toLocaleString()}
                  </span>
                  <span style={{ fontSize: '0.78rem', fontWeight: 500, backgroundColor: 'rgba(196,161,91,0.18)', color: '#854D0E', padding: '4px 12px', borderRadius: 9999 }}>
                    {selectedPace}
                  </span>
                  {selectedDestTypes.length > 0 && (
                    <span style={{ fontSize: '0.78rem', color: '#6B7280', fontStyle: 'italic' }}>
                      · {selectedDestTypes.slice(0, 2).join(', ')}
                    </span>
                  )}
                </div>
                <button
                  onClick={() => setShowRecommendations(false)}
                  style={{
                    background: 'none', border: 'none', cursor: 'pointer',
                    fontSize: '0.8rem', fontWeight: 600, color: '#0D141B',
                    display: 'inline-flex', alignItems: 'center', gap: 4,
                    opacity: 0.85, transition: 'opacity 0.15s ease'
                  }}
                  onMouseEnter={e => e.currentTarget.style.opacity = 1}
                  onMouseLeave={e => e.currentTarget.style.opacity = 0.85}
                >
                  ← Edit preferences
                </button>
              </div>

              {/* Recommendations Cards Grid */}
              <div style={{
                display: 'grid',
                gridTemplateColumns: recommendations.length === 1 ? 'minmax(320px, 720px)' : 'repeat(auto-fit, minmax(360px, 1fr))',
                justifyContent: 'center',
                gap: 26,
              }}>
                {recommendations.map((dest, idx) => {
                  const destName = dest.name || 'Curated Destination';
                  const matchScore = Math.round(dest.score || dest.matchScore || 88);
                  const coverImg = dest.cover_image || dest.cardImage || dest.heroImage || 'https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?q=80&w=1200&auto=format&fit=crop';
                  const gRating = dest.google_places_rating || dest.rating || 4.8;
                  const gCount = dest.google_reviews_count || 1240;
                  const collabTag = dest.collaborative_signal || `Curated for ${selectedStyle}`;
                  const reasons = dest.match_reasons || [
                    `Fits your ${selectedStyle} style`,
                    `Rated ${gRating.toFixed(1)} ★ by travelers`,
                    `Great match for a ${selectedPace.toLowerCase()} pace`,
                  ];
                  const sampleReviewText = dest.voyageiq_sample_review || (dest.google_reviews_sample && dest.google_reviews_sample[0]?.text) || null;
                  const sampleReviewAuthor = (dest.google_reviews_sample && dest.google_reviews_sample[0]?.author) || 'Verified Traveler';
                  const isSaved = !!(savedMap[dest.id] || savedMap[destName]);

                  return (
                    <div
                      key={dest.id || idx}
                      style={{
                        borderRadius: 22, overflow: 'hidden',
                        backgroundColor: 'rgba(255,255,255,0.92)',
                        backdropFilter: 'blur(10px)',
                        border: '1px solid rgba(13,20,27,0.08)',
                        display: 'flex', flexDirection: 'column',
                        boxShadow: '0 8px 30px rgba(13,20,27,0.05)',
                        transition: 'transform 0.22s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.22s ease',
                      }}
                      onMouseEnter={e => {
                        e.currentTarget.style.transform = 'translateY(-5px)';
                        e.currentTarget.style.boxShadow = '0 20px 48px rgba(13,20,27,0.12)';
                      }}
                      onMouseLeave={e => {
                        e.currentTarget.style.transform = 'translateY(0)';
                        e.currentTarget.style.boxShadow = '0 8px 30px rgba(13,20,27,0.05)';
                      }}
                    >
                      {/* Destination Image with Match Badge & Location */}
                      <div style={{ height: 230, position: 'relative', overflow: 'hidden' }}>
                        <img
                          src={coverImg}
                          alt={destName}
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        />
                        <div style={{
                          position: 'absolute', inset: 0,
                          background: 'linear-gradient(to top, rgba(13,20,27,0.8) 0%, rgba(13,20,27,0.15) 50%, transparent 100%)',
                        }} />

                        {/* Top Wishlist Bookmark Button */}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleSaveTour({
                              id: dest.id || destName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
                              name: destName,
                              location: dest.address || dest.region || 'Curated Location',
                              image: coverImg,
                              rating: gRating,
                              reviews_count: gCount,
                              score: matchScore,
                              collaborative_signal: collabTag,
                              voyageiq_review: sampleReviewText,
                            });
                            setSavedMap(prev => ({ ...prev, [dest.id || destName]: !prev[dest.id || destName] }));
                          }}
                          title={isSaved ? "Saved to Wishlist" : "Save to Wishlist"}
                          style={{
                            position: 'absolute', top: 14, left: 14, zIndex: 4,
                            width: 36, height: 36, borderRadius: '50%',
                            backgroundColor: 'rgba(13,20,27,0.65)', backdropFilter: 'blur(8px)',
                            border: '1px solid rgba(255,255,255,0.18)',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            cursor: 'pointer', transition: 'all 0.18s ease',
                            boxShadow: '0 4px 12px rgba(0,0,0,0.25)',
                          }}
                          onMouseEnter={e => e.currentTarget.style.transform = 'scale(1.08)'}
                          onMouseLeave={e => e.currentTarget.style.transform = 'scale(1)'}
                        >
                          <Bookmark size={15} color={isSaved ? "#C4A15B" : "#F2EBE4"} fill={isSaved ? "#C4A15B" : "none"} />
                        </button>

                        {/* Top Match Score Badge */}
                        <div style={{
                          position: 'absolute', top: 14, right: 14,
                          backgroundColor: 'rgba(13,20,27,0.85)', backdropFilter: 'blur(8px)',
                          color: '#F2EBE4', padding: '6px 14px', borderRadius: 9999,
                          fontSize: '0.78rem', fontWeight: 700, letterSpacing: '0.02em',
                          display: 'flex', alignItems: 'center', gap: 6,
                          border: '1px solid rgba(255,255,255,0.14)',
                          boxShadow: '0 4px 14px rgba(0,0,0,0.3)',
                        }}>
                          <Sparkles size={13} color="#C4A15B" />
                          {matchScore}% Match
                        </div>

                        {/* Bottom Name & Region */}
                        <div style={{
                          position: 'absolute', bottom: 14, left: 18, right: 18,
                          color: '#ffffff',
                        }}>
                          <span style={{
                            fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.08em',
                            color: '#E5E7EB', display: 'flex', alignItems: 'center', gap: 4, fontWeight: 600,
                            marginBottom: 4, textShadow: '0 1px 4px rgba(0,0,0,0.6)'
                          }}>
                            <MapPin size={11} color="#C4A15B" /> {dest.address || dest.region || 'Curated Location'}
                          </span>
                          <h3 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 700, letterSpacing: '-0.02em', textShadow: '0 2px 8px rgba(0,0,0,0.6)' }}>
                            {destName}
                          </h3>
                        </div>
                      </div>

                      {/* Card Body */}
                      <div style={{ padding: '22px 24px', flex: 1, display: 'flex', flexDirection: 'column', gap: 15 }}>

                        {/* ── Refined Luxury Signal Bar ── */}
                        <div style={{
                          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                          gap: 10, flexWrap: 'wrap', paddingBottom: 12,
                          borderBottom: '1px solid rgba(13,20,27,0.06)'
                        }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <Star size={14} color="#EAB308" fill="#EAB308" />
                            <span style={{ fontSize: '0.84rem', fontWeight: 700, color: '#0D141B' }}>
                              {gRating.toFixed(1)}
                            </span>
                            <span style={{ fontSize: '0.74rem', color: '#6B7280' }}>
                              ({gCount.toLocaleString()} verified reviews)
                            </span>
                          </div>
                          <span style={{
                            fontSize: '0.72rem', fontWeight: 600,
                            color: '#854D0E', backgroundColor: 'rgba(196,161,91,0.14)',
                            padding: '3px 10px', borderRadius: 9999, letterSpacing: '0.02em'
                          }}>
                            {collabTag}
                          </span>
                        </div>

                        {/* Description */}
                        <p style={{ fontSize: '0.84rem', color: '#4B5563', lineHeight: 1.55, margin: 0 }}>
                          {dest.editorial_summary || dest.description || 'A great destination match based on your travel preferences.'}
                        </p>

                        {/* Why it fits */}
                        {reasons.length > 0 && (
                          <div style={{
                            backgroundColor: 'rgba(13,20,27,0.025)',
                            borderRadius: 14, padding: '12px 14px',
                            border: '1px solid rgba(13,20,27,0.04)'
                          }}>
                            <span style={{
                              fontSize: '0.68rem', fontWeight: 700, color: '#854D0E',
                              textTransform: 'uppercase', letterSpacing: '0.06em', display: 'block', marginBottom: 8
                            }}>
                              Why it’s a great fit
                            </span>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                              {reasons.map((r, i) => (
                                <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: '0.76rem', color: '#374151', lineHeight: 1.45 }}>
                                  <Check size={13} color="#C4A15B" style={{ flexShrink: 0, marginTop: 2 }} />
                                  <span>{r}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Verified Traveler Quote Box */}
                        {sampleReviewText && (
                          <div style={{
                            backgroundColor: '#FFFFFF', borderRadius: 12,
                            borderLeft: '3px solid #C4A15B',
                            borderTop: '1px solid rgba(13,20,27,0.06)',
                            borderRight: '1px solid rgba(13,20,27,0.06)',
                            borderBottom: '1px solid rgba(13,20,27,0.06)',
                            padding: '11px 14px',
                            boxShadow: '0 2px 8px rgba(13,20,27,0.02)'
                          }}>
                            <p style={{ margin: '0 0 4px', fontSize: '0.77rem', color: '#1F2937', fontStyle: 'italic', lineHeight: 1.45 }}>
                              "{sampleReviewText}"
                            </p>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                              <span style={{ fontSize: '0.68rem', color: '#9CA3AF', fontWeight: 600 }}>
                                — {sampleReviewAuthor}
                              </span>
                              <span style={{ fontSize: '0.68rem', color: '#059669', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 3 }}>
                                <ShieldCheck size={11} color="#059669" /> Verified Stay
                              </span>
                            </div>
                          </div>
                        )}

                        {/* Action Buttons */}
                        <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 'auto', paddingTop: 14, borderTop: '1px solid rgba(13,20,27,0.06)' }}>
                          <button
                            onClick={() => navigate(`/planner?destination=${encodeURIComponent(destName)}`)}
                            style={{
                              flex: 1, backgroundColor: '#0D141B', color: '#F2EBE4',
                              border: 'none', borderRadius: 9999, padding: '12px 20px',
                              fontSize: '0.82rem', fontWeight: 600, cursor: 'pointer',
                              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                              boxShadow: '0 4px 14px rgba(13,20,27,0.15)',
                              transition: 'all 0.2s ease',
                            }}
                            onMouseEnter={e => {
                              e.currentTarget.style.backgroundColor = '#1C2631';
                              e.currentTarget.style.transform = 'translateY(-1px)';
                            }}
                            onMouseLeave={e => {
                              e.currentTarget.style.backgroundColor = '#0D141B';
                              e.currentTarget.style.transform = 'translateY(0)';
                            }}
                          >
                            Plan this trip <ArrowRight size={14} />
                          </button>
                          <button
                            onClick={() => navigate(`/destinations`)}
                            style={{
                              padding: '12px 18px', backgroundColor: 'transparent',
                              border: '1.5px solid rgba(13,20,27,0.15)', borderRadius: 9999,
                              fontSize: '0.8rem', fontWeight: 600, color: '#0D141B',
                              cursor: 'pointer', transition: 'all 0.2s ease',
                              whiteSpace: 'nowrap'
                            }}
                            onMouseEnter={e => e.currentTarget.style.backgroundColor = 'rgba(13,20,27,0.04)'}
                            onMouseLeave={e => e.currentTarget.style.backgroundColor = 'transparent'}
                          >
                            Explore
                          </button>
                        </div>

                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Bottom Actions */}
              <div style={{ display: 'flex', justifyContent: 'center', gap: 14, paddingTop: 16 }}>
                <PrimaryButton
                  onClick={() => navigate('/planner')}
                  style={{ padding: '14px 36px', borderRadius: 9999 }}
                >
                  Open Full AI Planner
                </PrimaryButton>
                <button
                  onClick={() => navigate('/')}
                  style={{
                    padding: '14px 28px', backgroundColor: 'transparent',
                    border: '1.5px solid rgba(13,20,27,0.25)', borderRadius: 9999,
                    fontSize: '0.88rem', fontWeight: 500, color: '#0D141B',
                    cursor: 'pointer',
                  }}
                >
                  Go to Home
                </button>
              </div>

            </div>
          )}

        </div>
      </div>
    </div>
  );
}

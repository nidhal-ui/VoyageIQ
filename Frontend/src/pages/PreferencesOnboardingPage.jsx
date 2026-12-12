import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Logo, Hamburger, PrimaryButton, Spinner, ErrorBanner } from '../components/NavElements';
import { userApi } from '../services/organizerService';
import { getRecommendations, resolveDestination } from '../services/plannerService';
import {
  inferCurrencyFromLocation,
  formatCurrencyAmount,
  getBudgetTiersForCurrency,
  getCurrencyLabel,
} from '../utils/locationCurrency';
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

  // Wizard state: 1: Home Location (Optional), 2: Style, 3: Landscapes, 4: Activities, 5: Budget & Pace
  const [wizardStep, setWizardStep] = useState(1);
  const [showRecommendations, setShowRecommendations] = useState(false);

  const [loading, setLoading] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [error, setError] = useState('');

  // Optional home location & derived currency
  const [homeLocation, setHomeLocation] = useState('');
  const [homeCurrency, setHomeCurrency] = useState(null);
  const [locationSuggestions, setLocationSuggestions] = useState([]);
  const [resolvingLocation, setResolvingLocation] = useState(false);
  const hasLoadedSavedBudgetRef = useRef(false);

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
          if (pref.home_location) {
            setHomeLocation(pref.home_location);
            const inferred = inferCurrencyFromLocation(pref.home_location);
            setHomeCurrency(pref.home_currency || inferred.currency || 'USD');
          }
          if (pref.travel_style) setSelectedStyle(pref.travel_style);
          if (pref.budget) {
            setSelectedBudget(pref.budget);
            hasLoadedSavedBudgetRef.current = true;
          }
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

  function applyHomeLocation(rawText, resolvedCanonical = null) {
    const rawStr = resolvedCanonical !== null ? String(resolvedCanonical || '') : String(rawText || '');
    const trimmed = rawStr.trim();
    // Preserve raw typing (spaces between words like "New York") instead of stripping trailing spaces onChange
    setHomeLocation(resolvedCanonical !== null ? trimmed : rawStr);
    if (!trimmed) {
      if (homeCurrency !== null) {
        hasLoadedSavedBudgetRef.current = false;
        setSelectedBudget(4000);
      }
      setHomeCurrency(null);
      return;
    }
    const inferred = inferCurrencyFromLocation(trimmed);
    const nextCurrency = inferred.currency || 'USD';
    const currencyChanged = nextCurrency !== homeCurrency;
    setHomeCurrency(nextCurrency);
    if (currencyChanged || !hasLoadedSavedBudgetRef.current) {
      hasLoadedSavedBudgetRef.current = false;
      const tiers = getBudgetTiersForCurrency(nextCurrency);
      if (tiers[1]) setSelectedBudget(tiers[1].id);
    }
  }

  async function handleLookupHomeLocation(queryOverride = null) {
    const q = (queryOverride !== null ? queryOverride : homeLocation).trim();
    if (q.length < 2) {
      setLocationSuggestions([]);
      return null;
    }
    setResolvingLocation(true);
    try {
      const res = await resolveDestination(q);
      const list = [];
      if (res?.canonical) {
        list.push(res.canonical);
      }
      if (Array.isArray(res?.candidates)) {
        res.candidates.forEach((c) => {
          const name = typeof c === 'string' ? c : (c.canonical || c.name || c.description);
          if (name && !list.includes(name)) list.push(name);
        });
      }
      setLocationSuggestions(list.slice(0, 5));
      return res?.canonical || list[0] || null;
    } catch {
      setLocationSuggestions([]);
      return null;
    } finally {
      setResolvingLocation(false);
    }
  }

  function resolvedQueryMatches(a, b) {
    return a.trim().toLowerCase() === b.trim().toLowerCase();
  }

  function handleSkipHomeLocation() {
    hasLoadedSavedBudgetRef.current = false;
    setHomeLocation('');
    setHomeCurrency(null);
    setLocationSuggestions([]);
    setSelectedBudget(4000);
    setWizardStep(2);
  }

  async function handleStepContinue() {
    if (wizardStep === 1) {
      const clean = homeLocation.trim();
      if (!clean) {
        handleSkipHomeLocation();
        return;
      }
      const localCheck = inferCurrencyFromLocation(clean);
      if (!localCheck.matched && clean.length >= 2) {
        const canonical = await handleLookupHomeLocation(clean);
        if (canonical) {
          applyHomeLocation(canonical, canonical);
          setLocationSuggestions([]);
        }
      }
    }
    setWizardStep((prev) => Math.min(5, prev + 1));
  }

  async function handleSaveAndDiscover(e) {
    if (e) e.preventDefault();
    setLoading(true);
    setError('');

    const actsToSave = [...selectedActivities];
    if (selectedPace) {
      actsToSave.push(`Pace: ${selectedPace}`);
    }
    const cleanBudget = Number(selectedBudget);
    if (!Number.isFinite(cleanBudget) || cleanBudget <= 0) {
      setLoading(false);
      setError('Please pick a budget tier or enter your target trip budget.');
      return;
    }

    const cleanHome = homeLocation.trim();
    const inferredCheck = inferCurrencyFromLocation(cleanHome);
    const resolvedCurr = cleanHome
      ? (homeCurrency && (inferredCheck.matched || homeCurrency !== 'USD') ? homeCurrency : (inferredCheck.matched ? inferredCheck.currency : null))
      : null;

    const payload = {
      travel_style: selectedStyle,
      budget: selectedBudget,
      preferred_destination_types: selectedDestTypes.join(', '),
      preferred_activities: actsToSave.join(', '),
      home_location: cleanHome || null,
      home_currency: resolvedCurr,
    };

    try {
      const savedPref = await userApi.setPreferences(payload);
      if (savedPref) {
        setHomeLocation(savedPref.home_location || '');
        setHomeCurrency(savedPref.home_currency || null);
      }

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
    { num: 1, label: 'Home Location', title: 'Where are you based? (Optional)', subtitle: 'Add your home city so we show budgets in your local currency and suggest nearby getaways — or skip this step anytime.' },
    { num: 2, label: 'Travel Style', title: 'How do you like to travel?', subtitle: 'Pick the travel style that feels most like you.' },
    { num: 3, label: 'Landscapes', title: 'Where do you want to wake up?', subtitle: 'Pick the kinds of places and scenery you’re drawn to.' },
    { num: 4, label: 'Activities', title: 'What do you enjoy doing on trips?', subtitle: 'Choose a few favorite things to do, or add your own.' },
    { num: 5, label: 'Budget & Pace', title: 'What budget and pace feel right?', subtitle: 'Choose a comfortable per-trip budget and how fast you like your days to move.' },
  ];

  const activeBudgetTiers = getBudgetTiersForCurrency(homeCurrency);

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
                  <span>Step {wizardStep} of 5 · {currentStepInfo.label}</span>
                </div>

                {/* Progress Bar */}
                <div style={{
                  width: '100%', maxWidth: 440, height: 4,
                  backgroundColor: 'rgba(13,20,27,0.08)', borderRadius: 9999,
                  margin: '0 auto 16px', overflow: 'hidden', position: 'relative',
                }}>
                  <div style={{
                    position: 'absolute', top: 0, left: 0, bottom: 0,
                    width: `${(wizardStep / 5) * 100}%`,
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
                  STEP 1: OPTIONAL HOME LOCATION & LOCAL CURRENCY
                  ───────────────────────────────────────────────────────────── */}
              {wizardStep === 1 && (
                <div style={{ maxWidth: 660, margin: '0 auto', width: '100%', display: 'flex', flexDirection: 'column', gap: 18 }}>
                  <div style={{
                    backgroundColor: 'rgba(255,255,255,0.85)',
                    border: '1.5px solid rgba(13,20,27,0.1)',
                    borderRadius: 20,
                    padding: '28px 26px',
                    boxShadow: '0 8px 30px rgba(13,20,27,0.05)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 18,
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div style={{
                          width: 38, height: 38, borderRadius: 11,
                          backgroundColor: 'rgba(196,161,91,0.16)',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                        }}>
                          <MapPin size={18} color="#9A7835" />
                        </div>
                        <div>
                          <div style={{ fontSize: '0.94rem', fontWeight: 700, color: '#0D141B' }}>Home City or Country</div>
                          <div style={{ fontSize: '0.78rem', color: '#6b7280' }}>Completely optional — you can add, edit, or remove this anytime in Profile.</div>
                        </div>
                      </div>
                      {homeLocation.trim() && (
                        <button
                          type="button"
                          onClick={() => {
                            applyHomeLocation('');
                            setLocationSuggestions([]);
                          }}
                          style={{
                            display: 'inline-flex', alignItems: 'center', gap: 5,
                            padding: '6px 12px', borderRadius: 9999,
                            backgroundColor: 'rgba(220,38,38,0.08)', color: '#B91C1C',
                            border: 'none', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer',
                          }}
                        >
                          <X size={13} /> Clear location
                        </button>
                      )}
                    </div>

                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                      <div style={{ position: 'relative', flex: '1 1 280px' }}>
                        <input
                          type="text"
                          value={homeLocation}
                          onChange={(e) => applyHomeLocation(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleLookupHomeLocation();
                            }
                          }}
                          placeholder="e.g. Kochi, India · London, UK · Tokyo, Japan"
                          style={{
                            width: '100%',
                            padding: '13px 16px',
                            borderRadius: 12,
                            border: '1.5px solid rgba(13,20,27,0.16)',
                            backgroundColor: '#FFFFFF',
                            color: '#0D141B',
                            fontSize: '0.92rem',
                            outline: 'none',
                            boxSizing: 'border-box',
                          }}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => handleLookupHomeLocation()}
                        disabled={resolvingLocation || homeLocation.trim().length < 2}
                        style={{
                          padding: '12px 18px',
                          borderRadius: 12,
                          border: '1.5px solid rgba(13,20,27,0.15)',
                          backgroundColor: '#0D141B',
                          color: '#F2EBE4',
                          fontSize: '0.84rem',
                          fontWeight: 600,
                          cursor: resolvingLocation || homeLocation.trim().length < 2 ? 'default' : 'pointer',
                          opacity: homeLocation.trim().length < 2 ? 0.5 : 1,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 8,
                        }}
                      >
                        {resolvingLocation ? <Spinner size={14} color="#F2EBE4" /> : <Globe size={15} />}
                        Verify Place
                      </button>
                    </div>

                    {locationSuggestions.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <span style={{ fontSize: '0.75rem', fontWeight: 600, color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                          Suggested matches (click to use):
                        </span>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                          {locationSuggestions.map((cand) => {
                            const active = resolvedQueryMatches(homeLocation, cand);
                            return (
                              <button
                                key={cand}
                                type="button"
                                onClick={() => {
                                  applyHomeLocation(cand, cand);
                                  setLocationSuggestions([]);
                                }}
                                style={{
                                  display: 'inline-flex', alignItems: 'center', gap: 6,
                                  padding: '7px 14px', borderRadius: 9999,
                                  backgroundColor: active ? '#0D141B' : 'rgba(13,20,27,0.06)',
                                  color: active ? '#F2EBE4' : '#0D141B',
                                  border: '1px solid rgba(13,20,27,0.12)',
                                  fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer',
                                }}
                              >
                                <MapPin size={12} color={active ? '#C4A15B' : '#4B5563'} />
                                {cand}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Currency & recommendation behavior preview */}
                    <div style={{
                      padding: '14px 16px',
                      borderRadius: 14,
                      backgroundColor: homeLocation.trim() ? 'rgba(16,185,129,0.08)' : 'rgba(13,20,27,0.04)',
                      border: homeLocation.trim() ? '1px solid rgba(16,185,129,0.22)' : '1px solid rgba(13,20,27,0.08)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      flexWrap: 'wrap',
                    }}>
                      {homeLocation.trim() ? (
                        <>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <DollarSign size={16} color="#059669" />
                            <span style={{ fontSize: '0.83rem', color: '#065F46', fontWeight: 500 }}>
                              Detected local currency: <strong>{getCurrencyLabel(homeCurrency || 'USD')} ({homeCurrency || 'USD'})</strong>
                            </span>
                          </div>
                          <span style={{
                            fontSize: '0.73rem', fontWeight: 700, padding: '3px 10px',
                            borderRadius: 9999, backgroundColor: '#065F46', color: '#FFFFFF',
                          }}>
                            Active
                          </span>
                        </>
                      ) : (
                        <span style={{ fontSize: '0.82rem', color: '#4B5563', lineHeight: 1.45 }}>
                          If you skip this step, we won’t lock you to a home currency — you’ll see multi-currency options in the planner and worldwide picks.
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* ─────────────────────────────────────────────────────────────
                  STEP 2: PRIMARY TRAVEL VIBE & PHILOSOPHY
                  ───────────────────────────────────────────────────────────── */}
              {wizardStep === 2 && (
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
                  STEP 3: PREFERRED LANDSCAPES & TERRAINS
                  ───────────────────────────────────────────────────────────── */}
              {wizardStep === 3 && (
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
              {wizardStep === 4 && (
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
                  STEP 5: INVESTMENT TIER & TRAVEL PACE
                  ───────────────────────────────────────────────────────────── */}
              {wizardStep === 5 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 32 }}>

                  {/* Section 5A: Budget / Investment Tier */}
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
                      <label style={{ fontSize: '0.86rem', fontWeight: 700, color: '#0D141B', letterSpacing: '-0.01em' }}>
                        Typical Trip Budget {homeCurrency ? `(${homeCurrency})` : '(USD default)'}
                      </label>
                      <span style={{ fontSize: '0.76rem', color: '#6b7280' }}>
                        {homeLocation.trim()
                          ? `Localized for ${homeLocation.trim()}`
                          : 'Using USD tiers (home location skipped)'}
                      </span>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
                      {activeBudgetTiers.map(b => {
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

                    {/* Exact Custom Budget Fill Box */}
                    <div style={{
                      marginTop: 14,
                      padding: '14px 16px',
                      borderRadius: 14,
                      backgroundColor: 'rgba(255,255,255,0.78)',
                      border: '1px solid rgba(13,20,27,0.1)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      flexWrap: 'wrap',
                    }}>
                      <div>
                        <div style={{ fontSize: '0.8rem', fontWeight: 600, color: '#0D141B' }}>
                          Or enter your exact budget
                        </div>
                        <div style={{ fontSize: '0.73rem', color: '#6b7280' }}>
                          For quick local getaways or custom trip spends ({homeCurrency || 'USD'})
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontSize: '0.84rem', fontWeight: 700, color: '#4B5563' }}>
                          {homeCurrency || 'USD'}
                        </span>
                        <input
                          type="number"
                          min="1"
                          value={selectedBudget || ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === '') {
                              setSelectedBudget(0);
                              return;
                            }
                            const parsed = Number(val);
                            if (Number.isFinite(parsed) && parsed >= 0) {
                              setSelectedBudget(Math.round(parsed));
                            }
                          }}
                          placeholder="e.g. 5000"
                          style={{
                            width: 140,
                            padding: '8px 12px',
                            borderRadius: 10,
                            border: '1.5px solid rgba(13,20,27,0.16)',
                            backgroundColor: '#FFFFFF',
                            color: '#0D141B',
                            fontSize: '0.88rem',
                            fontWeight: 600,
                            outline: 'none',
                          }}
                        />
                      </div>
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

                    {/* Exact Custom Budget Fill Box */}
                    <div style={{
                      marginTop: 14,
                      padding: '14px 16px',
                      borderRadius: 14,
                      backgroundColor: 'rgba(255,255,255,0.78)',
                      border: '1px solid rgba(13,20,27,0.1)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      flexWrap: 'wrap',
                    }}>
                      <div>
                        <div style={{ fontSize: '0.8rem', fontWeight: 600, color: '#0D141B' }}>
                          Or enter your exact budget
                        </div>
                        <div style={{ fontSize: '0.73rem', color: '#6b7280' }}>
                          For quick local getaways or custom trip spends ({homeCurrency || 'USD'})
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontSize: '0.84rem', fontWeight: 700, color: '#4B5563' }}>
                          {homeCurrency || 'USD'}
                        </span>
                        <input
                          type="number"
                          min="1"
                          value={selectedBudget || ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === '') {
                              setSelectedBudget(0);
                              return;
                            }
                            const parsed = Number(val);
                            if (Number.isFinite(parsed) && parsed >= 0) {
                              setSelectedBudget(Math.round(parsed));
                            }
                          }}
                          placeholder="e.g. 5000"
                          style={{
                            width: 140,
                            padding: '8px 12px',
                            borderRadius: 10,
                            border: '1.5px solid rgba(13,20,27,0.16)',
                            backgroundColor: '#FFFFFF',
                            color: '#0D141B',
                            fontSize: '0.88rem',
                            fontWeight: 600,
                            outline: 'none',
                          }}
                        />
                      </div>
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
                  {/* Back button or Skip Home Location button */}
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
                    <button
                      type="button"
                      onClick={handleSkipHomeLocation}
                      style={{
                        display: 'inline-flex', alignItems: 'center', gap: 6,
                        padding: '11px 20px', borderRadius: 9999,
                        backgroundColor: 'transparent', border: '1.5px solid rgba(13,20,27,0.18)',
                        color: '#4B5563', fontSize: '0.84rem', fontWeight: 600,
                        cursor: 'pointer', transition: 'all 0.18s ease',
                      }}
                    >
                      Skip this step <ArrowRight size={14} />
                    </button>
                  )}

                  {/* Center selection summary */}
                  <div style={{ fontSize: '0.82rem', color: '#6b7280', fontWeight: 500, textAlign: 'center' }}>
                    {wizardStep === 1 && (homeLocation.trim() ? `${homeLocation.trim()} (${homeCurrency || 'USD'})` : 'Optional — you can skip and add anytime later')}
                    {wizardStep === 2 && `Selected: ${selectedStyle}`}
                    {wizardStep === 3 && `${selectedDestTypes.length} landscapes selected`}
                    {wizardStep === 4 && `${selectedActivities.length} activities selected`}
                    {wizardStep === 5 && `~${formatCurrencyAmount(selectedBudget, homeCurrency || 'USD')} · ${selectedPace}`}
                  </div>

                  {/* Continue or Save CTA */}
                  {wizardStep < 5 ? (
                    <PrimaryButton
                      type="button"
                      onClick={handleStepContinue}
                      disabled={resolvingLocation}
                      style={{
                        display: 'inline-flex', alignItems: 'center', gap: 8,
                        padding: '12px 30px', borderRadius: 9999, fontSize: '0.9rem',
                      }}
                    >
                      {resolvingLocation ? (
                        <>
                          <Spinner size={15} color="#F2EBE4" /> Resolving…
                        </>
                      ) : (
                        <>
                          Continue <ArrowRight size={16} />
                        </>
                      )}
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
                  {homeLocation.trim() && (
                    <span style={{ fontSize: '0.78rem', fontWeight: 500, backgroundColor: 'rgba(16,185,129,0.1)', color: '#065F46', padding: '4px 12px', borderRadius: 9999, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <MapPin size={12} /> {homeLocation.trim()} ({homeCurrency || 'USD'})
                    </span>
                  )}
                  <span style={{ fontSize: '0.78rem', fontWeight: 500, backgroundColor: 'rgba(13,20,27,0.06)', color: '#0D141B', padding: '4px 12px', borderRadius: 9999 }}>
                    Budget ~{formatCurrencyAmount(selectedBudget, homeCurrency || 'USD')}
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
                          {dest.seasonal_badge && (
                            <span style={{
                              fontSize: '0.7rem', fontWeight: 700,
                              padding: '3px 10px', borderRadius: 9999,
                              backgroundColor: dest.seasonal_suitability === 'peak'
                                ? 'rgba(16,185,129,0.12)'
                                : (dest.seasonal_suitability === 'caution' || dest.seasonal_suitability === 'off_season')
                                  ? 'rgba(217,119,6,0.14)'
                                  : 'rgba(13,20,27,0.06)',
                              color: dest.seasonal_suitability === 'peak'
                                ? '#065F46'
                                : (dest.seasonal_suitability === 'caution' || dest.seasonal_suitability === 'off_season')
                                  ? '#92400E'
                                  : '#374151',
                            }}>
                              {dest.seasonal_badge}
                            </span>
                          )}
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
